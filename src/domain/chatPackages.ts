// CR-055: the packages of other apps on the runner, in the chat. The agents and tools the organization switched on (and
// that work) become subagents and tools of the orchestrator: an agent is a remote subagent (CR-003) whose one turn is a
// run on the runner, its result a card; a tool runs on the runner, after the approval of the person when it writes.
// Those of the app are already there (its subagents and tools): never twice.
//
// CR-056 (runner 2.8): a run is launched without waiting and followed by its stream. Its card (`data.agenticoRun`) follows
// it by itself in the chat (RunnerRunCard): what it does, the writes it holds with Approve / Reject, Cancel, its outcome,
// also once the chat is opened again. In the background the chat goes on at once; otherwise the turn waits for the
// outcome (and for the person, when the run holds writes). The agents "harness" of the app are in the chat too: they only
// run on the runner.
import { interpolate } from '@llmnative/react';
import { z } from 'zod';
import type { AgentDefinition, AgentExecutorStep, AgentRunOutcome, AgentTool } from './agentDefinition';
import { isRunSettled, type AgentRun, type AgentWrite } from './agentRun';
import { zodOfAgentSchema } from './agentSchemaZod';
import type { AgentCard } from './messageParts';
import type { PackageKind, PackagesState, PackageView } from './runnerPackages';
import type { SubagentManifest } from './subagentManifest';
import { setPackageSubagents } from './subagentRegistry';

/** CR-056: an event of a run on the runner, as the runner says it. */
export type ChatRunEvent = { seq: number; at: string; type: string; status?: string; [key: string]: unknown };
export type ChatRunStreamItem = { type: 'event'; event: ChatRunEvent } | { type: 'run'; run: AgentRun };

/** Who runs a package: `backend.packages` of the browser. */
export interface ChatPackagesClient {
    run(kind: PackageKind, name: string, input: Record<string, unknown>, command?: string): Promise<AgentRun>;
    // CR-056: absent with a backend before 0.66 — the runs are then synchronous, as before.
    launch?(request: { kind: PackageKind; name: string; input: Record<string, unknown>; command?: string; chat?: string; background?: boolean; resume?: string }): Promise<AgentRun>;
    getRun?(runId: string): Promise<AgentRun>;
    runEvents?(runId: string, after?: number, signal?: AbortSignal): AsyncIterable<ChatRunStreamItem>;
    cancelRun?(runId: string): Promise<AgentRun>;
    approveRun?(runId: string, ids?: string[]): Promise<AgentRun>;
    rejectRun?(runId: string, reason?: string, ids?: string[]): Promise<AgentRun>;
    forgetChat?(chat: string): Promise<void>;
}

/** CR-056: what the card of a run keeps of it (`AgentCardPart.data.agenticoRun`), saved with the chat. */
export interface ChatRunCardData {
    runId: string;
    kind: PackageKind;
    /** `<owner>/<name>`. */
    name: string;
    label: string;
    background?: boolean;
    status: AgentRun['status'];
    /** The last event seen: the stream goes on from there. */
    after?: number;
    /** The tools it called, in order. */
    tools?: Array<{ id: string; tool: string; status: 'running' | 'ok' | 'error' | 'held' }>;
    writes?: AgentWrite[];
    result?: unknown;
    confidence?: number;
    reason?: string;
    error?: string;
    /** CR-058: the input and command of an agent launched (what its destinations receive). */
    input?: Record<string, unknown>;
    command?: string;
    /** CR-058: the destinations applied to its result, by id. */
    applied?: string[];
}

/** CR-056: the card of a run: what it is and where it is (the card follows the rest by itself). */
export function runCard(data: ChatRunCardData): AgentCard {
    return { id: `package-run-${data.runId}`, title: data.label, data: { agenticoRun: data } };
}

/** CR-056: the data of the card of a run, from its card (none: not the card of a run). */
export function runCardData(card: { data?: Record<string, unknown> }): ChatRunCardData | null {
    const data = card.data?.agenticoRun as ChatRunCardData | undefined;
    return data && typeof data.runId === 'string' ? data : null;
}

/** CR-056: the card of a run once an event of its stream came. */
export function withRunEvent(data: ChatRunCardData, event: ChatRunEvent): ChatRunCardData {
    const next: ChatRunCardData = { ...data, after: Math.max(data.after ?? 0, event.seq) };
    if (event.type === 'status' && typeof event.status === 'string') next.status = event.status as AgentRun['status'];
    if (event.type === 'tool-call' && typeof event.id === 'string') {
        next.tools = [...(data.tools ?? []).filter((tool) => tool.id !== event.id), { id: event.id, tool: String(event.tool), status: 'running' }];
    }
    if (event.type === 'tool-result' && typeof event.id === 'string') {
        const status = event.status === 'error' ? 'error' : event.status === 'held' ? 'held' : 'ok';
        next.tools = (data.tools ?? []).map((tool) => (tool.id === event.id ? { ...tool, status } : tool));
    }
    if (event.type === 'approval-required' && event.write && typeof event.write === 'object') {
        const write = event.write as AgentWrite;
        next.writes = [...(data.writes ?? []).filter((item) => item.id !== write.id), write];
    }
    return next;
}

/** CR-056: the card of a run with its outcome (or where it is, as the server says). */
export function withRun(data: ChatRunCardData, run: AgentRun): ChatRunCardData {
    return {
        ...data,
        status: run.status,
        ...(run.writes ? { writes: run.writes } : {}),
        ...(run.result !== undefined ? { result: run.result } : {}),
        ...(typeof run.confidence === 'number' ? { confidence: run.confidence } : {}),
        ...(run.reason ? { reason: run.reason } : {}),
        ...(run.status === 'error' ? { error: run.detail ?? run.error ?? 'error' } : {}),
    };
}

// ── CR-056: a turn waiting for the person, told when they decided on the card ──

const decided = new Map<string, Set<() => void>>();
/** The card of a run says the person decided on its writes (or cancelled it): who waits goes on. */
export function notifyRunDecided(runId: string): void {
    for (const resolve of decided.get(runId) ?? []) resolve();
    decided.delete(runId);
}
function waitRunDecided(runId: string, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const set = decided.get(runId) ?? new Set();
        const done = () => { signal?.removeEventListener('abort', stop); resolve(); };
        const stop = () => { set.delete(done); reject(new Error('stopped')); };
        set.add(done);
        decided.set(runId, set);
        signal?.addEventListener('abort', stop, { once: true });
    });
}

/**
 * CR-056: follows a launched run until its outcome: the stream from where it is (again after a cut, or after the person
 * decided on its writes). Gives the outcome; `onData` hears each change of its card, `onStep` the tools it calls.
 */
export async function followRun(client: ChatPackagesClient, start: ChatRunCardData, hooks: { onData?(data: ChatRunCardData): void; onStep?(step: AgentExecutorStep): void; signal?: AbortSignal } = {}): Promise<AgentRun> {
    let data = start;
    for (let attempt = 0; ; attempt++) {
        if (hooks.signal?.aborted) throw new Error('stopped');
        let final: AgentRun | null = null;
        try {
            for await (const item of client.runEvents!(data.runId, data.after, hooks.signal)) {
                if (item.type === 'run') {
                    final = item.run;
                    data = withRun(data, item.run);
                } else {
                    data = withRunEvent(data, item.event);
                    if (item.event.type === 'tool-call' && typeof item.event.id === 'string') hooks.onStep?.({ id: item.event.id, label: String(item.event.tool), status: 'running' });
                    if (item.event.type === 'tool-result' && typeof item.event.id === 'string') hooks.onStep?.({ id: item.event.id, label: String(item.event.tool), status: item.event.status === 'error' ? 'error' : 'done' });
                }
                hooks.onData?.(data);
            }
        } catch (error) {
            if (hooks.signal?.aborted) throw error;
            // A cut: again from the last event, a little later.
            await new Promise((resolve) => setTimeout(resolve, Math.min(1000 * 2 ** Math.min(attempt, 4), 15_000)));
            continue;
        }
        if (final?.status === 'needs-approval') {
            await waitRunDecided(data.runId, hooks.signal);
            continue;
        }
        if (final && isRunSettled(final.status)) return final;
        // The stream ended without an outcome: as the server has it.
        const now = await client.getRun!(data.runId);
        data = withRun(data, now);
        hooks.onData?.(data);
        if (now.status === 'needs-approval') {
            await waitRunDecided(data.runId, hooks.signal);
            continue;
        }
        if (isRunSettled(now.status)) return now;
    }
}

/** What the chat says of a package at work (the `agentico` i18n namespace). */
export interface ChatPackagesLabels {
    /** CR-056, to the model: a run launched in the background. `{runId}`. */
    launched?: string;
    /** CR-056, to the model: the description of the parameter `background`. */
    backgroundParam?: string;
    /** CR-056, to the model: the description of the parameter `resume`. */
    resumeParam?: string;
    /** `{label}`, `{app}`. */
    running: string;
    /** `{error}`. */
    failed: string;
    /** An agent of a package answers once: a follow-up asks to run it again. */
    once: string;
    belowThreshold: string;
    /** `{percent}`. */
    confidence: string;
    done: string;
}

/** The name the chat gives a package: `crm/classifier` → `crm__classifier` (the names of the tools of a model take no `/`). */
export const chatPackageId = (name: string) => name.replace('/', '__');

type PackageParams = { command?: string; input?: Record<string, unknown>; background?: boolean; resume?: string };

/** CR-056: the chat a run is launched from (its work area on the runner), as Agentico says it. */
let chatOf: () => string | undefined = () => undefined;
export function setChatPackagesChat(next: (() => string | undefined) | null): void {
    chatOf = next ?? (() => undefined);
}

const textOf = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

const scalar = (value: unknown) => value === null || ['string', 'number', 'boolean'].includes(typeof value);
const isRecord = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
/** A cell of a Markdown table: one line, its pipes escaped. */
const cell = (value: unknown) => (value === undefined ? '' : String(value)).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|');
const jsonBlock = (value: unknown) => `\`\`\`json\n${JSON.stringify(value, null, 2)}\n\`\`\``;
/** CR-060: rows the chat shows as a table: objects of plain values, a few columns. */
const TABLE_ROWS = 50;
const TABLE_COLUMNS = 8;
function tableOf(rows: unknown[]): string | null {
    if (!rows.length || rows.length > TABLE_ROWS || !rows.every((row) => isRecord(row) && Object.values(row).every(scalar))) return null;
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row as Record<string, unknown>)))];
    if (columns.length > TABLE_COLUMNS) return null;
    return [
        `| ${columns.map(cell).join(' | ')} |`,
        `| ${columns.map(() => '---').join(' | ')} |`,
        ...rows.map((row) => `| ${columns.map((column) => cell((row as Record<string, unknown>)[column])).join(' | ')} |`),
    ].join('\n');
}

/**
 * The fields of a result as Markdown, to read (CR-060): a plain value on its line, a list of rows as a table, anything
 * else as indented JSON.
 */
export function fieldsText(result: unknown): string {
    if (Array.isArray(result)) return tableOf(result) ?? jsonBlock(result);
    if (!isRecord(result)) return `\`${textOf(result)}\``;
    return Object.entries(result).map(([key, value]) => {
        if (scalar(value)) return `- **${key}**: ${textOf(value)}`;
        const table = Array.isArray(value) ? tableOf(value) : null;
        return `**${key}**\n\n${table ?? jsonBlock(value)}`;
    }).join('\n\n');
}

function outcomeOf(run: AgentRun): AgentRunOutcome {
    const paid = run.usage.paidBy;
    return {
        status: run.status === 'error' ? (run.detail?.startsWith('no-credit') ? 'no-credit' : 'failed') : 'ok',
        usage: { inputTokens: run.usage.inputTokens, outputTokens: run.usage.outputTokens, ...(run.usage.costUsd !== undefined ? { costUsd: run.usage.costUsd } : {}) },
        ...(paid ? { paidBy: { provider: paid.provider, account: paid.account ?? '', kind: paid.kind } } : {}),
        ...(run.usage.model ? { model: run.usage.model } : {}),
        ...(run.usage.resolvedModel ? { resolvedModel: run.usage.resolvedModel } : {}),
    };
}

/** An agent of another app as a remote subagent: one run on the runner, its result a card (and what destinations take). */
export function packageSubagent(pkg: PackageView, client: ChatPackagesClient, labels: ChatPackagesLabels, slashGroup?: string): SubagentManifest<PackageParams, Record<string, never>, unknown> {
    const label = `${pkg.label} · ${pkg.owner}`;
    const definition: AgentDefinition<PackageParams, Record<string, never>, unknown> = {
        buildContext: () => ({}),
        buildPrompt: () => '',
        buildFollowUpPrompt: (text) => text,
        parseResponse: () => null,
        fallback: () => undefined,
        offersFallback: false,
        executor: {
            async turn({ params, first, onStep, onCard, signal }) {
                if (!first) return { text: labels.once };
                const step = { id: 'package-run', label: interpolate(labels.running, { label: pkg.label, app: pkg.owner }) };
                onStep({ ...step, status: 'running' });
                let run: AgentRun;
                try {
                    if (client.launch && client.runEvents) {
                        const chat = chatOf();
                        run = await client.launch({ kind: 'agent', name: pkg.name, input: params.input ?? {}, ...(params.command ? { command: params.command } : {}), ...(chat ? { chat } : {}), ...(params.background ? { background: true } : {}), ...(params.resume ? { resume: params.resume } : {}) });
                        if (run.runner && !isRunSettled(run.status)) {
                            const start: ChatRunCardData = { runId: run.runner.runId, kind: 'agent', name: pkg.name, label: pkg.label, status: run.status, input: params.input ?? {}, ...(params.command ? { command: params.command } : {}), ...(params.background ? { background: true } : {}) };
                            onCard?.(runCard(start));
                            if (params.background) {
                                onStep({ ...step, status: 'done' });
                                return { text: interpolate(labels.launched ?? 'Launched in the background (run {runId}).', { runId: run.runner.runId }), result: { runId: run.runner.runId, status: run.status } };
                            }
                            run = await followRun(client, start, { onData: (data) => onCard?.(runCard(data)), onStep, signal });
                        }
                    } else {
                        run = await client.run('agent', pkg.name, params.input ?? {}, params.command);
                    }
                } catch (error) {
                    onStep({ ...step, status: 'error' });
                    return { text: interpolate(labels.failed, { error: error instanceof Error ? error.message : String(error) }), outcome: { status: 'failed' } };
                }
                if (run.status === 'error' || run.status === 'cancelled') {
                    onStep({ ...step, status: 'error' });
                    return { text: interpolate(labels.failed, { error: run.status === 'cancelled' ? 'cancelled' : run.detail ?? run.error ?? 'error' }), outcome: outcomeOf(run) };
                }
                onStep({ ...step, status: 'done' });
                const below = run.status === 'below-threshold';
                // CR-056: a run launched has its card already, with its outcome.
                if (!run.runner) onCard?.({
                    id: `package-${run.runId ?? run.at}`,
                    title: pkg.label,
                    ...(below
                        ? { badge: { label: labels.belowThreshold, variant: 'warning' as const } }
                        : typeof run.confidence === 'number' ? { badge: { label: interpolate(labels.confidence, { percent: String(Math.round(run.confidence * 100)) }), variant: 'light' as const } } : {}),
                    body: fieldsText(run.result),
                    details: `\`\`\`json\n${JSON.stringify(run.result ?? null, null, 2)}\n\`\`\``,
                    ...(run.result && typeof run.result === 'object' && !Array.isArray(run.result) ? { data: run.result as Record<string, unknown> } : {}),
                });
                return { text: run.reason || labels.done, result: run.result, outcome: outcomeOf(run) };
            },
        },
    };
    return {
        id: chatPackageId(pkg.name),
        label,
        // In "/": its name under the heading of its workflow, else of its app.
        slashLabel: pkg.label,
        slashGroup: slashGroup ?? pkg.owner,
        icon: 'bot',
        description: pkg.description,
        version: pkg.version,
        commandInParams: true,
        commands: (pkg.commands ?? []).map((command) => ({
            name: command.name,
            summary: command.summary,
            inputSchema: client.launch ? withRunParams(zodOfAgentSchema(command.inputSchema), labels) : zodOfAgentSchema(command.inputSchema),
            outputSchema: zodOfAgentSchema(command.outputSchema),
            describeOutput: () => JSON.stringify(command.outputSchema),
        })),
        definition,
        toParams: (given) => {
            // CR-056: `background` and `resume` are the chat's, not the input of the package.
            const { background, resume, ...input } = ((given as PackageParams).input ?? {}) as Record<string, unknown>;
            return { ...(given as PackageParams), input, ...(background === true ? { background: true } : {}), ...(typeof resume === 'string' && resume ? { resume } : {}) };
        },
        deriveHistoryTitle: () => label,
    };
}

/** CR-056: the input of a package with the parameters of the chat: `background` (asked by the person), `resume`. */
function withRunParams(schema: z.ZodTypeAny, labels: ChatPackagesLabels, resume = true): z.ZodTypeAny {
    if (!(schema instanceof z.ZodObject)) return schema;
    return schema.extend({
        background: z.boolean().optional().describe(labels.backgroundParam ?? 'true only when the person asked to do it in the background'),
        ...(resume ? { resume: z.string().optional().describe(labels.resumeParam ?? 'the runId of an earlier run in the background to go on with') } : {}),
    });
}

/** A tool of another app as a tool of the chat: it runs on the runner; one that writes waits for the person. */
export function packageTool(pkg: PackageView, client: ChatPackagesClient, labels: ChatPackagesLabels): AgentTool {
    const launches = Boolean(client.launch && client.runEvents);
    return {
        name: chatPackageId(pkg.name),
        description: `${pkg.description} (${pkg.owner})`,
        inputSchema: launches ? withRunParams(zodOfAgentSchema(pkg.inputSchema), labels, false) : zodOfAgentSchema(pkg.inputSchema),
        // In the background its answer is the run, not the output of the tool.
        outputSchema: launches ? z.unknown() : zodOfAgentSchema(pkg.outputSchema),
        effect: pkg.writes ? 'write' : 'read',
        ...(pkg.writes ? { needsApproval: true } : {}),
        describeInvocation: () => interpolate(labels.running, { label: pkg.label, app: pkg.owner }),
        async execute(given) {
            if (!launches) {
                const run = await client.run('tool', pkg.name, given);
                if (run.status === 'error') throw new Error(run.detail ?? run.error ?? 'error');
                return run.result;
            }
            const { background, ...input } = given as Record<string, unknown> & { background?: unknown };
            let run = await client.launch!({ kind: 'tool', name: pkg.name, input, ...(background === true ? { background: true } : {}) });
            if (run.runner && !isRunSettled(run.status)) {
                const start: ChatRunCardData = { runId: run.runner.runId, kind: 'tool', name: pkg.name, label: pkg.label, status: run.status, ...(background === true ? { background: true } : {}) };
                if (background === true) return { runId: run.runner.runId, status: run.status, background: true, note: interpolate(labels.launched ?? 'Launched in the background (run {runId}).', { runId: run.runner.runId }) };
                run = await followRun(client, start);
            }
            if (run.status === 'error' || run.status === 'cancelled') throw new Error(run.status === 'cancelled' ? 'cancelled' : run.detail ?? run.error ?? 'error');
            return run.result;
        },
        // CR-056: launched in the background, its card follows it in the chat.
        card: (_input, output) => {
            const out = output as { runId?: unknown; background?: unknown; status?: unknown } | undefined;
            if (!out || typeof out.runId !== 'string' || out.background !== true) return undefined;
            return runCard({ runId: out.runId, kind: 'tool', name: pkg.name, label: pkg.label, status: (out.status as AgentRun['status']) ?? 'queued', background: true });
        },
    };
}

/**
 * The packages the chat offers: active, working, not of this app — CR-056: and the agents "harness" of the app, which
 * only run on the runner (its other agents and tools are in the chat already).
 */
export const chatPackagesOf = (state: PackagesState | null) => (state?.packages ?? []).filter((pkg) => pkg.active && pkg.status === 'ready' && (!pkg.own || (pkg.kind === 'agent' && pkg.execution === 'harness')));

// ── What the chat has now ─────────────────────────────────────────────────────────────────────────

let tools: AgentTool[] = [];
let current: ChatPackagesClient | null = null;
let version = 0;
let reload: (() => Promise<void>) | null = null;
const listeners = new Set<() => void>();

/** The heading of an agent in "/": the workflow it is an agent of, with its app (`Software delivery (playbook)`). */
export function workflowGroupOf(state: PackagesState | null, agent: string): string | undefined {
    const workflow = (state?.packages ?? []).find((pkg) => pkg.kind === 'workflow' && pkg.agents?.includes(agent));
    return workflow ? `${workflow.label} (${workflow.owner})` : undefined;
}

/** Sets the packages the chat offers (an empty state: none). */
export function setChatPackages(state: PackagesState | null, client: ChatPackagesClient | null, labels: ChatPackagesLabels): void {
    current = client;
    // CR-056: an agent "harness" needs runs that wait for a person, followed by their stream (runner 2.8).
    const offered = client ? chatPackagesOf(state).filter((pkg) => pkg.execution !== 'harness' || Boolean(client.launch)) : [];
    // CR-060: an agent of a workflow only (`chat: false`) is never a sub agent of the chat.
    const agents = offered.filter((pkg) => pkg.kind === 'agent' && pkg.commands?.length && pkg.chat !== false).map((pkg) => packageSubagent(pkg, client!, labels, workflowGroupOf(state, pkg.name)));
    const offeredAgents = offered.filter((pkg) => pkg.kind === 'agent' && pkg.chat !== false);
    setPackageSubagents(agents, Object.fromEntries(offeredAgents.map((pkg) => [chatPackageId(pkg.name), pkg.name])), offeredAgents.filter((pkg) => pkg.own).map((pkg) => chatPackageId(pkg.name)));
    tools = offered.filter((pkg) => pkg.kind === 'tool').map((pkg) => packageTool(pkg, client!, labels));
    version++;
    for (const listener of listeners) listener();
}

/** CR-056: who runs the packages of the chat (the cards of the runs follow them with it). */
export const getChatPackagesClient = (): ChatPackagesClient | null => current;

/** CR-056: the work areas of the runs of a chat go on the runner (the chat was archived). */
export async function forgetChatPackages(chat: string): Promise<void> {
    await current?.forgetChat?.(chat).catch(() => undefined);
}

/** The tools of other apps the chat offers. */
export const getChatPackageTools = (): readonly AgentTool[] => tools;
/** Changes each time the packages of the chat change. */
export const chatPackagesVersion = () => version;
export function subscribeChatPackages(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}
/** Who reads the packages again (Agentico, where the backend has them). */
export function setChatPackagesReload(next: (() => Promise<void>) | null): void {
    reload = next;
}
/** Reads the packages of the chat again (e.g. after a package was switched on or off). */
export async function reloadChatPackages(): Promise<void> {
    await reload?.();
}
