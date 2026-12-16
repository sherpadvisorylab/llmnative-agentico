import { describe, expect, it } from 'vitest';
import type { AgentSpec } from '../../src';
import { inputSimilarity, monthlySpend, pickExamples, runCost, withSubscriptionCost, type AgentActivity, type AgentCorrection } from '../../src';
import {
    ACTIVITY, ALERTS, CORRECTIONS, REVIEWER_AGENT, REVIEWS, createActivity, createAgenticoServer, createAgentRunner, memoryStores,
    type AgenticoIdentity, type AgentAlert, type AgentModelPort, type AgentReview, type AgentServerTool,
} from '../../src/server';

// CR-036 (phase 4): the activity log, costs and budgets, alerts, the review queue, corrections as examples, the
// guidelines and the Reviewer, and their routes.

const classifier: AgentSpec = {
    id: 'leadClassifier',
    label: 'Lead classifier',
    version: '3',
    commands: [{
        name: 'run',
        summary: 'Classifies a request',
        instruction: 'Classify the request.',
        inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
        outputSchema: { type: 'object', required: ['kind'], properties: { kind: { type: 'string', enum: ['lead', 'spam'] } } },
    }],
    defaults: { model: 'vertex/light', fallbackModel: 'vertex/strong', threshold: 0.8, retries: 0 },
};

const noter: AgentSpec = {
    id: 'noter',
    label: 'Noter',
    version: '1',
    tools: ['save_note'],
    commands: [{ name: 'note', summary: 'Saves a note', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }, outputSchema: { type: 'object' } }],
};

type Answer = { confidence: number; kind?: string; lines?: string[] } | Error;

/** A model that answers from a script, recording the system prompts it got. */
function scripted(answers: Answer[], paidBy: { provider: string; account?: string; kind: 'key' | 'subscription' } = { provider: 'vertex', kind: 'key' }) {
    const systems: string[] = [];
    const model: AgentModelPort = async (request) => {
        systems.push(request.system);
        const next = answers.shift() ?? { confidence: 0.9, kind: 'lead' };
        if (next instanceof Error) throw next;
        const result = next.lines ? { lines: next.lines } : { kind: next.kind ?? 'lead' };
        return { output: { confidence: next.confidence, reason: 'because', result }, inputTokens: 1000, outputTokens: 500, paidBy };
    };
    return { model, systems };
}

function setup(options: { answers?: Answer[]; clock?: { at: string }; activity?: Partial<Parameters<typeof createActivity>[0]> } = {}) {
    const stores = memoryStores();
    const clock = options.clock ?? { at: '2026-12-05T10:00:00.000Z' };
    const model = scripted(options.answers ?? []);
    const saved: string[] = [];
    const tools: AgentServerTool[] = [
        { name: 'save_note', description: 'Saves', effect: 'write', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }, outputSchema: { type: 'object', properties: { saved: { type: 'boolean' } } }, execute: async (input) => { saved.push(String(input.text)); return { saved: true }; } },
    ];
    const cards: Record<string, AgentSpec> = { [classifier.id]: classifier, [noter.id]: noter };
    const alerts: AgentAlert[] = [];
    const decisions: AgentReview[] = [];
    const activity = createActivity({
        records: stores.records,
        card: (id) => (id === REVIEWER_AGENT ? activity.reviewerCard() : cards[id]),
        tools,
        pricing: { models: { light: { input: 0.1, output: 0.4 }, 'vertex/strong': { input: 1, output: 4 } } },
        onAlert: async (alert) => { alerts.push(alert); },
        onReview: async (review) => { decisions.push(review); },
        now: () => new Date(clock.at),
        ...options.activity,
    });
    const runner = createAgentRunner({
        card: (id) => (id === REVIEWER_AGENT ? activity.reviewerCard() : cards[id]),
        model: model.model,
        code: (id) => (id === 'noter' ? async ({ input, tools: gate }) => ({ status: 'ok', result: await gate.call('save_note', { text: input.text }), confidence: 1 }) : undefined),
        tools,
        records: stores.records,
        hooks: { writeRule: () => 'queue' },
        activity,
        wait: async () => undefined,
        now: () => new Date(clock.at),
    });
    return { stores, activity, runner, model, saved, alerts, decisions, clock };
}

const where = { organization: 'acme', project: 'crm' };
const trigger = (input: Record<string, unknown> = { text: 'a quote for solar panels' }, more: object = {}) => ({ agent: 'leadClassifier', input, caller: { kind: 'trigger' as const, id: 'mail' }, context: where, ...more });

describe('the activity log (AC1, AC2)', () => {
    it('writes one row per run, with who asked, where, the fingerprint, the attempts, who paid, tokens, cost and duration', async () => {
        const { runner, stores } = setup({ answers: [{ confidence: 0.95 }] });
        const run = await runner.run(trigger({ text: 'a quote', extra: 'not in the schema' }, { runId: 'mail-1' }));
        expect(run.status).toBe('ok');
        expect(run.activityId).toBeTruthy();
        const row = (await stores.records.get<AgentActivity>(ACTIVITY, run.activityId!))!;
        expect(row).toMatchObject({
            agent: 'leadClassifier',
            command: 'run',
            caller: { kind: 'trigger', id: 'mail' },
            context: where,
            input: { text: 'a quote' },
            status: 'ok',
            confidence: 0.95,
            runId: 'mail-1',
            usage: { model: 'vertex/light', paidBy: { provider: 'vertex', kind: 'key' }, inputTokens: 1000, outputTokens: 500 },
        });
        expect(row.usage.fingerprint).toMatch(/^leadClassifier@3#[0-9a-f]{12}$/);
        expect(row.attempts).toHaveLength(1);
        // 1000 × 0.1 + 500 × 0.4, per million (the price of `light`, without the provider).
        expect(row.cost).toBeCloseTo(0.0003, 8);
        expect(typeof row.usage.durationMs).toBe('number');
    });

    it('writes no row for a dryRun, a replay or an error of the request; a trial is marked', async () => {
        const { runner, stores } = setup({ answers: [{ confidence: 0.9 }, { confidence: 0.9 }] });
        await runner.run(trigger(undefined, { options: { dryRun: true } }));
        await runner.run(trigger(undefined, { runId: 'once' }));
        const replay = await runner.run(trigger(undefined, { runId: 'once' }));
        expect(replay.replayed).toBe(true);
        await runner.run({ ...trigger(), agent: 'nobody' });
        await runner.run(trigger({ text: 42 }));
        await runner.run(trigger(undefined, { options: { trial: true } }));
        const rows = await stores.records.list<AgentActivity>(ACTIVITY);
        expect(rows).toHaveLength(2);
        expect(rows.filter((row) => row.trial)).toHaveLength(1);
    });

    it('deletes the rows past the retention, and what has a reference with forget', async () => {
        const clock = { at: '2026-09-01T10:00:00.000Z' };
        const { runner, activity, stores } = setup({ clock, answers: [{ confidence: 0.9 }, { confidence: 0.3 }, { confidence: 0.3 }] });
        await runner.run(trigger());
        clock.at = '2026-12-05T10:00:00.000Z';
        const low = await runner.run(trigger({ text: 'who?' }, { context: { ...where, refs: { subject: 'S12' } } }));
        expect(low.status).toBe('below-threshold');
        await activity.corrections.forRun((await stores.records.get<AgentActivity>(ACTIVITY, low.activityId!))!, { kind: 'spam' }, 'anna');
        expect(await activity.purge()).toBe(1);
        expect(await activity.forget({ subject: 'S12' })).toEqual({ activity: 1, corrections: 1, reviews: 1 });
        expect(await stores.records.list(ACTIVITY)).toEqual([]);
        expect(await stores.records.list(CORRECTIONS)).toEqual([]);
        expect(await stores.records.list(REVIEWS)).toEqual([]);
    });
});

describe('costs and budgets (AC3)', () => {
    it('prices from the port, else from the list; a subscription is outside the spend; an unknown model is counted apart', () => {
        const pricing = { models: { light: { input: 1, output: 2 } } };
        const usage = { inputTokens: 0, outputTokens: 0, durationMs: 1, fingerprint: 'x' };
        const attempt = { fallback: false, attempt: 1, status: 'ok' as const, confidence: 1, at: '' };
        expect(runCost({ usage, attempts: [{ ...attempt, model: 'p/light', inputTokens: 1_000_000, outputTokens: 1_000_000 }] }, pricing)).toEqual({ cost: 3 });
        expect(runCost({ usage, attempts: [{ ...attempt, model: 'p/light', inputTokens: 10, outputTokens: 10, costUsd: 2 }] }, pricing)).toEqual({ cost: 2 });
        expect(runCost({ usage, attempts: [{ ...attempt, model: 'claude-code:haiku', inputTokens: 10, outputTokens: 10, paidBy: { provider: 'runner', kind: 'subscription' } }] }, pricing)).toEqual({ cost: 0 });
        expect(runCost({ usage, attempts: [{ ...attempt, model: 'p/unknown', inputTokens: 10, outputTokens: 10 }] }, pricing)).toEqual({ unpriced: true });
    });

    it('sums the month per key and per project, without trials and subscriptions', () => {
        const row = (over: Partial<AgentActivity>): AgentActivity => ({
            id: Math.random().toString(), agent: 'a', command: 'run', status: 'ok', fallback: false, attempts: [], caller: { kind: 'trigger', id: 't' }, context: where, input: {}, at: '2026-12-02T00:00:00Z',
            usage: { inputTokens: 1, outputTokens: 1, durationMs: 1, fingerprint: 'f', paidBy: { provider: 'vertex', kind: 'key' } }, cost: 1, ...over,
        });
        const spend = monthlySpend([
            row({}),
            row({ usage: { inputTokens: 1, outputTokens: 1, durationMs: 1, fingerprint: 'f', paidBy: { provider: 'anthropic', account: 'k2', kind: 'key' } }, cost: 2 }),
            row({ trial: true }),
            row({ at: '2026-11-30T23:00:00Z' }),
            row({ cost: 0, usage: { inputTokens: 1, outputTokens: 1, durationMs: 1, fingerprint: 'f', paidBy: { provider: 'runner', kind: 'subscription' } } }),
            row({ cost: undefined, unpriced: true }),
        ], '2026-12');
        expect(spend).toEqual({ total: 3, keys: { vertex: 1, 'anthropic:k2': 2 }, projects: { 'acme/crm': 3 }, unpriced: 1, subscription: { total: 0, keys: {}, projects: {} } });
    });

    it('CR-069: a run on a subscription costs 0 for real and its cost of use apart, never in the spend', () => {
        const pricing = { models: { haiku: { input: 1, output: 2 } } };
        const usage = { inputTokens: 0, outputTokens: 0, durationMs: 1, fingerprint: 'x' };
        const attempt = { fallback: false, attempt: 1, status: 'ok' as const, confidence: 1, at: '' };
        const subscription = { provider: 'claude-code', account: 't:a1', kind: 'subscription' as const };
        // The cost the runner gave, else the price list; a run on a key has only the real cost.
        expect(runCost({ usage, attempts: [{ ...attempt, model: 'sonnet', inputTokens: 10, outputTokens: 10, costUsd: 0.42, paidBy: subscription }] }, pricing)).toEqual({ cost: 0, subscriptionCost: 0.42 });
        expect(runCost({ usage, attempts: [{ ...attempt, model: 'claude-code/haiku', inputTokens: 1_000_000, outputTokens: 1_000_000, paidBy: subscription }] }, pricing)).toEqual({ cost: 0, subscriptionCost: 3 });
        expect(runCost({ usage: { ...usage, inputTokens: 5, outputTokens: 5, costUsd: 0.42, paidBy: subscription }, attempts: [] })).toEqual({ cost: 0, subscriptionCost: 0.42 });
        expect(runCost({ usage, attempts: [{ ...attempt, model: 'p/haiku', inputTokens: 10, outputTokens: 10, costUsd: 0.5, paidBy: { provider: 'p', kind: 'key' } }] }, pricing)).toEqual({ cost: 0.5 });

        const row = (over: Partial<AgentActivity>): AgentActivity => ({
            id: Math.random().toString(), agent: 'a', command: 'run', status: 'ok', fallback: false, attempts: [], caller: { kind: 'trigger', id: 't' }, context: where, input: {}, at: '2026-12-02T00:00:00Z',
            usage: { inputTokens: 1, outputTokens: 1, durationMs: 1, fingerprint: 'f', paidBy: { provider: 'vertex', kind: 'key' } }, cost: 1, ...over,
        });
        const spend = monthlySpend([
            row({}),
            row({ cost: 0, subscriptionCost: 0.42, usage: { inputTokens: 1, outputTokens: 1, durationMs: 1, fingerprint: 'f', paidBy: subscription } }),
            row({ cost: 0, subscriptionCost: 1, trial: true, usage: { inputTokens: 1, outputTokens: 1, durationMs: 1, fingerprint: 'f', paidBy: subscription } }),
        ], '2026-12');
        expect(spend).toEqual({ total: 1, keys: { vertex: 1 }, projects: { 'acme/crm': 1 }, unpriced: 0, subscription: { total: 0.42, keys: { 'claude-code:t:a1': 0.42 }, projects: { 'acme/crm': 0.42 } } });
    });

    it('CR-069: a row written before keeps nothing, its cost of use is read from its attempts', () => {
        const row = {
            id: 'r', agent: 'a', command: 'run', status: 'ok', fallback: false, caller: { kind: 'trigger', id: 't' }, context: where, input: {}, at: '2026-12-02T00:00:00Z', cost: 0,
            attempts: [{ fallback: false, attempt: 1, status: 'ok', confidence: 1, at: '', model: 'sonnet', inputTokens: 1, outputTokens: 1, costUsd: 0.42, paidBy: { provider: 'claude-code', kind: 'subscription' } }],
            usage: { inputTokens: 1, outputTokens: 1, durationMs: 1, fingerprint: 'f', paidBy: { provider: 'claude-code', kind: 'subscription' } },
        } as AgentActivity;
        expect(withSubscriptionCost(row).subscriptionCost).toBe(0.42);
        const paid = { ...row, attempts: [], usage: { ...row.usage, paidBy: { provider: 'vertex', kind: 'key' as const } } } as AgentActivity;
        expect(withSubscriptionCost(paid)).toBe(paid);
    });

    it('stops a trigger at the budget of its project without calling the model; a person goes on only having confirmed', async () => {
        const { runner, activity, model } = setup({ answers: [{ confidence: 0.9 }, { confidence: 0.9 }] });
        await activity.budgets.set('acme', { projects: { 'acme/crm': 0.0003 } }, 'admin');
        await runner.run(trigger());
        const stopped = await runner.run(trigger());
        expect(stopped).toMatchObject({ status: 'error', error: 'over-budget' });
        expect(stopped.activityId).toBeTruthy();
        const chat = { ...trigger(), caller: { kind: 'chat' as const, id: 'anna' } };
        expect((await runner.run(chat)).error).toBe('over-budget');
        expect((await runner.run({ ...chat, options: { confirmOverBudget: true } })).status).toBe('ok');
        expect(model.systems).toHaveLength(2);
        // Another project of the organization is not stopped.
        expect(await activity.overBudget({ ...trigger(), context: { organization: 'acme', project: 'web' } })).toBe(false);
    });

    it('with budgets "alert" the runs go on past the budget of the project, and the alert is raised all the same', async () => {
        const { runner, activity } = setup({ answers: [{ confidence: 0.9 }, { confidence: 0.9 }], activity: { budgets: 'alert' } });
        await activity.budgets.set('acme', { projects: { 'acme/crm': 0.0003 } }, 'admin');
        await runner.run(trigger());
        expect((await runner.run(trigger())).status).toBe('ok');
        expect(await activity.overBudget(trigger())).toBe(false);
        expect((await activity.checkAlerts()).map((alert) => [alert.kind, alert.target, alert.threshold])).toEqual([['spend', 'project:acme/crm', 100]]);
    });

    it('says a key at its limit is exhausted until the next month; a subscription never is', async () => {
        const clock = { at: '2026-12-05T10:00:00.000Z' };
        const { runner, activity } = setup({ clock, answers: [{ confidence: 0.9 }] });
        await activity.budgets.set('acme', { keys: { vertex: 0.0002 } }, 'admin');
        expect(await activity.keyAvailable({ provider: 'vertex', kind: 'key' }, 'acme')).toBe(true);
        await runner.run(trigger());
        expect(await activity.keyAvailable({ provider: 'vertex', kind: 'key' }, 'acme')).toBe(false);
        expect(await activity.keyAvailable({ provider: 'runner', kind: 'subscription' }, 'acme')).toBe(true);
        clock.at = '2027-01-01T00:00:01.000Z';
        expect(await activity.keyAvailable({ provider: 'vertex', kind: 'key' }, 'acme')).toBe(true);
    });
});

describe('alerts (AC4)', () => {
    it('writes a spend alert once per month and threshold, the highest crossed, after the app was told', async () => {
        const { runner, activity, alerts, stores } = setup({ answers: [{ confidence: 0.9 }, { confidence: 0.9 }] });
        await activity.budgets.set('acme', { projects: { 'acme/crm': 0.0005 }, projectThresholds: { 'acme/crm': [50] } }, 'admin');
        await runner.run(trigger());
        expect((await activity.checkAlerts()).map((alert) => alert.id)).toEqual(['spend:2026-12:acme:project:acme/crm:50']);
        expect(await activity.checkAlerts()).toEqual([]);
        await runner.run(trigger());
        expect((await activity.checkAlerts()).map((alert) => alert.threshold)).toEqual([100]);
        expect(alerts).toHaveLength(2);
        expect((await stores.records.list<AgentAlert>(ALERTS)).every((alert) => alert.notifiedAt)).toBe(true);
    });

    it('CR-047: a project without its own thresholds alerts at those of the server (else 80), and always at the cap', async () => {
        const { runner, activity } = setup({ answers: [{ confidence: 0.9 }, { confidence: 0.9 }] });
        // One run spends half of this budget: below 80, no alert.
        await activity.budgets.set('acme', { projects: { 'acme/crm': 0.0005 } }, 'admin');
        await runner.run(trigger());
        expect(await activity.checkAlerts()).toEqual([]);
        expect((await activity.budgets.get('acme')).defaultThresholds).toEqual([80]);
        await runner.run(trigger());
        expect((await activity.checkAlerts()).map((alert) => alert.threshold)).toEqual([100]);
    });

    it('keeps no alert the app could not be told about, and tries it again', async () => {
        let fail = true;
        const { runner, activity, stores } = setup({ answers: [{ confidence: 0.9 }], activity: { onAlert: async () => { if (fail) throw new Error('mail down'); } } });
        await activity.budgets.set('acme', { keys: { vertex: 0.0001 } }, 'admin');
        await runner.run(trigger());
        expect(await activity.checkAlerts()).toEqual([]);
        expect(await stores.records.list(ALERTS)).toEqual([]);
        fail = false;
        expect((await activity.checkAlerts()).map((alert) => alert.kind)).toEqual(['spend']);
    });

    it('warns when the fallbacks of an agent the day before are above its rate', async () => {
        const clock = { at: '2026-12-04T10:00:00.000Z' };
        const { runner, activity } = setup({ clock, answers: [{ confidence: 0.3 }, { confidence: 0.9 }, { confidence: 0.9 }] });
        await runner.run(trigger());
        await runner.run(trigger());
        clock.at = '2026-12-05T08:00:00.000Z';
        const raised = await activity.checkAlerts();
        expect(raised).toEqual([expect.objectContaining({ id: 'fallbacks:2026-12-04:acme:leadClassifier', kind: 'fallbacks', value: 0.5, limit: 0.2 })]);
        await activity.closeAlert(raised[0].id, { organization: 'acme' }, 'admin');
        expect(await activity.alerts({ organization: 'acme' })).toEqual([]);
    });
});

describe('the review queue (AC5)', () => {
    it('queues a trigger below the threshold (not a chat), and a correction is checked against the schema', async () => {
        const { runner, activity, decisions } = setup({ answers: [{ confidence: 0.3 }, { confidence: 0.4 }, { confidence: 0.3 }, { confidence: 0.4 }] });
        const run = await runner.run(trigger());
        expect(run).toMatchObject({ status: 'below-threshold', reviewId: `r-${run.activityId}` });
        await runner.run({ ...trigger(), caller: { kind: 'chat', id: 'anna' } });
        const open = await activity.reviews({ organization: 'acme' });
        expect(open).toHaveLength(1);
        expect(open[0]).toMatchObject({ reason: 'below-threshold', project: 'crm', status: 'open' });
        await expect(activity.correct(open[0].id, { organization: 'acme' }, 'anna', { kind: 'maybe' })).rejects.toThrow(/kind/);
        const corrected = await activity.correct(open[0].id, { organization: 'acme' }, 'anna', { kind: 'spam' });
        expect(corrected).toMatchObject({ status: 'corrected', decidedBy: 'anna' });
        expect(decisions).toEqual([corrected]);
        await expect(activity.discard(open[0].id, { organization: 'acme' }, 'anna')).rejects.toThrow(/already corrected/);
        // Another organization does not see it.
        expect(await activity.reviews({ organization: 'other' })).toEqual([]);
    });

    it('with the queue off writes the row of a trigger below the threshold, without a review', async () => {
        const { runner, activity } = setup({ answers: [{ confidence: 0.3 }, { confidence: 0.4 }], activity: { queue: false } });
        const run = await runner.run(trigger());
        expect(run.status).toBe('below-threshold');
        expect(run.activityId).toBeTruthy();
        expect(run.reviewId).toBeUndefined();
        expect(await activity.reviews({ organization: 'acme' })).toEqual([]);
        const row = await activity.get(run.activityId!, { platform: true });
        expect(row).toMatchObject({ status: 'below-threshold' });
        expect(row?.reviewId).toBeUndefined();
    });

    it('runs the writes held back when a person approves a needs-approval', async () => {
        const { runner, activity, saved } = setup();
        const run = await runner.run({ agent: 'noter', input: { text: 'call back' }, caller: { kind: 'trigger', id: 'cron' }, context: where });
        expect(run.status).toBe('needs-approval');
        expect(saved).toEqual([]);
        const review = await activity.approve(run.reviewId!, { organization: 'acme' }, 'anna');
        expect(review).toMatchObject({ status: 'approved', applied: [{ tool: 'save_note', ok: true, output: { saved: true } }] });
        expect(saved).toEqual(['call back']);
    });
});

describe('corrections as examples, guidelines (AC6)', () => {
    it('puts the approved guidelines and the most alike corrections of the project in the prompt; a trial gets neither examples nor them', async () => {
        const { runner, activity, model } = setup({ answers: [{ confidence: 0.9 }, { confidence: 0.9 }, { confidence: 0.9 }, { confidence: 0.9 }] });
        const base = { agent: 'leadClassifier', command: 'run', organization: 'acme', project: 'crm', by: 'anna' };
        await activity.corrections.save({ ...base, input: { text: 'solar panels quote for the roof' }, original: { kind: 'spam' }, corrected: { kind: 'lead' } });
        await activity.corrections.save({ ...base, input: { text: 'win a prize now' }, original: { kind: 'lead' }, corrected: { kind: 'spam' } });
        await activity.corrections.save({ ...base, project: 'web', input: { text: 'solar panels elsewhere' }, corrected: { kind: 'spam' } });
        const proposal = await activity.propose({ agent: 'leadClassifier', context: where, proposed: ['A quote request is a lead.'], reason: 'r', by: 'anna' });
        await activity.decideProposal(proposal.id, where, true, 'admin');

        await runner.run(trigger({ text: 'a quote for solar panels' }));
        expect(model.systems[0]).toContain('- A quote request is a lead.');
        expect(model.systems[0]).toContain('solar panels quote for the roof');
        expect(model.systems[0]).not.toContain('elsewhere');
        expect(model.systems[0].indexOf('solar panels quote')).toBeLessThan(model.systems[0].indexOf('win a prize'));

        await runner.run(trigger(undefined, { options: { trial: true, guidelines: ['Only a signed order is a lead.'] } }));
        expect(model.systems[1]).toContain('Only a signed order is a lead.');
        expect(model.systems[1]).not.toContain('A quote request is a lead.');
        expect(model.systems[1]).not.toContain('Examples');
    });

    it('picks the examples by similarity, then by recency', () => {
        const correction = (id: string, text: string, at: string): AgentCorrection => ({ id, agent: 'a', command: 'run', input: { text }, corrected: {}, by: 'x', at });
        expect(inputSimilarity({ text: 'Solar panels' }, { text: 'solar PANELS!' })).toBe(1);
        const picked = pickExamples({ text: 'solar roof' }, [
            correction('old', 'solar roof', '2026-12-01'),
            correction('new', 'solar roof', '2026-12-03'),
            correction('far', 'invoice', '2026-12-04'),
        ], { max: 2 });
        expect(picked.map((item) => item.id)).toEqual(['new', 'old']);
    });
});

describe('the Reviewer (AC7)', () => {
    it('with enough errors proposes guidelines, tries them on the decided cases, and an approval supersedes the other proposals', async () => {
        // The Reviewer answers first; then the trial: for each case the current guidelines, then the proposed ones.
        const { runner, activity } = setup({
            answers: [
                { confidence: 0.9, lines: ['A request for a quote is a lead.', ''] },
                { confidence: 0.9, kind: 'spam' }, { confidence: 0.9, kind: 'lead' },
                { confidence: 0.9, kind: 'spam' }, { confidence: 0.9, kind: 'lead' },
                { confidence: 0.9, kind: 'spam' }, { confidence: 0.9, kind: 'spam' },
            ],
        });
        const base = { agent: 'leadClassifier', command: 'run', organization: 'acme', project: 'crm', by: 'anna' };
        expect(await activity.reviewAgent({ agent: 'leadClassifier', context: where, by: 'admin', run: runner.run })).toEqual({ errors: 0, skipped: 'not enough errors' });
        for (const text of ['quote for a roof', 'quote for panels', 'quote for a battery']) {
            await activity.corrections.save({ ...base, input: { text }, original: { kind: 'spam' }, corrected: { kind: 'lead' } });
        }
        const other = await activity.propose({ agent: 'leadClassifier', context: where, proposed: ['Something else.'], reason: 'r', by: 'anna' });
        const { proposal, errors } = await activity.reviewAgent({ agent: 'leadClassifier', context: where, by: 'admin', run: runner.run });
        expect(errors).toBe(3);
        expect(proposal).toMatchObject({ by: REVIEWER_AGENT, proposed: ['A request for a quote is a lead.'], status: 'open', errors: 3, trial: { cases: 3, before: 0, after: 2 } });

        await activity.decideProposal(proposal!.id, where, true, 'admin');
        expect((await activity.guidelines('leadClassifier', where))!.lines).toEqual(['A request for a quote is a lead.']);
        expect((await activity.proposals('leadClassifier', where)).find((item) => item.id === other.id)!.status).toBe('superseded');
        // The next round starts after its proposal: the same corrections are not errors again.
        expect((await activity.reviewAgent({ agent: 'leadClassifier', context: where, by: 'admin', run: runner.run })).skipped).toBe('not enough errors');
    });
});

describe('the routes (AC8)', () => {
    function server() {
        const stores = memoryStores();
        let who: AgenticoIdentity = { user: { id: 'app' }, role: 'platform', app: 'crm', organization: 'acme', project: 'crm' };
        const confidences = [0.3, 0.3, 0.9, 0.9, 0.9];
        const agentico = createAgenticoServer({
            identity: async () => who,
            ...stores,
            platformName: 'Test',
            basePath: '/api',
            naming: 'organization',
            agents: {
                code: [{ spec: classifier }],
                model: async () => ({ output: { confidence: confidences.shift() ?? 0.9, reason: 'r', result: { kind: 'lead' } }, inputTokens: 10, outputTokens: 10, paidBy: { provider: 'vertex', kind: 'key' } }),
                activity: { pricing: { models: { light: { input: 1, output: 1 } } } },
            },
        });
        const call = async (as: AgenticoIdentity, method: string, path: string, body?: unknown) => {
            who = as;
            const response = await agentico.handle(new Request(`http://studio/api${path}`, { method, ...(body ? { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } } : {}) }));
            return { status: response.status, body: await response.json() as Record<string, any> };
        };
        const app: AgenticoIdentity = { user: { id: 'app' }, role: 'platform', app: 'crm', organization: 'acme', project: 'crm' };
        const admin: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app: 'crm', organization: 'acme', project: 'crm' };
        const anna: AgenticoIdentity = { user: { id: 'anna' }, role: 'member', app: 'crm', organization: 'acme', project: 'crm' };
        const stranger: AgenticoIdentity = { user: { id: 'eve' }, role: 'admin', app: 'crm', organization: 'other', project: 'crm' };
        return { call, app, admin, anna, stranger, agentico };
    }

    it('filters by who asks: a member sees only its runs, an admin its organization, budgets for admins', async () => {
        const { call, app, admin, anna, stranger } = server();
        const triggered = await call(app, 'POST', '/agents/leadClassifier/run', { input: { text: 'quote' }, caller: { kind: 'trigger', id: 'mail' } });
        expect(triggered.body.run.status).toBe('below-threshold');
        await call(anna, 'POST', '/agents/leadClassifier/run', { input: { text: 'mine' } });

        expect((await call(admin, 'GET', '/agents/-/activity')).body.activity).toHaveLength(2);
        const mine = (await call(anna, 'GET', '/agents/-/activity')).body.activity;
        expect(mine.map((row: AgentActivity) => row.caller.id)).toEqual(['anna']);
        expect((await call(anna, 'GET', `/agents/-/activity/${triggered.body.run.activityId}`)).status).toBe(404);
        expect((await call(stranger, 'GET', '/agents/-/activity')).body.activity).toEqual([]);
        expect((await call(admin, 'GET', '/agents/-/activity?caller=trigger')).body.activity).toHaveLength(1);

        expect((await call(anna, 'GET', '/agents/-/budgets')).status).toBe(403);
        const set = await call(admin, 'PUT', '/agents/-/budgets', { projects: { 'acme/crm': 5 } });
        expect(set.body).toMatchObject({ budgets: { projects: { 'acme/crm': 5 } }, spend: { projects: { 'acme/crm': 0.00004 } } });
        expect((await call(admin, 'PUT', '/agents/-/budgets', { projects: { x: -1 } })).status).toBe(400);
        expect((await call(stranger, 'GET', '/agents/-/budgets')).body.budgets).toEqual({});
        // At the budget: a trigger stops, a person runs only having confirmed it.
        await call(admin, 'PUT', '/agents/-/budgets', { projects: { 'acme/crm': 0.00001 } });
        expect((await call(app, 'POST', '/agents/leadClassifier/run', { input: { text: 'x' }, caller: { kind: 'trigger', id: 'mail' } })).body.run.error).toBe('over-budget');
        expect((await call(anna, 'POST', '/agents/leadClassifier/run', { input: { text: 'x' } })).body.run.error).toBe('over-budget');
        expect((await call(anna, 'POST', '/agents/leadClassifier/run', { input: { text: 'x' }, options: { confirmOverBudget: true } })).body.run.status).not.toBe('error');
    });

    it('lets the people of the organization decide the queue, and gives the overview', async () => {
        const { call, app, admin, anna, stranger } = server();
        const triggered = await call(app, 'POST', '/agents/leadClassifier/run', { input: { text: 'quote' }, caller: { kind: 'trigger', id: 'mail' } });
        const reviews = (await call(anna, 'GET', '/agents/-/reviews')).body.reviews;
        expect(reviews).toHaveLength(1);
        expect((await call(stranger, 'POST', `/agents/-/reviews/${reviews[0].id}/discard`)).status).toBe(404);
        const corrected = await call(anna, 'POST', `/agents/-/reviews/${reviews[0].id}/correct`, { corrected: { kind: 'spam' } });
        expect(corrected.body.review.status).toBe('corrected');
        expect((await call(anna, 'POST', `/agents/-/reviews/${reviews[0].id}/approve`)).status).toBe(409);

        const rerun = await call(admin, 'POST', `/agents/-/activity/${triggered.body.run.activityId}/rerun`, {});
        expect(rerun.body.run).toMatchObject({ status: 'ok', agent: 'leadClassifier' });

        const overview = (await call(admin, 'GET', '/agents/-/overview')).body;
        expect(overview).toMatchObject({ activity: { runs: 2, byStatus: { 'below-threshold': 1, ok: 1 } }, review: { open: 0 }, spend: { spend: { total: 0.00004 } } });

        expect((await call(admin, 'GET', '/agents/-/guidelines/leadClassifier')).body).toEqual({ guidelines: null, proposals: [] });
        const proposed = await call(anna, 'POST', '/agents/-/proposals/leadClassifier', { proposed: ['A quote is a lead.'], reason: 'seen twice' });
        expect((await call(anna, 'POST', `/agents/-/proposals/leadClassifier/${proposed.body.proposal.id}/approve`)).status).toBe(403);
        expect((await call(admin, 'POST', `/agents/-/proposals/leadClassifier/${proposed.body.proposal.id}/approve`)).body.proposal.status).toBe('approved');
        expect((await call(admin, 'GET', '/agents/-/guidelines/leadClassifier')).body.guidelines.lines).toEqual(['A quote is a lead.']);
        expect((await call(admin, 'POST', '/agents/-/review/leadClassifier')).body).toEqual({ errors: 1, skipped: 'not enough errors' });
        expect((await call(admin, 'POST', '/agents/-/forget', { refs: { subject: 'x' } })).status).toBe(403);
        expect((await call(app, 'POST', '/agents/-/forget', { refs: { subject: 'x' } })).body).toEqual({ activity: 0, corrections: 0, reviews: 0 });
    });
});

describe('CR-048: no thresholds of the organization', () => {
    it('refuses them: the thresholds are of each project', async () => {
        const { activity } = setup({ answers: [] });
        await expect(activity.budgets.set('acme', { thresholds: [50] } as never, 'admin')).rejects.toThrow('projectThresholds');
        await activity.budgets.set('acme', { projects: { 'acme/crm': 1 }, projectThresholds: { 'acme/crm': [50] } }, 'admin');
        const kept = (await activity.budgets.get('acme')).budgets;
        expect(kept).toMatchObject({ projects: { 'acme/crm': 1 }, projectThresholds: { 'acme/crm': [50] } });
        expect(kept).not.toHaveProperty('thresholds');
    });
});

describe('CR-048: the thresholds of an organization kept before', () => {
    it('become those of each project with a budget, once, and the record keeps no thresholds of its own', async () => {
        const { activity, stores } = setup({ answers: [] });
        await stores.records.put('agentico_budgets', { id: 'acme', projects: { 'acme/crm': 5, 'acme/site': 3 }, projectThresholds: { 'acme/site': [90] }, thresholds: [75, 50] });
        const read = (await activity.budgets.get('acme')).budgets;
        expect(read).toMatchObject({ projects: { 'acme/crm': 5, 'acme/site': 3 }, projectThresholds: { 'acme/crm': [50, 75], 'acme/site': [90] } });
        expect(read).not.toHaveProperty('thresholds');
        expect(await stores.records.get('agentico_budgets', 'acme')).not.toHaveProperty('thresholds');
        // What the panel reads it may write back.
        const { projects, projectThresholds } = read;
        await activity.budgets.set('acme', { ...(projects ? { projects } : {}), ...(projectThresholds ? { projectThresholds } : {}) }, 'admin');
    });
});
