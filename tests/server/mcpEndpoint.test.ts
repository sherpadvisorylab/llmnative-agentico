// @vitest-environment node
// CR-053: the MCP endpoint of an app — JSON-RPC over HTTP, what a key or the public access opens, the writes held for a
// person in the queue To review.
import { describe, expect, it } from 'vitest';
import { createAgenticoServer, memoryStores, type AgentServerTool, type AgentSpec, type AgenticoIdentity } from '../../src/server';

const echo: AgentSpec = {
    id: 'echo',
    label: 'Echo',
    version: '1',
    description: 'Says it back.',
    commands: [{ name: 'say', summary: 'Repeats the text', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }, outputSchema: { type: 'object', properties: { said: { type: 'string' } } } }],
};
const noter: AgentSpec = {
    id: 'noter',
    label: 'Noter',
    version: '1',
    tools: ['save_note'],
    commands: [{ name: 'note', summary: 'Saves a note', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }, outputSchema: { type: 'object' } }],
};

function setup() {
    const stores = memoryStores();
    const saved: unknown[] = [];
    const tools: AgentServerTool[] = [
        { name: 'read_page', description: 'Reads a page.', inputSchema: { type: 'object', required: ['url'], properties: { url: { type: 'string' } } }, outputSchema: { type: 'object', properties: { title: { type: 'string' } } }, effect: 'read', execute: async (input) => ({ title: `Title of ${String(input.url)}` }) },
        { name: 'save_note', description: 'Saves a note.', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }, outputSchema: { type: 'object', properties: { saved: { type: 'boolean' } } }, effect: 'write', execute: async (input) => { saved.push(input); return { saved: true }; } },
    ];
    const platform: AgenticoIdentity = { user: { id: 'ops' }, role: 'platform', app: 'cms' };
    const admin: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app: 'cms', organization: 'acme' };
    let who: AgenticoIdentity = platform;
    const server = createAgenticoServer({
        identity: async () => who,
        records: stores.records,
        secrets: stores.secrets,
        platformName: 'Test',
        basePath: '/api',
        naming: 'organization',
        mcpApp: 'cms',
        tenants: async () => [{ id: 'acme', name: 'Acme' }],
        agents: {
            code: [
                { spec: echo, execute: async ({ input }) => ({ status: 'ok', result: { said: String(input.text) }, confidence: 1 }) },
                { spec: noter, execute: async ({ input, tools: gate }) => ({ status: 'ok', result: await gate.call('save_note', { text: input.text }), confidence: 1 }) },
            ],
            tools,
        },
    });
    const page = async (as: AgenticoIdentity, method: string, path: string, body?: unknown) => {
        who = as;
        const response = await server.handle(new Request(`https://cms.example/api${path}`, { method, ...(body !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }));
        return { status: response.status, json: await response.json() as any };
    };
    let next = 1;
    const mcp = async (method: string, params: unknown = {}, key?: string) => {
        const response = await server.handle(new Request('https://cms.example/api/mcp', {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(key ? { authorization: `Bearer ${key}` } : {}) },
            body: JSON.stringify({ jsonrpc: '2.0', id: next++, method, params }),
        }));
        const text = await response.text();
        return { status: response.status, json: (text ? JSON.parse(text) : undefined) as any };
    };
    const makeKey = async (key: Record<string, unknown>) => (await page(platform, 'POST', '/mcp-access/keys', { key: { name: 'k', kind: 'ide', expiresAt: null, ...key } })).json.secret as string;
    return { server, page, mcp, makeKey, platform, admin, saved };
}

describe('the MCP endpoint', () => {
    it('the page lists what the server exposes, and who writes', async () => {
        const { page, platform } = setup();
        const view = (await page(platform, 'GET', '/mcp-access')).json;
        expect(view.catalog).toEqual({
            subagents: [{ id: 'echo', label: 'Echo', writes: false }, { id: 'noter', label: 'Noter', writes: true }],
            tools: [{ id: 'read_page', label: 'read_page', writes: false }, { id: 'save_note', label: 'save_note', writes: true }],
        });
        expect(view.organizations).toEqual([{ id: 'acme', name: 'Acme' }]);
    });

    it('without a key and without public access: 401; a wrong key: 401', async () => {
        const { mcp } = setup();
        expect((await mcp('initialize')).status).toBe(401);
        expect((await mcp('initialize', {}, 'agx_nope')).status).toBe(401);
    });

    it('initialize, ping, notifications and a method it does not know', async () => {
        const { mcp, makeKey, server } = setup();
        const key = await makeKey({});
        const init = await mcp('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '1' } }, key);
        expect(init.json.result).toMatchObject({ protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'agentico-cms' } });
        expect((await mcp('ping', {}, key)).json.result).toEqual({});
        const note = await server.handle(new Request('https://cms.example/api/mcp', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }));
        expect(note.status).toBe(202);
        expect((await mcp('resources/list', {}, key)).json.error.code).toBe(-32601);
        expect((await server.handle(new Request('https://cms.example/api/mcp', { headers: { authorization: `Bearer ${key}` } }))).status).toBe(405);
    });

    it('a key sees and calls only its own set', async () => {
        const { mcp, makeKey } = setup();
        const key = await makeKey({ subagents: ['echo'], tools: ['read_page'] });
        const listed = (await mcp('tools/list', {}, key)).json.result.tools;
        expect(listed.map((tool: { name: string }) => tool.name)).toEqual(['echo__say', 'read_page']);
        expect(listed[0]).toMatchObject({ inputSchema: { type: 'object', required: ['text'] }, annotations: { readOnlyHint: true } });
        const read = (await mcp('tools/call', { name: 'read_page', arguments: { url: '/a' } }, key)).json.result;
        expect(read).toMatchObject({ structuredContent: { title: 'Title of /a' } });
        expect(read.isError).toBeUndefined();
        const said = (await mcp('tools/call', { name: 'echo__say', arguments: { text: 'hi' } }, key)).json.result;
        expect(said.structuredContent).toMatchObject({ status: 'ok', result: { said: 'hi' } });
        expect((await mcp('tools/call', { name: 'save_note', arguments: { text: 'x' } }, key)).json.error.code).toBe(-32602);
        expect((await mcp('tools/call', { name: 'read_page', arguments: {} }, key)).json.result.isError).toBe(true);
    });

    it('a write waits in the queue To review of the organization of the key, and runs when approved', async () => {
        const { mcp, makeKey, page, admin, saved } = setup();
        const key = await makeKey({ organization: 'acme', subagents: ['noter'], tools: ['save_note'] });
        const held = (await mcp('tools/call', { name: 'save_note', arguments: { text: 'hello' } }, key)).json.result.structuredContent;
        expect(held).toMatchObject({ status: 'needs-approval' });
        expect(saved).toEqual([]);
        const byAgent = (await mcp('tools/call', { name: 'noter__note', arguments: { text: 'again' } }, key)).json.result.structuredContent;
        expect(byAgent).toMatchObject({ status: 'needs-approval' });
        expect(saved).toEqual([]);
        const open = (await page(admin, 'GET', '/agents/-/reviews')).json.reviews;
        expect(open).toHaveLength(2);
        const approved = (await page(admin, 'POST', `/agents/-/reviews/${held.review}/approve`)).json.review;
        expect(approved).toMatchObject({ status: 'approved', applied: [{ tool: 'save_note', ok: true }] });
        expect(saved).toEqual([{ text: 'hello' }]);
    });

    it('the public access opens only readers, whatever was asked', async () => {
        const { mcp, page, platform } = setup();
        const set = (await page(platform, 'PUT', '/mcp-access/public', { public: { enabled: true, subagents: ['echo', 'noter'], tools: ['read_page', 'save_note'] } })).json.public;
        expect(set).toEqual({ enabled: true, subagents: ['echo'], tools: ['read_page'] });
        const listed = (await mcp('tools/list')).json.result.tools.map((tool: { name: string }) => tool.name);
        expect(listed).toEqual(['echo__say', 'read_page']);
        expect((await mcp('tools/call', { name: 'save_note', arguments: { text: 'x' } })).json.error.code).toBe(-32602);
    });

    it('a key cannot name an organization the app does not know', async () => {
        const { page, platform } = setup();
        expect((await page(platform, 'POST', '/mcp-access/keys', { key: { name: 'k', kind: 'app', organization: 'nobody', expiresAt: null } })).status).toBe(400);
    });
});
