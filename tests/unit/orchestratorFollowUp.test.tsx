// A page that starts a chat while the main chat is already open: its request reaches that chat as the person's
// next message, and the destinations and subagent of the page become the chat's own.
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { z } from 'zod';
import { I18nProvider, type AICompleteRequest } from '@llmnative/react';

const requests: AICompleteRequest[] = [];
let handoffOn = true;
const mockProvider = {
    id: 'mock', label: 'Mock', defaultModel: 'm',
    getCapabilities: async () => ({}),
    validateApiKey: async () => ({ ok: true }),
    // The orchestrator talks, and hands off once it has the request of the page; the step converts.
    complete: async (request: AICompleteRequest) => {
        requests.push(request);
        if (request.prompt?.startsWith('Convert ')) return { type: 'text' as const, text: '{"title":"Hero"}' };
        const asked = JSON.stringify(request).includes('I want to convert HTML');
        const handedOff = requests.slice(0, -1).some((r) => r.tools?.some((tool) => tool.name === 'liquid_import') && JSON.stringify(r).includes('I want to convert HTML'));
        if (handoffOn && asked && !handedOff && request.tools?.some((tool) => tool.name === 'liquid_import')) return { type: 'tool_calls' as const, text: '', toolCalls: [{ id: 'h1', name: 'liquid_import', input: { markup: '<h1>Hi</h1>' } }] };
        return { type: 'text' as const, text: 'What should I do?' };
    },
};

vi.mock('@llmnative/react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@llmnative/react')>();
    return { ...actual, useAIProviderRegistry: () => ({ registry: { mock: mockProvider } }) };
});
vi.mock('../../src/presentation/useAIModelCatalog', () => {
    const catalog = { hasProviders: true, modelsByProvider: {}, modelsLoading: false, selectedModel: 'mock/m', setSelectedModel: () => undefined };
    return { useAIModelCatalog: () => catalog };
});

const { Agentico, AgenticoProvider, registerSubagents, useAgentico } = await import('../../src');

const applyToForm = vi.fn(async () => ({}));
const formDestination = { id: 'open-form', label: 'Apply to the open form', apply: applyToForm };

function Page() {
    const { startOrchestrator, task } = useAgentico();
    return (
        <>
            <button type="button" onClick={() => startOrchestrator('Hello')}>open chat</button>
            <button type="button" onClick={() => startOrchestrator('I want to convert HTML', { extraDestinations: [formDestination], scopedSubagentId: 'liquid' })}>import</button>
            <span data-testid="scope">{task?.scopedSubagentId ?? 'none'}</span>
        </>
    );
}

beforeEach(() => {
    localStorage.clear();
    applyToForm.mockClear();
    registerSubagents([{
        id: 'liquid', label: 'Liquid importer', icon: 'code', description: 'Converts HTML.', indexPath: '/liquid', destinationIds: [],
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
});
afterEach(() => {
    localStorage.clear();
    requests.length = 0;
    handoffOn = true;
});

describe('a page starts a chat while the main chat is open', () => {
    it('its request is the next message of that chat, with the destinations and the subagent of the page', async () => {
        render(
            <I18nProvider>
                <AgenticoProvider scope={{ id: 'acme', dataProvider: {} } as never}>
                    <Page />
                    <Agentico />
                </AgenticoProvider>
            </I18nProvider>,
        );
        fireEvent.click(screen.getByRole('button', { name: 'open chat' }));
        await screen.findByText('What should I do?');
        expect(screen.getByTestId('scope')).toHaveTextContent('none');

        fireEvent.click(screen.getByRole('button', { name: 'import' }));
        // The same chat goes on: the model gets the request after the first message of the person, not a new chat.
        await waitFor(() => {
            const followUp = requests.find((r) => JSON.stringify(r).includes('I want to convert HTML'));
            expect(JSON.stringify(followUp)).toContain('Hello');
        });
        // The step the chat hands off to offers the destination of the page.
        const apply = await screen.findByRole('button', { name: /Apply to the open form/ });
        fireEvent.click(apply);
        await waitFor(() => expect(applyToForm).toHaveBeenCalledWith({ title: 'Hero' }, expect.anything(), expect.anything()));
    });

    it('the chat takes the subagent of the page', async () => {
        render(
            <I18nProvider>
                <AgenticoProvider scope={{ id: 'acme', dataProvider: {} } as never}>
                    <Page />
                    <Agentico />
                </AgenticoProvider>
            </I18nProvider>,
        );
        fireEvent.click(screen.getByRole('button', { name: 'open chat' }));
        await screen.findByText('What should I do?');
        // The reply to the follow-up only talks: what changes is the scope of the chat.
        handoffOn = false;
        fireEvent.click(screen.getByRole('button', { name: 'import' }));
        await waitFor(() => expect(screen.getByTestId('scope')).toHaveTextContent('liquid'));
    });
});
