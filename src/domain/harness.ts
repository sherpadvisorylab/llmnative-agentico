// CR-024: the harness of the host — models that run their own loop of tools (e.g. Claude Code with the person's
// subscription, on a runner of the host), offered next to the AI catalog for every agent without an executor of its
// own, orchestrator included. Agentico knows nothing of where they run: the host implements `AgenticoHarness`.
// From it Agentico composes an executor alongside the catalog (CR-009) with the prompts, the tools (approvals,
// steps, cards: `runHostTool`) and the parsing of the agent itself.
import type { AIAttachment } from '@llmnative/react';
import type {
    AgentRunOutcome,
    AgentDefinition,
    AgentExecutor,
    AgentExecutorModel,
    AgentExecutorPartOptions,
    AgentExecutorStep,
    AgentExecutorTurn,
    AgentTool,
    LatestAttachmentsRef,
} from './agentDefinition';
import { toolOutputError } from './agentDefinition';
import { approvalOf, needsApproval, APPROVAL_PART_ID } from './approval';
import type { EntityChatActivityEntry } from './entityChatStore';
import { toJsonSchema } from './mcpTool';
import { cardOutcomeNote, type AgentCard, type AgentQuestion, type AgentQuestionAnswer } from './messageParts';
import { applyMicroPrompts } from './microPrompts';

/** A tool of the agent as the harness gets it: JSON Schema for its input. */
export interface AgenticoHarnessTool {
    name: string;
    description: string;
    inputSchema: Record<string, unknown>;
}

/** One turn given to the harness. */
export interface AgenticoHarnessTurn {
    /** The chat on the harness (8 hex characters): a new one when `first`. */
    chatId: string;
    /** true: a new chat on the harness, `prompt` is the whole brief of the agent (and the chat so far, if any). */
    first: boolean;
    /** What the harness sends to its model. */
    prompt: string;
    /** One of `AgenticoHarness.models()`. */
    model: string;
    /** CR-047: how much the model reasons on this turn (the project's choice); absent: the default of the harness. */
    reasoning?: 'low' | 'medium' | 'high' | 'max';
    /** CR-034: the instructions of the agent that stay the same (the system prompt of the harness); absent: none. */
    system?: string;
    /** The tools of the agent: the harness calls them back with `callTool`. */
    tools: AgenticoHarnessTool[];
    /** Runs a tool of the agent in the app, as on the AI catalog (approval, step, card). */
    callTool(name: string, input: Record<string, unknown>): Promise<{ result: unknown; isError?: boolean }>;
    attachments?: AIAttachment[];
    signal: AbortSignal;
    /** The reply so far, whole. */
    onText(text: string, part?: AgentExecutorPartOptions): void;
    onReasoning(text: string, part?: AgentExecutorPartOptions & { duration?: number }): void;
    /** A step of the harness of its own (reading files…); the tools of the agent show their steps by themselves. */
    onStep(step: AgentExecutorStep): void;
}

/** What the host gives Agentico (`<AgenticoProvider harness>`). */
export interface AgenticoHarness {
    /** The models the harness runs now for the person (e.g. "Claude Code · your subscription"); none: nothing offered. */
    models(): AgentExecutorModel[];
    /** CR-030: the model a chat starts with on the harness, one of `models()`; none: the chat starts on the catalog. */
    defaultModel?(): string | undefined;
    /**
     * CR-102: the groups whose models could not be read from their provider (runner 2.29, `models-unavailable`): shown
     * in the menu of the models as a row that cannot be picked, never a model in their place.
     */
    unavailable?(): Array<{ group: string; label: string }>;
    /**
     * CR-103: the menu of the models opened: read them fresh from where they run (runner `fresh=1`) and offer them
     * again; a read of the last minute counts.
     */
    freshen?(): void;
    /**
     * CR-047: what the project chose for an agent (`chat`: the chat of Agentico; else the id of a subagent): its model
     * (one of `models()`) and how much it reasons. The model wins over the one a chat starts with.
     */
    choiceFor?(agent: string): { model?: string; reasoning?: 'low' | 'medium' | 'high' | 'max' } | undefined;
    /** CR-070: how much a model of `models()` reasons when the chat and the project say nothing (its subscription's default). */
    effortOf?(model: string): 'low' | 'medium' | 'high' | 'max' | undefined;
    /**
     * CR-061: the model (one of `models()`) and effort Agentico resolves for an agent of a project of the app (its id in
     * the organization): the project's choice, else the default of where it runs. Undefined: nothing resolved.
     */
    resolveFor?(project: string, agent: string): Promise<{ model?: string; reasoning?: 'low' | 'medium' | 'high' | 'max' } | undefined>;
    /** CR-107: a model saved as `provider::model` (the default an app gives its agent) as one of `models()`; not run now: none. */
    modelFor?(saved: string): string | undefined;
    /** A turn; rejects with the words for the person when it cannot run (no credit, no subscription…). */
    turn(turn: AgenticoHarnessTurn): Promise<{ text: string; outcome?: AgentRunOutcome }>;
    /** A chat on the harness that is over (the person started again, or left). */
    close?(chatId: string): Promise<void> | void;
}

/**
 * CR-107: the default an app gives its agent (`SubagentManifest.defaults`), as the harness names its models: the model
 * when it is one of `models()` (as is, or saved as `provider::model`), and the effort. Nothing given: undefined.
 */
export function appDefault(
    harness: AgenticoHarness,
    defaults: { model?: string; effort?: 'low' | 'medium' | 'high' | 'max' } | undefined,
): { model?: string; reasoning?: 'low' | 'medium' | 'high' | 'max' } | undefined {
    const saved = defaults?.model;
    const model = saved ? (harness.models().some((item) => item.value === saved) ? saved : harness.modelFor?.(saved)) : undefined;
    return model || defaults?.effort ? { ...(model ? { model } : {}), ...(defaults?.effort ? { reasoning: defaults.effort } : {}) } : undefined;
}

/** The words `runHostTool` says to the person and to the model. */
export interface HostToolLabels {
    /** "Approve? {action}" */
    approveQuestion: string;
    approve: string;
    reject: string;
    /** What the model reads when the person rejected: "{reason}" is " (why)" or empty. */
    rejected: string;
}

/** What `runHostTool` needs of the turn that runs it. */
export type HostToolTurn = {
    onQuestions(questions: AgentQuestion[], part?: { id?: string }): Promise<AgentQuestionAnswer[]>;
    onStep(step: AgentExecutorStep): void;
    onCard?(card: AgentCard): void;
    /** CR-060: the stop of the turn, heard by a tool that works for a while. */
    signal?: AbortSignal;
};

let toolSteps = 0;

/**
 * A tool of the app called by a harness (or any remote model): validated, approved by the person when it needs it
 * (CR-008: a question Approve / Reject with a reason), shown as a step, its card added (CR-014) — as on the AI catalog.
 * Never throws: what went wrong is the answer to the harness, `isError`.
 */
export async function runHostTool(
    tools: readonly AgentTool[],
    name: string,
    input: Record<string, unknown>,
    turn: HostToolTurn,
    labels: HostToolLabels,
): Promise<{ result: unknown; isError?: boolean }> {
    const tool = tools.find((candidate) => candidate.name === name);
    if (!tool) return { result: `No tool ${name}.`, isError: true };
    const parsed = tool.inputSchema.safeParse(input);
    if (!parsed.success) return { result: `Invalid input for ${name}: ${parsed.error.message}`, isError: true };
    const values = parsed.data as Record<string, unknown>;
    if (needsApproval(tool, values)) {
        const action = tool.describeApproval?.(values) ?? tool.describeInvocation?.(values) ?? name;
        toolSteps += 1;
        const answers = await turn.onQuestions([{
            id: `${APPROVAL_PART_ID}-${name}`,
            question: labels.approveQuestion.replace('{action}', action),
            options: [{ label: labels.approve }, { label: labels.reject }],
            recommended: 0,
        }], { id: `${APPROVAL_PART_ID}-${toolSteps}` });
        const decision = approvalOf(answers, labels.approve, labels.reject);
        if (!decision.approved) return { result: labels.rejected.replace('{reason}', decision.reason ? ` (${decision.reason})` : ''), isError: true };
    }
    toolSteps += 1;
    const step = `tool-${name}-${toolSteps}`;
    const label = tool.describeInvocation?.(values) ?? name;
    turn.onStep({ id: step, label, status: 'running' });
    try {
        // CR-060: a tool that works for a while (a sub agent in line) shows its card at once, as on the AI catalog.
        let shown: string | null = null;
        const result = await tool.execute(values, {
            card: (card) => {
                if (shown) return;
                shown = card.id;
                turn.onCard?.(card);
            },
            signal: turn.signal ?? new AbortController().signal,
        });
        // CR-049: an answer out of the contract of the tool is an error, never given to the model.
        const wrong = toolOutputError(tool, result);
        if (wrong) {
            turn.onStep({ id: step, label, status: 'error' });
            return { result: wrong, isError: true };
        }
        turn.onStep({ id: step, label, status: 'done' });
        const card = tool.card?.(values, result);
        if (card) turn.onCard?.(card);
        return { result };
    } catch (error) {
        turn.onStep({ id: step, label, status: 'error' });
        return { result: error instanceof Error ? error.message : String(error), isError: true };
    }
}

/**
 * The chat so far, as a model reads it: what the person wrote and what the agent answered, in order. `reply` = how
 * a reply of the agent is kept (`AgentDefinition.replyText`), for the replies saved before it.
 */
export function harnessTranscript(activity: readonly EntityChatActivityEntry[], reply: (text: string) => string = (text) => text): string {
    return activity
        .flatMap((entry) => {
            if (entry.kind !== 'user' && entry.kind !== 'thinking') return [];
            const said = entry.detail?.trim() ? [`${entry.kind === 'user' ? 'Person' : 'Agent'}: ${(entry.kind === 'user' ? entry.detail! : reply(entry.detail!)).trim()}`] : [];
            // What the person did with the cards of a reply (a draft opened as a CR), after it.
            const cards = (entry.parts ?? []).flatMap((part) => (part.type === 'card' ? [cardOutcomeNote(part)] : [])).filter(Boolean);
            return [...said, ...cards];
        })
        .join('\n\n');
}

/**
 * The chat is no longer on the harness (the runner closed it to make room, or restarted): the executor starts it
 * again, with the chat so far, and the person sees only the answer.
 */
export class HarnessChatGone extends Error {
    constructor() {
        super('chat-gone');
        this.name = 'HarnessChatGone';
    }
}

/** CR-034: two runs of one turn as one outcome: the tokens summed, the rest of the last one. */
function sumOutcomes(first: AgentRunOutcome | undefined, last: AgentRunOutcome | undefined): AgentRunOutcome | undefined {
    if (!first?.usage || !last?.usage) return last ?? first;
    const add = (a?: number, b?: number) => (a === undefined && b === undefined ? undefined : (a ?? 0) + (b ?? 0));
    const usage: NonNullable<AgentRunOutcome['usage']> = { inputTokens: first.usage.inputTokens + last.usage.inputTokens, outputTokens: first.usage.outputTokens + last.usage.outputTokens };
    for (const key of ['cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens', 'costUsd'] as const) {
        const value = add(first.usage[key], last.usage[key]);
        if (value !== undefined) usage[key] = value;
    }
    return { ...last, usage };
}

const newChatId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, '0')).join('');

export type HarnessExecutorOptions = {
    labels: HostToolLabels;
    /** The chat before the message being sent, when the harness starts in the middle of it (the AI catalog came first). */
    earlier?: () => readonly EntityChatActivityEntry[];
    /** How the chat so far is introduced to the model. */
    chatSoFar?: string;
    /** CR-047: the agent this executor runs (`chat`, or the id of a subagent), for the choice of its project. */
    agent?: string;
    /** How much the model reasons as the person chose it (before the project's choice); absent or none: the project's. */
    reasoning?: () => 'low' | 'medium' | 'high' | 'max' | undefined;
    /** CR-107: the default the app gives this agent (`SubagentManifest.defaults`): after the project's choice, before the harness's. */
    defaults?: { model?: string; effort?: 'low' | 'medium' | 'high' | 'max' };
};

/**
 * The executor alongside the AI catalog that runs an agent on the harness: its brief (`buildPrompt`, then
 * `buildFollowUpPrompt`), its tools (`getTools`, through `runHostTool`), its reading of the reply (`parseResponse`).
 */
export function createHarnessExecutor<TParams, TContext, TResult>(
    definition: AgentDefinition<TParams, TContext, TResult>,
    harness: AgenticoHarness,
    options: HarnessExecutorOptions,
): AgentExecutor<TParams, TContext, TResult> {
    let chatId = '';
    // CR-061: what Agentico resolved for the project of the agent (from its params), read by `prepare`.
    const resolved = new Map<string, { model?: string; reasoning?: 'low' | 'medium' | 'high' | 'max' } | undefined>();
    const ownProject = (params: TParams | undefined) => (params !== undefined ? definition.modelProject?.(params) : undefined);
    const projectChoice = (params?: TParams) => {
        const of = ownProject(params);
        return of ? resolved.get(of) : options.agent ? harness.choiceFor?.(options.agent) : undefined;
    };
    const chosen = (params?: TParams) => {
        const project = projectChoice(params);
        const personal = options.reasoning?.();
        return personal ? { ...project, reasoning: personal } : project;
    };
    const resolves = Boolean(definition.modelProject && harness.resolveFor && options.agent);
    // CR-107: the effort of the person, else the project's, else the app's default for the agent.
    const effortOf = (params?: TParams) => chosen(params)?.reasoning ?? appDefault(harness, options.defaults)?.reasoning;
    return {
        alongside: true,
        canRewind: true,
        attachments: true,
        models: () => harness.models(),
        // CR-047: the model the project chose for this agent, else (CR-107) the app's default for it, else the one a chat
        // starts with on the harness.
        ...(harness.defaultModel || harness.choiceFor || resolves || options.defaults?.model ? { defaultModel: (params: TParams) => chosen(params)?.model ?? appDefault(harness, options.defaults)?.model ?? harness.defaultModel?.() } : {}),
        // CR-107: the app's default for the agent right after the project's choice, before the model the person used last.
        ...(harness.choiceFor || resolves || options.defaults ? {
            projectModel: (params: TParams) => chosen(params)?.model ?? appDefault(harness, options.defaults)?.model,
            projectReasoning: (params: TParams) => projectChoice(params)?.reasoning ?? appDefault(harness, options.defaults)?.reasoning,
        } : {}),
        ...(resolves ? {
            async prepare(params: TParams) {
                const project = ownProject(params);
                if (project) resolved.set(project, await harness.resolveFor!(project, options.agent!).catch(() => undefined));
            },
        } : {}),
        async turn(turn: AgentExecutorTurn<TParams, TContext>) {
            const attachmentsRef: LatestAttachmentsRef = { current: undefined };
            const tools = definition.getTools?.(turn.params, turn.context, attachmentsRef) ?? [];
            const versionBefore = definition.reloadTools?.version(turn.context);
            // A new chat on the harness: the first turn of the executor, or the chat taken back to a message.
            const first = turn.first || Boolean(turn.rewound) || !chatId;
            if (first) {
                if (chatId) void Promise.resolve(harness.close?.(chatId)).catch(() => undefined);
                chatId = newChatId();
            }
            const text = turn.text || (turn.answers ? turn.answers.answers.map((answer) => answer.values.join(', ')).join('\n') : '');
            // CR-034: the instructions that stay the same, as the system prompt of every turn; the first message without them.
            const system = definition.buildSystemPrompt?.(turn.params, turn.context);
            const promptOf = (starting: boolean, fresh: boolean) => {
                if (!starting) return applyMicroPrompts(definition.buildFollowUpPrompt(text, turn.params, turn.context), definition.microPromptIds);
                const before = harnessTranscript(turn.rewound?.activity ?? options.earlier?.() ?? [], (reply) => definition.replyText?.(reply, turn.params) ?? reply);
                const brief = applyMicroPrompts(system && definition.buildFirstMessage ? definition.buildFirstMessage(turn.params, turn.context, fresh ? text : '') : definition.buildPrompt(turn.params, turn.context), definition.microPromptIds);
                // On the first turn of the chat the brief holds the request already (as on the AI catalog); in the
                // middle of the chat, or taken back to a message, the message being sent comes after the chat so far.
                return [
                    brief,
                    ...(before ? ['', options.chatSoFar ?? '## The chat so far', '', before] : []),
                    ...(text && !fresh ? ['', '---', '', text] : []),
                ].join('\n');
            };
            const run = (starting: boolean, fresh: boolean) => harness.turn({
                chatId,
                first: starting,
                prompt: promptOf(starting, fresh),
                ...(system ? { system } : {}),
                model: turn.model ?? '',
                ...(effortOf(turn.params) ? { reasoning: effortOf(turn.params)! } : {}),
                tools: tools.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: toJsonSchema(tool.inputSchema) })),
                callTool: (name, input) => runHostTool(tools, name, input, turn, options.labels),
                ...(turn.attachments?.length ? { attachments: turn.attachments } : {}),
                signal: turn.signal,
                onText: turn.onText,
                onReasoning: turn.onReasoning,
                onStep: turn.onStep,
            });
            const reply = await run(first, Boolean(turn.first && !turn.rewound)).catch((error: unknown) => {
                // The chat is gone from the harness: a new one, with the chat so far, and the message after it.
                if (!(error instanceof HarnessChatGone) || first) throw error;
                chatId = newChatId();
                return run(true, false);
            });
            // CR-033: a tool of this turn loaded others: the tools of a message are fixed on the harness, so the turn goes
            // on once more, with them, and the person sees one reply.
            let final = reply;
            if (definition.reloadTools && definition.reloadTools.version(turn.context) !== versionBefore && !turn.signal.aborted) {
                const more = definition.getTools?.(turn.params, turn.context, attachmentsRef) ?? [];
                const before = reply.text ? `${reply.text}\n\n` : '';
                const next = await harness.turn({
                    chatId,
                    first: false,
                    prompt: definition.reloadTools.continuePrompt,
                    ...(system ? { system } : {}),
                    model: turn.model ?? '',
                    ...(effortOf(turn.params) ? { reasoning: effortOf(turn.params)! } : {}),
                    tools: more.map((tool) => ({ name: tool.name, description: tool.description, inputSchema: toJsonSchema(tool.inputSchema) })),
                    callTool: (name, input) => runHostTool(more, name, input, turn, options.labels),
                    signal: turn.signal,
                    onText: (partial) => turn.onText(before + partial),
                    onReasoning: turn.onReasoning,
                    onStep: turn.onStep,
                });
                final = { ...next, text: before + next.text };
            }
            const result = definition.parseResponse(final.text, turn.params, turn.context);
            // CR-034: the outcome of the turn; with a second run (tools loaded), the tokens of both.
            const outcome = final === reply ? reply.outcome : sumOutcomes(reply.outcome, final.outcome);
            return { text: final.text, ...(result !== null && result !== undefined ? { result } : {}), ...(outcome ? { outcome } : {}) };
        },
    };
}
