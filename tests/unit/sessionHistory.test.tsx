// CR-033: sessions with the orchestrator in the history — saved at every turn, reopened with their chat.
import React, { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { I18nProvider, type AICompleteRequest } from '@llmnative/react';

const replies: string[] = [];
const requests: AICompleteRequest[] = [];
const mockProvider = {
    id: 'mock', label: 'Mock', defaultModel: 'm',
    getCapabilities: async () => ({}),
    validateApiKey: async () => ({ ok: true }),
    complete: async (request: AICompleteRequest) => {
        requests.push(request);
        return { type: 'text' as const, text: replies.shift() ?? 'ok' };
    },
};

vi.mock('@llmnative/react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@llmnative/react')>();
    return { ...actual, useAIProviderRegistry: () => ({ registry: { mock: mockProvider } }) };
});
// One catalog for every render: a new object each time would register the task again at each render, forever.
vi.mock('../../src/presentation/useAIModelCatalog', () => {
    const catalog = { hasProviders: true, modelsByProvider: {}, modelsLoading: false, selectedModel: 'mock/m', setSelectedModel: () => undefined };
    return { useAIModelCatalog: () => catalog };
});

const { Agentico, AgenticoProvider, registerSubagents, useAgentico } = await import('../../src');
const { ORCHESTRATOR_CHAT_ID, getEntityChat, listEntityChats } = await import('../../src/domain/entityChatStore');
type Snapshot = import('../../src').EntityChatSnapshot;

function Starter({ goal, resume }: { goal?: string; resume?: Snapshot }) {
    const { startOrchestrator, resumeEntityChat } = useAgentico();
    useEffect(() => {
        if (resume) resumeEntityChat(ORCHESTRATOR_CHAT_ID, resume.entityId, resume);
        else if (goal) startOrchestrator(goal);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

function renderPanel(props: { goal?: string; resume?: Snapshot }) {
    return render(
        <I18nProvider>
            <AgenticoProvider scope={{ id: 'acme' } as never}>
                <Starter {...props} />
                <Agentico />
            </AgenticoProvider>
        </I18nProvider>,
    );
}

beforeEach(() => {
    localStorage.clear();
    registerSubagents([]);
});
afterEach(() => {
    localStorage.clear();
    replies.length = 0;
    requests.length = 0;
});

describe('a session with the orchestrator', () => {
    it('is saved in the history with the chat, as a session of its own', async () => {
        replies.push('Hello, how can I help?');
        renderPanel({ goal: 'What can you do?' });
        await screen.findByText('Hello, how can I help?');
        await waitFor(() => expect(listEntityChats('acme').filter((chat) => chat.subagentId === ORCHESTRATOR_CHAT_ID)).toHaveLength(1));
        const [session] = listEntityChats('acme');
        expect(session.entityId).toMatch(/^session-/);
        expect(session.activity.find((entry) => entry.kind === 'user')?.detail).toBe('What can you do?');
        expect(session.activity.some((entry) => entry.kind === 'thinking' && entry.detail === 'Hello, how can I help?')).toBe(true);
        expect(session.history.at(-1)).toMatchObject({ role: 'assistant', content: 'Hello, how can I help?' });
    });

    it('reopened from the history, it shows its chat and goes on without sending anything to the model', async () => {
        const saved: Snapshot = {
            scopeId: 'acme', subagentId: ORCHESTRATOR_CHAT_ID, entityId: 'session-1', params: {}, title: '', savedAt: 1,
            history: [{ role: 'user', content: 'Make a component' }, { role: 'assistant', content: 'Paste the HTML.' }],
            activity: [
                { id: 'u', kind: 'user', label: 'You', status: 'done', detail: 'Make a component' },
                { id: 'a', kind: 'thinking', label: 'Agentico', status: 'done', detail: 'Paste the HTML.' },
            ],
        };
        renderPanel({ resume: saved });
        await screen.findByText('Make a component');
        expect(screen.getByText('Paste the HTML.')).toBeInTheDocument();
        expect(requests).toHaveLength(0);
        expect(getEntityChat('acme', ORCHESTRATOR_CHAT_ID, 'session-1')).toBeNull();
    });
});

describe('a session across the pages', () => {
    it('a page of the host that dismisses the chat of another page leaves the session open; the person closes it', async () => {
        replies.push('Hello, how can I help?');
        let api!: ReturnType<typeof useAgentico>;
        function Grab() { api = useAgentico(); return null; }
        render(
            <I18nProvider>
                <AgenticoProvider scope={{ id: 'acme' } as never}>
                    <Starter goal="What can you do?" />
                    <Grab />
                    <Agentico />
                </AgenticoProvider>
            </I18nProvider>,
        );
        await screen.findByText('Hello, how can I help?');
        expect(api.inSession).toBe(true);
        api.dismissForeignTask();
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(screen.getByText('Hello, how can I help?')).toBeInTheDocument();
        api.closeCurrentTask();
        await waitFor(() => expect(screen.queryByText('Hello, how can I help?')).toBeNull());
    });
});
