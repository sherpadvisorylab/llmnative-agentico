import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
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
});
