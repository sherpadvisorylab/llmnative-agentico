// CR-086: a sub agent that starts a chat of its own from "/" (or a button of the app), with the params the app gives, the
// models of the runner and the model and effort its project chose for it.
import React, { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { z } from 'zod';
import { I18nProvider, type EditorCommand } from '@llmnative/react';
import {
    Agentico,
    AgenticoProvider,
    newChatChanged,
    registerSubagents,
    slashStartOf,
    useAgentico,
    type AgentExecutorTurn,
    type AgenticoHarness,
    type AgenticoScope,
    type SubagentManifest,
} from '../../src';
import { createAgenticoBackend, type AgenticoBackend } from '../../src/backend/agenticoBackend';
import type { AgentChatSendBody } from '../../src/domain/agentChat';
import { useSlashSubagents } from '../../src/presentation/slashSubagents';

type Params = { project: string; session: string; topic: string };
type Turn = AgentExecutorTurn<Params, Params> & { reply: (text: string) => void };

const models = [
    { label: 'Claude Code · sonnet', value: 'runner:claude-code/sonnet', group: 'Your subscription' },
    { label: 'Claude Code · opus', value: 'runner:claude-code/opus', group: 'Your subscription' },
];

/** The project the page is on: none, the agents of the projects are not offered. */
let project: string | null = 'shop';
let sessions = 0;

function designer(turns: Turn[], extra: Partial<SubagentManifest<Params, Params, never>> = {}): SubagentManifest<Params, Params, never> {
    return {
        id: 'design-bmad',
        label: 'BMAD',
        icon: 'lightbulb',
        description: 'Designs with the BMAD method.',
        commands: [],
        onlyWhenAnchored: true,
        slashGroup: 'Design',
        slashStart: () => (project ? {
            label: 'BMAD',
            start: (message: string) => ({ params: { project: project!, session: `s${++sessions}`, topic: message }, taskId: `design-${sessions}` }),
        } : null),
        toParams: (input) => ({ project: String(input.project ?? ''), session: String(input.session ?? ''), topic: String(input.topic ?? '') }),
        definition: {
            buildContext: (params) => params,
            buildPrompt: () => '',
            buildFollowUpPrompt: (text) => text,
            parseResponse: () => null,
            fallback: () => { throw new Error('no fallback'); },
            modelProject: (params) => params.project,
            executor: {
                modelChoice: true,
                attachments: true,
                turn: (turn) => new Promise((resolve) => { turns.push({ ...turn, reply: (text) => resolve({ text }) }); }),
            },
        },
        ...extra,
    };
}

const other = {
    id: 'liquid', label: 'Liquid importer', icon: 'code', description: 'Imports.',
    commands: [{ name: 'run', summary: 'Run', inputSchema: z.object({}), describeOutput: () => '' }],
    definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: (text: string) => text, parseResponse: () => null, fallback: () => ({}) },
    toParams: (input: Record<string, unknown>) => input,
} as never;

function harnessOf() {
    const resolveFor = vi.fn(async (of: string, agent: string) => (of === 'shop' && agent === 'design-bmad' ? { model: 'runner:claude-code/opus', reasoning: 'high' as const } : undefined));
    const harness: AgenticoHarness = {
        models: () => models,
        defaultModel: () => 'runner:claude-code/sonnet',
        resolveFor,
        turn: async () => ({ text: 'from the harness' }),
    };
    return { harness, resolveFor };
}

let agentico: ReturnType<typeof useAgentico> | undefined;
function Probe({ open }: { open?: boolean }) {
    agentico = useAgentico();
    const { openPanel } = agentico;
    useEffect(() => { if (open) openPanel(); }, [open, openPanel]);
    return null;
}

function renderPanel(harness: AgenticoHarness) {
    return render(
        <I18nProvider>
            <AgenticoProvider scope={{ id: 'acme' } as AgenticoScope} harness={harness}>
                <Probe open />
                <Agentico />
            </AgenticoProvider>
        </I18nProvider>,
    );
}

const send = (container: HTMLElement, text: string) => {
    fireEvent.change(container.querySelector('textarea')!, { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: /Run/i }));
};

beforeEach(() => { localStorage.clear(); project = 'shop'; sessions = 0; agentico = undefined; });
afterEach(() => { localStorage.clear(); registerSubagents([]); });

describe('CR-086: "/" with the agents that start a chat of their own', () => {
    const slashOf = (onlyStarts?: boolean) => renderHook(() => useSlashSubagents(undefined, onlyStarts ? { onlyStarts } : undefined), {
        wrapper: ({ children }) => <I18nProvider><AgenticoProvider scope={{ id: 'acme' } as AgenticoScope}>{children}</AgenticoProvider></I18nProvider>,
    });

    it('offers it under its group while it answers, also when onlyWhenAnchored; not when it answers null', async () => {
        registerSubagents([designer([]), other]);
        const { result } = slashOf();
        const lines = (commands: EditorCommand[]) => commands.map((command) => [command.name, command.group]);
        expect(lines(result.current)).toEqual([['design-bmad', 'Design'], ['liquid', 'Sub agents']]);
        act(() => { project = null; newChatChanged(); });
        expect(lines(result.current)).toEqual([['liquid', 'Sub agents']]);
        expect(slashStartOf('design-bmad')).toBeNull();
        act(() => { project = 'shop'; newChatChanged(); });
        expect(slashStartOf('design-bmad')).toMatchObject({ subagentId: 'design-bmad', label: 'BMAD' });
    });

    it('in the chat of a sub agent only those agents', () => {
        registerSubagents([designer([]), other]);
        const { result } = slashOf(true);
        expect(result.current.map((command) => command.name)).toEqual(['design-bmad']);
    });

    it('without slashStart "/" is as before', () => {
        registerSubagents([designer([], { slashStart: undefined }), other]);
        const { result } = slashOf();
        expect(result.current.map((command) => command.name)).toEqual(['liquid']);
    });
});

describe('CR-086: a new chat with the agent chosen', () => {
    it('openNewChat shows its band and runs nothing until the person writes; the first message starts it with its params, files, model and effort', async () => {
        const turns: Turn[] = [];
        registerSubagents([designer(turns), other]);
        const { harness, resolveFor } = harnessOf();
        const { container } = renderPanel(harness);
        await waitFor(() => expect(agentico).toBeDefined());
        act(() => { agentico!.openNewChat('design-bmad'); });
        const band = await waitFor(() => {
            const found = container.querySelector('[data-agent-band]');
            expect(found?.textContent).toContain('BMAD');
            return found;
        });
        expect(band).not.toBeNull();
        // The model and effort of the project for the agent, among the models of the runner.
        await waitFor(() => expect(resolveFor).toHaveBeenCalledWith('shop', 'design-bmad'));
        expect(turns).toHaveLength(0);

        send(container, 'A checkout in one page');
        await waitFor(() => expect(turns).toHaveLength(1));
        expect(turns[0].params).toMatchObject({ project: 'shop', topic: 'A checkout in one page' });
        expect(turns[0].params.session).toMatch(/^s\d+$/);
        expect(turns[0].text).toBe('A checkout in one page');
        expect(turns[0]).toMatchObject({ model: 'runner:claude-code/opus', reasoning: 'high' });
        expect(agentico!.task?.id).toBe(`design-${turns[0].params.session.slice(1)}`);
        await act(async () => { turns[0].reply('What is the main flow?'); });
        expect(await screen.findByText('What is the main flow?')).toBeInTheDocument();
    });

    it('chosen with "/" in the chat of another sub agent, the next message starts it in a new chat', async () => {
        const turns: Turn[] = [];
        const others: Turn[] = [];
        registerSubagents([designer(turns), { ...designer(others), id: 'project-chat', label: 'Jonny', slashStart: undefined, onlyWhenAnchored: true } as never]);
        const { harness } = harnessOf();
        const { container } = renderPanel(harness);
        await waitFor(() => expect(agentico).toBeDefined());
        act(() => { agentico!.startSubagent('project-chat', { project: 'shop', session: 'c1', topic: 'Hi' }, { taskId: 'chat-1', openingMessage: 'Hi' }); });
        await waitFor(() => expect(others).toHaveLength(1));
        await act(async () => { others[0].reply('Hello.'); });
        await screen.findByText('Hello.');
        act(() => { agentico!.setSlashChoice('design-bmad'); });
        await waitFor(() => expect(container.querySelector('[data-agent-band]')?.textContent).toContain('BMAD'));
        send(container, 'Map the orders');
        await waitFor(() => expect(turns).toHaveLength(1));
        expect(turns[0].params).toMatchObject({ project: 'shop', topic: 'Map the orders' });
        expect(turns[0]).toMatchObject({ model: 'runner:claude-code/opus', reasoning: 'high' });
        // The chat of before had no new turn; the band is gone.
        expect(others).toHaveLength(1);
        await waitFor(() => expect(agentico!.slashChoice).toBeNull());
        expect(agentico!.task?.id).toBe(`design-${turns[0].params.session.slice(1)}`);
    });

    it('the effort and model picked in the new chat win over the project', async () => {
        const turns: Turn[] = [];
        registerSubagents([designer(turns)]);
        const { harness, resolveFor } = harnessOf();
        const { container } = renderPanel(harness);
        await waitFor(() => expect(agentico).toBeDefined());
        act(() => { agentico!.openNewChat('design-bmad'); });
        await waitFor(() => expect(resolveFor).toHaveBeenCalled());
        const { useAgentModelChoice } = await import('../../src/presentation/agentStart');
        const start = slashStartOf('design-bmad');
        const { result } = renderHook(() => useAgentModelChoice(start), {
            wrapper: ({ children }) => <I18nProvider><AgenticoProvider scope={{ id: 'acme' } as AgenticoScope} harness={harness}>{children}</AgenticoProvider></I18nProvider>,
        });
        await waitFor(() => expect(result.current?.model).toBe('runner:claude-code/opus'));
        expect(result.current?.reasoning).toBe('high');
        act(() => { result.current!.setModel('runner:claude-code/sonnet'); });
        act(() => { result.current!.setReasoning('low'); });
        expect(result.current).toMatchObject({ model: 'runner:claude-code/sonnet', reasoning: 'low' });
        expect(container).toBeTruthy();
    });
});

describe('CR-107: the composer starts from the default the app gives its agent', () => {
    const composer = async (harness: AgenticoHarness, defaults: SubagentManifest['defaults']) => {
        registerSubagents([designer([], { defaults })]);
        const { useAgentModelChoice } = await import('../../src/presentation/agentStart');
        const start = slashStartOf('design-bmad');
        return renderHook(() => useAgentModelChoice(start), {
            wrapper: ({ children }) => <I18nProvider><AgenticoProvider scope={{ id: 'acme' } as AgenticoScope} harness={harness}>{children}</AgenticoProvider></I18nProvider>,
        });
    };
    const modelFor = (saved: string) => (saved === 'claude-code::opus' ? 'runner:claude-code/opus' : undefined);

    it('the project chose nothing: the model and effort of the app, not the default of the runner', async () => {
        const { harness, resolveFor } = harnessOf();
        project = 'other';
        const { result } = await composer({ ...harness, modelFor }, { model: 'claude-code::opus', effort: 'max' });
        await waitFor(() => expect(resolveFor).toHaveBeenCalledWith('other', 'design-bmad'));
        await waitFor(() => expect(result.current).toMatchObject({ model: 'runner:claude-code/opus', reasoning: 'max' }));
    });

    it('the choice of the project wins over the default of the app', async () => {
        const { harness, resolveFor } = harnessOf();
        const { result } = await composer({ ...harness, modelFor }, { model: 'runner:claude-code/sonnet', effort: 'low' });
        await waitFor(() => expect(resolveFor).toHaveBeenCalledWith('shop', 'design-bmad'));
        await waitFor(() => expect(result.current).toMatchObject({ model: 'runner:claude-code/opus', reasoning: 'high' }));
    });

    it('a model of the app the runner does not run now: the default of the runner', async () => {
        const { harness } = harnessOf();
        project = 'other';
        const { result } = await composer({ ...harness, modelFor }, { model: 'openrouter::gone' });
        await waitFor(() => expect(result.current?.model).toBe('runner:claude-code/sonnet'));
    });
});

describe('CR-091: a sub agent that is an agent chat of a package', () => {
    it('its turns go to the agent chat through the server of Agentico, with the model of the runner; no executor of the app', async () => {
        const sent: Array<{ id: string; body: AgentChatSendBody }> = [];
        const base = createAgenticoBackend({ baseUrl: 'https://host.test/api', fetch: (async () => new Response('{}', { status: 404 })) as typeof fetch });
        const backend: AgenticoBackend = {
            ...base,
            agentChats: {
                async *send(id, body) {
                    sent.push({ id, body });
                    yield { type: 'text', text: 'Which users?' };
                    yield { type: 'done' };
                },
                stop: async () => true,
                files: async () => ({ files: [], cut: false, live: true }),
                file: async (_id, path) => ({ path, status: 'new', content: '' }),
                close: async () => true,
            },
        };
        const own = vi.fn();
        registerSubagents([designer([], {
            agentChat: { package: 'design-bmad' },
            chatEntityId: (params) => String(params.session ?? '') || undefined,
            slashStart: () => ({ label: 'BMAD', start: (message: string) => ({ params: { project: 'shop', session: 'a1b2c3d4', topic: message }, taskId: 'design-a1b2c3d4' }) }),
            definition: { ...designer([]).definition, executor: { modelChoice: true, turn: async () => { own(); return { text: 'own' }; } } },
        })]);
        const { harness } = harnessOf();
        const { container } = render(
            <I18nProvider>
                <AgenticoProvider scope={{ id: 'acme' } as AgenticoScope} harness={harness} settings={{ backend }}>
                    <Probe open />
                    <Agentico />
                </AgenticoProvider>
            </I18nProvider>,
        );
        await waitFor(() => expect(agentico).toBeDefined());
        act(() => { agentico!.openNewChat('design-bmad'); });
        await waitFor(() => expect(container.querySelector('[data-agent-band]')).not.toBeNull());
        send(container, 'A greeting tool');
        await waitFor(() => expect(sent).toHaveLength(1));
        expect(sent[0]).toMatchObject({
            id: 'a1b2c3d4',
            body: { text: 'A greeting tool', model: { provider: 'claude-code', model: 'opus', effort: 'high' }, start: { agent: 'design-bmad', project: 'shop', params: { project: 'shop', session: 'a1b2c3d4' } } },
        });
        await waitFor(() => expect(container.textContent).toContain('Which users?'));
        expect(own).not.toHaveBeenCalled();
    });
});

describe('CR-097: the chat goes on with the agent picked with "/"', () => {
    it('the messages before stay above under who wrote them, the agent hears them first; the person sees only their message', async () => {
        const turns: Turn[] = [];
        const others: Turn[] = [];
        registerSubagents([designer(turns), { ...designer(others), id: 'project-chat', label: 'Jonny', speaker: () => ({ name: 'Jonny', role: 'Orchestrator' }), slashStart: undefined, onlyWhenAnchored: true } as never]);
        const { harness } = harnessOf();
        const { container } = renderPanel(harness);
        await waitFor(() => expect(agentico).toBeDefined());
        act(() => { agentico!.startSubagent('project-chat', { project: 'shop', session: 'c1', topic: 'What is open?' }, { taskId: 'chat-1', openingMessage: 'What is open?' }); });
        await waitFor(() => expect(others).toHaveLength(1));
        await act(async () => { others[0].reply('Two CRs are open.'); });
        await screen.findByText('Two CRs are open.');
        act(() => { agentico!.setSlashChoice('design-bmad'); });
        await waitFor(() => expect(container.querySelector('[data-agent-band]')?.textContent).toContain('BMAD'));
        send(container, 'Design the first one');
        await waitFor(() => expect(turns).toHaveLength(1));
        // The agent hears what was said, with who said it, then the message of the person.
        expect(turns[0].text).toContain('Jonny (Orchestrator)');
        expect(turns[0].text).toContain('Jonny: Two CRs are open.');
        expect(turns[0].text).toContain('What is open?');
        expect(turns[0].text.endsWith('Design the first one')).toBe(true);
        expect(turns[0].params).toMatchObject({ topic: 'Design the first one' });
        // In the panel: the messages before, the reply of Jonny under its name, and the new message only as written.
        await waitFor(() => expect(agentico!.task?.id).toBe(`design-${turns[0].params.session.slice(1)}`));
        expect(screen.getByText('What is open?')).toBeInTheDocument();
        expect(screen.getByText('Two CRs are open.')).toBeInTheDocument();
        expect(screen.getByText('Design the first one')).toBeInTheDocument();
        expect(screen.getAllByText('Jonny (Orchestrator)').length).toBeGreaterThan(0);
        expect(container.textContent).not.toContain('you did not take part');
        await act(async () => { turns[0].reply('Here is the flow.'); });
        await screen.findByText('Here is the flow.');
        expect(screen.getByText('Two CRs are open.')).toBeInTheDocument();
    });

    it('a new chat with no messages starts as before, with no note', async () => {
        const turns: Turn[] = [];
        registerSubagents([designer(turns)]);
        const { harness } = harnessOf();
        const { container } = renderPanel(harness);
        await waitFor(() => expect(agentico).toBeDefined());
        act(() => { agentico!.openNewChat('design-bmad'); });
        await waitFor(() => expect(container.querySelector('[data-agent-band]')).not.toBeNull());
        send(container, 'A checkout');
        await waitFor(() => expect(turns).toHaveLength(1));
        expect(turns[0].text).toBe('A checkout');
    });

    it('"/" shows the name and heading its slashStart gives, else those of the manifest', () => {
        registerSubagents([designer([], { slashStart: () => ({ label: 'Jonny', role: 'orchestrator', slashLabel: 'Jonny (orchestrator)', slashGroup: 'Software delivery', start: () => ({ params: {} }) }) }), other]);
        const { result } = renderHook(() => useSlashSubagents(), {
            wrapper: ({ children }) => <I18nProvider><AgenticoProvider scope={{ id: 'acme' } as AgenticoScope}>{children}</AgenticoProvider></I18nProvider>,
        });
        expect(result.current.map((command) => [command.label, command.group])).toEqual([['Jonny (orchestrator)', 'Software delivery'], ['Liquid importer', 'Sub agents']]);
        // The picture of the name the page gives, as in its chat; none for the other line.
        expect(result.current[0].avatar).toBeTruthy();
        expect(result.current[1].avatar).toBeUndefined();
    });
});
