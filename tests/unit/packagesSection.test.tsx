import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoBackendError, AgenticoProvider, createAgenticoBackend, type AgenticoBackend, type AgenticoRouting } from '../../src';
import { AgenticoPagesSettings, AgenticoSubagentsSettings, AgenticoToolsSettings } from '../../src/presentation/AgenticoRoutingSettings';
import type { PackagesState, PackageView, WorkflowState } from '../../src/domain/runnerPackages';
import { AgenticoPackagesSection } from '../../src/presentation/AgenticoPackagesSection';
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
    it('CR-075: says on which runners each is installed; the sheet opens only for who administers the runner', async () => {
        const { backend, client } = fakeBackend();
        Object.assign(client, { installed: async () => ({ installed: { 'tool:crm/fetch': [{ runner: { id: 'r1', name: 'Runner A' }, version: '2.0.0', manage: true }, { runner: { id: 'r2', name: 'Runner B' }, version: '1.9.0', manage: false }] }, unread: ['Runner C'] }) });
        const onOpenRunner = vi.fn();
        render(<AgenticoPackagesSection kind="tool" onOpenRunner={onOpenRunner} />, { wrapper: wrap(backend) });
        const row = (await screen.findByText('fetch')).closest('tr')!;
        await waitFor(() => expect(row.textContent).toContain('Runner Bv1.9.0'));
        expect(within(row).queryByRole('button', { name: /Runner B/ })).toBeNull();
        fireEvent.click(within(row).getByRole('button', { name: /Runner A/ }));
        expect(onOpenRunner).toHaveBeenCalledWith('r1');
        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.querySelector('[data-package="crm/old"]')!.closest('tr')!.textContent).toContain('On no runner');
        expect(screen.getByText(/Runner C/)).toBeTruthy();
    });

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

describe('the workflows (CR-057)', () => {
    const flow: PackageView = {
        kind: 'workflow', name: 'cms/triage', owner: 'cms', own: true, version: '1.0.0', label: 'Triage', description: 'Triages the issues.',
        status: 'ready', active: false, writes: false, runtime: 'node24', agents: ['cms/classifier'], tools: ['cms/read_sitemap'],
        triggers: [{ id: 'github', type: 'webhook' }, { id: 'nightly', type: 'schedule', cron: '0 2 * * *' }, { id: 'manual', type: 'run' }],
    };
    function workflowBackend(editable = true) {
        const { backend, client } = fakeBackend(editable);
        let state: PackagesState = { packages: [flow], runner: { id: 'r1', name: 'Runner A' }, editable };
        const workflowState = (active: boolean): WorkflowState => ({
            name: 'cms/triage', active, editable, capable: true, runner: { id: 'r1', name: 'Runner A' }, pendingApplies: [],
            triggers: [
                { id: 'github', type: 'webhook', enabled: true, ...(editable ? { url: 'https://runner.test/hooks/wh_1', path: '/hooks/wh_1' } : {}) },
                { id: 'nightly', type: 'schedule', enabled: true, cron: '0 2 * * *', default: '0 2 * * *' },
                { id: 'manual', type: 'run', enabled: true },
            ],
            runs: [{ runId: 'run_1', status: 'ok', agent: 'cms/classifier', trigger: 'github', object: 'issue-7', at: '2026-12-12T10:00:00.000Z' }],
        });
        const extra = {
            get: vi.fn(async () => state),
            setActive: vi.fn(async (kind: string, name: string, active: boolean, confirm?: boolean) => {
                if (active && !confirm) throw new AgenticoBackendError(409, 'needs-confirmation', { switchOn: ['cms/classifier'] });
                state = { ...state, packages: state.packages.map((pkg) => (pkg.name === name && pkg.kind === kind ? { ...pkg, active } : pkg)) };
                return state;
            }),
            workflow: vi.fn(async () => workflowState(Boolean(state.packages[0].active))),
            rotateWebhook: vi.fn(async () => workflowState(true)),
            setWorkflowSchedules: vi.fn(async () => workflowState(true)),
            launchWorkflow: vi.fn(async () => ({ launched: [{ key: 'issue-9', runId: 'run_2', agent: 'cms/classifier' }], skipped: [] })),
        };
        Object.assign(client, extra);
        return { backend, client: client as typeof client & typeof extra };
    }

    it('switched on with what it uses, once confirmed; its runs, the address of its webhook, launched by hand', async () => {
        const { backend, client } = workflowBackend();
        render(<AgenticoPackagesSection kind="workflow" showEmpty />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Triage'));
        const dialog = await screen.findByRole('dialog', { name: 'Triage' });
        expect(await within(dialog).findByText('https://runner.test/hooks/wh_1')).toBeTruthy();
        expect(dialog.textContent).toContain('cms/classifier');
        expect(dialog.querySelector('[data-section="runs"]')!.textContent).toContain('issue-7');
        fireEvent.click(within(dialog).getByRole('button', { name: 'New address' }));
        await waitFor(() => expect(client.rotateWebhook).toHaveBeenCalledWith('cms/triage', 'github'));
        expect(await within(dialog).findByText('New address: the old one no longer answers.')).toBeTruthy();
        // CR-073: the app could not move the source of the events there: said as a warning.
        client.rotateWebhook.mockResolvedValueOnce({ ...(await client.workflow()), followed: { ok: false, detail: 'no rights' } } as never);
        fireEvent.click(within(dialog).getByRole('button', { name: 'New address' }));
        expect(await within(dialog).findByText(/could not be moved there \(no rights\)/)).toBeTruthy();

        fireEvent.click(within(dialog).getByLabelText('Active'));
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
        expect(await within(dialog).findByText(/Switching it on also switches on: cms\/classifier/)).toBeTruthy();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Switch on all' }));
        await waitFor(() => expect(client.setActive).toHaveBeenLastCalledWith('workflow', 'cms/triage', true, true));
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

        fireEvent.click(screen.getByText('Triage'));
        const again = await screen.findByRole('dialog', { name: 'Triage' });
        // CR-073: "Check now" is the round of its trigger `run` on every object, no event to write.
        const check = await waitFor(() => again.querySelector('[data-section="check"]')!);
        expect(again.querySelector('textarea')).toBeNull();
        fireEvent.click(within(check as HTMLElement).getByRole('button', { name: 'Check now' }));
        await waitFor(() => expect(client.launchWorkflow).toHaveBeenCalledWith('cms/triage', {}, 'manual'));
        expect(await within(again).findByText(/1 started, 0 skipped/)).toBeTruthy();
        client.launchWorkflow.mockResolvedValueOnce({ launched: [], skipped: [] });
        fireEvent.click(within(check as HTMLElement).getByRole('button', { name: 'Check now' }));
        expect(await within(again).findByText(/Nothing to start now/)).toBeTruthy();
    });

    it('a member sees it and its runs, without addresses or changes', async () => {
        const { backend } = workflowBackend(false);
        render(<AgenticoPackagesSection kind="workflow" showEmpty />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Triage'));
        const dialog = await screen.findByRole('dialog', { name: 'Triage' });
        expect(await within(dialog).findByText('issue-7')).toBeTruthy();
        expect(dialog.textContent).toContain('Only an admin of the organization');
        expect(within(dialog).queryByRole('button', { name: 'New address' })).toBeNull();
        expect(dialog.querySelector('[data-section="check"]')).toBeNull();
        expect(dialog.textContent).not.toContain('/hooks/');
    });

    it('CR-059: it says it prepares the container of the agent and its rules, confirms that to switch it on, shows a retry as such', async () => {
        const { backend, client } = workflowBackend();
        const prepared: PackageView = { ...flow, prepares: true, workflowRules: { maxPerGroup: 1, failuresToError: 3, runMinutes: 30 } };
        client.get.mockResolvedValue({ packages: [prepared], runner: { id: 'r1', name: 'Runner A' }, editable: true });
        client.setActive.mockImplementation(async (_kind: string, _name: string, active: boolean, confirm?: boolean) => {
            if (active && !confirm) throw new AgenticoBackendError(409, 'needs-confirmation', { switchOn: [], prepares: true });
            return { packages: [{ ...prepared, active }], runner: { id: 'r1', name: 'Runner A' }, editable: true };
        });
        client.workflow.mockResolvedValue({
            name: 'cms/triage', active: false, editable: true, capable: true, runner: { id: 'r1', name: 'Runner A' }, pendingApplies: [], triggers: [],
            runs: [{ runId: 'run_1', status: 'error', agent: 'cms/classifier', object: 'issue-7', at: '2026-12-12T10:00:00.000Z', failures: { count: 1, of: 3 } }],
        });
        render(<AgenticoPackagesSection kind="workflow" showEmpty />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Triage'));
        const dialog = await screen.findByRole('dialog', { name: 'Triage' });
        expect(dialog.querySelector('[data-section="prepare"]')!.textContent).toContain('It prepares the container of the agent');
        expect(dialog.querySelector('[data-section="prepare"] [role="alert"], [data-section="prepare"] .alert-info, [data-section="prepare"] [data-variant]')).toBeTruthy();
        const rules = dialog.querySelector('[data-section="rules"]')!.textContent;
        expect(rules).toContain('At most 1 at once per group');
        expect(rules).toContain('Tried again up to 3 times before the error');
        expect(rules).toContain('A run lasts at most 30 minutes');
        expect(await within(dialog).findByText('Retry 1 of 3')).toBeTruthy();
        fireEvent.click(within(dialog).getByLabelText('Active'));
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
        expect(await within(dialog).findByText(/^It prepares the container of the agent/, { selector: 'span' })).toBeTruthy();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Switch on all' }));
        await waitFor(() => expect(client.setActive).toHaveBeenLastCalledWith('workflow', 'cms/triage', true, true));
    });

    it('#44: the admin changes the rules of the workflow for the organization (runner 2.15); a member reads them as they hold', async () => {
        const { backend, client } = workflowBackend();
        const rules = (own: Partial<Record<'runMinutes' | 'failuresToError' | 'maxPerGroup', number>>) => ({
            runMinutes: own.runMinutes ?? 30, failuresToError: own.failuresToError ?? 3, maxPerGroup: own.maxPerGroup ?? null,
            source: { runMinutes: own.runMinutes ? 'tenant' : 'manifest', failuresToError: own.failuresToError ? 'tenant' : 'manifest', maxPerGroup: own.maxPerGroup ? 'tenant' : 'manifest' },
            manifest: { runMinutes: 30, failuresToError: 3, maxPerGroup: null }, claimMinutes: 60,
        }) as WorkflowState['rules'];
        const base = { name: 'cms/triage', active: true, editable: true, capable: true, runner: { id: 'r1', name: 'Runner A' }, pendingApplies: [], triggers: [], runs: [] };
        client.workflow.mockResolvedValue({ ...base, rules: rules({}) });
        const setWorkflowRules = vi.fn(async (_name: string, patch: Record<string, number | null>) => ({ ...base, rules: rules({ runMinutes: patch.runMinutes ?? undefined, failuresToError: patch.failuresToError ?? undefined }) }));
        Object.assign(client, { setWorkflowRules });
        render(<AgenticoPackagesSection kind="workflow" showEmpty />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Triage'));
        const dialog = await screen.findByRole('dialog', { name: 'Triage' });
        const section = await waitFor(() => dialog.querySelector('[data-section="rules"] input[name="runMinutes"]')!.closest('[data-section="rules"]') as HTMLElement);
        expect(section.textContent).toContain('from the package: 30');
        expect(section.textContent).toContain('from the package: no limit');
        const save = within(section).getByRole('button', { name: 'Save the rules' });
        expect(save).toBeDisabled();
        // Past a claim: refused before it goes.
        fireEvent.change(section.querySelector('input[name="runMinutes"]')!, { target: { value: '90' } });
        expect(await within(section).findByText(/a run of 1 to 60 minutes/)).toBeTruthy();
        fireEvent.change(section.querySelector('input[name="runMinutes"]')!, { target: { value: '45' } });
        fireEvent.change(section.querySelector('input[name="failuresToError"]')!, { target: { value: '5' } });
        fireEvent.click(within(section).getByRole('button', { name: 'Save the rules' }));
        await waitFor(() => expect(setWorkflowRules).toHaveBeenCalledWith('cms/triage', { runMinutes: 45, failuresToError: 5 }));
        await waitFor(() => expect(dialog.querySelector('[data-section="rules"]')!.textContent).toContain('of this organization (package: 30)'));
        cleanup();

        const member = workflowBackend(false);
        member.client.workflow.mockResolvedValue({ ...base, editable: false, rules: rules({ runMinutes: 45 }) });
        render(<AgenticoPackagesSection kind="workflow" showEmpty />, { wrapper: wrap(member.backend) });
        fireEvent.click(await screen.findByText('Triage'));
        const read = await screen.findByRole('dialog', { name: 'Triage' });
        await waitFor(() => expect(read.querySelector('[data-section="rules"]')!.textContent).toContain('A run lasts at most 45 minutes'));
        expect(read.querySelector('[data-section="rules"] input')).toBeNull();
    });

    it('none: said so', async () => {
        const { backend, client } = workflowBackend();
        client.get.mockResolvedValue({ packages: [], runner: { id: 'r1', name: 'Runner A' }, editable: true });
        render(<AgenticoPackagesSection kind="workflow" showEmpty />, { wrapper: wrap(backend) });
        expect(await screen.findByText(/No workflows/)).toBeTruthy();
    });
});
