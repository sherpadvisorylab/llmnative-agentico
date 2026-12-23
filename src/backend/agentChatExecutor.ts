// CR-091: the executor of a sub agent that is an agent chat of a package (`SubagentManifest.agentChat`): each turn a
// message to the chat on the runner of the organization, through the server of Agentico (which asks the app who may),
// its events shown as they come — the reply, the reasoning, the steps, the questions. The models are those of the runner
// (`modelChoice`), the chat keeps its work there: a reload resumes it. CR-092: a turn goes on whoever follows it; a
// chat reopened follows the one still running (`busy`, `follow`); stopping it is said to the server.
import type { RunnerChatEvent } from '@llmnative/runner/client';
import type { AgentExecutor, AgentExecutorFollow, AgentExecutorTurn, AgentRunOutcome } from '../domain/agentDefinition';
import type { AgentChatSendBody } from '../domain/agentChat';
import { AGENT_CHAT_ID } from '../domain/agentChat';
import type { AgenticoBackend } from './agenticoBackend';
import { modelOf, withReasoning } from './runnerHarness';

export type AgentChatExecutorOptions<TParams> = {
    /** The package of the agent (without `<app>/`). */
    package: string;
    client: NonNullable<AgenticoBackend['agentChats']>;
    /** The chat of these params (8 hex): the entity of the chat, so that a reload finds it again; absent: a new one. */
    chatId?(params: TParams): string | undefined;
    /** The project of the chat (its model, its label on the runner). */
    project?(params: TParams): string | undefined;
    /** What the app reads in `prepare` when the chat opens; by default the params. */
    startParams?(params: TParams): Record<string, unknown>;
};

const newChatId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** The outcome of the runner as the chat shows it (its tokens, its model). */
function outcomeOf(event: Extract<RunnerChatEvent, { type: 'done' | 'error' }>): AgentRunOutcome | undefined {
    const raw = event.outcome;
    if (!raw) return undefined;
    return { status: raw.status, ...(raw.usage ? { usage: raw.usage } : {}), ...(raw.model ? { model: raw.model } : {}), ...(raw.paidBy ? { paidBy: raw.paidBy } : {}) };
}

export function createAgentChatExecutor<TParams, TContext, TResult>(options: AgentChatExecutorOptions<TParams>): AgentExecutor<TParams, TContext, TResult> {
    // The chats this browser opened since it loaded: the first message of each carries `start` (a new chat, or resumed).
    const opened = new Set<string>();
    const ids = new WeakMap<object, string>();
    const idOf = (params: TParams) => {
        const own = options.chatId?.(params);
        if (own && AGENT_CHAT_ID.test(own)) return own;
        const key = params as unknown as object;
        if (!ids.has(key)) ids.set(key, newChatId());
        return ids.get(key)!;
    };
    return {
        modelChoice: true,
        attachments: true,
        async turn(turn: AgentExecutorTurn<TParams, TContext>) {
            const id = idOf(turn.params);
            const picked = turn.model ? modelOf(turn.model) : null;
            const project = options.project?.(turn.params);
            const answers = turn.answers ? { [turn.answers.id]: turn.answers.answers.map((answer) => answer.values) } : undefined;
            const body: AgentChatSendBody = {
                text: turn.text,
                ...(picked ? { model: withReasoning(picked, turn.reasoning) } : {}),
                ...(answers ? { answers } : {}),
                ...(turn.attachments?.length ? { attachments: turn.attachments.map((file) => ({ name: file.name ?? 'file', mimeType: file.mimeType, base64: file.base64 })) } : {}),
                ...(opened.has(id) ? {} : { start: { agent: options.package, ...(project ? { project } : {}), params: options.startParams?.(turn.params) ?? (turn.params as unknown as Record<string, unknown>) } }),
            };
            // CR-092: the turn goes on on the server whoever follows it: stopping it is said.
            const stop = () => void options.client.stop(id).catch(() => undefined);
            turn.signal.addEventListener('abort', stop, { once: true });
            try {
                return await show(options.client.send(id, body, turn.signal), turn, () => opened.add(id));
            } finally {
                turn.signal.removeEventListener('abort', stop);
            }
        },
        async busy(params: TParams) {
            const id = options.chatId?.(params);
            if (!id || !AGENT_CHAT_ID.test(id) || !options.client.busy) return false;
            return options.client.busy(id).catch(() => false);
        },
        async follow(turn: AgentExecutorFollow<TParams, TContext>) {
            const id = options.chatId?.(turn.params);
            if (!id || !AGENT_CHAT_ID.test(id) || !options.client.follow) return null;
            const stop = () => void options.client.stop(id).catch(() => undefined);
            turn.signal.addEventListener('abort', stop, { once: true });
            try {
                let seen = false;
                const reply = await show(options.client.follow(id, turn.signal), turn, () => { seen = true; });
                return seen ? reply : null;
            } finally {
                turn.signal.removeEventListener('abort', stop);
            }
        },
    };
}

/** The events of a turn shown as they come: the reply, the reasoning, the steps, the questions; an error throws. */
async function show<TParams, TContext>(events: AsyncIterable<RunnerChatEvent>, turn: AgentExecutorFollow<TParams, TContext>, onEvent: () => void): Promise<{ text: string; outcome?: AgentRunOutcome }> {
    let text = '';
    let reasoning = '';
    let reasoningPart = 0;
    let outcome: AgentRunOutcome | undefined;
    for await (const event of events) {
        onEvent();
        if (event.type === 'text') {
            text += event.text;
            turn.onText(text);
        } else if (event.type === 'reasoning') {
            reasoning += event.text;
            turn.onReasoning(reasoning, { id: `reasoning-${reasoningPart}` });
            continue;
        } else if (event.type === 'step') {
            turn.onStep({ id: event.id, label: event.label, status: event.status === 'running' ? 'running' : 'done' });
        } else if (event.type === 'question') {
            // The agent waits and the turn ends: the answers come with the next message (`answers`, by this id).
            turn.onQuestions(event.questions, { id: event.id }).catch(() => undefined);
        } else if (event.type === 'done') {
            outcome = outcomeOf(event);
        } else if (event.type === 'error') {
            throw new Error(event.message);
        }
        // Another part came: the reasoning so far is complete, a new one starts after it.
        if (reasoning) {
            turn.onReasoning(reasoning, { id: `reasoning-${reasoningPart}`, done: true });
            reasoning = '';
            reasoningPart += 1;
        }
    }
    return { text, ...(outcome ? { outcome } : {}) };
}
