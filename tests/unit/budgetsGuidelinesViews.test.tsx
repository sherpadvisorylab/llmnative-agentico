import React from 'react';
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoBudgets, AgenticoGuidelines, AgenticoOverview, createAgenticoBackend, type AgentSpec } from '../../src';
import { createAgenticoServer, memoryStores, type AgenticoIdentity } from '../../src/server';

// CR-036: the views Budgets (with the alerts) and Guidelines (with the proposals and the Reviewer), on a real server of
// Agentico in memory.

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
const APP: AgenticoIdentity = { user: { id: 'app' }, role: 'platform', app: 'crm', organization: 'acme', project: 'crm' };

async function setup() {
    const stores = memoryStores();
    let who: AgenticoIdentity = APP;
    const server = createAgenticoServer({
        identity: async () => who,
        ...stores,
        platformName: 'Test',
        basePath: '/api/agentico',
        naming: 'organization',
        agents: {
            code: [{ spec: classifier }],
            model: async () => ({ output: { confidence: 0.95, reason: 'a quote', result: { kind: 'lead' } }, inputTokens: 1000, outputTokens: 1000, paidBy: { provider: 'p', kind: 'key' } }),
            activity: { pricing: { models: { light: { input: 1, output: 1 } } } },
        },
    });
    const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => server.handle(new Request(input, init))) as typeof fetch;
    const backend = createAgenticoBackend({ baseUrl: 'https://host.test/api/agentico', fetch: fetchImpl });
    // Two runs of a trigger: $0.002 each.
    for (const text of ['a quote', 'another quote']) {
        await fetchImpl('https://host.test/api/agentico/agents/leadClassifier/run', { method: 'POST', body: JSON.stringify({ input: { text }, caller: { kind: 'trigger', id: 'mail' } }) });
    }
    who = ADMIN;
    return { backend, fetchImpl, as: (identity: AgenticoIdentity) => { who = identity; } };
}

const wrap = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
        <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
            <I18nProvider>{children}</I18nProvider>
        </DataProvider>
    </MemoryRouter>
);

describe('the views of the budgets and of the guidelines', () => {
    it('Budgets shows the spend of the month by project and key, and an admin sets the budget of a project', async () => {
        const { backend } = await setup();
        render(<AgenticoBudgets backend={backend} locale="en" agents={['leadClassifier']} />, { wrapper: wrap });
        expect(await screen.findByText('$0.004', { selector: 'p' })).toBeInTheDocument();
        expect(screen.getByText('acme/crm')).toBeInTheDocument();
        expect(screen.getByText('p')).toBeInTheDocument();
        expect(screen.getAllByText('no limit')).toHaveLength(2);
        expect(screen.getByText('(default)')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Edit'));
        const dialog = await screen.findByRole('dialog', { name: 'Budgets and limits' });
        fireEvent.change(within(dialog).getByLabelText('acme/crm'), { target: { value: '0.005' } });
        fireEvent.change(within(dialog).getByLabelText('Alert thresholds'), { target: { value: '75, 100' } });
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });

        expect(await screen.findByText('Budgets saved.')).toBeInTheDocument();
        expect(await backend.activity!.budgets.get()).toMatchObject({ budgets: { projects: { 'acme/crm': 0.005 }, thresholds: [75, 100] } });
        expect(screen.getByText('$0.005')).toBeInTheDocument();
        expect(screen.getByText('80%')).toBeInTheDocument();
        expect(screen.getByText('75%, 100%')).toBeInTheDocument();
    });

    it('Budgets in another currency: shown and written in it, kept in USD; a field left as it was keeps its amount', async () => {
        const { backend } = await setup();
        await backend.activity!.budgets.set({ projects: { 'acme/crm': 0.003 }, keys: { p: 0.007 } });
        render(<AgenticoBudgets backend={backend} locale="en" currency={{ code: 'EUR', perUsd: 0.5 }} />, { wrapper: wrap });
        expect(await screen.findByText('€0.002', { selector: 'p' })).toBeInTheDocument();
        expect(screen.getByText('€0.0015')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Edit'));
        const dialog = await screen.findByRole('dialog', { name: 'Budgets and limits' });
        expect(within(dialog).getByText('Budget per project (EUR)')).toBeInTheDocument();
        fireEvent.change(within(dialog).getByLabelText('acme/crm'), { target: { value: '10' } });
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });

        expect(await screen.findByText('Budgets saved.')).toBeInTheDocument();
        expect((await backend.activity!.budgets.get()).budgets).toMatchObject({ projects: { 'acme/crm': 20 }, keys: { p: 0.007 } });
        expect(screen.getByText('€10.00')).toBeInTheDocument();
    });

    it('Budgets refuses a value that is not an amount, and saves nothing', async () => {
        const { backend } = await setup();
        render(<AgenticoBudgets backend={backend} locale="en" />, { wrapper: wrap });
        fireEvent.click(await screen.findByText('Edit'));
        const dialog = await screen.findByRole('dialog', { name: 'Budgets and limits' });
        fireEvent.change(within(dialog).getByLabelText('Alert thresholds'), { target: { value: '50, lots' } });
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });
        expect(await within(dialog).findByText('Not a valid value: Alert thresholds.')).toBeInTheDocument();
        expect((await backend.activity!.budgets.get()).budgets).toEqual({});
    });

    it('Budgets lists the alerts, and closing one keeps it as closed', async () => {
        const { backend, fetchImpl, as } = await setup();
        await backend.activity!.budgets.set({ projects: { 'acme/crm': 0.005 } });
        as(APP);
        await fetchImpl('https://host.test/api/agentico/agents/-/alerts/check', { method: 'POST' });
        as(ADMIN);
        render(<AgenticoBudgets backend={backend} locale="en" />, { wrapper: wrap });
        const text = 'Spend of project:acme/crm at 50% ($0.004 of $0.005)';
        expect(await screen.findByText(text)).toBeInTheDocument();
        fireEvent.click(screen.getByText('Close'));
        expect(await screen.findByText('closed by boss')).toBeInTheDocument();
        expect(screen.getByText(text).closest('li')).toHaveClass('text-muted-foreground');
    });

    it('Guidelines: a person proposes, an admin approves, and the guidelines are the approved ones', async () => {
        const { backend } = await setup();
        render(<AgenticoGuidelines backend={backend} locale="en" agents={[{ id: 'leadClassifier', label: 'Lead classifier' }]} />, { wrapper: wrap });
        expect(await screen.findByText('No approved guidelines: the agent follows its instruction only.')).toBeInTheDocument();
        expect(screen.getByText('No open proposals.')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Propose'));
        const dialog = await screen.findByRole('dialog', { name: 'Propose' });
        fireEvent.change(within(dialog).getByLabelText('Guidelines, one per line'), { target: { value: 'A notary is a lead.\n\nA newsletter is not.' } });
        fireEvent.change(within(dialog).getByLabelText('Why'), { target: { value: 'Two mails went wrong' } });
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });

        expect(await screen.findByText('Two mails went wrong')).toBeInTheDocument();
        expect(screen.getByText('By boss', { exact: false })).toBeInTheDocument();
        expect(screen.getByText('A newsletter is not.')).toBeInTheDocument();
        fireEvent.click(screen.getByText('Approve'));

        expect(await screen.findByText('Approved by boss', { exact: false })).toBeInTheDocument();
        expect(screen.getByText('No open proposals.')).toBeInTheDocument();
        expect(screen.getByText('approved')).toBeInTheDocument();
        expect((await backend.activity!.guidelines('leadClassifier')).guidelines?.lines).toEqual(['A notary is a lead.', 'A newsletter is not.']);
    });

    it('Guidelines: a proposal without lines is refused; the Reviewer says why it proposed nothing; removing clears them', async () => {
        const { backend } = await setup();
        const proposal = await backend.activity!.propose('leadClassifier', ['Be brief.'], 'Too long');
        await backend.activity!.decide('leadClassifier', proposal.id, true);
        render(<AgenticoGuidelines backend={backend} locale="en" agents={[{ id: 'leadClassifier' }]} />, { wrapper: wrap });
        expect(await screen.findByText('Be brief.')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Propose'));
        const dialog = await screen.findByRole('dialog', { name: 'Propose' });
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });
        expect(await within(dialog).findByText('Write at least one guideline and the reason.')).toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));

        fireEvent.click(screen.getByText('Run the Reviewer'));
        expect(await screen.findByText('The Reviewer proposed nothing: too few corrected errors (0).')).toBeInTheDocument();

        fireEvent.click(screen.getAllByText('Remove the guidelines')[0]);
        const confirm = await screen.findByRole('dialog', { name: 'Remove the guidelines' });
        await act(async () => { fireEvent.click(within(confirm).getByRole('button', { name: 'Remove the guidelines' })); });
        await waitFor(() => expect(screen.getByText('No approved guidelines: the agent follows its instruction only.')).toBeInTheDocument());
        expect((await backend.activity!.guidelines('leadClassifier')).guidelines).toBeNull();
    });

    it('the Overview opens the guidelines of an agent from a proposal to decide', async () => {
        const { backend } = await setup();
        await backend.activity!.propose('leadClassifier', ['Be brief.'], 'Too long');
        let opened = '';
        render(<AgenticoOverview backend={backend} locale="en" onOpenGuidelines={(agent) => { opened = agent; }} />, { wrapper: wrap });
        const row = (await screen.findByText('Guidelines proposed for leadClassifier')).closest('li')!;
        fireEvent.click(within(row).getByRole('button', { name: 'Review' }));
        expect(opened).toBe('leadClassifier');
    });
});
