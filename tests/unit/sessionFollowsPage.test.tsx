// CR-033: one session that follows the page — the parameters and the tools of each message, the line of a page change.
import React from 'react';
import { describe, expect, it, vi, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { z } from 'zod';
import { I18nProvider, type AICompleteRequest } from '@llmnative/react';

const replies: string[] = [];
const requests: AICompleteRequest[] = [];
const mockProvider = {
    id: 'mock', label: 'Mock', defaultModel: 'm',
    getCapabilities: async () => ({}),
    validateApiKey: async () => ({ ok: true }),
    complete: async (request: AICompleteRequest) => {
        requests.push(request);
        return { type: 'text' as const, text: replies.shift() ?? '' };
    },
};

vi.mock('@llmnative/react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@llmnative/react')>();
    return { ...actual, useAIProviderRegistry: () => ({ registry: { mock: mockProvider } }) };
});
vi.mock('../../src/presentation/useAIModelCatalog', () => ({
    useAIModelCatalog: () => ({ hasProviders: true, modelsByProvider: {}, modelsLoading: false, selectedModel: 'mock/m', setSelectedModel: () => undefined }),
}));

const { useAgent, registerSubagents, resetAgenticoPrompts } = await import('../../src');
const { createOrchestratorAgentDefinition } = await import('../../src/domain/orchestrator/agenticoOrchestratorAgent');
type Params = { page: string };
type Definition = import('../../src').AgentDefinition<Params, Params, { text: string }>;

// The tools of a page: one named after it.
const definition: Definition = {
    buildContext: (params) => params,
    buildPrompt: (params) => `On ${params.page}.`,
    buildFollowUpPrompt: (text, params) => `[${params.page}] ${text}`,
    parseResponse: (raw) => (raw.trim() ? { text: raw.trim() } : null),
    fallback: () => ({ text: 'no model' }),
    getTools: (params) => [{ name: `tool_${params.page}`, description: 'A tool of the page.', inputSchema: z.object({}), outputSchema: z.object({}), effect: 'read', execute: async () => ({}) }],
};

const wrapper = ({ children }: { children: React.ReactNode }) => <I18nProvider>{children}</I18nProvider>;

afterEach(() => {
    requests.length = 0;
    replies.length = 0;
    resetAgenticoPrompts();
});

describe('a session that follows the page', () => {
    it('a message with the parameters of the page now is built with them, and offers the tools of that page', async () => {
        replies.push('first', 'second', 'third');
        const { result } = renderHook(() => useAgent(definition, { defaultEnabled: true }), { wrapper });
        await act(async () => { await result.current.run({ page: 'themes' }); });
        expect(requests.at(-1)?.tools?.map((tool) => tool.name)).toEqual(['tool_themes']);

        await act(async () => { await result.current.sendMessage('make a component', { params: { page: 'components' } }); });
        expect(requests.at(-1)?.prompt).toContain('[components] make a component');
        expect(requests.at(-1)?.tools?.map((tool) => tool.name)).toEqual(['tool_components']);

        // Without parameters the session keeps the last ones.
        await act(async () => { await result.current.sendMessage('and another'); });
        expect(requests.at(-1)?.prompt).toContain('[components] and another');
    });

    it('a page change is a line of the chat; two in a row leave the last one', async () => {
        replies.push('hi');
        const { result } = renderHook(() => useAgent(definition, { defaultEnabled: true }), { wrapper });
        await act(async () => { await result.current.run({ page: 'themes' }); });
        act(() => { result.current.note('Now on: Components'); });
        act(() => { result.current.note('Now on: Redirects'); });
        const events = result.current.activity.filter((entry) => entry.kind === 'event');
        expect(events).toHaveLength(1);
        expect(events[0]).toMatchObject({ kind: 'event', label: 'Now on: Redirects', status: 'done' });
        expect(result.current.activity.at(-1)?.kind).toBe('event');
    });
});

describe('the orchestrator on the page of now', () => {
    const manifest = (id: string) => ({
        id, label: id, icon: 'bot', description: `${id}.`, indexPath: `/${id}`, destinationIds: [],
        commands: [{ name: 'run', summary: `Run ${id}`, inputSchema: z.object({}), outputSchema: z.object({}), describeOutput: () => id }],
        definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
        toParams: (input: Record<string, unknown>) => input,
    });

    it('a follow-up carries where the person is now and the subagents offered there', () => {
        registerSubagents([manifest('theme'), manifest('liquid')]);
        const orchestrator = createOrchestratorAgentDefinition({ unavailable: '', continueWithoutAi: '', preparing: '', collecting: '' });
        const onThemes = { userGoal: 'hi', pageContext: 'Library › Themes', scopedSubagentId: null, route: { subagentIds: ['theme'], toolNames: [] } };
        const context = orchestrator.buildContext(onThemes) as never;
        const onComponents = { ...onThemes, pageContext: 'Library › Components', route: { subagentIds: ['liquid'], toolNames: [] } };
        const prompt = orchestrator.buildFollowUpPrompt('make a component', onComponents, context);
        expect(prompt.indexOf('Library › Components')).toBeLessThan(prompt.indexOf('make a component'));
        expect(prompt).toContain('Where the person is now');
        expect(prompt).not.toContain('Library › Themes');
        expect(prompt).toContain('liquid');
        expect(prompt).not.toMatch(/\btheme\b/);
        expect(orchestrator.getTools!(onComponents, context, { current: undefined }).map((tool) => tool.name)).toEqual(['liquid_run']);
    });
});

describe('tools on two levels', () => {
    const manifest = (id: string) => ({
        id, label: id.toUpperCase(), icon: 'bot', description: `Does ${id}.`, indexPath: `/${id}`, destinationIds: [],
        commands: [{ name: 'run', summary: `Run ${id}`, inputSchema: z.object({}), outputSchema: z.object({}), describeOutput: () => id }],
        definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
        toParams: (input: Record<string, unknown>) => input,
    });
    const labels = { unavailable: '', continueWithoutAi: '', preparing: '', collecting: '' };
    const onThemes = { userGoal: 'hi', pageContext: 'Themes', scopedSubagentId: null, route: { subagentIds: ['theme'], toolNames: [] } };

    it('the page offers its own; the others are loaded on request, stay loaded, and can be taken away', async () => {
        const { createLoadedToolsStore } = await import('../../src/domain/orchestrator/agenticoOrchestratorAgent');
        registerSubagents([manifest('theme'), manifest('liquid'), manifest('redirects')]);
        const store = createLoadedToolsStore();
        const orchestrator = createOrchestratorAgentDefinition(labels, { loaded: store });
        const context = orchestrator.buildContext(onThemes) as never;
        const tools = orchestrator.getTools!(onThemes, context, { current: undefined });
        expect(tools.map((tool) => tool.name)).toEqual(['theme_run', 'load_tools']);
        const loader = tools.find((tool) => tool.name === 'load_tools')!;
        expect(loader.description).toContain('- liquid: LIQUID — Does liquid.');
        expect(loader.description).toContain('- redirects: REDIRECTS — Does redirects.');
        expect(loader.description).not.toContain('- theme:');

        // The prompt of a message says what can be loaded, so the model loads it instead of saying it is unavailable.
        const prompt = orchestrator.buildFollowUpPrompt('make a component from this HTML', onThemes, context);
        expect(prompt).toContain('Tools you can load with load_tools');
        expect(prompt).toContain('- liquid: LIQUID — Does liquid.');
        expect(prompt).not.toContain('- theme: THEME');

        const version = orchestrator.reloadTools!.version(context);
        expect(await loader.execute({ names: ['redirects', 'nope'] })).toEqual({ loaded: ['redirects'], unknown: ['nope'] });
        expect(orchestrator.reloadTools!.version(context)).not.toBe(version);
        expect(orchestrator.getTools!(onThemes, context, { current: undefined }).map((tool) => tool.name)).toEqual(['theme_run', 'redirects_run', 'load_tools']);
        // On another page too, for the rest of the session.
        const onComponents = { ...onThemes, route: { subagentIds: ['liquid'], toolNames: [] } };
        expect(orchestrator.getTools!(onComponents, context, { current: undefined }).map((tool) => tool.name)).toEqual(['liquid_run', 'redirects_run', 'load_tools']);

        store.remove('redirects');
        expect(orchestrator.getTools!(onThemes, context, { current: undefined }).map((tool) => tool.name)).toEqual(['theme_run', 'load_tools']);
    });

    it('nothing to load (no routing: everything is offered), no load_tools', () => {
        registerSubagents([manifest('theme'), manifest('liquid')]);
        const orchestrator = createOrchestratorAgentDefinition(labels, { loaded: { get: () => ({ subagentIds: [], toolNames: [] }), add: () => undefined, version: () => 0 } });
        const everywhere = { ...onThemes, route: null };
        expect(orchestrator.getTools!(everywhere, orchestrator.buildContext(everywhere) as never, { current: undefined }).map((tool) => tool.name)).toEqual(['theme_run', 'liquid_run']);
    });

    it('on a harness, a turn that loaded tools goes on once more with them, and the person sees one reply', async () => {
        const { createLoadedToolsStore } = await import('../../src/domain/orchestrator/agenticoOrchestratorAgent');
        const { createHarnessExecutor } = await import('../../src');
        registerSubagents([manifest('theme'), manifest('redirects')]);
        const orchestrator = createOrchestratorAgentDefinition(labels, { loaded: createLoadedToolsStore() });
        const turns: Array<{ prompt: string; tools: string[]; first: boolean }> = [];
        const harness = {
            models: () => [],
            turn: async (turn: { prompt: string; first: boolean; tools: Array<{ name: string }>; callTool: (name: string, input: unknown) => Promise<unknown> }) => {
                turns.push({ prompt: turn.prompt, first: turn.first, tools: turn.tools.map((tool) => tool.name) });
                if (turns.length === 1) {
                    await turn.callTool('load_tools', { names: ['redirects'] });
                    return { text: 'Loading the redirects manager.' };
                }
                return { text: 'Which host?' };
            },
        };
        const executor = createHarnessExecutor(orchestrator, harness as never, { labels: { approveQuestion: '', approve: '', reject: '', rejected: '' } });
        const context = orchestrator.buildContext(onThemes);
        const shown: string[] = [];
        const answer = await executor.turn({
            params: onThemes, context: context as never, text: 'use the redirects manager', first: true, signal: new AbortController().signal, model: 'runner:x',
            onText: (text: string) => shown.push(text), onReasoning: () => {}, onStep: () => {}, onQuestions: async () => [],
        } as never);
        expect(turns.map((turn) => turn.tools)).toEqual([['theme_run', 'load_tools'], ['theme_run', 'redirects_run']]);
        expect(turns[1]).toMatchObject({ first: false, prompt: 'The tools you loaded are now available: go on with the request of the person.' });
        expect(answer.text).toBe('Loading the redirects manager.\n\nWhich host?');
    });
});

describe('the end of a step', () => {
    it('the model hears how it went with the next message, once; the chat shows the messages of the step', async () => {
        replies.push('first', 'second', 'third');
        const { result } = renderHook(() => useAgent(definition, { defaultEnabled: true }), { wrapper });
        await act(async () => { await result.current.run({ page: 'components' }); });
        act(() => { result.current.absorb([{ id: 's1', kind: 'thinking', label: 'Liquid', status: 'done', detail: '{"title":"Hero"}' }], '[The step ended: saved.]'); });
        expect(result.current.activity.at(-1)).toMatchObject({ id: 's1', detail: '{"title":"Hero"}' });
        await act(async () => { await result.current.sendMessage('thanks'); });
        expect(requests.at(-1)?.prompt).toContain('[components] [The step ended: saved.]\n\nthanks');
        expect(result.current.activity.filter((entry) => entry.kind === 'user').at(-1)?.detail).toBe('thanks');
        await act(async () => { await result.current.sendMessage('again'); });
        expect(requests.at(-1)?.prompt).not.toContain('The step ended');
    });
});

describe('the tools of a message on the runner', () => {
    it('the first message starts the chat with its tools, the next ones send the tools of the page now (runner 2.1)', async () => {
        const { createRunnerHarness } = await import('../../src/backend/runnerHarness');
        const started: unknown[] = [];
        const sent: Array<{ text: string; tools?: Array<{ name: string }>; model?: { effort?: string } }> = [];
        const client = {
            chats: {
                start: async (_id: string, tools?: unknown) => { started.push(tools); return { id: _id }; },
                send: (_id: string, message: { text: string; tools?: Array<{ name: string }>; model?: { effort?: string } }) => {
                    sent.push(message);
                    return (async function* () { yield { type: 'text', text: 'ok' }; yield { type: 'done' }; })();
                },
                answerCall: async () => true,
                stop: async () => true,
                close: async () => true,
            },
            models: async () => ({ providers: [] }),
        };
        const harness = createRunnerHarness(client as never, { group: () => '', noCredit: () => '', noProvider: '', noRunner: '', failed: () => '', modelsUnavailable: '' });
        const turn = (first: boolean, tool: string) => harness.turn({
            chatId: 'abcdef01', first, prompt: 'hi', model: 'runner:claude-code/sonnet',
            tools: [{ name: tool, description: '', inputSchema: {} }], callTool: async () => ({ result: null }),
            signal: new AbortController().signal, onText: () => {}, onReasoning: () => {}, onStep: () => {},
        } as never);
        await turn(true, 'read_theme');
        await turn(false, 'html-to-liquid_import');
        expect(started).toEqual([[{ name: 'read_theme', description: '', inputSchema: {} }]]);
        expect(sent[0].tools).toBeUndefined();
        expect(sent[1].tools?.map((tool) => tool.name)).toEqual(['html-to-liquid_import']);
    });

    it('CR-070: a turn that no level gives an effort runs with medium, as the settings show it', async () => {
        const { createRunnerHarness } = await import('../../src/backend/runnerHarness');
        const sent: Array<{ model?: { effort?: string } }> = [];
        const client = {
            chats: {
                start: async (id: string) => ({ id }),
                send: (_id: string, message: { model?: { effort?: string } }) => {
                    sent.push(message);
                    return (async function* () { yield { type: 'text', text: 'ok' }; yield { type: 'done' }; })();
                },
                answerCall: async () => true, stop: async () => true, close: async () => true,
            },
            models: async () => ({ providers: [] }),
        };
        const harness = createRunnerHarness(client as never, { group: () => '', noCredit: () => '', noProvider: '', noRunner: '', failed: () => '', modelsUnavailable: '' });
        await harness.turn({
            chatId: 'abcdef02', first: true, prompt: 'hi', model: 'runner:claude-code/sonnet', tools: [], callTool: async () => ({ result: null }),
            signal: new AbortController().signal, onText: () => {}, onReasoning: () => {}, onStep: () => {},
        } as never);
        expect(sent[0]?.model?.effort).toBe('medium');
        // No subscription default read: the harness says none of its own.
        expect(harness.effortOf?.('runner:claude-code/sonnet')).toBeUndefined();
    });
});
