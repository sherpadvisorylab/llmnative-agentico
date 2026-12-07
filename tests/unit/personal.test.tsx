import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoProvider, createAgenticoBackend, useAgenticoSettings } from '../../src';
import { createAgenticoServer, memoryStores, type AgenticoIdentity } from '../../src/server';

// CR-038 (AC3): the settings of the chats of a person and the chats of the organization on the server of Agentico:
// they follow the person to another browser, and stay in their organization.

const ANNA: AgenticoIdentity = { user: { id: 'anna' }, role: 'member', app: 'crm', organization: 'acme', project: 'crm' };
const BOB: AgenticoIdentity = { user: { id: 'bob' }, role: 'member', app: 'crm', organization: 'acme', project: 'crm' };
const EVE: AgenticoIdentity = { user: { id: 'eve' }, role: 'admin', app: 'crm', organization: 'other', project: 'crm' };

function setup(chats?: 'person') {
    let who = ANNA;
    const server = createAgenticoServer({ identity: async () => who, ...memoryStores(), platformName: 'Test', basePath: '/api', naming: 'organization', ...(chats ? { chats } : {}) });
    const fetchImpl = ((input: string | URL | Request, init?: RequestInit) => server.handle(new Request(input, init))) as typeof fetch;
    // Each call is another browser: nothing shared but the server.
    const browser = (identity: AgenticoIdentity) => {
        const backend = createAgenticoBackend({ baseUrl: 'https://host.test/api', fetch: ((input: string | URL | Request, init?: RequestInit) => { who = identity; return fetchImpl(input, init); }) as typeof fetch });
        return backend;
    };
    return { browser };
}

const chat = (entityId: string) => ({ scopeId: 'leads', subagentId: 'leadClassifier', entityId, activity: [], savedAt: 1, startedAt: 1, name: entityId, namedBy: 'person' as const, taskId: `t-${entityId}`, status: 'idle' }) as never;

afterEach(() => localStorage.clear());

describe('the settings and the chats on the server (AC3)', () => {
    it('keeps the settings of a person, read from another browser, and only theirs', async () => {
        const { browser } = setup();
        await browser(ANNA).settingsStore!().save({ defaultModel: 'p/strong', chatTitles: false });
        expect(await browser(ANNA).settingsStore!().load()).toEqual({ defaultModel: 'p/strong', chatTitles: false });
        expect(await browser(BOB).settingsStore!().load()).toEqual({});
        await expect(browser(ANNA).settingsStore!().save({ chatTitles: 'yes' } as never)).rejects.toThrow();
    });

    it('keeps the chats of a scope for the people of the organization, not for another', async () => {
        const { browser } = setup();
        await browser(ANNA).chats!().save(chat('L1'));
        await browser(ANNA).chats!().save(chat('L2'));
        expect((await browser(BOB).chats!().load('leads')).map((item) => item.entityId).sort()).toEqual(['L1', 'L2']);
        expect(await browser(EVE).chats!().load('leads')).toEqual([]);
        await browser(BOB).chats!().remove('leads', 'leadClassifier', 'L1');
        expect((await browser(ANNA).chats!().load('leads')).map((item) => item.entityId)).toEqual(['L2']);
    });

    it('with chats "person" each person sees only the chats they wrote', async () => {
        const { browser } = setup('person');
        await browser(ANNA).chats!().save(chat('L1'));
        await browser(BOB).chats!().save(chat('L2'));
        expect((await browser(ANNA).chats!().load('leads')).map((item) => item.entityId)).toEqual(['L1']);
        expect((await browser(BOB).chats!().load('leads')).map((item) => item.entityId)).toEqual(['L2']);
        await browser(BOB).chats!().remove('leads', 'leadClassifier', 'L1');
        expect((await browser(ANNA).chats!().load('leads')).map((item) => item.entityId)).toEqual(['L1']);
    });

    it('the panel reads the settings from the server, and moves there once what this browser had', async () => {
        const { browser } = setup();
        localStorage.setItem('llmnative.agentico.settings', JSON.stringify({ defaultModel: 'p/old' }));
        const backend = browser(ANNA);
        function Show() {
            const { settings } = useAgenticoSettings();
            return <span>{settings.defaultModel ?? 'none'}</span>;
        }
        render(
            <MemoryRouter>
                <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
                    <I18nProvider><AgenticoProvider settings={{ backend }}><Show /></AgenticoProvider></I18nProvider>
                </DataProvider>
            </MemoryRouter>,
        );
        expect(await screen.findByText('p/old')).toBeInTheDocument();
        await waitFor(async () => expect(await browser(ANNA).settingsStore!().load()).toEqual({ defaultModel: 'p/old' }));
    });
});
