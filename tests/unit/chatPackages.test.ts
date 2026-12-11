import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { findSubagentManifest, registerCrossAgentTools, registerPackageDestination, registerSubagents, subagentAppOptions, type SubagentManifest } from '../../src';
import { chatPackageId, getChatPackageTools, setChatPackages, type ChatPackagesLabels } from '../../src/domain/chatPackages';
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

    it('the orchestrator: a handoff per command with the command in the params, the tools in a generic chat', async () => {
        registerSubagents([own]);
        setChatPackages(state, client(), labels);
        const definition = createOrchestratorAgentDefinition(orchestratorLabels);
        const params = { userGoal: 'sort it', pageContext: null, scopedSubagentId: null };
        const context = definition.buildContext(params) as OrchestratorAgentContext;
        const tools = definition.getTools!(params, context);
        expect(tools.map((tool) => tool.name)).toEqual(expect.arrayContaining(['theme_extract', 'crm__classifier_classify', 'crm__lookup', 'crm__notify']));
        await tools.find((tool) => tool.name === 'crm__classifier_classify')!.execute({ text: 'Need a quote' });
        expect(context.handoff.current).toEqual({ subagentId: 'crm__classifier', command: 'classify', params: { command: 'classify', input: { text: 'Need a quote' } } });
        expect(tools.find((tool) => tool.name === 'crm__notify')!.needsApproval).toBe(true);
        expect(tools.find((tool) => tool.name === 'crm__lookup')!.needsApproval).toBeUndefined();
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
