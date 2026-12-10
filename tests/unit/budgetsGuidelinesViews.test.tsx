import React from 'react';
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoGuidelines, AgenticoOverview, createAgenticoBackend, type AgentSpec } from '../../src';
import { createAgenticoServer, memoryStores, type AgenticoIdentity } from '../../src/server';

// CR-036: the alerts (in the Overview since CR-047, which took the Budgets page away) and the Guidelines (with the proposals and the Reviewer), on a real server of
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
    it('CR-047: the alerts of a project at its own thresholds are in the Overview, and closing one takes it away', async () => {
        const { backend, fetchImpl, as } = await setup();
        await backend.activity!.budgets.set({ projects: { 'acme/crm': 0.005 }, projectThresholds: { 'acme/crm': [50] } });
        as(APP);
        await fetchImpl('https://host.test/api/agentico/agents/-/alerts/check', { method: 'POST' });
        as(ADMIN);
        render(<AgenticoOverview backend={backend} locale="en" />, { wrapper: wrap });
        const text = 'Spend of project:acme/crm at 50% ($0.004 of $0.005)';
        const row = (await screen.findByText(text)).closest('li')!;
        await act(async () => { fireEvent.click(within(row).getByRole('button', { name: 'Close' })); });
        await waitFor(() => expect(screen.queryByText(text)).toBeNull());
    });

    it('Guidelines: a person proposes, an admin approves, and the guidelines are the approved ones', async () => {
        const { backend } = await setup();
        render(<AgenticoGuidelines backend={backend} locale="en" agents={[{ id: 'leadClassifier', label: 'Lead classifier' }]} />, { wrapper: wrap });
        expect(await screen.findByText('No approved guidelines: the agent follows its instruction only.')).toBeInTheDocument();
        expect(screen.getByText('No open proposals.')).toBeInTheDocument();

        fireEvent.click(screen.getByText('Propose'));
        const dialog = await screen.findByRole('dialog', { name: 'Propose' });
        // One guideline per row of the Repeat: the first is there, the button of the Repeat adds the next.
        fireEvent.change(within(dialog).getByPlaceholderText('One guideline'), { target: { value: 'A notary is a lead.' } });
        // The add button of the Repeat with a label is an icon only (no accessible name in the framework yet).
        fireEvent.click(within(dialog).getAllByRole('button').find((button) => !button.textContent?.trim() && !button.getAttribute('aria-label'))!);
        const rows = await waitFor(() => { const found = within(dialog).getAllByPlaceholderText('One guideline'); if (found.length < 2) throw new Error('no row'); return found; });
        fireEvent.change(rows[1], { target: { value: 'A newsletter is not.' } });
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
        // Nothing written: Save is off; lines without the reason are refused.
        expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
        fireEvent.change(within(dialog).getByPlaceholderText('One guideline'), { target: { value: 'Be kind.' } });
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
