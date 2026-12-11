import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { z } from 'zod';
import { AgenticoProvider, createAgenticoBackend, registerCrossAgentTools, registerSubagents, type AgenticoBackend, type AgenticoRouting, type SubagentManifest } from '../../src';
import { AgenticoMcpSettings } from '../../src/presentation/AgenticoMcpSettings';
import { AgenticoToolsSettings } from '../../src/presentation/AgenticoRoutingSettings';
import type { McpAccessView, McpKeyInput, McpKeyView, McpPublicAccess } from '../../src/domain/mcpAccess';

// CR-052: the page MCP as the prototype — the server, the public access, the chat, the keys (shown once).

const defaults: AgenticoRouting = { pages: [{ id: 'all', patterns: ['^/'], subagents: ['theme', 'redirects'] }] };

function manifest(id: string, label: string, crossAgentToolIds: string[]): SubagentManifest {
    return {
        id, label, icon: 'bot', description: `${label} does things.`, indexPath: `/${id}`, destinationIds: [], crossAgentToolIds,
        commands: [{ name: 'run', summary: 'Run', inputSchema: z.object({}), outputSchema: z.object({}), describeOutput: () => id }],
        definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
        toParams: (input) => input,
    };
}

function registerAll() {
    registerSubagents([manifest('theme', 'Theme extractor', ['read_sitemap']), manifest('redirects', 'Redirects manager', ['write_redirects'])]);
    registerCrossAgentTools(() => [
        { name: 'read_sitemap', description: 'Reads a sitemap.', inputSchema: z.object({}), outputSchema: z.object({}), effect: 'read', execute: async () => ({}) },
        { name: 'write_redirects', description: 'Writes redirects.', inputSchema: z.object({}), outputSchema: z.object({}), effect: 'write', execute: async () => ({}) },
    ]);
}

const runner: McpKeyView = { id: 'k1', name: 'runner-a', kind: 'runner', subagents: ['theme', 'redirects'], tools: ['read_sitemap', 'write_redirects'], expiresAt: null, createdAt: '2026-12-01T00:00:00.000Z', createdBy: 'bea', lastUsedAt: '2026-12-11T09:58:00.000Z' };

function fakeBackend(editable = true) {
    // CR-053: what the server exposes (its agents and tools), and the organizations a key may work in.
    const catalog = {
        subagents: [{ id: 'theme', label: 'Theme extractor', writes: false }, { id: 'redirects', label: 'Redirects manager', writes: true }],
        tools: [{ id: 'read_sitemap', label: 'read_sitemap', writes: false }, { id: 'write_redirects', label: 'write_redirects', writes: true }],
    };
    let view: McpAccessView = { url: 'https://cms.example/mcp', public: { enabled: false, subagents: [], tools: [] }, keys: [runner], catalog, organizations: [{ id: 'acme', name: 'Acme' }], editable };
    const client = {
        get: vi.fn(async () => view),
        setPublic: vi.fn(async (access: McpPublicAccess) => { view = { ...view, public: access }; return access; }),
        createKey: vi.fn(async (input: McpKeyInput) => {
            const key: McpKeyView = { id: 'k2', ...input, createdAt: '2026-12-11T10:00:00.000Z', createdBy: 'bea' };
            view = { ...view, keys: [...view.keys, key] };
            return { key, secret: 'agx_once_only' };
        }),
        updateKey: vi.fn(async (id: string, input: McpKeyInput) => { const key = { ...view.keys.find((k) => k.id === id)!, ...input }; view = { ...view, keys: view.keys.map((k) => (k.id === id ? key : k)) }; return key; }),
        revokeKey: vi.fn(async (id: string) => { view = { ...view, keys: view.keys.filter((k) => k.id !== id) }; }),
    };
    // A backend whose server answers nothing, but the MCP page.
    const base = createAgenticoBackend({ baseUrl: 'https://host.test/api', fetch: (async () => new Response('{}', { status: 404 })) as typeof fetch });
    return { backend: { ...base, mcpAccess: client } as unknown as AgenticoBackend, client };
}

const wrap = (backend: AgenticoBackend) => ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
        <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
            <I18nProvider><AgenticoProvider settings={{ backend }} route={{ path: '/', defaults }}>{children}</AgenticoProvider></I18nProvider>
        </DataProvider>
    </MemoryRouter>
);

const switchOf = (scope: HTMLElement, name: string) => within(scope).getByLabelText(name) as HTMLInputElement;

afterEach(() => { cleanup(); registerSubagents([]); registerCrossAgentTools(); });

describe('the page MCP', () => {
    it('shows the server, the public access, the chat and the keys', async () => {
        registerAll();
        render(<AgenticoMcpSettings />, { wrapper: wrap(fakeBackend().backend) });
        await screen.findByText('https://cms.example/mcp');
        const server = document.querySelector('[data-mcp-server]')!;
        expect(server.textContent).toContain('key only');
        expect(server.textContent).toContain('2 subagents');
        expect(server.textContent).toContain('1 tools write');
        expect(document.querySelector('[data-mcp-access="public"]')!.closest('tr')!.textContent).toContain('none');
        expect(document.querySelector('[data-mcp-access="chat"]')!.closest('tr')!.textContent).toContain('Those offered by the Pages');
        const key = document.querySelector('[data-mcp-access="k1"]')!.closest('tr')!;
        expect(key.textContent).toContain('All subagents and tools');
        expect(key.textContent).toContain('never');
    });

    it('the public access: only readers, Save on once something changed', async () => {
        registerAll();
        const { backend, client } = fakeBackend();
        render(<AgenticoMcpSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('Anyone, without a key'));
        const dialog = await screen.findByRole('dialog', { name: 'Public access' });
        const save = within(dialog).getByRole('button', { name: 'Save' });
        expect(save).toBeDisabled();
        expect(switchOf(dialog, 'write_redirects').disabled).toBe(true);
        // A subagent that uses a tool that writes writes too.
        expect(within(dialog).getAllByText('writes: cannot be public')).toHaveLength(2);
        expect(switchOf(dialog, 'Redirects manager').disabled).toBe(true);
        fireEvent.click(switchOf(dialog, 'Active'));
        fireEvent.click(switchOf(dialog, 'All: Tools'));
        fireEvent.click(switchOf(dialog, 'Theme extractor'));
        expect(save).not.toBeDisabled();
        fireEvent.click(save);
        await waitFor(() => expect(client.setPublic).toHaveBeenCalledWith({ enabled: true, subagents: ['theme'], tools: ['read_sitemap'] }));
    });

    it('a new key: name, set and expiry; then the key, shown once', async () => {
        registerAll();
        const { backend, client } = fakeBackend();
        render(<AgenticoMcpSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByRole('button', { name: 'Key' }));
        const dialog = await screen.findByRole('dialog', { name: 'New API key' });
        const create = within(dialog).getByRole('button', { name: 'Create the key' });
        expect(create).toBeDisabled();
        fireEvent.change(within(dialog).getByLabelText(/Name/), { target: { value: "Anna's IDE" } });
        fireEvent.click(switchOf(dialog, 'All: Subagents'));
        fireEvent.change(within(dialog).getByLabelText('Organization'), { target: { value: 'acme' } });
        fireEvent.click(create);
        await waitFor(() => expect(client.createKey).toHaveBeenCalled());
        const input = client.createKey.mock.calls[0]![0];
        expect(input).toMatchObject({ name: "Anna's IDE", kind: 'ide', organization: 'acme', subagents: ['theme', 'redirects'], tools: [] });
        expect(Date.parse(input.expiresAt!) - Date.now()).toBeGreaterThan(89 * 86_400_000);
        const shown = await screen.findByRole('dialog', { name: "Key of Anna's IDE" });
        expect(shown.querySelector('[data-mcp-secret]')!.textContent).toBe('agx_once_only');
        fireEvent.click(within(shown).getByRole('button', { name: 'I copied the key' }));
        await waitFor(() => expect(screen.queryByText('agx_once_only')).toBeNull());
    });

    it('a key is revoked from its danger zone', async () => {
        registerAll();
        const { backend, client } = fakeBackend();
        render(<AgenticoMcpSettings />, { wrapper: wrap(backend) });
        fireEvent.click(await screen.findByText('runner-a'));
        const dialog = await screen.findByRole('dialog', { name: 'runner-a' });
        expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
        fireEvent.click(within(dialog).getByRole('button', { name: 'Revoke' }));
        const confirm = await screen.findByText('Revoke the key runner-a?');
        const box = confirm.closest('[role="dialog"], [role="alertdialog"]') as HTMLElement ?? document.body;
        const buttons = within(box).getAllByRole('button', { name: 'Revoke' });
        fireEvent.click(buttons[buttons.length - 1]!);
        await waitFor(() => expect(client.revokeKey).toHaveBeenCalledWith('k1'));
    });

    it('read only for who is not the admin of Agentico', async () => {
        registerAll();
        render(<AgenticoMcpSettings />, { wrapper: wrap(fakeBackend(false).backend) });
        await screen.findByText('https://cms.example/mcp');
        expect(screen.queryByRole('button', { name: 'Key' })).toBeNull();
        expect(screen.getByText(/The admin of Agentico manages the server/)).toBeTruthy();
        fireEvent.click(screen.getByText('runner-a'));
        expect(screen.queryByRole('dialog', { name: 'runner-a' })).toBeNull();
    });

    it('the Tools say who reaches each through MCP', async () => {
        registerAll();
        render(<AgenticoToolsSettings />, { wrapper: wrap(fakeBackend().backend) });
        await waitFor(() => expect(screen.getByText('read_sitemap').closest('tr')!.textContent).toContain('1 key'));
    });
});
