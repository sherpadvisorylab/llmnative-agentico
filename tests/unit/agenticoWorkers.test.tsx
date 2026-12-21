// CR-080: the boxes of the workers of an organization, from the stream of Agentico.
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import { AgenticoWorkers, type AgenticoBackend, type WorkersStreamItem, type WorkerTurn } from '../../src';

/** A stream the test feeds; `opened` counts the times it was asked, `closed` the times it was let go. */
function feed() {
    const queue: WorkersStreamItem[] = [];
    let wake: (() => void) | undefined;
    const counts = { opened: 0, closed: 0 };
    const backend = {
        activity: {
            workers: async function* (signal?: AbortSignal) {
                counts.opened += 1;
                signal?.addEventListener('abort', () => { counts.closed += 1; wake?.(); }, { once: true });
                while (!signal?.aborted) {
                    if (!queue.length) await new Promise<void>((done) => { wake = done; });
                    while (queue.length && !signal?.aborted) yield queue.shift()!;
                }
            },
        },
    } as unknown as AgenticoBackend;
    const push = (item: WorkersStreamItem) => { queue.push(item); wake?.(); };
    return { backend, push, counts };
}

const turn = (patch: Partial<WorkerTurn> = {}): WorkerTurn => ({ id: 't1', runnerId: 'r1', workflow: 'playbook/software-delivery', agent: 'runner/github-issues-agent', role: 'architect', object: 'acme/site#7', status: 'running', at: new Date(Date.now() - 65_000).toISOString(), ...patch });

describe('the workers of an organization', () => {
    it('a box per worker, free or with the agent at work; a turn that ends frees it; the host is told', async () => {
        const { backend, push } = feed();
        const onChange = vi.fn();
        const view = render(<I18nProvider><AgenticoWorkers backend={backend} objectLabel={(object) => object.split('/')[1]} onChange={onChange} /></I18nProvider>);
        expect(screen.getByText('Reading the workers…')).toBeTruthy();
        await act(async () => push({ type: 'state', state: { runners: [{ id: 'r1', name: 'One', slots: 2 }], turns: [turn()] } }));
        await waitFor(() => expect(view.container.querySelectorAll('[data-worker]')).toHaveLength(2));
        expect(view.container.querySelectorAll('[data-worker="busy"]')).toHaveLength(1);
        expect(screen.getByText('architect')).toBeTruthy();
        expect(screen.getByText('site#7')).toBeTruthy();
        // One runner: its name is not said.
        expect(screen.queryByText('One')).toBeNull();

        await act(async () => push({ type: 'turn', turn: turn({ id: 't2', role: 'developer', runnerId: 'r2', object: 'acme/site#8' }) }));
        await waitFor(() => expect(screen.getByText('developer')).toBeTruthy());
        // A turn on another runner: its own box, the runners named.
        expect(screen.getByText('r2')).toBeTruthy();
        expect(screen.getByText('One')).toBeTruthy();
        await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1), { timeout: 2_000 });

        await act(async () => push({ type: 'turn', turn: turn({ status: 'ok' }) }));
        await waitFor(() => expect(screen.queryByText('architect')).toBeNull());
        expect(view.container.querySelectorAll('[data-worker="free"]')).toHaveLength(2);
        view.unmount();
    });

    it('a click opens the detail of the turn', async () => {
        const { backend, push } = feed();
        render(<I18nProvider><AgenticoWorkers backend={backend} objectHref={(object) => `https://github.com/${object.replace('#', '/issues/')}`} /></I18nProvider>);
        await act(async () => push({ type: 'state', state: { runners: [{ id: 'r1', name: 'One', slots: 1 }], turns: [turn({ model: 'sonnet' })] } }));
        await waitFor(() => expect(screen.getByText('architect')).toBeTruthy());
        fireEvent.click(screen.getByText('architect'));
        const detail = await screen.findByTestId('worker-turn');
        expect(detail.textContent).toContain('playbook/software-delivery');
        expect(detail.textContent).toContain('sonnet');
        expect(detail.querySelector('a')?.getAttribute('href')).toBe('https://github.com/acme/site/issues/7');
    });

    it('the stream is open only while the page is visible and the boxes shown', async () => {
        const { backend, counts } = feed();
        const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
        try {
            const view = render(<I18nProvider><AgenticoWorkers backend={backend} /></I18nProvider>);
            await waitFor(() => expect(counts.opened).toBe(1));
            visibility.mockReturnValue('hidden');
            await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
            await waitFor(() => expect(counts.closed).toBe(1));
            visibility.mockReturnValue('visible');
            await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
            await waitFor(() => expect(counts.opened).toBe(2));
            view.unmount();
            await waitFor(() => expect(counts.closed).toBe(2));
        } finally {
            visibility.mockRestore();
        }
    });

    it('with the value of the host: its boxes, no stream of its own', async () => {
        const { backend, counts } = feed();
        const value = { state: { runners: [{ id: 'r1', name: 'One', slots: 2 }], turns: [turn()] }, offline: false, seen: new Map([['t1', turn()]]) };
        const view = render(<I18nProvider><AgenticoWorkers backend={backend} value={value} /></I18nProvider>);
        expect(view.container.querySelectorAll('[data-worker]')).toHaveLength(2);
        expect(screen.getByText('architect')).toBeTruthy();
        await new Promise((done) => setTimeout(done, 20));
        expect(counts.opened).toBe(0);
        view.unmount();
    });

    it('nothing without a stream', () => {
        const view = render(<I18nProvider><AgenticoWorkers backend={{ activity: {} } as unknown as AgenticoBackend} /></I18nProvider>);
        expect(view.container.innerHTML).toBe('');
    });
});
