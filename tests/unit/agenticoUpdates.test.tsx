import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import { AgenticoUpdatesMenu, runnerUpdateOf, useAgenticoUpdates, type AgenticoBackend, type AgenticoMe, type AgenticoUpdate } from '../../src';
import { agenticoEn as en } from '../../src/i18n/en';

// CR-066: the updates available in the header of the settings.

const runner = { id: 'r1', name: 'sherpalab', url: 'https://runner.test' };

function fakeBackend(over: { updatable?: boolean; version?: string; latest?: string | null; states?: Array<{ status: 'running' | 'done' | 'failed'; error?: 'pull' | 'unhealthy' }> } = {}) {
    const states = [...(over.states ?? [{ status: 'done' as const }])];
    const backend = {
        fleet: {
            list: vi.fn(async () => [runner]),
            status: vi.fn(async () => ({ version: over.version ?? '2.16.0', updatable: over.updatable ?? true })),
        },
        runnerUpdates: {
            latest: vi.fn(async () => (over.latest === undefined ? '2.17.0' : over.latest)),
            start: vi.fn(async () => ({ status: 'running', from: '2.16.0', to: '2.17.0', at: 'now' })),
            state: vi.fn(async () => ({ from: '2.16.0', to: '2.17.0', at: 'now', ...(states.length > 1 ? states.shift()! : states[0]) })),
        },
    };
    return backend as unknown as AgenticoBackend & typeof backend;
}

const wrapper = ({ children }: { children: React.ReactNode }) => <I18nProvider>{children}</I18nProvider>;

describe('the updates of the runners (CR-066)', () => {
    it('is a row only when the runner updates by itself and there is a newer release', () => {
        const backend = fakeBackend();
        const row = runnerUpdateOf(en, backend, runner, { status: { version: '2.16.0', updatable: true }, latest: '2.17.0' });
        expect(row).toMatchObject({ id: 'runner:r1', label: 'Runner · sherpalab', from: '2.16.0', to: '2.17.0', target: { kind: 'runner', id: 'r1' } });
        expect(runnerUpdateOf(en, backend, runner, { status: { version: '2.17.0', updatable: true }, latest: '2.17.0' })).toBeNull();
        // Not updatable from here (Coolify not linked, by hand): not for the person to update.
        expect(runnerUpdateOf(en, backend, runner, { status: { version: '2.16.0', updatable: false }, latest: '2.17.0' })).toBeNull();
        expect(runnerUpdateOf(en, backend, runner, { status: null, latest: '2.17.0' })).toBeNull();
        // A failed update stays, with its reason; one going on is a row too.
        const failed = runnerUpdateOf(en, backend, runner, { status: { version: '2.16.0', updatable: true, update: { status: 'failed', from: '2.16.0', to: '2.17.0', at: 'x', error: 'unhealthy' } }, latest: '2.17.0' });
        expect(failed?.error).toBe('The update to 2.17.0 did not work (the new version did not answer): the runner is back on 2.16.0.');
        const running = runnerUpdateOf(en, backend, runner, { status: { version: '2.16.0', updatable: true, update: { status: 'running', from: '2.16.0', to: '2.17.0', at: 'x' } }, latest: '2.17.0' });
        expect(running?.running).toBe(true);
    });

    it('reads nothing for whoever does not administer runners', async () => {
        const backend = fakeBackend();
        const member = { role: 'member', administers: { runners: false, memories: false } } as unknown as AgenticoMe;
        const { result } = renderHook(() => useAgenticoUpdates(backend, member, { pollMs: 1 }), { wrapper });
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect(result.current.updates).toEqual([]);
        expect(backend.fleet.list).not.toHaveBeenCalled();
        const admin = { role: 'admin', administers: { runners: true, memories: true } } as unknown as AgenticoMe;
        const { result: read } = renderHook(() => useAgenticoUpdates(backend, admin, { pollMs: 1 }), { wrapper });
        await waitFor(() => expect(read.current.updates.map((update) => `${update.label} ${update.from} → ${update.to}`)).toEqual(['Runner · sherpalab 2.16.0 → 2.17.0']));
    });

    it('updates all one at a time: a done one goes away, a failed one stays with its reason', async () => {
        const order: string[] = [];
        let release: () => void = () => undefined;
        const first: AgenticoUpdate = {
            id: 'a', label: 'Runner · one', from: '2.16.0', to: '2.17.0', target: { kind: 'runner', id: 'one' },
            run: () => new Promise((resolve) => { order.push('a:start'); release = () => { order.push('a:end'); resolve({ ok: true }); }; }),
        };
        const second: AgenticoUpdate = {
            id: 'b', label: 'Runner · two', from: '2.16.0', to: '2.17.0', target: { kind: 'runner', id: 'two' },
            run: async () => { order.push('b:start'); return { ok: false, error: 'it could not start' }; },
        };
        const onChanged = vi.fn();
        const onOpen = vi.fn();
        render(<AgenticoUpdatesMenu updates={[first, second]} onChanged={onChanged} onOpen={onOpen} />, { wrapper });
        const trigger = screen.getByRole('button', { name: 'Update all: 2 updates available' });
        fireEvent.click(trigger);
        const menu = await screen.findByText('Updates available');
        const panel = menu.closest('[role="menu"]') as HTMLElement ?? document.body;
        fireEvent.click(within(panel).getByText('Runner · two'));
        expect(onOpen).toHaveBeenCalledWith(second);
        fireEvent.click(within(panel).getAllByRole('button', { name: 'Update all' }).at(-1)!);
        await waitFor(() => expect(order).toEqual(['a:start']));
        // The second waits for the first.
        release();
        await waitFor(() => expect(order).toEqual(['a:start', 'a:end', 'b:start']));
        await waitFor(() => expect(screen.getByText('it could not start')).toBeInTheDocument());
        expect(screen.queryByText('Runner · one')).not.toBeInTheDocument();
        expect(screen.getByText('Runner · two')).toBeInTheDocument();
        expect(onChanged).toHaveBeenCalled();
    });

    it('starts the update of a runner and waits until its state says how it went', async () => {
        const backend = fakeBackend({ states: [{ status: 'running' }, { status: 'done' }] });
        const row = runnerUpdateOf(en, backend, runner, { status: { version: '2.16.0', updatable: true }, latest: '2.17.0' }, 1)!;
        await expect(row.run()).resolves.toEqual({ ok: true });
        expect(backend.runnerUpdates.start).toHaveBeenCalledWith('r1', '2.17.0');
        expect(backend.runnerUpdates.state).toHaveBeenCalledTimes(2);
        const failing = fakeBackend({ states: [{ status: 'failed', error: 'pull' }] });
        const bad = runnerUpdateOf(en, failing, runner, { status: { version: '2.16.0', updatable: true }, latest: '2.17.0' }, 1)!;
        await expect(bad.run()).resolves.toEqual({ ok: false, error: 'The update to 2.17.0 did not work (the images could not be downloaded): the runner is back on 2.16.0.' });
    });

    it('is not there without updates', () => {
        const { container } = render(<AgenticoUpdatesMenu updates={[]} />, { wrapper });
        expect(container.textContent).toBe('');
    });
});
