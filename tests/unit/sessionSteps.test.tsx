// CR-033: a subagent is a step of the session with the orchestrator — its report and destinations in the step, then
// the chat is the session's again.
import React, { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { z } from 'zod';
import { I18nProvider, type AICompleteRequest } from '@llmnative/react';

type Reply = { type: 'text'; text: string } | { type: 'tool_calls'; text?: string; toolCalls: Array<{ id: string; name: string; input: Record<string, unknown> }> };
const replies: Reply[] = [];
const requests: AICompleteRequest[] = [];
const mockProvider = {
    id: 'mock', label: 'Mock', defaultModel: 'm',
    getCapabilities: async () => ({}),
    validateApiKey: async () => ({ ok: true }),
    // The subagent's brief gets its result; the orchestrator hands off once, then talks.
    complete: async (request: AICompleteRequest) => {
        requests.push(request);
        if (request.prompt?.startsWith('Convert ')) return { type: 'text' as const, text: '{"title":"Hero"}' };
        const handoff = request.tools?.some((tool) => tool.name === 'liquid_import') && !requests.slice(0, -1).some((r) => r.tools?.some((tool) => tool.name === 'liquid_import'));
        if (handoff) return { type: 'tool_calls' as const, text: '', toolCalls: [{ id: 'h1', name: 'liquid_import', input: { markup: '<h1>Hi</h1>' } }] };
        return replies.shift() ?? { type: 'text' as const, text: 'Starting the conversion.' };
    },
};

vi.mock('@llmnative/react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@llmnative/react')>();
    return { ...actual, useAIProviderRegistry: () => ({ registry: { mock: mockProvider } }) };
});
// One catalog for every render (a new object each time would register the task again forever).
vi.mock('../../src/presentation/useAIModelCatalog', () => {
    const catalog = { hasProviders: true, modelsByProvider: {}, modelsLoading: false, selectedModel: 'mock/m', setSelectedModel: () => undefined };
    return { useAIModelCatalog: () => catalog };
});

const { Agentico, AgenticoProvider, registerDestinations, registerSubagents, useAgentico } = await import('../../src');
const { ORCHESTRATOR_CHAT_ID, getEntityChat, listEntityChats } = await import('../../src/domain/entityChatStore');

const save = vi.fn(async () => ({ id: 'component-hero' }));

function Starter() {
    const { startOrchestrator } = useAgentico();
    useEffect(() => { startOrchestrator('Make a component from <h1>Hi</h1>'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

beforeEach(() => {
    localStorage.clear();
    save.mockClear();
    registerSubagents([{
        id: 'liquid', label: 'Liquid importer', icon: 'code', description: 'Converts HTML.', indexPath: '/liquid', destinationIds: ['library'],
        commands: [{ name: 'import', summary: 'Convert HTML to a component', inputSchema: z.object({ markup: z.string() }), describeOutput: () => 'component' }],
        definition: {
            buildContext: (params: { markup: string }) => params,
            buildPrompt: (params: { markup: string }) => `Convert ${params.markup}`,
            buildFollowUpPrompt: (text: string) => text,
            parseResponse: (raw: string) => { try { const v = JSON.parse(raw) as { title?: string }; return v.title ? v : null; } catch { return null; } },
            fallback: () => ({ title: 'fallback' }),
        },
        toParams: (input: Record<string, unknown>) => ({ markup: String(input.markup ?? '') }),
        chatEntityId: () => undefined,
    } as never]);
    registerDestinations({ library: { id: 'library', label: 'Save to library', apply: save } });
});
afterEach(() => {
    localStorage.clear();
    replies.length = 0;
    requests.length = 0;
});

describe('a subagent as a step of the session', () => {
    it('saved to the library, the step ends: the chat is the session again, with the step in it', async () => {
        render(
            <I18nProvider>
                <AgenticoProvider scope={{ id: 'acme', dataProvider: {} } as never}>
                    <Starter />
                    <Agentico />
                </AgenticoProvider>
            </I18nProvider>,
        );
        // The step: its report and its destinations, and the way back to the chat.
        const button = await screen.findByRole('button', { name: /Save to library/ });
        expect(screen.getByRole('button', { name: /Back to the chat/ })).toBeInTheDocument();
        // The step runs on the model of the session.
        expect(requests.at(-1)?.model).toBe('m');
        fireEvent.click(button);
        await waitFor(() => expect(save).toHaveBeenCalledWith({ title: 'Hero' }, expect.anything(), expect.anything()));

        // Back to the session: a line says how the step went, the step's own button is gone.
        await screen.findByText('Liquid importer: saved (component-hero)');
        expect(screen.queryByRole('button', { name: /Back to the chat/ })).toBeNull();
        expect(screen.queryByRole('button', { name: /Save to library/ })).toBeNull();

        // The session holds the step; the chat of the component is still saved for the lists of the host.
        await waitFor(() => {
            const session = listEntityChats('acme').find((chat) => chat.subagentId === ORCHESTRATOR_CHAT_ID);
            expect(session?.activity.some((entry) => entry.kind === 'event' && entry.label === 'Liquid importer: saved (component-hero)')).toBe(true);
            expect(session?.activity.some((entry) => entry.detail === '{"title":"Hero"}')).toBe(true);
        });
        expect(getEntityChat('acme', 'liquid', 'component-hero')).not.toBeNull();
    });

    it('"Back to the chat" ends the step without saving anything', async () => {
        render(
            <I18nProvider>
                <AgenticoProvider scope={{ id: 'acme', dataProvider: {} } as never}>
                    <Starter />
                    <Agentico />
                </AgenticoProvider>
            </I18nProvider>,
        );
        fireEvent.click(await screen.findByRole('button', { name: /Back to the chat/ }));
        await screen.findByText('Liquid importer: closed');
        expect(save).not.toHaveBeenCalled();
    });
});

describe('the link of a step that saved an entity', () => {
    it('the line of the end of the step opens the entity with the navigation of the host', async () => {
        save.mockImplementationOnce(async () => ({ id: 'component-hero', href: '/library/components/component-hero' }) as never);
        const navigate = vi.fn();
        render(
            <I18nProvider>
                <AgenticoProvider scope={{ id: 'acme', dataProvider: {} } as never} navigate={navigate}>
                    <Starter />
                    <Agentico />
                </AgenticoProvider>
            </I18nProvider>,
        );
        fireEvent.click(await screen.findByRole('button', { name: /Save to library/ }));
        const link = await screen.findByRole('link', { name: 'Liquid importer: saved (component-hero)' });
        expect(link).toHaveAttribute('href', '/library/components/component-hero');
        fireEvent.click(link);
        expect(navigate).toHaveBeenCalledWith('/library/components/component-hero');
        await waitFor(() => {
            const session = listEntityChats('acme').find((chat) => chat.subagentId === ORCHESTRATOR_CHAT_ID);
            expect(session?.activity.find((entry) => entry.kind === 'event')?.href).toBe('/library/components/component-hero');
        });
    });
});
