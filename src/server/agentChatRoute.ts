// CR-091: the agent chats of a package (CR-084) as a chat of Agentico: the browser talks to them through these routes,
// under the session of the person, and the app says who may (`authorize`), what a chat starts with (`prepare`: the
// repository, its token, the variables: never in the browser) and keeps what it wants of each turn (`onTurn`). The chat
// runs as the organization, on the runner of its background work (`packages(app).agentChats`).
import type { RunnerChatEvent, RunnerOutcome } from '@llmnative/runner/client';
import { agentChatFirstMessage, AGENT_CHAT_ID, AGENT_CHAT_NAME, type AgentChatAction, type AgentChatSendBody } from '../domain/agentChat';
import type { AgentChatStart, AgenticoPackages } from './packages';
import type { AgenticoIdentity } from './ports';

/** Who asks, about which chat. */
export type AgentChatRequestInfo = {
    namespace: string;
    /** The organization and the project of the scope of the request, when there are. */
    organization?: string;
    project?: string;
    user: AgenticoIdentity['user'];
    role: AgenticoIdentity['role'];
    /** The package of the agent, as the app names it (without `<app>/`). */
    agent: string;
    /** The chat: 8 hex characters. */
    id: string;
};

/** What the app gives a chat that starts: the options of the runner (repository, variables, secrets), and its context. */
export type AgentChatPrepared = Omit<AgentChatStart, 'id' | 'agent' | 'project'> & {
    /** Added to the first message, after the topic (e.g. the spaces of the memory to read). */
    firstMessage?: string;
};

/** One turn of a chat, once over: what the person sent and what the agent answered. */
export type AgentChatTurn = AgentChatRequestInfo & {
    /** The first message of the chat (it started it). */
    first: boolean;
    /** What the person wrote, as written (the first message without what Agentico adds). */
    text: string;
    /** The answers to the questions of the turn before, by its id. */
    answers?: Record<string, string[][]>;
    /** The names of the files sent with the message. */
    attachments?: string[];
    /** What the agent answered, its steps and the questions it asked (they wait for the next message). */
    reply: string;
    steps: Array<{ id: string; label: string }>;
    questions?: Extract<RunnerChatEvent, { type: 'question' }>;
    /** CR-094: the calls of tools that waited for a person in the turn, and how each ended (never their input). */
    approvals?: AgentChatApproval[];
    /** CR-094: the outputs of its tools shown as cards (`display: "card"`), for the app that keeps them. */
    toolResults?: Array<{ id: string; tool: string; output: unknown }>;
    outcome?: RunnerOutcome;
    /** What went wrong, when the turn failed. */
    error?: string;
    /** CR-092: the person stopped it (`POST …/stop`): what it did until then. */
    stopped?: true;
    seconds: number;
};

/** CR-094: a call that waited for a person: its tool, and approved (by whom), rejected (why) or expired. */
export type AgentChatApproval = { id: string; tool: string; approved: boolean; by?: { id: string; name?: string }; reason?: string; expired?: true };

/**
 * CR-092: the turns of the agent chats running now, by `<namespace>/<id>`: one at a time per chat. A turn goes on to its
 * end whoever follows it (the browser that sent it may go away); its events so far are kept for whoever comes to
 * follow it (a reload, another browser), until it ends. In memory: a restart of the server loses them, never the turn
 * on the runner.
 */
export type AgentChatTurns = Map<string, RunningTurn>;
type RunningTurn = {
    events: RunnerChatEvent[];
    listeners: Set<(event: RunnerChatEvent | null) => void>;
    controller: AbortController;
    stopped: boolean;
};
export const createAgentChatTurns = (): AgentChatTurns => new Map();

/** CR-091: what the app says of its agent chats (`createAgenticoServer({ agents: { agentChats } })`). */
export type AgentChatsHooks = {
    /** Whether the person may do this with the chat. Required: without it no route opens or reads a chat. */
    authorize(input: AgentChatRequestInfo & { action: AgentChatAction }): boolean | Promise<boolean>;
    /**
     * What a chat starts with; `params`: what the browser gave with it. Asked whenever the browser opens the chat (its
     * first message, and again after a reload: the runner resumes it, `again`), so that the clone has a token.
     */
    prepare?(input: AgentChatRequestInfo & { params: Record<string, unknown>; again: boolean }): AgentChatPrepared | Promise<AgentChatPrepared>;
    /** Each turn, once over: for the app that keeps the conversation. Its failure is logged, never the person's. */
    onTurn?(turn: AgentChatTurn): void | Promise<void>;
};

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const MAX_TEXT = 100_000;
const MAX_ATTACHMENTS = 10;

type RouteContext = {
    app: string;
    service: AgenticoPackages;
    hooks: AgentChatsHooks | undefined;
    /** CR-092: the turns running now (one map for the server). */
    turns: AgentChatTurns;
    /** The skill a chat of this agent starts with: the command of its package. */
    startSkillOf(agent: string): string | undefined;
    info: Omit<AgentChatRequestInfo, 'agent' | 'id'>;
    log: (event: string, details?: Record<string, unknown>) => void;
    now: () => number;
};

/** CR-094: reads the decision of a person on a call: `approved`, a reason, another input; never who (the session says). */
export function readApproval(raw: Record<string, unknown>): { approved: boolean; reason?: string; input?: Record<string, unknown> } | string {
    if (typeof raw.approved !== 'boolean') return 'invalid approval';
    if (raw.reason !== undefined && (typeof raw.reason !== 'string' || raw.reason.length > 1000)) return 'invalid reason';
    const input = raw.input;
    if (input !== undefined && (!input || typeof input !== 'object' || Array.isArray(input))) return 'invalid input';
    const reason = typeof raw.reason === 'string' ? raw.reason.trim() : '';
    return { approved: raw.approved, ...(reason ? { reason } : {}), ...(input ? { input: input as Record<string, unknown> } : {}) };
}

/** Reads the body of a message: only what a message may carry, checked. */
export function readSendBody(raw: Record<string, unknown>): AgentChatSendBody | string {
    const text = typeof raw.text === 'string' ? raw.text : '';
    if (text.length > MAX_TEXT) return 'text too long';
    const out: AgentChatSendBody = { text };
    if (raw.model !== undefined) {
        const model = raw.model as Record<string, unknown> | null;
        if (!model || typeof model.provider !== 'string' || typeof model.model !== 'string') return 'invalid model';
        out.model = {
            provider: model.provider,
            model: model.model,
            ...(typeof model.effort === 'string' ? { effort: model.effort as NonNullable<AgentChatSendBody['model']>['effort'] } : {}),
            ...(typeof model.variant === 'string' ? { variant: model.variant } : {}),
        };
    }
    if (raw.answers !== undefined) {
        const answers = raw.answers as Record<string, unknown> | null;
        if (!answers || typeof answers !== 'object' || Array.isArray(answers)) return 'invalid answers';
        const clean: Record<string, string[][]> = {};
        for (const [id, list] of Object.entries(answers)) {
            if (!Array.isArray(list) || list.some((values) => !Array.isArray(values) || values.some((value) => typeof value !== 'string'))) return 'invalid answers';
            clean[id] = list as string[][];
        }
        out.answers = clean;
    }
    if (raw.attachments !== undefined) {
        if (!Array.isArray(raw.attachments) || raw.attachments.length > MAX_ATTACHMENTS) return 'invalid attachments';
        out.attachments = [];
        for (const file of raw.attachments as Array<Record<string, unknown>>) {
            if (!file || typeof file.name !== 'string' || typeof file.mimeType !== 'string' || typeof file.base64 !== 'string') return 'invalid attachments';
            out.attachments.push({ name: file.name.slice(0, 200), mimeType: file.mimeType.slice(0, 200), base64: file.base64 });
        }
    }
    if (raw.start !== undefined) {
        const start = raw.start as Record<string, unknown> | null;
        if (!start || typeof start.agent !== 'string' || !AGENT_CHAT_NAME.test(start.agent)) return 'invalid agent';
        const params = start.params && typeof start.params === 'object' && !Array.isArray(start.params) ? start.params as Record<string, unknown> : {};
        out.start = { agent: start.agent, ...(typeof start.project === 'string' && start.project ? { project: start.project.slice(0, 120) } : {}), params };
    }
    // CR-106: a start may come without text (a chat the app opens by itself): its first message is then the skill of
    // the agent and what the app prepares; checked once they are known.
    if (!out.text.trim() && !out.answers && !out.start) return 'text is required';
    return out;
}

/**
 * CR-092: a turn followed: its events so far, then the next ones, one JSON per line, until it ends. Whoever goes away
 * only stops following.
 */
function follow(running: RunningTurn): Response {
    const encoder = new TextEncoder();
    let listener: ((event: RunnerChatEvent | null) => void) | undefined;
    const stream = new ReadableStream<Uint8Array>({
        start(controller) {
            const write = (event: RunnerChatEvent) => {
                try {
                    controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
                } catch {
                    // Gone meanwhile.
                }
            };
            for (const event of running.events) write(event);
            listener = (event) => {
                if (event) {
                    write(event);
                    return;
                }
                running.listeners.delete(listener!);
                try {
                    controller.close();
                } catch {
                    // Closed already.
                }
            };
            running.listeners.add(listener);
        },
        cancel() {
            if (listener) running.listeners.delete(listener);
        },
    });
    return new Response(stream, { status: 200, headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}

/** `agents/-/agent-chats/:id[/messages|/stop|/events|/files[/<path>]]`. */
export async function agentChatRoute(request: Request, context: RouteContext, rest: string[]): Promise<Response> {
    const { service, hooks, app, info, log } = context;
    const [id, action, ...path] = rest;
    if (!id || !AGENT_CHAT_ID.test(id)) return json(404, { error: 'not found' });
    // Without the word of the app nobody may: its chats are its own to give.
    if (!hooks?.authorize) return json(403, { error: 'forbidden' });
    const method = request.method;
    const known = (await service.agentChats.list(info.namespace)).find((item) => item.id === id);
    const key = `${info.namespace}/${id}`;
    const agentOf = (name: string) => (name.startsWith(`${app}/`) ? name.slice(app.length + 1) : name);
    const allowed = (agent: string, act: AgentChatAction) => Promise.resolve(hooks.authorize({ ...info, agent, id, action: act })).catch(() => false);

    if (action === 'messages' && !path.length && method === 'POST') {
        let raw: Record<string, unknown>;
        try {
            raw = await request.json() as Record<string, unknown>;
        } catch {
            return json(400, { error: 'invalid body' });
        }
        const given = readSendBody(raw && typeof raw === 'object' ? raw : {});
        if (typeof given === 'string') return json(400, { error: given });
        // A chat is of one agent: the one it started with.
        const agent = known ? agentOf(known.agent) : given.start?.agent;
        if (!agent) return json(404, { error: 'no-chat' });
        if (given.start && given.start.agent !== agent) return json(409, { error: 'exists' });
        if (!(await allowed(agent, given.start && !known ? 'start' : 'send'))) return json(403, { error: 'forbidden' });
        // CR-092: one turn at a time: the one running goes on (followed with `GET …/events`).
        if (context.turns.has(key)) return json(409, { error: 'busy' });
        const project = given.start?.project ?? info.project;
        const who = { ...info, agent, id, ...(project ? { project } : {}) };
        let first = false;
        let text = given.text;
        if (given.start) {
            const prepared = hooks.prepare ? await hooks.prepare({ ...who, params: given.start.params, again: Boolean(known) }) : {};
            const { firstMessage, ...options } = prepared;
            // CR-106: without text, a new chat starts only with something to say: the skill of the agent or what the app
            // prepared; a chat that exists already needs the message of the person.
            if (!text.trim() && !given.answers && (known || !(context.startSkillOf(agent) || firstMessage?.trim()))) return json(400, { error: 'text is required' });
            const started = await service.agentChats.start(info.namespace, { ...options, id, agent, ...(project ? { project } : {}) });
            // New on the runner: its first message runs the skill of the agent on the topic, with what the app adds.
            if (!started.resumed && !known) {
                first = true;
                text = agentChatFirstMessage({ skill: context.startSkillOf(agent), topic: given.text, context: firstMessage, files: given.attachments?.map((file) => file.name) });
            }
            // Resumed on the runner (another browser started it): the message of the person only.
            if (!text.trim() && !given.answers) return json(400, { error: 'text is required' });
        }
        // CR-094: who wrote it, from the session (never from the browser): its tools get it on the runner.
        const by = { id: info.user.id, ...(info.user.name ? { name: info.user.name } : {}) };
        const message = { text, ...(given.model ? { model: given.model } : {}), ...(given.answers ? { answers: given.answers } : {}), ...(given.attachments?.length ? { attachments: given.attachments } : {}), ...(project ? { project } : {}), by };
        const turn: AgentChatTurn = {
            ...who, first, text: given.text, ...(given.answers ? { answers: given.answers } : {}),
            ...(given.attachments?.length ? { attachments: given.attachments.map((file) => file.name) } : {}),
            reply: '', steps: [], seconds: 0,
        };
        // CR-092: the turn runs with a signal of the server, not of the request: a browser that goes away (a reload)
        // stops nothing; only `POST …/stop` does.
        const running: RunningTurn = { events: [], listeners: new Set(), controller: new AbortController(), stopped: false };
        context.turns.set(key, running);
        const tell = (event: RunnerChatEvent | null) => {
            for (const listener of running.listeners) listener(event);
        };
        const started = context.now();
        void (async () => {
            try {
                for await (const event of service.agentChats.send(info.namespace, id, message, running.controller.signal)) {
                    if (event.type === 'text') turn.reply += event.text;
                    else if (event.type === 'step' && event.status === 'running') turn.steps.push({ id: event.id, label: event.label });
                    else if (event.type === 'question') turn.questions = event;
                    else if (event.type === 'approval') (turn.approvals ??= []).push({ id: event.id, tool: event.tool, approved: false });
                    else if (event.type === 'approval-decided') {
                        const asked = turn.approvals?.find((item) => item.id === event.id);
                        if (asked) Object.assign(asked, { approved: event.approved, ...(event.by ? { by: event.by } : {}), ...(event.reason ? { reason: event.reason } : {}), ...(event.expired ? { expired: true } : {}) });
                    } else if (event.type === 'tool-result') (turn.toolResults ??= []).push({ id: event.id, tool: event.tool, output: event.output });
                    else if (event.type === 'done' || event.type === 'error') {
                        if (event.outcome) turn.outcome = event.outcome;
                        if (event.type === 'error') turn.error = event.message;
                    }
                    running.events.push(event);
                    tell(event);
                }
            } catch (failure) {
                if (!running.stopped) {
                    turn.error = failure instanceof Error ? failure.message : String(failure);
                    const event: RunnerChatEvent = { type: 'error', message: turn.error };
                    running.events.push(event);
                    tell(event);
                }
            }
            if (running.stopped) turn.stopped = true;
            turn.seconds = Math.round((context.now() - started) / 1000);
            if (hooks.onTurn) await Promise.resolve(hooks.onTurn(turn)).catch((failure: unknown) => log('agent chat turn not kept', { app, namespace: info.namespace, chat: id, error: String(failure).slice(0, 300) }));
            log('agent chat turn', { app, namespace: info.namespace, chat: id, agent, steps: turn.steps.length, seconds: turn.seconds, ...(turn.questions ? { questions: turn.questions.questions.length } : {}), ...(turn.approvals ? { approvals: turn.approvals.length, approved: turn.approvals.filter((item) => item.approved).length } : {}), ...(turn.error ? { error: turn.error.slice(0, 300) } : {}), ...(turn.stopped ? { stopped: true } : {}) });
            context.turns.delete(key);
            tell(null);
        })();
        return follow(running);
    }

    if (!known) return json(404, { error: 'no-chat' });
    const agent = agentOf(known.agent);
    if (action === 'stop' && !path.length && method === 'POST') {
        if (!(await allowed(agent, 'send'))) return json(403, { error: 'forbidden' });
        // CR-092: the turn running stops on the runner, then its stream here.
        const running = context.turns.get(key);
        if (running) running.stopped = true;
        const stopped = await service.agentChats.stop(info.namespace, id);
        running?.controller.abort();
        return json(200, { stopped: stopped || !!running });
    }
    // CR-094: a call of a tool waiting for a person, decided by the person of the session (`approve` of the app).
    if (action === 'approvals' && path.length === 1 && method === 'POST') {
        if (!(await allowed(agent, 'approve'))) return json(403, { error: 'forbidden' });
        let raw: Record<string, unknown>;
        try {
            raw = await request.json() as Record<string, unknown>;
        } catch {
            return json(400, { error: 'invalid body' });
        }
        const decision = readApproval(raw && typeof raw === 'object' ? raw : {});
        if (typeof decision === 'string') return json(400, { error: decision });
        const by = { id: info.user.id, ...(info.user.name ? { name: info.user.name } : {}) };
        const answered = await service.agentChats.approve(info.namespace, id, path[0]!, { ...decision, by });
        log('agent chat approval', { app, namespace: info.namespace, chat: id, agent, approved: decision.approved, answered });
        return json(200, { answered });
    }
    // CR-092: whether a turn runs now, and its events so far then the next ones until it ends.
    if (!action && method === 'GET') {
        if (!(await allowed(agent, 'read'))) return json(403, { error: 'forbidden' });
        return json(200, { busy: context.turns.has(key) });
    }
    if (action === 'events' && !path.length && method === 'GET') {
        if (!(await allowed(agent, 'read'))) return json(403, { error: 'forbidden' });
        const running = context.turns.get(key);
        if (!running) return json(200, { busy: false });
        return follow(running);
    }
    if (action === 'files' && method === 'GET') {
        if (!(await allowed(agent, 'read'))) return json(403, { error: 'forbidden' });
        if (!path.length) return json(200, await service.agentChats.files(info.namespace, id));
        // The parts of the path come decoded.
        const file = path.join('/');
        if (file.split('/').some((part) => !part || part === '..' || part === '.')) return json(400, { error: 'invalid path' });
        return json(200, await service.agentChats.file(info.namespace, id, file));
    }
    if (!action && method === 'DELETE') {
        if (!(await allowed(agent, 'close'))) return json(403, { error: 'forbidden' });
        const forget = new URL(request.url).searchParams.get('forget') === 'true';
        return json(200, { closed: await service.agentChats.close(info.namespace, id, forget ? { forget: true } : {}) });
    }
    return json(404, { error: 'not found' });
}
