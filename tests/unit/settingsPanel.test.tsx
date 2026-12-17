import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { Agentico, AgenticoProvider, AgenticoSettingsModal, createAgenticoBackend, registerSubagents, useAgenticoSettings, type AgentSpec, type AgenticoPanelTab, type SubagentManifest } from '../../src';
import { z } from 'zod';
import { createAgenticoServer, memoryStores, type AgenticoIdentity } from '../../src/server';

// CR-037: the panel in groups — Overview, Activity and To review on top, the Workspace with the budget of each project
// and the currency of the organization, the App — opened on a tab by the app; on a real server of Agentico in memory.

const classifier: AgentSpec = {
    id: 'leadClassifier',
    label: 'Lead classifier',
    version: '1',
    commands: [{
        name: 'run',
        summary: 'Classifies',
        instruction: 'Classify.',
        inputSchema: { type: 'object', properties: { text: { type: 'string' } } },
        outputSchema: { type: 'object', required: ['kind'], properties: { kind: { type: 'string' } } },
    }],
    defaults: { model: 'p/light', threshold: 0.8, retries: 0 },
};

const ADMIN: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app: 'crm', organization: 'acme', project: 'crm' };
const MEMBER: AgenticoIdentity = { user: { id: 'ana' }, role: 'member', app: 'crm', organization: 'acme', project: 'crm' };
const APP: AgenticoIdentity = { user: { id: 'app' }, role: 'platform', app: 'crm', organization: 'acme', project: 'crm' };
const HIDDEN = ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] as const;

async function setup(viewer: AgenticoIdentity) {
    let who: AgenticoIdentity = APP;
    const server = createAgenticoServer({
        identity: async () => who,
        ...memoryStores(),
        platformName: 'Test',
        basePath: '/api/agentico',
        naming: 'organization',
        projects: async () => [{ id: 'crm', name: 'CRM' }],
        agents: {
            code: [{ spec: classifier }],
            model: async () => ({ output: { confidence: 0.95, reason: 'a quote', result: { kind: 'lead' } }, inputTokens: 1000, outputTokens: 1000, paidBy: { provider: 'p', kind: 'key' } }),
            activity: { pricing: { models: { light: { input: 1, output: 1 } } } },
        },
    });
    const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => server.handle(new Request(input, init))) as typeof fetch;
    // Two runs of a trigger: $0.002 each.
    for (const text of ['a quote', 'another quote']) {
        await fetchImpl('https://host.test/api/agentico/agents/leadClassifier/run', { method: 'POST', body: JSON.stringify({ input: { text }, caller: { kind: 'trigger', id: 'mail' } }) });
    }
    who = viewer;
    const backend = createAgenticoBackend({ baseUrl: 'https://host.test/api/agentico', fetch: fetchImpl });
    return { backend, as: (identity: AgenticoIdentity) => { who = identity; } };
}

function Open({ tab }: { tab?: AgenticoPanelTab }) {
    const { open } = useAgenticoSettings();
    return <><button type="button" onClick={() => open(tab)}>open</button><AgenticoSettingsModal /></>;
}

function renderPanel(backend: ReturnType<typeof createAgenticoBackend>, tab?: AgenticoPanelTab) {
    return render(
        <MemoryRouter>
            <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
                <I18nProvider><AgenticoProvider settings={{ backend, hidden: [...HIDDEN] }}><Open {...(tab ? { tab } : {})} /></AgenticoProvider></I18nProvider>
            </DataProvider>
        </MemoryRouter>,
    );
}

const tabNamed = (dialog: HTMLElement, name: string) => within(dialog).getByRole('tab', { name });
const tabNames = (dialog: HTMLElement) => within(dialog).getAllByRole('tab').map((tab) => tab.textContent);

afterEach(() => { window.location.hash = ''; });

describe('the panel in groups (CR-037)', () => {
    it('an admin sees Overview, Activity and To review on top, then the Workspace of the organization with Projects (CR-047: no Budgets)', async () => {
        const { backend } = await setup(ADMIN);
        renderPanel(backend);
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'Overview')).toBeInTheDocument());
        const names = tabNames(dialog);
        expect(names.slice(0, 3)).toEqual(['Overview', 'Activity', 'To review']);
        expect(names).toEqual(expect.arrayContaining(['Connections', 'Projects']));
        expect(names).not.toContain('Budgets and alerts');
        expect(names.indexOf('Projects')).toBeGreaterThan(names.indexOf('Connections'));
        expect(within(dialog).getByText('Workspace · acme')).toBeInTheDocument();
        expect(tabNamed(dialog, 'Overview')).toHaveAttribute('aria-selected', 'true');
    });

    it('as the prototype (CR-039): titled Agentico with where the person works, an icon per tab, the projects in the overview', async () => {
        const { backend } = await setup(ADMIN);
        renderPanel(backend);
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'Overview')).toBeInTheDocument());
        expect(within(dialog).getByRole('heading', { name: 'Agentico' })).toBeInTheDocument();
        expect(await within(dialog).findByText('acme · project CRM')).toBeInTheDocument();
        for (const tab of within(dialog).getAllByRole('tab')) expect(tab.querySelector('svg')).not.toBeNull();
        // The table of the projects: the one the person works in is "here".
        const row = (await within(dialog).findByRole('cell', { name: /CRM/ })).closest('tr')!;
        expect(within(row).getByText('here')).toBeInTheDocument();
    });

    it('Guidelines (CR-063, CR-072): an admin sees them from To review, with the proposals to decide; a member does not', async () => {
        const { backend, as } = await setup(ADMIN);
        await backend.activity!.propose('leadClassifier', ['Quotes are leads.'], 'Many quotes were missed.');
        // A link to the guidelines: To review, on them.
        const view = renderPanel(backend, 'guidelines');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'To review')).toHaveAttribute('aria-selected', 'true'));
        expect(tabNames(dialog)).not.toContain('Guidelines');
        expect(await within(dialog).findByText('Many quotes were missed.')).toBeInTheDocument();
        expect(within(dialog).getByText('Quotes are leads.')).toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Approve' }));
        await waitFor(async () => expect((await backend.activity!.guidelines('leadClassifier')).guidelines?.lines).toEqual(['Quotes are leads.']));
        // Back to the queue, where a button opens them again.
        fireEvent.click(within(dialog).getByRole('button', { name: 'To review' }));
        fireEvent.click(await within(dialog).findByRole('button', { name: /^Guidelines/ }));
        expect(await within(dialog).findByText('Quotes are leads.')).toBeInTheDocument();
        view.unmount();

        as(MEMBER);
        renderPanel(backend);
        fireEvent.click(screen.getByText('open'));
        const mine = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(mine, 'My activity')).toBeInTheDocument());
        expect(tabNames(mine)).not.toContain('Guidelines');
    });

    it('a member sees only their activity, without To review, Projects, Budgets or Memory', async () => {
        const { backend } = await setup(MEMBER);
        renderPanel(backend);
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'My activity')).toBeInTheDocument());
        const names = tabNames(dialog);
        for (const hidden of ['To review', 'Projects', 'Memory']) expect(names).not.toContain(hidden);
    });

    it('the app opens the panel on a tab, by a call or by a link #agentico/<tab>', async () => {
        const { backend } = await setup(ADMIN);
        const view = renderPanel(backend, 'activity');
        fireEvent.click(screen.getByText('open'));
        let dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'Activity')).toHaveAttribute('aria-selected', 'true'));
        view.unmount();

        window.location.hash = '#agentico/projects';
        renderPanel(backend);
        dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'Projects')).toHaveAttribute('aria-selected', 'true'));
        expect(await within(dialog).findByText('acme/crm')).toBeInTheDocument();
        expect(window.location.hash).toBe('');
    });

    it('Projects (CR-047): the table as the prototype, and the window of a project writes its budget in the currency of the organization', async () => {
        const { backend } = await setup(ADMIN);
        await backend.activity!.budgets.set({ currency: { code: 'EUR', perUsd: 0.5 } });
        renderPanel(backend, 'projects');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        const row = (await within(dialog).findByText('acme/crm')).closest('tr')!;
        expect(within(row).getByText('CRM')).toBeInTheDocument();
        // CR-074: where it works is of the organization, on its card: no runner given yet.
        expect(within(row).queryByText('To choose')).toBeNull();
        expect(within(dialog).getAllByText('To choose')).toHaveLength(2);
        expect(within(row).getByText('acme:crm')).toBeInTheDocument();
        expect(within(row).getByText('none read-only')).toBeInTheDocument();
        expect(within(row).getByText('€0.002')).toBeInTheDocument();
        expect(within(row).getByText('No budget')).toBeInTheDocument();
        await waitFor(() => expect(within(row).getByText('2 runs')).toBeInTheDocument());
        expect(within(row).getByText('nothing to review')).toBeInTheDocument();

        fireEvent.click(within(row).getByText('CRM'));
        const editor = await screen.findByRole('dialog', { name: 'CRM' });
        expect(within(editor).queryByRole('button', { name: /Cloud/, pressed: false })).toBeNull();
        fireEvent.change(within(editor).getByLabelText(/Monthly budget \(EUR\)/), { target: { value: '10' } });
        expect(within(editor).getByText('This month €0.002 of €10.00')).toBeInTheDocument();
        await act(async () => { fireEvent.click(within(editor).getByRole('button', { name: 'Save' })); });

        await waitFor(async () => expect((await backend.activity!.budgets.get()).budgets).toMatchObject({ projects: { 'acme/crm': 20 }, currency: { code: 'EUR', perUsd: 0.5 } }));
        expect(await within(dialog).findByText('of €10.00')).toBeInTheDocument();
    });

    it('CR-074: the card of the organization opens where it works; the Cloud is offered to the chats only', async () => {
        const { backend, as } = await setup(ADMIN);
        renderPanel(backend, 'projects');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(await within(dialog).findByRole('button', { name: 'acme' }));
        const editor = await screen.findByRole('dialog', { name: 'acme' });
        const background = within(editor).getByRole('region', { name: 'Background work' });
        const chats = within(editor).getByRole('region', { name: 'Chats' });
        expect(within(background).queryByRole('button', { name: /Cloud/ })).toBeNull();
        expect(within(chats).getByRole('button', { name: /Same as the background/, pressed: true })).toBeInTheDocument();
        fireEvent.click(within(chats).getByRole('button', { name: /^Cloud/ }));
        expect(within(chats).getByText(/paid by use/)).toBeInTheDocument();
        await act(async () => { fireEvent.click(within(editor).getByRole('button', { name: 'Save' })); });
        await waitFor(async () => expect((await backend.organization!.get()).chat).toMatchObject({ where: 'cloud', chosen: true }));
        await waitFor(() => expect(within(dialog).getAllByText('To choose')).toHaveLength(1));
        as(MEMBER);
        await expect(backend.organization!.set({ chat: { where: null } })).rejects.toMatchObject({ status: 403 });
    });

    it('Projects (CR-047): each model row says where its model comes from; "Back to the default" keeps the rest of the row', async () => {
        const { backend } = await setup(ADMIN);
        await backend.activity!.models!.set('acme/crm', { agents: { leadClassifier: { model: 'p/heavy', effort: 'high', threshold: 0.9 } } });
        renderPanel(backend, 'projects');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(await within(dialog).findByText('acme/crm'));
        const editor = await screen.findByRole('dialog', { name: 'CRM' });
        const agent = await waitFor(() => {
            const found = editor.querySelector('[data-model-row="leadClassifier"]') as HTMLElement | null;
            if (!found) throw new Error('no row');
            return found;
        });
        const chat = editor.querySelector('[data-model-row="chat"]') as HTMLElement;
        expect(within(chat).getByText('Agentico chat')).toBeInTheDocument();
        expect(within(agent).getByText('Lead classifier')).toBeInTheDocument();
        expect(within(agent).getByText('chosen by the project')).toBeInTheDocument();
        fireEvent.click(within(agent).getByRole('button', { name: 'Back to the default' }));
        // CR-070: the agent's default has no effort: the end of the chain, said under the row.
        expect(within(agent).getByText("the agent's default · effort: medium, when no one says")).toBeInTheDocument();
        expect(within(agent).queryByText(/Default/)).toBeNull();
        await act(async () => { fireEvent.click(within(editor).getByRole('button', { name: 'Save' })); });
        await waitFor(async () => expect(await backend.activity!.models!.get('acme/crm')).toEqual({ agents: { leadClassifier: { threshold: 0.9 } } }));
        // The budget, untouched, is not written.
        expect((await backend.activity!.budgets.get()).budgets.projects?.['acme/crm']).toBeUndefined();
    });

    it('Projects (CR-071): a subagent the app recommends a model for has it as the default of the agent', async () => {
        const manifest = (id: string, defaults?: SubagentManifest['defaults']): SubagentManifest => ({
            id, label: id === 'writer' ? 'Writer' : 'Reader', icon: 'bot', description: id, indexPath: `/${id}`, destinationIds: [],
            commands: [{ name: 'run', summary: id, inputSchema: z.object({}), outputSchema: z.object({}), describeOutput: () => id }],
            definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
            toParams: (input) => input,
            ...(defaults ? { defaults } : {}),
        });
        registerSubagents([manifest('writer', { model: 'opencode-go::deepseek-v4-flash', effort: 'high' }), manifest('reader')]);
        try {
            const { backend } = await setup(ADMIN);
            renderPanel(backend, 'projects');
            fireEvent.click(screen.getByText('open'));
            const dialog = await screen.findByRole('dialog');
            fireEvent.click(await within(dialog).findByText('acme/crm'));
            const editor = await screen.findByRole('dialog', { name: 'CRM' });
            const row = (id: string) => waitFor(() => {
                const found = editor.querySelector(`[data-model-row="${id}"]`) as HTMLElement | null;
                if (!found) throw new Error('no row');
                return found;
            });
            const writer = await row('writer');
            expect(within(writer).getByText("the agent's default")).toBeInTheDocument();
            expect(within(writer).getByText('deepseek-v4-flash · High')).toBeInTheDocument();
            // Without a recommendation: where the project runs, as before.
            expect(within(await row('reader')).queryByText("the agent's default")).toBeNull();
        } finally {
            registerSubagents([]);
        }
    });

    it('Projects (CR-047): the models the project chose reach every person of it in /me (the harness applies them)', async () => {
        const { backend, as } = await setup(ADMIN);
        await backend.activity!.models!.set('acme/crm', { chat: { model: 'claude-code::opus', effort: 'high' }, agents: { writer: { effort: 'low' } } });
        as(MEMBER);
        expect((await backend.me()).models).toEqual({ chat: { model: 'claude-code::opus', effort: 'high' }, agents: { writer: { effort: 'low' } } });
    });

    it('Projects (CR-047): a budget that is not an amount saves nothing', async () => {
        const { backend } = await setup(ADMIN);
        renderPanel(backend, 'projects');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(await within(dialog).findByText('acme/crm'));
        const editor = await screen.findByRole('dialog', { name: 'CRM' });
        fireEvent.change(within(editor).getByLabelText(/Monthly budget \(USD\)/), { target: { value: '-1' } });
        await act(async () => { fireEvent.click(within(editor).getByRole('button', { name: 'Save' })); });
        expect(await within(editor).findByRole('alert')).toBeInTheDocument();
        expect((await backend.activity!.budgets.get()).budgets.projects?.['acme/crm']).toBeUndefined();
    });

    it('Projects (CR-047): an admin sets the currency of the organization above the table; the budgets keep it', async () => {
        const { backend } = await setup(ADMIN);
        await backend.activity!.budgets.set({ projects: { 'acme/crm': 0.008 } });
        renderPanel(backend, 'projects');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(await within(dialog).findByRole('button', { name: 'Currency' }));
        const editor = await screen.findByRole('dialog', { name: 'Currency' });
        fireEvent.change(within(editor).getByLabelText('Currency code'), { target: { value: 'eur' } });
        fireEvent.change(within(editor).getByLabelText('Value of 1 USD'), { target: { value: '0,5' } });
        await act(async () => { fireEvent.click(within(editor).getByRole('button', { name: 'Save' })); });

        expect(await within(dialog).findByText('Shown in EUR: 1 USD = 0.5 EUR')).toBeInTheDocument();
        expect((await backend.activity!.budgets.get()).budgets).toMatchObject({ projects: { 'acme/crm': 0.008 }, currency: { code: 'EUR', perUsd: 0.5 } });
    });

    it('Chat as the prototype: an admin turns a subagent off for the workspace; Save is on only once something changed', async () => {
        const manifest = (id: string): SubagentManifest => ({
            id, label: id === 'writer' ? 'Writer' : 'Reader', icon: 'bot', description: id, indexPath: `/${id}`, destinationIds: [],
            commands: [{ name: 'run', summary: id, inputSchema: z.object({}), outputSchema: z.object({}), describeOutput: () => id }],
            definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
            toParams: (input) => input,
        });
        registerSubagents([manifest('writer'), manifest('reader')]);
        try {
            const { backend } = await setup(ADMIN);
            renderPanel(backend, 'chats');
            fireEvent.click(screen.getByText('open'));
            const dialog = await screen.findByRole('dialog');
            expect(await within(dialog).findByText('2 of 2 offered')).toBeInTheDocument();
            const save = within(dialog).getByRole('button', { name: 'Save' });
            expect(save).toBeDisabled();
            fireEvent.click(within(dialog).getByLabelText('Writer in chat'));
            expect(await within(dialog).findByText('1 of 2 offered')).toBeInTheDocument();
            await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });
            await waitFor(async () => expect(await backend.chatAgents!.get()).toEqual(['writer']));
            await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled());
            // "All" turns them all on again.
            fireEvent.click(within(dialog).getByLabelText('All the subagents in chat'));
            expect(await within(dialog).findByText('2 of 2 offered')).toBeInTheDocument();
        } finally {
            registerSubagents([]);
        }
    });

    it('a link #agentico/<tab> opens the settings with the chat of Agentico closed', async () => {
        const { backend } = await setup(ADMIN);
        window.location.hash = '#agentico/projects';
        render(
            <MemoryRouter>
                <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
                    <I18nProvider><AgenticoProvider settings={{ backend, hidden: [...HIDDEN] }}><Agentico /></AgenticoProvider></I18nProvider>
                </DataProvider>
            </MemoryRouter>,
        );
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'Projects')).toHaveAttribute('aria-selected', 'true'));
    });
});

describe('the currency of the organization on the server (CR-037)', () => {
    it('the platform working in an organization sees its spend, budget and currency in the overview', async () => {
        const { backend, as } = await setup(ADMIN);
        await backend.activity!.budgets.set({ projects: { 'acme/crm': 0.008 }, currency: { code: 'EUR', perUsd: 0.5 } });
        as(APP);
        const overview = await backend.activity!.overview();
        expect(overview.spend?.spend.total).toBeCloseTo(0.004);
        expect(overview.spend?.budgets.projects).toEqual({ 'acme/crm': 0.008 });
        expect(overview.currency).toEqual({ code: 'EUR', perUsd: 0.5 });
    });

    it('is checked, kept with the budgets, given to every viewer in the overview; USD is no currency', async () => {
        const { backend, as } = await setup(ADMIN);
        await expect(backend.activity!.budgets.set({ currency: { code: 'euro', perUsd: 0.9 } })).rejects.toThrow();
        await expect(backend.activity!.budgets.set({ currency: { code: 'EUR', perUsd: 0 } })).rejects.toThrow();
        await backend.activity!.budgets.set({ currency: { code: 'EUR', perUsd: 0.9 } });
        as(MEMBER);
        expect((await backend.activity!.overview()).currency).toEqual({ code: 'EUR', perUsd: 0.9 });
        as(ADMIN);
        await backend.activity!.budgets.set({ currency: { code: 'USD', perUsd: 1 } });
        expect((await backend.activity!.budgets.get()).budgets.currency).toBeUndefined();
    });
});
