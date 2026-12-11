// @vitest-environment node
// CR-052: the accesses of the MCP server of an app — the public access and the keys, kept by their fingerprint.
import { describe, expect, it } from 'vitest';
import { createAgenticoServer, createMcpAccess, MCP_ACCESS, mcpKeyHash, memoryStores, type AgenticoIdentity } from '../../src/server';

const ana: AgenticoIdentity = { user: { id: 'ana' }, role: 'member', project: 'cms', tenant: 'acme' };
const boss: AgenticoIdentity = { user: { id: 'bea' }, role: 'platform', project: 'cms' };
const DAY = 86_400_000;

function setup(start = Date.parse('2026-12-11T10:00:00.000Z')) {
    const stores = memoryStores();
    let now = start;
    let who: AgenticoIdentity = boss;
    const lines: string[] = [];
    const server = createAgenticoServer({
        identity: async () => who,
        records: stores.records,
        secrets: stores.secrets,
        platformName: 'Test CMS',
        basePath: '/api/agentico',
        now: () => now,
        log: (event, details) => lines.push(JSON.stringify({ event, ...details })),
    });
    const call = async (as: AgenticoIdentity, method: string, path: string, body?: unknown) => {
        who = as;
        const response = await server.handle(new Request(`https://host.test/api/agentico${path}`, { method, ...(body !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }));
        return { status: response.status, json: await response.json() as any, headers: response.headers };
    };
    return { server, call, stores, lines, at: (time: number) => { now = time; }, now: () => now };
}

describe('the MCP page of an app', () => {
    it('everyone reads it, with the address and nothing open; only the platform changes it', async () => {
        const { call } = setup();
        const read = await call(ana, 'GET', '/mcp-access');
        expect(read.json).toEqual({ url: 'https://host.test/api/agentico/mcp', public: { enabled: false, subagents: [], tools: [] }, keys: [], catalog: { subagents: [], tools: [] }, organizations: [], editable: false });
        expect((await call(boss, 'GET', '/mcp-access')).json.editable).toBe(true);
        expect((await call(ana, 'PUT', '/mcp-access/public', { public: { enabled: true, subagents: [], tools: ['read_page'] } })).status).toBe(403);
        expect((await call(ana, 'POST', '/mcp-access/keys', { key: { name: 'x', kind: 'ide', expiresAt: null } })).status).toBe(403);
    });

    it('the public access: on, with the readers chosen', async () => {
        const { call } = setup();
        const set = await call(boss, 'PUT', '/mcp-access/public', { public: { enabled: true, subagents: ['theme', 'theme'], tools: ['read_page'] } });
        expect(set.json.public).toEqual({ enabled: true, subagents: ['theme'], tools: ['read_page'] });
        expect((await call(ana, 'GET', '/mcp-access')).json.public).toEqual({ enabled: true, subagents: ['theme'], tools: ['read_page'] });
        expect((await call(boss, 'PUT', '/mcp-access/public', { public: { enabled: 'yes' } })).status).toBe(400);
    });

    it('a key is given once, kept by its fingerprint only, and never logged', async () => {
        const { call, stores, lines, now } = setup();
        const made = await call(boss, 'POST', '/mcp-access/keys', { key: { name: 'IDE di Anna', kind: 'ide', subagents: ['theme'], tools: ['read_page'], expiresAt: new Date(now() + 90 * DAY).toISOString() } });
        expect(made.status).toBe(201);
        expect(made.headers.get('cache-control')).toBe('no-store');
        expect(made.json.secret).toMatch(/^agx_[\w-]{40,}$/);
        expect(made.json.key).toMatchObject({ name: 'IDE di Anna', kind: 'ide', subagents: ['theme'], tools: ['read_page'], createdBy: 'bea' });
        const kept = JSON.stringify(await stores.records.list(MCP_ACCESS));
        expect(kept).not.toContain(made.json.secret);
        expect(kept).toContain(await mcpKeyHash(made.json.secret));
        expect(lines.join('\n')).not.toContain(made.json.secret);
        const page = (await call(ana, 'GET', '/mcp-access')).json;
        expect(page.keys).toHaveLength(1);
        expect(JSON.stringify(page)).not.toContain('hash');
    });

    it('a key opens what it was made with, until it expires or is revoked', async () => {
        const { call, server, at, now } = setup();
        const made = (await call(boss, 'POST', '/mcp-access/keys', { key: { name: 'runner-a', kind: 'runner', subagents: ['theme'], tools: [], expiresAt: new Date(now() + 30 * DAY).toISOString() } })).json;
        expect(await server.verifyMcpKey('cms', made.secret)).toMatchObject({ id: made.key.id, subagents: ['theme'] });
        expect((await call(ana, 'GET', '/mcp-access')).json.keys[0].lastUsedAt).toBe(new Date(now()).toISOString());
        expect(await server.verifyMcpKey('cms', 'agx_wrong')).toBeNull();
        expect(await server.verifyMcpKey('crm', made.secret)).toBeNull();
        at(now() + 31 * DAY);
        expect(await server.verifyMcpKey('cms', made.secret)).toBeNull();
        at(now() - 31 * DAY);
        expect((await call(boss, 'DELETE', `/mcp-access/keys/${made.key.id}`)).status).toBe(200);
        expect(await server.verifyMcpKey('cms', made.secret)).toBeNull();
        expect((await call(boss, 'DELETE', `/mcp-access/keys/${made.key.id}`)).status).toBe(404);
    });

    it('a key changes its name, set and expiry, not the key; an expiry kept may be past', async () => {
        const { call, server, at, now } = setup();
        const expiresAt = new Date(now() + DAY).toISOString();
        const made = (await call(boss, 'POST', '/mcp-access/keys', { key: { name: 'app', kind: 'app', subagents: [], tools: ['read_page'], expiresAt } })).json;
        at(now() + 2 * DAY);
        const changed = await call(boss, 'PUT', `/mcp-access/keys/${made.key.id}`, { key: { name: 'App di fatturazione', kind: 'app', subagents: ['theme'], tools: [], expiresAt } });
        expect(changed.json.key).toMatchObject({ name: 'App di fatturazione', subagents: ['theme'], tools: [], expiresAt });
        expect((await call(boss, 'PUT', `/mcp-access/keys/${made.key.id}`, { key: { name: 'x', kind: 'app', expiresAt: new Date(now() - 3 * DAY).toISOString() } })).status).toBe(400);
        const renewed = await call(boss, 'PUT', `/mcp-access/keys/${made.key.id}`, { key: { name: 'x', kind: 'app', tools: ['read_page'], expiresAt: null } });
        expect(renewed.json.key.expiresAt).toBeNull();
        expect(await server.verifyMcpKey('cms', made.secret)).toMatchObject({ name: 'x' });
    });

    it('refuses a key without a name, with a past expiry or with ids that are not ids', async () => {
        const { call, now } = setup();
        expect((await call(boss, 'POST', '/mcp-access/keys', { key: { name: ' ', kind: 'ide', expiresAt: null } })).status).toBe(400);
        expect((await call(boss, 'POST', '/mcp-access/keys', { key: { name: 'a', kind: 'ide', expiresAt: new Date(now() - 1).toISOString() } })).status).toBe(400);
        expect((await call(boss, 'POST', '/mcp-access/keys', { key: { name: 'a', kind: 'ide', tools: ['a b'], expiresAt: null } })).status).toBe(400);
    });

    it('the address can be given by the host', async () => {
        const stores = memoryStores();
        const server = createAgenticoServer({ identity: async () => boss, records: stores.records, secrets: stores.secrets, platformName: 'x', mcpUrl: 'https://cms.example/mcp' });
        const response = await server.handle(new Request('https://internal.run/mcp-access'));
        expect((await response.json() as { url: string }).url).toBe('https://cms.example/mcp');
    });

    it('the last use is written at most once a minute', async () => {
        const stores = memoryStores();
        let now = Date.parse('2026-12-11T10:00:00.000Z');
        let puts = 0;
        const records = { ...stores.records, put: async (collection: string, record: { id: string }) => { puts += 1; await stores.records.put(collection, record); } };
        const access = createMcpAccess({ records, now: () => new Date(now) });
        const { secret } = await access.createKey('cms', { name: 'a', kind: 'ide', expiresAt: null }, 'bea');
        puts = 0;
        await access.verify('cms', secret);
        now += 1_000;
        await access.verify('cms', secret);
        expect(puts).toBe(1);
        now += 60_000;
        await access.verify('cms', secret);
        expect(puts).toBe(2);
    });
});
