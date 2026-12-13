// AgentDefinition of the Agentico orchestrator — see ../agentDefinition.ts for the contract. Its
// "result" is never used by the user directly: either conversation text (kind: 'chat', still
// collecting parameters) or a handoff (kind: 'handoff') that the caller (Agentico.tsx) turns into
// a SubagentRunner on the chosen subagent.
//
// Agentico knows no concrete subagent or tool: the handoff tools are generated from the registry
// (registerSubagents) and the data-collection tools come from the host (registerCrossAgentTools).
import { interpolate, proxyFetch } from '@llmnative/react';
import { z } from 'zod';
import type { AgentDefinition, AgentTool } from '../agentDefinition';
import { getChatSubagents, findSubagentManifest, packageTwinOf } from '../subagentRegistry';
import { getChatPackageTools } from '../chatPackages';
import { renderRegistryCli } from '../cli/renderManifestCli';
import { createCrossAgentTools } from '../crossAgentTools';
import { getAgenticoPrompts } from '../prompts';
import { inlineOutcomeSchema, runInline, runsInline } from './inlineSubagent';
import {
    buildOrchestratorPrompt,
    describeOrchestratorResponseContract,
    parseOrchestratorResponse,
    type OrchestratorHandoff,
    type OrchestratorResult,
} from './prompt';

export interface OrchestratorAgentParams {
    /** The opening message — the user's free request, or a goal pre-seeded from a subagent card. */
    userGoal: string;
    /** "Where the user is now" (see useAgenticoPageContext), captured once at run(). */
    pageContext: string | null;
    /** Subagent the starting page is pinned to, `null` for a generic chat. Restricts the
     * cross-agent tools to the ones that subagent declares (SubagentManifest.crossAgentToolIds). */
    scopedSubagentId: string | null;
    /** CR-023: what the routing offers on the current path (see routing.ts), `null` = everything.
     * The subagent the conversation is scoped to is offered anyway, with the tools it uses
     * (`toolsOf`, else its manifest). */
    route?: { subagentIds: string[] | null; toolNames: string[] | null; toolsOf?: Record<string, string[]> } | null;
    /** The subagents the chat of the organization does not offer (nor load): only the one it is scoped to. */
    off?: readonly string[];
}

export interface OrchestratorAgentContext {
    cliCatalog: string;
    /** Written by the execute() of the handoff tool invoked in this turn and read by parseResponse:
     * the only way a tool call outcome reaches parseResponse, which only sees the final text.
     * Reset every turn — a handoff is valid only for the turn that invoked it. */
    handoff: { current: OrchestratorHandoff | null };
    /** Complete outputs of the cross-agent tools of this conversation (see crossAgentTools.ts). */
    collected: Record<string, unknown>;
}

/**
 * CR-033: what the person had loaded with `load_tools` in this session (subagents and tools not offered on the page),
 * kept by the host of the session (OrchestratorRunner) across messages and pages. `version` changes with each change.
 */
export interface LoadedToolsStore {
    get(): { subagentIds: string[]; toolNames: string[] };
    add(loaded: { subagentIds: string[]; toolNames: string[] }): void;
    /** CR-060: whether a sub agent or a tool is loaded already. */
    has?(name: string): boolean;
    version(): number;
}

/** A store of loaded tools kept in memory (the session's), with a callback for who shows them. */
export function createLoadedToolsStore(onChange?: (loaded: { subagentIds: string[]; toolNames: string[] }) => void) {
    let loaded = { subagentIds: [] as string[], toolNames: [] as string[] };
    let version = 0;
    const set = (next: typeof loaded) => {
        loaded = next;
        version++;
        onChange?.(loaded);
    };
    return {
        get: () => loaded,
        version: () => version,
        has: (name: string) => loaded.subagentIds.includes(name) || loaded.toolNames.includes(name),
        add(more: { subagentIds: string[]; toolNames: string[] }) {
            const subagentIds = [...new Set([...loaded.subagentIds, ...more.subagentIds])];
            const toolNames = [...new Set([...loaded.toolNames, ...more.toolNames])];
            if (subagentIds.length !== loaded.subagentIds.length || toolNames.length !== loaded.toolNames.length) set({ subagentIds, toolNames });
        },
        /** Taken away by the person (its chip). */
        remove(name: string) {
            if (!loaded.subagentIds.includes(name) && !loaded.toolNames.includes(name)) return;
            set({ subagentIds: loaded.subagentIds.filter((id) => id !== name), toolNames: loaded.toolNames.filter((tool) => tool !== name) });
        },
        clear() {
            if (loaded.subagentIds.length || loaded.toolNames.length) set({ subagentIds: [], toolNames: [] });
        },
    };
}

/** User-facing labels of the orchestrator (from the `agentico` i18n namespace). */
export interface OrchestratorLabels {
    /** Chat message used when the AI is not available. */
    unavailable: string;
    /** Log line of "continue without AI". */
    continueWithoutAi: string;
    /** Tool call label while a handoff is prepared — `{label}` = subagent label. */
    preparing: string;
    /** "Thinking" label of the turn that requested the handoff — `{label}` = subagent label. */
    collecting: string;
    /** CR-033: tool call label of `load_tools` — `{names}` = what it loads. */
    loading?: string;
    /** CR-060: tool call label while a sub agent runs in line — `{label}` = subagent label. */
    running?: string;
}

/** The subagents the orchestrator offers — in its catalog and in its tools alike: the ones the routing
 * offers on the current path (CR-023, all without routing), but one for a page only (onlyWhenAnchored,
 * CR-003) only when the conversation is scoped to it. The scoped subagent is always offered. CR-058: an agent on the
 * runner of the app is offered where its twin of the browser is (`cms/theme` where `theme` is). */
function offeredSubagents(params: Pick<OrchestratorAgentParams, 'scopedSubagentId' | 'route' | 'off'>, loaded: readonly string[] = []) {
    const allowed = params.route?.subagentIds ?? null;
    return getChatSubagents().filter((manifest) => {
        const twin = packageTwinOf(manifest.id);
        if (params.scopedSubagentId === manifest.id || (twin && params.scopedSubagentId === twin)) return true;
        if (manifest.onlyWhenAnchored || params.off?.includes(manifest.id)) return false;
        return allowed === null || allowed.includes(manifest.id) || loaded.includes(manifest.id) || Boolean(twin && allowed.includes(twin));
    });
}

/** CR-033: the subagents `load_tools` can load: registered, not offered on the page, not only for an anchored page. */
function loadableSubagents(params: Pick<OrchestratorAgentParams, 'scopedSubagentId' | 'route' | 'off'>, loaded: readonly string[]) {
    const offered = offeredSubagents(params, loaded);
    return getChatSubagents().filter((manifest) => !manifest.onlyWhenAnchored && !params.off?.includes(manifest.id) && !offered.includes(manifest));
}

/** CR-033: the section of the prompt with what `load_tools` can load; empty when there is nothing. */
function loadableSection(params: Pick<OrchestratorAgentParams, 'scopedSubagentId' | 'route'>, loaded: readonly string[]): string {
    const loadable = loadableSubagents(params, loaded);
    if (!loadable.length) return '';
    const prompts = getAgenticoPrompts();
    return `\n\n${prompts.loadableHeading ?? '## Tools you can load with load_tools'}\n${loadable.map((manifest) => `- ${manifest.id}: ${manifest.label} — ${manifest.description}`).join('\n')}`;
}

export function createOrchestratorAgentDefinition(
    labels: OrchestratorLabels,
    // CR-033: with a store, the tools not offered on the page can be loaded on request (`load_tools`).
    options: { loaded?: LoadedToolsStore } = {},
): AgentDefinition<OrchestratorAgentParams, OrchestratorAgentContext, OrchestratorResult> {
    const loadedNow = () => options.loaded?.get() ?? { subagentIds: [], toolNames: [] };
    return {
        ...(options.loaded ? { reloadTools: { version: () => options.loaded!.version(), get continuePrompt() { return getAgenticoPrompts().loadToolsContinue ?? 'Go on.'; } } } : {}),
        buildContext(params) {
            return {
                cliCatalog: renderRegistryCli(offeredSubagents(params)),
                handoff: { current: null },
                collected: {},
            };
        },

        buildPrompt(params, { cliCatalog }) {
            const catalog = options.loaded ? cliCatalog + loadableSection(params, loadedNow().subagentIds) : cliCatalog;
            return buildOrchestratorPrompt(params.userGoal, catalog, params.pageContext);
        },

        // CR-033: each message carries where the person is now and what is offered there (D1: a block at the head of
        // the message, never a system message that changes), read from the parameters of this turn.
        // CR-034: who the orchestrator is and how it answers never change: the system prompt of a harness that takes one.
        buildSystemPrompt() {
            const prompts = getAgenticoPrompts();
            return `${prompts.orchestratorIntro}\n\n${describeOrchestratorResponseContract()}`;
        },

        // CR-034: with the system prompt, the first message is where the person is, their request and what is offered.
        buildFirstMessage(params, _context, text) {
            const prompts = getAgenticoPrompts();
            const loaded = loadedNow().subagentIds;
            const where = params.pageContext ? `${prompts.currentPageHeading ?? prompts.pageContextHeading}\n${params.pageContext}\n\n---\n\n` : '';
            const more = options.loaded ? loadableSection(params, loaded) : '';
            // Started again in the middle of the chat (`text` empty): the request is in the chat so far, after this.
            const request = text ? `${prompts.userRequestHeading}\n${text}\n\n` : '';
            return `${where}${request}${prompts.toolsHeading}\n${renderRegistryCli(offeredSubagents(params, loaded))}${more}`;
        },

        buildFollowUpPrompt(userText, params) {
            const prompts = getAgenticoPrompts();
            const where = params.pageContext ? `${prompts.currentPageHeading ?? prompts.pageContextHeading}\n${params.pageContext}\n\n---\n\n` : '';
            const loaded = loadedNow().subagentIds;
            const more = options.loaded ? loadableSection(params, loaded) : '';
            return `${where}${userText}\n\n${describeOrchestratorResponseContract()}\n\n${prompts.toolsHeading}\n${renderRegistryCli(offeredSubagents(params, loaded))}${more}`;
        },

        parseResponse(raw, _params, context) {
            const handoff = context.handoff.current;
            context.handoff.current = null; // consumed — must not survive into the next turn
            return parseOrchestratorResponse(raw, handoff);
        },

        fallback() {
            return { kind: 'chat', message: labels.unavailable };
        },

        // The fallback is never a real handoff (it cannot guess the subagent without AI), only a
        // message to read: without this hook "continue without AI" would show nothing.
        describeFallback(result) {
            return result.kind === 'chat' ? result.message : labels.continueWithoutAi;
        },

        // One handoff tool per (subagent, command) of the registry, generated — registering a
        // subagent makes it invocable here. execute() does NOT run the subagent (that would nest a
        // multi-turn AI conversation in a tool call): it only stores the parameters for parseResponse.
        getTools(params, context, attachmentsRef): AgentTool[] {
            const ownTools = createCrossAgentTools({ attachmentsRef, collected: context.collected, proxyFetch });
            // CR-055: the tools of other apps on the runner the organization switched on (never one named as a tool of the app).
            const packageTools = getChatPackageTools().filter((tool) => !ownTools.some((own) => own.name === tool.name));
            const allCrossAgentTools = [...ownTools, ...packageTools];

            // A conversation pinned to a subagent only sees the cross-agent tools it uses (its routing,
            // CR-023, else its manifest); a generic chat (not yet scoped) sees the ones the subagents
            // offered on the current path use, all of them without routing, since the target is unknown.
            const scopedManifest = params.scopedSubagentId ? findSubagentManifest(params.scopedSubagentId) : null;
            const allowedTools = params.route?.toolNames ?? null;
            const scopedTools = scopedManifest ? (params.route?.toolsOf?.[scopedManifest.id] ?? scopedManifest.crossAgentToolIds ?? []) : [];
            const loaded = loadedNow();
            // CR-055: a generic chat offers the tools of other apps the organization switched on (its switch decides).
            const crossAgentTools = scopedManifest
                ? allCrossAgentTools.filter((tool) => scopedTools.includes(tool.name) || loaded.toolNames.includes(tool.name))
                : allowedTools === null ? allCrossAgentTools : allCrossAgentTools.filter((tool) => allowedTools.includes(tool.name) || loaded.toolNames.includes(tool.name) || packageTools.includes(tool));

            const offered = offeredSubagents(params, loaded.subagentIds);
            // CR-033: what is not offered here, loadable on an explicit request (D2: for the rest of the session).
            const loadable = options.loaded ? loadableSubagents(params, loaded.subagentIds) : [];
            const loadableTools = options.loaded ? allCrossAgentTools.filter((tool) => !crossAgentTools.includes(tool)) : [];
            const loadTools: AgentTool[] = loadable.length || loadableTools.length ? [{
                name: 'load_tools',
                description: [
                    getAgenticoPrompts().loadToolsDescription ?? 'Loads tools not offered on this page, only on an explicit request of the person. Can load:',
                    ...loadable.map((manifest) => `- ${manifest.id}: ${manifest.label} — ${manifest.description}`),
                    ...loadableTools.map((tool) => `- ${tool.name}: ${tool.description}`),
                ].join('\n'),
                inputSchema: z.object({ names: z.array(z.string()).describe('The names to load, from the list above.') }),
                outputSchema: z.object({
                    loaded: z.array(z.string()).describe('What is loaded now'),
                    unknown: z.array(z.string()).optional().describe('The names asked that are none of the list'),
                }),
                effect: 'read',
                describeInvocation: (input) => interpolate(labels.loading ?? 'Loading {names}', { names: ((input as { names?: string[] }).names ?? []).join(', ') }),
                async execute(input) {
                    const names = (input as { names?: unknown }).names;
                    const asked = Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : [];
                    const subagentIds = loadable.filter((manifest) => asked.includes(manifest.id)).map((manifest) => manifest.id);
                    const toolNames = loadableTools.filter((tool) => asked.includes(tool.name)).map((tool) => tool.name);
                    options.loaded!.add({ subagentIds, toolNames });
                    const unknown = asked.filter((name) => !subagentIds.includes(name) && !toolNames.includes(name));
                    return { loaded: [...subagentIds, ...toolNames], ...(unknown.length ? { unknown } : {}) };
                },
            }] : [];

            const handoffTools: AgentTool[] = offered.flatMap((manifest) =>
                manifest.commands.map((command) => ({
                    name: `${manifest.id}_${command.name}`,
                    description: `${manifest.label}: ${command.summary}`,
                    inputSchema: command.inputSchema,
                    // CR-060: a sub agent in line answers with its outcome; a step (CR-033) only that the work is queued:
                    // its result comes after this turn.
                    outputSchema: runsInline(manifest) ? inlineOutcomeSchema : z.object({ status: z.literal('queued'), note: z.string() }),
                    effect: 'read' as const,
                    describeInvocation: () => interpolate(runsInline(manifest) ? labels.running ?? labels.preparing : labels.preparing, { label: manifest.label }),
                    describeIntent: interpolate(labels.collecting, { label: manifest.label }),
                    async execute(input, work) {
                        // What the cross-agent tools collected always wins over what the model copied.
                        const collected = manifest.withCollected ? manifest.withCollected({ ...input }, context.collected) : input;
                        // CR-055: an agent that runs elsewhere with several commands gets the command too.
                        const handoffParams = manifest.commandInParams ? { command: command.name, input: collected } : collected;
                        // CR-060: run now, in the chat; the model hears its outcome in this same turn.
                        if (runsInline(manifest)) return runInline(manifest, handoffParams, work);
                        context.handoff.current = { subagentId: manifest.id, command: command.name, params: handoffParams };
                        // NEVER `{ ready: true }`-like: a model seeing "ready" narrates a finished
                        // result in this same turn, before the real work (mounted after this turn)
                        // has even started. The payload must read unmistakably as "queued".
                        return { status: 'queued', note: interpolate(getAgenticoPrompts().handoffQueued, { label: manifest.label }) };
                    },
                })),
            );

            return [...crossAgentTools, ...handoffTools, ...loadTools];
        },
    };
}
