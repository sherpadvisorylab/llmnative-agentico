import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { Agentico, AgenticoProvider, AgenticoSettingsModal, createAgenticoBackend, useAgenticoSettings, type AgentSpec, type AgenticoPanelTab } from '../../src';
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
    it('an admin sees Overview, Activity and To review on top, then the Workspace of the organization with Projects and Budgets', async () => {
        const { backend } = await setup(ADMIN);
        renderPanel(backend);
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'Overview')).toBeInTheDocument());
        const names = tabNames(dialog);
        expect(names.slice(0, 3)).toEqual(['Overview', 'Activity', 'To review']);
        expect(names).toEqual(expect.arrayContaining(['Connections', 'Projects', 'Budgets and alerts']));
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

    it('a member sees only their activity, without To review, Projects, Budgets or Memory', async () => {
        const { backend } = await setup(MEMBER);
        renderPanel(backend);
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'My activity')).toBeInTheDocument());
        const names = tabNames(dialog);
        for (const hidden of ['To review', 'Projects', 'Budgets and alerts', 'Memory']) expect(names).not.toContain(hidden);
    });

    it('the app opens the panel on a tab, by a call or by a link #agentico/<tab>', async () => {
        const { backend } = await setup(ADMIN);
        const view = renderPanel(backend, 'activity');
        fireEvent.click(screen.getByText('open'));
        let dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'Activity')).toHaveAttribute('aria-selected', 'true'));
        view.unmount();

        window.location.hash = '#agentico/budgets';
        renderPanel(backend);
        dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(tabNamed(dialog, 'Budgets and alerts')).toHaveAttribute('aria-selected', 'true'));
        expect(await within(dialog).findByText('Spend this month')).toBeInTheDocument();
        expect(window.location.hash).toBe('');
    });

    it('Projects: the spend of each project on its budget, in the currency of the organization; a budget written in it is kept in USD', async () => {
        const { backend } = await setup(ADMIN);
        await backend.activity!.budgets.set({ currency: { code: 'EUR', perUsd: 0.5 } });
        renderPanel(backend, 'projects');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        expect(await within(dialog).findByText('€0.002 this month')).toBeInTheDocument();
        expect(within(dialog).getByText('CRM')).toBeInTheDocument();

        // CR-041: a click on the row opens the project, its budget and its models in one window.
        fireEvent.click(within(dialog).getByRole('cell', { name: 'CRM' }));
        const editor = await screen.findByRole('dialog', { name: 'Project · CRM' });
        await waitFor(() => expect(editor.querySelector('[data-section="models"]')).not.toBeNull());
        fireEvent.change(within(editor).getByLabelText('Budget of the month (EUR)'), { target: { value: '10' } });
        await act(async () => { fireEvent.click(within(editor).getByRole('button', { name: 'Save' })); });

        await waitFor(async () => expect((await backend.activity!.budgets.get()).budgets).toMatchObject({ projects: { 'acme/crm': 20 }, currency: { code: 'EUR', perUsd: 0.5 } }));
        expect(await within(dialog).findByText('€0.002 of €10.00')).toBeInTheDocument();
    });

    it('Projects: the models of a project (CR-038) — each agent from its card, with the origin; a threshold saved is of the project', async () => {
        const { backend } = await setup(ADMIN);
        renderPanel(backend, 'projects');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        // CR-041: a click on the row opens the project.
        fireEvent.click(await within(dialog).findByRole('cell', { name: 'CRM' }));
        const editor = await screen.findByRole('dialog', { name: 'Project · CRM' });
        expect(within(editor).getByText('Models of the chat and the agents')).toBeInTheDocument();
        const row = await waitFor(() => {
            const found = editor.querySelector('[data-agent="leadClassifier"]') as HTMLElement | null;
            if (!found) throw new Error('no row');
            return found;
        });
        expect(within(row).getByText('Lead classifier')).toBeInTheDocument();
        expect(within(row).getByText('From the card')).toBeInTheDocument();
        expect(within(row).getByText('From the card: p/light')).toBeInTheDocument();
        expect(within(editor.querySelector('[data-agent="__chat"]') as HTMLElement).getByText('Chat')).toBeInTheDocument();

        fireEvent.change(within(row).getByLabelText('Confidence threshold (0–1)'), { target: { value: '0,9' } });
        fireEvent.change(within(row).getByLabelText('Retries'), { target: { value: '2' } });
        expect(within(row).getByText('Of the project')).toBeInTheDocument();
        await act(async () => { fireEvent.click(within(editor).getByRole('button', { name: 'Save' })); });
        await waitFor(async () => expect(await backend.activity!.models!.get('acme/crm')).toEqual({ agents: { leadClassifier: { threshold: 0.9, retries: 2 } } }));
        // The budget, untouched, is not written.
        expect((await backend.activity!.budgets.get()).budgets.projects?.['acme/crm']).toBeUndefined();
    });

    it('Projects: a budget that is not a number saves nothing, neither the budget nor the models (CR-041)', async () => {
        const { backend } = await setup(ADMIN);
        renderPanel(backend, 'projects');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(await within(dialog).findByRole('cell', { name: 'CRM' }));
        const editor = await screen.findByRole('dialog', { name: 'Project · CRM' });
        const row = await waitFor(() => {
            const found = editor.querySelector('[data-agent="leadClassifier"]') as HTMLElement | null;
            if (!found) throw new Error('no row');
            return found;
        });
        fireEvent.change(within(row).getByLabelText('Retries'), { target: { value: '3' } });
        fireEvent.change(within(editor).getByLabelText('Budget of the month (USD)'), { target: { value: '-1' } });
        await act(async () => { fireEvent.click(within(editor).getByRole('button', { name: 'Save' })); });
        expect(await within(editor).findByRole('alert')).toBeInTheDocument();
        expect(await backend.activity!.models!.get('acme/crm')).toEqual({});
        expect((await backend.activity!.budgets.get()).budgets.projects?.['acme/crm']).toBeUndefined();
    });

    it('Budgets and alerts: an admin sets the currency of the organization; the amounts are shown in it and the budgets keep it', async () => {
        const { backend } = await setup(ADMIN);
        await backend.activity!.budgets.set({ projects: { 'acme/crm': 0.008 } });
        renderPanel(backend, 'budgets');
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        fireEvent.click(await within(dialog).findByRole('button', { name: 'Currency' }));
        const editor = await screen.findByRole('dialog', { name: 'Currency' });
        fireEvent.change(within(editor).getByLabelText('Currency code'), { target: { value: 'eur' } });
        fireEvent.change(within(editor).getByLabelText('Value of 1 USD'), { target: { value: '0,5' } });
        await act(async () => { fireEvent.click(within(editor).getByRole('button', { name: 'Save' })); });

        expect(await within(dialog).findByText('Currency saved.')).toBeInTheDocument();
        expect(within(dialog).getByText('€0.002', { selector: 'p' })).toBeInTheDocument();
        expect(within(dialog).getByText('Shown in EUR: 1 USD = 0.5 EUR')).toBeInTheDocument();
        expect((await backend.activity!.budgets.get()).budgets).toMatchObject({ projects: { 'acme/crm': 0.008 }, currency: { code: 'EUR', perUsd: 0.5 } });
    });
});

describe('the panel from the app (CR-037)', () => {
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
