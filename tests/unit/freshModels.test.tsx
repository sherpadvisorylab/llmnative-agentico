import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import type { AgenticoBackend } from '../../src';
import { BackendHarness, HARNESS_FRESH_MS } from '../../src/presentation/BackendHarness';
import { AgenticoSettingsProvider } from '../../src/presentation/AgenticoSettingsContext';
import { ModelEffortPicker } from '../../src/presentation/ModelEffortPicker';
import { freshenCatalog, onCatalogFreshened } from '../../src/presentation/modelFreshness';
import type { AgenticoHarness } from '../../src/domain/harness';

// CR-103: the menu of the models opened, the models are read fresh from the provider (the runner with ?fresh=1, the
// catalog of the Cloud), at most once a minute; otherwise the copy kept is used.

const providers = (models: string[]) => ({ providers: [{ id: 'claude-code', kind: 'subscription', models, accounts: 1, available: 1, yours: 0, tenant: 1 }] });

function mount(models: (options?: { fresh?: boolean }) => unknown) {
    const backend = { runner: () => ({ models: async (options?: { fresh?: boolean }) => models(options) }), runnerDefaults: { get: async () => ({}) } } as unknown as AgenticoBackend;
    const offered: Array<AgenticoHarness | null> = [];
    render(
        <I18nProvider>
            <AgenticoSettingsProvider config={{ backend }}>
                <BackendHarness backend={backend} onChange={(harness) => offered.push(harness)} />
            </AgenticoSettingsProvider>
        </I18nProvider>,
    );
    const last = () => offered.at(-1)?.models().map((model) => model.value) ?? null;
    return { offered, last };
}

describe('the models read fresh when the menu opens (CR-103)', () => {
    afterEach(() => { localStorage.clear(); vi.useRealTimers(); });

    it('the harness reads the runner with fresh once a minute, and offers the models it gives', async () => {
        let list = ['sonnet'];
        const read = vi.fn((_options?: { fresh?: boolean }) => providers(list));
        const { offered, last } = mount(read);
        await waitFor(() => expect(last()).toEqual(['runner:claude-code/sonnet']));
        expect(read.mock.calls.every(([options]) => !options?.fresh)).toBe(true);
        list = ['sonnet', 'fable'];
        act(() => offered.at(-1)!.freshen!());
        await waitFor(() => expect(last()).toEqual(['runner:claude-code/sonnet', 'runner:claude-code/fable']));
        expect(read.mock.calls.filter(([options]) => options?.fresh)).toHaveLength(1);
        // Opened again within the minute: the copy just read.
        act(() => offered.at(-1)!.freshen!());
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(read.mock.calls.filter(([options]) => options?.fresh)).toHaveLength(1);
        // A minute later: fresh again.
        const now = Date.now();
        vi.spyOn(Date, 'now').mockReturnValue(now + HARNESS_FRESH_MS + 1);
        act(() => offered.at(-1)!.freshen!());
        await waitFor(() => expect(read.mock.calls.filter(([options]) => options?.fresh)).toHaveLength(2));
        vi.restoreAllMocks();
    });

    it('a fresh read the provider fails is said as the row of its error, never the models of before in its place', async () => {
        let failed = false;
        const read = vi.fn((_options?: { fresh?: boolean }) => (failed
            ? { providers: [
                { id: 'claude-code', kind: 'subscription', models: [], accounts: 1, available: 1, yours: 1, tenant: 0, error: 'models-unavailable' },
                { id: 'opencode-go', kind: 'subscription', models: ['kimi-k3'], accounts: 1, available: 1, yours: 0, tenant: 1 },
            ] }
            : { providers: [...providers(['sonnet']).providers, { id: 'opencode-go', kind: 'subscription', models: ['kimi-k3'], accounts: 1, available: 1, yours: 0, tenant: 1 }] }));
        const { offered, last } = mount(read);
        await waitFor(() => expect(last()).toContain('runner:claude-code/sonnet'));
        expect(offered.at(-1)!.unavailable?.() ?? []).toEqual([]);
        failed = true;
        act(() => offered.at(-1)!.freshen!());
        await waitFor(() => expect(last()).toEqual(['runner:opencode-go/kimi-k3']));
        expect(offered.at(-1)!.unavailable!().map((row) => row.group)).toHaveLength(1);
    });

    it('the picker says when its menu opens', async () => {
        const onOpen = vi.fn();
        render(<I18nProvider><ModelEffortPicker
            groups={[{ id: 'anthropic', label: 'Anthropic', models: [{ value: 'anthropic:sonnet', label: 'Claude Sonnet' }] }]}
            value={{}}
            onChange={() => undefined}
            onOpen={onOpen}
            placeholder="No default"
        /></I18nProvider>);
        expect(onOpen).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: /No default/ }));
        await screen.findAllByRole('menuitem');
        expect(onOpen).toHaveBeenCalledTimes(1);
    });

    it('the catalog read fresh tells who shows it, also when the provider fails; with no provider nothing is read', async () => {
        const heard = vi.fn();
        const stop = onCatalogFreshened(heard);
        const getCapabilities = vi.fn(async (_refresh?: boolean) => { throw new Error('down'); });
        await freshenCatalog({ anthropic: { getCapabilities } } as never);
        expect(getCapabilities).toHaveBeenCalledWith(true);
        expect(heard).toHaveBeenCalledTimes(1);
        await freshenCatalog({});
        expect(heard).toHaveBeenCalledTimes(1);
        stop();
        await freshenCatalog({ anthropic: { getCapabilities } } as never);
        expect(heard).toHaveBeenCalledTimes(1);
    });
});
