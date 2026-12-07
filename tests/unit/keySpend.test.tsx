import React from 'react';
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { createAgenticoBackend, type AgentSpec } from '../../src';
import { AgenticoKeySpend } from '../../src/presentation/AgenticoKeySpend';
import { createAgenticoServer, memoryStores, type AgenticoIdentity } from '../../src/server';

// CR-038 (AC1): in the modal of a Cloud provider, the spend of the month of each key kept in Agentico and its limit.

const classifier: AgentSpec = {
    id: 'leadClassifier',
    label: 'Lead classifier',
    version: '1',
    commands: [{ name: 'run', summary: 'Classifies', instruction: 'Classify.', inputSchema: { type: 'object' }, outputSchema: { type: 'object' } }],
    defaults: { model: 'fake/small', retries: 0 },
};

describe('the spend of each Cloud key (AC1)', () => {
    it('shows what each key spent this month, and an admin sets its limit in the currency of the organization', async () => {
        const admin: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app: 'crm', organization: 'acme', project: 'crm' };
        const server = createAgenticoServer({
            identity: async () => admin,
            ...memoryStores(),
            platformName: 'Test',
            basePath: '/api',
            naming: 'organization',
            adapter: async () => ({
                validateApiKey: async () => ({ valid: true }),
                complete: async () => ({ type: 'text', text: '', data: { confidence: 0.9, reason: 'r', result: {} }, usage: { inputTokens: 1000, outputTokens: 1000 } }),
            }) as never,
            agents: { code: [{ spec: classifier }], activity: { pricing: { models: { 'fake/small': { input: 1, output: 1 } } } } },
        });
        await server.connections.addAccount('acme', 'fake', { apiKey: 'k1', label: 'Main' });
        await server.connections.addAccount('acme', 'fake', { apiKey: 'k2' });
        await server.agents!.run({ agent: 'leadClassifier', input: {}, caller: { kind: 'trigger', id: 'mail' }, context: { organization: 'acme', project: 'crm' } });
        const backend = createAgenticoBackend({ baseUrl: 'https://host.test/api', fetch: ((input: string | URL | Request, init?: RequestInit) => server.handle(new Request(input, init))) as typeof fetch });
        await backend.activity!.budgets.set({ currency: { code: 'EUR', perUsd: 0.5 } });

        render(<MemoryRouter><DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default"><I18nProvider><AgenticoKeySpend provider="fake" store={backend.connections()} client={backend.activity!} locale="en" /></I18nProvider></DataProvider></MemoryRouter>);
        const [main, second] = await screen.findAllByRole('listitem');
        expect(within(main).getByText('Main')).toBeInTheDocument();
        expect(within(main).getByText('€0.001 this month')).toBeInTheDocument();
        expect(within(second).getByText('Key 2')).toBeInTheDocument();

        fireEvent.change(within(main).getByLabelText('Limit of the month (EUR)'), { target: { value: '5' } });
        await act(async () => { fireEvent.click(within(main).getByRole('button', { name: 'Save · Main' })); });
        const [first] = await server.connections.accounts('acme', 'fake');
        await waitFor(async () => expect((await backend.activity!.budgets.get()).budgets.keys).toEqual({ [`fake:${first.id}`]: 10 }));
        expect(await within(main).findByText('€0.001 of €5.00')).toBeInTheDocument();
    });
});
