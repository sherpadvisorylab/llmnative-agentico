import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import type { AIProviderAdapter } from '@llmnative/react/server';
import { AgenticoProvider, AgenticoSettingsModal, createAgenticoBackend, useAgenticoSettings, type AgenticoSettingsConfig } from '../../src';
import { createAgenticoServer, memoryStores, type AgenticoIdentity } from '../../src/server';
import { RunnerError } from '@llmnative/runner/client';

// CR-026: the tabs Connections, Memory and Projects of the settings, on a real server of Agentico in memory.

function backendFor(identity: AgenticoIdentity, options: { runner?: boolean; owners?: string[]; tenantOwned?: boolean; server?: Partial<Parameters<typeof createAgenticoServer>[0]> } = {}) {
    const stores = memoryStores();
    if (options.runner) void stores.records.put('agentico_runners', { id: 'r1', name: 'Runner', url: 'https://runner.test', ...(options.owners ? { owners: options.owners } : {}), createdAt: 1, updatedAt: 1 });
    // CR-043: no default runner: the namespace of the tests is put on it.
    if (options.runner) void stores.records.put('agentico_namespaces', { id: 'cms-acme', runnerId: 'r1' });
    // A runner reached through a fake connection has its platform key.
    if (options.runner && options.server?.connectRunner) void stores.secrets.set('runner/r1/platform', 'rk_test_platform');
    const server = createAgenticoServer({
        identity: async () => identity,
        ...stores,
        platformName: 'Test',
        basePath: '/api/agentico',
        adapter: async (provider) => ({ id: provider, validateApiKey: async () => ({ valid: true }) }) as unknown as AIProviderAdapter,
        fetch: (async () => new Response('{}', { status: 404 })) as typeof fetch,
        tenants: async () => [{ id: 'acme', name: 'Acme' }],
        ...(options.tenantOwned ? { tenantOwned: { runners: true, memories: true } } : {}),
        ...options.server,
    });
    return createAgenticoBackend({ baseUrl: 'https://host.test/api/agentico', fetch: ((input: string | URL | Request, init?: RequestInit) => server.handle(new Request(input, init))) as typeof fetch });
}

const wrap = (settings: AgenticoSettingsConfig) => ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
        <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
            <I18nProvider><AgenticoProvider settings={settings}>{children}</AgenticoProvider></I18nProvider>
        </DataProvider>
    </MemoryRouter>
);

function Open() {
    const { open } = useAgenticoSettings();
    return <><button type="button" onClick={open}>open</button><AgenticoSettingsModal /></>;
}

describe('the settings on the server of Agentico', () => {
    it('the platform sees Connections as boxes (Cloud, Add a runner), Memory and Projects with its namespaces', async () => {
        const backend = backendFor({ user: { id: 'bea' }, role: 'platform', project: 'cms' });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        expect(within(dialog).queryByText('Connectors')).not.toBeInTheDocument();
        fireEvent.click(within(dialog).getByText('Connections'));
        expect(await within(dialog).findByText('Cloud')).toBeInTheDocument();
        expect(await within(dialog).findByText('Add a runner')).toBeInTheDocument();
        expect(within(dialog).getByText('None connected')).toBeInTheDocument();
        fireEvent.click(within(dialog).getByText('Memory'));
        expect(await within(dialog).findByText('Add a memory')).toBeInTheDocument();
        fireEvent.click(within(dialog).getByText('Projects'));
        // CR-047: the projects of the app (none here); no cards of the namespaces any more.
        expect(await within(dialog).findByText('No projects in this organization.')).toBeInTheDocument();
    });

    it('a member sees only Connections: Cloud read only, and their own subscriptions on the runner', async () => {
        const backend = backendFor({ user: { id: 'ana' }, role: 'member', project: 'cms', tenant: 'acme' }, { runner: true });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        // CR-039: their subscriptions in a section of their own.
        expect(await within(dialog).findByText('My subscriptions')).toBeInTheDocument();
        expect(within(dialog).queryByText('Add a runner')).not.toBeInTheDocument();
        expect(within(dialog).queryByText('Memory')).not.toBeInTheDocument();
        expect(within(dialog).queryByText('Projects')).not.toBeInTheDocument();
        expect(within(dialog).queryByText(/This workspace has no runner/)).not.toBeInTheDocument();
    });
    it('a workspace put on no runner is told so; a project runner is not used by default (CR-043)', async () => {
        const backend = backendFor({ user: { id: 'ana' }, role: 'member', project: 'cms', tenant: 'beta' }, { runner: true });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        expect(await within(dialog).findByText(/This workspace has no runner/)).toBeInTheDocument();
        expect(within(dialog).queryByText('My subscriptions')).not.toBeInTheDocument();
    });
    it('as the design (CR-039): no intro; my subscriptions point to the chats, where the default model of my chats is picked', async () => {
        const backend = backendFor({ user: { id: 'ana' }, role: 'member', project: 'cms', tenant: 'acme' }, { runner: true });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        expect(await within(dialog).findByText('My subscriptions')).toBeInTheDocument();
        expect(within(dialog).queryByText(/Where the models of the agents run/)).not.toBeInTheDocument();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Workspace → Chats' }));
        await waitFor(() => expect(within(dialog).getByRole('tab', { name: 'Chats' })).toHaveAttribute('aria-selected', 'true'));
    });

    it('Cloud is on the connections of the host when it keeps its AI keys itself', async () => {
        const backend = backendFor({ user: { id: 'adele' }, role: 'admin', project: 'cms', tenant: 'acme' }, { tenantOwned: true });
        const store = { load: async () => ({ providers: [{ id: 'anthropic' }, { id: 'openai' }] }), connect: async () => ({ ok: true as const }), disconnect: async () => undefined };
        render(<Open />, { wrapper: wrap({ backend, connections: { store }, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        // CR-039: a card for each provider of the Cloud.
        await waitFor(() => expect(within(dialog).getAllByText('API key')).toHaveLength(2));
        // CR-027: an admin administers the memories of their namespace.
        fireEvent.click(within(dialog).getByText('Memory'));
        expect(await within(dialog).findByText('Add a memory')).toBeInTheDocument();
        expect(within(dialog).queryByText('Connectors')).not.toBeInTheDocument();
    });

    it('a runner opens its sheet from its title (CR-042): name, address, Disconnect; no pencil, no "+" on another runner', async () => {
        const backend = backendFor({ user: { id: 'bea' }, role: 'platform', project: 'cms' }, { runner: true });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        fireEvent.click(await within(dialog).findByRole('button', { name: /Runner · Runner/ }));
        const sheet = await screen.findByRole('dialog', { name: /Runner · Runner/ });
        expect(within(dialog).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
        const section = within(dialog).getByRole('button', { name: /Runner · Runner/ }).closest('section') as HTMLElement;
        expect(within(section).queryByRole('button', { name: 'Add a provider' })).toBeNull();
        expect((sheet.querySelector('input[name="runnerName"]') as HTMLInputElement).value).toBe('Runner');
        expect((sheet.querySelector('input[name="runnerUrl"]') as HTMLInputElement).value).toBe('https://runner.test');
        expect(within(sheet).getByText('Disconnect the runner')).toBeInTheDocument();
        // CR-042: Save only once something changed; Check next to a changed address, which saves nothing.
        expect(within(sheet).getByRole('button', { name: 'Save' })).toBeDisabled();
        expect(within(sheet).queryByRole('button', { name: 'Check' })).toBeNull();
        // The field stays the same while Check comes and goes: it keeps the focus (typing goes on).
        const address = sheet.querySelector('input[name="runnerUrl"]') as HTMLInputElement;
        address.focus();
        fireEvent.change(address, { target: { value: 'https://elsewhere.test' } });
        expect(sheet.querySelector('input[name="runnerUrl"]')).toBe(address);
        expect(document.activeElement).toBe(address);
        fireEvent.change(address, { target: { value: 'https://runner.test' } });
        expect(within(sheet).queryByRole('button', { name: 'Check' })).toBeNull();
        expect(document.activeElement).toBe(address);
        fireEvent.change(address, { target: { value: 'https://elsewhere.test' } });
        expect(within(sheet).getByRole('button', { name: 'Save' })).toBeEnabled();
        fireEvent.click(within(sheet).getByRole('button', { name: 'Check' }));
        // Besides that of the packages (CR-075), which this runner does not have.
        await waitFor(() => expect(within(sheet).getAllByRole('alert').filter((alert) => !alert.closest('[data-section="runner-packages"]'))).toHaveLength(1));
        expect((await backend.fleet.list())[0].url).toBe('https://runner.test');
        // No update to make: nothing about updates.
        expect(within(sheet).queryByRole('button', { name: 'Update' })).toBeNull();
    });

    it('the Cloud opens its sheet from its title and keeps its default model and effort (CR-042)', async () => {
        const backend = backendFor({ user: { id: 'adele' }, role: 'admin', project: 'cms', tenant: 'acme' });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        expect(await within(dialog).findByText('No default')).toBeInTheDocument();
        // "+ Provider" is an icon: its name is for screen readers.
        expect(within(dialog).getByRole('button', { name: 'Add a provider' })).toBeInTheDocument();
        await backend.cloudDefault.set({ model: 'openai:gpt-5-mini', reasoning: 'high' });
        expect(await backend.cloudDefault.get()).toEqual({ model: 'openai:gpt-5-mini', reasoning: 'high' });
        fireEvent.click(within(dialog).getByRole('button', { name: /^Cloud/ }));
        const sheet = await screen.findByRole('dialog', { name: /Cloud/ });
        expect(within(sheet).getByText('Default model and effort')).toBeInTheDocument();
        expect(await backend.cloudDefault.set({})).toBeNull();
    });

    it('a runner that does not update itself (Coolify) is linked to its resource of Coolify from its card (CR-034)', async () => {
        const status = { version: '2.5.0', agentImage: 'x', updatable: false, load: { chats: 0, answering: 0, completions: 0, maxChats: 4 }, machine: { totalBytes: 1, availableBytes: 1, cpus: 2 }, tenants: [] };
        const coolify = (async (input: string | URL | Request, init: RequestInit = {}) => {
            const url = String(input);
            // CR-042: the update (and Coolify, to make it) shows only when there is a release after the runner's.
            if (url.startsWith('https://registry.npmjs.org/')) return Response.json({ version: '2.6.0' });
            if (new Headers(init.headers).get('authorization') !== 'Bearer tok') return new Response('{}', { status: 401 });
            if (url === 'https://coolify.test/api/v1/version') return new Response('4.0.0');
            if (url === 'https://coolify.test/api/v1/services/svc123') return Response.json({ uuid: 'svc123', name: 'runner-cms' });
            return new Response('{}', { status: 404 });
        }) as typeof fetch;
        const backend = backendFor({ user: { id: 'bea' }, role: 'platform', project: 'cms' }, {
            runner: true,
            server: {
                fetch: coolify,
                connectRunner: () => ({ platform: { status: async () => status } }) as never,
            },
        });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        fireEvent.click(await within(dialog).findByRole('button', { name: /Runner · Runner/ }));
        expect(await screen.findByText('On Coolify? Link its resource to update it from here.')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Link Coolify' }));
        fireEvent.change(document.querySelector('input[name="coolifyUrl"]')!, { target: { value: 'https://coolify.test' } });
        fireEvent.change(document.querySelector('input[name="coolifyService"]')!, { target: { value: 'svc123' } });
        fireEvent.change(document.querySelector('input[name="coolifyToken"]')!, { target: { value: 'tok' } });
        fireEvent.click(screen.getByRole('button', { name: 'Check and link' }));
        expect(await screen.findByText('Updated through Coolify: runner-cms on coolify.')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Unlink' })).toBeInTheDocument();
    });

    it('#44: the platform sets the workers of a runner 2.14 from its sheet; what the machine suggests; empty goes back to the environment', async () => {
        const GB = 1024 ** 3;
        let saved: Record<string, unknown> = {};
        const environment = { agentMemory: '2g' };
        const view = () => {
            const value = (field: 'maxRuns' | 'agentMemory' | 'agentCpus') => (saved[field] ?? (environment as Record<string, unknown>)[field] ?? null);
            const source = (field: string) => (saved[field] !== undefined ? 'saved' : (environment as Record<string, unknown>)[field] !== undefined ? 'environment' : 'none');
            return { maxRuns: value('maxRuns'), agentMemory: value('agentMemory'), agentCpus: value('agentCpus'), source: { maxRuns: source('maxRuns'), agentMemory: source('agentMemory'), agentCpus: source('agentCpus') }, environment };
        };
        const patches: unknown[] = [];
        const status = { version: '2.14.0', agentImage: 'x', updatable: true, load: { chats: 0, answering: 0, completions: 0, maxChats: 4 }, machine: { totalBytes: 12 * GB, availableBytes: 8 * GB, cpus: 6 }, tenants: [] };
        const backend = backendFor({ user: { id: 'bea' }, role: 'platform', project: 'cms' }, {
            runner: true,
            server: {
                connectRunner: () => ({
                    platform: {
                        status: async () => status,
                        limits: async () => view(),
                        setLimits: async (patch: Record<string, unknown>) => {
                            patches.push(patch);
                            for (const [field, value] of Object.entries(patch)) {
                                if (value === null) delete saved[field];
                                else saved[field] = value;
                            }
                            return view();
                        },
                    },
                }) as never,
            },
        });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        fireEvent.click(await within(dialog).findByRole('button', { name: /Runner · Runner/ }));
        const sheet = await screen.findByRole('dialog', { name: /Runner · Runner/ });
        expect(await within(sheet).findByText('The machine: 12 GB of RAM (8 free), 6 cores.')).toBeInTheDocument();
        expect(within(sheet).getByText('Suggested by the machine: 2 workers of 3g and 2.5 cores.')).toBeInTheDocument();
        expect((sheet.querySelector('input[name="agentMemory"]') as HTMLInputElement).value).toBe('2g');
        expect(within(sheet).getByText('from the environment of the runner')).toBeInTheDocument();
        // CR-082: no Save of their own; the Save of the sheet, off while nothing changed.
        expect(within(sheet).queryByRole('button', { name: 'Save the workers' })).toBeNull();
        const saveOf = (where: HTMLElement) => within(where).getByRole('button', { name: 'Save' });
        expect(saveOf(sheet)).toBeDisabled();
        fireEvent.click(within(sheet).getByRole('button', { name: 'Use the suggested values' }));
        await waitFor(() => expect((sheet.querySelector('input[name="maxRuns"]') as HTMLInputElement).value).toBe('2'));
        expect(patches).toEqual([]);
        await waitFor(() => expect(saveOf(sheet)).toBeEnabled());
        fireEvent.click(saveOf(sheet));
        await waitFor(() => expect(patches).toEqual([{ maxRuns: 2, agentMemory: '3g', agentCpus: 2.5 }]));
        await waitFor(() => expect(screen.queryByRole('dialog', { name: /Runner · Runner/ })).toBeNull());
        // Again: a wrong value stops the Save, with its error on the field.
        fireEvent.click(await within(dialog).findByRole('button', { name: /Runner · Runner/ }));
        const again = await screen.findByRole('dialog', { name: /Runner · Runner/ });
        await waitFor(() => expect((again.querySelector('input[name="agentMemory"]') as HTMLInputElement).value).toBe('3g'));
        fireEvent.change(again.querySelector('input[name="agentMemory"]')!, { target: { value: '3 GB' } });

        expect(await within(again).findByText('Memory: a number with m or g (512m, 3g).')).toBeInTheDocument();
        expect(saveOf(again)).toBeDisabled();
        // Back to the environment: the fields empty, every field null once saved.
        fireEvent.click(within(again).getByRole('button', { name: 'Back to the environment' }));
        await waitFor(() => expect((again.querySelector('input[name="agentMemory"]') as HTMLInputElement).value).toBe(''));
        expect(patches).toHaveLength(1);
        await waitFor(() => expect(saveOf(again)).toBeEnabled());
        fireEvent.click(saveOf(again));
        await waitFor(() => expect(patches).toHaveLength(2));
        expect(patches[1]).toEqual({ maxRuns: null, agentMemory: null, agentCpus: null });
    });

    it('#44: a runner before 2.14 says it is to be updated; the admin of an organization that does not own it neither reads nor sets them', async () => {
        const status = { version: '2.13.1', agentImage: 'x', updatable: true, load: { chats: 0, answering: 0, completions: 0, maxChats: 4 }, machine: { totalBytes: 1, availableBytes: 1, cpus: 2 }, tenants: [] };
        const old = () => ({ platform: { status: async () => status, limits: async () => { throw new RunnerError(404, 'not found'); } } }) as never;
        const backend = backendFor({ user: { id: 'bea' }, role: 'platform', project: 'cms' }, { runner: true, server: { connectRunner: old } });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        fireEvent.click(await within(dialog).findByRole('button', { name: /Runner · Runner/ }));
        expect(await screen.findByText('To set the workers from here, update the runner to 2.14.')).toBeInTheDocument();
        const admin = backendFor({ user: { id: 'adele' }, role: 'admin', project: 'cms', tenant: 'acme' }, { runner: true, server: { connectRunner: old } });
        await expect(admin.runnerLimits.get('r1')).rejects.toThrow('forbidden');
        await expect(admin.runnerLimits.set('r1', { maxRuns: 1 })).rejects.toThrow('forbidden');
        // Where organizations own their runners, one it does not own is not theirs either.
        const other = backendFor({ user: { id: 'adele' }, role: 'admin', project: 'cms', tenant: 'acme' }, { runner: true, owners: ['cms-beta'], tenantOwned: true, server: { connectRunner: old } });
        await expect(other.runnerLimits.set('r1', { maxRuns: 1 })).rejects.toThrow('RUNNER_NOT_FOUND');
        // A member is no administrator of runners.
        const member = backendFor({ user: { id: 'ana' }, role: 'member', project: 'cms', tenant: 'acme' }, { runner: true, server: { connectRunner: old } });
        await expect(member.runnerLimits.get('r1')).rejects.toThrow();
        // The admin of an organization that owns it (a runner of the studio): as its update, they set them.
        const saved: unknown[] = [];
        const owned = () => ({ platform: { status: async () => status, setLimits: async (patch: unknown) => { saved.push(patch); return { maxRuns: 2, agentMemory: null, agentCpus: null, source: { maxRuns: 'saved', agentMemory: 'none', agentCpus: 'none' }, environment: {} }; } } }) as never;
        const owner = backendFor({ user: { id: 'adele' }, role: 'admin', project: 'cms', tenant: 'acme' }, { runner: true, owners: ['cms-acme'], tenantOwned: true, server: { connectRunner: owned } });
        expect((await owner.runnerLimits.set('r1', { maxRuns: 2 })).maxRuns).toBe(2);
        expect(saved).toEqual([{ maxRuns: 2 }]);
    });

    it('while a runner updates, its restart (the proxy answers 502) is not shown as an error; once done, nothing is left (CR-042)', async () => {
        const base = { agentImage: 'x', updatable: true, load: { chats: 0, answering: 0, completions: 0, maxChats: 4 }, machine: { totalBytes: 1, availableBytes: 1, cpus: 2 }, tenants: [] };
        const running = () => ({ ...base, version: '2.5.0', update: { status: 'running', from: '2.5.0', to: '2.6.0', at: '2026-12-03T18:10:00Z' } });
        // CR-039/CR-066: the section, the sheet and the updates of the header read it while it updates; once the sheet
        // shows it, the runner restarts (502) and then answers on the new release.
        let after: Array<() => unknown> | null = null;
        let read = 0;
        const answer = () => {
            read += 1;
            if (!after) return running();
            return (after.length > 1 ? after.shift()! : after[0])();
        };
        const backend = backendFor({ user: { id: 'bea' }, role: 'platform', project: 'cms' }, {
            runner: true,
            server: { connectRunner: () => ({ platform: { status: async () => answer() } }) as never },
        });
        render(<Open />, { wrapper: wrap({ backend, hidden: ['defaultModel', 'reasoning', 'providers', 'chatTitles', 'threadEvents'] }) });
        fireEvent.click(screen.getByText('open'));
        const dialog = await screen.findByRole('dialog');
        await waitFor(() => expect(within(dialog).getByText('Connections')).toBeInTheDocument());
        fireEvent.click(within(dialog).getByText('Connections'));
        fireEvent.click(await within(dialog).findByRole('button', { name: /Runner · Runner/ }));
        expect(await screen.findByText(/Updating from 2.5.0 to 2.6.0/)).toBeInTheDocument();
        const before = read;
        after = [() => { throw new Error('http-502'); }, () => ({ ...base, version: '2.6.0', update: { status: 'done', from: '2.5.0', to: '2.6.0', at: '2026-12-03T18:11:00Z' } })];
        // Watched all along: the error would show between the 502 and the next read, then go.
        let shown = false;
        const watch = new MutationObserver(() => { if (/does not answer/.test(document.body.textContent ?? '')) shown = true; });
        watch.observe(document.body, { subtree: true, childList: true, characterData: true });
        await waitFor(() => expect(screen.queryByText(/Updating from 2.5.0 to 2.6.0/)).toBeNull(), { timeout: 12_000 });
        watch.disconnect();
        expect(screen.queryByText('Updated from 2.5.0 to 2.6.0.')).toBeNull();
        expect(read - before).toBeGreaterThanOrEqual(2);
        expect(shown).toBe(false);
    }, 20_000);
});
