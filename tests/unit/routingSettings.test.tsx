import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { z } from 'zod';
import {
    AgenticoProvider,
    registerCrossAgentTools,
    registerSubagents,
    useAgentico,
    type AgenticoRoute,
    type AgenticoRouting,
    type AgenticoRoutingChanges,
    type SubagentManifest,
} from '../../src';
import { AgenticoPagesSettings, AgenticoSubagentsSettings, AgenticoToolsSettings, pageRuleFromForm } from '../../src/presentation/AgenticoRoutingSettings';

// CR-023 / CR-050: the routing kept by the host store, and the tabs Subagents, Tools and Pages of the settings.

const defaults: AgenticoRouting = {
    pages: [
        { id: 'pages', label: 'Page editor', patterns: ['^/pages/(?<pageId>[^/]+)$'], context: 'Editing {pageId}', subagents: ['theme'] },
        { id: 'all', patterns: ['^/redirects'], subagents: ['redirects'] },
    ],
    fallback: { context: 'Somewhere in the app.' },
};

function manifest(id: string, label: string, crossAgentToolIds: string[] = []): SubagentManifest {
    return {
        id, label, icon: 'bot', description: `${label} does things.`, indexPath: `/${id}`, destinationIds: [], crossAgentToolIds,
        commands: [{ name: 'run', summary: 'Run', inputSchema: z.object({ url: z.string().describe('The site') }), outputSchema: z.object({ mapping: z.array(z.string()).describe('The redirects found'), total: z.number().optional() }), describeOutput: () => id }],
        definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
        toParams: (input) => input,
    };
}

function memoryStore(initial: AgenticoRoutingChanges | null = null) {
    let kept = initial;
    return { load: vi.fn(async () => kept), save: vi.fn(async (changes: AgenticoRoutingChanges) => { kept = changes; }) };
}

const wrap = (route: AgenticoRoute) => ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
        <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
            <I18nProvider><AgenticoProvider route={route}>{children}</AgenticoProvider></I18nProvider>
        </DataProvider>
    </MemoryRouter>
);

function registerAll() {
    registerSubagents([manifest('theme', 'Theme extractor', ['scrape_page']), manifest('redirects', 'Redirects manager', ['read_sitemap'])]);
    registerCrossAgentTools(() => [
        { name: 'read_sitemap', description: 'Reads a sitemap.', inputSchema: z.object({ url: z.string().describe('The sitemap') }), outputSchema: z.object({ paths: z.array(z.string()).describe('The paths in it') }), effect: 'read', execute: async () => ({ paths: [] }) },
        { name: 'scrape_page', description: 'Scrapes a page.', inputSchema: z.object({}), outputSchema: z.object({}), effect: 'write', execute: async () => ({}) },
    ]);
}

afterEach(() => { cleanup(); registerSubagents([]); registerCrossAgentTools(); });

describe('routing kept by the host store', () => {
    it('loads the changes over the defaults, and saves only the differences', async () => {
        registerAll();
        const store = memoryStore({ pages: [{ id: 'pages', patterns: ['^/pages/(?<pageId>[^/]+)$'], context: 'Changed {pageId}', subagents: ['theme', 'redirects'] }] });
        const { result } = renderHook(() => useAgentico(), { wrapper: wrap({ path: '/pages/home', defaults, store }) });
        await waitFor(() => expect(result.current.route?.context).toBe('Changed home'));
        expect(result.current.routing.pages.map((r) => r.origin)).toEqual(['modified', 'default']);
        expect(result.current.route?.subagentIds).toEqual(['theme', 'redirects']);
        expect(result.current.route?.toolNames.sort()).toEqual(['read_sitemap', 'scrape_page']);

        await act(async () => { await result.current.routing.save!(defaults); });
        expect(store.save).toHaveBeenLastCalledWith({});
        expect(result.current.route?.context).toBe('Editing home');
        expect(result.current.route?.subagentIds).toEqual(['theme']);
    });

    it('without a store, or read-only: shown, not changed', () => {
        const { result } = renderHook(() => useAgentico(), { wrapper: wrap({ path: '/x', defaults, store: memoryStore(), readOnly: true }) });
        expect(result.current.routing.save).toBeNull();
        expect(result.current.route?.page).toBeNull();
        expect(result.current.route?.context).toBe('Somewhere in the app.');
    });
});

describe('the tabs', () => {
    it('Subagents as the prototype: a row per subagent with where the chat offers it and its tools', async () => {
        registerAll();
        render(<AgenticoSubagentsSettings />, { wrapper: wrap({ path: '/pages/home', defaults }) });
        const theme = screen.getByText('Theme extractor').closest('tr')!;
        // CR-090: the column says how it is used; the pages that offer it are in its sheet.
        expect(within(theme).getByText('Chat')).toBeTruthy();
        expect(theme.textContent).toContain('1 tool');
        const redirects = screen.getByText('Redirects manager').closest('tr')!;
        expect(redirects.textContent).toContain('1 tool');
        expect(within(redirects).getByText('Chat')).toBeTruthy();
        // "Try a path" is gone (a playground of its own will test paths).
        expect(screen.queryByText('Try a path')).toBeNull();
    });

    it('"Try a path" is on none of the three tabs', () => {
        registerAll();
        const tools = render(<AgenticoToolsSettings />, { wrapper: wrap({ path: '/pages/home', defaults }) });
        expect(screen.queryByText('Try a path')).toBeNull();
        tools.unmount();
        render(<AgenticoPagesSettings />, { wrapper: wrap({ path: '/pages/home', defaults }) });
        expect(screen.queryByText('Try a path')).toBeNull();
    });

    it('Subagents: a row opens the subagent — its commands, where it is offered, its tools as switches; Save only once something changed', async () => {
        registerAll();
        const store = memoryStore();
        render(<AgenticoSubagentsSettings />, { wrapper: wrap({ path: '/pages/home', defaults, store }) });
        await waitFor(() => expect(store.load).toHaveBeenCalled());
        fireEvent.click(screen.getByText('Redirects manager'));
        const dialog = await screen.findByRole('dialog', { name: 'Redirects manager' });
        expect(within(dialog).getByText('/redirects run')).toBeTruthy();
        // The contract of the command: its input and its output, from their schemas (CR-048: both required).
        expect(within(dialog).getByText('url')).toBeTruthy();
        expect(within(dialog).getByText('The site')).toBeTruthy();
        expect(within(dialog).getByText('mapping')).toBeTruthy();
        expect(within(dialog).getByText('string[]')).toBeTruthy();
        expect(within(dialog).getByText('The redirects found')).toBeTruthy();
        expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
        // CR-050: where = the page rules, a switch each, the final rule last.
        const where = within(dialog).getByRole('region', { name: 'Where the chat offers it' });
        expect(within(where).getByText('All other pages')).toBeTruthy();
        fireEvent.click(within(where).getByLabelText('Page editor'));
        fireEvent.click(within(dialog).getByLabelText('Scrape page'));
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });
        await waitFor(() => expect(store.save).toHaveBeenCalled());
        expect(store.save.mock.calls[0][0]).toEqual({
            pages: [{ ...defaults.pages![0], subagents: ['theme', 'redirects'] }],
            subagents: { redirects: { tools: ['read_sitemap', 'scrape_page'] } },
        });
    });

    it('Tools as the prototype (CR-049): filtered by effect; a row opens the tool, its parameters, result and help as a CLI; who uses it is saved', async () => {
        registerAll();
        const store = memoryStore();
        render(<AgenticoToolsSettings />, { wrapper: wrap({ path: '/pages/home', defaults, store }) });
        await waitFor(() => expect(store.load).toHaveBeenCalled());
        expect(screen.getByText('read_sitemap').closest('tr')!.textContent).toContain('Redirects manager');
        fireEvent.click(screen.getByRole('button', { name: 'Write' }));
        expect(screen.queryByText('read_sitemap')).toBeNull();
        expect(screen.getByText('scrape_page')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'All' }));
        fireEvent.click(screen.getByText('read_sitemap'));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText('The sitemap')).toBeTruthy();
        expect(within(dialog).getByText('The paths in it')).toBeTruthy();
        expect(within(dialog).getByText(/USAGE\s+read_sitemap --url <string>/)).toBeTruthy();
        expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
        fireEvent.click(within(dialog).getByLabelText('Theme extractor'));
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });
        await waitFor(() => expect(store.save).toHaveBeenCalled());
        expect(store.save.mock.calls[0][0].subagents?.theme?.tools).toEqual(['scrape_page', 'read_sitemap']);
    });

    it('Tools: a box per tool with the subagents that use it', async () => {
        registerAll();
        render(<AgenticoToolsSettings />, { wrapper: wrap({ path: '/pages/home', defaults }) });
        expect(screen.getByText('Reads a sitemap.')).toBeTruthy();
        expect(screen.getByText('Redirects manager')).toBeTruthy();
        expect(screen.getByText('Theme extractor')).toBeTruthy();
    });

    it('Pages as the prototype (CR-050): the rules in a table with their subagents, the final rule last', async () => {
        registerAll();
        render(<AgenticoPagesSettings />, { wrapper: wrap({ path: '/pages/home', defaults }) });
        const editor = screen.getByText('Page editor').closest('tr')!;
        expect(editor.textContent).toContain('^/pages/(?<pageId>[^/]+)$');
        expect(editor.textContent).toContain('Editing {pageId}');
        expect(editor.textContent).toContain('Theme extractor');
        const last = screen.getByText('All other pages').closest('tr')!;
        expect(last.textContent).toContain('when no page matches');
        expect(last.textContent).toContain('Somewhere in the app.');
        expect(last.textContent).toContain('none');
    });

    it('Pages: a rule opens its modal, Save only once something changed', async () => {
        registerAll();
        const store = memoryStore();
        render(<AgenticoPagesSettings />, { wrapper: wrap({ path: '/pages/home', defaults, store }) });
        await waitFor(() => expect(store.load).toHaveBeenCalled());
        fireEvent.click(screen.getByText('Page editor'));
        const dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText('Page')).toBeTruthy();
        expect(within(dialog).getByText('Subagents offered in chat')).toBeTruthy();
        const save = within(dialog).getByRole('button', { name: 'Save' });
        expect(save).toBeDisabled();
        fireEvent.change(within(dialog).getByLabelText('Context for the model'), { target: { value: 'Now {pageId}' } });
        await waitFor(() => expect(save).not.toBeDisabled());
        await act(async () => { fireEvent.click(save); });
        await waitFor(() => expect(store.save).toHaveBeenCalled());
        expect(store.save.mock.calls[0][0]).toEqual({ pages: [{ ...defaults.pages![0], context: 'Now {pageId}' }] });
    });

    it('Pages: a new rule goes last, its id from its name; the final rule has its own modal', async () => {
        registerAll();
        const store = memoryStore();
        render(<AgenticoPagesSettings />, { wrapper: wrap({ path: '/pages/home', defaults, store }) });
        await waitFor(() => expect(store.load).toHaveBeenCalled());
        fireEvent.click(screen.getByRole('button', { name: 'Page' }));
        let dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
        fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Lead è nuovo' } });
        fireEvent.change(within(within(dialog).getByRole('group', { name: 'Paths (regular expressions)' })).getByDisplayValue('^/'), { target: { value: '^/lead' } });
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });
        await waitFor(() => expect(store.save).toHaveBeenCalledTimes(1));
        expect(store.save.mock.calls[0][0].pages).toEqual([{ id: 'lead-e-nuovo', label: 'Lead è nuovo', patterns: ['^/lead'] }]);
        expect(store.save.mock.calls[0][0].pageOrder).toEqual(['pages', 'all', 'lead-e-nuovo']);

        fireEvent.click(screen.getByText('All other pages'));
        dialog = await screen.findByRole('dialog');
        expect(within(dialog).getByText('Final page')).toBeTruthy();
        expect(within(dialog).queryByLabelText('Name')).toBeNull();
        fireEvent.change(within(dialog).getByLabelText('Context for the model'), { target: { value: 'Elsewhere.' } });
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Save' })); });
        await waitFor(() => expect(store.save).toHaveBeenCalledTimes(2));
        expect(store.save.mock.calls[1][0].fallback).toEqual({ context: 'Elsewhere.' });
    });

    it('pageRuleFromForm leaves empty optional fields out; the switch Active off disables the rule', () => {
        expect(pageRuleFromForm({ id: ' r ', label: '', patterns: [' ^/a$ '], flags: '', context: '', active: 'true', subagents: [] })).toEqual({ id: 'r', patterns: ['^/a$'] });
        expect(pageRuleFromForm({ id: 'r', patterns: ['^/a$'], active: 'true', subagents: ['theme', 'theme'] })).toEqual({ id: 'r', patterns: ['^/a$'], subagents: ['theme'] });
        // Switched off: disabled. The flags of a rule written in code are kept, not shown.
        expect(pageRuleFromForm({ id: 'r', label: 'R', patterns: ['^/a$'], flags: 'i', context: 'C', active: '' }))
            .toEqual({ id: 'r', label: 'R', patterns: ['^/a$'], flags: 'i', context: 'C', disabled: true });
    });
});
