import { describe, expect, it } from 'vitest';
import type { AgentSpec } from '../../src';
import { createAgenticoServer, memoryStores, type AgenticoHostImport, type AgenticoIdentity } from '../../src/server';

// CR-038 (AC6): what an app had in its stores, moved into Agentico — twice writes once, a value already there stays.

const classifier: AgentSpec = {
    id: 'leadClassifier',
    label: 'Lead classifier',
    version: '1',
    commands: [{ name: 'run', summary: 'Classifies', instruction: 'Classify.', inputSchema: { type: 'object' }, outputSchema: { type: 'object' } }],
};

function setup() {
    const checked: string[] = [];
    const identity: AgenticoIdentity = { user: { id: 'ops' }, role: 'platform', app: 'crm', organization: 'acme' };
    const agentico = createAgenticoServer({
        identity: async () => identity,
        ...memoryStores(),
        platformName: 'Test',
        naming: 'organization',
        adapter: async (_provider, fields) => ({ validateApiKey: async () => { checked.push(fields.apiKey); return { valid: fields.apiKey !== 'bad' }; } }) as never,
        agents: { code: [{ spec: classifier }], activity: {} },
    });
    return { agentico, checked };
}

const given: AgenticoHostImport = {
    app: 'crm',
    keys: [{ organization: 'acme', provider: 'vertex', fields: { apiKey: 'k1' }, label: 'CRM' }, { organization: 'acme', provider: 'openai', fields: { apiKey: 'bad' } }],
    projectModels: { 'acme/crm': { agents: { leadClassifier: { model: 'vertex/strong', threshold: 0.9 } } } },
    chatSettings: [{ user: 'anna', settings: { defaultModel: 'vertex/light', chatTitles: false } }],
    routing: { pages: [{ id: 'home', patterns: ['^/$'], context: 'Home.' }] },
    currency: { acme: { code: 'EUR', perUsd: 0.9 } },
};

describe('importFromHost (AC6)', () => {
    it('writes what Agentico does not have, once; a second run keeps everything', async () => {
        const { agentico, checked } = setup();
        const first = await agentico.importFromHost(given);
        expect(first.written.sort()).toEqual(['currency:acme', 'key:acme/vertex', 'models:acme/crm', 'routing:crm', 'settings:anna']);
        expect(first.failed).toEqual([{ item: 'key:acme/openai', error: 'rejected' }]);
        const second = await agentico.importFromHost(given);
        expect(second.written).toEqual([]);
        expect(second.kept.sort()).toEqual(['currency:acme', 'key:acme/vertex', 'models:acme/crm', 'routing:crm', 'settings:anna']);
        expect(checked.filter((key) => key === 'k1')).toHaveLength(1);
        expect(await agentico.connections.accounts('acme', 'vertex')).toEqual([{ id: expect.any(String), label: 'CRM' }]);
    });

    it('never overwrites a value people changed in the panel, and adds only what is missing', async () => {
        const { agentico } = setup();
        await agentico.activity!.models.set('acme/crm', { agents: { leadClassifier: { threshold: 0.7 } } }, 'boss');
        await agentico.activity!.budgets.set('acme', { currency: { code: 'CHF', perUsd: 0.8 } }, 'boss');
        const report = await agentico.importFromHost({
            ...given,
            keys: [],
            projectModels: { 'acme/crm': { chat: { model: 'vertex/light' }, agents: { leadClassifier: { threshold: 0.9 }, other: { retries: 1 } } } },
            chatSettings: [{ user: 'anna', settings: { defaultModel: 'vertex/light', chatTitles: false } }],
        });
        expect(report.kept).toEqual(['currency:acme']);
        expect(await agentico.activity!.models.get('acme/crm')).toEqual({ chat: { model: 'vertex/light' }, agents: { leadClassifier: { threshold: 0.7 }, other: { retries: 1 } } });
        expect((await agentico.activity!.budgets.get('acme')).budgets.currency).toEqual({ code: 'CHF', perUsd: 0.8 });
    });
});
