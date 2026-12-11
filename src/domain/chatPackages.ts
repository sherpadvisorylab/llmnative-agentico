// CR-055: the packages of other apps on the runner, in the chat. The agents and tools the organization switched on (and
// that work) become subagents and tools of the orchestrator: an agent is a remote subagent (CR-003) whose one turn is a
// run on the runner, its result a card; a tool runs on the runner, after the approval of the person when it writes.
// Those of the app are already there (its subagents and tools): never twice.
import { interpolate } from '@llmnative/react';
import type { AgentDefinition, AgentRunOutcome, AgentTool } from './agentDefinition';
import type { AgentRun } from './agentRun';
import { zodOfAgentSchema } from './agentSchemaZod';
import type { PackageKind, PackagesState, PackageView } from './runnerPackages';
import type { SubagentManifest } from './subagentManifest';
import { setPackageSubagents } from './subagentRegistry';

/** Who runs a package: `backend.packages` of the browser. */
export interface ChatPackagesClient {
    run(kind: PackageKind, name: string, input: Record<string, unknown>, command?: string): Promise<AgentRun>;
}

/** What the chat says of a package at work (the `agentico` i18n namespace). */
export interface ChatPackagesLabels {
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

type PackageParams = { command?: string; input?: Record<string, unknown> };

const textOf = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value));

/** The fields of a result as Markdown, one line each (objects as JSON). */
function fieldsText(result: unknown): string {
    if (!result || typeof result !== 'object' || Array.isArray(result)) return `\`${textOf(result)}\``;
    return Object.entries(result as Record<string, unknown>).map(([key, value]) => `- **${key}**: ${textOf(value)}`).join('\n');
}

function outcomeOf(run: AgentRun): AgentRunOutcome {
    const paid = run.usage.paidBy;
    return {
        status: run.status === 'error' ? (run.detail?.startsWith('no-credit') ? 'no-credit' : 'failed') : 'ok',
        usage: { inputTokens: run.usage.inputTokens, outputTokens: run.usage.outputTokens, ...(run.usage.costUsd !== undefined ? { costUsd: run.usage.costUsd } : {}) },
        ...(paid ? { paidBy: { provider: paid.provider, account: paid.account ?? '', kind: paid.kind } } : {}),
        ...(run.usage.model ? { model: run.usage.model } : {}),
    };
}

/** An agent of another app as a remote subagent: one run on the runner, its result a card (and what destinations take). */
export function packageSubagent(pkg: PackageView, client: ChatPackagesClient, labels: ChatPackagesLabels): SubagentManifest<PackageParams, Record<string, never>, unknown> {
    const label = `${pkg.label} · ${pkg.owner}`;
    const definition: AgentDefinition<PackageParams, Record<string, never>, unknown> = {
        buildContext: () => ({}),
        buildPrompt: () => '',
        buildFollowUpPrompt: (text) => text,
        parseResponse: () => null,
        fallback: () => undefined,
        offersFallback: false,
        executor: {
            async turn({ params, first, onStep, onCard }) {
                if (!first) return { text: labels.once };
                const step = { id: 'package-run', label: interpolate(labels.running, { label: pkg.label, app: pkg.owner }) };
                onStep({ ...step, status: 'running' });
                let run: AgentRun;
                try {
                    run = await client.run('agent', pkg.name, params.input ?? {}, params.command);
                } catch (error) {
                    onStep({ ...step, status: 'error' });
                    return { text: interpolate(labels.failed, { error: error instanceof Error ? error.message : String(error) }), outcome: { status: 'failed' } };
                }
                if (run.status === 'error') {
                    onStep({ ...step, status: 'error' });
                    return { text: interpolate(labels.failed, { error: run.detail ?? run.error ?? 'error' }), outcome: outcomeOf(run) };
                }
                onStep({ ...step, status: 'done' });
                const below = run.status === 'below-threshold';
                onCard?.({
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
        icon: 'bot',
        description: pkg.description,
        version: pkg.version,
        commandInParams: true,
        commands: (pkg.commands ?? []).map((command) => ({
            name: command.name,
            summary: command.summary,
            inputSchema: zodOfAgentSchema(command.inputSchema),
            outputSchema: zodOfAgentSchema(command.outputSchema),
            describeOutput: () => JSON.stringify(command.outputSchema),
        })),
        definition,
        toParams: (given) => given as PackageParams,
        deriveHistoryTitle: () => label,
    };
}

/** A tool of another app as a tool of the chat: it runs on the runner; one that writes waits for the person. */
export function packageTool(pkg: PackageView, client: ChatPackagesClient, labels: ChatPackagesLabels): AgentTool {
    return {
        name: chatPackageId(pkg.name),
        description: `${pkg.description} (${pkg.owner})`,
        inputSchema: zodOfAgentSchema(pkg.inputSchema),
        outputSchema: zodOfAgentSchema(pkg.outputSchema),
        effect: pkg.writes ? 'write' : 'read',
        ...(pkg.writes ? { needsApproval: true } : {}),
        describeInvocation: () => interpolate(labels.running, { label: pkg.label, app: pkg.owner }),
        async execute(input) {
            const run = await client.run('tool', pkg.name, input);
            if (run.status === 'error') throw new Error(run.detail ?? run.error ?? 'error');
            return run.result;
        },
    };
}

/** The packages of other apps the chat offers: active, working, not of this app. */
export const chatPackagesOf = (state: PackagesState | null) => (state?.packages ?? []).filter((pkg) => !pkg.own && pkg.active && pkg.status === 'ready');

// ── What the chat has now ─────────────────────────────────────────────────────────────────────────

let tools: AgentTool[] = [];
let version = 0;
let reload: (() => Promise<void>) | null = null;
const listeners = new Set<() => void>();

/** Sets the packages the chat offers (an empty state: none). */
export function setChatPackages(state: PackagesState | null, client: ChatPackagesClient | null, labels: ChatPackagesLabels): void {
    const offered = client ? chatPackagesOf(state) : [];
    const agents = offered.filter((pkg) => pkg.kind === 'agent' && pkg.commands?.length).map((pkg) => packageSubagent(pkg, client!, labels));
    setPackageSubagents(agents, Object.fromEntries(offered.filter((pkg) => pkg.kind === 'agent').map((pkg) => [chatPackageId(pkg.name), pkg.name])));
    tools = offered.filter((pkg) => pkg.kind === 'tool').map((pkg) => packageTool(pkg, client!, labels));
    version++;
    for (const listener of listeners) listener();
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
