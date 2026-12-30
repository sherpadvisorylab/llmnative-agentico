// CR-091: the executor of a sub agent that is an agent chat of a package (`SubagentManifest.agentChat`): each turn a
// message to the chat on the runner of the organization, through the server of Agentico (which asks the app who may),
// its events shown as they come — the reply, the reasoning, the steps, the questions. The models are those of the runner
// (`modelChoice`), the chat keeps its work there: a reload resumes it. CR-092: a turn goes on whoever follows it; a
// chat reopened follows the one still running (`busy`, `follow`); stopping it is said to the server. CR-094: a call of a
// tool that waits for the person is a question Approve / Reject (as CR-008), its answer sent to the server; closed when
// decided elsewhere or past its time; the output of a tool shown as a card is a card of the app (`cardOf`).
import type { RunnerChatEvent } from '@llmnative/runner/client';
import type { AgentExecutor, AgentExecutorFollow, AgentExecutorTurn, AgentRunOutcome } from '../domain/agentDefinition';
import type { AgentChatSendBody } from '../domain/agentChat';
import { AGENT_CHAT_ID } from '../domain/agentChat';
import { APPROVAL_PART_ID, approvalOf } from '../domain/approval';
import type { AgentCard, AgentQuestionAnswer } from '../domain/messageParts';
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
    /** CR-094: what a call waiting for the person does, in words; absent or undefined: the tool and its input. */
    describeApproval?(tool: string, input: Record<string, unknown>): string | undefined;
    /** CR-094: the card of the output of a tool shown as a card; absent or undefined: none. */
    cardOf?(tool: string, output: unknown): AgentCard | undefined;
    /** CR-094: the words of an approval (i18n of the page); absent: English. */
    labels?: AgentChatApprovalLabels;
};

/** CR-094: the words of an approval in an agent chat. */
export type AgentChatApprovalLabels = {
    approvalHeader: string; approve: string; reject: string; approveQuestion: string; approvalWaitsUntil: string;
    approvalApproved: string; approvalApprovedBy: string; approvalRejected: string; approvalRejectedBy: string; approvalExpired: string;
};

const ENGLISH: AgentChatApprovalLabels = {
    approvalHeader: 'Approval', approve: 'Approve', reject: 'Reject', approveQuestion: 'Approve? {action}', approvalWaitsUntil: 'Waits for you until {time}',
    approvalApproved: 'Approved', approvalApprovedBy: 'Approved by {name}', approvalRejected: 'Rejected', approvalRejectedBy: 'Rejected by {name}', approvalExpired: 'Nobody approved it in time',
};

/** CR-094: the part of the question of an approval, by the id of its call. */
export const approvalPartId = (callId: string) => `${APPROVAL_PART_ID}-${callId}`;

/** What a call waiting for the person does: the words of the app, else the tool and its input. */
function actionOf(options: Pick<AgentChatExecutorOptions<unknown>, 'describeApproval'>, tool: string, input: Record<string, unknown>): string {
    const described = options.describeApproval?.(tool, input);
    if (described) return described;
    const shown = JSON.stringify(input);
    return shown && shown !== '{}' ? `${tool} ${shown.length > 300 ? `${shown.slice(0, 300)}…` : shown}` : tool;
}

const timeOf = (iso: string) => {
    const at = new Date(iso);
    return Number.isNaN(at.getTime()) ? iso : at.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};

const newChatId = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), (byte) => byte.toString(16).padStart(2, '0')).join('');

/** The outcome of the runner as the chat shows it (its tokens, its model). */
function outcomeOf(event: Extract<RunnerChatEvent, { type: 'done' | 'error' }>): AgentRunOutcome | undefined {
    const raw = event.outcome;
    if (!raw) return undefined;
    return { status: raw.status, ...(raw.usage ? { usage: raw.usage } : {}), ...(raw.model ? { model: raw.model } : {}), ...(raw.resolvedModel ? { resolvedModel: raw.resolvedModel } : {}), ...(raw.paidBy ? { paidBy: raw.paidBy } : {}) };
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
            // CR-094: an approval answered after its turn is over is no longer waiting on the runner: nothing to send.
            const approval = turn.answers?.id.startsWith(`${APPROVAL_PART_ID}-`);
            if (approval && !turn.text.trim()) return { text: '' };
            const answers = turn.answers && !approval ? { [turn.answers.id]: turn.answers.answers.map((answer) => answer.values) } : undefined;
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
                return await show(options.client.send(id, body, turn.signal), turn, () => opened.add(id), { id, options });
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
                const reply = await show(options.client.follow(id, turn.signal), turn, () => { seen = true; }, { id, options });
                return seen ? reply : null;
            } finally {
                turn.signal.removeEventListener('abort', stop);
            }
        },
    };
}

/** The events of a turn shown as they come: the reply, the reasoning, the steps, the questions; an error throws. */
async function show<TParams, TContext>(events: AsyncIterable<RunnerChatEvent>, turn: AgentExecutorFollow<TParams, TContext>, onEvent: () => void, chat: { id: string; options: AgentChatExecutorOptions<TParams> }): Promise<{ text: string; outcome?: AgentRunOutcome }> {
    const labels = chat.options.labels ?? ENGLISH;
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
        } else if (event.type === 'approval') {
            // CR-094: the agent waits for the person: their answer goes to the runner, the turn goes on meanwhile.
            const action = actionOf(chat.options, event.tool, event.input);
            turn.onQuestions([{
                id: APPROVAL_PART_ID, header: labels.approvalHeader,
                question: `${labels.approveQuestion.replace('{action}', action)}\n\n${labels.approvalWaitsUntil.replace('{time}', timeOf(event.until))}`,
                options: [{ label: labels.approve }, { label: labels.reject }], custom: true,
            }], { id: approvalPartId(event.id) })
                .then((answers) => chat.options.client.approve?.(chat.id, event.id, approvalOf(answers, labels.approve, labels.reject)))
                .catch(() => undefined);
        } else if (event.type === 'approval-decided') {
            // Decided here, in another browser, or past its time: the question closes with how it ended.
            const who = event.by?.name ?? event.by?.id;
            const closedWith: AgentQuestionAnswer[] | undefined = event.expired ? undefined
                : [{ id: APPROVAL_PART_ID, values: event.approved ? [labels.approve] : [labels.reject, ...(event.reason ? [event.reason] : [])] }];
            turn.onQuestionsClosed?.(approvalPartId(event.id), closedWith);
            const label = event.expired ? labels.approvalExpired
                : event.approved ? (who ? labels.approvalApprovedBy.replace('{name}', who) : labels.approvalApproved)
                    : (who ? labels.approvalRejectedBy.replace('{name}', who) : labels.approvalRejected);
            turn.onStep({ id: `${approvalPartId(event.id)}-decided`, label, status: 'done' });
        } else if (event.type === 'tool-result') {
            const card = chat.options.cardOf?.(event.tool, event.output);
            if (card) turn.onCard?.(card);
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
