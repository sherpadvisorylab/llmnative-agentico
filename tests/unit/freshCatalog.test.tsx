import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AIProvider, I18nProvider, type AIProviderAdapter } from '@llmnative/react';
import { AgenticoSettingsProvider } from '../../src/presentation/AgenticoSettingsContext';
import { useAIModelCatalog } from '../../src/presentation/useAIModelCatalog';
import { freshenCatalog } from '../../src/presentation/modelFreshness';
import { ChatModelPicker } from '../../src/presentation/ChatModelPicker';

// CR-103: the catalog read fresh (the menu opened) is what the chats show next, as it is: the new models, or the error
// of a provider not read — never the copy of before in its place.
function adapter() {
    const state = { list: ['old-model'], cached: null as string[] | null, fails: false };
    const models = (ids: string[]) => ids.map((id) => ({ id: `opencode:${id}`, provider: 'opencode', model: id, label: id, providerLabel: 'OpenCode' }));
    const provider = {
        label: 'OpenCode',
        getCapabilities: async (force = false) => {
            if (!force && state.cached) return { models: models(state.cached) };
            if (state.fails) return { models: [], modelsError: { code: 'models-unavailable', detail: '502' } };
            state.cached = [...state.list];
            return { models: models(state.cached) };
        },
    } as unknown as AIProviderAdapter;
    return { provider, state };
}

function mount(registry: Record<string, AIProviderAdapter>) {
    const seen: { models: string[] } = { models: [] };
    function Probe() {
        const { modelsByProvider } = useAIModelCatalog();
        const flat = Object.values(modelsByProvider).flat();
        seen.models = flat.map((m) => m.model);
        return <ChatModelPicker models={flat.map((m) => ({ value: m.id, label: m.model, group: 'OpenCode' }))} model="" onModelChange={() => undefined} reasoning={undefined} onReasoningChange={() => undefined} placeholder="Pick" />;
    }
    render(<I18nProvider><AIProvider registry={registry} defaultKey="opencode"><AgenticoSettingsProvider><Probe /></AgenticoSettingsProvider></AIProvider></I18nProvider>);
    return seen;
}

describe('the catalog read fresh (CR-103)', () => {
    it('shows the models of the fresh read', async () => {
        const { provider, state } = adapter();
        const registry = { opencode: provider };
        const seen = mount(registry);
        await waitFor(() => expect(seen.models).toEqual(['old-model']));
        state.list.push('new-model');
        await act(async () => { await freshenCatalog(registry); });
        await waitFor(() => expect(seen.models).toEqual(['new-model', 'old-model']));
    });

    it('a fresh read that fails: no copy of before, the error row of the provider', async () => {
        const { provider, state } = adapter();
        const registry = { opencode: provider };
        const seen = mount(registry);
        await waitFor(() => expect(seen.models).toEqual(['old-model']));
        state.fails = true;
        await act(async () => { await freshenCatalog(registry); });
        await waitFor(() => expect(seen.models).toEqual([]));
        // The menu has no model to show but says why, in the group of the provider.
        fireEvent.click(screen.getByRole('button', { name: /Pick/ }));
        await screen.findByText('Models not read from the provider');
        // Read again: the row goes, the models come back.
        state.fails = false;
        state.list.push('new-model');
        await act(async () => { vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 61_000); await freshenCatalog(registry); });
        vi.restoreAllMocks();
        await waitFor(() => expect(seen.models).toEqual(['new-model', 'old-model']));
        await waitFor(() => expect(screen.queryByText('Models not read from the provider')).toBeNull());
    });
});

describe('the models of a group by their name (CR-104)', () => {
    it('in natural order, whatever order the provider gives them', async () => {
        const { chatModelGroups } = await import('../../src/presentation/ChatModelPicker');
        const options = ['Claude Opus 5.6', 'Claude Fable 5.1', 'Claude Opus 5.5', 'Claude Opus 10', 'Claude Sonnet 5'].map((label) => ({ value: label, label, group: 'OpenCode' }));
        expect(chatModelGroups(options, 'no price')[0]!.models.map((model) => model.label)).toEqual(['Claude Fable 5.1', 'Claude Opus 5.5', 'Claude Opus 5.6', 'Claude Opus 10', 'Claude Sonnet 5']);
    });
});
