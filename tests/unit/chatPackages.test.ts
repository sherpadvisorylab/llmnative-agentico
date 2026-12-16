import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { findSubagentManifest, registerCrossAgentTools, registerPackageDestination, registerSubagents, subagentAppOptions, type SubagentManifest } from '../../src';
import { chatPackageId, workflowGroupOf, fieldsText, getChatPackageTools, notifyRunDecided, runCard, runCardData, setChatPackages, withRun, withRunEvent, type ChatPackagesLabels, type ChatRunCardData } from '../../src/domain/chatPackages';
import { zodOfAgentSchema } from '../../src/domain/agentSchemaZod';
import type { AgentRun } from '../../src/domain/agentRun';
import type { AgentSchema } from '../../src/domain/agentSchema';
import type { PackagesState, PackageView } from '../../src/domain/runnerPackages';
import { createOrchestratorAgentDefinition, createLoadedToolsStore, type OrchestratorAgentContext } from '../../src/domain/orchestrator/agenticoOrchestratorAgent';

// CR-055: the packages of other apps on the runner in the chat — agents as remote subagents, tools as tools of the
// orchestrator, only those switched on that work, never those of the app twice.

const labels: ChatPackagesLabels = { running: '{label} ({app}) on the runner', failed: 'Failed: {error}', once: 'Once.', belowThreshold: 'Below', confidence: '{percent}%', done: 'Done.' };
const orchestratorLabels = { unavailable: 'AI off', continueWithoutAi: 'go on', preparing: 'Preparing {label}…', collecting: 'Collecting {label}…' };
const lead: AgentSchema = { type: 'object', properties: { text: { type: 'string', description: 'The lead' } }, required: ['text'] };
const category: AgentSchema = { type: 'object', properties: { category: { type: 'string', enum: ['hot', 'cold'] } }, required: ['category'] };

const view = (over: Partial<PackageView>): PackageView => ({
    kind: 'agent', name: 'crm/classifier', owner: 'crm', own: false, version: '1.0.0', label: 'Classifier', description: 'Sorts the leads.',
    status: 'ready', active: true, writes: false,
    commands: [{ name: 'classify', summary: 'Sorts one lead', inputSchema: lead, outputSchema: category }],
    ...over,
});

const state: PackagesState = {
    runner: { id: 'r1', name: 'Runner A' },
    editable: true,
    packages: [
        view({}),
        view({ name: 'crm/off', label: 'Off', active: false }),
        view({ name: 'crm/broken', label: 'Broken', status: 'broken' }),
        view({ name: 'cms/own', owner: 'cms', own: true, label: 'Own' }),
        view({ kind: 'tool', name: 'crm/lookup', label: 'lookup', description: 'Finds a company.', commands: undefined, inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] }, outputSchema: { type: 'object', properties: { id: { type: 'string' } } } }),
        view({ kind: 'tool', name: 'crm/notify', label: 'notify', description: 'Sends a mail.', writes: true, commands: undefined, inputSchema: { type: 'object' }, outputSchema: { type: 'object' } }),
    ],
};

const run = (over: Partial<AgentRun>): AgentRun => ({
    status: 'ok', agent: 'crm/classifier', command: 'classify', fallback: false, attempts: [], at: '2026-12-11T10:00:00.000Z',
    usage: { model: 'anthropic/sonnet', paidBy: { provider: 'anthropic', account: 'team', kind: 'subscription' }, inputTokens: 10, outputTokens: 5, durationMs: 100, fingerprint: 'crm/classifier#runner' },
    ...over,
});

const own: SubagentManifest = {
    id: 'theme', label: 'Theme', icon: 'bot', description: 'Themes.', crossAgentToolIds: [],
    commands: [{ name: 'extract', summary: 'Extract', inputSchema: z.object({}), outputSchema: z.object({}), describeOutput: () => '' }],
    definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
    toParams: (input) => input,
};

function client(answer: AgentRun = run({ result: { category: 'hot' }, confidence: 0.92, reason: 'Asked for a quote.', runId: 'r-1' })) {
    return { run: vi.fn(async () => answer) };
}

function turnOf(manifest: SubagentManifest, params: Record<string, unknown>, first = true) {
    const steps: Array<{ id: string; status: string }> = [];
    const cards: unknown[] = [];
    const turn = manifest.definition.executor!.turn({
        params: manifest.toParams(params), context: {}, text: '', first, signal: new AbortController().signal,
        onText: () => undefined, onReasoning: () => undefined, onStep: (step) => steps.push(step), onCard: (card) => cards.push(card), onQuestions: async () => [],
    });
    return { turn, steps, cards };
}

afterEach(() => {
    setChatPackages(null, null, labels);
    registerSubagents([]);
    registerCrossAgentTools();
});

describe('the packages of other apps in the chat', () => {
    it('offers only those of other apps, switched on and working', () => {
        setChatPackages(state, client(), labels);
        expect(findSubagentManifest('crm__classifier')?.label).toBe('Classifier · crm');
        expect(findSubagentManifest('crm__off')).toBeUndefined();
        expect(findSubagentManifest('crm__broken')).toBeUndefined();
        expect(findSubagentManifest('cms__own')).toBeUndefined();
        expect(getChatPackageTools().map((tool) => tool.name)).toEqual(['crm__lookup', 'crm__notify']);
        expect(chatPackageId('crm/classifier')).toBe('crm__classifier');
    });

    it('an agent runs once on the runner: a step, the card of its result, who paid', async () => {
        const runner = client();
        setChatPackages(state, runner, labels);
        const manifest = findSubagentManifest('crm__classifier')!;
        const { turn, steps, cards } = turnOf(manifest, { command: 'classify', input: { text: 'Need a quote' } });
        const answer = await turn;
        expect(runner.run).toHaveBeenCalledWith('agent', 'crm/classifier', { text: 'Need a quote' }, 'classify');
        expect(steps.map((step) => step.status)).toEqual(['running', 'done']);
        expect(cards[0]).toMatchObject({ title: 'Classifier', badge: { label: '92%' }, data: { category: 'hot' } });
        expect(answer).toMatchObject({ text: 'Asked for a quote.', result: { category: 'hot' }, outcome: { status: 'ok', model: 'anthropic/sonnet', paidBy: { provider: 'anthropic', account: 'team', kind: 'subscription' } } });
        // A follow-up does not run it again.
        expect((await turnOf(manifest, { command: 'classify', input: {} }, false).turn).text).toBe('Once.');
        expect(runner.run).toHaveBeenCalledTimes(1);
    });

    it('below the threshold the card says so; a failed run is a text, not an exception', async () => {
        setChatPackages(state, client(run({ status: 'below-threshold', result: { category: 'cold' }, confidence: 0.4 })), labels);
        const below = turnOf(findSubagentManifest('crm__classifier')!, { command: 'classify', input: { text: 'x' } });
        await below.turn;
        expect(below.cards[0]).toMatchObject({ badge: { label: 'Below', variant: 'warning' } });

        setChatPackages(state, client(run({ status: 'error', error: 'unavailable', detail: 'no-credit until 12:00' })), labels);
        const failed = turnOf(findSubagentManifest('crm__classifier')!, { command: 'classify', input: { text: 'x' } });
        expect(await failed.turn).toMatchObject({ text: 'Failed: no-credit until 12:00', outcome: { status: 'no-credit' } });
        expect(failed.steps.at(-1)!.status).toBe('error');
    });

    it('a destination of the app takes the output of a package', () => {
        setChatPackages(state, client(), labels);
        expect(subagentAppOptions(findSubagentManifest('crm__classifier')!)).toEqual({ destinationIds: [] });
        registerPackageDestination('crm/classifier', 'lead-category');
        expect(subagentAppOptions(findSubagentManifest('crm__classifier')!)).toEqual({ destinationIds: ['lead-category'] });
    });

    it('the orchestrator: an agent on the runner runs in line (CR-060), the tools in a generic chat', async () => {
        registerSubagents([own]);
        const runner = client();
        setChatPackages(state, runner, labels);
        const definition = createOrchestratorAgentDefinition(orchestratorLabels);
        const params = { userGoal: 'sort it', pageContext: null, scopedSubagentId: null };
        const context = definition.buildContext(params) as OrchestratorAgentContext;
        const tools = definition.getTools!(params, context);
        expect(tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(['theme_extract', 'crm__classifier_classify', 'crm__lookup', 'crm__notify']));
        // CR-060: it runs now, its card in the chat, its outcome to the model in this turn: no handoff, no step.
        const cards: unknown[] = [];
        const tool = tools.find((item) => item.name === 'crm__classifier_classify')!;
        const outcome = await tool.execute({ text: 'Need a quote' }, { card: (card) => cards.push(card), signal: new AbortController().signal });
        expect(runner.run).toHaveBeenCalledWith('agent', 'crm/classifier', { text: 'Need a quote' }, 'classify');
        expect(outcome).toEqual({ status: 'ok', result: { category: 'hot' }, reason: 'Asked for a quote.' });
        expect(tool.outputSchema.safeParse(outcome).success).toBe(true);
        expect(context.handoff.current).toBeNull();
        expect(cards).toHaveLength(1);
        // A sub agent of the browser is still a step (CR-033).
        await tools.find((item) => item.name === 'theme_extract')!.execute({});
        expect(context.handoff.current).toEqual({ subagentId: 'theme', command: 'extract', params: {} });
        expect(tools.find((tool) => tool.name === 'crm__notify')!.needsApproval).toBe(true);
        expect(tools.find((tool) => tool.name === 'crm__lookup')!.needsApproval).toBeUndefined();
    });

    it('CR-060: a run launched in line shows its card as it starts; an error goes back to the model', async () => {
        const started: ChatRunCardData[] = [];
        const launched = {
            run: vi.fn(),
            launch: vi.fn(async () => run({ status: 'running', runner: { runId: 'run-9', runnerId: 'r1' } })),
            runEvents: async function* () { yield { type: 'run' as const, run: run({ status: 'ok', result: { category: 'cold' }, runner: { runId: 'run-9', runnerId: 'r1' } }) }; },
            getRun: vi.fn(),
        };
        setChatPackages(state, launched as never, labels);
        const definition = createOrchestratorAgentDefinition(orchestratorLabels);
        const params = { userGoal: 'sort it', pageContext: null, scopedSubagentId: null };
        const tool = definition.getTools!(params, definition.buildContext(params) as OrchestratorAgentContext).find((item) => item.name === 'crm__classifier_classify')!;
        const outcome = await tool.execute({ text: 'Cold call' }, { card: (card) => { const data = runCardData(card); if (data) started.push(data); }, signal: new AbortController().signal });
        expect(started).toEqual([expect.objectContaining({ runId: 'run-9', status: 'running', input: { text: 'Cold call' } })]);
        expect(outcome).toMatchObject({ status: 'ok', result: { category: 'cold' } });

        setChatPackages(state, { run: vi.fn(async () => { throw new Error('runner down'); }) } as never, labels);
        const failing = createOrchestratorAgentDefinition(orchestratorLabels).getTools!(params, definition.buildContext(params) as OrchestratorAgentContext).find((item) => item.name === 'crm__classifier_classify')!;
        expect(await failing.execute({ text: 'x' })).toEqual({ status: 'error', error: 'Failed: runner down' });
    });

    it('CR-060: in the menu "/" a package is app/agent, chosen by that name or by its id; a sub agent may name its levels', async () => {
        const { chosenSubagent } = await import('../../src/presentation/slashSubagents');
        const { slashNameOf } = await import('../../src/domain/subagentRegistry');
        registerSubagents([{ ...own, id: 'playbook__delivery__alex', slashName: 'playbook/delivery/alex' } as SubagentManifest]);
        setChatPackages(state, client(), labels);
        expect(slashNameOf('crm__classifier')).toBe('crm/classifier');
        expect(chosenSubagent('/crm/classifier sort this')).toBe('crm__classifier');
        expect(chosenSubagent('/crm__classifier sort this')).toBe('crm__classifier');
        expect(slashNameOf('playbook__delivery__alex')).toBe('playbook/delivery/alex');
        expect(chosenSubagent('/playbook/delivery/alex review #3')).toBe('playbook__delivery__alex');
        expect(chosenSubagent('/crm/nope x')).toBeUndefined();
    });

    it('CR-060: an agent of a workflow only (chat: false) is no sub agent of the chat; one of the app may run in line', async () => {
        setChatPackages({ ...state, packages: [...state.packages, view({ name: 'crm/worker', label: 'Worker', chat: false })] }, client(), labels);
        expect(findSubagentManifest('crm__worker')).toBeUndefined();
        expect(findSubagentManifest('crm__classifier')).toBeDefined();
        const cards: unknown[] = [];
        const role = {
            ...own, id: 'playbook__delivery__alex', inline: true,
            commands: [{ name: 'turn', summary: 'A turn', inputSchema: z.object({ issue: z.number() }), outputSchema: z.object({}), describeOutput: () => '' }],
            definition: { ...own.definition, executor: { turn: async ({ params, onCard }: any) => { onCard?.({ id: 'c1', title: 'Alex' }); return { text: 'Moved on.', result: { issue: params.issue, next: 'tes' } }; } } },
        } as SubagentManifest;
        registerSubagents([role]);
        const definition = createOrchestratorAgentDefinition(orchestratorLabels);
        const params = { userGoal: 'review', pageContext: null, scopedSubagentId: null };
        const context = definition.buildContext(params) as OrchestratorAgentContext;
        const tool = definition.getTools!(params, context).find((item) => item.name === 'playbook__delivery__alex_turn')!;
        expect(await tool.execute({ issue: 377 }, { card: (card) => cards.push(card), signal: new AbortController().signal })).toEqual({ status: 'ok', result: { issue: 377, next: 'tes' }, reason: 'Moved on.' });
        expect(cards).toEqual([{ id: 'c1', title: 'Alex' }]);
        expect(context.handoff.current).toBeNull();
    });

    it('CR-060: a result to read: plain values on a line, rows as a table, the rest as indented JSON', () => {
        const text = fieldsText({ total: 2, rows: [{ from: '/a', to: '/b|c' }, { from: '/x', to: '/y' }], meta: { deep: { n: 1 } } });
        expect(text).toContain('- **total**: 2');
        expect(text).toContain('| from | to |\n| --- | --- |\n| /a | /b\\|c |\n| /x | /y |');
        expect(text).toContain('**meta**\n\n```json\n{\n  "deep": {\n    "n": 1\n  }\n}\n```');
        expect(fieldsText([{ a: 1 }])).toBe('| a |\n| --- |\n| 1 |');
        expect(fieldsText('plain')).toBe('`plain`');
    });

    it('the Pages decide where the agents are offered; the others are loaded on request', () => {
        registerSubagents([own]);
        setChatPackages(state, client(), labels);
        const loaded = createLoadedToolsStore();
        const definition = createOrchestratorAgentDefinition(orchestratorLabels, { loaded });
        const elsewhere = { userGoal: '', pageContext: null, scopedSubagentId: null, route: { subagentIds: ['theme'], toolNames: [] } };
        let tools = definition.getTools!(elsewhere, definition.buildContext(elsewhere) as OrchestratorAgentContext);
        expect(tools.map((tool) => tool.name)).not.toContain('crm__classifier_classify');
        expect(tools.find((tool) => tool.name === 'load_tools')!.description).toContain('crm__classifier: Classifier · crm');
        const offering = { ...elsewhere, route: { subagentIds: ['theme', 'crm__classifier'], toolNames: [] } };
        tools = definition.getTools!(offering, definition.buildContext(offering) as OrchestratorAgentContext);
        expect(tools.map((tool) => tool.name)).toContain('crm__classifier_classify');
    });

    it('a tool runs on the runner; a failed run is an error of the tool', async () => {
        const runner = client(run({ agent: 'crm/lookup', command: '', result: { id: 'c-1' } }));
        setChatPackages(state, runner, labels);
        const lookup = getChatPackageTools().find((tool) => tool.name === 'crm__lookup')!;
        expect(await lookup.execute({ name: 'Acme' })).toEqual({ id: 'c-1' });
        expect(runner.run).toHaveBeenCalledWith('tool', 'crm/lookup', { name: 'Acme' });
        setChatPackages(state, client(run({ status: 'error', error: 'unavailable', detail: 'timeout' })), labels);
        await expect(getChatPackageTools()[0]!.execute({ name: 'Acme' })).rejects.toThrow('timeout');
    });

    it('turns the schemas of a package into Zod', () => {
        const schema = zodOfAgentSchema({ type: 'object', properties: { n: { type: 'number', minimum: 1 }, tags: { type: 'array', items: { type: 'string' } }, kind: { type: 'string', enum: ['a', 'b'] } }, required: ['n'] });
        expect(schema.safeParse({ n: 2, tags: ['x'], kind: 'a', extra: true }).success).toBe(true);
        expect(schema.safeParse({ n: 0 }).success).toBe(false);
        expect(schema.safeParse({ tags: [] }).success).toBe(false);
        expect(schema.safeParse({ n: 1, kind: 'c' }).success).toBe(false);
    });
});

// CR-056: a run on the runner launched without waiting, followed by its stream; in the background the chat goes on.
describe('runs on the runner followed in the chat', () => {
    type Item = { type: 'event'; event: { seq: number; at: string; type: string; [key: string]: unknown } } | { type: 'run'; run: AgentRun };
    /** A backend of 0.66: launches, streams what the test gives, one list per stream asked. */
    function launching(streams: Item[][], launched: AgentRun = run({ status: 'queued', runner: { runId: 'run_1', runnerId: 'r1' } })) {
        const asked: Array<number | undefined> = [];
        const client = {
            run: vi.fn(async () => run({})),
            launch: vi.fn(async () => launched),
            getRun: vi.fn(async () => run({ status: 'ok', result: { category: 'cold' }, runner: { runId: 'run_1', runnerId: 'r1' } })),
            runEvents: vi.fn(async function* (_id: string, after?: number) {
                asked.push(after);
                for (const item of streams.shift() ?? []) yield item;
            }),
            approveRun: vi.fn(async () => run({ status: 'running' })),
            rejectRun: vi.fn(async () => run({ status: 'running' })),
            cancelRun: vi.fn(async () => run({ status: 'cancelled' })),
        };
        return { client, asked };
    }
    const ev = (seq: number, type: string, more: Record<string, unknown> = {}): Item => ({ type: 'event', event: { seq, at: '', type, ...more } });
    const done = (more: Partial<AgentRun> = {}): Item => ({ type: 'run', run: run({ status: 'ok', result: { category: 'hot' }, confidence: 0.9, runner: { runId: 'run_1', runnerId: 'r1' }, ...more }) });

    it('waits for the outcome, shows the tools it calls, and the card follows it', async () => {
        const { client } = launching([[ev(1, 'status', { status: 'running' }), ev(2, 'tool-call', { id: 'c1', tool: 'crm/lookup' }), ev(3, 'tool-result', { id: 'c1', tool: 'crm/lookup', status: 'ok' }), ev(4, 'status', { status: 'ok' }), done()]]);
        setChatPackages(state, client, labels);
        const { turn, steps, cards } = turnOf(findSubagentManifest('crm__classifier')!, { command: 'classify', input: { text: 'Quote' } });
        const outcome = await turn;
        expect(client.launch).toHaveBeenCalledWith({ kind: 'agent', name: 'crm/classifier', input: { text: 'Quote' }, command: 'classify' });
        expect(outcome).toMatchObject({ result: { category: 'hot' } });
        expect(steps).toEqual(expect.arrayContaining([{ id: 'c1', label: 'crm/lookup', status: 'done' }]));
        const card = cards.at(-1) as { id: string; data: { agenticoRun: Record<string, unknown> } };
        expect(card.id).toBe('package-run-run_1');
        expect(card.data.agenticoRun).toMatchObject({ runId: 'run_1', status: 'ok', after: 4, tools: [{ id: 'c1', tool: 'crm/lookup', status: 'ok' }], result: { category: 'hot' } });
    });

    it('in the background the chat goes on at once; the card is there to follow it', async () => {
        const { client } = launching([]);
        setChatPackages(state, { ...client, launch: vi.fn(async () => run({ status: 'queued', runner: { runId: 'run_9', runnerId: 'r1', background: true } })) }, { ...labels, launched: 'In background: {runId}' });
        const { turn, cards } = turnOf(findSubagentManifest('crm__classifier')!, { command: 'classify', input: { text: 'Quote', background: true } });
        expect(await turn).toMatchObject({ text: 'In background: run_9', result: { runId: 'run_9' } });
        expect(cards).toEqual([{ id: 'package-run-run_9', title: 'Classifier', data: { agenticoRun: { runId: 'run_9', kind: 'agent', name: 'crm/classifier', label: 'Classifier', status: 'queued', input: { text: 'Quote' }, command: 'classify', background: true } } }]);
    });

    it('a run that holds writes waits for the person, then goes on from its last event', async () => {
        const { client, asked } = launching([
            [ev(1, 'status', { status: 'running' }), ev(2, 'approval-required', { write: { id: 'w1', tool: 'crm/notify', input: { to: 'x' }, status: 'pending' } }), ev(3, 'status', { status: 'needs-approval' }), done({ status: 'needs-approval' })],
            [ev(4, 'status', { status: 'running' }), ev(5, 'status', { status: 'ok' }), done()],
        ]);
        setChatPackages(state, client, labels);
        const { turn, cards } = turnOf(findSubagentManifest('crm__classifier')!, { command: 'classify', input: { text: 'Quote' } });
        await vi.waitFor(() => expect((cards.at(-1) as any).data.agenticoRun.writes).toHaveLength(1));
        notifyRunDecided('run_1');
        expect(await turn).toMatchObject({ result: { category: 'hot' } });
        expect(asked).toEqual([undefined, 3]);
    });

    it('a tool in the background answers with its run and has its card; otherwise it waits for its output', async () => {
        const { client } = launching([[ev(1, 'status', { status: 'ok' }), done({ result: { id: 'c-1' } })]], run({ status: 'queued', runner: { runId: 'run_1', runnerId: 'r1' } }));
        setChatPackages(state, client, labels);
        const lookup = getChatPackageTools().find((tool) => tool.name === 'crm__lookup')!;
        expect(await lookup.execute({ name: 'Acme' })).toEqual({ id: 'c-1' });
        expect(client.launch).toHaveBeenLastCalledWith({ kind: 'tool', name: 'crm/lookup', input: { name: 'Acme' } });
        const out = await lookup.execute({ name: 'Acme', background: true });
        expect(out).toMatchObject({ runId: 'run_1', background: true });
        expect(lookup.card!({}, out)).toMatchObject({ id: 'package-run-run_1', data: { agenticoRun: { kind: 'tool', background: true } } });
    });

    it('the agents "harness" of the app are in the chat, with a backend that launches', () => {
        const harness: PackagesState = { ...state, packages: [...state.packages, view({ name: 'cms/builder', owner: 'cms', own: true, label: 'Builder', execution: 'harness', tools: ['cms/read_sitemap'] })] };
        setChatPackages(harness, launching([]).client, labels);
        expect(findSubagentManifest('cms__builder')?.label).toBe('Builder · cms');
        expect(findSubagentManifest('cms__own')).toBeUndefined();
        setChatPackages(harness, client(), labels);
        expect(findSubagentManifest('cms__builder')).toBeUndefined();
    });

    it('the card of a run follows its events: tools, writes, status, outcome', () => {
        let data = runCardData(runCard({ runId: 'r', kind: 'agent', name: 'crm/x', label: 'X', status: 'queued' }))!;
        data = withRunEvent(data, { seq: 1, at: '', type: 'tool-call', id: 'c1', tool: 'crm/lookup' });
        data = withRunEvent(data, { seq: 2, at: '', type: 'tool-result', id: 'c1', tool: 'crm/lookup', status: 'held' });
        data = withRunEvent(data, { seq: 3, at: '', type: 'status', status: 'running' });
        expect(data).toMatchObject({ status: 'running', after: 3, tools: [{ id: 'c1', status: 'held' }] });
        expect(withRun(data, run({ status: 'error', detail: 'timeout' }))).toMatchObject({ status: 'error', error: 'timeout' });
        expect(runCardData({ data: { other: 1 } })).toBeNull();
    });
});

describe('the heading of an agent of a package in "/"', () => {
    it('is the workflow it is an agent of, with its app; else none (its app then)', () => {
        const state = { packages: [
            view({ kind: 'workflow', name: 'shop/delivery', owner: 'shop', label: 'Delivery', agents: ['shop/anna'] }),
            view({ name: 'shop/anna', owner: 'shop', label: 'Anna (analyst)' }),
        ] } as unknown as PackagesState;
        expect(workflowGroupOf(state, 'shop/anna')).toBe('Delivery (shop)');
        expect(workflowGroupOf(state, 'crm/classifier')).toBeUndefined();
        setChatPackages(state, client(), labels);
        const anna = findSubagentManifest(chatPackageId('shop/anna'));
        expect(anna).toMatchObject({ slashLabel: 'Anna (analyst)', slashGroup: 'Delivery (shop)' });
        setChatPackages(null, null, labels);
    });
});
