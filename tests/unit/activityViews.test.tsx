import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoActivityView, AgenticoOverview, AgenticoReviewQueue, createAgenticoBackend, type AgentSpec } from '../../src';
import { createAgenticoServer, memoryStores, type AgenticoIdentity } from '../../src/server';

// CR-036: the views Activity, To review and Overview, on a real server of Agentico in memory.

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

async function setup(paidBy: { provider: string; account?: string; kind: 'key' | 'subscription' } = { provider: 'p', kind: 'key' }) {
    const stores = memoryStores();
    let who: AgenticoIdentity = { user: { id: 'app' }, role: 'platform', app: 'crm', organization: 'acme', project: 'crm' };
    const confidences = [0.3, 0.95];
    const server = createAgenticoServer({
        identity: async () => who,
        ...stores,
        platformName: 'Test',
        basePath: '/api/agentico',
        naming: 'organization',
        agents: {
            code: [{ spec: classifier }],
            model: async () => ({ output: { confidence: confidences.shift() ?? 0.9, reason: 'it asks for a quote', result: { kind: 'lead' } }, inputTokens: 1000, outputTokens: 1000, paidBy }),
            activity: { pricing: { models: { light: { input: 1, output: 1 } } } },
        },
    });
    const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => server.handle(new Request(input, init))) as typeof fetch;
    const backend = createAgenticoBackend({ baseUrl: 'https://host.test/api/agentico', fetch: fetchImpl });
    // A trigger below the threshold (it enters the queue), then a run that goes well.
    await backend.activity!.list();
    await fetchImpl('https://host.test/api/agentico/agents/leadClassifier/run', { method: 'POST', body: JSON.stringify({ input: { text: 'a quote' }, caller: { kind: 'trigger', id: 'mail' } }) });
    await fetchImpl('https://host.test/api/agentico/agents/leadClassifier/run', { method: 'POST', body: JSON.stringify({ input: { text: 'another quote' }, caller: { kind: 'trigger', id: 'mail' } }) });
    who = { user: { id: 'boss' }, role: 'admin', app: 'crm', organization: 'acme', project: 'crm' };
    return { backend };
}

const wrap = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
        <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
            <I18nProvider>{children}</I18nProvider>
        </DataProvider>
    </MemoryRouter>
);

describe('the views of the activity of the agents', () => {
    it('Activity lists the runs with their outcome and cost, and opens the detail of one', async () => {
        const { backend } = await setup();
        render(<AgenticoActivityView backend={backend} locale="en" />, { wrapper: wrap });
        expect(await screen.findByText('below threshold 0.30')).toBeInTheDocument();
        expect(screen.getByText('ok 0.95')).toBeInTheDocument();
        expect(screen.getAllByText('$0.002')).toHaveLength(2);
        fireEvent.click(screen.getByText('below threshold 0.30'));
        const dialog = await screen.findByRole('dialog', { name: 'Run of leadClassifier' });
        expect(within(dialog).getByText('it asks for a quote')).toBeInTheDocument();
        expect(within(dialog).getByText('Run again')).toBeInTheDocument();
        expect(within(dialog).getByText('Correct')).toBeInTheDocument();
    });

    it('To review shows the run of the trigger below the threshold, and approving it empties the queue', async () => {
        const { backend } = await setup();
        let count = -1;
        render(<AgenticoReviewQueue backend={backend} locale="en" onCount={(open) => { count = open; }} />, { wrapper: wrap });
        expect(await screen.findByText('leadClassifier · crm')).toBeInTheDocument();
        expect(count).toBe(1);
        fireEvent.click(screen.getByText('Approve'));
        expect(await screen.findByText('Nothing to review.')).toBeInTheDocument();
        await waitFor(() => expect(count).toBe(0));
    });

    it('the Overview gives the totals and what is to do', async () => {
        const { backend } = await setup();
        render(<AgenticoOverview backend={backend} locale="en" />, { wrapper: wrap });
        // CR-039: the tile of the activity, its number under its label.
        const activity = (await screen.findByText('Activity, 30 days')).parentElement!;
        expect(activity).toHaveTextContent('2');
        expect(screen.getByText('1 to review in crm')).toBeInTheDocument();
        expect(screen.getByText('$0.004')).toBeInTheDocument();
        expect(screen.getByText('no budget')).toBeInTheDocument();
    });

    it('CR-069: a run on a subscription costs nothing for real; its cost of use shows apart, not real, out of the spend', async () => {
        const { backend } = await setup({ provider: 'claude-code', account: 't:a1', kind: 'subscription' });
        const { unmount } = render(<AgenticoActivityView backend={backend} locale="en" />, { wrapper: wrap });
        await screen.findByText('ok 0.95');
        expect(screen.getAllByText('$0.002 not real')).toHaveLength(2);
        // No real amount for a fixed cost: the subscription said instead.
        expect(screen.getAllByText('Subscription')).toHaveLength(2);
        fireEvent.click(screen.getByText('ok 0.95'));
        const dialog = await screen.findByRole('dialog', { name: 'Run of leadClassifier' });
        expect(within(dialog).getByText('Cost not real (subscription)')).toBeInTheDocument();
        unmount();
        render(<AgenticoOverview backend={backend} locale="en" />, { wrapper: wrap });
        expect(await screen.findByText('Subscriptions: $0.004 at their cost of use (not real)')).toBeInTheDocument();
    });
});
