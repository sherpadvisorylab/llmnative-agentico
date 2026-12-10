import { describe, expect, it } from 'vitest';
import { cleanProjectModels, resolveModelChoice, type AgentSpec } from '../../src';
import { createActivity, createAgenticoServer, createAgentRunner, memoryStores, type AgenticoIdentity, type AgentAlert, type AgentModelPort } from '../../src/server';

// CR-038: the models of a project (AC2), the daily cap of fallbacks, and the currency in the alerts (AC5).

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
    defaults: { model: 'card/light', fallbackModel: 'card/strong', threshold: 0.5, retries: 0 },
};

function setup(confidences: number[], clock = { at: '2026-12-05T10:00:00.000Z' }) {
    const stores = memoryStores();
    const calls: Array<{ model: string; effort?: string }> = [];
    const model: AgentModelPort = async (request) => {
        calls.push({ model: request.model, ...(request.effort ? { effort: request.effort } : {}) });
        const next = confidences.shift();
        if (next === undefined) throw new Error('down');
        return { output: { confidence: next, reason: 'r', result: { kind: 'lead' } }, inputTokens: 1000, outputTokens: 1000, paidBy: { provider: 'vertex', kind: 'key' } };
    };
    const alerts: AgentAlert[] = [];
    const activity = createActivity({
        records: stores.records,
        card: () => classifier,
        pricing: { models: { 'card/light': { input: 1, output: 1 }, 'project/a': { input: 1, output: 1 } } },
        onAlert: async (alert) => { alerts.push(alert); },
        now: () => new Date(clock.at),
    });
    const runner = createAgentRunner({ card: () => classifier, model, records: stores.records, activity, wait: async () => undefined, now: () => new Date(clock.at) });
    const run = (more: object = {}) => runner.run({ agent: 'leadClassifier', input: { text: 'x' }, caller: { kind: 'trigger', id: 'mail' }, context: { organization: 'acme', project: 'crm' }, ...more });
    return { activity, run, calls, alerts };
}

describe('the models of a project (AC2)', () => {
    it('uses the values of the project, else those of the card, and says where each comes from', async () => {
        const { activity, run, calls } = setup([0.85, 0.95, 0.4]);
        await activity.models.set('acme/crm', { agents: { leadClassifier: { model: 'project/a', threshold: 0.9, retries: 2, effort: 'high' } } }, 'boss');
        // 0.85 is below the threshold of the project (0.9): the fallback of the card.
        const first = await run();
        expect(first).toMatchObject({ status: 'ok', fallback: true, confidence: 0.95 });
        expect(calls).toEqual([{ model: 'project/a', effort: 'high' }, { model: 'card/strong', effort: 'high' }]);

        // Another project has none: the card (its threshold 0.5).
        calls.length = 0;
        const other = await run({ context: { organization: 'acme', project: 'cms' } });
        // 0.4 < 0.5, then no answer left: the fallback fails once (retries 0 from the card).
        expect(other).toMatchObject({ status: 'error', fallback: true });
        expect(calls.map((call) => call.model)).toEqual(['card/light', 'card/strong']);

        const resolved = resolveModelChoice({ project: { threshold: 0.9, retries: 2 }, card: classifier.defaults });
        expect(resolved.values).toMatchObject({ model: 'card/light', fallbackModel: 'card/strong', threshold: 0.9, retries: 2 });
        expect(resolved.origin).toMatchObject({ model: 'card', threshold: 'project', retries: 'project' });
        expect(resolveModelChoice({}).origin).toEqual({ threshold: 'default', retries: 'default' });
    });

    it('retries as the project says', async () => {
        const { activity, run, calls } = setup([]);
        await activity.models.set('acme/crm', { agents: { leadClassifier: { retries: 2, fallbackModel: '' } } }, 'boss');
        expect((await run()).status).toBe('error');
        // 3 calls (2 retries of the project instead of 0 of the card); a model unavailable does not go to the fallback.
        expect(calls.map((call) => call.model)).toEqual(['card/light', 'card/light', 'card/light']);
    });

    it('stops going to the fallback past its daily cap', async () => {
        const clock = { at: '2026-12-05T10:00:00.000Z' };
        const { activity, run, calls } = setup([0.2, 0.9, 0.9, 0.2], clock);
        await activity.models.set('acme/crm', { agents: { leadClassifier: { fallbacksPerDay: 1 } } }, 'boss');
        expect((await run()).fallback).toBe(true);
        expect(await run()).toMatchObject({ status: 'ok', fallback: false, confidence: 0.9 });
        const capped = await run();
        expect(capped).toMatchObject({ status: 'below-threshold', fallback: false, confidence: 0.2 });
        expect(calls.map((call) => call.model)).toEqual(['card/light', 'card/strong', 'card/light', 'card/light']);
        expect(await activity.models.fallbacksToday('leadClassifier', { agent: 'leadClassifier', input: {}, caller: { kind: 'trigger', id: 'mail' }, context: { organization: 'acme', project: 'crm' } })).toBe(1);
    });

    it('checks what it keeps and drops the empty values', () => {
        expect(cleanProjectModels({ chat: { model: ' a/b ', effort: '' }, agents: { x: { threshold: null }, y: { retries: 1 } } })).toEqual({ chat: { model: 'a/b' }, agents: { y: { retries: 1 } } });
        expect(() => cleanProjectModels({ agents: { x: { threshold: 2 } } })).toThrow('agents.x.threshold');
        expect(() => cleanProjectModels({ agents: { x: { retries: 1.5 } } })).toThrow('retries');
        expect(() => cleanProjectModels({ chat: { effort: 'huge' } })).toThrow('effort');
        expect(() => cleanProjectModels({ chat: { colour: 'red' } })).toThrow('unknown');
    });
});

describe('the currency in the alerts (AC5)', () => {
    it('gives onAlert the amounts in USD and in the currency of the organization', async () => {
        const { activity, run, alerts } = setup([0.9]);
        await activity.budgets.set('acme', { projects: { 'acme/crm': 0.003 }, projectThresholds: { 'acme/crm': [50] }, currency: { code: 'EUR', perUsd: 0.5 } }, 'boss');
        await run();
        await activity.checkAlerts();
        expect(alerts).toEqual([expect.objectContaining({ target: 'project:acme/crm', value: 0.002, limit: 0.003, display: { code: 'EUR', perUsd: 0.5, value: 0, limit: 0 } })]);
    });

    it('gives no second currency for an organization in USD', async () => {
        const { activity, run, alerts } = setup([0.9]);
        await activity.budgets.set('acme', { projects: { 'acme/crm': 0.003 }, projectThresholds: { 'acme/crm': [50] } }, 'boss');
        await run();
        await activity.checkAlerts();
        expect(alerts[0].display).toBeUndefined();
    });
});

describe('the route of the models', () => {
    it('lets the admins of the organization read and write the models of its projects only', async () => {
        let who: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app: 'crm', organization: 'acme', project: 'crm' };
        const stores = memoryStores();
        const agentico = createAgenticoServer({
            identity: async () => who, ...stores, platformName: 'Test', basePath: '/api', naming: 'organization',
            agents: { code: [{ spec: classifier }], model: async () => ({ output: { confidence: 0.9, reason: 'r', result: {} } }), activity: {} },
        });
        const call = async (as: AgenticoIdentity, method: string, path: string, body?: unknown) => {
            who = as;
            const response = await agentico.handle(new Request(`http://studio/api${path}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) }));
            return { status: response.status, body: await response.json() as Record<string, any> };
        };
        const admin: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app: 'crm', organization: 'acme', project: 'crm' };
        const anna: AgenticoIdentity = { ...admin, user: { id: 'anna' }, role: 'member' };
        const put = await call(admin, 'PUT', '/agents/-/models', { project: 'acme/crm', models: { agents: { leadClassifier: { threshold: 0.9 } } } });
        expect(put).toEqual({ status: 200, body: { project: 'acme/crm', models: { agents: { leadClassifier: { threshold: 0.9 } } } } });
        expect((await call(admin, 'GET', '/agents/-/models?project=acme%2Fcrm')).body.models).toEqual({ agents: { leadClassifier: { threshold: 0.9 } } });
        expect((await call(admin, 'GET', '/agents/-/models?project=other%2Fcrm')).status).toBe(400);
        expect((await call(admin, 'PUT', '/agents/-/models', { project: 'acme/crm', models: { agents: { leadClassifier: { threshold: 3 } } } })).status).toBe(400);
        expect((await call(anna, 'GET', '/agents/-/models?project=acme%2Fcrm')).status).toBe(403);
    });

    it('gives the currency of the organization to everyone in it; its admins set it (AC5)', async () => {
        let who: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app: 'crm', organization: 'acme', project: 'crm' };
        const agentico = createAgenticoServer({ identity: async () => who, ...memoryStores(), platformName: 'Test', naming: 'organization', agents: { code: [{ spec: classifier }], activity: {} } });
        const call = async (as: AgenticoIdentity, method: string, path: string, body?: unknown) => {
            who = as;
            const response = await agentico.handle(new Request(`http://studio${path}`, { method, ...(body !== undefined ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) }));
            return { status: response.status, body: await response.json() as Record<string, any> };
        };
        const admin = who;
        const anna: AgenticoIdentity = { ...admin, user: { id: 'anna' }, role: 'member' };
        await agentico.activity!.budgets.set('acme', { projects: { 'acme/crm': 5 } }, 'boss');
        expect((await call(anna, 'GET', '/agents/-/currency')).body).toEqual({ currency: null });
        expect((await call(anna, 'PUT', '/agents/-/currency', { currency: { code: 'EUR', perUsd: 0.9 } })).status).toBe(403);
        expect((await call(admin, 'PUT', '/agents/-/currency', { currency: { code: 'EUR', perUsd: 0.9 } })).body).toEqual({ currency: { code: 'EUR', perUsd: 0.9 } });
        expect((await call(admin, 'PUT', '/agents/-/currency', { currency: { code: 'euro', perUsd: 0.9 } })).status).toBe(400);
        expect((await call(anna, 'GET', '/agents/-/currency')).body).toEqual({ currency: { code: 'EUR', perUsd: 0.9 } });
        // The budgets stay as they were.
        expect((await agentico.activity!.budgets.get('acme')).budgets.projects).toEqual({ 'acme/crm': 5 });
        expect((await call(admin, 'PUT', '/agents/-/currency', { currency: null })).body).toEqual({ currency: null });
    });
});
