import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { z } from 'zod';
import { AgenticoBackendError, AgenticoProvider, createAgenticoBackend, registerCrossAgentTools, registerSubagents, type AgenticoBackend, type AgenticoRouting, type SubagentManifest } from '../../src';
import { AgenticoPagesSettings, AgenticoSubagentsSettings, AgenticoToolsSettings } from '../../src/presentation/AgenticoRoutingSettings';
import { MIGRATION_STEPS, type GitHubIssuesMigration, type GitHubIssuesState, type PackagesState, type PackageView, type WorkflowState } from '../../src/domain/runnerPackages';
import { AgenticoWorkflowsSettings } from '../../src/presentation/AgenticoPackagesSection';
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
        render(<AgenticoToolsSettings onOpenRunner={onOpenRunner} />, { wrapper: wrap(backend) });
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
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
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
        // CR-079: what it brings, said before Save; Save confirms it, in one click.
        const notice = await waitFor(() => dialog.querySelector('[data-section="switch-on-notice"]')!);
        expect(notice.textContent).toContain('Switching it on also switches on: cms/classifier, Read sitemap.');
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(client.setActive).toHaveBeenLastCalledWith('workflow', 'cms/triage', true, true));
        expect(client.setActive.mock.calls.some((call) => call[2] === true && !call[3])).toBe(false);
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
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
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
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Triage'));
        const dialog = await screen.findByRole('dialog', { name: 'Triage' });
        expect(dialog.querySelector('[data-section="prepare"]')!.textContent).toContain('It prepares the container of the agent');
        expect(dialog.querySelector('[data-section="prepare"] [role="alert"], [data-section="prepare"] .alert-info, [data-section="prepare"] [data-variant]')).toBeTruthy();
        const rules = dialog.querySelector('[data-section="rules"]')!.textContent;
        // CR-079: one and many said apart.
        expect(rules).toContain('One at a time per group');
        expect(rules).toContain('Error after 3 failed runs in a row');
        expect(rules).toContain('A run lasts at most 30 minutes');
        expect(await within(dialog).findByText('Retry 1 of 3')).toBeTruthy();
        fireEvent.click(within(dialog).getByLabelText('Active'));
        // CR-079: the exception next to the switch, before Save.
        const notice = await waitFor(() => dialog.querySelector('[data-section="switch-on-notice"]')!);
        expect(notice.textContent).toContain('It prepares the container of the agent');
        expect(notice.textContent).toContain('Save switches it on with what is said here.');
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(client.setActive).toHaveBeenLastCalledWith('workflow', 'cms/triage', true, true));
        expect(client.setActive).toHaveBeenCalledTimes(1);
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        // On in the table without reading again.
        expect(await screen.findByText('Active')).toBeTruthy();
    });

    it('CR-079: a confirmation the sheet could not foresee is asked as before, with "Confirm and switch on"; the process rules of a workflow on GitHub issues', async () => {
        const { backend, client } = workflowBackend();
        // Nothing it brings in sight: an agent and a tool on, no container.
        const used: PackageView[] = [
            { ...flow, workflowRules: { maxChanges: 1, failuresToBlock: 2 } },
            { kind: 'agent', name: 'cms/classifier', owner: 'cms', own: true, version: '1.0.0', label: 'Classifier', description: '', status: 'ready', active: true, writes: false, tools: [] },
            { kind: 'tool', name: 'cms/read_sitemap', owner: 'cms', own: true, version: '1.0.0', label: 'Read sitemap', description: '', status: 'ready', active: true, writes: false },
        ];
        client.get.mockResolvedValue({ packages: used, runner: { id: 'r1', name: 'Runner A' }, editable: true });
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Triage'));
        const dialog = await screen.findByRole('dialog', { name: 'Triage' });
        const rules = await waitFor(() => dialog.querySelector('[data-section="rules"]')!.textContent);
        expect(rules).toContain('At most one change open at a time per repository');
        expect(rules).toContain('After 2 failed turns in a row an issue goes to a person');
        fireEvent.click(within(dialog).getByLabelText('Active'));
        expect(dialog.querySelector('[data-section="switch-on-notice"]')).toBeNull();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(client.setActive).toHaveBeenLastCalledWith('workflow', 'cms/triage', true, false));
        fireEvent.click(await within(dialog).findByRole('button', { name: 'Confirm and switch on' }));
        await waitFor(() => expect(client.setActive).toHaveBeenLastCalledWith('workflow', 'cms/triage', true, true));
    });

    it('CR-077: the rules and the times as the workflow decides them, read only; the admin chooses the time zone only', async () => {
        const { backend, client } = workflowBackend();
        const rules = { runMinutes: 30, failuresToError: 3, maxPerGroup: null, source: { runMinutes: 'manifest', failuresToError: 'manifest', maxPerGroup: 'manifest' }, manifest: { runMinutes: 30, failuresToError: 3, maxPerGroup: null }, claimMinutes: 60 } as WorkflowState['rules'];
        const base: WorkflowState = { name: 'cms/triage', active: true, editable: true, capable: true, runner: { id: 'r1', name: 'Runner A' }, pendingApplies: [], runs: [], rules,
            triggers: [{ id: 'nightly', type: 'schedule', enabled: true, cron: '0 2 * * *', default: '0 2 * * *' }] };
        client.workflow.mockResolvedValue(base);
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Triage'));
        const dialog = await screen.findByRole('dialog', { name: 'Triage' });
        const section = await waitFor(() => dialog.querySelector('[data-section="rules"]') as HTMLElement);
        await waitFor(() => expect(section.textContent).toContain('A run lasts at most 30 minutes'));
        expect(section.textContent).toContain('the same on every runner');
        expect(section.querySelector('input')).toBeNull();
        const triggers = dialog.querySelector('[data-section="triggers"]') as HTMLElement;
        expect(triggers.textContent).toContain('0 2 * * *');
        expect(triggers.querySelector('input[name="cron"]')).toBeNull();
        fireEvent.change(triggers.querySelector('input[name="timezone"]')!, { target: { value: 'Europe/Rome' } });
        fireEvent.click(within(triggers).getByRole('button', { name: 'Save the time zone' }));
        await waitFor(() => expect(client.setWorkflowSchedules).toHaveBeenCalledWith('cms/triage', { timezone: 'Europe/Rome' }));
    });

    it('CR-077: another version of the app: "Update" on the runners the person administers', async () => {
        const { backend, client } = workflowBackend();
        client.get.mockResolvedValue({ packages: [{ ...flow, active: true, latest: '1.1.0' }], runner: { id: 'r1', name: 'Runner A' }, editable: true });
        const change = vi.fn(async () => ({ reach: 'ok', packages: [] }));
        Object.assign(client, { installed: async () => ({ installed: { 'workflow:cms/triage': [{ runner: { id: 'r1', name: 'Runner A' }, version: '1.0.0', manage: true }, { runner: { id: 'r2', name: 'Runner B' }, version: '1.0.0', manage: false }] }, unread: [] }) });
        Object.assign(backend, { runnerPackages: { get: vi.fn(), change } });
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Triage'));
        const dialog = await screen.findByRole('dialog', { name: 'Triage' });
        const update = await waitFor(() => dialog.querySelector('[data-update="cms/triage"]') as HTMLElement);
        expect(update.textContent).toContain('version 1.1.0');
        expect(within(update).queryByRole('button', { name: 'Update on Runner B' })).toBeNull();
        fireEvent.click(within(update).getByRole('button', { name: 'Update on Runner A' }));
        await waitFor(() => expect(change).toHaveBeenCalledWith('r1', 'install', { kind: 'workflow', name: 'cms/triage' }, true));
    });

    it('none: said so', async () => {
        const { backend, client } = workflowBackend();
        client.get.mockResolvedValue({ packages: [], runner: { id: 'r1', name: 'Runner A' }, editable: true });
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        expect(await screen.findByText(/No workflows/)).toBeTruthy();
    });
});

describe('CR-076: one table and one sheet, the workflows of the app', () => {
    const triggers: PackageView['triggers'] = [{ id: 'manual', type: 'run' }];
    const engine: PackageView = { kind: 'workflow', name: 'cms/engine', owner: 'cms', own: true, version: '1.2.0', label: 'Engine on GitHub', description: '', status: 'ready', active: true, writes: false, agents: ['cms/engine-agent'], triggers };
    const engineAgent: PackageView = { kind: 'agent', name: 'cms/engine-agent', owner: 'cms', own: true, version: '1.0.0', label: 'Engine agent', description: '', status: 'ready', active: true, writes: false, chat: false, tools: ['cms/search_memory'], commands: [] };
    const memory: PackageView = { ...tool, name: 'cms/search_memory', owner: 'cms', own: true, label: 'Search the memory', description: 'Searches.', config: [] };
    const sitemap: PackageView = { ...tool, name: 'cms/read_sitemap', owner: 'cms', own: true, label: 'Read sitemap', description: 'Reads it.' };
    const manifest = (id: string, label: string, crossAgentToolIds: string[] = []): SubagentManifest => ({
        id, label, icon: 'bot', description: `${label} does things.`, indexPath: `/${id}`, destinationIds: [], crossAgentToolIds, defaults: { model: 'claude-code::opus', effort: 'high' },
        commands: [{ name: 'run', summary: 'Runs it', inputSchema: z.object({}), outputSchema: z.object({}), describeOutput: () => id }],
        definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
        toParams: (input) => input,
    });
    function declared() {
        registerSubagents([manifest('delivery__analyst', 'Analyst'), manifest('seo', 'SEO writer', ['read_sitemap'])]);
        registerCrossAgentTools(() => [{ name: 'read_sitemap', description: 'Reads a sitemap.', inputSchema: z.object({}), outputSchema: z.object({}), effect: 'read', execute: async () => ({}) }]);
        const made = fakeBackend();
        let state: PackagesState = {
            packages: [engine, engineAgent, memory, sitemap, agent, tool], runner: { id: 'r1', name: 'Runner A' }, editable: true,
            workflows: [
                { id: 'delivery', name: 'Software delivery', engine: 'cms/engine', agents: [{ id: 'delivery__analyst', label: 'Analyst' }], projects: [{ id: 'shop', name: 'Shop' }], active: true },
                { id: 'content', name: 'Content', engine: 'cms/engine', agents: [], projects: [], active: false },
            ],
        };
        const extra = {
            get: vi.fn(async () => state),
            setWorkflow: vi.fn(async (id: string, active: boolean) => { state = { ...state, workflows: state.workflows!.map((item) => (item.id === id ? { ...item, active } : item)) }; return state; }),
            workflow: vi.fn(async (): Promise<WorkflowState> => ({ name: 'cms/engine', active: true, editable: true, capable: true, runner: { id: 'r1', name: 'Runner A' }, pendingApplies: [], triggers: [{ id: 'manual', type: 'run', enabled: true }], runs: [] })),
            launchWorkflow: vi.fn(),
            checkWorkflow: vi.fn(async () => ({ launched: [], skipped: [] })),
        };
        Object.assign(made.client, extra);
        return { backend: made.backend, client: made.client as typeof made.client & typeof extra };
    }
    afterEach(() => { registerSubagents([]); registerCrossAgentTools(); });
    const rowsOf = () => [...document.querySelectorAll('tbody tr')].map((row) => row.textContent ?? '');

    it('Sub agents: those of each workflow, then the others of the app, then those of other apps; not the agent of the engine', async () => {
        const { backend } = declared();
        render(<AgenticoSubagentsSettings />, { wrapper: wrap(backend) });
        await screen.findByText('Classifier');
        const rows = rowsOf();
        expect(rows.filter((_, i) => i % 2 === 0)).toEqual(['Software delivery', 'This app', 'App crm']);
        expect(rows[1]).toContain('Analyst');
        expect(rows[1]).toContain('opus');
        // The tools its workflow gives it on the runner.
        expect(rows[1]).toContain('1 tool');
        expect(rows[3]).toContain('SEO writer');
        expect(rows[5]).toContain('Not active');
        expect(screen.queryByText('Engine agent')).toBeNull();
    });

    it('CR-090: each workflow with its orchestrator first, by the name the workflow gives it; a group of the app; a sub agent and its package one row; how each is used', async () => {
        const { backend, client } = declared();
        registerSubagents([
            manifest('delivery__analyst', 'Analyst'), manifest('seo', 'SEO writer', ['read_sitemap']), manifest('project-chat', 'Orchestrator'),
            { ...manifest('studio__design_bmad', 'BMAD'), package: 'design-bmad', group: 'Designers', onlyWhenAnchored: true },
        ]);
        const bmad: PackageView = { kind: 'agent', name: 'cms/design-bmad', owner: 'cms', own: true, version: '1.0.1', label: 'BMAD package', description: '', status: 'ready', active: true, writes: false, session: true, commands: [] };
        const state = await client.get();
        client.get.mockResolvedValue({ ...state, packages: [...state.packages, bmad], workflows: state.workflows!.map((item) => (item.id === 'delivery' ? { ...item, orchestrator: { id: 'project-chat', label: 'Jonny' } } : item)) });
        render(<AgenticoSubagentsSettings />, { wrapper: wrap(backend) });
        await screen.findByText('Classifier');
        const rows = rowsOf();
        expect(rows[0]).toBe('Software delivery');
        expect(rows[1]).toContain('Jonny');
        expect(rows[1]).toContain('Orchestrator');
        expect(rows[2]).toContain('Analyst');
        expect(rows[2]).toContain('In the background');
        expect(rows.slice(3).filter((row) => ['This app', 'Designers', 'App crm'].includes(row))).toEqual(['This app', 'Designers', 'App crm']);
        const designer = rows.find((row) => row.includes('BMAD'))!;
        expect(designer).toContain('Chat · from its page');
        // The package that does its work is no row of its own.
        expect(screen.queryByText('BMAD package')).toBeNull();
        expect(rows.find((row) => row.includes('SEO writer'))).toContain('Not offered');
    });

    it('CR-093: a sub agent and its package with a group of its own (`designers/bmad`) are one row', async () => {
        const { backend, client } = declared();
        registerSubagents([{ ...manifest('studio__design_bmad', 'BMAD'), package: 'designers/bmad', group: 'Designers', onlyWhenAnchored: true }]);
        const bmad: PackageView = { kind: 'agent', name: 'designers/bmad', owner: 'cms', own: true, version: '1.0.1', label: 'BMAD package', description: '', status: 'ready', active: true, writes: false, session: true, commands: [] };
        const state = await client.get();
        client.get.mockResolvedValue({ ...state, packages: [...state.packages, bmad] });
        render(<AgenticoSubagentsSettings />, { wrapper: wrap(backend) });
        await screen.findByText('BMAD');
        expect(rowsOf().find((row) => row.includes('BMAD'))).toContain('Chat · from its page');
        expect(screen.queryByText('BMAD package')).toBeNull();
    });

    it('CR-079: a sub agent of a workflow on GitHub issues is installed where the package of its workflow is', async () => {
        const { backend, client } = declared();
        const own: PackageView = { kind: 'workflow', name: 'cms/acme--delivery', owner: 'cms', own: true, version: '22.0.0', label: 'Software delivery', description: '', status: 'ready', active: true, writes: false, type: 'github-issues', agents: ['runner/github-issues-agent'], triggers };
        const state = await client.get();
        client.get.mockResolvedValue({ ...state, packages: [...state.packages, own], workflows: [{ id: 'delivery', name: 'Software delivery', engine: 'cms/acme--delivery', type: 'github-issues', package: 'cms/acme--delivery', agents: [{ id: 'delivery__analyst', label: 'Analyst' }], projects: [], active: true }] });
        Object.assign(client, { installed: vi.fn(async () => ({ installed: { 'workflow:cms/acme--delivery': [{ runner: { id: 'r1', name: 'Runner A' }, version: '22.0.0', manage: true }] }, unread: [] })) });
        render(<AgenticoSubagentsSettings />, { wrapper: wrap(backend) });
        const analyst = await waitFor(() => document.querySelector('[data-subagent="delivery__analyst"]')!.closest('tr')!);
        await waitFor(() => expect(analyst.querySelector('[data-installed-on="r1"]')?.textContent).toContain('v22.0.0'));
        // Read again with the rest (CR-079: after a move a workflow is in another package).
        expect((client as unknown as { installed: ReturnType<typeof vi.fn> }).installed).toHaveBeenCalledTimes(1);
    });

    it('the sheet of an agent of the app and of one of another app: the same sections, the same order', async () => {
        const { backend } = declared();
        const onOpenTool = vi.fn();
        render(<AgenticoSubagentsSettings onOpenTool={onOpenTool} />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Classifier'));
        const titles = (dialog: HTMLElement) => [...dialog.querySelectorAll('h4')].map((item) => item.textContent);
        const other = await screen.findByRole('dialog', { name: 'Classifier' });
        expect(titles(other)).toEqual(['Tools', 'Where the chat offers it', 'Command classify']);
        fireEvent.click(within(other).getByRole('button', { name: 'Cancel' }));
        fireEvent.click(screen.getByText('Analyst'));
        const own = await screen.findByRole('dialog', { name: 'Analyst' });
        expect(titles(own)).toEqual(['Recommended by the agent', 'Tools', 'Where the chat offers it', 'Command /delivery__analyst run']);
        expect((within(own).getByLabelText('Active') as HTMLInputElement).disabled).toBe(true);
        expect((within(own).getByLabelText('Active') as HTMLInputElement).checked).toBe(true);
        fireEvent.click(within(own).getByRole('button', { name: /Search the memory/ }));
        expect(onOpenTool).toHaveBeenCalledWith('cms/search_memory');
    });

    it('Tools: one row for a tool of the app that is a package too, its configuration in the same sheet; opened from an agent', async () => {
        const { backend, client } = declared();
        const onToolOpened = vi.fn();
        render(<AgenticoToolsSettings openTool="cms/read_sitemap" onToolOpened={onToolOpened} />, { wrapper: wrap(backend) });
        const dialog = await screen.findByRole('dialog', { name: 'Read sitemap' });
        await waitFor(() => expect(dialog.querySelector('[data-config="host"] input')).toBeTruthy());
        expect(onToolOpened).toHaveBeenCalled();
        expect(screen.getAllByText('read_sitemap', { selector: 'td code' })).toHaveLength(1);
        expect(document.querySelector('[data-package="cms/read_sitemap"]')).toBeNull();
        // Used by the workflow, not by the agent of its engine.
        expect(document.querySelector('[data-package="cms/search_memory"]')!.closest('tr')!.textContent).toContain('Software delivery, Content');
        fireEvent.change(dialog.querySelector('[data-config="host"] input')!, { target: { value: 'x.test' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(client.setToolConfig).toHaveBeenCalledWith('cms/read_sitemap', { host: 'x.test' }));
    });

    it('Workflows: one row each with its projects; its own switch and its own "Check now"; the engine only named', async () => {
        const { backend, client } = declared();
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        const row = (await screen.findByText('Software delivery')).closest('tr')!;
        expect(row.textContent).toContain('Analyst');
        expect(row.textContent).toContain('Shop');
        expect(screen.getByText('Content').closest('tr')!.textContent).toContain('No project uses it');
        expect(screen.queryByText('Engine on GitHub')).toBeNull();
        fireEvent.click(row);
        const dialog = await screen.findByRole('dialog', { name: 'Software delivery' });
        expect(dialog.textContent).toContain('Engine on GitHub v1.2.0');
        fireEvent.click(await within(dialog).findByRole('button', { name: 'Check now' }));
        await waitFor(() => expect(client.checkWorkflow).toHaveBeenCalledWith('delivery'));
        expect(client.workflow).toHaveBeenCalledWith('cms/engine', 'delivery');
        fireEvent.click(within(dialog).getByLabelText('Active'));
        fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(client.setWorkflow).toHaveBeenCalledWith('delivery', false, false));
        expect(client.setActive).not.toHaveBeenCalled();
    });

    it('CR-082: a link opens the sheet of the workflow it names; an id nobody sees here opens only the tab', async () => {
        const { backend } = declared();
        const opened = vi.fn();
        const { unmount } = render(<AgenticoWorkflowsSettings openWorkflow="delivery" onWorkflowOpened={opened} />, { wrapper: wrap(backend) });
        expect(await screen.findByRole('dialog', { name: 'Software delivery' })).toBeTruthy();
        expect(opened).toHaveBeenCalledTimes(1);
        unmount();
        const unknown = vi.fn();
        render(<AgenticoWorkflowsSettings openWorkflow="nobody" onWorkflowOpened={unknown} />, { wrapper: wrap(declared().backend) });
        await screen.findByText('Software delivery');
        await waitFor(() => expect(unknown).toHaveBeenCalledTimes(1));
        expect(screen.queryByRole('dialog')).toBeNull();
    });
});

describe('CR-078: the workflows on GitHub issues', () => {
    const own: PackageView = { kind: 'workflow', name: 'cms/acme--delivery', owner: 'cms', own: true, version: '1.0.0', label: 'Software delivery', description: '', status: 'ready', active: false, writes: false, type: 'github-issues', agents: ['runner/github-issues-agent'], triggers: [{ id: 'github', type: 'webhook' }, { id: 'manual', type: 'run' }] };
    const engine: PackageView = { ...own, name: 'cms/engine', label: 'Engine on GitHub', version: '1.2.0', active: true, type: undefined };
    const connection = (name: 'github' | 'memory', missing: string[]) => ({ name, fields: [], missing, complete: !missing.length });
    const found = (selector: string) => waitFor(() => {
        const element = document.querySelector(selector) as HTMLElement | null;
        expect(element).toBeTruthy();
        return element!;
    });
    const rowsOf = () => [...document.querySelectorAll('tbody tr')].map((row) => row.textContent ?? '');
    function moving(migration?: GitHubIssuesMigration) {
        const made = fakeBackend();
        const state: PackagesState = {
            packages: [engine, own], runner: { id: 'r1', name: 'Runner A' }, editable: true,
            workflows: [{ id: 'delivery', name: 'Software delivery', engine: 'cms/engine', package: 'cms/acme--delivery', agents: [], projects: [], active: true, moves: true }],
        };
        let issues: GitHubIssuesState = {
            reach: 'ok', runner: { id: 'r1', name: 'Runner A' }, connections: { github: connection('github', []), memory: connection('memory', ['url', 'key']) },
            webhook: { path: '/hooks/wh_1', url: 'https://runner.test/hooks/wh_1' }, events: { unrouted: 2, contract: 1, last: { repository: 'acme/old', reason: 'contract', at: '2026-12-18T10:00:00.000Z' } },
            toMove: [{ id: 'delivery', name: 'Software delivery' }], moved: false, ...(migration ? { migration } : {}),
        };
        const extra = {
            get: vi.fn(async () => state),
            githubIssues: vi.fn(async () => issues),
            rotateGitHubIssuesWebhook: vi.fn(async () => ({ state: issues, followed: { ok: true as const } })),
            migrateGitHubIssues: vi.fn(async (): Promise<GitHubIssuesMigration> => {
                const next: GitHubIssuesMigration = { status: 'done', startedAt: '', steps: MIGRATION_STEPS.map((step) => ({ step, status: step === 'webhook' ? 'skipped' : 'done', ...(step === 'webhook' ? { detail: 'https://runner.test/hooks/wh_1' } : {}) })) };
                issues = { ...issues, toMove: [], moved: true, migration: next };
                return next;
            }),
        };
        Object.assign(made.client, extra);
        return { backend: made.backend, client: made.client as typeof made.client & typeof extra };
    }

    it('the admin sees the connections as state, the address of the GitHub App, the events nobody took; moves step by step', async () => {
        const { backend, client } = moving();
        const installed = vi.fn(async () => ({ installed: {}, unread: [] }));
        Object.assign(client, { installed });
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        const panel = await found('[data-section="github-issues"]');
        await waitFor(() => expect(panel.querySelector('[data-connection="memory"]')?.textContent).toContain('Missing: url, key'));
        expect(panel.querySelector('[data-connection="github"]')!.textContent).toContain('Complete');
        expect(panel.textContent).toContain('https://runner.test/hooks/wh_1');
        expect(panel.querySelector('[data-section="github-issues-events"]')!.textContent).toContain('2 events from repositories whose workflow is off');
        expect(panel.textContent).toContain('acme/old');
        // Its own package is not a row of its own before the move.
        expect(screen.getAllByText('Software delivery').length).toBeGreaterThan(0);
        expect(rowsOf().length).toBe(1);
        // CR-082: Copy and New address on the line of the address, icons with their text as tooltip.
        const line = panel.querySelector('[data-section="github-issues-webhook"] code')!.parentElement!;
        for (const name of ['Copy', 'New address']) {
            const button = within(line).getByRole('button', { name });
            expect(button.getAttribute('title')).toBe(name);
            expect(button.textContent?.trim()).toBe('');
        }
        fireEvent.click(within(panel).getByRole('button', { name: 'New address' }));
        await waitFor(() => expect(client.rotateGitHubIssuesWebhook).toHaveBeenCalled());
        expect(await within(panel).findByText(/the source of the events now sends them there/)).toBeTruthy();
        fireEvent.click(within(panel).getAllByRole('button', { name: 'Move to the workflows on GitHub issues' })[0]);
        await waitFor(() => expect(client.migrateGitHubIssues).toHaveBeenCalled());
        await waitFor(() => expect(panel.querySelector('[data-migration="done"]')).toBeTruthy());
        // CR-079: the workflows and where they are installed read again, without reloading the page.
        await waitFor(() => expect(installed).toHaveBeenCalledTimes(2));
        expect(panel.querySelector('[data-step="webhook"]')!.textContent).toContain('put this address in its settings');
        expect(panel.textContent).toContain('moved to the workflows on GitHub issues');
    });

    it('a member does not see it; a move that stopped says which step and how to go back', async () => {
        const failed: GitHubIssuesMigration = { status: 'failed', startedAt: '', steps: MIGRATION_STEPS.map((step) => ({ step, status: step === 'prepare' ? 'done' : step === 'stop' ? 'failed' : 'pending', ...(step === 'stop' ? { detail: 'runs-still-going' } : {}) })) };
        const { backend } = moving(failed);
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        const stop = await found('[data-step="stop"]');
        expect(stop.dataset.status).toBe('failed');
        expect(stop.textContent).toContain('runs-still-going');
        expect(document.querySelector('[data-section="github-issues"]')!.textContent).toContain('switching the engine on again goes back');
        cleanup();
        const member = moving();
        member.client.get.mockResolvedValue({ ...(await member.client.get()), editable: false });
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(member.backend) });
        await screen.findAllByText('Software delivery');
        expect(document.querySelector('[data-section="github-issues"]')).toBeNull();
        expect(member.client.githubIssues).not.toHaveBeenCalled();
    });

    it('CR-083: a move over before the panel opened is one line, its steps behind Details', async () => {
        const done: GitHubIssuesMigration = { status: 'done', startedAt: '2026-12-21T09:00:00.000Z', endedAt: '2026-12-21T09:05:00.000Z', steps: MIGRATION_STEPS.map((step) => ({ step, status: 'done' })) };
        const { backend, client } = moving(done);
        const base = await client.githubIssues();
        client.githubIssues.mockResolvedValue({ ...base, toMove: [], moved: true });
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        const line = await found('[data-section="github-issues-move"][data-folded]');
        expect(line.textContent).toContain('Moved to the workflows on GitHub issues on');
        expect(document.querySelector('[data-migration]')).toBeNull();
        fireEvent.click(within(line).getByRole('button', { name: 'Details' }));
        await found('[data-migration="done"]');
        expect(document.querySelector('[data-folded]')).toBeNull();
    });

    it('CR-083: Seen hides the events nobody took until new ones come; a count from zero again brings it back', async () => {
        const { backend, client } = moving();
        const base = await client.githubIssues();
        const last = { repository: 'acme/off', reason: 'unrouted' as const, at: '2026-12-21T10:00:00.000Z' };
        let now: GitHubIssuesState = { ...base, events: { unrouted: 2, contract: 0, last } };
        client.githubIssues.mockImplementation(async () => now);
        const seeGitHubIssuesEvents = vi.fn(async () => (now = { ...now, eventsSeen: { unrouted: 2, at: '2026-12-21T11:00:00.000Z' } }));
        Object.assign(client, { seeGitHubIssuesEvents });
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        const panel = await found('[data-section="github-issues"]');
        const warning = await waitFor(() => panel.querySelector('[data-section="github-issues-events"]')!);
        expect(warning.textContent).toContain('2 events from repositories whose workflow is off');
        expect(warning.textContent).toContain('acme/off');
        fireEvent.click(within(warning as HTMLElement).getByRole('button', { name: 'Seen' }));
        await waitFor(() => expect(seeGitHubIssuesEvents).toHaveBeenCalled());
        await waitFor(() => expect(panel.querySelector('[data-section="github-issues-events"]')).toBeNull());
        cleanup();
        // Three more: only those.
        now = { ...now, events: { unrouted: 5, contract: 0, last } };
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        const more = await found('[data-section="github-issues-events"]');
        expect(more.textContent).toContain('3 new events');
        cleanup();
        // The runner counts from zero again: its first event is new.
        now = { ...now, events: { unrouted: 1, contract: 0, last } };
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        expect((await found('[data-section="github-issues-events"]')).textContent).toContain('1 new events');
    });

    it('CR-079: the warning of the contract says what to do and on which repositories, and goes once they are put right', async () => {
        const { backend, client } = moving();
        const base = await client.githubIssues();
        client.githubIssues.mockResolvedValue({ ...base, events: { unrouted: 0, contract: 5, last: { repository: 'acme/old', reason: 'contract', at: '2026-12-18T10:00:00.000Z' } }, repositoriesToUpdate: ['acme/old', 'acme/older'] });
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        const panel = await found('[data-section="github-issues"]');
        const line = await waitFor(() => panel.querySelector('[data-contract-repositories]')!);
        expect(line.textContent).toBe('These repositories name a version of the contract the runner does not know, and their events are not taken: acme/old, acme/older. Reinstall the workflow on each from its app.');
        cleanup();
        // Put right: the count since the runner started stays, the warning goes.
        client.githubIssues.mockResolvedValue({ ...base, events: { unrouted: 0, contract: 5, last: { repository: 'acme/old', reason: 'contract', at: '2026-12-18T10:00:00.000Z' } }, repositoriesToUpdate: [] });
        render(<AgenticoWorkflowsSettings />, { wrapper: wrap(backend) });
        const again = await found('[data-section="github-issues"]');
        await waitFor(() => expect(again.querySelector('[data-connection="github"]')).toBeTruthy());
        expect(again.querySelector('[data-section="github-issues-events"]')).toBeNull();
    });
});
