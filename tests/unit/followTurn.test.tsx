import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';

// CR-092: a remote chat reopened while its turn still runs (sent before a reload, from another page): the panel follows
// it as a reply that comes, busy until it ends; none running, nothing changes.
vi.mock('@llmnative/react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@llmnative/react')>();
    return { ...actual, useAIProviderRegistry: () => ({ registry: {} }) };
});
vi.mock('../../src/presentation/useAIModelCatalog', () => ({
    useAIModelCatalog: () => ({ hasProviders: false, modelsByProvider: {}, modelsLoading: false, selectedModel: '', setSelectedModel: () => undefined }),
}));

const { useAgent } = await import('../../src');
type Params = { chat: string };
type Definition = import('../../src').AgentDefinition<Params, Params, never>;

const wrapper = ({ children }: { children: React.ReactNode }) => <I18nProvider>{children}</I18nProvider>;

function definitionOf(busy: boolean) {
    let release!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    const follow = vi.fn(async (turn: Parameters<NonNullable<NonNullable<Definition['executor']>['follow']>>[0]) => {
        turn.onText('Half');
        await released;
        turn.onText('Half done.');
        return { text: 'Half done.' };
    });
    const definition: Definition = {
        buildContext: (params) => params,
        buildPrompt: () => '',
        buildFollowUpPrompt: (text) => text,
        parseResponse: () => null,
        fallback: () => { throw new Error('none'); },
        conversational: true,
        executor: {
            turn: async () => ({ text: 'A new turn.' }),
            busy: vi.fn(async () => busy),
            follow,
        },
    };
    return { definition, follow, release };
}

describe('a remote chat reopened while its turn runs (CR-092)', () => {
    it('follows the turn: the reply comes in, the chat busy until it ends', async () => {
        const { definition, follow, release } = definitionOf(true);
        const { result } = renderHook(() => useAgent(definition, { defaultEnabled: true }), { wrapper });
        await act(async () => {
            await result.current.resume({ chat: 'a1b2c3d4' }, { history: [{ role: 'user', content: 'A greeting tool' }], activity: [{ id: 'u1', kind: 'user', label: 'You', status: 'done', detail: 'A greeting tool' }] });
        });
        await waitFor(() => expect(follow).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(result.current.running).toBe(true));
        const reply = () => result.current.activity.find((entry) => entry.kind === 'thinking');
        await waitFor(() => expect(reply()?.parts).toEqual([expect.objectContaining({ type: 'text', text: 'Half', streaming: true })]));
        await act(async () => { release(); });
        await waitFor(() => expect(result.current.running).toBe(false));
        expect(reply()).toMatchObject({ status: 'done', parts: [expect.objectContaining({ type: 'text', text: 'Half done.', streaming: false })] });
    });

    it('none running: the chat as it was', async () => {
        const { definition, follow } = definitionOf(false);
        const { result } = renderHook(() => useAgent(definition, { defaultEnabled: true }), { wrapper });
        await act(async () => {
            await result.current.resume({ chat: 'a1b2c3d4' }, { history: [], activity: [{ id: 'u1', kind: 'user', label: 'You', status: 'done', detail: 'Hi' }] });
        });
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(follow).not.toHaveBeenCalled();
        expect(result.current.running).toBe(false);
        expect(result.current.activity).toHaveLength(1);
    });
});
