import { describe, expect, it, vi } from 'vitest';
import type { RunnerChatEvent } from '@llmnative/runner/client';
import { approvalPartId, createAgentChatExecutor } from '../../src/backend/agentChatExecutor';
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
        // CR-106: a chat the app opens by itself has no topic: the skill alone.
        expect(agentChatFirstMessage({ skill: 'grill', topic: ' ', context: 'Memory: acme/shop.' })).toBe('Start with the skill `grill`.\n\nMemory: acme/shop.');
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

describe('CR-094: the calls of tools that wait for the person', () => {
    const until = '2026-12-23T10:14:00.000Z';
    const labels = {
        approvalHeader: 'Approvazione', approve: 'Approva', reject: 'Rifiuta', approveQuestion: 'Approvi? {action}', approvalWaitsUntil: 'Ti aspetta fino alle {time}',
        approvalApproved: 'Approvata', approvalApprovedBy: 'Approvata da {name}', approvalRejected: 'Rifiutata', approvalRejectedBy: 'Rifiutata da {name}', approvalExpired: 'Scaduta',
    };

    it('a question Approve / Reject in the words of the app; the answer goes to the server, the turn goes on', async () => {
        const { client } = fakeClient([[
            { type: 'approval', id: 'c1', tool: 'create_issue', input: { title: 'Login broken' }, until },
            { type: 'approval-decided', id: 'c1', approved: true, by: { id: 'ana', name: 'Ana' } },
            { type: 'text', text: 'Opened #7.' },
            { type: 'done' },
        ]]);
        const approve = vi.fn(async () => true);
        const executor = createAgentChatExecutor<Params, Params, never>({
            package: 'design-bmad', client: { ...client, approve }, chatId: (params) => params.designId, labels,
            describeApproval: (tool, input) => (tool === 'create_issue' ? `open the issue "${String(input.title)}"` : undefined),
        });
        const closed: unknown[] = [];
        const { turn, seen } = turnOf({
            onQuestions: async (questions, part) => { seen.questions.push({ questions, part }); return [{ id: 'approval', values: ['Approva', 'ok'] }]; },
            onQuestionsClosed: (partId, answers) => closed.push({ partId, answers }),
        });
        expect(await executor.turn(turn)).toEqual({ text: 'Opened #7.' });
        const [asked] = seen.questions as Array<{ questions: Array<{ question: string; header: string; options: unknown[]; custom: boolean }>; part: { id: string } }>;
        expect(asked.part).toEqual({ id: approvalPartId('c1') });
        expect(asked.questions[0]).toMatchObject({ header: 'Approvazione', options: [{ label: 'Approva' }, { label: 'Rifiuta' }], custom: true });
        expect(asked.questions[0]!.question).toMatch(/^Approvi\? open the issue "Login broken"\n\nTi aspetta fino alle /);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(approve).toHaveBeenCalledWith('a1b2c3d4', 'c1', { approved: true, reason: 'ok' });
        // Decided (here or elsewhere): the question closes with how it ended, said with who.
        expect(closed).toEqual([{ partId: 'approval-c1', answers: [{ id: 'approval', values: ['Approva'] }] }]);
        expect(seen.steps).toEqual([{ id: 'approval-c1-decided', label: 'Approvata da Ana', status: 'done' }]);
    });

    it('rejected elsewhere with a reason, or past its time: closed; without the words of the app the tool and its input; English by default', async () => {
        const { client } = fakeClient([[
            { type: 'approval', id: 'c2', tool: 'close_issue', input: { number: 3 }, until },
            { type: 'approval-decided', id: 'c2', approved: false, by: { id: 'bob' }, reason: 'not now' },
            { type: 'approval', id: 'c3', tool: 'close_issue', input: {}, until },
            { type: 'approval-decided', id: 'c3', approved: false, expired: true },
            { type: 'done' },
        ]]);
        const executor = createAgentChatExecutor<Params, Params, never>({ package: 'design-bmad', client, chatId: (params) => params.designId });
        const closed: unknown[] = [];
        const { turn, seen } = turnOf({ onQuestions: (questions, part) => { seen.questions.push({ questions, part }); return new Promise(() => undefined); }, onQuestionsClosed: (partId, answers) => closed.push({ partId, answers }) });
        await executor.turn(turn);
        const questions = (seen.questions as Array<{ questions: Array<{ question: string }> }>).map((item) => item.questions[0]!.question.split('\n')[0]);
        expect(questions).toEqual(['Approve? close_issue {"number":3}', 'Approve? close_issue']);
        expect(closed).toEqual([{ partId: 'approval-c2', answers: [{ id: 'approval', values: ['Reject', 'not now'] }] }, { partId: 'approval-c3', answers: undefined }]);
        expect(seen.steps).toEqual([{ id: 'approval-c2-decided', label: 'Rejected by bob', status: 'done' }, { id: 'approval-c3-decided', label: 'Nobody approved it in time', status: 'done' }]);
    });

    it('the output of a tool shown as a card: a card of the app when it has one; none otherwise', async () => {
        const events: RunnerChatEvent[] = [{ type: 'tool-result', id: 'c1', tool: 'create_issue', output: { number: 7 } }, { type: 'tool-result', id: 'c2', tool: 'other', output: 1 }, { type: 'done' }];
        const cards: unknown[] = [];
        const { client } = fakeClient([events, events]);
        const withCards = createAgentChatExecutor<Params, Params, never>({
            package: 'design-bmad', client, chatId: (params) => params.designId,
            cardOf: (tool, output) => (tool === 'create_issue' ? { type: 'issue', data: output } as never : undefined),
        });
        await withCards.turn(turnOf({ onCard: (card) => cards.push(card) }).turn);
        expect(cards).toEqual([{ type: 'issue', data: { number: 7 } }]);
        await createAgentChatExecutor<Params, Params, never>({ package: 'design-bmad', client, chatId: (params) => params.designId }).turn(turnOf({ onCard: (card) => cards.push(card) }).turn);
        expect(cards).toHaveLength(1);
    });

    it('a chat reopened shows the approval still waiting; one answered after its turn sends nothing', async () => {
        const { client, sent } = fakeClient([]);
        const approve = vi.fn(async () => true);
        const withFollow = {
            ...client, approve,
            busy: vi.fn(async () => true),
            async *follow() {
                yield { type: 'approval', id: 'c4', tool: 'create_issue', input: { title: 'x' }, until } as RunnerChatEvent;
                yield { type: 'done' } as RunnerChatEvent;
            },
        };
        const executor = createAgentChatExecutor<Params, Params, never>({ package: 'design-bmad', client: withFollow, chatId: (params) => params.designId });
        const { turn, seen } = turnOf({ onQuestions: async (questions, part) => { seen.questions.push({ questions, part }); return [{ id: 'approval', values: ['Reject'] }]; } });
        await executor.follow!(turn);
        expect(seen.questions).toHaveLength(1);
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(approve).toHaveBeenCalledWith('a1b2c3d4', 'c4', { approved: false });
        // The answer to an approval as the next message (its turn over): not a message for the agent.
        const late = turnOf({ first: false, text: '', answers: { id: approvalPartId('c4'), answers: [{ values: ['Approve'] }] } });
        expect(await executor.turn(late.turn)).toEqual({ text: '' });
        expect(sent).toEqual([]);
    });

    it('the client sends the decision to the route of the chat', async () => {
        const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify({ answered: true }), { status: 200 }));
        const backend = createAgenticoBackend({ baseUrl: 'https://host.test/api', fetch: fetchImpl as unknown as typeof fetch });
        expect(await backend.agentChats!.approve!('a1b2c3d4', 'c1', { approved: false, reason: 'no' })).toBe(true);
        expect(fetchImpl.mock.calls[0]![0]).toBe('https://host.test/api/agents/-/agent-chats/a1b2c3d4/approvals/c1');
        expect(fetchImpl.mock.calls[0]![1]).toMatchObject({ method: 'POST' });
        expect(JSON.parse(String(fetchImpl.mock.calls[0]![1]!.body))).toEqual({ approved: false, reason: 'no' });
    });
});
