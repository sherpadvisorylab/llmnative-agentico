import { describe, expect, it, vi } from 'vitest';
import type { RunnerChatEvent } from '@llmnative/runner/client';
import { createAgentChatExecutor } from '../../src/backend/agentChatExecutor';
import { createAgenticoBackend } from '../../src/backend/agenticoBackend';
import type { AgentExecutorTurn } from '../../src/domain/agentDefinition';
import type { AgentChatSendBody } from '../../src/domain/agentChat';
import { agentChatFirstMessage } from '../../src/domain/agentChat';

// CR-091: the agent chat of a package as a chat of Agentico, in the browser.

type Params = { designId: string; projectId: string };

function fakeClient(replies: RunnerChatEvent[][]) {
    const sent: Array<{ id: string; body: AgentChatSendBody }> = [];
    return {
        sent,
        client: {
            async *send(id: string, body: AgentChatSendBody) {
                sent.push({ id, body });
                for (const event of replies.shift() ?? []) yield event;
            },
            stop: vi.fn(async () => true),
            files: vi.fn(async () => ({ files: [], cut: false, live: true })),
            file: vi.fn(async () => ({ path: 'a', status: 'new' as const, content: '' })),
            close: vi.fn(async () => true),
        },
    };
}

function turnOf(extra: Partial<AgentExecutorTurn<Params, Params>> = {}) {
    const seen = { text: [] as string[], reasoning: [] as Array<{ text: string; done?: boolean }>, steps: [] as unknown[], questions: [] as unknown[] };
    const turn: AgentExecutorTurn<Params, Params> = {
        params: { designId: 'a1b2c3d4', projectId: 'shop' }, context: { designId: 'a1b2c3d4', projectId: 'shop' }, text: 'A greeting tool', first: true,
        signal: new AbortController().signal,
        onText: (text) => seen.text.push(text),
        onReasoning: (text, part) => seen.reasoning.push({ text, ...(part?.done ? { done: true } : {}) }),
        onStep: (step) => seen.steps.push(step),
        onQuestions: async (questions, part) => { seen.questions.push({ questions, part }); return []; },
        ...extra,
    };
    return { turn, seen };
}

describe('CR-091: the executor of an agent chat', () => {
    it('opens the chat with its first message, shows what comes, then sends the answers to its questions; the model as the runner names it', async () => {
        const { client, sent } = fakeClient([
            [
                { type: 'reasoning', text: 'Think' }, { type: 'reasoning', text: 'ing' },
                { type: 'step', id: 's1', label: 'Read README.md', status: 'running' },
                { type: 'step', id: 's1', label: 'Read README.md', status: 'done' },
                { type: 'text', text: 'Two ' }, { type: 'text', text: 'questions.' },
                { type: 'question', id: 'q1', questions: [{ question: 'Who uses it?', options: [{ label: 'Staff' }] }] },
                { type: 'done', outcome: { status: 'ok', usage: { inputTokens: 10, outputTokens: 5 }, model: 'opus' } as never },
            ],
            [{ type: 'text', text: 'Thanks.' }, { type: 'done' }],
        ]);
        const executor = createAgentChatExecutor<Params, Params, never>({ package: 'design-bmad', client, chatId: (params) => params.designId, project: (params) => params.projectId });
        expect(executor).toMatchObject({ modelChoice: true, attachments: true });
        const { turn, seen } = turnOf({ model: 'runner:claude-code/opus', reasoning: 'high', attachments: [{ name: 'notes.md', mimeType: 'text/markdown', base64: 'eA==' }] });
        const reply = await executor.turn(turn);
        expect(sent[0]).toEqual({
            id: 'a1b2c3d4',
            body: {
                text: 'A greeting tool', model: { provider: 'claude-code', model: 'opus', effort: 'high' },
                attachments: [{ name: 'notes.md', mimeType: 'text/markdown', base64: 'eA==' }],
                start: { agent: 'design-bmad', project: 'shop', params: { designId: 'a1b2c3d4', projectId: 'shop' } },
            },
        });
        expect(reply).toEqual({ text: 'Two questions.', outcome: { status: 'ok', usage: { inputTokens: 10, outputTokens: 5 }, model: 'opus' } });
        expect(seen.text).toEqual(['Two ', 'Two questions.']);
        expect(seen.reasoning).toEqual([{ text: 'Think' }, { text: 'Thinking' }, { text: 'Thinking', done: true }]);
        expect(seen.steps).toEqual([{ id: 's1', label: 'Read README.md', status: 'running' }, { id: 's1', label: 'Read README.md', status: 'done' }]);
        expect(seen.questions).toEqual([{ questions: [{ question: 'Who uses it?', options: [{ label: 'Staff' }] }], part: { id: 'q1' } }]);

        // The next message: no start, the answers by the id of their questions; opencode with its variant.
        const next = turnOf({ first: false, text: '', model: 'runner:opencode/glm', reasoning: 'max', answers: { id: 'q1', answers: [{ values: ['Staff'] }] } });
        expect(await executor.turn(next.turn)).toEqual({ text: 'Thanks.' });
        expect(sent[1]).toEqual({ id: 'a1b2c3d4', body: { text: '', model: { provider: 'opencode', model: 'glm', variant: 'max' }, answers: { q1: [['Staff']] } } });
    });

    it('a failure of the runner is the failure of the turn, with its words', async () => {
        const { client } = fakeClient([[{ type: 'text', text: 'Hm' }, { type: 'error', message: 'no-credit' }]]);
        const executor = createAgentChatExecutor<Params, Params, never>({ package: 'design-bmad', client, chatId: (params) => params.designId });
        await expect(executor.turn(turnOf().turn)).rejects.toThrow('no-credit');
    });

    it('the first message of a chat: the skill on the topic, the context of the app, the files given', () => {
        expect(agentChatFirstMessage({ skill: 'bmad-product-brief', topic: ' A tool ', context: 'Memory: acme/shop.', files: ['a.md', 'b.txt'] }))
            .toBe('Start with the skill `bmad-product-brief` on this topic: A tool\n\nMemory: acme/shop.\n\nFiles given: a.md, b.txt (in /work/attachments/).');
        expect(agentChatFirstMessage({ topic: 'Hi' })).toBe('Hi');
    });

    it('the client reads its events one per line, without the pings; a refusal is an error with its code', async () => {
        const body = ['{"type":"text","text":"Hel', 'lo"}\n{"type":"ping"}\n', '{"type":"done"}\n'];
        const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
            if (String(url).endsWith('/agents/-/agent-chats/ffffffff/messages')) return new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 });
            expect(JSON.parse(String(init?.body))).toEqual({ text: 'Hi' });
            return new Response(new ReadableStream({ start(controller) { for (const part of body) controller.enqueue(new TextEncoder().encode(part)); controller.close(); } }), { status: 200 });
        });
        const backend = createAgenticoBackend({ baseUrl: 'https://host.test/api', fetch: fetchImpl as unknown as typeof fetch });
        const events: unknown[] = [];
        for await (const event of backend.agentChats!.send('a1b2c3d4', { text: 'Hi' })) events.push(event);
        expect(events).toEqual([{ type: 'text', text: 'Hello' }, { type: 'done' }]);
        expect(fetchImpl.mock.calls[0]![0]).toBe('https://host.test/api/agents/-/agent-chats/a1b2c3d4/messages');
        await expect(backend.agentChats!.send('ffffffff', { text: 'Hi' })[Symbol.asyncIterator]().next()).rejects.toMatchObject({ status: 403, code: 'forbidden' });
    });
});

describe('CR-092: a turn that goes on whoever follows it', () => {
    it('stopping a turn is said to the server: the connection going away stops nothing', async () => {
        const { client } = fakeClient([]);
        const controller = new AbortController();
        client.send = async function* (_id: string, _body: AgentChatSendBody, signal?: AbortSignal) {
            yield { type: 'text', text: 'Work' } as RunnerChatEvent;
            await new Promise<void>((resolve) => signal?.addEventListener('abort', () => resolve(), { once: true }));
            throw new DOMException('aborted', 'AbortError');
        } as never;
        const executor = createAgentChatExecutor<Params, Params, never>({ package: 'design-bmad', client, chatId: (params) => params.designId });
        const { turn } = turnOf({ signal: controller.signal });
        const reply = executor.turn(turn);
        await new Promise((resolve) => setTimeout(resolve, 0));
        controller.abort();
        await expect(reply).rejects.toThrow();
        expect(client.stop).toHaveBeenCalledWith('a1b2c3d4');
    });

    it('a chat reopened follows the turn still running: shown as it comes; none: nothing', async () => {
        const { client } = fakeClient([]);
        const followed: string[] = [];
        const running = { current: true };
        const withFollow = {
            ...client,
            busy: vi.fn(async () => running.current),
            async *follow(id: string) {
                followed.push(id);
                if (!running.current) return;
                yield { type: 'text', text: 'Half' } as RunnerChatEvent;
                yield { type: 'text', text: ' done.' } as RunnerChatEvent;
                yield { type: 'question', id: 'q2', questions: [{ question: 'Next?' }] } as RunnerChatEvent;
                yield { type: 'done' } as RunnerChatEvent;
            },
        };
        const executor = createAgentChatExecutor<Params, Params, never>({ package: 'design-bmad', client: withFollow, chatId: (params) => params.designId });
        const { turn, seen } = turnOf();
        expect(await executor.busy!(turn.params)).toBe(true);
        expect(await executor.follow!(turn)).toEqual({ text: 'Half done.' });
        expect(seen.text).toEqual(['Half', 'Half done.']);
        expect(seen.questions).toEqual([{ questions: [{ question: 'Next?' }], part: { id: 'q2' } }]);
        expect(followed).toEqual(['a1b2c3d4']);
        running.current = false;
        expect(await executor.busy!(turn.params)).toBe(false);
        expect(await executor.follow!(turn)).toBeNull();
        // A chat without an id of its own (a new one) has no turn elsewhere; a client without follow neither.
        expect(await executor.busy!({ designId: '', projectId: 'shop' })).toBe(false);
        expect(await createAgentChatExecutor<Params, Params, never>({ package: 'design-bmad', client, chatId: (params) => params.designId }).follow!(turn)).toBeNull();
    });

    it('the client asks whether a turn runs and follows it, one event per line; none to follow: no event', async () => {
        const fetchImpl = vi.fn(async (url: string, init?: RequestInit) => {
            if (String(url).endsWith('/a1b2c3d4')) return new Response(JSON.stringify({ busy: true }), { status: 200 });
            expect(init?.method).toBe('GET');
            if (String(url).endsWith('/ffffffff/events')) return new Response(JSON.stringify({ busy: false }), { status: 200 });
            return new Response('{"type":"text","text":"Hi"}\n{"type":"done"}\n', { status: 200 });
        });
        const backend = createAgenticoBackend({ baseUrl: 'https://host.test/api', fetch: fetchImpl as unknown as typeof fetch });
        expect(await backend.agentChats!.busy!('a1b2c3d4')).toBe(true);
        const events: unknown[] = [];
        for await (const event of backend.agentChats!.follow!('a1b2c3d4')) events.push(event);
        expect(events).toEqual([{ type: 'text', text: 'Hi' }, { type: 'done' }]);
        expect(fetchImpl.mock.calls[1]![0]).toBe('https://host.test/api/agents/-/agent-chats/a1b2c3d4/events');
        const none: unknown[] = [];
        for await (const event of backend.agentChats!.follow!('ffffffff')) none.push(event);
        expect(none).toEqual([]);
    });
});
