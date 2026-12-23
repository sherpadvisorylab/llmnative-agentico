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
    outcome?: RunnerOutcome;
    /** What went wrong, when the turn failed. */
    error?: string;
    seconds: number;
};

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
    /** The skill a chat of this agent starts with: the command of its package. */
    startSkillOf(agent: string): string | undefined;
    info: Omit<AgentChatRequestInfo, 'agent' | 'id'>;
    log: (event: string, details?: Record<string, unknown>) => void;
    now: () => number;
};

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
    if (!out.text.trim() && !out.answers) return 'text is required';
    return out;
}

/** `agents/-/agent-chats/:id[/messages|/stop|/files[/<path>]]`. */
export async function agentChatRoute(request: Request, context: RouteContext, rest: string[]): Promise<Response> {
    const { service, hooks, app, info, log } = context;
    const [id, action, ...path] = rest;
    if (!id || !AGENT_CHAT_ID.test(id)) return json(404, { error: 'not found' });
    // Without the word of the app nobody may: its chats are its own to give.
    if (!hooks?.authorize) return json(403, { error: 'forbidden' });
    const method = request.method;
    const known = (await service.agentChats.list(info.namespace)).find((item) => item.id === id);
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
        const project = given.start?.project ?? info.project;
        const who = { ...info, agent, id, ...(project ? { project } : {}) };
        let first = false;
        let text = given.text;
        if (given.start) {
            const prepared = hooks.prepare ? await hooks.prepare({ ...who, params: given.start.params, again: Boolean(known) }) : {};
            const { firstMessage, ...options } = prepared;
            const started = await service.agentChats.start(info.namespace, { ...options, id, agent, ...(project ? { project } : {}) });
            // New on the runner: its first message runs the skill of the agent on the topic, with what the app adds.
            if (!started.resumed && !known) {
                first = true;
                text = agentChatFirstMessage({ skill: context.startSkillOf(agent), topic: given.text, context: firstMessage, files: given.attachments?.map((file) => file.name) });
            }
        }
        const message = { text, ...(given.model ? { model: given.model } : {}), ...(given.answers ? { answers: given.answers } : {}), ...(given.attachments?.length ? { attachments: given.attachments } : {}), ...(project ? { project } : {}) };
        const started = context.now();
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
            async start(controller) {
                const turn: AgentChatTurn = {
                    ...who, first, text: given.text, ...(given.answers ? { answers: given.answers } : {}),
                    ...(given.attachments?.length ? { attachments: given.attachments.map((file) => file.name) } : {}),
                    reply: '', steps: [], seconds: 0,
                };
                const write = (event: RunnerChatEvent) => {
                    try {
                        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
                    } catch {
                        // The person left: the turn goes on on the runner, kept by `onTurn`.
                    }
                };
                try {
                    for await (const event of service.agentChats.send(info.namespace, id, message, request.signal)) {
                        if (event.type === 'text') turn.reply += event.text;
                        else if (event.type === 'step' && event.status === 'running') turn.steps.push({ id: event.id, label: event.label });
                        else if (event.type === 'question') turn.questions = event;
                        else if (event.type === 'done' || event.type === 'error') {
                            if (event.outcome) turn.outcome = event.outcome;
                            if (event.type === 'error') turn.error = event.message;
                        }
                        write(event);
                    }
                } catch (failure) {
                    if (!request.signal.aborted) {
                        turn.error = failure instanceof Error ? failure.message : String(failure);
                        write({ type: 'error', message: turn.error });
                    }
                }
                turn.seconds = Math.round((context.now() - started) / 1000);
                if (hooks.onTurn) await Promise.resolve(hooks.onTurn(turn)).catch((failure: unknown) => log('agent chat turn not kept', { app, namespace: info.namespace, chat: id, error: String(failure).slice(0, 300) }));
                log('agent chat turn', { app, namespace: info.namespace, chat: id, agent, steps: turn.steps.length, seconds: turn.seconds, ...(turn.questions ? { questions: turn.questions.questions.length } : {}), ...(turn.error ? { error: turn.error.slice(0, 300) } : {}) });
                try {
                    controller.close();
                } catch {
                    // Closed already.
                }
            },
        });
        return new Response(stream, { status: 200, headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
    }

    // Every other route is of a chat that exists.
    if (!known) return json(404, { error: 'no-chat' });
    const agent = agentOf(known.agent);
    if (action === 'stop' && !path.length && method === 'POST') {
        if (!(await allowed(agent, 'send'))) return json(403, { error: 'forbidden' });
        return json(200, { stopped: await service.agentChats.stop(info.namespace, id) });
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
