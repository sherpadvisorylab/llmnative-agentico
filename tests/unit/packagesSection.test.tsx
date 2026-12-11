import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoBackendError, AgenticoProvider, createAgenticoBackend, type AgenticoBackend, type AgenticoRouting } from '../../src';
import { AgenticoPagesSettings, AgenticoSubagentsSettings, AgenticoToolsSettings } from '../../src/presentation/AgenticoRoutingSettings';
import type { PackagesState, PackageView } from '../../src/domain/runnerPackages';
import type { AgentSchema } from '../../src/domain/agentSchema';

// CR-054: the packages on the runner under the Sub agents and the Tools — on and off for the organization, the
// configuration of a tool (only which fields are given), the confirmation when active agents use a tool.

const defaults: AgenticoRouting = { pages: [{ id: 'all', patterns: ['^/'], subagents: [] }] };
const object: AgentSchema = { type: 'object', properties: { url: { type: 'string', description: 'The page' } }, required: ['url'] };

const agent: PackageView = {
    kind: 'agent', name: 'crm/classifier', owner: 'crm', own: false, version: '1.0.0', label: 'Classifier', description: 'Sorts the leads.',
    status: 'ready', active: false, writes: false,
    commands: [{ name: 'classify', summary: 'Sorts one lead', inputSchema: object, outputSchema: object }],
};
const tool: PackageView = {
    kind: 'tool', name: 'crm/fetch', owner: 'crm', own: false, version: '2.0.0', label: 'fetch', description: 'Reads a page.',
    status: 'ready', active: true, writes: false, runtime: 'python3', inputSchema: object, outputSchema: object,
    config: [{ name: 'token', label: 'Token', secret: true, required: true, given: true }, { name: 'host', label: 'Host', required: false, given: false }],
};
const broken: PackageView = { ...tool, name: 'crm/old', label: 'old', status: 'broken', problem: 'the archive does not open', active: false, config: [] };

function fakeBackend(editable = true) {
    let state: PackagesState = { packages: [agent, tool, broken], runner: { id: 'r1', name: 'Runner A' }, editable };
    const client = {
        get: vi.fn(async () => state),
        setActive: vi.fn(async (kind: string, name: string, active: boolean, confirm?: boolean) => {
            if (name === 'crm/fetch' && !active && !confirm) throw new AgenticoBackendError(409, 'needs-confirmation', { agents: ['crm/classifier'] });
            state = { ...state, packages: state.packages.map((pkg) => (pkg.name === name && pkg.kind === kind ? { ...pkg, active } : pkg)) };
            return state;
        }),
        toolConfig: vi.fn(),
        setToolConfig: vi.fn(async () => ({ fields: [], missing: [] })),
        run: vi.fn(),
        sync: vi.fn(),
    };
    const base = createAgenticoBackend({ baseUrl: 'https://host.test/api', fetch: (async () => new Response('{}', { status: 404 })) as typeof fetch });
    return { backend: { ...base, packages: client } as unknown as AgenticoBackend, client };
}

const wrap = (backend: AgenticoBackend) => ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
        <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
            <I18nProvider><AgenticoProvider settings={{ backend }} route={{ path: '/', defaults }}>{children}</AgenticoProvider></I18nProvider>
        </DataProvider>
    </MemoryRouter>
);

afterEach(() => cleanup());

describe('the packages on the runner', () => {
    it('lists the agents under Sub agents and the tools under Tools, with app and state', async () => {
        const { backend } = fakeBackend();
        render(<AgenticoSubagentsSettings />, { wrapper: wrap(backend) });
        const row = (await screen.findByText('Classifier')).closest('tr')!;
        expect(row.textContent).toContain('crm');
        expect(row.textContent).toContain('Not active');
        expect(document.querySelector('[data-package="crm/fetch"]')).toBeNull();
        cleanup();
        render(<AgenticoToolsSettings />, { wrapper: wrap(backend) });
        expect((await screen.findByText('fetch')).closest('tr')!.textContent).toContain('Active');
        expect(document.querySelector('[data-package="crm/old"]')!.closest('tr')!.textContent).toContain('Broken');
    });

    it('switches an agent on for the organization: Save on once something changed', async () => {
        const { backend, client } = fakeBackend();
        render(<AgenticoSubagentsSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Classifier'));
        const dialog = await screen.findByRole('dialog', { name: 'Classifier' });
        expect(dialog.textContent).toContain('Sorts one lead');
        const save = within(dialog).getByRole('button', { name: 'Save' });
        expect(save).toBeDisabled();
        fireEvent.click(within(dialog).getByLabelText('Active'));
        fireEvent.click(save);
        await waitFor(() => expect(client.setActive).toHaveBeenCalledWith('agent', 'crm/classifier', true, false));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(screen.getByText('Classifier').closest('tr')!.textContent).toContain('Active');
    });

    it('a tool: sends only the fields typed, and asks before switching off what active agents use', async () => {
        const { backend, client } = fakeBackend();
        render(<AgenticoToolsSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('fetch'));
        const dialog = await screen.findByRole('dialog', { name: 'fetch' });
        const config = dialog.querySelector('[data-section="config"]')!;
        expect(config.textContent).toContain('Given');
        expect(config.textContent).toContain('Missing');
        const token = config.querySelector('[data-config="token"] input') as HTMLInputElement;
        expect(token.type).toBe('password');
        expect(token.value).toBe('');
        fireEvent.change(config.querySelector('[data-config="host"] input')!, { target: { value: 'api.crm.test' } });
        fireEvent.click(within(dialog).getByLabelText('Active'));
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(client.setToolConfig).toHaveBeenCalledWith('crm/fetch', { host: 'api.crm.test' }));
        expect(await within(dialog).findByText(/Active sub agents use it: crm\/classifier/)).toBeTruthy();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Switch off anyway' }));
        await waitFor(() => expect(client.setActive).toHaveBeenLastCalledWith('tool', 'crm/fetch', false, true));
    });

    it('a member sees the packages without changing them', async () => {
        const { backend } = fakeBackend(false);
        render(<AgenticoToolsSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('fetch'));
        const dialog = await screen.findByRole('dialog', { name: 'fetch' });
        expect(within(dialog).queryByRole('button', { name: 'Save' })).toBeNull();
        expect((within(dialog).getByLabelText('Active') as HTMLInputElement).disabled).toBe(true);
    });
});

describe('the packages in the Pages (CR-055)', () => {
    it('a rule offers an agent of another app the organization switched on, by its name in the chat', async () => {
        const { backend } = fakeBackend();
        const offering: AgenticoRouting = { pages: [{ id: 'leads', label: 'Leads', patterns: ['^/leads'], subagents: ['crm__classifier'] }] };
        const wrapOffering = ({ children }: { children: React.ReactNode }) => (
            <MemoryRouter>
                <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
                    <I18nProvider><AgenticoProvider settings={{ backend }} route={{ path: '/', defaults: offering }}>{children}</AgenticoProvider></I18nProvider>
                </DataProvider>
            </MemoryRouter>
        );
        render(<AgenticoPagesSettings />, { wrapper: wrapOffering });
        // Not active yet: the rule names an agent the chat does not have.
        expect(await screen.findByText('crm__classifier')).toBeTruthy();
        cleanup();
        await backend.packages!.setActive('agent', 'crm/classifier', true);
        render(<AgenticoPagesSettings />, { wrapper: wrapOffering });
        expect(await screen.findByText('Classifier · crm')).toBeTruthy();
    });
});
