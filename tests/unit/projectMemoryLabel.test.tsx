import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within, waitFor } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoProjects } from '../../src/presentation/AgenticoProjects';
import { memoryPlaceLabel, memoryServerName } from '../../src/presentation/memoryLabel';
import type { AgenticoBackend } from '../../src/backend/agenticoBackend';

// CR-087: a memory of a project is shown by its namespace, its server by the short name of its address (as the Memory
// tab names it); the server joins the namespace only when the same namespace is on two memories.

const MEMORIES = [
    { id: 'm1', name: 'sherpalab-vps-llmnative', apiUrl: 'https://memory.sherpalab.net' },
    { id: 'm2', name: 'migrated', apiUrl: 'https://memory.acme.example' },
];
const NAMESPACES: Record<string, string[]> = { m1: ['sherpalab:testt', 'shared:docs'], m2: ['shared:docs'] };

const backend = {
    projects: {
        list: async () => ({
            project: 'testt',
            projects: [{ id: 'testt', name: 'testt' }, { id: 'shop', name: 'Shop' }],
            places: [
                { project: 'testt', key: 'sherpalab/testt', settings: { reads: [{ memoryId: 'm2', namespace: 'shared:docs' }] }, memory: { memoryId: 'm1', namespace: 'sherpalab:testt' } },
                { project: 'shop', key: 'sherpalab/shop', settings: { memory: { memoryId: 'm1', namespace: 'shared:docs' } }, memory: { memoryId: 'm1', namespace: 'sherpalab:shop' } },
            ],
            namespaces: [],
            usable: { runners: [], memories: MEMORIES },
        }),
    },
    memories: {
        list: async () => MEMORIES,
        namespaces: async (id: string) => (NAMESPACES[id] ?? []).map((namespace) => ({ namespace, documents: 1, memories: 1 })),
    },
    cloudDefault: { get: async () => null },
    connections: () => ({ load: async () => ({ providers: [] }) }),
} as unknown as AgenticoBackend;

const renderProjects = () => render(
    <MemoryRouter><DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default"><I18nProvider>
        <AgenticoProjects backend={backend} me={{ app: 'playbook', namespace: 'sherpalab', organization: 'sherpalab' } as never} />
    </I18nProvider></DataProvider></MemoryRouter>,
);

describe('CR-087: the memory of a project by its namespace', () => {
    it('names a server by the short name of its address, never by the name it was connected with', () => {
        expect(memoryServerName(MEMORIES[0])).toBe('sherpalab');
        const known = [{ memoryId: 'm1', namespace: 'sherpalab:testt' }, { memoryId: 'm1', namespace: 'shared:docs' }, { memoryId: 'm2', namespace: 'shared:docs' }];
        expect(memoryPlaceLabel({ memoryId: 'm1', namespace: 'sherpalab:testt' }, known, MEMORIES)).toBe('sherpalab:testt');
        // The same namespace on two servers: the short name of each tells them apart.
        expect(memoryPlaceLabel({ memoryId: 'm1', namespace: 'shared:docs' }, known, MEMORIES)).toBe('shared:docs (sherpalab)');
        expect(memoryPlaceLabel({ memoryId: 'm2', namespace: 'shared:docs' }, known, MEMORIES)).toBe('shared:docs (acme)');
    });

    it('the table of the projects shows the namespaces, with the server only for the one on two servers', async () => {
        renderProjects();
        const table = await screen.findByRole('table');
        const testt = (await within(table).findByText('sherpalab:testt')).closest('tr') as HTMLElement;
        expect(testt).toHaveTextContent('shared:docs (acme)');
        expect(testt).not.toHaveTextContent('sherpalab-vps-llmnative');
        const shop = within(table).getByText('Shop').closest('tr') as HTMLElement;
        expect(shop).toHaveTextContent('shared:docs (sherpalab)');
    });

    it('the window of a project shows the memory it writes as its namespace, under headers named as the Memory tab', async () => {
        renderProjects();
        fireEvent.click(await screen.findByText('sherpalab:testt'));
        const dialog = await screen.findByRole('dialog');
        const field = await within(dialog).findByRole('button', { name: 'sherpalab:testt' });
        expect(field.textContent).not.toContain('·');
        expect(dialog).not.toHaveTextContent('sherpalab-vps-llmnative');
        fireEvent.click(field);
        await waitFor(() => expect(screen.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual(expect.arrayContaining(['acme', 'sherpalab'])));
        expect(screen.queryByRole('group', { name: 'migrated' })).toBeNull();
    });
});
