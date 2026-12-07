import { describe, expect, it } from 'vitest';
import type { AgentSpec } from '../../src';
import { createAgenticoServer, memoryStores, splitModelReference, type AgenticoIdentity } from '../../src/server';

// CR-038 (AC1): the agents on the server answer with the Cloud keys kept in Agentico, in their order, skipping a key
// at its monthly limit and one that fails; the account that paid is in the run.

const classifier: AgentSpec = {
    id: 'leadClassifier',
    label: 'Lead classifier',
    version: '1',
    commands: [{
        name: 'run',
        summary: 'Classifies',
        instruction: 'Classify.',
        inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
        outputSchema: { type: 'object', properties: { kind: { type: 'string' } } },
    }],
    defaults: { model: 'fake/small', retries: 0 },
};

function setup() {
    const calls: Array<{ key: string; model: string; prompt: string; reasoning?: string }> = [];
    const failing = new Set<string>();
    const admin: AgenticoIdentity = { user: { id: 'boss' }, role: 'platform', app: 'crm', organization: 'acme', project: 'crm' };
    const agentico = createAgenticoServer({
        identity: async () => admin,
        ...memoryStores(),
        platformName: 'Test',
        naming: 'organization',
        adapter: async (_provider, fields) => ({
            validateApiKey: async () => ({ valid: true }),
            complete: async (request: { model?: string; prompt: string; reasoning?: string }) => {
                calls.push({ key: fields.apiKey, model: String(request.model), prompt: request.prompt, ...(request.reasoning ? { reasoning: request.reasoning } : {}) });
                if (failing.has(fields.apiKey)) throw new Error('402 no credit');
                return { type: 'text', text: '', data: { confidence: 0.9, reason: 'r', result: { kind: 'lead' } }, usage: { inputTokens: 1000, outputTokens: 1000 } };
            },
        }) as never,
        agents: { code: [{ spec: classifier }], activity: { pricing: { models: { 'fake/small': { input: 1, output: 1 } } } } },
    });
    const run = () => agentico.agents!.run({ agent: 'leadClassifier', input: { text: 'x' }, caller: { kind: 'trigger', id: 'mail' }, context: { organization: 'acme', project: 'crm' } });
    return { agentico, calls, failing, run };
}

describe('the model port of the Cloud keys of Agentico (AC1)', () => {
    it('answers with the first key of the provider, the instruction first, and says which account paid', async () => {
        const { agentico, calls, run } = setup();
        await agentico.connections.addAccount('acme', 'fake', { apiKey: 'k1', label: 'Main' });
        await agentico.connections.addAccount('acme', 'fake', { apiKey: 'k2' });
        const [first] = await agentico.connections.accounts('acme', 'fake');
        const outcome = await run();
        expect(outcome).toMatchObject({ status: 'ok', result: { kind: 'lead' }, usage: { paidBy: { provider: 'fake', account: first.id, kind: 'key' }, inputTokens: 1000 } });
        expect(calls).toEqual([{ key: 'k1', model: 'small', prompt: 'Classify.\n\n{"text":"x"}' }]);
    });

    it('goes to the next key when one fails or is at its limit of the month', async () => {
        const { agentico, calls, failing, run } = setup();
        await agentico.connections.addAccount('acme', 'fake', { apiKey: 'k1' });
        await agentico.connections.addAccount('acme', 'fake', { apiKey: 'k2' });
        const [one, two] = await agentico.connections.accounts('acme', 'fake');
        failing.add('k1');
        expect((await run()).usage.paidBy).toEqual({ provider: 'fake', account: two.id, kind: 'key' });
        expect(calls.map((call) => call.key)).toEqual(['k1', 'k2']);

        failing.clear();
        calls.length = 0;
        await agentico.activity!.budgets.set('acme', { keys: { [`fake:${one.id}`]: 0.001 } }, 'boss');
        // The first run cost $0.002 on k2; k1 spent nothing yet: still the first.
        await run();
        expect(calls.map((call) => call.key)).toEqual(['k1']);
        calls.length = 0;
        // Now k1 spent $0.002, over its $0.001: k2 pays.
        expect((await run()).usage.paidBy?.account).toBe(two.id);
        expect(calls.map((call) => call.key)).toEqual(['k2']);
    });

    it('is unavailable without a key of the provider, or with a model that names none', async () => {
        const { run } = setup();
        expect(await run()).toMatchObject({ status: 'error', error: 'unavailable', detail: 'no key of fake' });
        expect(splitModelReference('openrouter/anthropic/claude')).toEqual({ provider: 'openrouter', model: 'anthropic/claude' });
        expect(splitModelReference('small')).toBeNull();
    });
});
