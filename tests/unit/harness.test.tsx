import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { act, renderHook, waitFor } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import { createHarnessExecutor, HarnessChatGone, harnessTranscript, runHostTool, useAgent, type AgentDefinition, type AgentExecutorTurn, type AgentTool, type AgenticoHarness, type AgenticoHarnessTurn } from '../../src';
import { AgenticoHarnessContext } from '../../src/presentation/harnessContext';

// CR-024: models of the host that run their own loop of tools, for every agent without an executor of its own.

const labels = { approveQuestion: 'Approve? {action}', approve: 'Approve', reject: 'Reject', rejected: 'Not done{reason}.' };

function turnSpy() {
    const steps: Array<{ id: string; label: string; status: string }> = [];
    const cards: unknown[] = [];
    let answers: Array<{ values: string[] }> = [];
    return {
        steps,
        cards,
        answer: (values: string[]) => { answers = [{ values }]; },
        turn: {
            onQuestions: vi.fn(async (_questions: Array<{ question: string; options: Array<{ label: string }> }>, _part?: { id?: string }) => answers.map((answer, index) => ({ id: `q${index}`, values: answer.values }))),
            onStep: (step: { id: string; label: string; status: string }) => steps.push(step),
            onCard: (card: unknown) => cards.push(card),
        },
    };
}

const publish: AgentTool = {
    name: 'publish',
    description: 'Publishes the page',
    inputSchema: z.object({ page: z.string() }),
    outputSchema: z.object({ published: z.string() }),
    effect: 'write',
    needsApproval: true,
    describeApproval: (input) => `publish ${String(input.page)}`,
    describeInvocation: (input) => `Publishing ${String(input.page)}`,
    execute: async (input) => ({ published: input.page }),
    card: (input) => ({ id: 'card', title: `Published ${String(input.page)}` }),
};

describe('a tool of the app called by a harness', () => {
    it('runs after the approval of the person, with its step and its card', async () => {
        const spy = turnSpy();
        spy.answer(['Approve']);
        const done = await runHostTool([publish], 'publish', { page: 'home' }, spy.turn, labels);
        expect(done).toEqual({ result: { published: 'home' } });
        expect(spy.turn.onQuestions.mock.calls[0]?.[0][0]).toMatchObject({ question: 'Approve? publish home', options: [{ label: 'Approve' }, { label: 'Reject' }] });
        expect(spy.steps.map((step) => step.status)).toEqual(['running', 'done']);
        expect(spy.steps[0].label).toBe('Publishing home');
        expect(spy.cards).toEqual([{ id: 'card', title: 'Published home' }]);
    });

    it('CR-060: a tool that works for a while shows its card at once, once, and hears the stop of the turn', async () => {
        const spy = turnSpy();
        const stop = new AbortController();
        let heard: AbortSignal | undefined;
        const working: AgentTool = {
            name: 'redirects', description: 'Maps', inputSchema: z.object({}), outputSchema: z.object({ status: z.string() }), effect: 'read',
            execute: async (_input, work) => {
                heard = work?.signal;
                work?.card({ id: 'run-1', title: 'Redirects' });
                work?.card({ id: 'run-1', title: 'Redirects again' });
                return { status: 'ok' };
            },
        };
        expect(await runHostTool([working], 'redirects', {}, { ...spy.turn, signal: stop.signal }, labels)).toEqual({ result: { status: 'ok' } });
        expect(spy.cards).toEqual([{ id: 'run-1', title: 'Redirects' }]);
        expect(heard).toBe(stop.signal);
    });

    it('rejected, it does not run and the harness reads why; wrong calls are errors, never throws', async () => {
        const spy = turnSpy();
        spy.answer(['Reject', 'not today']);
        const execute = vi.spyOn(publish, 'execute');
        expect(await runHostTool([publish], 'publish', { page: 'home' }, spy.turn, labels)).toEqual({ result: 'Not done (not today).', isError: true });
        expect(execute).not.toHaveBeenCalled();
        expect(await runHostTool([publish], 'nope', {}, spy.turn, labels)).toMatchObject({ isError: true });
        expect(await runHostTool([publish], 'publish', { page: 3 }, spy.turn, labels)).toMatchObject({ isError: true });
        const failing: AgentTool = { name: 'boom', description: '', inputSchema: z.object({}), outputSchema: z.object({}), effect: 'read', execute: async () => { throw new Error('down'); } };
        expect(await runHostTool([failing], 'boom', {}, spy.turn, labels)).toEqual({ result: 'down', isError: true });
        expect(spy.steps.at(-1)?.status).toBe('error');
    });
});

type Params = { goal: string };
type Ctx = { site: string };

function definition(): AgentDefinition<Params, Ctx, { said: string }> {
    return {
        buildContext: async () => ({ site: 'acme.com' }),
        buildPrompt: (params, context) => `Brief for ${context.site}: ${params.goal}`,
        buildFollowUpPrompt: (text) => `Follow-up: ${text}`,
        parseResponse: (raw) => ({ said: raw }),
        fallback: () => ({ said: 'none' }),
        getTools: () => [publish],
    };
}

function fakeHarness() {
    const turns: AgenticoHarnessTurn[] = [];
    const close = vi.fn((_chatId: string) => undefined);
    const harness: AgenticoHarness & { close: typeof close } = {
        models: () => [{ label: 'Claude Code · your subscription', value: 'runner:claude-code/sonnet', group: 'Your subscription' }],
        turn: async (turn) => {
            turns.push(turn);
            return { text: `reply ${turns.length}` };
        },
        close,
    };
    return { harness, turns };
}

const executorTurn = (over: Partial<AgentExecutorTurn<Params, Ctx>>): AgentExecutorTurn<Params, Ctx> => ({
    params: { goal: 'a landing page' },
    context: { site: 'acme.com' },
    text: '',
    first: true,
    signal: new AbortController().signal,
    model: 'runner:claude-code/sonnet',
    onText: () => {},
    onReasoning: () => {},
    onStep: () => {},
    onQuestions: async () => [],
    ...over,
});

describe('an agent on the harness', () => {
    it('sends its brief first, then the follow-ups on the same chat, its tools as JSON Schema, its parsing', async () => {
        const { harness, turns } = fakeHarness();
        const executor = createHarnessExecutor(definition(), harness, { labels });
        expect(executor.alongside).toBe(true);
        expect(executor.canRewind).toBe(true);
        expect(executor.models?.({ goal: '' })).toHaveLength(1);
        const first = await executor.turn(executorTurn({ text: 'a landing page' }));
        expect(first).toEqual({ text: 'reply 1', result: { said: 'reply 1' } });
        expect(turns[0]).toMatchObject({ first: true, prompt: 'Brief for acme.com: a landing page', model: 'runner:claude-code/sonnet' });
        expect(turns[0].chatId).toMatch(/^[0-9a-f]{8}$/);
        expect(turns[0].tools).toEqual([{ name: 'publish', description: 'Publishes the page', inputSchema: expect.objectContaining({ type: 'object', properties: { page: { type: 'string' } } }) }]);

        await executor.turn(executorTurn({ first: false, text: 'make it blue' }));
        expect(turns[1]).toMatchObject({ first: false, prompt: 'Follow-up: make it blue', chatId: turns[0].chatId });
    });

    it('starts a new chat with the chat so far when taken back to a message, closing the one before', async () => {
        const { harness, turns } = fakeHarness();
        const executor = createHarnessExecutor(definition(), harness, { labels });
        await executor.turn(executorTurn({ text: 'a landing page' }));
        await executor.turn(executorTurn({
            first: false,
            text: 'make it green',
            rewound: { activity: [
                { id: 'u1', kind: 'user', label: 'You', status: 'done', detail: 'a landing page' },
                { id: 't1', kind: 'thinking', label: '', status: 'done', detail: 'Here it is.' },
            ] },
        }));
        expect(turns[1].first).toBe(true);
        expect(turns[1].chatId).not.toBe(turns[0].chatId);
        expect(harness.close).toHaveBeenCalledWith(turns[0].chatId);
        expect(turns[1].prompt).toBe('Brief for acme.com: a landing page\n\n## The chat so far\n\nPerson: a landing page\n\nAgent: Here it is.\n\n---\n\nmake it green');
    });

    it('the chat gone from the harness (the runner made room): a new one with the chat so far, the person sees only the answer', async () => {
        const { harness, turns } = fakeHarness();
        let gone = false;
        const turn = harness.turn;
        harness.turn = async (next) => {
            if (gone && !next.first) {
                turns.push(next);
                throw new HarnessChatGone();
            }
            return turn(next);
        };
        const executor = createHarnessExecutor(definition(), harness, { labels, earlier: () => [
            { id: 'u1', kind: 'user', label: 'You', status: 'done', detail: 'a landing page' },
            { id: 't1', kind: 'thinking', label: '', status: 'done', detail: 'reply 1' },
        ] });
        await executor.turn(executorTurn({ text: 'a landing page' }));
        gone = true;
        const answer = await executor.turn(executorTurn({ first: false, text: 'make it blue' }));
        expect(answer.text).toBe('reply 3');
        expect(turns[2]).toMatchObject({ first: true });
        expect(turns[2].chatId).not.toBe(turns[0].chatId);
        expect(turns[2].prompt).toBe('Brief for acme.com: a landing page\n\n## The chat so far\n\nPerson: a landing page\n\nAgent: reply 1\n\n---\n\nmake it blue');
    });

    it('is offered next to the AI catalog for an agent without an executor, and answers the turns of its models', async () => {
        const { harness, turns } = fakeHarness();
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={harness}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        const agent = definition();
        const { result } = renderHook(() => useAgent(agent), { wrapper });
        expect(result.current.alongside).toBe(true);
        let pending!: Promise<{ said: string } | null>;
        act(() => { pending = result.current.run({ goal: 'a landing page' }, { model: 'runner:claude-code/sonnet' }); });
        await waitFor(() => expect(turns).toHaveLength(1));
        await act(async () => { expect(await pending).toEqual({ said: 'reply 1' }); });
        expect(result.current.remoteModels.map((model) => model.value)).toEqual(['runner:claude-code/sonnet']);
        expect(turns[0].prompt).toBe('Brief for acme.com: a landing page');
        // The model picked stays picked once the chat has started (not taken back to the first of the catalog).
        expect(result.current.selectedModel).toBe('runner:claude-code/sonnet');
        // A new chat (another page, a reload) starts on the model picked last.
        const next = renderHook(() => useAgent(definition()), { wrapper });
        act(() => { void next.result.current.run({ goal: 'another page' }); });
        await waitFor(() => expect(turns).toHaveLength(2));
        expect(next.result.current.selectedModel).toBe('runner:claude-code/sonnet');
        expect(turns[1].model).toBe('runner:claude-code/sonnet');
    });

    it('is offered to an agent with an executor of its own alongside the catalog too: its turns go to the harness', async () => {
        // An agent like the chat of a project: its executor only narrows the AI catalog (to a provider the browser
        // has not) and offers no model of its own; the subscriptions on the runner must still be there.
        const { harness, turns } = fakeHarness();
        const own = vi.fn(async () => ({ text: 'own executor' }));
        const agent: AgentDefinition<Params, Ctx, { said: string }> = {
            ...definition(),
            executor: { alongside: true, models: () => [], catalogProviders: () => ['claude-code'], turn: own },
        };
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={harness}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        const { result } = renderHook(() => useAgent(agent), { wrapper });
        await act(async () => { await result.current.resume({ goal: 'a landing page' }, { history: [], activity: [] }); });
        expect(result.current.remoteModels.map((model) => model.value)).toEqual(['runner:claude-code/sonnet']);
        // Nothing of the catalog is allowed: it starts on the model of the runner, and the person can send.
        expect(result.current.selectedModel).toBe('runner:claude-code/sonnet');
        await act(async () => { await result.current.sendMessage('Is there anything to do?'); });
        expect(turns).toHaveLength(1);
        expect(turns[0].model).toBe('runner:claude-code/sonnet');
        expect(own).not.toHaveBeenCalled();
        // The runner takes files: the composer offers them, and they go with the message to the harness.
        expect(result.current.executorAttachments).toBe(true);
        await act(async () => { await result.current.sendMessage('Look at this', { attachments: [new File(['hello'], 'note.txt', { type: 'text/plain' })] }); });
        expect(turns[1].attachments?.length).toBe(1);
    });

    it('shows and keeps a reply as replyText makes it, and gives the chat so far back to the model the same way', async () => {
        // A chat that shows the name of who speaks: the signature the model writes at the start of a paragraph goes.
        const unsigned = (text: string) => text.replace(/(^|\n\n)Jonny:\s*/g, '$1');
        const { harness, turns } = fakeHarness();
        harness.turn = async (turn) => {
            turns.push(turn);
            turn.onText('Jonny: Preparo la bozza.');
            turn.onText('Jonny: Preparo la bozza.\n\nJonny: Ecco la bozza.');
            return { text: 'Jonny: Preparo la bozza.\n\nJonny: Ecco la bozza.' };
        };
        const agent: AgentDefinition<Params, Ctx, { said: string }> = { ...definition(), conversational: true, replyText: (text) => unsigned(text) };
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={harness}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        const { result } = renderHook(() => useAgent(agent), { wrapper });
        // A chat saved with signed replies: given back to the model without them.
        await act(async () => {
            await result.current.resume({ goal: 'a landing page' }, {
                history: [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'Jonny: Ciao!' }],
                activity: [
                    { id: 'u1', kind: 'user', label: 'You', status: 'done', detail: 'hi' },
                    { id: 't1', kind: 'thinking', label: '', status: 'done', detail: 'Jonny: Ciao!' },
                ],
            });
        });
        await act(async () => { await result.current.sendMessage('Is there anything to do?'); });
        expect(turns[0].prompt).toContain('Agent: Ciao!');
        expect(turns[0].prompt).not.toContain('Jonny:');
        const reply = result.current.activity.at(-1);
        expect(reply?.parts?.find((part) => part.type === 'text')).toMatchObject({ text: 'Preparo la bozza.\n\nEcco la bozza.' });
        expect(result.current.snapshot()?.history.at(-1)).toEqual({ role: 'assistant', content: 'Preparo la bozza.\n\nEcco la bozza.' });
        expect(result.current.snapshot()?.history[1]).toEqual({ role: 'assistant', content: 'Ciao!' });
    });

    it('the chat so far for a new chat on the harness: the replies as replyText keeps them', () => {
        expect(harnessTranscript([
            { id: 'u1', kind: 'user', label: 'You', status: 'done', detail: 'Jonny: are you there?' },
            { id: 't1', kind: 'thinking', label: '', status: 'done', detail: 'Jonny: yes' },
        ], (text) => text.replace(/^Jonny:\s*/, ''))).toBe('Person: Jonny: are you there?\n\nAgent: yes');
    });

    it('what the person did with a card reaches the model: in the chat so far, and with the next message', async () => {
        const draft = { type: 'card' as const, id: 'c1', title: 'Settings: the title is cut', actions: [{ id: 'open', label: 'Open the CR' }, { id: 'discard', label: 'Discard' }] };
        // A chat saved with a card already opened: in the chat so far of a new chat on the harness.
        expect(harnessTranscript([
            { id: 't1', kind: 'thinking', label: '', status: 'done', detail: 'Here is the draft.', parts: [{ ...draft, outcome: { status: 'done', text: 'CR #372 opened', link: { label: '#372', url: 'https://x/372' } } }] },
        ])).toBe('Agent: Here is the draft.\n\n[On the card "Settings: the title is cut" the person acted: CR #372 opened (#372: https://x/372)]');

        // A card opened in this chat: the model hears it with the next message.
        const { harness, turns } = fakeHarness();
        const agent: AgentDefinition<Params, Ctx, { said: string }> = {
            ...definition(),
            conversational: true,
            onCardAction: async () => ({ status: 'done', text: 'CR #373 opened' }),
        };
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={harness}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        const { result } = renderHook(() => useAgent(agent), { wrapper });
        await act(async () => {
            await result.current.resume({ goal: 'a landing page' }, { history: [], activity: [{ id: 't1', kind: 'thinking', label: '', status: 'done', parts: [draft] }] });
        });
        await act(async () => { await result.current.sendMessage('hi'); });
        await act(async () => { await result.current.cardAction('t1', 'c1', 'open'); });
        await act(async () => { await result.current.sendMessage('and now?'); });
        expect(turns[1].prompt).toBe('Follow-up: [On the card "Settings: the title is cut" the person chose "Open the CR": CR #373 opened]\n\nand now?');
    });
});

describe('an agent of a project of the app on the harness (CR-061)', () => {
    it('starts on the model and effort Agentico resolves for its project, not the choice of the project of the person', async () => {
        const { harness, turns } = fakeHarness();
        const models = [...harness.models(), { label: 'Claude Code · opus', value: 'runner:claude-code/opus', group: 'Your subscription' }];
        const resolveFor = vi.fn(async (project: string, agent: string) => (project === 'shop' && agent === 'project-chat' ? { model: 'runner:claude-code/opus', reasoning: 'high' as const } : undefined));
        const withProjects: AgenticoHarness = {
            ...harness,
            models: () => models,
            defaultModel: () => 'runner:claude-code/sonnet',
            choiceFor: () => ({ model: 'runner:claude-code/sonnet', reasoning: 'low' }),
            resolveFor,
        };
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={withProjects}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        const agent = { ...definition(), modelProject: (params: Params) => (params.goal === 'for the shop' ? 'shop' : undefined) };
        localStorage.clear();
        const { result } = renderHook(() => useAgent(agent, { agent: 'project-chat' }), { wrapper });
        let pending!: Promise<{ said: string } | null>;
        act(() => { pending = result.current.run({ goal: 'for the shop' }, { openingMessage: 'What is open?' }); });
        await waitFor(() => expect(turns).toHaveLength(1));
        await act(async () => { await pending; });
        expect(resolveFor).toHaveBeenCalledWith('shop', 'project-chat');
        expect(turns[0]).toMatchObject({ model: 'runner:claude-code/opus', reasoning: 'high' });
    });
});

describe('CR-085: a remote agent with the models of the runner', () => {
    const models = [{ label: 'Claude Code · sonnet', value: 'runner:claude-code/sonnet', group: 'Your subscription' }, { label: 'Claude Code · opus', value: 'runner:claude-code/opus', group: 'Your subscription' }];
    const setup = (modelChoice: boolean) => {
        const { harness, turns } = fakeHarness();
        const resolveFor = vi.fn(async (project: string, agent: string) => (project === 'shop' && agent === 'playbook-design-bmad' ? { model: 'runner:claude-code/opus', reasoning: 'high' as const } : undefined));
        const withProjects: AgenticoHarness = { ...harness, models: () => models, defaultModel: () => 'runner:claude-code/sonnet', resolveFor };
        const remoteTurns: Array<AgentExecutorTurn<Params, Ctx>> = [];
        const agent: AgentDefinition<Params, Ctx, { said: string }> = {
            ...definition(),
            modelProject: () => 'shop',
            executor: {
                ...(modelChoice ? { modelChoice: true } : {}),
                models: () => [{ label: 'Own model', value: 'own' }],
                turn: async (turn) => {
                    remoteTurns.push(turn);
                    return { text: 'from the studio' };
                },
            },
        };
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={withProjects}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        localStorage.clear();
        const hook = renderHook(() => useAgent(agent, { agent: 'playbook-design-bmad' }), { wrapper });
        return { hook, turns, remoteTurns, resolveFor };
    };

    it('offers the models of the runner, starts on the model and effort of its project, and its executor answers the turn', async () => {
        const { hook: { result }, turns, remoteTurns, resolveFor } = setup(true);
        await act(async () => { await result.current.run({ goal: 'a brief' }, { openingMessage: 'A greeting tool' }); });
        expect(resolveFor).toHaveBeenCalledWith('shop', 'playbook-design-bmad');
        expect(result.current.remoteModels.map((option) => option.value)).toEqual(models.map((option) => option.value));
        expect(remoteTurns[0]).toMatchObject({ model: 'runner:claude-code/opus', reasoning: 'high', first: true });
        // The runner of the chats never answers it: only its choice is used.
        expect(turns).toHaveLength(0);
    });

    it('the effort chosen in the chat wins over the project', async () => {
        const { hook: { result }, remoteTurns } = setup(true);
        await act(async () => { await result.current.run({ goal: 'a brief' }, { openingMessage: 'A greeting tool' }); });
        act(() => { result.current.setReasoning('low'); });
        await act(async () => { await result.current.sendMessage('go on'); });
        expect(remoteTurns[1]).toMatchObject({ reasoning: 'low' });
    });

    it('CR-089: a chat reopened before the models of the runner came keeps the model chosen in it, not the project\'s', async () => {
        const { harness } = fakeHarness();
        let offered: typeof models = [];
        const late: AgenticoHarness = { ...harness, models: () => offered, defaultModel: () => 'runner:claude-code/sonnet', resolveFor: async () => ({ model: 'runner:claude-code/sonnet' }) };
        const agent: AgentDefinition<Params, Ctx, { said: string }> = {
            ...definition(),
            modelProject: () => 'shop',
            executor: { modelChoice: true, turn: async () => ({ text: 'ok' }) },
        };
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={late}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        localStorage.clear();
        const { result, rerender } = renderHook(() => useAgent(agent, { agent: 'playbook-design-bmad' }), { wrapper });
        await act(async () => { await result.current.resume({ goal: 'a brief' }, { history: [], activity: [], model: 'runner:claude-code/opus' }); });
        // The models of the runner come now.
        offered = models;
        rerender();
        await waitFor(() => expect(result.current.selectedModel).toBe('runner:claude-code/opus'));
        expect(result.current.snapshot()?.model).toBe('runner:claude-code/opus');
    });

    const onProject = (current: () => AgenticoHarness | null, buildContext?: () => Promise<Ctx>) => {
        const remoteTurns: Array<AgentExecutorTurn<Params, Ctx>> = [];
        const agent: AgentDefinition<Params, Ctx, { said: string }> = {
            ...definition(),
            ...(buildContext ? { buildContext } : {}),
            modelProject: () => 'shop',
            executor: {
                modelChoice: true, models: () => [{ label: 'Own', value: 'own' }], defaultModel: () => 'own',
                turn: async (turn) => { remoteTurns.push(turn); return { text: 'ok' }; },
            },
        };
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={current()}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        localStorage.clear();
        return { hook: renderHook(() => useAgent(agent, { agent: 'playbook-design-bmad' }), { wrapper }), remoteTurns };
    };
    const sonnetProject = (): AgenticoHarness => ({ ...fakeHarness().harness, models: () => models, defaultModel: () => 'runner:claude-code/sonnet', resolveFor: async () => ({ model: 'runner:claude-code/sonnet' }) });

    it('CR-089: a new chat starts on the model chosen in the composer that started it, not the project\'s', async () => {
        const project = sonnetProject();
        const { hook: { result }, remoteTurns } = onProject(() => project);
        act(() => { result.current.setSelectedModel('runner:claude-code/opus'); });
        await act(async () => { await result.current.run({ goal: 'a brief' }, { openingMessage: 'A greeting tool', model: 'runner:claude-code/opus' }); });
        expect(remoteTurns[0].model).toBe('runner:claude-code/opus');
        expect(result.current.selectedModel).toBe('runner:claude-code/opus');
    });

    it('CR-089: a chat reopened while the runner answers keeps its model and offers the models of the runner', async () => {
        let current: AgenticoHarness | null = null;
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const { hook: { result, rerender } } = onProject(() => current, async () => { await gate; return { site: 'acme.com' }; });
        let pending!: Promise<unknown>;
        act(() => { pending = result.current.resume({ goal: 'a brief' }, { history: [], activity: [], model: 'runner:claude-code/opus' }); });
        // The runner answers while the chat is reopened.
        current = sonnetProject();
        rerender();
        await act(async () => { release(); await pending; });
        expect(result.current.remoteModels.map((option) => option.value)).toEqual(models.map((option) => option.value));
        expect(result.current.selectedModel).toBe('runner:claude-code/opus');
    });

    it('without modelChoice a remote agent keeps its own models, as before', async () => {
        const { hook: { result }, remoteTurns, resolveFor } = setup(false);
        await act(async () => { await result.current.run({ goal: 'a brief' }, { openingMessage: 'A greeting tool' }); });
        expect(result.current.remoteModels.map((option) => option.value)).toEqual(['own']);
        expect(resolveFor).not.toHaveBeenCalled();
        // No default of its own: the first turn goes without a model until the person picks one, as before.
        expect(remoteTurns[0].model).toBeUndefined();
        expect(remoteTurns[0].reasoning).toBeUndefined();
    });
});

describe('CR-107: the default an app gives its agent', () => {
    const models = [{ label: 'Claude Code · sonnet', value: 'runner:claude-code/sonnet', group: 'Your subscription' }, { label: 'Claude Code · opus', value: 'runner:claude-code/opus', group: 'Your subscription' }];
    const modelFor = (saved: string) => (saved === 'claude-code::opus' ? 'runner:claude-code/opus' : undefined);

    it('is one of the models of the harness, as is or saved as provider::model; not offered: only the effort', async () => {
        const { appDefault } = await import('../../src/domain/harness');
        const { harness } = fakeHarness();
        const onRunner: AgenticoHarness = { ...harness, models: () => models, modelFor };
        expect(appDefault(onRunner, { model: 'claude-code::opus', effort: 'high' })).toEqual({ model: 'runner:claude-code/opus', reasoning: 'high' });
        expect(appDefault(onRunner, { model: 'runner:claude-code/sonnet' })).toEqual({ model: 'runner:claude-code/sonnet' });
        expect(appDefault(onRunner, { model: 'openrouter::gone', effort: 'low' })).toEqual({ reasoning: 'low' });
        expect(appDefault(onRunner, { model: 'openrouter::gone' })).toBeUndefined();
        expect(appDefault(onRunner, undefined)).toBeUndefined();
    });

    it('the executor runs with it when the project chose nothing, before the default of the harness; the project wins', () => {
        const { harness } = fakeHarness();
        const onRunner: AgenticoHarness = { ...harness, models: () => models, modelFor, defaultModel: () => 'runner:claude-code/sonnet' };
        const app = { model: 'claude-code::opus' };
        const params = { goal: 'x' } as Params;
        expect(createHarnessExecutor(definition(), onRunner, { labels, agent: 'project-chat', defaults: app }).defaultModel!(params)).toBe('runner:claude-code/opus');
        const chosen: AgenticoHarness = { ...onRunner, choiceFor: () => ({ model: 'runner:claude-code/sonnet' }) };
        expect(createHarnessExecutor(definition(), chosen, { labels, agent: 'project-chat', defaults: app }).defaultModel!(params)).toBe('runner:claude-code/sonnet');
        expect(createHarnessExecutor(definition(), onRunner, { labels, agent: 'project-chat', defaults: { model: 'openrouter::gone' } }).defaultModel!(params)).toBe('runner:claude-code/sonnet');
        // As the project's choice, before the model the person used last (useAgent keeps that one after the project's).
        const withApp = createHarnessExecutor(definition(), onRunner, { labels, agent: 'project-chat', defaults: { ...app, effort: 'high' } });
        expect(withApp.projectModel!(params)).toBe('runner:claude-code/opus');
        expect(withApp.projectReasoning!(params)).toBe('high');
        expect(createHarnessExecutor(definition(), chosen, { labels, agent: 'project-chat', defaults: app }).projectModel!(params)).toBe('runner:claude-code/sonnet');
    });
});

describe('CR-107: the default of the app before the model the person used last', () => {
    it('a chat of an agent whose project chose nothing starts on the default of the app, not on the one remembered', async () => {
        const { registerSubagents } = await import('../../src');
        const { harness, turns } = fakeHarness();
        const models = [...harness.models(), { label: 'Claude Code · opus', value: 'runner:claude-code/opus', group: 'Your subscription' }];
        const onRunner: AgenticoHarness = {
            ...harness,
            models: () => models,
            defaultModel: () => 'runner:claude-code/sonnet',
            modelFor: (saved) => (saved === 'claude-code::claude-opus-5-6' ? 'runner:claude-code/opus' : undefined),
        };
        registerSubagents([{
            id: 'project-chat', label: 'Jonny', icon: 'bot', description: 'The orchestrator.', commands: [],
            definition: definition(), toParams: (input: Record<string, unknown>) => input,
            defaults: { model: 'claude-code::claude-opus-5-6', effort: 'high' },
        } as never]);
        localStorage.clear();
        localStorage.setItem('llmnative-cms.selectedAIModel', 'runner:claude-code/sonnet');
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={onRunner}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        const { result } = renderHook(() => useAgent(definition(), { agent: 'project-chat' }), { wrapper });
        let pending!: Promise<{ said: string } | null>;
        act(() => { pending = result.current.run({ goal: 'the project' }, { openingMessage: 'What is open?' }); });
        await waitFor(() => expect(turns).toHaveLength(1));
        await act(async () => { await pending; });
        expect(turns[0]).toMatchObject({ model: 'runner:claude-code/opus', reasoning: 'high' });
        registerSubagents([]);
        localStorage.clear();
    });
});
