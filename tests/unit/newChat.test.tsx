// CR-061: the subagent a new chat of the panel starts with, as the app says, in place of the orchestrator.
import React, { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { z } from 'zod';
import { I18nProvider } from '@llmnative/react';
import {
    Agentico,
    AgenticoProvider,
    newChatChanged,
    registerSubagents,
    useAgentico,
    type AgentExecutorTurn,
    type AgenticoScope,
    type SubagentManifest,
} from '../../src';
import { entityChatTaskId } from '../../src/domain/entityChatStore';
import type { EditorCommand } from '@llmnative/react';

type Params = { project: string; topic?: string };
type Turn = AgentExecutorTurn<Params, Params> & { reply: (text: string) => void };

function chatManifest(turns: Turn[]): SubagentManifest<Params, Params, string> {
    return {
        id: 'project-chat',
        label: 'Project chat',
        icon: 'bot',
        description: 'Talks about a project.',
        commands: [{ name: 'start', summary: 'Start', inputSchema: z.object({ project: z.string() }), outputSchema: z.object({}), describeOutput: () => 'chat' }],
        definition: {
            buildContext: (params) => params,
            buildPrompt: () => { throw new Error('no prompt'); },
            buildFollowUpPrompt: () => { throw new Error('no prompt'); },
            parseResponse: () => { throw new Error('no parsing'); },
            fallback: () => { throw new Error('no fallback'); },
            executor: {
                turn: (turn) => new Promise((resolve) => { turns.push({ ...turn, reply: (text) => resolve({ text }) }); }),
            },
        },
        toParams: (input) => ({ project: String(input.project ?? ''), ...(input.topic ? { topic: String(input.topic) } : {}) }),
    };
}

/** Opens the panel on a new chat, as the toggle of the host does. */
function Opener() {
    const { openPanel } = useAgentico();
    useEffect(() => { openPanel(); }, [openPanel]);
    return null;
}

/** The commands of "/" of the open chat. */
let commands: EditorCommand[] | undefined;
function Probe() {
    const { task } = useAgentico();
    commands = task?.composerCommands;
    return null;
}

function renderPanel() {
    return render(
        <I18nProvider>
            <AgenticoProvider scope={{ id: 'acme' } as AgenticoScope}>
                <Opener />
                <Probe />
                <Agentico />
            </AgenticoProvider>
        </I18nProvider>,
    );
}

let project: string | null = 'shop';

beforeEach(() => { localStorage.clear(); project = 'shop'; });
afterEach(() => { localStorage.clear(); });

describe('the subagent a new chat starts with (CR-061)', () => {
    const register = (turns: Turn[]) => registerSubagents([chatManifest(turns)], {
        'project-chat': {
            newChat: () => (project ? { label: `Jonny of ${project}`, start: (message) => ({ params: { project, topic: message }, taskId: `chat-${project}` }) } : null),
        },
    });

    it('shows it on a badge and sends the first message to it, with its params', async () => {
        const turns: Turn[] = [];
        register(turns);
        const { container } = renderPanel();
        expect(await screen.findByText('Jonny of shop')).toBeInTheDocument();

        fireEvent.change(container.querySelector('textarea')!, { target: { value: 'What is open?' } });
        fireEvent.click(screen.getByRole('button', { name: /Run/i }));
        await waitFor(() => expect(turns).toHaveLength(1));
        expect(turns[0].params).toEqual({ project: 'shop', topic: 'What is open?' });
        expect(turns[0].text).toBe('What is open?');
        await act(async () => { turns[0].reply('Two CRs.'); });
        expect(await screen.findByText('Two CRs.')).toBeInTheDocument();
    });

    it('follows the app when it says the answer changed, and none means the orchestrator', async () => {
        const turns: Turn[] = [];
        register(turns);
        renderPanel();
        expect(await screen.findByText('Jonny of shop')).toBeInTheDocument();
        act(() => { project = 'blog'; newChatChanged(); });
        expect(await screen.findByText('Jonny of blog')).toBeInTheDocument();
        act(() => { project = null; newChatChanged(); });
        await waitFor(() => expect(screen.queryByText(/Jonny of/)).not.toBeInTheDocument());
    });

    it('is left out when the person takes its badge away: the chat starts with the orchestrator', async () => {
        const turns: Turn[] = [];
        register(turns);
        const { container } = renderPanel();
        const badge = await screen.findByText('Jonny of shop');
        expect(badge.closest('[data-chatbot-header]')).not.toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Leave Jonny of shop' }));
        await waitFor(() => expect(screen.queryByText('Jonny of shop')).not.toBeInTheDocument());
        expect(container.querySelector('[data-agent-band]')).toBeNull();
        // The app registers again with the same answer: the choice of the person stays; another project, the badge again.
        act(() => { newChatChanged(); });
        expect(screen.queryByText('Jonny of shop')).not.toBeInTheDocument();
        act(() => { project = 'blog'; newChatChanged(); });
        expect(await screen.findByText('Jonny of blog')).toBeInTheDocument();
    });

    it('the chat started with it keeps its band, with what it is; its X leaves the agent and the chat goes on with Agentico', async () => {
        const turns: Turn[] = [];
        // As an app keeps its chats: one per entity (here the project), its task the id of the saved chat.
        registerSubagents([{ ...chatManifest(turns), chatEntityId: (params: Params) => params.project, speaker: (params: Params) => ({ name: `Jonny of ${params.project}`, role: 'Orchestrator' }) }], {
            'project-chat': {
                newChat: () => (project ? { label: `Jonny of ${project}`, role: 'Orchestrator', start: (message) => ({ params: { project, topic: message }, taskId: entityChatTaskId('project-chat', project!) }) } : null),
            },
        });
        const { container } = renderPanel();
        expect(await screen.findByText('Jonny of shop (Orchestrator)')).toBeInTheDocument();
        fireEvent.change(container.querySelector('textarea')!, { target: { value: 'What is open?' } });
        fireEvent.click(screen.getByRole('button', { name: /Run/i }));
        await waitFor(() => expect(turns).toHaveLength(1));
        await act(async () => { turns[0].reply('Two CRs.'); });
        await screen.findByText('Two CRs.');
        // Still the band of the agent, now the chat runs.
        const band = container.querySelector('[data-agent-band]') as HTMLElement;
        expect(band.textContent).toContain('Jonny of shop (Orchestrator)');
        fireEvent.click(screen.getByRole('button', { name: 'Leave Jonny of shop' }));
        // The same chat: its messages stay, the reply of the agent with its name; no band (Agentico answers now).
        await waitFor(() => expect(container.querySelector('[data-agent-band]')).toBeNull());
        expect(screen.getByText('Two CRs.')).toBeInTheDocument();
        expect(screen.getByText('What is open?')).toBeInTheDocument();
        expect(screen.getAllByText('Jonny of shop').length).toBeGreaterThan(0);
        // "/" goes back to it, with this chat: its band again, the same messages.
        await waitFor(() => expect(commands?.[0]).toMatchObject({ label: 'Jonny of shop (Orchestrator)', group: 'In this chat' }));
        await act(async () => { await commands![0].handler!({ value: '/', textBeforeCaret: '/', textAfterCaret: '', trigger: '/', query: '' }); });
        await waitFor(() => expect((container.querySelector('[data-agent-band]') as HTMLElement | null)?.textContent).toContain('Jonny of shop (Orchestrator)'));
        expect(await screen.findByText('Two CRs.')).toBeInTheDocument();
        expect(screen.getByText('What is open?')).toBeInTheDocument();
    });

    it('after its X, an agent with a group of "/" is the first line of that group (the orchestrator over its workflow)', async () => {
        // Another project than the test before, whose Jonny was left.
        project = 'blog';
        const turns: Turn[] = [];
        const { chatEntityId: _entity, speaker: _speaker, ...plain } = { ...chatManifest([]), chatEntityId: undefined, speaker: undefined };
        registerSubagents([
            { ...chatManifest(turns), chatEntityId: (params: Params) => params.project, speaker: (params: Params) => ({ name: `Jonny of ${params.project}`, role: 'Orchestrator', group: 'Delivery (blog)' }) },
            { ...plain, id: 'anna', label: 'Anna (analyst)', slashGroup: 'Delivery (blog)' },
        ], {
            'project-chat': {
                newChat: () => (project ? { label: `Jonny of ${project}`, role: 'Orchestrator', start: (message) => ({ params: { project, topic: message }, taskId: entityChatTaskId('project-chat', project!) }) } : null),
            },
        });
        const { container } = renderPanel();
        await screen.findByText('Jonny of blog (Orchestrator)');
        fireEvent.change(container.querySelector('textarea')!, { target: { value: 'What is open?' } });
        fireEvent.click(screen.getByRole('button', { name: /Run/i }));
        await waitFor(() => expect(turns).toHaveLength(1));
        await act(async () => { turns[0].reply('Two CRs.'); });
        fireEvent.click(await screen.findByRole('button', { name: 'Leave Jonny of blog' }));
        await waitFor(() => expect(commands?.some((command) => command.label === 'Jonny of blog (Orchestrator)')).toBe(true));
        const delivery = commands!.filter((command) => command.group === 'Delivery (blog)').map((command) => command.label);
        expect(delivery).toEqual(['Jonny of blog (Orchestrator)', 'Anna (analyst)']);
    });
});
