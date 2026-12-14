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

function renderPanel() {
    return render(
        <I18nProvider>
            <AgenticoProvider scope={{ id: 'acme' } as AgenticoScope}>
                <Opener />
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
        fireEvent.click(badge.closest('[data-slash-choice]')!.querySelector('button')!);
        await waitFor(() => expect(screen.queryByText('Jonny of shop')).not.toBeInTheDocument());
        expect(container.querySelector('[data-slash-choice]')).toBeNull();
        // The app registers again with the same answer: the choice of the person stays; another project, the badge again.
        act(() => { newChatChanged(); });
        expect(screen.queryByText('Jonny of shop')).not.toBeInTheDocument();
        act(() => { project = 'blog'; newChatChanged(); });
        expect(await screen.findByText('Jonny of blog')).toBeInTheDocument();
    });
});
