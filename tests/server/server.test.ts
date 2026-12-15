// @vitest-environment node
// CR-025: the server of Agentico end to end on `handle(Request)`, with the providers, the runner and the memory faked.
import { describe, expect, it } from 'vitest';
import type { AIProviderAdapter } from '@llmnative/react/server';
import { RunnerError } from '@llmnative/runner/client';
import { createAgenticoServer, memoryNamespace, memoryStores, scopeOf, type AgenticoIdentity, type RunnerConnection } from '../../src/server';

const ana: AgenticoIdentity = { user: { id: 'ana' }, role: 'member', project: 'cms', tenant: 'acme' };
const admin: AgenticoIdentity = { user: { id: 'adele' }, role: 'admin', project: 'cms', tenant: 'acme' };
const boss: AgenticoIdentity = { user: { id: 'bea' }, role: 'platform', project: 'cms' };

/** A runner that remembers what the fleet asked of it. */
function fakeRunner(options: { grantNeeded?: string[] } = {}) {
    opts.grantNeeded = options.grantNeeded;
    const calls: Array<{ what: string; args: unknown[] }> = [];
    const tenants: Array<{ id: string; name: string; createdAt: string }> = [];
    let approved = false;
    const connection = (url: string, key?: string): RunnerConnection => ({
        async pair(code, name, project) {
            calls.push({ what: 'pair', args: [url, code, name, project] });
            return { key: 'rk_platform_secret_cms', record: { id: 'pk1', kind: 'platform', name: name ?? '', permissions: [], createdAt: '', expiresAt: null, ...(typeof project === 'string' ? { project } : project?.app ? { app: project.app } : {}) }, version: '1.2.0' };
        },
        async requestPairing(name, project) {
            calls.push({ what: 'requestPairing', args: [url, name, project] });
            return { request: 'pr_secret_request', code: 'ABCD-EFGH', approveUrl: `${url}/console/?approve=ABCD-EFGH`, expiresAt: new Date(Date.now() + 600_000).toISOString(), interval: 2 };
        },
        async pollPairing(request) {
            calls.push({ what: 'pollPairing', args: [request] });
            return approved ? { status: 'approved', key: 'rk_platform_secret_cms', record: { id: 'pk1', kind: 'platform', name: 'x', permissions: [], createdAt: '', expiresAt: null }, version: '1.2.0' } : { status: 'pending' };
        },
        platform: {
            async status() {
                calls.push({ what: 'status', args: [key] });
                // CR-040: an address where no runner answers.
                if (url.includes('nobody')) throw new Error('unreachable');
                // #50 (runner 2.18): a runner built FROM llmnative-runner says its image.
                const image = url.includes('derived') ? { image: { repository: 'ghcr.io/acme/app-runner', version: '0.74.0' } } : {};
                return { version: '1.2.0', ...image, agentImage: 'x', load: { chats: 0, answering: 0, completions: 0, maxChats: 4 }, machine: { totalBytes: 1, availableBytes: 1, cpus: 2 }, tenants };
            },
            async tenants() { return tenants; },
            async createTenant(id, options) {
                calls.push({ what: 'createTenant', args: [id, options?.keyPermissions] });
                if (opts.grantNeeded?.includes(id)) throw new RunnerError(409, 'needs-grant');
                tenants.push({ id, name: options?.name ?? id, createdAt: '' });
                return { tenant: tenants.at(-1)!, key: `rk_secret_key_of_${id}`, keyRecord: { id: `k-${id}`, kind: 'project', tenant: id, name: 'x', permissions: [], createdAt: '', expiresAt: null } };
            },
            async createKey(tenant) { return { key: `rk_secret_key2_of_${tenant}`, record: { id: `k2-${tenant}`, kind: 'project', tenant, name: 'x', permissions: [], createdAt: '', expiresAt: null } }; },
            async revokeKey() { return true; },
            async revokePlatformKey(id) { calls.push({ what: 'revokePlatformKey', args: [id] }); return true; },
            // CR-034 (runner 2.5): the update by itself; a version the runner refuses as the same.
            async update(version: string) {
                calls.push({ what: 'update', args: [version] });
                if (version === '1.0.0') throw Object.assign(new Error('same'), { status: 409, code: 'same' });
                return { status: 'running' as const, from: '1.0.0', to: version, at: '2026-12-03T12:00:00.000Z' };
            },
            async updateState() { return { status: 'done' as const, from: '1.0.0', to: '2.5.0', at: '2026-12-03T12:01:00.000Z' }; },
        },
    });
    return { connection, calls, approve: () => { approved = true; } };
}
const opts: { grantNeeded?: string[] } = {};

/** A provider adapter that accepts the key `good-key` only. */
const fakeAdapter = async (provider: string, fields: Record<string, string>): Promise<AIProviderAdapter> => ({
    id: provider,
    label: provider,
    defaultModel: 'm',
    async validateApiKey() { return fields.apiKey === 'good-key' ? { valid: true } : { valid: false, error: 'rejected by the provider' }; },
    async getCapabilities() { return { models: [{ id: 'm1', name: 'Model 1' }] } as never; },
    async complete(request: unknown) { return { type: 'text', text: `answer to ${String((request as { prompt?: string }).prompt)}` } as never; },
} as unknown as AIProviderAdapter);

function setup(extra: { tenantOwned?: { runners?: boolean; memories?: boolean }; memoryKeyCopy?: boolean; naming?: 'legacy' | 'organization'; projects?: () => Promise<Array<{ id: string; name?: string }>> } = {}, runnerOptions: { grantNeeded?: string[] } = {}) {
    const stores = memoryStores();
    const runner = fakeRunner(runnerOptions);
    const fetched: Array<{ url: string; init: RequestInit }> = [];
    const runnerDefaults: Record<string, { model?: string; effort?: string }> = {};
    const lines: string[] = [];
    let who: AgenticoIdentity | null = ana;
    const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
        const url = String(input);
        fetched.push({ url, init });
        if (url.startsWith('https://memory.test/')) {
            const key = new Headers(init.headers).get('x-api-key');
            if (key !== 'mem-key') return new Response('{}', { status: 401 });
            if (url.endsWith('/search')) return Response.json({ results: [{ id: 'd1', chunk: 'a passage', similarity: 0.9, metadata: { title: 'Decision' } }] });
            if (url === 'https://memory.test/ns' && (init.method ?? 'GET') === 'GET') return Response.json({ namespaces: [{ id: 'x', namespace: 'cms-beta', documentCount: 1, memoryCount: 4, system: { createdAt: '2026-11-20T10:00:00Z' } }, { id: 'y', namespace: 'cms-acme', documentCount: 3, memoryCount: 0 }] });
            if (init.method === 'PATCH') return new Response('{}', { status: 404 });
            return Response.json({ id: 'doc-1' });
        }
        // The accounts of a namespace, as the runner lists them to its key (with fields the names never let through).
        // CR-034: the defaults of the tenant on the runner (2.4).
        if (url === 'https://runner.test/v1/defaults' && (init.method ?? 'GET') === 'GET') return Response.json({ defaults: runnerDefaults });
        if (url.startsWith('https://runner.test/v1/defaults/') && init.method === 'PUT') { const provider = decodeURIComponent(url.split('/').pop()!); const value = JSON.parse(new TextDecoder().decode(init.body as ArrayBuffer)); if (value.model || value.effort) runnerDefaults[provider] = value; else delete runnerDefaults[provider]; return Response.json({ defaults: runnerDefaults }); }
        if (url === 'https://runner.test/v1/accounts' && (init.method ?? 'GET') === 'GET') return Response.json({ scope: 'tenant', accounts: [{ provider: 'claude-code', id: 'a1', label: 'Max di Consuletica', at: '2026-12-01', scope: 'tenant', noCreditUntil: null, token: 'sk-ant-should-never-pass' }, { provider: 'opencode-go', id: 'b2', at: '2026-12-01', scope: 'tenant' }] });
        if (/^https:\/\/runner2?\.test\/v1\//.test(url)) return new Response('{"type":"done"}\n', { status: 200, headers: { 'content-type': 'application/x-ndjson' } });
        if (url.startsWith('https://api.openai.com/')) return Response.json({ ok: true });
        // CR-034 (runner 2.6): the API of a Coolify that knows the token `coolify-token` and the resource `svc123`.
        if (url.startsWith('https://coolify.test/api/v1/')) {
            if (new Headers(init.headers).get('authorization') !== 'Bearer coolify-token') return new Response('{}', { status: 401 });
            const path = url.slice('https://coolify.test/api/v1'.length);
            if (path === '/version') return new Response('4.0.0');
            if (path === '/services/svc123') return Response.json({ uuid: 'svc123', name: 'runner-cms' });
            if (path === '/services/svc123/envs' && (init.method ?? 'GET') === 'GET') return Response.json([{ key: 'MAX_CHATS', value: '6' }]);
            if (path === '/services/svc123/envs') return Response.json({ uuid: 'env1' }, { status: 201 });
            if (path === '/deploy?uuid=svc123' && init.method === 'POST') return Response.json({ deployments: [{ deployment_uuid: 'dep1' }] });
            return new Response('{}', { status: 404 });
        }
        // CR-034: the latest release of the runner, as npm has it.
        if (url === 'https://registry.npmjs.org/@llmnative%2frunner/latest') return Response.json({ name: '@llmnative/runner', version: '2.5.0' });
        // #50: the tags of the image of a runner built FROM llmnative-runner, behind the anonymous token of its registry.
        if (url === 'https://ghcr.io/v2/acme/app-runner/tags/list?n=1000') {
            if (new Headers(init.headers).get('authorization') !== 'Bearer anon') return new Response('{}', { status: 401, headers: { 'www-authenticate': 'Bearer realm="https://ghcr.io/token",service="ghcr.io",scope="repository:acme/app-runner:pull"' } });
            return Response.json({ name: 'acme/app-runner', tags: ['0.74.0', '0.75.0', '0.10.0', 'latest', '0.76.0-rc.1'] });
        }
        if (url === 'https://ghcr.io/token?service=ghcr.io&scope=repository%3Aacme%2Fapp-runner%3Apull') return Response.json({ token: 'anon' });
        return new Response('{}', { status: 404 });
    }) as typeof fetch;
    const server = createAgenticoServer({
        identity: async () => who,
        records: stores.records,
        secrets: stores.secrets,
        platformName: 'Test CMS',
        basePath: '/api/agentico',
        adapter: fakeAdapter,
        fetch: fetchImpl,
        connectRunner: runner.connection,
        tenants: async () => [{ id: 'acme', name: 'Acme' }, { id: 'beta', name: 'Beta' }],
        sessionHeaders: ['x-session'],
        ...extra,
        log: (event, details) => lines.push(JSON.stringify({ event, ...details })),
    });
    const call = async (as: AgenticoIdentity | null, method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
        who = as;
        const response = await server.handle(new Request(`https://host.test/api/agentico${path}`, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) }));
        const text = await response.text();
        let json: any = text;
        try { json = JSON.parse(text); } catch { /* a stream */ }
        return { status: response.status, json, text };
    };
    return { server, call, stores, runner, fetched, lines, runnerDefaults };
}

describe('the server of Agentico', () => {
    it('knows who asks: the namespace is <project>-<tenant>; nobody signed in gets nothing', async () => {
        const { call } = setup();
        expect((await call(null, 'GET', '/me')).status).toBe(401);
        expect((await call(ana, 'GET', '/me')).json).toMatchObject({ namespace: 'cms-acme', role: 'member' });
        expect((await call(boss, 'GET', '/me')).json.namespace).toBe('cms');
    });

    it('cloud connections: an admin connects a key the provider accepts; nobody ever reads it back', async () => {
        const { call, stores, lines } = setup();
        expect((await call(ana, 'POST', '/connections/openai', { fields: { apiKey: 'good-key' } })).status).toBe(403);
        expect((await call(admin, 'POST', '/connections/openai', { fields: { apiKey: 'bad-key' } })).json).toEqual({ ok: false, error: 'rejected by the provider' });
        expect((await call(admin, 'POST', '/connections/openai', { fields: { apiKey: 'good-key' } })).json).toEqual({ ok: true });
        const seen = await call(ana, 'GET', '/connections');
        expect(seen.json.providers.map((p: { id: string }) => p.id)).toEqual(['openai']);
        expect(seen.text).not.toContain('good-key');
        expect(lines.join('\n')).not.toContain('good-key');
        // Another namespace of the project: only the platform reaches it.
        expect((await call(admin, 'GET', '/connections?namespace=cms-beta')).status).toBe(403);
        expect((await call(boss, 'GET', '/connections?namespace=cms-beta')).json.providers).toEqual([]);
        expect((await call(boss, 'GET', '/connections?namespace=crm-x')).status).toBe(404);
        expect(JSON.stringify(await stores.records.list('agentico_connections'))).not.toContain('good-key');
        expect((await call(ana, 'GET', '/connections/openai/models')).json.models[0].id).toBe('m1');
        expect((await call(ana, 'POST', '/ai/complete', { provider: 'openai', request: { model: 'm1', prompt: 'hi' } })).json.result.text).toBe('answer to hi');
        expect((await call(ana, 'POST', '/ai/complete', { provider: 'mistral', request: { model: 'x', prompt: 'hi' } })).status).toBe(409);
    });

    it('the proxy puts the key of the namespace in only towards its provider', async () => {
        const { call, fetched } = setup();
        await call(admin, 'POST', '/connections/openai', { fields: { apiKey: 'good-key' } });
        const placeholder = 'llmnative-server-credential:cms-acme:openai';
        const proxy = (target: string, auth: string) => call(ana, 'GET', `/ai/proxy?url=${encodeURIComponent(target)}`, undefined, { authorization: auth, 'x-session': 'host-session', 'x-llmnative-proxy': '1' });
        const ok = await proxy('https://api.openai.com/v1/models', `Bearer ${placeholder}`);
        expect(ok.status).toBe(200);
        const sent = new Headers(fetched.at(-1)!.init.headers);
        expect([sent.get('authorization'), sent.get('x-session'), sent.get('x-llmnative-proxy')]).toEqual(['Bearer good-key', null, null]);
        expect((await proxy('https://evil.test/steal', `Bearer ${placeholder}`)).status).toBe(403);
        expect((await proxy('https://api.openai.com/v1/models', 'Bearer llmnative-server-credential:cms-beta:openai')).status).toBe(404);
    });

    it('runners: the platform connects one by asking it, with its project; a namespace goes on it; people reach it as themselves', async () => {
        const { call, runner, fetched, lines, stores, runnerDefaults } = setup();
        // Without tenantOwned the runners are the platform's: an admin is told so.
        expect((await call(admin, 'GET', '/runners')).status).toBe(403);
        const started = await call(boss, 'POST', '/runners/pairings', { url: 'https://runner.test' });
        expect(started.json).toMatchObject({ code: 'ABCD-EFGH' });
        expect(started.text).not.toContain('pr_secret_request');
        expect(runner.calls.find((c) => c.what === 'requestPairing')!.args).toEqual(['https://runner.test', 'Test CMS', 'cms']);
        expect((await call(boss, 'GET', `/runners/pairings/${started.json.id}`)).json).toEqual({ status: 'pending' });
        runner.approve();
        const approved = await call(boss, 'GET', `/runners/pairings/${started.json.id}`);
        expect(approved.json).toMatchObject({ status: 'approved', runner: { url: 'https://runner.test', name: 'runner.test' } });
        expect(approved.text).not.toContain('rk_platform');
        expect((await call(boss, 'GET', '/runners')).json.runners).toHaveLength(1);

        // CR-043: no default runner: a namespace put on none is told so; the platform puts it on one (tenant cms-acme, a key of its own).
        expect((await call(ana, 'GET', '/me')).json.hasRunner).toBe(false);
        const refused = await call(ana, 'POST', '/runner/v1/chats', { id: 'abcdef12', tools: [] });
        expect([refused.status, refused.json.error]).toEqual([409, 'no-runner']);
        const firstId = (await call(boss, 'GET', '/runners')).json.runners[0].id as string;
        expect((await call(boss, 'PUT', '/namespaces/cms-acme', { runnerId: firstId })).status).toBe(200);
        expect((await call(ana, 'GET', '/me')).json.hasRunner).toBe(true);
        const reply = await call(ana, 'POST', '/runner/v1/chats', { id: 'abcdef12', tools: [] });
        expect(reply.status).toBe(200);
        expect(runner.calls.find((c) => c.what === 'createTenant')!.args[0]).toBe('cms-acme');
        const sent = fetched.at(-1)!;
        expect(sent.url).toBe('https://runner.test/v1/chats');
        expect(new Headers(sent.init.headers).get('authorization')).toBe('Bearer rk_secret_key_of_cms-acme');
        expect(new Headers(sent.init.headers).get('x-runner-user')).toBe('ana');
        expect((await call(ana, 'GET', '/runner/v1/platform/status')).status).toBe(404);
        // The accounts of the namespace itself: its admins only, without a person.
        expect((await call(ana, 'GET', '/runner-namespace/v1/accounts')).status).toBe(403);
        await call(admin, 'GET', '/runner-namespace/v1/accounts');
        expect(new Headers(fetched.at(-1)!.init.headers).get('x-runner-user')).toBeNull();
        expect((await call(admin, 'POST', '/runner-namespace/v1/chats', {})).status).toBe(404);
        // CR-034: the names of the accounts of the namespace, for every person of it: provider, id and name, nothing else.
        const names = await call(ana, 'GET', '/runner-account-names');
        expect(names.json).toEqual({ accounts: [{ provider: 'claude-code', id: 'a1', label: 'Max di Consuletica' }, { provider: 'opencode-go', id: 'b2' }] });
        expect(names.text).not.toContain('sk-ant');
        expect(new Headers(fetched.at(-1)!.init.headers).get('x-runner-user')).toBeNull();
        // CR-034: the context of a message said by the server (where the work is), never by the browser; of the client only its run.
        await call(ana, 'POST', '/runner/v1/chats/abcdef12/messages', { text: 'hi', model: { provider: 'claude-code', model: 'sonnet' }, context: { runId: 'r-1', organization: 'someone-else', note: 'x'.repeat(500) } });
        const forwarded = JSON.parse(new TextDecoder().decode(fetched.at(-1)!.init.body as ArrayBuffer));
        expect(forwarded.text).toBe('hi');
        expect(forwarded.context).toEqual({ runId: 'r-1', app: 'cms', organization: 'acme', memory: 'cms-acme' });
        // CR-034: the defaults are the runner's (2.4): those set before it go there the first time; the next ones are written there.
        await stores.records.put('agentico_namespaces', { id: 'cms-acme', ...((await stores.records.get('agentico_namespaces', 'cms-acme')) ?? {}), defaults: { 'claude-code': { model: 'opus', reasoning: 'high' } } });
        expect((await call(ana, 'GET', '/runner-defaults')).json.defaults).toEqual({ 'claude-code': { model: 'opus', reasoning: 'high' } });
        expect(runnerDefaults).toEqual({ 'claude-code': { model: 'opus', effort: 'high' } });
        expect((await call(admin, 'PUT', '/runner-defaults', { provider: 'opencode-go', model: 'kimi-k2', reasoning: 'low' })).json.defaults).toEqual({ 'claude-code': { model: 'opus', reasoning: 'high' }, 'opencode-go': { model: 'kimi-k2', reasoning: 'low' } });
        expect(runnerDefaults['opencode-go']).toEqual({ model: 'kimi-k2', effort: 'low' });
        // #45: what each agent of a project will use — its own default, else the default of the runner, with where each comes from.
        const resolved = await call(ana, 'POST', '/projects/resolve', { project: 'site', agents: [{ id: 'writer' }, { id: 'seo', model: 'opencode-go::glm', effort: 'low' }, { id: 'Bad id!' }] });
        expect(resolved.status).toBe(200);
        expect(resolved.json.placeDefault).toEqual({ model: 'claude-code::opus', effort: 'high' });
        expect(resolved.json.agents).toEqual({
            writer: { model: 'claude-code::opus', effort: 'high', from: { model: 'place', effort: 'place' } },
            seo: { model: 'opencode-go::glm', effort: 'low', from: { model: 'agent', effort: 'agent' } },
        });
        expect(resolved.json.chat).toEqual({ model: 'claude-code::opus', effort: 'high', from: { model: 'place', effort: 'place' } });
        expect((await call(ana, 'POST', '/projects/resolve', { project: 'a/b' })).status).toBe(400);
        // CR-034: the latest release, and the update of the runner by itself — the platform asks, the runner refuses or starts.
        expect((await call(boss, 'GET', '/runners/latest')).json).toEqual({ version: '2.5.0' });
        const runnerId = (await call(boss, 'GET', '/runners')).json.runners[0].id as string;
        expect((await call(ana, 'POST', `/runners/${runnerId}/update`, { version: '2.5.0' })).status).toBe(403);
        const asked = await call(boss, 'POST', `/runners/${runnerId}/update`, { version: '2.5.0' });
        expect(asked.status).toBe(202);
        expect(asked.json.update).toMatchObject({ status: 'running', to: '2.5.0' });
        expect(runner.calls.filter((c) => c.what === 'update').map((c) => c.args[0])).toEqual(['2.5.0']);
        expect((await call(boss, 'POST', `/runners/${runnerId}/update`, { version: '1.0.0' })).json).toEqual({ error: 'same' });
        expect((await call(boss, 'GET', `/runners/${runnerId}/update`)).json.update).toMatchObject({ status: 'done', to: '2.5.0' });
        // #50 (runner 2.18): the latest release for a runner: of llmnative-runner, or of its image when it is built FROM it.
        expect((await call(boss, 'GET', `/runners/${runnerId}/latest`)).json).toEqual({ version: '2.5.0' });
        expect((await call(boss, 'PATCH', `/runners/${runnerId}`, { url: 'https://derived.test' })).status).toBe(200);
        expect((await call(boss, 'GET', `/runners/${runnerId}/latest`)).json).toEqual({ version: '0.75.0', image: 'ghcr.io/acme/app-runner' });
        await call(boss, 'PATCH', `/runners/${runnerId}`, { url: 'https://runner.test' });
        // CR-040: a new address of the runner, kept only when it answers there with its key.
        expect((await call(boss, 'PATCH', `/runners/${runnerId}`, { url: 'http://moved.test' })).json).toEqual({ error: 'INVALID_URL' });
        expect((await call(boss, 'PATCH', `/runners/${runnerId}`, { url: 'https://nobody.test' })).json).toEqual({ error: 'RUNNER_UNREACHABLE' });
        expect((await call(boss, 'PATCH', `/runners/${runnerId}`, { url: 'https://moved.test/' })).status).toBe(200);
        expect((await call(boss, 'GET', '/runners')).json.runners.find((runner: { id: string }) => runner.id === runnerId).url).toBe('https://moved.test');
        // CR-045: a name never chosen follows the address; one chosen stays; an empty one goes back to the address.
        const named = async () => (await call(boss, 'GET', '/runners')).json.runners.find((runner: { id: string }) => runner.id === runnerId).name;
        expect(await named()).toBe('moved.test');
        await call(boss, 'PATCH', `/runners/${runnerId}`, { name: 'Milano' });
        await call(boss, 'PATCH', `/runners/${runnerId}`, { url: 'https://runner.test' });
        expect(await named()).toBe('Milano');
        await call(boss, 'PATCH', `/runners/${runnerId}`, { name: '' });
        expect(await named()).toBe('runner.test');
        await call(boss, 'PATCH', `/runners/${runnerId}`, { url: 'https://moved.test' });
        expect((await call(boss, 'PATCH', `/runners/${runnerId}`, { url: 'https://runner.test' })).status).toBe(200);
        // CR-034 (runner 2.6): a runner on Coolify — linked to its resource (checked there), updated through Coolify.
        const link = { url: 'https://coolify.test/', serviceUuid: 'svc123', token: 'coolify-token' };
        expect((await call(ana, 'PUT', `/runners/${runnerId}/coolify`, link)).status).toBe(403);
        expect((await call(boss, 'PUT', `/runners/${runnerId}/coolify`, { ...link, token: 'wrong' })).json).toEqual({ error: 'COOLIFY_REJECTED' });
        expect((await call(boss, 'PUT', `/runners/${runnerId}/coolify`, { ...link, serviceUuid: 'nope99' })).json).toEqual({ error: 'COOLIFY_NOT_FOUND' });
        expect((await call(boss, 'PUT', `/runners/${runnerId}/coolify`, { ...link, url: 'http://coolify.test' })).json).toEqual({ error: 'INVALID_COOLIFY_URL' });
        const linked = await call(boss, 'PUT', `/runners/${runnerId}/coolify`, link);
        expect(linked.json.runner.coolify).toEqual({ url: 'https://coolify.test', serviceUuid: 'svc123', name: 'runner-cms' });
        // The token stays a secret: no page reads it back.
        const listed = await call(boss, 'GET', '/runners');
        expect(listed.json.runners[0].coolify).toEqual({ url: 'https://coolify.test', serviceUuid: 'svc123', name: 'runner-cms' });
        expect(listed.text).not.toContain('coolify-token');
        // Linked again without a token: the one before is kept.
        expect((await call(boss, 'PUT', `/runners/${runnerId}/coolify`, { url: link.url, serviceUuid: link.serviceUuid })).status).toBe(200);
        expect((await call(boss, 'GET', `/runners/${runnerId}/status`)).json).toMatchObject({ version: '1.2.0', updatable: true });
        const before = fetched.length;
        const viaCoolify = await call(boss, 'POST', `/runners/${runnerId}/update`, { version: '2.6.0' });
        expect(viaCoolify.status).toBe(202);
        expect(viaCoolify.json.update).toMatchObject({ status: 'running', from: '1.2.0', to: '2.6.0' });
        const toCoolify = fetched.slice(before).filter((item) => item.url.startsWith('https://coolify.test/'));
        expect(toCoolify.map((item) => `${item.init.method ?? 'GET'} ${item.url.slice('https://coolify.test/api/v1'.length)}`)).toEqual(['GET /services/svc123/envs', 'POST /services/svc123/envs', 'POST /deploy?uuid=svc123']);
        expect(JSON.parse(String(toCoolify[1].init.body))).toEqual({ key: 'RUNNER_VERSION', value: '2.6.0' });
        // Not the runner asked this time; while it goes, another is refused; the same version too.
        expect(runner.calls.filter((c) => c.what === 'update').map((c) => c.args[0])).toEqual(['2.5.0', '1.0.0']);
        expect((await call(boss, 'POST', `/runners/${runnerId}/update`, { version: '2.6.1' })).json).toEqual({ error: 'running' });
        expect((await call(boss, 'POST', `/runners/${runnerId}/update`, { version: '1.2.0' })).json).toEqual({ error: 'same' });
        expect((await call(boss, 'GET', `/runners/${runnerId}/update`)).json.update).toMatchObject({ status: 'running', to: '2.6.0' });
        expect((await call(boss, 'GET', `/runners/${runnerId}/status`)).json.update).toMatchObject({ status: 'running', to: '2.6.0' });
        expect(JSON.stringify(lines)).not.toContain('coolify-token');
        expect((await call(boss, 'DELETE', `/runners/${runnerId}/coolify`)).status).toBe(200);
        expect((await call(boss, 'GET', '/runners')).json.runners[0].coolify).toBeUndefined();
        // The name of an account of the namespace (runner 1.4.0).
        await call(admin, 'PATCH', '/runner-namespace/v1/accounts/claude-code/a1', { label: 'ana@example.com' });
        expect(fetched.at(-1)!.url).toBe('https://runner.test/v1/accounts/claude-code/a1');
        expect(fetched.at(-1)!.init.method).toBe('PATCH');

        // Projects: each namespace of the project, the tenants the host knows included.
        const projects = await call(boss, 'GET', '/projects');
        expect(projects.json.namespaces.map((n: { namespace: string }) => n.namespace)).toEqual(['cms', 'cms-acme', 'cms-beta']);
        expect(projects.json.namespaces.find((n: { namespace: string }) => n.namespace === 'cms-acme')).toMatchObject({ name: 'Acme', runner: { name: 'runner.test' } });
        // CR-044: a runner a namespace uses is disconnected all the same: the namespace is left with no runner, told so.
        const id = (await call(boss, 'GET', '/runners')).json.runners[0].id;
        expect((await call(boss, 'DELETE', `/runners/${id}`)).status).toBe(200);
        expect(await stores.records.get<{ id: string; runnerId?: string }>('agentico_namespaces', 'cms-acme')).not.toHaveProperty('runnerId');
        expect((await call(boss, 'GET', '/runners')).json.runners).toEqual([]);
        expect((await call(ana, 'GET', '/me')).json.hasRunner).toBe(false);
        expect((await call(ana, 'POST', '/runner/v1/chats/abcdef12/messages', { text: 'hi' })).json.error).toBe('no-runner');
        expect(lines.join('\n')).not.toMatch(/rk_|pr_secret/);
    });

    it('memories: the platform adds one that answers with its key; each namespace reads and writes its own container', async () => {
        const { call, fetched } = setup();
        expect((await call(boss, 'POST', '/memories', { apiUrl: 'https://memory.test', key: 'wrong' })).status).toBe(422);
        const added = await call(boss, 'POST', '/memories', { name: 'Sherpa', apiUrl: 'https://memory.test/', mcpUrl: 'https://memory.test/mcp', key: 'mem-key' });
        expect(added.json.memory).toMatchObject({ name: 'Sherpa', apiUrl: 'https://memory.test', mcpUrl: 'https://memory.test/mcp' });
        expect(added.text).not.toContain('mem-key');
        expect((await call(ana, 'GET', '/memory')).json).toEqual({ configured: false });
        expect((await call(ana, 'POST', '/memory/search', { query: 'x' })).status).toBe(409);
        // Without tenantOwned the memories are the platform's to assign.
        expect((await call(admin, 'PUT', '/namespaces/cms-acme', { memoryId: added.json.memory.id })).status).toBe(403);
        expect((await call(boss, 'PUT', '/namespaces/cms-acme', { memoryId: added.json.memory.id })).status).toBe(200);
        expect((await call(boss, 'PUT', '/namespaces/crm-acme', { memoryId: added.json.memory.id })).status).toBe(404);
        expect((await call(ana, 'GET', '/memory')).json).toEqual({ configured: true, apiUrl: 'https://memory.test', mcpUrl: 'https://memory.test/mcp', namespace: 'cms-acme' });
        const found = await call(ana, 'POST', '/memory/search', { query: 'decisions' });
        expect(found.json.results).toEqual([{ id: 'd1', title: 'Decision', content: 'a passage', score: 0.9, metadata: { title: 'Decision' } }]);
        expect(fetched.at(-1)!.url).toBe('https://memory.test/ns/cms-acme/search');
        const written = await call(ana, 'POST', '/memory/write', { title: 'A decision', content: 'We chose X.', documentId: 'decision-x' });
        expect(written.json).toEqual({ id: 'doc-1' });
        expect(fetched.at(-1)!.url).toBe('https://memory.test/ns/cms-acme/document');
        expect(JSON.parse(String(fetched.at(-1)!.init.body))).toMatchObject({ id: 'decision-x', metadata: { title: 'A decision', tags: 'cms-acme' } });
        expect((await call(boss, 'DELETE', `/memories/${added.json.memory.id}`)).status).toBe(409);
        // The namespaces it keeps, by name, with how much each holds; never the key.
        const spaces = await call(boss, 'GET', `/memories/${added.json.memory.id}/namespaces`);
        expect(spaces.json.namespaces).toEqual([
            { namespace: 'cms-acme', documents: 3, memories: 0 },
            { namespace: 'cms-beta', documents: 1, memories: 4, createdAt: '2026-11-20T10:00:00Z' },
        ]);
        expect((await call(ana, 'GET', `/memories/${added.json.memory.id}/namespaces`)).status).toBe(403);
        // A new address is checked with the key kept: one that refuses it is not saved.
        expect((await call(boss, 'PATCH', `/memories/${added.json.memory.id}`, { apiUrl: 'https://other.test' })).status).not.toBe(200);
        expect((await call(boss, 'GET', '/memories')).json.memories[0].apiUrl).toBe('https://memory.test');
    });
    it('memories owned by namespaces: each admin administers its own, a shared one is left, not removed (CR-027)', async () => {
        const { call, stores } = setup({ tenantOwned: { runners: true, memories: true } });
        const beta: AgenticoIdentity = { user: { id: 'bob' }, role: 'admin', project: 'cms', tenant: 'beta' };
        const own = await call(admin, 'POST', '/memories', { name: 'Acme memory', apiUrl: 'https://memory.test', key: 'mem-key' });
        expect(own.status).toBe(201);
        expect((await stores.records.get<{ id: string; owners?: string[] }>('agentico_memories', own.json.memory.id))?.owners).toEqual(['cms-acme']);
        // The same address under another tenant: its own memory, its own key.
        expect((await call(beta, 'POST', '/memories', { name: 'Beta memory', apiUrl: 'https://memory.test', key: 'mem-key' })).status).toBe(201);
        expect((await call(beta, 'POST', '/memories', { apiUrl: 'https://memory.test', key: 'mem-key' })).status).toBe(409);
        expect((await call(admin, 'GET', '/memories')).json.memories.map((m: { name: string }) => m.name)).toEqual(['Acme memory']);
        expect((await call(boss, 'GET', '/memories')).json.memories.map((m: { name: string }) => m.name)).toEqual(['Acme memory', 'Beta memory']);
        expect((await call(ana, 'GET', '/memories')).status).toBe(403);
        // The admin puts its own namespace on its own memory, never another namespace nor another's memory.
        expect((await call(admin, 'PUT', '/namespaces/cms-acme', { memoryId: own.json.memory.id })).status).toBe(200);
        expect((await call(admin, 'PUT', '/namespaces/cms-beta', { memoryId: own.json.memory.id })).status).toBe(403);
        const betaId = (await call(beta, 'GET', '/memories')).json.memories[0].id;
        expect((await call(admin, 'PUT', '/namespaces/cms-acme', { memoryId: betaId })).status).toBe(404);
        expect((await call(admin, 'PATCH', `/memories/${betaId}`, { name: 'Mine now' })).status).toBe(404);
        expect((await call(admin, 'PUT', '/namespaces/cms-acme', { runnerId: 'r1' })).status).toBe(404);
        expect((await call(ana, 'GET', '/memory')).json).toMatchObject({ configured: true, namespace: 'cms-acme' });
        // A memory shared by two tenants (as the memory of a runner): one owner leaves it, the other keeps it.
        const shared = { id: 'shared', name: 'Runner memory', apiUrl: 'https://memory.test', owners: ['cms-acme', 'cms-beta'], createdAt: 1 };
        await stores.records.put('agentico_memories', shared);
        await stores.secrets.set('memory/shared/key', 'mem-key');
        await call(admin, 'PUT', '/namespaces/cms-acme', { memoryId: 'shared' });
        expect((await call(admin, 'DELETE', '/memories/shared')).status).toBe(200);
        expect((await stores.records.get<{ id: string; owners?: string[] }>('agentico_memories', 'shared'))?.owners).toEqual(['cms-beta']);
        // CR-047: no memory given any more, it writes in the first one of its own.
        expect((await call(ana, 'GET', '/memory')).json).toMatchObject({ configured: true, namespace: 'cms-acme' });
        // The last owner removes it, unless a namespace uses it.
        expect((await call(admin, 'DELETE', `/memories/${own.json.memory.id}`)).status).toBe(200);
        expect(await stores.records.get('agentico_memories', own.json.memory.id)).toBeNull();
    });
    it('the key of a memory, copied by whoever administers it, only where the host lets it (CR-062)', async () => {
        const off = setup({ tenantOwned: { runners: true, memories: true } });
        const kept = await off.call(admin, 'POST', '/memories', { name: 'Acme memory', apiUrl: 'https://memory.test', key: 'mem-key' });
        expect((await off.call(admin, 'POST', `/memories/${kept.json.memory.id}/key`)).status).toBe(404);
        expect((await off.call(admin, 'GET', '/me')).json).not.toHaveProperty('memoryKeyCopy');

        const { call, lines } = setup({ tenantOwned: { runners: true, memories: true }, memoryKeyCopy: true });
        const beta: AgenticoIdentity = { user: { id: 'bob' }, role: 'admin', project: 'cms', tenant: 'beta' };
        const own = await call(admin, 'POST', '/memories', { name: 'Acme memory', apiUrl: 'https://memory.test', key: 'mem-key' });
        expect((await call(admin, 'GET', '/me')).json.memoryKeyCopy).toBe(true);
        expect((await call(ana, 'GET', '/me')).json).not.toHaveProperty('memoryKeyCopy');
        const copied = await call(admin, 'POST', `/memories/${own.json.memory.id}/key`);
        expect(copied.json).toEqual({ key: 'mem-key' });
        // Not a member, not another organization.
        expect((await call(ana, 'POST', `/memories/${own.json.memory.id}/key`)).status).toBe(403);
        expect((await call(beta, 'POST', `/memories/${own.json.memory.id}/key`)).status).toBe(404);
        expect(lines.join('\n')).toContain('memory key copied');
        expect(lines.join('\n')).not.toContain('mem-key');
    });
    it('runners owned by namespaces: an admin connects its own, others never see it nor work on it (CR-028)', async () => {
        const { call, runner, stores } = setup({ tenantOwned: { runners: true, memories: true } });
        const beta: AgenticoIdentity = { user: { id: 'bob' }, role: 'admin', project: 'cms', tenant: 'beta' };
        const bea: AgenticoIdentity = { user: { id: 'bice' }, role: 'member', project: 'cms', tenant: 'beta' };
        // Acme connects its own runner, by asking it.
        const started = await call(admin, 'POST', '/runners/pairings', { url: 'https://runner.test' });
        runner.approve();
        const approved = await call(admin, 'GET', `/runners/pairings/${started.json.id}`);
        expect(approved.json.runner).toMatchObject({ owners: ['cms-acme'] });
        expect(approved.json.runner).not.toHaveProperty('isDefault');
        const id = approved.json.runner.id;
        expect((await call(admin, 'GET', '/runners')).json.runners.map((r: { id: string }) => r.id)).toEqual([id]);
        expect((await call(beta, 'GET', '/runners')).json.runners).toEqual([]);
        expect((await call(boss, 'GET', '/runners')).json.runners).toHaveLength(1);
        expect((await call(beta, 'GET', `/runners/${id}/status`)).status).toBe(404);
        expect((await call(beta, 'PATCH', `/runners/${id}`, { name: 'Mine now' })).status).toBe(404);
        // Beta has no runner to work on: not the runner of Acme.
        expect((await call(bea, 'GET', '/me')).json.hasRunner).toBe(false);
        expect((await call(bea, 'GET', '/runner/v1/models')).status).toBe(409);
        expect((await call(beta, 'PUT', '/namespaces/cms-beta', { runnerId: id })).status).toBe(404);
        // Acme works on it.
        expect((await call(ana, 'GET', '/me')).json.hasRunner).toBe(true);
        expect((await call(ana, 'GET', '/runner/v1/models')).status).toBe(200);
        expect(runner.calls.find((c) => c.what === 'createTenant')!.args[0]).toBe('cms-acme');
        // Shared with Beta (as a server its organizations run on), Beta may put itself on it; one owner leaving keeps it.
        const record = await stores.records.get<{ id: string; owners?: string[] }>('agentico_runners', id);
        await stores.records.put('agentico_runners', { ...record!, owners: ['cms-acme', 'cms-beta'] });
        expect((await call(beta, 'PUT', '/namespaces/cms-beta', { runnerId: id })).status).toBe(200);
        // CR-044: Beta leaves it (taken off it), Acme keeps it; Acme disconnects it and is left with no runner.
        expect((await call(beta, 'DELETE', `/runners/${id}`)).status).toBe(200);
        expect((await stores.records.get<{ id: string; owners?: string[] }>('agentico_runners', id))?.owners).toEqual(['cms-acme']);
        expect((await call(bea, 'GET', '/me')).json.hasRunner).toBe(false);
        expect((await call(admin, 'DELETE', `/runners/${id}`)).status).toBe(200);
        expect((await call(ana, 'GET', '/me')).json.hasRunner).toBe(false);
    });

    it('the defaults of the subscriptions of a namespace: its people read them, its admin sets them (CR-030)', async () => {
        const { call } = setup();
        expect((await call(ana, 'GET', '/runner-defaults')).json).toEqual({ defaults: {} });
        expect((await call(ana, 'PUT', '/runner-defaults', { provider: 'claude-code', model: 'opus' })).status).toBe(403);
        expect((await call(admin, 'PUT', '/runner-defaults', { provider: 'claude-code', model: 'opus', reasoning: 'high' })).json).toEqual({ defaults: { 'claude-code': { model: 'opus', reasoning: 'high' } } });
        expect((await call(admin, 'PUT', '/runner-defaults', { provider: 'opencode-go', reasoning: 'nonsense' })).json.defaults).not.toHaveProperty('opencode-go');
        expect((await call(admin, 'PUT', '/runner-defaults', { provider: 'Bad Provider' })).status).toBe(400);
        expect((await call(ana, 'GET', '/runner-defaults')).json.defaults).toEqual({ 'claude-code': { model: 'opus', reasoning: 'high' } });
        // Another namespace has its own; nothing chosen clears it.
        expect((await call(boss, 'GET', '/runner-defaults')).json.defaults).toEqual({});
        expect((await call(admin, 'PUT', '/runner-defaults', { provider: 'claude-code' })).json.defaults).toEqual({});
    });
});

describe('CR-031: app, organization, project', () => {
    const ana2: AgenticoIdentity = { user: { id: 'ana' }, role: 'member', app: 'cms', organization: 'acme', project: 'example.com' };
    const admin2: AgenticoIdentity = { user: { id: 'adele' }, role: 'admin', app: 'cms', organization: 'acme', project: 'example.com' };
    const boss2: AgenticoIdentity = { user: { id: 'bea' }, role: 'platform', app: 'cms' };

    it('the names: the organization for records and runner, <organization>:<project> for the memory; legacy as before', () => {
        expect(scopeOf(ana2, 'organization')).toEqual({ app: 'cms', organization: 'acme', project: 'example.com', key: 'acme', memory: 'acme:example-com', legacy: false });
        expect(scopeOf({ ...ana2, project: undefined }, 'organization').memory).toBe('acme');
        expect(scopeOf(boss2, 'organization')).toMatchObject({ key: 'cms', memory: 'cms' });
        expect(scopeOf({ user: { id: 'x' }, role: 'member', app: 'crm', project: 'pratiche' }, 'organization')).toMatchObject({ key: 'crm', memory: 'pratiche' });
        // Before the host migrates, the names stay those before CR-031 whatever shape the identity has.
        expect(scopeOf(ana2)).toMatchObject({ key: 'cms-acme', memory: 'cms-acme', legacy: true, project: 'example.com' });
        expect(scopeOf(ana)).toMatchObject({ app: 'cms', organization: 'acme', key: 'cms-acme', legacy: true });
        expect(memoryNamespace('acme', 'my.app')).toBe('acme:my-app');
        expect(() => scopeOf({ ...ana2, organization: 'Acme!' }, 'organization')).toThrow();
        expect(() => scopeOf({ ...ana2, project: '../x' }, 'organization')).toThrow();
        expect(() => scopeOf({ ...ana2, app: 'c-m-s' }, 'organization')).toThrow();
    });

    it('with the names of the organization: /me, the projects of the app, the runner paired for the app, the memory of the project', async () => {
        const { call, runner, fetched } = setup({ naming: 'organization', projects: async () => [{ id: 'example.com', name: 'Example' }, { id: 'shop.example.com' }] });
        const me = (await call(ana2, 'GET', '/me')).json;
        expect(me).toMatchObject({ app: 'cms', organization: 'acme', project: 'example.com', namespace: 'acme', memoryNamespace: 'acme:example-com', projects: [{ id: 'example.com', name: 'Example' }, { id: 'shop.example.com' }] });

        // The runner is paired for the app; the tenant is the organization; the app and the project label the work.
        const started = await call(boss2, 'POST', '/runners/pairings', { url: 'https://runner.test' });
        expect(runner.calls.find((c) => c.what === 'requestPairing')!.args).toEqual(['https://runner.test', 'Test CMS', { app: 'cms' }]);
        runner.approve();
        await call(boss2, 'GET', `/runners/pairings/${started.json.id}`);
        const paired = (await call(boss2, 'GET', '/runners')).json.runners[0].id;
        expect((await call(boss2, 'PUT', '/namespaces/acme', { runnerId: paired })).status).toBe(200);
        expect((await call(ana2, 'POST', '/runner/v1/chats', { id: 'abcdef12' })).status).toBe(200);
        expect(runner.calls.find((c) => c.what === 'createTenant')!.args[0]).toBe('acme');
        const headers = new Headers(fetched.at(-1)!.init.headers);
        expect([headers.get('x-runner-app'), headers.get('x-runner-project'), headers.get('authorization')]).toEqual(['cms', 'example.com', 'Bearer rk_secret_key_of_acme']);

        // The organizations the app knows are listed by their id; the projects of the person's organization too.
        const projects = (await call(boss2, 'GET', '/projects')).json;
        expect(projects.namespaces.map((n: { namespace: string }) => n.namespace)).toEqual(['acme', 'beta', 'cms']);
        expect(projects.namespaces.find((n: { namespace: string }) => n.namespace === 'acme')).toMatchObject({ tenant: 'acme', name: 'Acme', runner: { name: 'runner.test' } });
        expect(projects).toMatchObject({ app: 'cms', projects: [{ id: 'example.com', name: 'Example' }, { id: 'shop.example.com' }] });

        // The memory server is of the organization; what the person reads and writes is the memory of their project.
        const added = await call(boss2, 'POST', '/memories', { apiUrl: 'https://memory.test', key: 'mem-key' });
        expect((await call(boss2, 'PUT', '/namespaces/acme', { memoryId: added.json.memory.id })).status).toBe(200);
        expect((await call(admin2, 'GET', '/memory')).json).toMatchObject({ configured: true, namespace: 'acme:example-com' });
        await call(ana2, 'POST', '/memory/search', { query: 'x' });
        expect(fetched.at(-1)!.url).toBe('https://memory.test/ns/acme%3Aexample-com/search');
        // Connections are of the organization, whatever the project.
        await call(admin2, 'POST', '/connections/openai', { fields: { apiKey: 'good-key' } });
        expect((await call({ ...ana2, project: 'shop.example.com' }, 'GET', '/connections')).json.providers.map((p: { id: string }) => p.id)).toContain('openai');
    });

    it('an organization another app made on the runner: told to ask its admin for it', async () => {
        const { call, runner } = setup({ naming: 'organization' }, { grantNeeded: ['acme'] });
        const started = await call(boss2, 'POST', '/runners/pairings', { url: 'https://runner.test' });
        runner.approve();
        await call(boss2, 'GET', `/runners/pairings/${started.json.id}`);
        // CR-043: put on no runner, the organization is told so; put on this one, it is told to ask for the grant.
        const reply = await call(ana2, 'POST', '/runner/v1/chats', { id: 'abcdef12' });
        expect([reply.status, reply.json.error]).toEqual([409, 'no-runner']);
        const runnerId = (await call(boss2, 'GET', '/runners')).json.runners[0].id;
        const assigned = await call(boss2, 'PUT', '/namespaces/acme', { runnerId });
        expect([assigned.status, assigned.json.error]).toEqual([409, 'needs-grant']);
    });
});


describe('the subagents in chat of a workspace', () => {
    it('are read by everyone in the organization and turned off by its admin', async () => {
        const { call } = setup();
        expect((await call(ana, 'GET', '/chat-agents')).json).toEqual({ off: [] });
        expect((await call(ana, 'PUT', '/chat-agents', { off: ['theme'] })).status).toBe(403);
        expect((await call(admin, 'PUT', '/chat-agents', { off: 'theme' })).status).toBe(400);
        expect((await call(admin, 'PUT', '/chat-agents', { off: ['theme', 'redirects', 'theme'] })).json).toEqual({ off: ['redirects', 'theme'] });
        expect((await call(ana, 'GET', '/chat-agents')).json).toEqual({ off: ['redirects', 'theme'] });
        expect((await call(admin, 'PUT', '/chat-agents', { off: [] })).json).toEqual({ off: [] });
    });
});

describe('CR-047: where each project works', () => {
    const ana2: AgenticoIdentity = { user: { id: 'ana' }, role: 'member', app: 'cms', organization: 'acme', project: 'example.com' };
    const admin2: AgenticoIdentity = { user: { id: 'adele' }, role: 'admin', app: 'cms', organization: 'acme', project: 'example.com' };
    const boss2: AgenticoIdentity = { user: { id: 'bea' }, role: 'platform', app: 'cms' };
    const pairRunner = async (call: ReturnType<typeof setup>['call'], runner: ReturnType<typeof setup>['runner'], url: string) => {
        const started = await call(boss2, 'POST', '/runners/pairings', { url });
        runner.approve();
        await call(boss2, 'GET', `/runners/pairings/${started.json.id}`);
        return ((await call(boss2, 'GET', '/runners')).json.runners as Array<{ id: string; url: string }>).find((item) => item.url === url)!.id;
    };

    it('the chat of a project goes to its runner, with a key of the organization there; the others stay on the organization’s', async () => {
        const { call, runner, fetched, stores } = setup({ naming: 'organization', projects: async () => [{ id: 'example.com' }, { id: 'shop.example.com' }] });
        const first = await pairRunner(call, runner, 'https://runner.test');
        const second = await pairRunner(call, runner, 'https://runner2.test');
        await call(boss2, 'PUT', '/namespaces/acme', { runnerId: first });

        // Only an admin of the organization, only its projects, only a runner it may use.
        expect((await call(ana2, 'PUT', '/projects/settings', { project: 'acme/example.com', settings: { where: second } })).status).toBe(403);
        expect((await call(admin2, 'PUT', '/projects/settings', { project: 'beta/example.com', settings: { where: second } })).status).toBe(400);
        expect((await call(admin2, 'PUT', '/projects/settings', { project: 'acme/example.com', settings: { where: 'nope' } })).status).toBe(404);
        // A runner of the app not given to the organization is the platform's to give (CR-028).
        expect((await call(admin2, 'PUT', '/projects/settings', { project: 'acme/example.com', settings: { where: second } })).status).toBe(404);
        const saved = await call(boss2, 'PUT', '/projects/settings', { project: 'acme/example.com', settings: { where: second } });
        expect(saved.json).toEqual({ project: 'acme/example.com', settings: { where: second } });

        expect((await call(ana2, 'POST', '/runner/v1/chats', { id: 'abcdef12' })).status).toBe(200);
        expect(fetched.at(-1)!.url).toBe('https://runner2.test/v1/chats');
        expect(new Headers(fetched.at(-1)!.init.headers).get('authorization')).toMatch(/^Bearer rk_secret_key2?_of_acme$/);
        // The organization stays on its runner; its other project goes there.
        expect((await stores.records.get<{ id: string; runnerId?: string; keys?: Record<string, string> }>('agentico_namespaces', 'acme'))).toMatchObject({ runnerId: first, keys: { [second]: expect.any(String) } });
        expect((await call({ ...ana2, project: 'shop.example.com' }, 'POST', '/runner/v1/chats', { id: 'abcdef13' })).status).toBe(200);
        expect(fetched.at(-1)!.url).toBe('https://runner.test/v1/chats');

        // The listing says where each project works.
        const places = (await call(admin2, 'GET', '/projects')).json.places;
        expect(places).toEqual([
            { project: 'example.com', key: 'acme/example.com', settings: { where: second }, memory: { namespace: 'acme:example-com' } },
            { project: 'shop.example.com', key: 'acme/shop.example.com', settings: {}, memory: { namespace: 'acme:shop-example-com' } },
        ]);

        // #45: the choices of every project written again on the runner it runs on (2.16), those of the runner only.
        await stores.records.put('agentico_models', { id: 'acme/example.com', agents: { writer: { model: 'claude-code::opus', effort: 'high' }, cloudy: { model: 'openai/gpt-5' } } });
        const synced = await call(admin2, 'POST', '/projects/choices/sync');
        expect(synced.json).toEqual({ projects: { 'acme/example.com': 'ok', 'acme/shop.example.com': 'ok' } });
        const body = (url: string) => JSON.parse(new TextDecoder().decode(fetched.filter((item) => item.url === url && item.init.method === 'PUT').at(-1)!.init.body as ArrayBuffer));
        expect(body('https://runner2.test/v1/choices')).toEqual({ project: 'acme/example.com', agents: { writer: { provider: 'claude-code', model: 'opus', effort: 'high' } } });
        expect(body('https://runner.test/v1/choices')).toEqual({ project: 'acme/shop.example.com', agents: {} });
        expect((await call(ana2, 'POST', '/projects/choices/sync')).status).toBe(403);
        // A project that moves takes its choices along: away from the runner it left, to the one it goes to.
        await call(admin2, 'PUT', '/projects/settings', { project: 'acme/example.com', settings: { where: first } });
        expect(body('https://runner2.test/v1/choices')).toEqual({ project: 'acme/example.com', agents: {} });
        expect(body('https://runner.test/v1/choices')).toEqual({ project: 'acme/example.com', agents: { writer: { provider: 'claude-code', model: 'opus', effort: 'high' } } });
        await call(boss2, 'PUT', '/projects/settings', { project: 'acme/example.com', settings: { where: second } });

        // Disconnecting the runner of the project takes its key there away: the project goes back to the organization's.
        expect((await call(boss2, 'DELETE', `/runners/${second}`)).status).toBe(200);
        expect((await stores.records.get<{ id: string; keys?: unknown }>('agentico_namespaces', 'acme'))!.keys).toBeUndefined();
        expect((await call(ana2, 'POST', '/runner/v1/chats', { id: 'abcdef14' })).status).toBe(200);
        expect(fetched.at(-1)!.url).toBe('https://runner.test/v1/chats');

        // Empty settings: the record goes.
        expect((await call(admin2, 'PUT', '/projects/settings', { project: 'acme/example.com', settings: {} })).json.settings).toEqual({});
        expect(await stores.records.get('agentico_project_settings', 'acme/example.com')).toBeNull();
    });

    it('the memory a project writes and those it only reads: the search goes to all of them', async () => {
        const { call, fetched } = setup({ naming: 'organization', projects: async () => [{ id: 'example.com' }] });
        const memory = (await call(boss2, 'POST', '/memories', { apiUrl: 'https://memory.test', key: 'mem-key' })).json.memory.id;
        await call(boss2, 'PUT', '/namespaces/acme', { memoryId: memory });
        expect((await call(admin2, 'PUT', '/projects/settings', { project: 'acme/example.com', settings: { memory: { memoryId: 'other', namespace: 'x' } } })).status).toBe(404);
        expect((await call(admin2, 'PUT', '/projects/settings', { project: 'acme/example.com', settings: { memory: { memoryId: memory, namespace: 'bad name' } } })).status).toBe(400);
        const saved = await call(admin2, 'PUT', '/projects/settings', {
            project: 'acme/example.com',
            settings: { memory: { memoryId: memory, namespace: 'acme:site' }, reads: [{ memoryId: memory, namespace: 'acme' }, { memoryId: memory, namespace: 'acme' }, { memoryId: memory, namespace: 'acme:site' }] },
        });
        // The same namespace once, and never the one it writes.
        expect(saved.json.settings).toEqual({ memory: { memoryId: memory, namespace: 'acme:site' }, reads: [{ memoryId: memory, namespace: 'acme' }] });
        expect((await call(ana2, 'GET', '/me')).json.memoryNamespace).toBe('acme:site');
        expect((await call(ana2, 'GET', '/memory')).json).toMatchObject({ configured: true, namespace: 'acme:site' });
        const before = fetched.length;
        const found = await call(ana2, 'POST', '/memory/search', { query: 'x' });
        expect(fetched.slice(before).map((item) => item.url).sort()).toEqual(['https://memory.test/ns/acme%3Asite/search', 'https://memory.test/ns/acme/search']);
        expect(found.json.results).toHaveLength(2);
        expect(found.json.results.find((hit: { metadata?: { namespace?: string } }) => hit.metadata?.namespace === 'acme')).toBeTruthy();
        await call(ana2, 'POST', '/memory/write', { title: 't', content: 'c' });
        expect(fetched.at(-1)!.url).toContain('/ns/acme%3Asite/');
    });
});
