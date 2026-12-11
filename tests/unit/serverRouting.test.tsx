import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoProvider, createAgenticoBackend, matchAgenticoPage, useAgentico, type AgenticoRouting } from '../../src';
import { createAgenticoServer, memoryStores, type AgenticoIdentity } from '../../src/server';

// CR-038 (AC4): the Pages of an app on the server of Agentico — changed by the platform, the same for every
// organization of the app; the rule that holds on a path is the first that matches.

const PLATFORM: AgenticoIdentity = { user: { id: 'ops' }, role: 'platform', app: 'cms', organization: 'acme' };
const ACME: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app: 'cms', organization: 'acme' };
const OTHER: AgenticoIdentity = { user: { id: 'eve' }, role: 'member', app: 'cms', organization: 'other' };

const defaults: AgenticoRouting = { pages: [{ id: 'site', label: 'Site', patterns: ['^/sites/(?<site>[^/]+)$'], context: 'The site {site}.' }] };

function setup() {
    let who = PLATFORM;
    const server = createAgenticoServer({ identity: async () => who, ...memoryStores(), platformName: 'Test', basePath: '/api', naming: 'organization' });
    const browser = (identity: AgenticoIdentity) => createAgenticoBackend({ baseUrl: 'https://host.test/api', fetch: ((input: string | URL | Request, init?: RequestInit) => { who = identity; return server.handle(new Request(input, init)); }) as typeof fetch });
    return { browser };
}

function Show() {
    const { routing } = useAgentico();
    return <span>{`${routing.save ? 'editable' : 'read-only'} · ${routing.pages.map((rule) => `${rule.id}:${rule.context}`).join(' | ')}`}</span>;
}

const panel = (backend: ReturnType<typeof createAgenticoBackend>) => render(
    <MemoryRouter>
        <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
            <I18nProvider><AgenticoProvider settings={{ backend }} route={{ path: '/sites/blog', defaults }}><Show /></AgenticoProvider></I18nProvider>
        </DataProvider>
    </MemoryRouter>,
);

describe('the Pages on the server (AC4)', () => {
    it('a rule changed by the platform holds for every organization of the app; only the platform changes them', async () => {
        const { browser } = setup();
        const changes = { pages: [{ id: 'site', label: 'Site', patterns: ['^/sites/(?<site>[^/]+)$'], context: 'The website {site}.' }, { id: 'home', patterns: ['^/$'], context: 'Home.' }] };
        await browser(PLATFORM).routingStore!().save(changes);
        expect(await browser(OTHER).routingStore!().load()).toEqual(changes);
        await expect(browser(ACME).routingStore!().save({})).rejects.toThrow();
        await expect(browser(PLATFORM).routingStore!().save({ pages: [{ id: 'x', patterns: ['('] }] })).rejects.toThrow();
        expect(matchAgenticoPage(changes.pages, '/sites/blog')).toMatchObject({ rule: { id: 'site' }, context: 'The website blog.' });
    });

    it('the panel uses them, editable by the platform and read-only for the others', async () => {
        const { browser } = setup();
        await browser(PLATFORM).routingStore!().save({ pages: [{ id: 'site', label: 'Site', patterns: ['^/sites/(?<site>[^/]+)$'], context: 'The website {site}.' }] });
        const first = panel(browser(OTHER));
        await waitFor(() => expect(screen.getByText('read-only · site:The website {site}.')).toBeInTheDocument());
        first.unmount();
        panel(browser(PLATFORM));
        await waitFor(() => expect(screen.getByText('editable · site:The website {site}.')).toBeInTheDocument());
    });
});
