// @vitest-environment node
// CR-054: the packages of an app on its runners (runner 2.7) — declared, packed, brought to the runner when it connects
// and once per start, switched on per organization, configured, run; MCP reaches those of other apps. The runner is a
// fake that keeps packages by owner, what each tenant switched on, the configuration of its tools, and answers runs.
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { RunnerError, type RunnerPackage, type RunnerRunRequest } from '@llmnative/runner/client';
import {
    agentPackageOf, createAgenticoServer, defineToolPackage, memoryStores, packPackage, packageFiles, packageVersion,
    type AgentSpec, type AgenticoIdentity, type AppPackage, type RunnerConnection,
} from '../../src/server';

const classifier: AgentSpec = {
    id: 'classifier', label: 'Classifier', version: '3', description: 'Says what an email is.',
    commands: [{ name: 'classify', summary: 'Classifies', instruction: 'Say whether it is a lead.', inputSchema: { type: 'object', required: ['subject'], properties: { subject: { type: 'string' } } }, outputSchema: { type: 'object', properties: { kind: { type: 'string' } } } }],
    defaults: { model: 'test/m', threshold: 0.7 },
};
const withTools: AgentSpec = { ...classifier, id: 'helper', tools: ['read_page'] };
const sitemap = (version = '1.0.0') => defineToolPackage({
    name: 'read_sitemap', version, description: 'Reads a sitemap.', runtime: 'node24', command: ['node', 'bin/tool.mjs'],
    inputSchema: { type: 'object', required: ['url'], properties: { url: { type: 'string' } } }, outputSchema: { type: 'object', properties: { paths: { type: 'array' } } },
    effect: 'read', network: ['*'], config: [{ name: 'token', secret: true }], files: { 'bin/tool.mjs': 'console.log("{}")' },
});
const summarize = defineToolPackage({
    name: 'summarize', version: '0.1.0', description: 'Summarizes a text.', runtime: 'python3', command: ['python3', 'main.py'],
    inputSchema: { type: 'object', properties: { text: { type: 'string' } } }, outputSchema: { type: 'object', properties: { summary: { type: 'string' } } },
    effect: 'read', files: { 'main.py': 'print("{}")' },
});

/** A runner of 2.7 shared by every app: packages by owner, tenants, what each switched on, the configuration of tools. */
function fakeRunner() {
    const packages = new Map<string, RunnerPackage & { digestGiven: string }>();
    const active = new Map<string, { agents: string[]; tools: string[] }>();
    const configs = new Map<string, Record<string, string>>();
    const runs: Array<{ tenant: string; request: RunnerRunRequest }> = [];
    const tenants: Array<{ id: string; name: string; createdAt: string }> = [];
    /** Keys: `rk_platform_<app>` for an app, `rk_tenant_<tenant>_<n>` for a tenant (old ones lack the new permissions). */
    const old = new Set<string>();
    let keys = 0;
    const tenantOf = (key?: string) => (key?.startsWith('rk_tenant_') ? key.slice('rk_tenant_'.length).replace(/_\d+$/, '') : undefined);
    const tenantCall = (key: string | undefined) => {
        const tenant = tenantOf(key);
        if (!tenant) throw new RunnerError(403, 'forbidden');
        if (old.has(key!)) throw new RunnerError(403, 'forbidden');
        return tenant;
    };
    const connection = (_url: string, key?: string): RunnerConnection => {
        const app = key?.startsWith('rk_platform_') ? key.slice('rk_platform_'.length) : undefined;
        const newKey = (tenant: string) => ({ key: `rk_tenant_${tenant}_${++keys}`, record: { id: `k${keys}`, kind: 'project' as const, tenant, name: 'x', permissions: [], createdAt: '', expiresAt: null } });
        return {
            async pair(_code, _name, scope) {
                const owner = typeof scope === 'object' && scope.app ? scope.app : 'legacy';
                return { key: `rk_platform_${owner}`, record: { id: `pk-${owner}`, kind: 'platform', name: owner, permissions: [], createdAt: '', expiresAt: null, app: owner }, version: '2.7.0' };
            },
            async requestPairing() { throw new Error('not here'); },
            async pollPairing() { throw new Error('not here'); },
            platform: {
                async status() { return { version: '2.7.0' } as never; },
                async tenants() { return tenants; },
                async createTenant(id, options) {
                    tenants.push({ id, name: options?.name ?? id, createdAt: '' });
                    const made = newKey(id);
                    return { tenant: tenants.at(-1)!, key: made.key, keyRecord: made.record };
                },
                async createKey(tenant) { return newKey(tenant); },
                async revokeKey() { return true; },
                async revokePlatformKey() { return true; },
            },
            async packages() { return [...packages.values()].map(({ digestGiven: _d, ...item }) => item); },
            async registerPackage(kind, name, archive, digest) {
                if (!app) throw new RunnerError(403, 'no-app');
                const files = filesOf(archive);
                const manifest = JSON.parse(files['agentico.json']);
                if (manifest.name !== name) throw new RunnerError(422, 'invalid manifest', { problems: ['name'] });
                const full = `${app}/${name}`;
                const before = packages.get(`${kind}:${full}`);
                if (before && before.digest === digest) return { result: 'unchanged' as const, package: before };
                const item = { kind, name: full, owner: app, version: manifest.version, digest: digest!, digestGiven: digest!, size: archive.length, registeredAt: '', status: 'ready' as const, manifest };
                packages.set(`${kind}:${full}`, item);
                return { result: before ? 'replaced' : 'created', package: item };
            },
            async removePackage(kind, name) { return packages.delete(`${kind}:${app}/${name}`); },
            async removeAllPackages() {
                const gone = [...packages.values()].filter((item) => item.owner === app);
                for (const item of gone) packages.delete(`${item.kind}:${item.name}`);
                return gone.map((item) => ({ kind: item.kind, name: item.name }));
            },
            async tenantPackages() { return active.get(tenantCall(key)) ?? { agents: [], tools: [] }; },
            async setTenantPackages(given) { const tenant = tenantCall(key); active.set(tenant, given); return given; },
            async toolConfig(name) {
                const tenant = tenantCall(key);
                const fields = (packages.get(`tool:${name}`)?.manifest as { config: Array<{ name: string; secret: boolean; required: boolean }> }).config;
                const values = configs.get(`${tenant}:${name}`) ?? {};
                return { fields: fields.map((field) => ({ name: field.name, secret: field.secret === true, required: field.required !== false, given: field.name in values })), missing: fields.filter((field) => !(field.name in values)).map((field) => field.name) };
            },
            async setToolConfig(name, values) {
                const tenant = tenantCall(key);
                configs.set(`${tenant}:${name}`, { ...configs.get(`${tenant}:${name}`), ...values } as Record<string, string>);
                return this.toolConfig!(name);
            },
            async run(request) {
                const tenant = tenantCall(key);
                const list = active.get(tenant) ?? { agents: [], tools: [] };
                if (!(request.kind === 'agent' ? list.agents : list.tools).includes(request.name)) throw new RunnerError(409, 'not-active');
                runs.push({ tenant, request });
                if (request.kind === 'tool') return { runId: 'run_t', status: 'ok', output: { summary: `short: ${String(request.input.text)}` } };
                return { runId: 'run_a', status: 'ok', output: { confidence: 0.9, reason: 'a quote', result: { kind: 'lead' } }, usage: { inputTokens: 10, outputTokens: 3 }, paidBy: { provider: 'claude-code', account: 't:a1', kind: 'subscription' }, model: 'sonnet' };
            },
        };
    };
    return { connection, packages, active, configs, runs, old };
}

/** The files of a package archive: gunzip, then the headers of the tar. */
function filesOf(archive: Uint8Array): Record<string, string> {
    const tar = gunzipSync(archive);
    const out: Record<string, string> = {};
    for (let offset = 0; offset + 512 <= tar.length;) {
        const header = tar.subarray(offset, offset + 512);
        if (header.every((byte) => byte === 0)) break;
        const text = (start: number, length: number) => header.subarray(start, start + length).toString('utf8').replace(/\0.*$/s, '');
        const size = parseInt(text(124, 12).trim() || '0', 8);
        const prefix = text(345, 155);
        const name = prefix ? `${prefix}/${text(0, 100)}` : text(0, 100);
        if (String.fromCharCode(header[156]) === '0') out[name] = tar.subarray(offset + 512, offset + 512 + size).toString('utf8');
        offset += 512 + Math.ceil(size / 512) * 512;
    }
    return out;
}

function serverOf(app: string, runner: ReturnType<typeof fakeRunner>, agents: { code?: AgentSpec[]; packages?: AppPackage[] }, stores = memoryStores()) {
    let who: AgenticoIdentity = { user: { id: 'ops' }, role: 'platform', app };
    const lines: string[] = [];
    const server = createAgenticoServer({
        identity: async () => who,
        records: stores.records,
        secrets: stores.secrets,
        platformName: app,
        basePath: '/api',
        naming: 'organization',
        mcpApp: app,
        connectRunner: runner.connection,
        tenants: async () => [{ id: 'acme', name: 'Acme' }],
        agents: {
            code: (agents.code ?? []).map((spec) => ({ spec })),
            ...(agents.packages ? { packages: agents.packages } : {}),
            model: async () => ({ output: { confidence: 1, reason: 'here', result: { kind: 'local' } } }),
        },
        log: (event, details) => lines.push(JSON.stringify({ event, ...details })),
    });
    const call = async (as: AgenticoIdentity, method: string, path: string, body?: unknown) => {
        who = as;
        const response = await server.handle(new Request(`https://${app}.example/api${path}`, { method, ...(body !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }));
        const text = await response.text();
        return { status: response.status, json: (text ? JSON.parse(text) : undefined) as any, text };
    };
    const platform: AgenticoIdentity = { user: { id: 'ops' }, role: 'platform', app };
    const admin: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app, organization: 'acme' };
    const member: AgenticoIdentity = { user: { id: 'ana' }, role: 'member', app, organization: 'acme' };
    return { server, call, platform, admin, member, stores, lines };
}

describe('packages of the app', () => {
    it('a declarative agent of the app becomes a package; one with tools or memory does not yet', () => {
        const made = agentPackageOf(classifier);
        expect(made).toMatchObject({ package: { kind: 'agent', name: 'classifier', version: '3.0.0', defaults: { threshold: 0.7 } } });
        expect(agentPackageOf(withTools)).toEqual({ skipped: 'uses tools (runner phase R2)' });
        expect(agentPackageOf({ ...classifier, memory: 'read' })).toEqual({ skipped: 'uses the memory' });
        // The answer the runner checks is the envelope: confidence, reason, result.
        const files = packageFiles((made as { package: AppPackage }).package);
        const manifest = JSON.parse(String(files[0].data));
        expect(manifest).toMatchObject({ kind: 'agent', execution: 'model', tools: [], commands: [{ name: 'classify', instruction: 'prompts/classify.md', outputSchema: { required: ['confidence', 'reason', 'result'] } }] });
        expect(files[1]).toEqual({ path: 'prompts/classify.md', data: 'Say whether it is a lead.' });
        expect([packageVersion('1.2'), packageVersion('v4 beta')]).toEqual(['1.2.0', '0.0.0-v4-beta']);
    });

    it('the archive and its digest are the ones the runner computes', async () => {
        const { archive, digest } = await packPackage(sitemap());
        const files = filesOf(archive);
        expect(Object.keys(files).sort()).toEqual(['agentico.json', 'bin/tool.mjs']);
        expect(JSON.parse(files['agentico.json'])).toMatchObject({ kind: 'tool', name: 'read_sitemap', runtime: 'node24', timeoutSeconds: 60, config: [{ name: 'token', secret: true }] });
        const sha = (text: string) => createHash('sha256').update(text).digest('hex');
        const lines = Object.entries(files).map(([path, data]) => `${path}\0${sha(data)}\n`).sort().join('');
        expect(digest).toBe(`sha256:${sha(lines)}`);
    });
});

describe('packages on the runner', () => {
    it('go to a runner when it connects, change at a deploy, leave when it is disconnected', async () => {
        const runner = fakeRunner();
        const cms = serverOf('cms', runner, { code: [classifier, withTools], packages: [sitemap()] });
        const connected = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'ABCD-EFGH' });
        expect(connected.status).toBe(201);
        expect([...runner.packages.keys()].sort()).toEqual(['agent:cms/classifier', 'tool:cms/read_sitemap']);
        const report = (await cms.stores.records.list<any>('agentico_package_sync'))[0];
        expect(report, JSON.stringify(report)).toMatchObject({ created: ['cms/read_sitemap', 'cms/classifier'], skipped: [{ name: 'helper', reason: 'uses tools (runner phase R2)' }] });

        // A deploy: the same records, a new server with a tool changed and the agent gone.
        const again = serverOf('cms', runner, { packages: [sitemap('1.1.0')] }, cms.stores);
        const synced = await again.call(again.platform, 'POST', '/packages/sync');
        expect(synced.json.reports[0]).toMatchObject({ replaced: ['cms/read_sitemap'], removed: ['cms/classifier'] });
        expect((await again.call(again.platform, 'POST', '/packages/sync')).json.reports[0]).toMatchObject({ unchanged: ['cms/read_sitemap'], replaced: [] });

        // Another app on the same runner keeps its own when this one disconnects.
        const crm = serverOf('crm', runner, { packages: [summarize] });
        await crm.call(crm.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'X' });
        const [entry] = (await again.call(again.platform, 'GET', '/runners')).json.runners;
        expect((await again.call(again.platform, 'DELETE', `/runners/${entry.id}`)).status).toBe(200);
        expect([...runner.packages.keys()]).toEqual(['tool:crm/summarize']);
    });

    it('an organization sees its packages and the others, switches them on, configures a tool, runs them', async () => {
        const runner = fakeRunner();
        const crm = serverOf('crm', runner, { packages: [summarize] });
        await crm.call(crm.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'X' });
        const cms = serverOf('cms', runner, { code: [classifier], packages: [sitemap()] });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);

        const state = (await cms.call(cms.admin, 'GET', '/packages')).json;
        expect(state.runner).toEqual({ id: entry.id, name: 'runner.test' });
        expect(state.editable).toBe(true);
        expect(state.packages.map((item: any) => [item.name, item.own, item.active])).toEqual([
            ['cms/classifier', true, true], ['cms/read_sitemap', true, true], ['crm/summarize', false, false],
        ]);
        expect((await cms.call(cms.member, 'GET', '/packages')).json.editable).toBe(false);

        // A member does not switch; an admin does, and the runner gets the list.
        expect((await cms.call(cms.member, 'PUT', '/packages/active', { kind: 'tool', name: 'crm/summarize', active: true })).status).toBe(403);
        const on = await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'tool', name: 'crm/summarize', active: true });
        expect(on.json.packages.find((item: any) => item.name === 'crm/summarize').active).toBe(true);
        expect(runner.active.get('acme')).toEqual({ agents: ['cms/classifier'], tools: ['cms/read_sitemap', 'crm/summarize'] });

        // A tool that asks for a configuration: off, then on only once given; the value never comes back.
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'tool', name: 'cms/read_sitemap', active: false });
        expect((await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'tool', name: 'cms/read_sitemap', active: true })).json).toEqual({ error: 'needs-config', fields: ['token'] });
        const configured = await cms.call(cms.admin, 'PUT', '/packages/config/cms/read_sitemap', { values: { token: 'tok-secret-1' } });
        expect(configured.json.fields).toEqual([{ name: 'token', secret: true, required: true, given: true }]);
        expect((await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'tool', name: 'cms/read_sitemap', active: true })).status).toBe(200);
        expect(JSON.stringify(await cms.stores.records.list('agentico_package_activation'))).not.toContain('tok-secret-1');
        expect((await cms.call(cms.admin, 'GET', '/packages')).text).not.toContain('tok-secret-1');

        // A package of the other app runs on the runner; its outcome is an AgentRun, in the activity log.
        const ran = await cms.call(cms.member, 'POST', '/packages/run', { kind: 'tool', name: 'crm/summarize', input: { text: 'long' } });
        expect(ran.json.run).toMatchObject({ status: 'ok', agent: 'crm/summarize', result: { summary: 'short: long' } });
        expect(runner.runs[0]).toMatchObject({ tenant: 'acme', request: { kind: 'tool', name: 'crm/summarize', context: { app: 'cms', organization: 'acme' } } });
        // Off: the runner refuses it.
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'tool', name: 'crm/summarize', active: false });
        expect((await cms.call(cms.member, 'POST', '/packages/run', { kind: 'tool', name: 'crm/summarize', input: { text: 'x' } })).json.run).toMatchObject({ status: 'error', error: 'unavailable', detail: 'not-active' });
    });

    it('an agent of the app runs where the project says, or on the runner for one run', async () => {
        const runner = fakeRunner();
        const cms = serverOf('cms', runner, { code: [classifier] });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        const here = await cms.call(cms.member, 'POST', '/agents/classifier/classify', { input: { subject: 'Quote' } });
        expect(here.json.run, JSON.stringify(here.json.run)).toMatchObject({ status: 'ok', result: { kind: 'local' } });
        expect(runner.runs).toEqual([]);
        const there = await cms.call(cms.member, 'POST', '/agents/classifier/classify', { input: { subject: 'Quote' }, options: { where: 'runner' } });
        expect(there.json.run).toMatchObject({ status: 'ok', agent: 'cms/classifier', result: { kind: 'lead' }, confidence: 0.9, reason: 'a quote', usage: { model: 'sonnet', inputTokens: 10 } });
        expect(runner.runs[0].request).toMatchObject({ kind: 'agent', name: 'cms/classifier', command: 'classify' });
    });

    it('a key of the organization made before runner 2.7 is made again, once', async () => {
        const runner = fakeRunner();
        const cms = serverOf('cms', runner, { code: [classifier] });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        // The key of acme made at the assignment is from before 2.7.
        runner.old.add('rk_tenant_acme_1');
        const ran = await cms.call(cms.member, 'POST', '/agents/classifier/classify', { input: { subject: 'Quote' }, options: { where: 'runner' } });
        expect(ran.json.run.status, JSON.stringify(ran.json.run)).toBe('ok');
    });

    it('MCP: a key of the organization reaches the packages of other apps it has on, not the others', async () => {
        const runner = fakeRunner();
        const crm = serverOf('crm', runner, { packages: [summarize] });
        await crm.call(crm.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'X' });
        const cms = serverOf('cms', runner, {});
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        const page = (await cms.call(cms.platform, 'GET', '/mcp-access')).json;
        expect(page.catalog.tools).toEqual([{ id: 'crm.summarize', label: 'summarize · crm', writes: false }]);
        const secret = (await cms.call(cms.platform, 'POST', '/mcp-access/keys', { key: { name: 'k', kind: 'ide', expiresAt: null, organization: 'acme', tools: ['crm.summarize'] } })).json.secret;
        const mcp = async (method: string, params: unknown = {}) => {
            const response = await cms.server.handle(new Request('https://cms.example/api/mcp', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }));
            return (await response.json()) as any;
        };
        // Not switched on for acme yet: not listed.
        expect((await mcp('tools/list')).result.tools).toEqual([]);
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'tool', name: 'crm/summarize', active: true });
        expect((await mcp('tools/list')).result.tools.map((tool: any) => tool.name)).toEqual(['crm.summarize']);
        const called = await mcp('tools/call', { name: 'crm.summarize', arguments: { text: 'hello' } });
        expect(called.result.structuredContent).toEqual({ summary: 'short: hello' });
    });
});
