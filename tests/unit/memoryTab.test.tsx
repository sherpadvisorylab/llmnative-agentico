import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoMemoryTab } from '../../src/presentation/AgenticoConnectionsSettings';
import type { AgenticoBackend } from '../../src/backend/agenticoBackend';

// CR-046: the namespaces of all the memories in one flat table on the page of the memory, each with its memory.

const NAMESPACES: Record<string, Array<{ namespace: string; documents: number; memories: number }>> = {
    m1: [{ namespace: 'acme', documents: 412, memories: 1890 }, { namespace: 'acme:milano', documents: 1280, memories: 5320 }],
    m2: [{ namespace: 'beta', documents: 7, memories: 9 }],
};

const backendWith = (memories: Array<{ id: string; apiUrl: string }>, failing: string[] = []) => ({
    memories: {
        list: async () => memories.map((memory) => ({ ...memory, name: memory.id })),
        namespaces: async (id: string) => {
            if (failing.includes(id)) throw new Error('unreachable');
            return NAMESPACES[id] ?? [];
        },
    },
    // CR-047: the projects that write or read the namespaces.
    projects: {
        list: async () => ({
            project: 'cms',
            projects: [{ id: 'milano', name: 'Milano' }, { id: 'roma' }],
            places: [
                { project: 'milano', key: 'acme/milano', settings: { reads: [{ memoryId: 'm1', namespace: 'acme' }] }, memory: { memoryId: 'm1', namespace: 'acme:milano' } },
                { project: 'roma', key: 'acme/roma', settings: { memory: { memoryId: 'm1', namespace: 'acme' } }, memory: { memoryId: 'm1', namespace: 'acme:roma' } },
            ],
            namespaces: [],
        }),
    },
}) as unknown as AgenticoBackend;

describe('the page of the memory', () => {
    it('lists the namespaces of every memory in one table, each with the memory it is in', async () => {
        render(<MemoryRouter><DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default"><I18nProvider><AgenticoMemoryTab backend={backendWith([{ id: 'm1', apiUrl: 'https://memory.acme.example' }, { id: 'm2', apiUrl: 'https://memory.beta.example' }])} /></I18nProvider></DataProvider></MemoryRouter>);
        const section = await screen.findByRole('region', { name: 'Namespace' });
        const table = await within(section).findByRole('table');
        expect(within(section).getAllByRole('table')).toHaveLength(1);
        expect(within(table).getByText('Memory')).toBeInTheDocument();
        const milano = within(table).getByText('acme:milano').closest('tr') as HTMLElement;
        expect(milano).toHaveTextContent('acme');
        expect(milano).toHaveTextContent('1,280');
        // CR-047: who writes and who reads each namespace.
        await waitFor(() => expect(milano).toHaveTextContent('Milano · writes'));
        const acme = within(table).getByText('acme', { selector: '.font-mono' }).closest('tr') as HTMLElement;
        expect(acme).toHaveTextContent('Milano · reads, roma · writes');
        const beta = within(table).getByText('beta', { selector: '.font-mono' }).closest('tr') as HTMLElement;
        expect(beta).toHaveTextContent('beta');
        expect(beta).toHaveTextContent('7');
        // A row opens its memory.
        fireEvent.click(beta);
        expect(await screen.findByRole('dialog')).toBeInTheDocument();
    });

    it('a memory that does not answer is said apart; the others are listed', async () => {
        render(<MemoryRouter><DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default"><I18nProvider><AgenticoMemoryTab backend={backendWith([{ id: 'm1', apiUrl: 'https://memory.acme.example' }, { id: 'm2', apiUrl: 'https://memory.beta.example' }], ['m2'])} /></I18nProvider></DataProvider></MemoryRouter>);
        const section = await screen.findByRole('region', { name: 'Namespace' });
        expect(await within(section).findByText(/^beta:/)).toBeInTheDocument();
        expect(await within(section).findByText('acme:milano')).toBeInTheDocument();
    });

    it('"Copy the key" on a memory only where the host lets it: the key to the clipboard, never shown (CR-062)', async () => {
        const copied: string[] = [];
        Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string) => { copied.push(text); } } });
        const backend = backendWith([{ id: 'm2', apiUrl: 'https://memory.beta.example' }]);
        (backend.memories as { key?: (id: string) => Promise<string> }).key = async (id) => `key-of-${id}`;
        const page = (keyCopy: boolean) => <MemoryRouter><DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default"><I18nProvider><AgenticoMemoryTab backend={backend} keyCopy={keyCopy} /></I18nProvider></DataProvider></MemoryRouter>;
        const { unmount } = render(page(false));
        fireEvent.click(await screen.findByText('https://memory.beta.example'));
        await screen.findByRole('dialog');
        expect(screen.queryByRole('button', { name: 'Copy the key' })).toBeNull();
        unmount();
        render(page(true));
        fireEvent.click(await screen.findByText('https://memory.beta.example'));
        fireEvent.click(await screen.findByRole('button', { name: 'Copy the key' }));
        expect(await screen.findByText('Key copied to the clipboard.')).toBeInTheDocument();
        expect(copied).toEqual(['key-of-m2']);
        expect(screen.queryByText('key-of-m2')).toBeNull();
    });
});
