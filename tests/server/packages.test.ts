// @vitest-environment node
// CR-054: the packages of an app on its runners (runner 2.7) — declared, packed, brought to the runner when it connects
// and once per start, switched on per organization, configured, run; MCP reaches those of other apps. The runner is a
// fake that keeps packages by owner, what each tenant switched on, the configuration of its tools, and answers runs.
import { createHash, createHmac } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it, vi } from 'vitest';
import { RunnerError, type RunnerChatEvent, type RunnerPackage, type RunnerPackageKind, type RunnerRun, type RunnerRunEvent, type RunnerRunRecord, type RunnerRunRequest } from '@llmnative/runner/client';
import {
    agentPackageOf, checkPackage, checkProjectConfig, needsToolFields, versionAtLeast, defineAgentPackage, createAgenticoServer, defineGitHubIssuesPackage, isActive, defineToolPackage, defineWorkflowPackage, memoryStores, packPackage, packageFiles, packageVersion,
    type AgentPackage, type AgentSpec, type AgenticoIdentity, type AppPackage, type RunnerConnection, type AppWorkflow, type AppWorkflows,
} from '../../src/server';
import { choiceContext } from '../../src/server/packages';
import { liveResync } from '../../src/server/objectRuns';
import { projectBudgetKey } from '../../src/domain/agentActivity';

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

/** CR-057: a workflow of the CMS: its triage of new objects goes to the classifier, its `apply` waits for a person. */
const triage = (rules: Record<string, unknown> = { approveApply: true }, extra: Partial<Parameters<typeof defineWorkflowPackage>[0]> = {}) => defineWorkflowPackage({
    name: 'triage', version: '1.0.0', label: 'Triage', description: 'Triages the issues.', runtime: 'node24',
    hooks: { verify: ['node', 'hooks/verify.mjs'], select: ['node', 'hooks/select.mjs'], apply: ['node', 'hooks/apply.mjs'] },
    triggers: [{ id: 'github', type: 'webhook', description: 'An issue changed' }, { id: 'nightly', type: 'schedule', cron: '0 2 * * *' }, { id: 'manual', type: 'run' }],
    routing: [{ state: 'new', agent: 'classifier' }], rules, agents: ['classifier'], tools: ['read_sitemap'],
    files: { 'hooks/verify.mjs': '', 'hooks/select.mjs': '', 'hooks/apply.mjs': '' },
    ...extra,
});

/** A runner of 2.7 shared by every app: packages by owner, tenants, what each switched on, the configuration of tools. */
function fakeRunner() {
    const packages = new Map<string, RunnerPackage & { digestGiven: string }>();
    const active = new Map<string, { agents: string[]; tools: string[]; workflows?: string[] }>();
    // CR-057 (runner 2.9): where it notifies, the webhooks, the times, the applies decided, a refusal to switch on.
    const notify: Array<{ url: string | null; secret?: string }> = [];
    const hooks = new Map<string, string>();
    const schedules: Array<{ tenant: string; name: string; set: unknown }> = [];
    // #44: the rules of the workflows of each tenant (runner 2.15).
    const rules = new Map<string, Record<string, number>>();
    const rulesView = (own: Record<string, number> = {}) => ({
        runMinutes: own.runMinutes ?? null, failuresToError: own.failuresToError ?? 1, maxPerGroup: own.maxPerGroup ?? null,
        source: { runMinutes: own.runMinutes ? 'tenant' : 'manifest', failuresToError: own.failuresToError ? 'tenant' : 'manifest', maxPerGroup: own.maxPerGroup ? 'tenant' : 'manifest' } as const,
        manifest: { runMinutes: null, failuresToError: 1, maxPerGroup: null }, claimMinutes: 60,
    });
    const applies: Array<{ name: string; runId: string; approved: boolean }> = [];
    const pendingApplies = new Set<string>();
    let incomplete = false;
    const configs = new Map<string, Record<string, string>>();
    // CR-078 (runner 2.19): the connections of each tenant, the one address of its GitHub App, its events, the
    // repositories of a workflow with a contract it does not know.
    const connections = new Map<string, Record<string, string>>();
    const connectionHooks = new Map<string, string>();
    const githubEvents = new Map<string, { unrouted: number; contract: number }>();
    const contract = new Map<string, string[]>();
    const CONNECTION_FIELDS: Record<string, Array<{ name: string; secret: boolean; required: boolean }>> = {
        github: [{ name: 'appId', secret: false, required: true }, { name: 'privateKey', secret: true, required: true }, { name: 'installationId', secret: false, required: false }, { name: 'webhookSecret', secret: true, required: true }],
        memory: [{ name: 'url', secret: false, required: true }, { name: 'key', secret: true, required: true }],
    };
    const connectionView = (tenant: string, name: 'github' | 'memory' | 'google') => {
        const values = connections.get(`${tenant}:${name}`) ?? {};
        const fields = (CONNECTION_FIELDS[name] ?? []).map((field) => ({ ...field, given: field.name in values }));
        const missing = fields.filter((field) => field.required && !field.given).map((field) => field.name);
        const hook = connectionHooks.get(tenant);
        return {
            name, fields, missing, complete: !missing.length,
            ...(name === 'github' ? { webhook: hook ? { path: `/hooks/${hook}`, url: `https://runner.test/hooks/${hook}` } : null, events: githubEvents.get(tenant) ?? { unrouted: 0, contract: 0 } } : {}),
        };
    };
    const engineConfig = new Map<string, Record<string, string | null>>();
    let refusedConfig = false;
    const runs: Array<{ tenant: string; request: RunnerRunRequest }> = [];
    // CR-056 (runner 2.8): the runs in the background, their events, the decisions, the work areas taken away.
    const background = new Map<string, { record: RunnerRunRecord; events: RunnerRunEvent[] }>();
    const decisions: Array<{ runId: string; approved: boolean; ids?: string[]; reason?: string }> = [];
    const sessionsDeleted: string[] = [];
    let since2_8 = true;
    // CR-093: a runner 2.23 keeps the copies of the tenants (`as({ tenant })`); off, as one before.
    let since2_23 = false;
    // CR-095 (runner 2.24): its release, and the configurations of the projects of each tenant (`<tenant>/<project>`).
    let release = '2.7.0';
    let since2_24 = false;
    const projects = new Map<string, Record<string, unknown>>();
    let made = 0;
    const emit = (runId: string, event: Record<string, unknown>) => {
        const item = background.get(runId)!;
        item.events.push({ seq: item.events.length + 1, at: '', ...event } as RunnerRunEvent);
        if (event.type === 'status') item.record = { ...item.record, status: event.status as RunnerRunRecord['status'], ...(event.result ? { result: event.result as RunnerRun } : {}) };
    };
    /** The test says how a run in the background goes. */
    const drive = {
        /** CR-057: the runner starts a run of a workflow by itself (a webhook, a time). */
        workflow: (tenant: string, workflow: string, object: string, trigger = 'github', choice?: { project: string; agent: string }) => {
            const runId = `run_wf${++made}`;
            background.set(runId, { record: { runId, tenant, kind: 'agent', name: 'cms/classifier', status: 'queued', createdAt: '2026-12-12T10:00:00.000Z', session: 'wabc', origin: { workflow, trigger, object, step: 1, ...(choice ? { choice } : {}) } }, events: [] });
            emit(runId, { type: 'status', status: 'queued' });
            return runId;
        },
        awaitApply: (runId: string) => { pendingApplies.add(runId); },
        /** CR-081: a run the runner no longer has. */
        forget: (runId: string) => { background.delete(runId); },
        /** CR-059: a run that failed. */
        fail: (runId: string) => emit(runId, { type: 'status', status: 'error', result: { runId, status: 'error', error: 'invalid-output' } }),
        /** A run out of credit (runner 2.11: no failure of a workflow). */
        noCredit: (runId: string) => emit(runId, { type: 'status', status: 'no-credit', result: { runId, status: 'no-credit', until: '2026-12-12T15:00:00.000Z' } }),
        tool: (runId: string, tool: string) => { emit(runId, { type: 'tool-call', id: `c${tool}`, tool, input: {} }); emit(runId, { type: 'tool-result', id: `c${tool}`, tool, status: 'ok' }); },
        hold: (runId: string, tool: string, input: Record<string, unknown>) => {
            const write = { id: 'w1', tool, input, status: 'pending' as const };
            emit(runId, { type: 'tool-result', id: 'cw', tool, status: 'held' });
            emit(runId, { type: 'status', status: 'needs-approval', result: { runId, status: 'needs-approval', output: { confidence: 0.8, reason: 'held', result: { kind: 'lead' } }, writes: [write] } });
        },
        finish: (runId: string, output: unknown = { confidence: 0.9, reason: 'done', result: { kind: 'lead' } }, writes?: RunnerRun['writes']) => emit(runId, {
            type: 'status', status: 'ok',
            result: { runId, status: 'ok', output, usage: { inputTokens: 20, outputTokens: 5 }, paidBy: { provider: 'claude-code', account: 't:a1', kind: 'subscription' }, model: 'sonnet', ...(writes ? { writes } : {}) },
        }),
    };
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
        const methods: RunnerConnection = {
            async pair(_code, _name, scope) {
                const owner = typeof scope === 'object' && scope.app ? scope.app : 'legacy';
                return { key: `rk_platform_${owner}`, record: { id: `pk-${owner}`, kind: 'platform', name: owner, permissions: [], createdAt: '', expiresAt: null, app: owner }, version: '2.7.0' };
            },
            async requestPairing() { throw new Error('not here'); },
            async pollPairing() { throw new Error('not here'); },
            platform: {
                async status() { return { version: release } as never; },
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
            // CR-093 (runner 2.23): a package by its identity; `owner` the asking app when it uses it.
            async packages() { return [...packages.values()].map(({ digestGiven: _d, ...item }) => ({ ...item, owner: app && item.installedBy.some((one) => one.app === app) ? app : item.installedBy[0]?.app ?? item.owner })); },
            async registerPackage(kind, name, archive, digest) { return register(kind, name, archive, digest); },
            ...(since2_23 ? {
                as: (scope: { tenant?: string }) => ({
                    ...connection(_url, key),
                    async registerTenantPackage(kind: RunnerPackageKind, name: string, archive: Uint8Array, digest?: string) { return register(kind, name, archive, digest, scope.tenant); },
                    async removeTenantPackage(kind: RunnerPackageKind, name: string) { return takeOff(kind, name, scope.tenant); },
                }),
            } : {}),
        };
        function register(kind: RunnerPackageKind, name: string, archive: Uint8Array, digest?: string, tenant?: string) {
                if (!app) throw new RunnerError(403, 'no-app');
                const files = filesOf(archive);
                const manifest = JSON.parse(files['agentico.json']);
                if (manifest.name !== name.split('/').pop()) throw new RunnerError(422, 'invalid manifest', { problems: ['name'] });
                // CR-078: a workflow on GitHub issues as the runner 2.19 makes it: its engine, its agent, its webhook.
                if (manifest.type === 'github-issues') {
                    Object.assign(manifest, {
                        team: manifest.agents, agents: ['runner/github-issues-agent'], tools: [], config: [], runtime: 'node24', routing: [], network: ['api.github.com'],
                        hooks: { verify: ['node', 'main.ts'], select: ['node', 'main.ts'], prepare: ['node', 'main.ts'], apply: ['node', 'main.ts'] },
                        triggers: [{ id: 'github', type: 'webhook' }, ...(manifest.triggers ?? [{ id: 'reconcile', type: 'schedule', cron: '*/10 * * * *' }, { id: 'manual', type: 'run' }])],
                        rules: manifest.rules ?? {},
                    });
                }
                const full = name.includes('/') ? name : `${app}/${name}`;
                const at = `${kind}:${full}${tenant ? `@${tenant}` : ''}`;
                if (tenant) manifest.tenant = tenant;
                const before = packages.get(at);
                const others = (before?.installedBy ?? []).filter((one) => one.app !== app);
                const installedBy = [...others, { app, version: manifest.version, at: '' }];
                if (before && before.digest === digest) {
                    packages.set(at, { ...before, installedBy });
                    return { result: 'unchanged' as const, package: { ...before, installedBy } };
                }
                if (before && others.length && before.version.localeCompare(manifest.version, undefined, { numeric: true }) > 0) throw new RunnerError(409, 'newer-installed', { problems: [`${before.version} is installed by ${others.map((one) => one.app).join(', ')}`] });
                const item = { kind, name: full, owner: app, installedBy, ...(tenant ? { tenant } : {}), version: manifest.version, digest: digest!, digestGiven: digest!, size: archive.length, registeredAt: '', status: 'ready' as const, manifest };
                packages.set(at, item);
                return { result: before ? 'replaced' as const : 'created' as const, package: item };
        }
        function takeOff(kind: RunnerPackageKind, name: string, tenant?: string) {
            const full = name.includes('/') ? name : `${app}/${name}`;
            const at = `${kind}:${full}${tenant ? `@${tenant}` : ''}`;
            const item = packages.get(at);
            if (!item || !item.installedBy.some((one) => one.app === app)) return false;
            const left = item.installedBy.filter((one) => one.app !== app);
            if (left.length) packages.set(at, { ...item, installedBy: left });
            else packages.delete(at);
            return true;
        }
        return {
            ...methods,
            async removePackage(kind: RunnerPackageKind, name: string) { return takeOff(kind, name); },
            async removeAllPackages() {
                const mine = [...packages.entries()].filter(([, item]) => item.installedBy.some((one) => one.app === app));
                const gone: Array<{ kind: RunnerPackageKind; name: string }> = [];
                for (const [at, item] of mine) {
                    const left = item.installedBy.filter((one) => one.app !== app);
                    if (left.length) packages.set(at, { ...item, installedBy: left });
                    else {
                        packages.delete(at);
                        gone.push({ kind: item.kind, name: item.name });
                    }
                }
                return gone;
            },
            async tenantPackages() { return active.get(tenantCall(key)) ?? { agents: [], tools: [] }; },
            async setTenantPackages(given) {
                const tenant = tenantCall(key);
                if (incomplete && given.workflows?.length) throw new RunnerError(409, 'workflow-incomplete', { problems: ['cms/triage: hooks/select.mjs is missing'] });
                active.set(tenant, given);
                return given;
            },
            async setNotify(set) { notify.push(set); return { url: set.url }; },
            // CR-095: before 2.24 the route is not there (a 404 of the router, not `no-project`).
            async project(project: string) {
                const tenant = tenantCall(key);
                if (!since2_24) throw new RunnerError(404, 'not found');
                const config = projects.get(`${tenant}/${project}`);
                if (!config) throw new RunnerError(404, 'no-project');
                return config;
            },
            async setProject(project: string, config: Record<string, unknown>) {
                const tenant = tenantCall(key);
                if (!since2_24) throw new RunnerError(404, 'not found');
                projects.set(`${tenant}/${project}`, config);
                return config;
            },
            async removeProject(project: string) {
                const tenant = tenantCall(key);
                if (!since2_24) throw new RunnerError(404, 'not found');
                return projects.delete(`${tenant}/${project}`);
            },
            async tenantWorkflow(name) {
                const tenant = tenantCall(key);
                const item = packages.get(`workflow:${name}`);
                if (!item) throw new RunnerError(404, 'no-package');
                const manifest = item.manifest as unknown as { triggers: Array<{ id: string; type: 'webhook' | 'schedule' | 'run'; cron?: string }>; version: string; label: string; type?: string };
                const typed = manifest.type === 'github-issues';
                return {
                    name, version: manifest.version, label: manifest.label, active: Boolean(active.get(tenant)?.workflows?.includes(name)),
                    ...(typed ? { githubIssues: { workflowId: 'x', team: [], contract: contract.get(`${tenant}|${name}`) ?? [], contracts: [1] } } : {}),
                    triggers: manifest.triggers.map((trigger) => {
                        if (typed && trigger.type === 'webhook') {
                            const hook = connectionHooks.get(tenant);
                            return { id: trigger.id, type: trigger.type, enabled: Boolean(hook), ...(hook ? { path: `/hooks/${hook}`, url: `https://runner.test/hooks/${hook}` } : {}) };
                        }
                        if (trigger.type === 'webhook') {
                            const id = hooks.get(`${tenant}|${name}|${trigger.id}`) ?? 'wh_1';
                            return { id: trigger.id, type: trigger.type, enabled: true, path: `/hooks/${id}`, url: `https://runner.test/hooks/${id}` };
                        }
                        return { id: trigger.id, type: trigger.type, enabled: true, ...(trigger.cron ? { cron: trigger.cron, default: trigger.cron } : {}) };
                    }),
                    config: { fields: [], missing: [] },
                    pendingApplies: [...pendingApplies].map((runId) => ({ runId, key: background.get(runId)?.record.origin?.object ?? '', agent: 'cms/classifier' })),
                    rules: rulesView(rules.get(`${tenant}|${name}`)),
                };
            },
            async runs(filter) {
                const tenant = tenantCall(key);
                return [...background.values()].map((item) => item.record).filter((record) => record.tenant === tenant
                    && (!filter?.origin || (filter.origin === 'workflow' ? Boolean(record.origin) : record.origin?.workflow === filter.origin)));
            },
            async setWorkflowSchedules(name, set) { schedules.push({ tenant: tenantCall(key), name, set }); return []; },
            async setWorkflowRules(name, patch) {
                const id = `${tenantCall(key)}|${name}`;
                const own = { ...rules.get(id) };
                for (const [rule, value] of Object.entries(patch)) {
                    if (value === null) delete own[rule];
                    else if (typeof value === 'number' && value > 60) throw new RunnerError(400, 'invalid', { problems: [`${rule}: too much`] });
                    else if (typeof value === 'number') own[rule] = value;
                }
                rules.set(id, own);
                return rulesView(own);
            },
            async rotateWebhook(name, trigger) {
                const tenant = tenantCall(key);
                hooks.set(`${tenant}|${name}|${trigger}`, `wh_${hooks.size + 2}`);
                return this.tenantWorkflow!(name);
            },
            async runWorkflow(name, event, trigger) {
                const tenant = tenantCall(key);
                if (!active.get(tenant)?.workflows?.includes(name)) throw new RunnerError(409, 'not-active');
                const runId = drive.workflow(tenant, name, String(event.issue ?? 'x'), trigger ?? 'manual');
                return { launched: [{ key: String(event.issue ?? 'x'), runId, agent: 'cms/classifier' }], skipped: [{ key: 'old', reason: 'claimed' }] };
            },
            async decideApply(name, runId, approved) {
                tenantCall(key);
                applies.push({ name, runId, approved });
                pendingApplies.delete(runId);
                return this.tenantWorkflow!(name);
            },
            async workflowConfig() { tenantCall(key); return { fields: [], missing: [] }; },
            // CR-076: what an app told an engine, by tenant.
            async setWorkflowConfig(name, values) {
                const id = `${tenantCall(key)}:${name}`;
                if (refusedConfig) throw new Error('fetch failed');
                engineConfig.set(id, { ...engineConfig.get(id), ...values });
                return { fields: [], missing: [] };
            },
            async toolConfig(name) {
                const tenant = tenantCall(key);
                const fields = (packages.get(`tool:${name}`)?.manifest as { config: Array<{ name: string; secret: boolean; required: boolean }> }).config;
                const values = configs.get(`${tenant}:${name}`) ?? {};
                return { fields: fields.map((field) => ({ name: field.name, secret: field.secret === true, required: field.required !== false, given: field.name in values })), missing: fields.filter((field) => !(field.name in values)).map((field) => field.name) };
            },
            async setToolConfig(name, values) {
                const tenant = tenantCall(key);
                const next: Record<string, string> = { ...configs.get(`${tenant}:${name}`) };
                for (const [field, value] of Object.entries(values)) {
                    if (value === null) delete next[field];
                    else next[field] = value;
                }
                configs.set(`${tenant}:${name}`, next);
                return this.toolConfig!(name);
            },
            async run(request, how) {
                const tenant = tenantCall(key);
                const list = active.get(tenant) ?? { agents: [], tools: [] };
                if (!(request.kind === 'agent' ? list.agents : list.tools).includes(request.name)) throw new RunnerError(409, 'not-active');
                runs.push({ tenant, request });
                if (how?.async && since2_8) {
                    const runId = `run_bg${++made}`;
                    background.set(runId, { record: { runId, tenant, kind: request.kind, name: request.name, status: 'queued', createdAt: '' }, events: [] });
                    emit(runId, { type: 'status', status: 'queued' });
                    return { runId, status: 'queued' as const };
                }
                if (request.kind === 'tool') return { runId: 'run_t', status: 'ok', output: { summary: `short: ${String(request.input.text)}` } };
                // An agent written as a package may answer its own object, no envelope.
                if ((request.input as Record<string, unknown>)?.plain === true) return { runId: 'run_p', status: 'ok', output: { issue: 4, left: true, next: '' } };
                return { runId: 'run_a', status: 'ok', output: { confidence: 0.9, reason: 'a quote', result: { kind: 'lead' } }, usage: { inputTokens: 10, outputTokens: 3 }, paidBy: { provider: 'claude-code', account: 't:a1', kind: 'subscription' }, model: 'sonnet' };
            },
            async getRun(runId) {
                tenantCall(key);
                const item = background.get(runId);
                if (!item) throw new RunnerError(404, 'no-run');
                return item.record;
            },
            async *runEvents(runId, after = 0, signal) {
                tenantCall(key);
                let seen = after;
                for (;;) {
                    const item = background.get(runId)!;
                    for (const event of item.events.filter((one) => one.seq > seen)) {
                        seen = event.seq;
                        yield event;
                    }
                    const status = item.record.status;
                    if (status !== 'queued' && status !== 'running') return;
                    if (signal?.aborted) return;
                    await new Promise((resolve) => setTimeout(resolve, 5));
                }
            },
            async approveRun(runId, writes) {
                tenantCall(key);
                decisions.push({ runId, approved: true, ...(writes?.ids ? { ids: writes.ids } : {}) });
                emit(runId, { type: 'status', status: 'running' });
                return background.get(runId)!.record;
            },
            async rejectRun(runId, writes) {
                tenantCall(key);
                decisions.push({ runId, approved: false, ...(writes?.reason ? { reason: writes.reason } : {}) });
                emit(runId, { type: 'status', status: 'running' });
                return background.get(runId)!.record;
            },
            async cancelRun(runId) {
                tenantCall(key);
                emit(runId, { type: 'status', status: 'cancelled', result: { runId, status: 'cancelled' } });
                return background.get(runId)!.record;
            },
            async deleteSession(session) { tenantCall(key); sessionsDeleted.push(session); return true; },
            async connection(name) { return connectionView(tenantCall(key), name); },
            async setConnection(name, values) {
                const tenant = tenantCall(key);
                const next: Record<string, string> = { ...connections.get(`${tenant}:${name}`) };
                for (const [field, value] of Object.entries(values)) {
                    if (!CONNECTION_FIELDS[name].some((item) => item.name === field)) throw new RunnerError(400, 'invalid', { problems: [`${field}: not a field`] });
                    if (value === null) delete next[field];
                    else next[field] = value;
                }
                connections.set(`${tenant}:${name}`, next);
                return connectionView(tenant, name);
            },
            async rotateConnectionWebhook() {
                const tenant = tenantCall(key);
                connectionHooks.set(tenant, `wh_t${++made}${tenant}`);
                return connectionView(tenant, 'github');
            },
        };
    };
    return { connections, connectionHooks, githubEvents, contract, rules, engineConfig, refuseConfig: (value: boolean) => { refusedConfig = value; }, connection, packages, active, configs, runs, old, background, drive, decisions, sessionsDeleted, notify, schedules, applies, before2_8: () => { since2_8 = false; }, tenantCopies: () => { since2_23 = true; }, refuseWorkflows: () => { incomplete = true; }, projects, release2_24: () => { since2_24 = true; release = '2.24.0'; } };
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

function serverOf(app: string, runner: ReturnType<typeof fakeRunner>, agents: { code?: AgentSpec[]; packages?: AppPackage[] }, stores = memoryStores(), extra: { workflows?: AppWorkflows; projects?: string[]; tenantOwned?: { runners?: boolean }; publicUrl?: string; onWebhookRotated?: NonNullable<Parameters<typeof createAgenticoServer>[0]['agents']>['onWebhookRotated']; migrationWait?: { maxMs: number; pollMs: number }; connectAgentChats?: Parameters<typeof createAgenticoServer>[0]['connectAgentChats']; onAgentChatsMoved?: NonNullable<Parameters<typeof createAgenticoServer>[0]['agents']>['onAgentChatsMoved']; agentChats?: NonNullable<Parameters<typeof createAgenticoServer>[0]['agents']>['agentChats'] } = {}) {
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
        ...(extra.projects ? { projects: async () => extra.projects!.map((id) => ({ id })) } : {}),
        ...(extra.tenantOwned ? { tenantOwned: extra.tenantOwned } : {}),
        ...(extra.publicUrl ? { publicUrl: extra.publicUrl } : {}),
        ...(extra.migrationWait ? { migrationWait: extra.migrationWait } : {}),
        ...(extra.connectAgentChats ? { connectAgentChats: extra.connectAgentChats } : {}),
        agents: {
            ...(extra.onAgentChatsMoved ? { onAgentChatsMoved: extra.onAgentChatsMoved } : {}),
            ...(extra.agentChats ? { agentChats: extra.agentChats } : {}),
            ...(extra.onWebhookRotated ? { onWebhookRotated: extra.onWebhookRotated } : {}),
            code: (agents.code ?? []).map((spec) => ({ spec })),
            ...(agents.packages ? { packages: agents.packages } : {}),
            ...(extra.workflows ? { workflows: extra.workflows } : {}),
            model: async () => ({ output: { confidence: 1, reason: 'here', result: { kind: 'local' } } }),
        },
        log: (event, details) => lines.push(JSON.stringify({ event, ...details })),
    });
    const call = async (as: AgenticoIdentity, method: string, path: string, body?: unknown) => {
        who = as;
        const response = await server.handle(new Request(`https://${app}.example/api${path}`, { method, ...(body !== undefined ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }));
        const text = await response.text();
        // CR-091: a stream of events (one JSON per line) is read as its text.
        const parsed = (() => { try { return text ? JSON.parse(text) : undefined; } catch { return undefined; } })();
        return { status: response.status, json: parsed as any, text };
    };
    const platform: AgenticoIdentity = { user: { id: 'ops' }, role: 'platform', app };
    const admin: AgenticoIdentity = { user: { id: 'boss' }, role: 'admin', app, organization: 'acme' };
    const member: AgenticoIdentity = { user: { id: 'ana' }, role: 'member', app, organization: 'acme' };
    return { server, call, platform, admin, member, stores, lines };
}

describe('packages of the app', () => {
    it('a declarative agent of the app becomes a package; one with tools that are packages is an agent harness; with memory it is not', () => {
        const made = agentPackageOf(classifier);
        expect(made).toMatchObject({ package: { kind: 'agent', name: 'classifier', version: '3.0.0', defaults: { threshold: 0.7 } } });
        expect(agentPackageOf(withTools)).toEqual({ skipped: 'uses tools that are not packages: read_page' });
        // CR-056: its tools packages, it is an agent harness with them (another app's named <app>/<name>).
        const harness = agentPackageOf({ ...withTools, tools: ['read_page', 'crm/lookup'] }, ['read_page']);
        expect(harness).toMatchObject({ package: { execution: 'harness', tools: ['read_page', 'crm/lookup'] } });
        const harnessFiles = packageFiles({ ...(harness as { package: AgentPackage }).package, skills: { sitemap: '# Reading a sitemap' } });
        expect(JSON.parse(String(harnessFiles[0].data))).toMatchObject({ execution: 'harness', tools: ['read_page', 'crm/lookup'] });
        expect(harnessFiles.at(-1)).toEqual({ path: 'skills/sitemap/SKILL.md', data: '# Reading a sitemap' });
        expect(checkPackage({ ...(harness as { package: AgentPackage }).package, execution: 'model' })).toEqual(['helper: an agent with tools is execution "harness"']);
        expect(agentPackageOf({ ...classifier, memory: 'read' })).toEqual({ skipped: 'uses the memory' });
        // The answer the runner checks is the envelope: confidence, reason, result.
        const files = packageFiles((made as { package: AppPackage }).package);
        const manifest = JSON.parse(String(files[0].data));
        expect(manifest).toMatchObject({ kind: 'agent', execution: 'model', tools: [], commands: [{ name: 'classify', instruction: 'prompts/classify.md', outputSchema: { required: ['confidence', 'reason', 'result'] } }] });
        expect(files[1]).toEqual({ path: 'prompts/classify.md', data: 'Say whether it is a lead.' });
        expect([packageVersion('1.2'), packageVersion('v4 beta')]).toEqual(['1.2.0', '0.0.0-v4-beta']);
        // An envelope of the app with other names: the package still answers in the one of the runner.
        const named = agentPackageOf({ ...classifier, commands: classifier.commands.map((command) => ({ ...command, envelope: { confidence: 'confidenza', reason: 'motivo', result: 'dati' } })) });
        expect((named as { package: AgentPackage }).package.commands[0].outputSchema).toMatchObject({ required: ['confidence', 'reason', 'result'] });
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
        expect(report, JSON.stringify(report)).toMatchObject({ created: ['cms/read_sitemap', 'cms/classifier'], skipped: [{ name: 'helper', reason: 'uses tools that are not packages: read_page' }] });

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
        expect(runner.active.get('acme')).toEqual({ agents: ['cms/classifier'], tools: ['cms/read_sitemap', 'crm/summarize'], workflows: [] });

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

    it('CR-074: the runner of the chats gets the agents and the tools, never the workflows; with a workflow on the background does not move', async () => {
        const main = fakeRunner();
        const chats = fakeRunner();
        const both = { ...main, connection: ((url: string, key?: string) => (url.includes('runner2') ? chats : main).connection(url, key as never)) as typeof main.connection };
        const cms = serverOf('cms', both, { packages: [sitemap(), triage()], code: [classifier] });
        const { json: { runner: first } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        const { json: { runner: second } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner2.test', code: 'Z' });
        for (const { id } of [first, second]) await cms.stores.records.put('agentico_runners', { ...(await cms.stores.records.get<{ id: string }>('agentico_runners', id))!, owners: ['acme'] });
        await cms.server.fleet('cms').assign('acme', first.id);
        const ready = async () => {
            await cms.call(cms.admin, 'PUT', '/packages/config/cms/read_sitemap', { values: { token: 't' } });
            await cms.stores.records.put('agentico_namespaces', { ...(await cms.stores.records.get<{ id: string }>('agentico_namespaces', 'acme'))!, defaults: { 'claude-code': { model: 'sonnet' } } });
            return cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
        };
        expect((await ready()).status).toBe(200);
        expect((await cms.call(cms.admin, 'PUT', '/organization', { chat: { where: second.id } })).status).toBe(200);
        expect(main.active.get('acme')).toMatchObject({ workflows: ['cms/triage'] });
        expect(chats.active.get('acme')).toMatchObject({ agents: ['cms/classifier'], workflows: [] });
        // Switched again: both get the list, the workflows on one.
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'agent', name: 'cms/classifier', active: true });
        await cms.call(cms.platform, 'POST', '/packages/sync');
        expect(chats.active.get('acme')).toMatchObject({ workflows: [] });

        const refused = await cms.call(cms.admin, 'PUT', '/organization', { background: { runnerId: second.id }, chat: { where: 'cloud' } });
        expect([refused.status, refused.json]).toEqual([409, { error: 'workflows-active', workflows: ['cms/triage'] }]);
        expect((await cms.call(cms.admin, 'GET', '/organization')).json.place).toMatchObject({ background: { runnerId: first.id }, chat: { where: second.id } });
        expect((await cms.call(cms.platform, 'PUT', '/namespaces/acme', { runnerId: second.id })).status).toBe(409);

        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: false });
        expect((await cms.call(cms.admin, 'PUT', '/organization', { background: { runnerId: second.id } })).json.place.background.runnerId).toBe(second.id);
        // The defaults were of the runner before: a workflow does not go on with them.
        expect((await cms.stores.records.get<{ id: string; defaults?: unknown }>('agentico_namespaces', 'acme'))!.defaults).toBeUndefined();
        expect((await ready()).status).toBe(200);
        expect(chats.active.get('acme')).toMatchObject({ workflows: ['cms/triage'] });
        expect(main.active.get('acme')).toMatchObject({ workflows: [] });
    });

    /** Two runners of acme (and one of another organization), the app with a workflow, its agent and its tool. */
    async function installed() {
        const fakes = { one: fakeRunner(), two: fakeRunner(), other: fakeRunner() };
        const down = new Set<string>();
        const both = { ...fakes.one, connection: ((url: string, key?: string) => {
            const name = (['two', 'other'] as const).find((item) => url.includes(item)) ?? 'one';
            const made = fakes[name].connection(url, key as never);
            return { ...made, packages: async () => { if (down.has(name)) throw new Error('fetch failed'); return made.packages!(); } };
        }) as typeof fakes.one.connection };
        const declared = { packages: [sitemap(), triage()], code: [classifier] };
        const cms = serverOf('cms', both, declared, memoryStores(), { tenantOwned: { runners: true } });
        const ids: Record<string, string> = {};
        for (const [name, owners] of [['one', ['acme', 'globex']], ['two', ['acme']], ['other', ['globex']]] as const) {
            ids[name] = (await cms.call(cms.platform, 'POST', '/runners', { url: `https://${name}.test`, code: 'Y' })).json.runner.id;
            await cms.stores.records.put('agentico_runners', { ...(await cms.stores.records.get<{ id: string }>('agentico_runners', ids[name]))!, owners: [...owners] });
        }
        await cms.server.fleet('cms').assign('acme', ids.one);
        const change = (action: string, kind: string, name: string, confirm = false, as = cms.admin) => cms.call(as, 'POST', `/runners/${ids.one}/packages`, { action, kind, name, ...(confirm ? { confirm } : {}) });
        return { ...cms, fakes, both, declared, ids, down, change };
    }

    it('CR-075: the sheet of a runner lists what is on it; uninstalled stays off at a sync and a restart, installed again it is updated', async () => {
        const cms = await installed();
        const { fakes, ids, change } = cms;
        const crm = serverOf('crm', fakes.one, { packages: [summarize] });
        await crm.call(crm.platform, 'POST', '/runners', { url: 'https://one.test', code: 'X' });
        const sheet = (await cms.call(cms.admin, 'GET', `/runners/${ids.one}/packages`)).json;
        expect(sheet.packages.map((item: any) => [item.name, item.own, item.state, item.version])).toEqual([
            ['cms/classifier', true, 'ready', '3.0.0'], ['cms/read_sitemap', true, 'ready', '1.0.0'], ['cms/triage', true, 'ready', '1.0.0'], ['crm/summarize', false, 'ready', '0.1.0'],
        ]);
        // CR-079: what stops one is said in the sheet, before the click, by name.
        expect(sheet.packages.find((item: any) => item.name === 'cms/classifier').blocked).toEqual({ neededBy: ['Triage'] });
        expect(sheet.packages.find((item: any) => item.name === 'cms/triage').blocked).toBeUndefined();
        // What another needs, and what is of another app, does not go.
        expect((await change('uninstall', 'agent', 'cms/classifier', true)).json).toEqual({ error: 'needed-by', packages: [{ kind: 'workflow', name: 'cms/triage' }] });
        expect((await change('uninstall', 'tool', 'crm/summarize', true)).json).toEqual({ error: 'not-own' });
        expect(fakes.one.packages.size).toBe(4);

        // The tool only the workflow needs goes with it; the agent the chats offer stays.
        const asked = await change('uninstall', 'workflow', 'cms/triage');
        expect([asked.status, asked.json]).toEqual([409, { error: 'needs-confirmation', uninstall: [{ kind: 'workflow', name: 'cms/triage' }, { kind: 'tool', name: 'cms/read_sitemap' }], organizations: ['acme'], others: 0 }]);
        const gone = await change('uninstall', 'workflow', 'cms/triage', true);
        expect(gone.json.packages.filter((item: any) => item.own).map((item: any) => [item.name, item.state, item.uninstalled?.by])).toEqual([
            ['cms/classifier', 'ready', undefined], ['cms/read_sitemap', 'not-installed', 'boss'], ['cms/triage', 'not-installed', 'boss'],
        ]);
        expect(fakes.one.active.get('acme')).toEqual({ agents: ['cms/classifier'], tools: [], workflows: [] });

        const after = serverOf('cms', cms.both, { ...cms.declared, packages: [sitemap('1.1.0'), triage()] }, cms.stores, { tenantOwned: { runners: true } });
        const reports = (await after.call(after.platform, 'POST', '/packages/sync')).json.reports;
        expect(reports.find((item: any) => item.runner === ids.one)).toMatchObject({ created: [], uninstalled: ['cms/read_sitemap', 'cms/triage'] });
        expect([...fakes.one.packages.keys()].sort()).toEqual(['agent:cms/classifier', 'tool:crm/summarize']);
        expect(fakes.two.packages.get('tool:cms/read_sitemap')?.version).toBe('1.1.0');

        // Not switched on where it is not; installed again with all it needs, said first.
        const on = await after.call(after.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
        expect(on.json).toEqual({ error: 'not-installed', packages: ['cms/read_sitemap', 'cms/triage'] });
        const install = (confirm: boolean) => after.call(after.admin, 'POST', `/runners/${ids.one}/packages`, { action: 'install', kind: 'workflow', name: 'cms/triage', confirm });
        expect((await install(false)).json).toEqual({ error: 'needs-confirmation', install: [{ kind: 'tool', name: 'cms/read_sitemap' }, { kind: 'workflow', name: 'cms/triage' }] });
        expect((await install(true)).status).toBe(200);
        expect(fakes.one.packages.get('tool:cms/read_sitemap')?.version).toBe('1.1.0');
        const again = serverOf('cms', cms.both, { ...cms.declared, packages: [sitemap('1.2.0'), triage()] }, cms.stores);
        await again.call(again.platform, 'POST', '/packages/sync');
        expect(fakes.one.packages.get('tool:cms/read_sitemap')?.version).toBe('1.2.0');
    });

    it('CR-075: a workflow on is not uninstalled; of the organizations of others only how many', async () => {
        const cms = await installed();
        const { ids, change } = cms;
        await cms.server.fleet('cms').assign('globex', ids.one);
        await cms.stores.records.put('agentico_package_activation', { id: 'globex', choices: { 'workflow:cms/triage': true } });
        expect((await change('uninstall', 'workflow', 'cms/triage', true)).json).toEqual({ error: 'workflow-active', organizations: [], others: 1 });
        expect((await change('uninstall', 'workflow', 'cms/triage', true, cms.platform)).json).toEqual({ error: 'workflow-active', organizations: ['globex'], others: 0 });
        // CR-079: said in the sheet before the click, as the refusal says it.
        const sheet = (await cms.call(cms.admin, 'GET', `/runners/${ids.one}/packages`)).json;
        expect(sheet.packages.find((item: any) => item.name === 'cms/triage').blocked).toEqual({ on: { organizations: [], others: 1 } });
        // CR-079: another version on the runner than the app's (another archive): the app's where the state is.
        const there = cms.fakes.one.packages.get('tool:cms/read_sitemap')!;
        cms.fakes.one.packages.set('tool:cms/read_sitemap', { ...there, version: '0.9.0', digest: 'other' });
        const tool = (await cms.call(cms.admin, 'GET', `/runners/${ids.one}/packages`)).json.packages.find((item: any) => item.name === 'cms/read_sitemap');
        expect([tool.state, tool.version, tool.latest]).toEqual(['outdated', '0.9.0', '1.0.0']);
        expect(cms.fakes.one.packages.has('workflow:cms/triage')).toBe(true);
    });

    it('CR-075: a new version that needs a tool taken off brings it back; a runner that is off is said, its choices kept', async () => {
        const cms = await installed();
        const { ids, down, fakes } = cms;
        await cms.change('uninstall', 'workflow', 'cms/triage', true);
        const grown = serverOf('cms', cms.both, { packages: [sitemap(), triage(), defineToolPackage({ ...summarize, name: 'extra' })], code: [{ ...classifier, tools: ['read_sitemap'] }] }, cms.stores, { tenantOwned: { runners: true } });
        await grown.call(grown.platform, 'POST', '/packages/sync');
        expect([...fakes.one.packages.keys()].sort()).toEqual(['agent:cms/classifier', 'tool:cms/extra', 'tool:cms/read_sitemap']);

        down.add('one');
        expect((await grown.call(grown.admin, 'GET', `/runners/${ids.one}/packages`)).json).toEqual({ reach: 'unreachable', packages: [] });
        expect((await grown.call(grown.admin, 'POST', `/runners/${ids.one}/packages`, { action: 'uninstall', kind: 'tool', name: 'cms/extra', confirm: true })).json).toEqual({ error: 'runner-unreachable' });
        down.clear();
        await grown.call(grown.platform, 'POST', '/packages/sync');
        expect(fakes.one.packages.has('workflow:cms/triage')).toBe(false);
    });

    it('CR-075: the pages say where each is installed, only on the runners the person may see; the sheet is for who administers it', async () => {
        const cms = await installed();
        const { ids, down } = cms;
        const read = async (as: AgenticoIdentity) => (await cms.call(as, 'GET', '/packages/installed')).json;
        expect((await read(cms.admin)).installed['workflow:cms/triage'].map((on: any) => [on.runner.name, on.version]).sort()).toEqual([['one.test', '1.0.0'], ['two.test', '1.0.0']]);
        expect((await read(cms.member)).installed['workflow:cms/triage'].every((on: any) => on.manage === false)).toBe(true);
        down.add('two');
        expect((await read(cms.admin)).unread).toEqual(['two.test']);
        expect((await cms.call(cms.member, 'GET', `/runners/${ids.one}/packages`)).status).toBe(403);
        expect([403, 404]).toContain((await cms.call(cms.admin, 'GET', `/runners/${ids.other}/packages`)).status);
        expect([403, 404]).toContain((await cms.call(cms.admin, 'POST', `/runners/${ids.other}/packages`, { action: 'uninstall', kind: 'workflow', name: 'cms/triage', confirm: true })).status);
        expect(cms.fakes.other.packages.has('workflow:cms/triage')).toBe(true);
    });

    it('CR-075: a runner chosen for the organization: what is missing there is said, and installed in the same step', async () => {
        const cms = await installed();
        const { ids, fakes } = cms;
        for (const [kind, name] of [['workflow', 'cms/triage'], ['agent', 'cms/classifier']]) await cms.call(cms.admin, 'POST', `/runners/${ids.two}/packages`, { action: 'uninstall', kind, name, confirm: true });
        expect(fakes.two.packages.size).toBe(0);
        const missing = async (use: string) => (await cms.call(cms.admin, 'GET', `/organization/missing?runner=${ids.two}&use=${use}`)).json;
        // The workflow it never used is not missed; one it switched off to move is.
        expect((await missing('background')).missing.map((item: any) => item.name)).toEqual(['cms/classifier']);
        await cms.stores.records.put('agentico_package_activation', { id: 'acme', choices: { 'workflow:cms/triage': false } });
        expect(await missing('background')).toMatchObject({ canInstall: true, missing: [{ name: 'cms/classifier' }, { name: 'cms/read_sitemap' }, { name: 'cms/triage', label: 'Triage', own: true }] });
        expect((await missing('chat')).missing.map((item: any) => item.name)).toEqual(['cms/classifier']);
        expect((await cms.call(cms.admin, 'GET', `/organization/missing?runner=${ids.other}`)).status).toBe(404);

        const moved = await cms.call(cms.admin, 'PUT', '/organization', { background: { runnerId: ids.two }, install: true });
        expect(moved.json.place.background.runnerId).toBe(ids.two);
        expect([...fakes.two.packages.keys()].sort()).toEqual(['agent:cms/classifier', 'tool:cms/read_sitemap', 'workflow:cms/triage']);
        expect(fakes.two.active.get('acme')).toMatchObject({ agents: ['cms/classifier'] });
    });

    describe('CR-076: the workflows an app makes one package run', () => {
        const delivery: AppWorkflow = { id: 'delivery', name: 'Software delivery', engine: 'triage', agents: [{ id: 'cms__anna', label: 'Anna' }], projects: [{ id: 'shop', name: 'Shop', objects: 'acme/shop#', event: { repository: 'acme/shop' } }] };
        const content: AppWorkflow = { id: 'content', name: 'Content', engine: 'triage', agents: [], projects: [{ id: 'blog', name: 'Blog', objects: 'acme/blog#', event: { repository: 'acme/blog' } }] };
        const unused: AppWorkflow = { id: 'unused', name: 'Unused', engine: 'triage', agents: [], projects: [] };
        async function engine(declaresField = true) {
            const runner = fakeRunner();
            const cms = serverOf('cms', runner, {
                packages: [sitemap(), triage({}, declaresField ? { config: [{ name: 'workflowsOff', required: false }] } : {})], code: [classifier],
            }, memoryStores(), { workflows: { list: () => [delivery, content, unused], offField: 'workflowsOff' }, projects: ['shop'] });
            const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
            await cms.server.fleet('cms').assign('acme', entry.id);
            await cms.call(cms.admin, 'PUT', '/packages/config/cms/read_sitemap', { values: { token: 't' } });
            await cms.stores.records.put('agentico_namespaces', { ...(await cms.stores.records.get<{ id: string }>('agentico_namespaces', 'acme'))!, defaults: { 'claude-code': { model: 'sonnet' } } });
            const set = (id: string, active: boolean, as = cms.admin) => cms.call(as, 'PUT', `/packages/declared/${id}`, { active, confirm: true });
            const on = (json: any) => json.workflows.filter((item: any) => item.active).map((item: any) => item.id);
            const told = () => JSON.parse(runner.engineConfig.get('acme:cms/triage')?.workflowsOff ?? '[]').map((item: any) => item.id);
            return { ...cms, runner, set, on, told };
        }

        it('an engine already on has them all on, and is told nothing; each is shown with the projects the person may see', async () => {
            const cms = await engine();
            await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
            const { json } = await cms.call(cms.member, 'GET', '/packages');
            expect(cms.on(json)).toEqual(['delivery', 'content', 'unused']);
            expect(json.workflows.map((item: any) => [item.name, item.engine, item.projects])).toEqual([
                ['Software delivery', 'cms/triage', [{ id: 'shop', name: 'Shop' }]], ['Content', 'cms/triage', []], ['Unused', 'cms/triage', []],
            ]);
            expect(cms.runner.engineConfig.size).toBe(0);
            expect((await cms.set('delivery', false, cms.member)).status).toBe(403);
            expect((await cms.set('nothing', false)).status).toBe(404);
        });

        it('one off leaves the engine to the others; the last off switches it off; one on again goes on alone', async () => {
            const cms = await engine();
            const active = () => cms.runner.active.get('acme')?.workflows;
            // The first on: the engine goes on with that one only, as the page showed the others off.
            expect(cms.on((await cms.set('delivery', true)).json)).toEqual(['delivery']);
            expect([active(), cms.told()]).toEqual([['cms/triage'], ['content', 'unused']]);
            expect(cms.on((await cms.set('content', true)).json)).toEqual(['delivery', 'content']);
            expect(cms.on((await cms.set('delivery', false)).json)).toEqual(['content']);
            expect([active(), cms.told()]).toEqual([['cms/triage'], ['delivery', 'unused']]);
            expect(JSON.parse(cms.runner.engineConfig.get('acme:cms/triage')!.workflowsOff!)[0]).toEqual({ id: 'delivery', name: 'Software delivery', objects: ['acme/shop#'] });
            expect(cms.on((await cms.set('content', false)).json)).toEqual([]);
            expect(active()).toEqual([]);
            expect(cms.on((await cms.set('delivery', true)).json)).toEqual(['delivery']);
            expect(cms.told()).toEqual(['content', 'unused']);
        });

        it('nothing is kept of a switch the engine was not told: the runner off, an engine that does not know of them', async () => {
            const cms = await engine();
            await cms.set('delivery', true);
            cms.runner.refuseConfig(true);
            const failed = await cms.set('content', true);
            expect([failed.status, failed.json.error]).toEqual([409, 'runner-unreachable']);
            expect(cms.on((await cms.call(cms.admin, 'GET', '/packages')).json)).toEqual(['delivery']);

            const old = await engine(false);
            await old.call(old.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
            expect((await old.set('delivery', false)).json.error).toBe('engine-too-old');
            expect(old.on((await old.call(old.admin, 'GET', '/packages')).json)).toEqual(['delivery', 'content', 'unused']);
        });

        it('its sheet has only its runs; "Check now" starts its projects only, and not while it is off', async () => {
            const cms = await engine();
            await cms.set('delivery', true);
            cms.runner.drive.workflow('acme', 'cms/triage', 'acme/shop#1');
            cms.runner.drive.workflow('acme', 'cms/triage', 'acme/blog#2');
            const sheet = async (id: string) => (await cms.call(cms.admin, 'GET', `/packages/workflows/cms/triage?declared=${id}`)).json.workflow;
            expect([(await sheet('delivery')).active, (await sheet('delivery')).runs.map((run: any) => run.object)]).toEqual([true, ['acme/shop#1']]);
            expect([(await sheet('content')).active, (await sheet('content')).runs.map((run: any) => run.object)]).toEqual([false, ['acme/blog#2']]);
            expect((await cms.call(cms.admin, 'POST', '/packages/declared/delivery/check', {})).json.launched).toHaveLength(1);
            expect((await cms.call(cms.admin, 'POST', '/packages/declared/content/check', {})).json.error).toBe('not-active');
        });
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
        // Its own object, not an envelope: that is its result.
        const plain = await cms.call(cms.member, 'POST', '/agents/classifier/classify', { input: { subject: 'Quote', plain: true }, options: { where: 'runner' } });
        expect(plain.json.run).toMatchObject({ status: 'ok', result: { issue: 4, left: true, next: '' } });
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
        expect(page.catalog.tools).toEqual([{ id: 'crm.summarize', label: 'Summarize · crm', writes: false }]);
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

describe('CR-093: the packages on the runner by their identity (runner 2.23)', () => {
    const shared = (version = '1.0.0') => ({ ...sitemap(version), group: 'web-tools' });

    it('a package with a group of its own is that identity, of the app; two apps install it, each takes itself off', async () => {
        const runner = fakeRunner();
        const cms = serverOf('cms', runner, { packages: [shared()] });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        expect([...runner.packages.keys()]).toEqual(['tool:web-tools/read_sitemap']);
        const crm = serverOf('crm', runner, { packages: [shared()] });
        await crm.call(crm.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'X' });
        expect(runner.packages.get('tool:web-tools/read_sitemap')!.installedBy.map((one) => one.app)).toEqual(['cms', 'crm']);

        // Of the app, on by default; who installed it is said.
        const state = (await cms.call(cms.admin, 'GET', '/packages')).json;
        const item = state.packages.find((one: any) => one.name === 'web-tools/read_sitemap');
        expect([item.own, item.active]).toEqual([true, true]);
        expect(item.installedBy).toEqual([{ app: 'cms', version: '1.0.0' }, { app: 'crm', version: '1.0.0' }]);
        expect(runner.active.get('acme')).toMatchObject({ tools: ['web-tools/read_sitemap'] });

        // One app goes: the package stays for the other.
        const [mine] = (await cms.call(cms.platform, 'GET', '/runners')).json.runners;
        await cms.call(cms.platform, 'DELETE', `/runners/${mine.id}`);
        expect(runner.packages.get('tool:web-tools/read_sitemap')!.installedBy.map((one) => one.app)).toEqual(['crm']);
    });

    it('a newer version another app installed stays: said in the report, not outdated, never replaced', async () => {
        const runner = fakeRunner();
        const crm = serverOf('crm', runner, { packages: [shared('1.2.0')] });
        await crm.call(crm.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'X' });
        const cms = serverOf('cms', runner, { packages: [shared('1.0.0')] });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        const report = (await cms.stores.records.list<any>('agentico_package_sync'))[0];
        expect(report.newer).toEqual([{ name: 'web-tools/read_sitemap', problems: ['1.2.0 is installed by crm'] }]);
        expect(report.removed).toEqual([]);
        expect(runner.packages.get('tool:web-tools/read_sitemap')).toMatchObject({ version: '1.2.0' });
        const sheet = (await cms.call(cms.platform, 'GET', `/runners/${entry.id}/packages`)).json.packages;
        expect(sheet.find((one: any) => one.name === 'web-tools/read_sitemap').state).toBe('ready');
        // Again: the same, nothing taken away.
        await cms.call(cms.platform, 'POST', '/packages/sync');
        expect(runner.packages.get('tool:web-tools/read_sitemap')).toMatchObject({ version: '1.2.0' });
    });

    it('formerly: the choices, what is kept off and the agent chats of the app follow the new name, once', async () => {
        const runner = fakeRunner();
        const stores = memoryStores();
        const cms = serverOf('cms', runner, { code: [classifier], packages: [sitemap()] }, stores);
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'tool', name: 'cms/read_sitemap', active: false });
        await stores.records.put('agentico_runner_packages', { id: entry.id, out: { 'tool:cms/read_sitemap': { at: '' } } });
        await stores.records.put('agentico_agent_chats', { id: 'c1', app: 'cms', namespace: 'acme', chat: 'c1', runnerId: entry.id, agent: 'cms/classifier', at: '' });
        await stores.records.put('agentico_agent_chats', { id: 'c2', app: 'crm', namespace: 'acme', chat: 'c2', runnerId: entry.id, agent: 'cms/classifier', at: '' });

        const renamed = { ...sitemap(), group: 'web-tools', formerly: ['cms/read_sitemap'] };
        const agent: AgentPackage = { ...(agentPackageOf(classifier) as { package: AgentPackage }).package, group: 'triage', formerly: ['cms/classifier'] };
        const after = serverOf('cms', runner, { packages: [renamed, agent] }, stores);
        await after.call(after.admin, 'GET', '/packages');
        const activation = await stores.records.get<any>('agentico_package_activation', 'acme');
        expect(activation.choices).toEqual({ 'tool:web-tools/read_sitemap': false });
        expect((await stores.records.get<any>('agentico_runner_packages', entry.id)).out).toEqual({ 'tool:web-tools/read_sitemap': { at: '' } });
        expect((await stores.records.get<any>('agentico_agent_chats', 'c1')).agent).toBe('triage/classifier');
        expect((await stores.records.get<any>('agentico_agent_chats', 'c2')).agent).toBe('cms/classifier');
        expect(after.lines.some((line) => line.includes('packages renamed'))).toBe(true);
        // The one of before leaves the runner; the new one is there, the tool kept off as it was.
        expect([...runner.packages.keys()]).toEqual(['agent:triage/classifier']);
    });

    it('the package of an organization goes in its tenant; the copy of before, common, leaves; a runner before 2.23 keeps it common', async () => {
        const runner = fakeRunner();
        const delivery: AppWorkflow = { id: 'delivery', name: 'Software delivery', package: 'acme--delivery', agents: [{ id: 'developer', label: 'Leo' }], projects: [{ id: 'shop', name: 'Shop', objects: 'acme/shop#' }] };
        const packagesOf = (namespace: string) => [defineGitHubIssuesPackage({ name: `${namespace}--delivery`, version: '1.0.0', label: 'Software delivery', description: 'x', workflowId: 'software_delivery', agents: [{ id: 'developer', name: 'Leo' }] })];
        const stores = memoryStores();
        const make = () => serverOf('cms', runner, { code: [classifier] }, stores, { workflows: { list: () => [delivery], packages: packagesOf } });
        const cms = make();
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        await cms.server.fleet('cms').assign('beta', entry.id);
        await cms.server.packages('cms').syncAll();
        // Before 2.23: common, with its tenant in the manifest (CR-078).
        expect([...runner.packages.keys()].filter((key) => key.startsWith('workflow:')).sort()).toEqual(['workflow:cms/acme--delivery', 'workflow:cms/beta--delivery']);

        runner.tenantCopies();
        const again = make();
        await again.server.packages('cms').syncAll();
        expect([...runner.packages.keys()].filter((key) => key.startsWith('workflow:')).sort()).toEqual(['workflow:cms/acme--delivery@acme', 'workflow:cms/beta--delivery@beta']);
        expect(runner.packages.get('workflow:cms/acme--delivery@acme')).toMatchObject({ tenant: 'acme' });
        // Each organization sees its own.
        const beta: AgenticoIdentity = { user: { id: 'bea' }, role: 'admin', app: 'cms', organization: 'beta' };
        const names = async (as: AgenticoIdentity) => (await again.call(as, 'GET', '/packages')).json.packages.filter((item: any) => item.kind === 'workflow').map((item: any) => item.name);
        expect(await names(again.admin)).toEqual(['cms/acme--delivery']);
        expect(await names(beta)).toEqual(['cms/beta--delivery']);
        // Nothing changes at the next sync.
        const report = (await again.server.packages('cms').syncAll())[0];
        expect(report).toMatchObject({ created: [], replaced: [], removed: [] });
    });
});

describe('CR-056: runs on the runner without waiting', () => {
    /** A server of the CMS on a runner, the organization acme on it, the classifier on. */
    async function ready() {
        const runner = fakeRunner();
        const cms = serverOf('cms', runner, { code: [classifier], packages: [sitemap()] });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        await cms.call(cms.admin, 'GET', '/packages');
        const events = async (as: AgenticoIdentity, runId: string, after?: number) => {
            const response = await cms.server.handle(new Request(`https://cms.example/api/packages/runs/${runId}/events${after !== undefined ? `?after=${after}` : ''}`));
            void as;
            const text = await response.text();
            return { status: response.status, type: response.headers.get('content-type'), blocks: text.split('\n\n').filter((block) => block.includes('data: ')).map((block) => ({ event: /event: (.*)/.exec(block)?.[1], id: /id: (.*)/.exec(block)?.[1], data: JSON.parse(block.slice(block.indexOf('data: ') + 6)) })) };
        };
        return { runner, cms, entry, events };
    }
    const launch = (cms: Awaited<ReturnType<typeof ready>>['cms'], body: Record<string, unknown> = {}) => cms.call(cms.member, 'POST', '/packages/runs', { kind: 'agent', name: 'cms/classifier', input: { subject: 'Quote' }, ...body });
    const rowOf = async (cms: Awaited<ReturnType<typeof ready>>['cms'], id: string) => (await cms.stores.records.get<any>('agentico_activity', id));

    it('launched at once and on the activity log; its stream goes to the browser as it is; its outcome goes on the log', async () => {
        const { runner, cms, events } = await ready();
        const launched = await launch(cms, { chat: 'chat-1' });
        expect(launched.json.run).toMatchObject({ status: 'queued', agent: 'cms/classifier', runner: { runId: 'run_bg1' } });
        expect(runner.runs[0].request.options).toMatchObject({ session: expect.stringMatching(/^c[0-9a-f]{40}$/) });
        const id = launched.json.run.activityId;
        expect(await rowOf(cms, id)).toMatchObject({ status: 'queued', caller: { kind: 'chat', id: 'ana' } });
        runner.drive.tool('run_bg1', 'cms/read_sitemap');
        runner.drive.finish('run_bg1');
        cms.call(cms.member, 'GET', '/packages'); // who reads the stream is the member
        const read = await events(cms.member, 'run_bg1');
        expect(read.type).toBe('text/event-stream');
        expect(read.blocks.map((block) => block.event)).toEqual(['status', 'tool-call', 'tool-result', 'status', 'run']);
        expect(read.blocks.slice(0, 4).map((block) => block.id)).toEqual(['1', '2', '3', '4']);
        expect(read.blocks.at(-1)!.data).toMatchObject({ status: 'ok', result: { kind: 'lead' }, confidence: 0.9, usage: { model: 'sonnet', paidBy: { provider: 'claude-code' } }, activityId: id });
        expect(await rowOf(cms, id)).toMatchObject({ status: 'ok', result: { kind: 'lead' }, usage: { inputTokens: 20 } });
        // Asked again from an event on: only what came after, then the outcome.
        expect((await events(cms.member, 'run_bg1', 3)).blocks.map((block) => block.event)).toEqual(['status', 'run']);
    });

    it('writes held for a person: in the queue and in the chat; a decision in one place closes the other', async () => {
        const { runner, cms } = await ready();
        const first = (await launch(cms)).json.run;
        runner.drive.hold('run_bg1', 'cms/publish', { pages: 3 });
        const held = (await cms.call(cms.member, 'GET', '/packages/runs/run_bg1')).json.run;
        expect(held).toMatchObject({ status: 'needs-approval', writes: [{ id: 'w1', tool: 'cms/publish', input: { pages: 3 }, status: 'pending' }], reviewId: `r-${first.activityId}` });
        // Approved in the chat: the runner runs it; once over, the review is closed.
        await cms.call(cms.member, 'POST', '/packages/runs/run_bg1/approve', {});
        expect(runner.decisions).toEqual([{ runId: 'run_bg1', approved: true }]);
        runner.drive.finish('run_bg1', undefined, [{ id: 'w1', tool: 'cms/publish', input: { pages: 3 }, status: 'done', output: { url: 'u' } }]);
        expect((await cms.call(cms.member, 'GET', '/packages/runs/run_bg1')).json.run.status).toBe('ok');
        expect(await cms.stores.records.get<any>('agentico_reviews', `r-${first.activityId}`)).toMatchObject({ status: 'approved', decidedBy: 'ana' });

        // Rejected from the queue, with why: the runner skips it.
        const second = (await launch(cms)).json.run;
        runner.drive.hold('run_bg2', 'cms/publish', { pages: 1 });
        await cms.call(cms.member, 'GET', '/packages/runs/run_bg2');
        const reviews = (await cms.call(cms.admin, 'GET', '/agents/-/reviews')).json.reviews;
        expect(reviews.map((review: any) => review.id)).toEqual([`r-${second.activityId}`]);
        const discarded = await cms.call(cms.admin, 'POST', `/agents/-/reviews/r-${second.activityId}/discard`, { reason: 'not today' });
        expect(discarded.json.review).toMatchObject({ status: 'discarded' });
        expect(runner.decisions.at(-1)).toEqual({ runId: 'run_bg2', approved: false, reason: 'not today' });
    });

    it('cancelled from the card; another member does not see it, an admin does', async () => {
        const { cms } = await ready();
        await launch(cms);
        const other: AgenticoIdentity = { user: { id: 'bob' }, role: 'member', app: 'cms', organization: 'acme' };
        expect((await cms.call(other, 'GET', '/packages/runs/run_bg1')).status).toBe(404);
        expect((await cms.call(cms.admin, 'GET', '/packages/runs/run_bg1')).json.run.status).toBe('queued');
        const cancelled = await cms.call(cms.member, 'POST', '/packages/runs/run_bg1/cancel', {});
        expect(cancelled.json.run.status).toBe('cancelled');
        expect(await rowOf(cms, cancelled.json.run.activityId)).toMatchObject({ status: 'cancelled' });
    });

    it('work areas: the chat\'s, one of its own in the background, that of the run it resumes; gone with the chat', async () => {
        const { runner, cms } = await ready();
        await launch(cms, { chat: 'chat-1' });
        await launch(cms, { chat: 'chat-1' });
        await launch(cms, { chat: 'chat-1', background: true });
        await launch(cms, { chat: 'chat-1', resume: 'run_bg3' });
        const sessions = runner.runs.map((run) => run.request.options?.session);
        // CR-057: work in the background finishes by itself (its writes run, kept in the run); in the chat they wait.
        expect(runner.runs.map((run) => run.request.options?.writes)).toEqual([undefined, undefined, 'auto', undefined]);
        expect(sessions[0]).toBe(sessions[1]);
        expect(sessions[2]).toMatch(/^j[0-9a-f]{24}$/);
        expect(sessions[3]).toBe(sessions[2]);
        // A tool runs once the person approved it in the chat: never held again.
        await cms.call(cms.admin, 'PUT', '/packages/config/cms/read_sitemap', { values: { token: 't' } });
        await cms.call(cms.member, 'POST', '/packages/runs', { kind: 'tool', name: 'cms/read_sitemap', input: { url: 'x' } });
        expect(runner.runs.at(-1)!.request.options).toEqual({ holdWrites: false });
        expect((await cms.call(cms.member, 'POST', '/packages/forget-chat', { chat: 'chat-1' })).json).toEqual({ sessions: 2 });
        expect(runner.sessionsDeleted.sort()).toEqual([sessions[0], sessions[2]].sort());
        expect((await launch(cms, { resume: 'run_nope' })).status).toBe(404);
    });

    it('an outcome that came while nobody looked goes on the log at the next start; a runner before 2.8 answers at once', async () => {
        const { runner, cms } = await ready();
        const run = (await launch(cms)).json.run;
        runner.drive.finish('run_bg1');
        const again = serverOf('cms', runner, { code: [classifier], packages: [sitemap()] }, cms.stores);
        await again.call(again.member, 'GET', '/packages');
        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(await rowOf(cms, run.activityId)).toMatchObject({ status: 'ok', result: { kind: 'lead' } });

        runner.before2_8();
        const at = await launch(cms);
        expect(at.json.run).toMatchObject({ status: 'ok', result: { kind: 'lead' } });
        expect(await rowOf(cms, at.json.run.activityId)).toMatchObject({ status: 'ok' });
    });
});

describe('a workflow of the app is off until switched on', () => {
    it('isActive: agents and tools of the app on, those of others off, every workflow off; a choice wins', () => {
        expect(isActive('agent', 'cms/classifier', 'cms', {})).toBe(true);
        expect(isActive('tool', 'crm/summarize', 'cms', {})).toBe(false);
        expect(isActive('workflow', 'cms/triage', 'cms', {})).toBe(false);
        expect(isActive('workflow', 'cms/triage', 'cms', { 'workflow:cms/triage': true })).toBe(true);
    });

    it('a package of another app switches on while a workflow of the app still misses its configuration', async () => {
        const runner = fakeRunner();
        const cms = serverOf('cms', runner, { code: [classifier], packages: [sitemap(), triage()] });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        const state = (await cms.call(cms.admin, 'GET', '/packages')).json;
        expect(state.packages.find((item: any) => item.name === 'cms/triage').active).toBe(false);
        await cms.call(cms.admin, 'PUT', '/packages/config/cms/read_sitemap', { values: { token: 't' } });
        const on = await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'agent', name: 'cms/classifier', active: true });
        expect(on.status).toBe(200);
        expect(runner.active.get('acme')?.workflows).toEqual([]);
    });
});

describe('CR-057: the workflows on the runner', () => {
    /** A server of the CMS with a public address, on a runner; acme on it; the tool configured. */
    async function ready(rules?: Record<string, unknown>, extra?: Parameters<typeof triage>[1]) {
        const runner = fakeRunner();
        const cms = serverOf('cms', runner, { code: [classifier], packages: [sitemap(), triage(rules, extra)] }, memoryStores(), { publicUrl: 'https://cms.example/api/' });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        await cms.call(cms.admin, 'PUT', '/packages/config/cms/read_sitemap', { values: { token: 't' } });
        await setRunnerDefault(cms, { 'claude-code': { model: 'sonnet', reasoning: 'medium' } });
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
        const secret = runner.notify.at(-1)?.secret ?? '';
        /** The runner tells the app of a run (signed as the runner signs). */
        const tell = async (payload: Record<string, unknown>, options: { secret?: string; at?: number; runnerId?: string } = {}) => {
            const body = JSON.stringify({ type: 'run', tenant: 'acme', at: '', ...payload });
            const at = String(options.at ?? Math.floor(Date.now() / 1000));
            const signature = `sha256=${createHmac('sha256', options.secret ?? secret).update(`${at}.${body}`).digest('hex')}`;
            const response = await cms.server.handle(new Request(`https://cms.example/api/runner-events/cms/${options.runnerId ?? entry.id}`, {
                method: 'POST', headers: { 'content-type': 'application/json', 'x-runner-timestamp': at, 'x-runner-signature': signature }, body,
            }));
            return response.status;
        };
        const rowOfRun = async (runId: string) => {
            const launch = await cms.stores.records.get<any>('agentico_package_runs', runId);
            return launch?.activityId ? cms.stores.records.get<any>('agentico_activity', launch.activityId) : null;
        };
        return { runner, cms, entry, secret, tell, rowOfRun };
    }

    /** #45: the default of acme on its runner (kept by Agentico as a copy of the runner's). */
    async function setRunnerDefault(cms: Awaited<ReturnType<typeof ready>>['cms'], defaults: Record<string, { model?: string; reasoning?: string }>) {
        const before = (await cms.stores.records.get<{ id: string }>('agentico_namespaces', 'acme')) ?? {};
        await cms.stores.records.put('agentico_namespaces', { ...before, defaults, id: 'acme' });
    }

    it('CR-077: the rules and times an organization changed before go back to the package; another version is said', async () => {
        const { runner, cms } = await ready();
        // As #44 let its admin do: its own rules and times on the runner.
        runner.rules.set('acme|cms/triage', { runMinutes: 20, failuresToError: 3 });
        expect((await cms.call(cms.admin, 'GET', '/packages/workflows/cms/triage')).json.workflow.rules.source.runMinutes).toBe('tenant');
        // The organization's packages given again (a switch, a sync): back to the workflow's.
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'tool', name: 'cms/read_sitemap', active: true, confirm: true });
        const back = (await cms.call(cms.admin, 'GET', '/packages/workflows/cms/triage')).json.workflow.rules;
        expect(back).toMatchObject({ runMinutes: null, failuresToError: 1, source: { runMinutes: 'manifest', failuresToError: 'manifest' } });
        expect(runner.schedules.at(-1)).toBeUndefined();
        // The same archive: no other version.
        expect((await cms.call(cms.admin, 'GET', '/packages')).json.packages.find((item: any) => item.name === 'cms/triage').latest).toBeUndefined();
    });

    it('#45: a workflow does not go on while the runner has no default model', async () => {
        const { runner, cms } = await ready();
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: false });
        await setRunnerDefault(cms, { 'claude-code': { reasoning: 'high' } });
        expect((await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true })).json).toEqual({ error: 'runner-no-default' });
        expect(runner.active.get('acme')?.workflows).toEqual([]);
        await setRunnerDefault(cms, { 'claude-code': { model: 'opus' } });
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
        expect(runner.active.get('acme')?.workflows).toEqual(['cms/triage']);
    });

    it('a workflow is a package of the app: its manifest, and what is wrong with it before it goes', () => {
        const files = packageFiles(triage());
        expect(JSON.parse(String(files[0].data))).toMatchObject({
            kind: 'workflow', name: 'triage', agents: ['classifier'], tools: ['read_sitemap'], rules: { approveApply: true }, config: [], timeoutSeconds: 60,
            triggers: [{ id: 'github', type: 'webhook' }, { id: 'nightly', type: 'schedule', cron: '0 2 * * *' }, { id: 'manual', type: 'run' }],
        });
        expect(String(files[0].data)).not.toContain('An issue changed');
        expect(checkPackage(triage())).toEqual([]);
        const broken = { ...triage({ chain: true }), hooks: { select: ['node', 'hooks/select.mjs'] }, triggers: [{ id: 'gh', type: 'webhook' as const }, { id: 'gh', type: 'schedule' as const, cron: '61 * * * *' }], routing: [{ state: 'new', agent: 'writer' }] };
        expect(checkPackage(broken)).toEqual([
            'triage: trigger gh: a webhook needs hooks.verify',
            'triage: trigger gh: a name, once',
            'triage: trigger gh: cron of 5 fields',
            'triage: routing new: writer is not one of agents',
            'triage: rules.chain needs handoff',
        ]);
    });

    it('on with its agents and tools once confirmed; off with an agent it uses; never half on', async () => {
        const { runner, cms } = await ready();
        const view = (await cms.call(cms.admin, 'GET', '/packages')).json.packages.find((item: any) => item.kind === 'workflow');
        expect(view).toMatchObject({ name: 'cms/triage', label: 'Triage', agents: ['cms/classifier'], tools: ['cms/read_sitemap'], active: true });
        expect(runner.active.get('acme')).toEqual({ agents: ['cms/classifier'], tools: ['cms/read_sitemap'], workflows: ['cms/triage'] });

        // Off with an agent it launches: asked first, then both go.
        expect((await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'agent', name: 'cms/classifier', active: false })).json).toEqual({ error: 'needs-confirmation', agents: [], workflows: ['cms/triage'] });
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'agent', name: 'cms/classifier', active: false, confirm: true });
        expect(runner.active.get('acme')).toEqual({ agents: [], tools: ['cms/read_sitemap'], workflows: [] });

        // On again: what it switches on with it is said first.
        expect((await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true })).json).toEqual({ error: 'needs-confirmation', switchOn: ['cms/classifier'] });
        // A member does not switch it.
        expect((await cms.call(cms.member, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true })).status).toBe(403);
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
        expect(runner.active.get('acme')).toEqual({ agents: ['cms/classifier'], tools: ['cms/read_sitemap'], workflows: ['cms/triage'] });

        // A tool it needs without its configuration: not on.
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: false });
        await cms.call(cms.admin, 'PUT', '/packages/config/cms/read_sitemap', { values: { token: null } });
        expect((await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true })).json).toEqual({ error: 'needs-config', fields: ['cms/read_sitemap: token'] });

        // The runner refuses it (a hook missing): what it misses, and nothing changed.
        await cms.call(cms.admin, 'PUT', '/packages/config/cms/read_sitemap', { values: { token: 't' } });
        runner.refuseWorkflows();
        const refused = await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
        expect(refused.status).toBe(409);
        expect(refused.json).toEqual({ error: 'workflow-incomplete', problems: ['cms/triage: hooks/select.mjs is missing'] });
        expect((await cms.call(cms.admin, 'GET', '/packages')).json.packages.find((item: any) => item.kind === 'workflow').active).toBe(false);
    });

    it('the runner tells the app of its runs, signed: on the activity log, which every member sees', async () => {
        const { runner, cms, entry, secret, tell, rowOfRun } = await ready();
        expect(runner.notify.at(-1)).toEqual({ url: `https://cms.example/api/runner-events/cms/${entry.id}`, secret });
        expect(secret).toMatch(/^[0-9a-f]{64}$/);
        expect(await cms.stores.secrets.get(`runner/${entry.id}/notify/cms`)).toBe(secret);

        const runId = runner.drive.workflow('acme', 'cms/triage', 'issue-7');
        runner.drive.finish(runId);
        // Not signed by it, too old, from a runner it does not know: refused, nothing written.
        expect(await tell({ event: 'finished', runId }, { secret: 'f'.repeat(64) })).toBe(400);
        expect(await tell({ event: 'finished', runId }, { at: Math.floor(Date.now() / 1000) - 3600 })).toBe(400);
        expect(await tell({ event: 'finished', runId }, { runnerId: 'nope' })).toBe(404);
        expect(await rowOfRun(runId)).toBeNull();

        expect(await tell({ event: 'finished', runId })).toBe(204);
        const row = await rowOfRun(runId);
        expect(row).toMatchObject({ status: 'ok', agent: 'cms/classifier', caller: { kind: 'trigger', id: 'workflow:cms/triage:github' }, context: { organization: 'acme', refs: { workflow: 'cms/triage', trigger: 'github', object: 'issue-7' } } });
        // Every member of the organization sees it (not only who launched it: nobody did).
        const other: AgenticoIdentity = { user: { id: 'bob' }, role: 'member', app: 'cms', organization: 'acme' };
        for (const who of [cms.member, other]) {
            const listed = (await cms.call(who, 'GET', '/agents/-/activity')).json.activity;
            expect(listed.map((item: any) => item.id)).toContain(row.id);
        }
        // Told twice: one row.
        expect(await tell({ event: 'finished', runId })).toBe(204);
        expect((await cms.stores.records.list<any>('agentico_activity')).filter((item) => item.caller?.id?.startsWith('workflow:'))).toHaveLength(1);
    });

    it('CR-081: a row a write missed is written at the next read, and a row with its outcome never goes back in line', async () => {
        const { runner, cms, tell, rowOfRun } = await ready();
        const runId = runner.drive.workflow('acme', 'cms/triage', 'issue-8');
        expect(await tell({ event: 'started', runId })).toBe(204);
        expect(await rowOfRun(runId)).toMatchObject({ status: 'queued' });
        // The file of the records held a moment by another program: the row of the outcome is not written.
        const put = cms.stores.records.put.bind(cms.stores.records);
        let refused = 0;
        cms.stores.records.put = async (collection: string, record: any) => {
            if (collection === 'agentico_activity' && record.status === 'ok' && !refused++) throw new Error('EPERM: operation not permitted, rename');
            return put(collection, record);
        };
        runner.drive.finish(runId);
        expect(await tell({ event: 'finished', runId })).toBe(204);
        expect(refused).toBe(1);
        expect(await rowOfRun(runId)).toMatchObject({ status: 'queued' });
        expect(await cms.stores.records.get<any>('agentico_package_runs', runId)).toMatchObject({ status: 'ok', settled: true, rowPending: true });
        // The next read writes it, though the state of the run is the same.
        await cms.call(cms.admin, 'GET', '/agents/-/activity');
        expect(await rowOfRun(runId)).toMatchObject({ status: 'ok', usage: { inputTokens: 20, outputTokens: 5 } });
        expect(await cms.stores.records.get<any>('agentico_package_runs', runId)).not.toHaveProperty('rowPending');
        // An old copy of the run, still in line: the row keeps its outcome.
        const row = await rowOfRun(runId);
        await cms.server.activity!.update(row.id, { ...row, status: 'queued' });
        expect(await rowOfRun(runId)).toMatchObject({ status: 'ok' });
    });

    it('CR-081: the rows left in line by a missed write are put right once at the first read, also of a run the runner no longer has', async () => {
        const { runner, cms, tell, rowOfRun } = await ready();
        const kept = runner.drive.workflow('acme', 'cms/triage', 'issue-9');
        const gone = runner.drive.workflow('acme', 'cms/triage', 'issue-10');
        for (const runId of [kept, gone]) {
            runner.drive.finish(runId);
            expect(await tell({ event: 'finished', runId })).toBe(204);
            // As a missed write left them before this version: the run ended, its row in line.
            const row = await rowOfRun(runId);
            await cms.stores.records.put('agentico_activity', { ...row, status: 'queued' });
        }
        runner.drive.forget(gone);
        await cms.call(cms.admin, 'GET', '/agents/-/activity');
        expect(await rowOfRun(kept)).toMatchObject({ status: 'ok', usage: { inputTokens: 20, outputTokens: 5 } });
        // The runner no longer has it: the state Agentico kept.
        expect(await rowOfRun(gone)).toMatchObject({ status: 'ok' });
        for (const runId of [kept, gone]) expect(await cms.stores.records.get<any>('agentico_package_runs', runId)).not.toHaveProperty('rowPending');
    });

    it('CR-064: a run whose object named a choice (runner 2.17) has its project and role on the log, and is filtered on them', async () => {
        const { runner, cms, tell, rowOfRun } = await ready();
        const chosen = runner.drive.workflow('acme', 'cms/triage', 'acme/site#7', 'github', { project: 'acme/site', agent: 'architect' });
        runner.drive.finish(chosen);
        expect(await tell({ event: 'finished', runId: chosen })).toBe(204);
        // The project of the organization by its id, as every other run; the role beside it.
        expect(await rowOfRun(chosen)).toMatchObject({ agent: 'cms/classifier', context: { organization: 'acme', project: 'site', role: 'architect' } });
        const plain = runner.drive.workflow('acme', 'cms/triage', 'issue-10');
        runner.drive.finish(plain);
        expect(await tell({ event: 'finished', runId: plain })).toBe(204);
        expect((await rowOfRun(plain)).context).not.toHaveProperty('project');
        expect((await rowOfRun(plain)).context).not.toHaveProperty('role');
        const ids = async (query: string) => (await cms.call(cms.admin, 'GET', `/agents/-/activity${query}`)).json.activity.map((item: any) => item.id);
        const row = await rowOfRun(chosen);
        expect(await ids('?project=site')).toEqual([row.id]);
        expect(await ids('?agent=cms/classifier&role=architect')).toEqual([row.id]);
        expect(await ids('?role=developer')).toEqual([]);
        // CR-067: the runs on an object (the boxes of a card of the chat).
        expect(await ids(`?object=${encodeURIComponent('acme/site#7')}`)).toEqual([row.id]);
        expect(await ids(`?object=${encodeURIComponent('acme/site#8')}`)).toEqual([]);
        // The project counts in its budget, by the key of the organization.
        expect(projectBudgetKey(row.context)).toBe('acme/site');
    });

    it('CR-068: the runs on an object go to the chat as they are written: those of the log first, then each new one', async () => {
        const { runner, cms, tell } = await ready();
        const first = runner.drive.workflow('acme', 'cms/triage', 'acme/site#7', 'github', { project: 'acme/site', agent: 'architect' });
        runner.drive.finish(first);
        expect(await tell({ event: 'finished', runId: first })).toBe(204);
        await cms.call(cms.member, 'GET', '/packages'); // who reads the stream is the member
        const abort = new AbortController();
        const response = await cms.server.handle(new Request(`https://cms.example/api/agents/-/activity/stream?object=${encodeURIComponent('acme/site#7')}`, { signal: abort.signal }));
        expect(response.headers.get('content-type')).toBe('text/event-stream');
        const reader = response.body!.getReader();
        const decoder = new TextDecoder();
        let text = '';
        const runs = async (count: number) => {
            while ((text.match(/event: run/g) ?? []).length < count) {
                const { value, done } = await reader.read();
                if (done) break;
                text += decoder.decode(value);
            }
            return text.split('\n\n').filter((block) => block.includes('event: run')).map((block) => JSON.parse(block.slice(block.indexOf('data: ') + 6)));
        };
        expect((await runs(1))[0]).toMatchObject({ object: 'acme/site#7', role: 'architect', status: 'ok', runId: first });
        // A run on another object: not for this chat; the next on the object: at once.
        const other = runner.drive.workflow('acme', 'cms/triage', 'acme/site#8', 'github', { project: 'acme/site', agent: 'architect' });
        expect(await tell({ event: 'started', runId: other })).toBe(204);
        const second = runner.drive.workflow('acme', 'cms/triage', 'acme/site#7', 'github', { project: 'acme/site', agent: 'developer' });
        expect(await tell({ event: 'started', runId: second })).toBe(204);
        const listed = await runs(2);
        expect(listed[1]).toMatchObject({ object: 'acme/site#7', role: 'developer', runId: second });
        expect(listed.some((run: { runId?: string }) => run.runId === other)).toBe(false);
        abort.abort();
        // Without an object: refused.
        expect((await cms.call(cms.member, 'GET', '/agents/-/activity/stream')).status).toBe(400);
    });

    it('CR-080: the workers of the organization: its runners and the turns at work first, then each turn that starts or ends', async () => {
        // The runs of the fake runner start on 12/12: the stream looks a few hours back.
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-12-12T11:00:00.000Z'));
        try {
            const { runner, cms, entry, tell } = await ready();
            const working = runner.drive.workflow('acme', 'cms/triage', 'acme/site#7', 'github', { project: 'acme/site', agent: 'architect' });
            expect(await tell({ event: 'started', runId: working })).toBe(204);
            const abort = new AbortController();
            const response = await cms.server.handle(new Request('https://cms.example/api/agents/-/workers/stream', { signal: abort.signal }));
            expect(response.headers.get('content-type')).toBe('text/event-stream');
            const reader = response.body!.getReader();
            const decoder = new TextDecoder();
            let text = '';
            const events = async (count: number) => {
                while ((text.match(/^event: /gm) ?? []).length < count) {
                    const { value, done } = await reader.read();
                    if (done) break;
                    text += decoder.decode(value);
                }
                return text.split('\n\n').filter((block) => block.startsWith('event: ')).map((block) => ({ type: block.slice(7, block.indexOf('\n')), data: JSON.parse(block.slice(block.indexOf('data: ') + 6)) }));
            };
            const [state] = await events(1);
            expect(state.type).toBe('state');
            expect(state.data.runners).toEqual([expect.objectContaining({ id: entry.id })]);
            expect(state.data.turns).toEqual([expect.objectContaining({ object: 'acme/site#7', role: 'architect', runId: working, runnerId: entry.id, status: 'queued' })]);
            runner.drive.finish(working);
            expect(await tell({ event: 'finished', runId: working })).toBe(204);
            const all = await events(2);
            expect(all[1]).toMatchObject({ type: 'turn', data: { runId: working, status: 'ok' } });
            abort.abort();
        } finally {
            vi.useRealTimers();
        }
    });

    it('CR-068: the runner read again every few seconds while a chat of the organization listens, once for all', async () => {
        vi.useFakeTimers();
        try {
            const read: string[] = [];
            const live = liveResync(async (namespace) => { read.push(namespace); }, 3_000);
            const one = live.hold('acme');
            const two = live.hold('acme');
            await vi.advanceTimersByTimeAsync(6_000);
            expect(read).toEqual(['acme', 'acme']);
            one();
            one();
            await vi.advanceTimersByTimeAsync(3_000);
            expect(read).toHaveLength(3);
            two();
            await vi.advanceTimersByTimeAsync(9_000);
            expect(read).toHaveLength(3);
            expect(live.held()).toEqual([]);
        } finally {
            vi.useRealTimers();
        }
    });

    it('CR-064: choiceContext: the id of the project of the organization, a key of another kept as it is, nothing without', () => {
        expect(choiceContext({ project: 'acme/site', agent: 'architect' }, 'acme')).toEqual({ project: 'site', role: 'architect' });
        expect(choiceContext({ project: 'other/site', agent: 'dev' }, 'acme')).toEqual({ project: 'other/site', role: 'dev' });
        expect(choiceContext({ project: 'site', agent: ' ' }, 'acme')).toEqual({ project: 'site' });
        expect(choiceContext(undefined, 'acme')).toEqual({});
        expect(choiceContext({ project: 42, agent: 'x' } as never)).toEqual({ role: 'x' });
    });

    it('nobody told: the runs are read again from the runner when the activity is opened', async () => {
        const runner = fakeRunner();
        // No public address: the runner is never told where to notify.
        const cms = serverOf('cms', runner, { code: [classifier], packages: [sitemap(), triage()] });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        expect(runner.notify).toEqual([]);
        const runId = runner.drive.workflow('acme', 'cms/triage', 'issue-8', 'nightly');
        runner.drive.finish(runId);
        const listed = (await cms.call(cms.member, 'GET', '/agents/-/activity')).json.activity;
        expect(listed.find((item: any) => item.caller?.id === 'workflow:cms/triage:nightly')).toMatchObject({ status: 'ok' });
        expect(await cms.stores.records.get<any>('agentico_workflow_sync', `acme|${entry.id}`)).toMatchObject({ since: expect.any(String) });
    });

    it('an apply waiting for a person: in the queue like a write held; approved, the runner applies it', async () => {
        const { runner, cms, tell, rowOfRun } = await ready();
        const runId = runner.drive.workflow('acme', 'cms/triage', 'issue-9');
        runner.drive.finish(runId);
        runner.drive.awaitApply(runId);
        expect(await tell({ event: 'apply-approval', runId })).toBe(204);
        const row = await rowOfRun(runId);
        expect(row).toMatchObject({ status: 'needs-approval' });
        const held = (await cms.call(cms.member, 'GET', `/packages/runs/${runId}`)).json.run;
        expect(held).toMatchObject({ status: 'needs-approval', writes: [{ id: 'apply', tool: 'cms/triage · apply', status: 'pending', input: { object: 'issue-9' } }] });
        expect((await cms.call(cms.admin, 'GET', '/agents/-/reviews')).json.reviews.map((review: any) => review.id)).toEqual([`r-${row.id}`]);

        const approved = await cms.call(cms.member, 'POST', `/packages/runs/${runId}/approve`, {});
        expect(approved.json.run.status).toBe('ok');
        expect(runner.applies).toEqual([{ name: 'cms/triage', runId, approved: true }]);
        expect(await rowOfRun(runId)).toMatchObject({ status: 'ok' });
    });

    it('CR-073: the new address goes to the app, which follows it where the events come from; a failure there does not undo it', async () => {
        const runner = fakeRunner();
        const told: unknown[] = [];
        let answer: () => Promise<{ ok: true } | { ok: false; detail?: string } | undefined> = async () => ({ ok: true });
        const cms = serverOf('cms', runner, { code: [classifier], packages: [sitemap(), triage()] }, memoryStores(), {
            publicUrl: 'https://cms.example/api/',
            onWebhookRotated: async (input) => { told.push(input); return answer(); },
        });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        await cms.call(cms.admin, 'PUT', '/packages/config/cms/read_sitemap', { values: { token: 't' } });
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
        const rotate = () => cms.call(cms.admin, 'POST', '/packages/workflows/cms/triage/webhooks/github/rotate', {});
        const first = await rotate();
        expect(first.json.followed).toEqual({ ok: true });
        expect(told).toEqual([{ namespace: 'acme', workflow: 'cms/triage', trigger: 'github', url: first.json.workflow.triggers[0].url, by: 'boss' }]);
        answer = async () => { throw new Error('GitHub said no'); };
        const second = await rotate();
        expect(second.status).toBe(200);
        expect(second.json.followed).toEqual({ ok: false, detail: 'GitHub said no' });
        expect(second.json.workflow.triggers[0].url).not.toBe(first.json.workflow.triggers[0].url);
    });

    it('its card: every member sees it, its admin sees the addresses, changes the times, makes a new address, launches it', async () => {
        const { runner, cms, rowOfRun } = await ready();
        const done = runner.drive.workflow('acme', 'cms/triage', 'issue-1');
        runner.drive.finish(done);
        const seen = (await cms.call(cms.member, 'GET', '/packages/workflows/cms/triage')).json.workflow;
        expect(seen).toMatchObject({ name: 'cms/triage', active: true, editable: false, capable: true, runs: [{ runId: done, status: 'ok', agent: 'cms/classifier', trigger: 'github', object: 'issue-1' }] });
        expect(seen.triggers[0]).toEqual({ id: 'github', type: 'webhook', enabled: true });
        const admin = (await cms.call(cms.admin, 'GET', '/packages/workflows/cms/triage')).json.workflow;
        expect(admin.triggers[0]).toMatchObject({ url: 'https://runner.test/hooks/wh_1', path: '/hooks/wh_1' });
        expect(admin.triggers[1]).toMatchObject({ id: 'nightly', type: 'schedule', cron: '0 2 * * *' });

        expect((await cms.call(cms.member, 'PUT', '/packages/workflows/cms/triage/schedules', { timezone: 'Europe/Rome' })).status).toBe(403);
        // CR-077: the times and the rules are the workflow's; the organization chooses only the time zone.
        expect((await cms.call(cms.admin, 'PUT', '/packages/workflows/cms/triage/schedules', { timezone: 'Europe/Rome', schedules: { nightly: '0 3 * * *' } })).json.error).toBe('rules-of-the-package');
        expect((await cms.call(cms.admin, 'PUT', '/packages/workflows/cms/triage/schedules', { timezone: 'Europe/Rome' })).status).toBe(200);
        expect(runner.schedules.at(-1)).toEqual({ tenant: 'acme', name: 'cms/triage', set: { timezone: 'Europe/Rome' } });
        expect(admin.rules).toMatchObject({ runMinutes: null, failuresToError: 1, source: { runMinutes: 'manifest' } });
        expect((await cms.call(cms.member, 'PUT', '/packages/workflows/cms/triage/rules', { runMinutes: 20 })).status).toBe(403);
        expect((await cms.call(cms.admin, 'PUT', '/packages/workflows/cms/triage/rules', { runMinutes: 20 })).json.error).toBe('rules-of-the-package');

        expect((await cms.call(cms.member, 'POST', '/packages/workflows/cms/triage/webhooks/github/rotate', {})).status).toBe(403);
        const rotated = (await cms.call(cms.admin, 'POST', '/packages/workflows/cms/triage/webhooks/github/rotate', {})).json.workflow;
        expect(rotated.triggers[0].url).toBe('https://runner.test/hooks/wh_2');
        expect(rotated.followed).toBeUndefined();

        expect((await cms.call(cms.member, 'POST', '/packages/workflows/cms/triage/launch', { event: { issue: 'issue-2' } })).status).toBe(403);
        const launched = await cms.call(cms.admin, 'POST', '/packages/workflows/cms/triage/launch', { event: { issue: 'issue-2' } });
        expect(launched.status).toBe(202);
        expect(launched.json).toEqual({ launched: [{ key: 'issue-2', runId: expect.any(String), agent: 'cms/classifier' }], skipped: [{ key: 'old', reason: 'claimed' }] });
        expect(await rowOfRun(launched.json.launched[0].runId)).toMatchObject({ status: 'queued', caller: { id: 'workflow:cms/triage:manual' } });
    });

    // ── CR-059: workflows that prepare the container of their agent, groups, failures in a row ──

    const prepareHooks = { verify: ['node', 'hooks/verify.mjs'], select: ['node', 'hooks/select.mjs'], apply: ['node', 'hooks/apply.mjs'], prepare: ['node', 'hooks/prepare.mjs'] };

    it('CR-059 AC1: prepare and the three rules go in the manifest as the runner 2.10 takes them; what it refuses is said first', () => {
        const flow = triage({ maxPerGroup: 1, failuresToError: 3, runMinutes: 30 }, { hooks: prepareHooks });
        expect(JSON.parse(String(packageFiles(flow)[0].data))).toMatchObject({ hooks: { prepare: ['node', 'hooks/prepare.mjs'] }, rules: { maxPerGroup: 1, failuresToError: 3, runMinutes: 30 } });
        expect(checkPackage(flow)).toEqual([]);
        expect(checkPackage(triage({ maxPerGroup: 0, failuresToError: 0, runMinutes: 90 }, { hooks: { ...prepareHooks, prepare: [] } }))).toEqual([
            'triage: hooks.prepare: a command of 1 to 20 words',
            'triage: rules.maxPerGroup: 1 to 100',
            'triage: rules.failuresToError: 1 to 20',
            'triage: rules.runMinutes must not be over rules.claimMinutes',
        ]);
        // AC4: without them, the manifest of 0.67.
        expect(JSON.parse(String(packageFiles(triage())[0].data)).hooks).toEqual({ verify: ['node', 'hooks/verify.mjs'], select: ['node', 'hooks/select.mjs'], apply: ['node', 'hooks/apply.mjs'] });
    });

    it('CR-059 AC2: the card says it prepares the container and its rules; switching it on is confirmed with that, even with all it uses on', async () => {
        const { runner, cms } = await ready({ maxPerGroup: 1, failuresToError: 3, runMinutes: 30 }, { hooks: prepareHooks });
        const view = (await cms.call(cms.admin, 'GET', '/packages')).json.packages.find((item: any) => item.kind === 'workflow');
        expect(view).toMatchObject({ prepares: true, workflowRules: { maxPerGroup: 1, failuresToError: 3, runMinutes: 30 } });
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: false });
        expect((await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true })).json).toEqual({ error: 'needs-confirmation', switchOn: [], prepares: true });
        expect(runner.active.get('acme')?.workflows).toEqual([]);
        await cms.call(cms.admin, 'PUT', '/packages/active', { kind: 'workflow', name: 'cms/triage', active: true, confirm: true });
        expect(runner.active.get('acme')?.workflows).toEqual(['cms/triage']);
        // AC4: one without prepare and rules says neither.
        const plain = await ready();
        const before = (await plain.cms.call(plain.cms.admin, 'GET', '/packages')).json.packages.find((item: any) => item.kind === 'workflow');
        expect(before.prepares).toBeUndefined();
        expect(before.workflowRules).toBeUndefined();
    });

    it('CR-059 AC3: a failure under failuresToError is a retry, not an error of the log; the one at the threshold is, with its attempts; a success starts again', async () => {
        const { runner, cms, tell, rowOfRun } = await ready({ failuresToError: 3 });
        const run = async (outcome: 'fail' | 'ok' | 'no-credit') => {
            const runId = runner.drive.workflow('acme', 'cms/triage', 'issue-7');
            if (outcome === 'fail') runner.drive.fail(runId);
            else if (outcome === 'no-credit') runner.drive.noCredit(runId);
            else runner.drive.finish(runId);
            expect(await tell({ event: 'finished', runId })).toBe(204);
            return runId;
        };
        const first = await run('fail');
        expect(await rowOfRun(first)).toMatchObject({ status: 'error', workflowFailures: { count: 1, of: 3 } });
        await run('ok');
        // A run out of credit is no failure (runner 2.11): it neither counts nor starts the count again.
        const ran = [await run('fail'), await run('no-credit'), await run('fail'), await run('fail')];
        expect(await rowOfRun(ran[1]!)).toMatchObject({ status: 'error', waitsForCredit: { until: '2026-12-12T15:00:00.000Z' } });
        expect((await rowOfRun(ran[1]!)).workflowFailures).toBeUndefined();
        const again = ran.filter((_, index) => index !== 1);
        expect((await rowOfRun(again[1]!)).workflowFailures).toEqual({ count: 2, of: 3 });
        expect((await rowOfRun(again[2]!)).workflowFailures).toEqual({ count: 3, of: 3 });
        const errors = (await cms.call(cms.admin, 'GET', '/agents/-/activity?status=error')).json.activity;
        expect(errors.map((item: any) => item.runner?.runId)).toEqual([again[2]]);
        expect((await cms.call(cms.admin, 'GET', '/agents/-/reviews')).json.reviews).toEqual([]);
        const card = (await cms.call(cms.member, 'GET', '/packages/workflows/cms/triage')).json.workflow;
        expect(card.runs.find((item: any) => item.runId === again[0]).failures).toEqual({ count: 1, of: 3 });
        // AC4: with failuresToError 1 (as before) each failure is an error, without retries.
        const plain = await ready();
        const runId = plain.runner.drive.workflow('acme', 'cms/triage', 'issue-8');
        plain.runner.drive.fail(runId);
        await plain.tell({ event: 'finished', runId });
        const row = await plain.rowOfRun(runId);
        expect(row.status).toBe('error');
        expect(row.workflowFailures).toBeUndefined();
    });
});

describe('CR-078: the workflows on GitHub issues (runner 2.19)', () => {
    const deliveryOf = (namespace: string, extra: Partial<Parameters<typeof defineGitHubIssuesPackage>[0]> = {}) => defineGitHubIssuesPackage({
        name: `${namespace}--delivery`, version: '1.0.0', label: 'Software delivery', description: 'From the issue to the pull request.',
        workflowId: 'software_delivery', agents: [{ id: 'developer', name: 'Leo' }], rules: { maxChanges: 2, failuresToBlock: 3 }, ...extra,
    });
    const delivery: AppWorkflow = { id: 'delivery', name: 'Software delivery', package: 'acme--delivery', agents: [{ id: 'developer', label: 'Leo' }], projects: [{ id: 'shop', name: 'Shop', objects: 'acme/shop#' }] };

    /** An app whose organizations have each their workflow package; `fail`: the organizations whose packages it cannot say. */
    async function app(options: { workflows?: AppWorkflow[]; engine?: boolean; fail?: Set<string>; follow?: boolean; wait?: { maxMs: number; pollMs: number } } = {}) {
        const runner = fakeRunner();
        const followed: Array<{ namespace: string; workflow: string; trigger: string; url: string }> = [];
        const fail = options.fail ?? new Set<string>();
        const cms = serverOf('cms', runner, {
            packages: options.engine ? [triage({}, { config: [{ name: 'workflowsOff', required: false }], tools: [] })] : [], code: [classifier],
        }, memoryStores(), {
            workflows: {
                list: () => options.workflows ?? [delivery],
                offField: 'workflowsOff',
                packages: (namespace) => {
                    if (fail.has(namespace)) throw new Error('the studio is off');
                    // One per workflow with a package of its own.
                    return (options.workflows ?? [delivery]).filter((item) => item.package).map((item) => deliveryOf(namespace, { name: `${namespace}--${item.id}`, label: item.name }));
                },
            },
            ...(options.follow === false ? {} : { onWebhookRotated: async (input) => { followed.push(input); return { ok: true as const }; } }),
            migrationWait: options.wait ?? { maxMs: 2000, pollMs: 5 },
        });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        await cms.server.fleet('cms').assign('beta', entry.id);
        await cms.stores.records.put('agentico_namespaces', { ...(await cms.stores.records.get<{ id: string }>('agentico_namespaces', 'acme'))!, defaults: { 'claude-code': { model: 'sonnet' } } });
        await cms.server.packages('cms').syncAll();
        const beta: AgenticoIdentity = { user: { id: 'bea' }, role: 'admin', app: 'cms', organization: 'beta' };
        return { ...cms, runner, runnerId: entry.id as string, followed, fail, beta };
    }

    it('a package of the type is its manifest alone; what is wrong with it is said before it goes', () => {
        const files = packageFiles({ ...deliveryOf('acme'), tenant: 'acme' });
        expect(files).toHaveLength(1);
        expect(JSON.parse(String(files[0].data))).toEqual({
            kind: 'workflow', type: 'github-issues', name: 'acme--delivery', version: '1.0.0', label: 'Software delivery', description: 'From the issue to the pull request.',
            tenant: 'acme', workflowId: 'software_delivery', agents: [{ id: 'developer', name: 'Leo' }], rules: { maxChanges: 2, failuresToBlock: 3 },
        });
        expect(checkPackage(deliveryOf('acme'))).toEqual([]);
        expect(checkPackage(deliveryOf('acme', {
            workflowId: 'Software Delivery', agents: [], triggers: [{ id: 'github', type: 'run' }, { id: 'nightly', type: 'schedule', cron: 'often' }], rules: { maxChanges: 11, hooks: 1 } as never,
        }))).toEqual([
            'acme--delivery: workflowId: a-z, 0-9, _ and -, starting with a letter', 'acme--delivery: agents: 1 to 30',
            'acme--delivery: trigger github: a name, once (github is the runner\'s)', 'acme--delivery: trigger nightly: cron of 5 fields',
            'acme--delivery: rules.maxChanges: 1 to 10', 'acme--delivery: rules.hooks: not a rule of a workflow github-issues',
        ]);
    });

    it('the package of an organization goes to the runner of its background work with its tenant; another never sees it', async () => {
        const cms = await app();
        const of = (name: string) => cms.runner.packages.get(`workflow:cms/${name}`)?.manifest as { tenant?: string } | undefined;
        expect([of('acme--delivery')?.tenant, of('beta--delivery')?.tenant]).toEqual(['acme', 'beta']);
        const names = async (as: AgenticoIdentity) => (await cms.call(as, 'GET', '/packages')).json.packages.filter((item: any) => item.kind === 'workflow').map((item: any) => item.name);
        expect(await names(cms.admin)).toEqual(['cms/acme--delivery']);
        expect(await names(cms.beta)).toEqual(['cms/beta--delivery']);
        const installed = (await cms.call(cms.admin, 'GET', '/packages/installed')).json.installed;
        expect(Object.keys(installed).filter((key) => key.startsWith('workflow:'))).toEqual(['workflow:cms/acme--delivery']);
        // The sheet of the runner: the platform sees both.
        const sheet = (await cms.call(cms.platform, 'GET', `/runners/${cms.runnerId}/packages`)).json.packages.map((item: any) => item.name);
        expect(sheet).toEqual(expect.arrayContaining(['cms/acme--delivery', 'cms/beta--delivery']));
        // The app cannot say the packages of an organization now: those on the runner stay as they are.
        cms.fail.add('beta');
        await cms.server.packages('cms').syncAll();
        expect(of('beta--delivery')?.tenant).toBe('beta');
    });

    it('its switch is its package\'s, with no engine told; its agent is the runner\'s; its webhook is the address of the organization', async () => {
        const cms = await app();
        const { json } = await cms.call(cms.admin, 'GET', '/packages');
        expect(json.workflows).toEqual([expect.objectContaining({ id: 'delivery', engine: 'cms/acme--delivery', package: 'cms/acme--delivery', type: 'github-issues', active: false })]);
        // It prepares the container of its agent (a token for the repository): said, and confirmed.
        const asked = await cms.call(cms.admin, 'PUT', '/packages/declared/delivery', { active: true });
        expect([asked.status, asked.json.error, asked.json.prepares]).toEqual([409, 'needs-confirmation', true]);
        const on = await cms.call(cms.admin, 'PUT', '/packages/declared/delivery', { active: true, confirm: true });
        expect(on.status).toBe(200);
        expect(on.json.workflows[0].active).toBe(true);
        expect(cms.runner.active.get('acme')?.workflows).toEqual(['cms/acme--delivery']);
        expect(cms.runner.engineConfig.size).toBe(0);
        // Its repositories that wait for an update of their package.
        cms.runner.contract.set('acme|cms/acme--delivery', ['acme/old']);
        const sheet = (await cms.call(cms.admin, 'GET', '/packages/workflows/cms/acme--delivery?declared=delivery')).json.workflow;
        expect(sheet.githubIssues).toEqual({ repositoriesToUpdate: ['acme/old'], contracts: [1] });
        const rotated = await cms.call(cms.admin, 'POST', '/packages/workflows/cms/acme--delivery/webhooks/github/rotate', {});
        const hook = cms.runner.connectionHooks.get('acme');
        expect(rotated.json.workflow.triggers.find((item: any) => item.id === 'github').url).toBe(`https://runner.test/hooks/${hook}`);
        expect(cms.followed).toEqual([expect.objectContaining({ namespace: 'acme', trigger: 'github', url: `https://runner.test/hooks/${hook}` })]);
        expect((await cms.call(cms.admin, 'PUT', '/packages/declared/delivery', { active: false })).json.workflows[0].active).toBe(false);
        expect(cms.runner.active.get('acme')?.workflows).toEqual([]);
    });

    it('the connections: written by the app on the server, their state for the admin of the organization, never the values', async () => {
        const cms = await app();
        const view = await cms.server.packages('cms').setConnection('acme', 'github', { appId: '12', privateKey: 'PEM-SECRET', webhookSecret: 'HOOK-SECRET' }, 'studio');
        expect([view.complete, view.missing]).toEqual([true, []]);
        await expect(cms.server.packages('cms').setConnection('acme', 'memory', { password: 'x' })).rejects.toThrow('invalid');
        const state = await cms.call(cms.admin, 'GET', '/packages/github-issues');
        expect(state.json).toMatchObject({ reach: 'ok', connections: { github: { complete: true }, memory: { complete: false, missing: ['url', 'key'] } }, webhook: null, events: { unrouted: 0, contract: 0 }, toMove: [], moved: true });
        expect(state.text).not.toContain('SECRET');
        expect(cms.lines.join('\n')).not.toContain('SECRET');
        expect(cms.lines.some((line) => line.includes('"connection set"') && line.includes('"appId","privateKey","webhookSecret"'))).toBe(true);
        expect((await cms.call(cms.member, 'GET', '/packages/github-issues')).status).toBe(403);
        // A new address, which the app moves the GitHub App to.
        const rotated = await cms.call(cms.admin, 'POST', '/packages/github-issues/webhook/rotate', {});
        expect(rotated.json).toMatchObject({ state: { webhook: { url: `https://runner.test/hooks/${cms.runner.connectionHooks.get('acme')}` } }, followed: { ok: true } });
        expect(cms.followed[0]).toMatchObject({ namespace: 'acme', workflow: 'github-issues', trigger: 'github' });
        cms.runner.githubEvents.set('acme', { unrouted: 3, contract: 1 });
        expect((await cms.call(cms.admin, 'GET', '/packages/github-issues')).json.events).toEqual({ unrouted: 3, contract: 1 });
        // CR-083: seen by the organization, kept for all who see it; only the admin.
        expect((await cms.call(cms.member, 'POST', '/packages/github-issues/events/seen', {})).status).toBe(403);
        const seen = await cms.call(cms.admin, 'POST', '/packages/github-issues/events/seen', {});
        expect(seen.json.eventsSeen).toMatchObject({ unrouted: 3 });
        cms.runner.githubEvents.set('acme', { unrouted: 5, contract: 1 });
        expect((await cms.call(cms.admin, 'GET', '/packages/github-issues')).json).toMatchObject({ events: { unrouted: 5 }, eventsSeen: { unrouted: 3 } });
        // CR-079: the repositories that name a contract the runner does not know now, not the count since it started.
        cms.runner.contract.set('acme|cms/acme--delivery', ['acme/old']);
        expect((await cms.call(cms.admin, 'GET', '/packages/github-issues')).json.repositoriesToUpdate).toEqual(['acme/old']);
        cms.runner.contract.set('acme|cms/acme--delivery', []);
        const fixed = (await cms.call(cms.admin, 'GET', '/packages/github-issues')).json;
        expect([fixed.repositoriesToUpdate, fixed.events.contract]).toEqual([[], 1]);
    });

    describe('the move from the engine of before', () => {
        const moving: AppWorkflow[] = [
            { ...delivery, engine: 'triage', projects: [{ id: 'shop', name: 'Shop', objects: 'acme/shop#', event: { repository: 'acme/shop' } }] },
            { id: 'content', name: 'Content', engine: 'triage', package: 'acme--content', agents: [], projects: [] },
        ];
        const before = (options: Parameters<typeof app>[0] = {}) => app({ workflows: moving, engine: true, ...options });

        it('until it moves, its workflows run on the engine; the move goes step by step and leaves them in their packages', async () => {
            const cms = await before();
            const packages = cms.server.packages('cms');
            await cms.call(cms.admin, 'PUT', '/packages/declared/delivery', { active: true, confirm: true });
            let state = (await cms.call(cms.admin, 'GET', '/packages')).json;
            expect(state.workflows.map((item: any) => [item.id, item.engine, item.active, item.moves])).toEqual([['delivery', 'cms/triage', true, true], ['content', 'cms/triage', false, true]]);
            expect(cms.runner.active.get('acme')?.workflows).toEqual(['cms/triage']);
            expect((await cms.call(cms.admin, 'GET', '/packages/github-issues')).json.toMove).toEqual([{ id: 'delivery', name: 'Software delivery' }, { id: 'content', name: 'Content' }]);

            // Without the GitHub connection it stops at the first step, and nothing changed.
            expect((await cms.call(cms.admin, 'POST', '/packages/github-issues/migrate', {})).status).toBe(202);
            await packages.migrating('acme');
            let move = (await cms.call(cms.admin, 'GET', '/packages/github-issues')).json.migration;
            expect([move.status, move.steps[0]]).toEqual(['failed', expect.objectContaining({ step: 'prepare', status: 'failed', detail: 'connection-github-missing: appId: privateKey: webhookSecret' })]);
            expect(cms.runner.active.get('acme')?.workflows).toEqual(['cms/triage']);

            await packages.setConnection('acme', 'github', { appId: '12', privateKey: 'PEM', webhookSecret: 'S' });
            // A run of the engine still going: the move waits for it.
            const runId = cms.runner.drive.workflow('acme', 'cms/triage', 'acme/shop#1');
            setTimeout(() => cms.runner.drive.finish(runId), 40);
            expect((await cms.call(cms.member, 'POST', '/packages/github-issues/migrate', {})).status).toBe(403);
            expect((await cms.call(cms.admin, 'POST', '/packages/github-issues/migrate', {})).status).toBe(202);
            expect((await cms.call(cms.admin, 'POST', '/packages/github-issues/migrate', {})).json.error).toBe('migration-running');
            await packages.migrating('acme');
            move = (await cms.call(cms.admin, 'GET', '/packages/github-issues')).json.migration;
            expect(move.steps.map((item: any) => [item.step, item.status])).toEqual([
                ['prepare', 'done'], ['stop', 'done'], ['webhook', 'done'], ['start', 'done'], ['reconcile', 'done'], ['remove', 'done'],
            ]);
            expect(move.status).toBe('done');
            // The GitHub App on the one address; only the workflow that was on, on in its package; the engine gone.
            expect(cms.followed).toEqual([expect.objectContaining({ namespace: 'acme', workflow: 'github-issues', trigger: 'github', url: `https://runner.test/hooks/${cms.runner.connectionHooks.get('acme')}` })]);
            expect(cms.runner.active.get('acme')?.workflows).toEqual(['cms/acme--delivery']);
            expect(cms.runner.packages.has('workflow:cms/triage')).toBe(false);
            state = (await cms.call(cms.admin, 'GET', '/packages')).json;
            expect(state.workflows.map((item: any) => [item.id, item.engine, item.active, item.type])).toEqual([['delivery', 'cms/acme--delivery', true, 'github-issues'], ['content', 'cms/acme--content', false, 'github-issues']]);
            expect((await cms.call(cms.admin, 'GET', '/packages/github-issues')).json).toMatchObject({ toMove: [], moved: true });
            expect((await cms.call(cms.admin, 'POST', '/packages/github-issues/migrate', {})).json.error).toBe('already-moved');
        });

        it('a run that does not end in time stops it with the engine off; nobody to move the GitHub App: its address is said', async () => {
            const cms = await before({ follow: false, wait: { maxMs: 30, pollMs: 5 } });
            const packages = cms.server.packages('cms');
            await packages.setConnection('acme', 'github', { appId: '12', privateKey: 'PEM', webhookSecret: 'S' });
            await cms.call(cms.admin, 'PUT', '/packages/declared/delivery', { active: true, confirm: true });
            cms.runner.drive.workflow('acme', 'cms/triage', 'acme/shop#1');
            await cms.call(cms.admin, 'POST', '/packages/github-issues/migrate', {});
            await packages.migrating('acme');
            const move = (await cms.call(cms.admin, 'GET', '/packages/github-issues')).json.migration;
            expect(move.steps.slice(0, 3).map((item: any) => [item.step, item.status, item.detail])).toEqual([
                ['prepare', 'done', 'cms/acme--delivery, cms/acme--content'], ['stop', 'failed', 'runs-still-going'], ['webhook', 'pending', undefined],
            ]);
            expect(cms.runner.active.get('acme')?.workflows).toEqual([]);

            // An engine that runs a workflow with no package of its own too: not moved.
            const shared = await app({ workflows: [...moving, { id: 'blog', name: 'Blog', engine: 'triage', agents: [], projects: [] }], engine: true });
            await shared.server.packages('cms').setConnection('acme', 'github', { appId: '12', privateKey: 'PEM', webhookSecret: 'S' });
            await shared.call(shared.admin, 'POST', '/packages/github-issues/migrate', {});
            await shared.server.packages('cms').migrating('acme');
            expect((await shared.call(shared.admin, 'GET', '/packages/github-issues')).json.migration.steps[0]).toMatchObject({ status: 'failed', detail: 'engine-runs-others: blog' });

            const other = await before({ follow: false });
            await other.server.packages('cms').setConnection('acme', 'github', { appId: '12', privateKey: 'PEM', webhookSecret: 'S' });
            await other.call(other.admin, 'POST', '/packages/github-issues/migrate', {});
            await other.server.packages('cms').migrating('acme');
            const webhook = (await other.call(other.admin, 'GET', '/packages/github-issues')).json.migration.steps.find((item: any) => item.step === 'webhook');
            expect(webhook).toMatchObject({ status: 'skipped', detail: `https://runner.test/hooks/${other.runner.connectionHooks.get('acme')}` });
        });
    });
});

describe('CR-084: the agents of the sessions and their agent chats (runner 2.21.1)', () => {
    /** An agent of the sessions of the app: harness, its skills folders of many files, files of the folder of the skills. */
    const designer = (extra: Partial<AgentPackage> = {}) => defineAgentPackage({
        name: 'designer', version: '1.0.0', label: 'Designer', description: 'Designs a workflow.', execution: 'harness', session: true,
        commands: [{ name: 'design', summary: 'Designs', instruction: 'Design it.', inputSchema: { type: 'object' }, outputSchema: { type: 'object' } }],
        skills: { brief: '# Brief', spec: { 'SKILL.md': '# Spec', 'scripts/check.py': 'print(1)', 'assets/logo.png': new Uint8Array([137, 80, 78, 71]) } },
        skillsFiles: { LICENSE: 'MIT', SOURCE: 'https://example.test/skills' },
        ...extra,
    });

    /** The chats of a runner for agent chats: what each call got, a first start refused with a code when asked. */
    function fakeChats() {
        const calls: Array<{ url: string; key: string; headers: Record<string, string>; op: string; id: string; input?: unknown }> = [];
        const refusals: string[] = [];
        // CR-092: a turn held after its first event until `release()`, or until stopped (its signal).
        let gate: Promise<void> | undefined;
        let release = () => undefined as void;
        const hold = () => { gate = new Promise<void>((resolve) => { release = () => { gate = undefined; resolve(); }; }); };
        const signals: AbortSignal[] = [];
        // CR-094: the events of the next turns, as written, when given; what `approve` answers.
        let script: RunnerChatEvent[] | undefined;
        let answers = true;
        const connect = (target: { url: string; key: string; headers: Record<string, string> }) => {
            const note = (op: string, id: string, input?: unknown) => calls.push({ ...target, op, id, ...(input !== undefined ? { input } : {}) });
            return {
                async start(id: string, options: unknown) {
                    note('start', id, options);
                    const code = refusals.shift();
                    if (code) throw new RunnerError(code === 'no-package' ? 404 : 409, code);
                    return { id };
                },
                async *send(id: string, message: unknown, signal?: AbortSignal): AsyncGenerator<RunnerChatEvent> {
                    note('send', id, message);
                    if (signal) signals.push(signal);
                    if (script) {
                        for (const event of script) yield event;
                        return;
                    }
                    yield { type: 'text', text: 'Which repository?' };
                    if (gate) {
                        await Promise.race([gate, new Promise<void>((resolve) => signal?.addEventListener('abort', () => resolve(), { once: true }))]);
                        if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
                        yield { type: 'text', text: ' Or a new one?' };
                    }
                    yield { type: 'question', id: 'q1', questions: [] } as unknown as RunnerChatEvent;
                },
                async stop(id: string) { note('stop', id); return true; },
                async files(id: string) { note('files', id); return { files: [{ path: 'workflow.yaml', status: 'new' as const, bytes: 4 }], cut: false, live: true }; },
                async file(id: string, path: string) { note('file', id, path); return { path, status: 'new' as const, content: 'name' }; },
                async close(id: string, options?: { forget?: boolean }) { note('close', id, options ?? {}); return true; },
                async approve(id: string, call: string, decision: unknown) { note('approve', id, { call, decision }); return answers; },
            };
        };
        return {
            calls, refusals, connect: connect as never, hold, release: () => release(), signals,
            script: (events: RunnerChatEvent[]) => { script = events; }, answering: (value: boolean) => { answers = value; },
            /** A runner before 2.24: no approvals. */
            old: ((target: { url: string; key: string; headers: Record<string, string> }) => { const client: Partial<ReturnType<typeof connect>> = connect(target); delete client.approve; return client; }) as never,
        };
    }

    it('a skill is a folder of files, the files of the folder of the skills beside them; what is wrong is said first', () => {
        const pkg = designer();
        expect(checkPackage(pkg)).toEqual([]);
        const files = packageFiles(pkg);
        const manifest = JSON.parse(String(files[0].data));
        expect(manifest).toMatchObject({ kind: 'agent', execution: 'harness', chat: false });
        expect(manifest).not.toHaveProperty('session');
        expect(files.slice(2).map((file) => file.path)).toEqual(['skills/brief/SKILL.md', 'skills/spec/SKILL.md', 'skills/spec/scripts/check.py', 'skills/spec/assets/logo.png', 'skills/LICENSE', 'skills/SOURCE']);
        expect(files.find((file) => file.path === 'skills/spec/assets/logo.png')!.data).toBeInstanceOf(Uint8Array);

        expect(checkPackage(designer({ skills: { spec: { 'README.md': 'x' } } }))).toEqual(['designer: skill spec: SKILL.md']);
        expect(checkPackage(designer({ skills: { spec: { 'SKILL.md': 'x', '../out': 'x', 'a//b': 'x', 'a b': 'x', './c': 'x' } } }))).toHaveLength(4);
        expect(checkPackage(designer({ skillsFiles: { 'brief/extra.md': 'x', '/etc/passwd': 'x' } }))).toEqual(['designer: skills file brief/extra.md: inside the skill brief', 'designer: skills file /etc/passwd: a relative path, its parts A-Z a-z 0-9 . _ @ + -']);
        expect(checkPackage(designer({ execution: 'model' }))).toEqual(['designer: an agent of the sessions is execution "harness"']);
        expect(checkPackage(designer({ chat: false }))).toEqual(['designer: session or chat: false, not both']);
        const many = Object.fromEntries(Array.from({ length: 2001 }, (_, index) => [`f${index}.md`, 'x']));
        expect(checkPackage(designer({ skills: { spec: { 'SKILL.md': 'x', ...many } } })).at(-1)).toMatch(/2000 files at most/);
        // A chat: false agent of a workflow stays as it was.
        expect(JSON.parse(String(packageFiles(designer({ session: undefined, chat: false }))[0].data))).toMatchObject({ chat: false });
    });

    it('CR-091: a person talks to an agent chat through the routes, as the app lets them; what it starts with stays on the server; each turn told', async () => {
        const runner = fakeRunner();
        const chats = fakeChats();
        const asked: Array<Record<string, unknown>> = [];
        const prepared: Array<Record<string, unknown>> = [];
        const turns: Array<Record<string, unknown>> = [];
        let open = true;
        const hooks = {
            authorize: (input: Record<string, unknown>) => { asked.push(input); return open && input.agent === 'designer'; },
            prepare: (input: Record<string, unknown>) => { prepared.push(input); return { repository: { url: 'https://github.com/acme/shop.git', tokenEnv: 'GITHUB_TOKEN' }, env: { GITHUB_TOKEN: 'ghs_secret' }, secret: ['GITHUB_TOKEN'], firstMessage: 'Spaces of the memory to read: acme/shop.' }; },
            onTurn: (turn: Record<string, unknown>) => { turns.push(turn); },
        };
        const cms = serverOf('cms', runner, { packages: [designer()] }, memoryStores(), { connectAgentChats: chats.connect, agentChats: hooks as never });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        const path = '/agents/-/agent-chats/a1b2c3d4';
        const lines = (text: string) => text.trim().split('\n').map((line) => JSON.parse(line));

        // The first message opens it: the app prepares it, the first message runs the skill of the package on the topic.
        const first = await cms.call(cms.member, 'POST', `${path}/messages`, {
            text: 'A greeting tool', model: { provider: 'claude-code', model: 'opus', effort: 'high' },
            attachments: [{ name: 'notes.md', mimeType: 'text/markdown', base64: 'IyBub3Rlcw==' }],
            start: { agent: 'designer', project: 'shop', params: { session: 's1' } },
        });
        expect(first.status).toBe(200);
        expect(lines(first.text)).toEqual([{ type: 'text', text: 'Which repository?' }, { type: 'question', id: 'q1', questions: [] }]);
        expect(asked[0]).toMatchObject({ action: 'start', agent: 'designer', id: 'a1b2c3d4', user: { id: 'ana' }, role: 'member' });
        expect(prepared[0]).toMatchObject({ agent: 'designer', project: 'shop', params: { session: 's1' }, again: false });
        const start = chats.calls.find((item) => item.op === 'start')!;
        expect(start).toMatchObject({ headers: { 'x-runner-project': 'shop' }, input: { agent: 'cms/designer', env: { GITHUB_TOKEN: 'ghs_secret' }, secret: ['GITHUB_TOKEN'] } });
        expect(start.input).not.toHaveProperty('firstMessage');
        const sent = chats.calls.find((item) => item.op === 'send')!.input as Record<string, unknown>;
        expect(sent.text).toBe('Start with the skill `design` on this topic: A greeting tool\n\nSpaces of the memory to read: acme/shop.\n\nFiles given: notes.md (in /work/attachments/).');
        expect(sent).toMatchObject({ model: { provider: 'claude-code', model: 'opus', effort: 'high' }, attachments: [{ name: 'notes.md' }] });
        expect(turns[0]).toMatchObject({ first: true, text: 'A greeting tool', reply: 'Which repository?', questions: { id: 'q1' }, attachments: ['notes.md'], agent: 'designer', project: 'shop' });
        // The token went to the runner only: never in the answer, never in the log.
        expect(first.text).not.toContain('ghs_secret');
        expect(cms.lines.join('\n')).not.toContain('ghs_secret');

        // The answers to its questions, as chosen, with the next message.
        await cms.call(cms.member, 'POST', `${path}/messages`, { text: '', answers: { q1: [['shop']] } });
        expect(chats.calls.filter((item) => item.op === 'send').at(-1)!.input).toMatchObject({ text: '', answers: { q1: [['shop']] } });
        expect(turns[1]).toMatchObject({ first: false, answers: { q1: [['shop']] } });
        expect(asked.at(-1)).toMatchObject({ action: 'send' });

        // Another browser (a reload) opens it again: prepared again, resumed, its message as written.
        await cms.call(cms.member, 'POST', `${path}/messages`, { text: 'Go on', start: { agent: 'designer', project: 'shop', params: {} } });
        expect(prepared.at(-1)).toMatchObject({ again: true });
        expect(chats.calls.filter((item) => item.op === 'send').at(-1)!.input).toMatchObject({ text: 'Go on' });
        // A chat is of the agent it started with.
        expect((await cms.call(cms.member, 'POST', `${path}/messages`, { text: 'x', start: { agent: 'other', params: {} } })).status).toBe(409);

        // Its files, its stop, its closing: as the app lets the person.
        expect((await cms.call(cms.member, 'GET', `${path}/files`)).json.files).toEqual([{ path: 'workflow.yaml', status: 'new', bytes: 4 }]);
        expect((await cms.call(cms.member, 'GET', `${path}/files/docs/workflow.yaml`)).json).toMatchObject({ path: 'docs/workflow.yaml' });
        expect(asked.at(-1)).toMatchObject({ action: 'read' });
        expect((await cms.call(cms.member, 'POST', `${path}/stop`)).json).toEqual({ stopped: true });
        open = false;
        expect((await cms.call(cms.member, 'GET', `${path}/files`)).status).toBe(403);
        expect((await cms.call(cms.member, 'DELETE', `${path}?forget=true`)).status).toBe(403);
        open = true;
        expect((await cms.call(cms.member, 'DELETE', `${path}?forget=true`)).json).toEqual({ closed: true });
        expect((await cms.call(cms.member, 'GET', `${path}/files`)).status).toBe(404);

        // Not allowed: nothing starts. Without a body to read, or without a message: refused.
        open = false;
        const before = chats.calls.length;
        expect((await cms.call(cms.member, 'POST', '/agents/-/agent-chats/e5f6a7b8/messages', { text: 'Hi', start: { agent: 'designer', params: {} } })).status).toBe(403);
        expect(chats.calls.length).toBe(before);
        open = true;
        expect((await cms.call(cms.member, 'POST', '/agents/-/agent-chats/e5f6a7b8/messages', { text: '' })).json).toEqual({ error: 'text is required' });
        // CR-106: a chat the app opens by itself, without text: its first message is the skill and what the app prepared.
        expect((await cms.call(cms.member, 'POST', '/agents/-/agent-chats/c9d8e7f6/messages', { text: '', start: { agent: 'designer', project: 'shop', params: {} } })).status).toBe(200);
        expect(chats.calls.filter((item) => item.op === 'send').at(-1)!.input).toMatchObject({ text: 'Start with the skill `design`.\n\nSpaces of the memory to read: acme/shop.' });
        // Once it exists, an empty message is refused as before.
        expect((await cms.call(cms.member, 'POST', '/agents/-/agent-chats/c9d8e7f6/messages', { text: '', start: { agent: 'designer', project: 'shop', params: {} } })).json).toEqual({ error: 'text is required' });
        expect((await cms.call(cms.member, 'POST', '/agents/-/agent-chats/e5f6a7b8/messages', { text: 'Hi' })).status).toBe(404);
        expect((await cms.call(cms.member, 'POST', '/agents/-/agent-chats/bad/messages', { text: 'Hi' })).status).toBe(404);
    });

    it('CR-092: a turn goes on when its browser goes away; another follows it; one at a time; stopped only when asked', async () => {
        const runner = fakeRunner();
        const chats = fakeChats();
        const turns: Array<Record<string, unknown>> = [];
        const asked: Array<Record<string, unknown>> = [];
        const hooks = {
            authorize: (input: Record<string, unknown>) => { asked.push(input); return true; },
            onTurn: (turn: Record<string, unknown>) => { turns.push(turn); },
        };
        const cms = serverOf('cms', runner, { packages: [designer()] }, memoryStores(), { connectAgentChats: chats.connect, agentChats: hooks as never });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        const path = '/agents/-/agent-chats/a1b2c3d4';
        const lines = (text: string) => text.trim().split('\n').map((line) => JSON.parse(line));
        const reader = async (response: Response) => {
            const read = response.body!.getReader();
            const first = await read.read();
            return { first: new TextDecoder().decode(first.value), read };
        };

        // The browser sends, reads the first event and goes away (a reload): the turn goes on.
        chats.hold();
        const browser = new AbortController();
        // The helper reads to the end: here the stream is read by hand, as the member (the helper sets who asks).
        expect((await cms.call(cms.member, 'GET', path)).status).toBe(404);
        const sent = await cms.server.handle(new Request('https://cms.example/api' + path + '/messages', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'A greeting tool', start: { agent: 'designer', params: {} } }), signal: browser.signal }));
        expect(sent.status).toBe(200);
        const { first, read } = await reader(sent);
        expect(JSON.parse(first.trim())).toEqual({ type: 'text', text: 'Which repository?' });
        browser.abort();
        await read.cancel();
        expect(chats.signals[0]!.aborted).toBe(false);

        // Reopened: it runs; another message waits; its events so far, then the next ones until it ends.
        expect((await cms.call(cms.member, 'GET', path)).json).toEqual({ busy: true });
        expect(asked.at(-1)).toMatchObject({ action: 'read' });
        expect((await cms.call(cms.member, 'POST', `${path}/messages`, { text: 'more' })).json).toEqual({ error: 'busy' });
        const following = cms.call(cms.member, 'GET', `${path}/events`);
        await new Promise((resolve) => setTimeout(resolve, 10));
        chats.release();
        expect(lines((await following).text)).toEqual([{ type: 'text', text: 'Which repository?' }, { type: 'text', text: ' Or a new one?' }, { type: 'question', id: 'q1', questions: [] }]);
        expect(turns[0]).toMatchObject({ reply: 'Which repository? Or a new one?', questions: { id: 'q1' } });
        expect(turns[0]).not.toHaveProperty('stopped');
        expect((await cms.call(cms.member, 'GET', path)).json).toEqual({ busy: false });
        expect((await cms.call(cms.member, 'GET', `${path}/events`)).json).toEqual({ busy: false });

        // Stopped when asked: on the runner, then here; the turn told as it was, stopped.
        chats.hold();
        const next = cms.call(cms.member, 'POST', `${path}/messages`, { text: 'Go on' });
        await new Promise((resolve) => setTimeout(resolve, 10));
        expect((await cms.call(cms.member, 'POST', `${path}/stop`)).json).toEqual({ stopped: true });
        expect(lines((await next).text)).toEqual([{ type: 'text', text: 'Which repository?' }]);
        expect(chats.calls.filter((item) => item.op === 'stop')).toHaveLength(1);
        expect(turns[1]).toMatchObject({ text: 'Go on', reply: 'Which repository?', stopped: true });
        expect(turns[1]).not.toHaveProperty('error');
        expect((await cms.call(cms.member, 'GET', path)).json).toEqual({ busy: false });
    });

    it('CR-091: without the word of the app no route opens a chat', async () => {
        const runner = fakeRunner();
        const chats = fakeChats();
        const cms = serverOf('cms', runner, { packages: [designer()] }, memoryStores(), { connectAgentChats: chats.connect });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        expect((await cms.call(cms.member, 'POST', '/agents/-/agent-chats/a1b2c3d4/messages', { text: 'Hi', start: { agent: 'designer', params: {} } })).status).toBe(403);
        expect(chats.calls.filter((item) => item.op === 'start')).toEqual([]);
    });

    it('CR-093: an agent chat of a package with a group of its own is started by its identity, and kept by it', async () => {
        const runner = fakeRunner();
        const chats = fakeChats();
        const asked: Array<Record<string, unknown>> = [];
        const hooks = { authorize: (input: Record<string, unknown>) => { asked.push(input); return input.agent === 'designers/designer'; } };
        const cms = serverOf('cms', runner, { packages: [designer({ group: 'designers' })] }, memoryStores(), { connectAgentChats: chats.connect, agentChats: hooks as never });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        expect(runner.packages.has('agent:designers/designer')).toBe(true);
        const path = '/agents/-/agent-chats/a1b2c3d4';
        const first = await cms.call(cms.member, 'POST', `${path}/messages`, { text: 'A tool', start: { agent: 'designers/designer', project: 'shop', params: {} } });
        expect(first.status).toBe(200);
        expect(chats.calls.find((item) => item.op === 'start')).toMatchObject({ input: { agent: 'designers/designer' } });
        // The next message names it as the chat has it.
        expect((await cms.call(cms.member, 'POST', `${path}/messages`, { text: 'Go on' })).status).toBe(200);
        expect(asked.map((item) => item.agent)).toEqual(['designers/designer', 'designers/designer']);
        expect((await cms.call(cms.member, 'POST', '/agents/-/agent-chats/b1b2c3d4/messages', { text: 'x', start: { agent: 'Designers/x/y', params: {} } })).json).toEqual({ error: 'invalid agent' });
    });

    it('CR-094: a call waiting for a person: decided by the person of the session as the app lets them; each turn told how it ended', async () => {
        const runner = fakeRunner();
        const chats = fakeChats();
        const asked: Array<Record<string, unknown>> = [];
        const turns: Array<Record<string, unknown>> = [];
        let approve = true;
        const hooks = {
            authorize: (input: Record<string, unknown>) => { asked.push(input); return input.action !== 'approve' || approve; },
            onTurn: (turn: Record<string, unknown>) => { turns.push(turn); },
        };
        const cms = serverOf('cms', runner, { packages: [designer()] }, memoryStores(), { connectAgentChats: chats.connect, agentChats: hooks as never });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        const path = '/agents/-/agent-chats/a1b2c3d4';
        const input = { title: 'Login broken', body: 'secret-body-of-the-issue' };
        chats.script([
            { type: 'approval', id: 'c1', tool: 'create_issue', input, until: '2026-12-23T10:14:00.000Z' },
            { type: 'approval-decided', id: 'c1', approved: true, by: { id: 'ana' } },
            { type: 'tool-result', id: 'c1', tool: 'create_issue', output: { number: 7 } },
            { type: 'approval', id: 'c2', tool: 'close_issue', input: { number: 3 }, until: '2026-12-23T10:14:00.000Z' },
            { type: 'approval-decided', id: 'c2', approved: false, reason: 'not now' },
            { type: 'approval', id: 'c3', tool: 'close_issue', input: { number: 4 }, until: '2026-12-23T10:14:00.000Z' },
            { type: 'approval-decided', id: 'c3', approved: false, expired: true },
            { type: 'text', text: 'Done.' },
        ] as RunnerChatEvent[]);

        // Who wrote the message goes with it, from the session.
        expect((await cms.call(cms.member, 'POST', `${path}/messages`, { text: 'Open the issue', start: { agent: 'designer', params: {} } })).status).toBe(200);
        expect(chats.calls.find((item) => item.op === 'send')!.input).toMatchObject({ by: { id: 'ana' } });
        expect(turns[0]).toMatchObject({
            reply: 'Done.',
            approvals: [{ id: 'c1', tool: 'create_issue', approved: true, by: { id: 'ana' } }, { id: 'c2', tool: 'close_issue', approved: false, reason: 'not now' }, { id: 'c3', approved: false, expired: true }],
            toolResults: [{ id: 'c1', tool: 'create_issue', output: { number: 7 } }],
        });
        expect(cms.lines.find((line) => line.includes('agent chat turn'))).toMatch(/"approvals":3,"approved":1/);
        // The input of a call is never on the log.
        expect(cms.lines.join('\n')).not.toContain('secret-body-of-the-issue');

        // The decision: who decides is the session, never the body; the other input and the reason go as given.
        const decided = await cms.call(cms.member, 'POST', `${path}/approvals/c9`, { approved: true, by: { id: 'mallory' }, input: { title: 'Login broken (fixed)' } });
        expect(decided.json).toEqual({ answered: true });
        expect(asked.at(-1)).toMatchObject({ action: 'approve', agent: 'designer', user: { id: 'ana' } });
        expect(chats.calls.at(-1)).toMatchObject({ op: 'approve', id: 'a1b2c3d4', input: { call: 'c9', decision: { approved: true, by: { id: 'ana' }, input: { title: 'Login broken (fixed)' } } } });
        expect(cms.lines.at(-1)).toContain('agent chat approval');
        expect(cms.lines.at(-1)).not.toContain('fixed');
        chats.answering(false);
        expect((await cms.call(cms.member, 'POST', `${path}/approvals/c9`, { approved: false, reason: '  not now  ' })).json).toEqual({ answered: false });
        expect(chats.calls.at(-1)!.input).toEqual({ call: 'c9', decision: { approved: false, reason: 'not now', by: { id: 'ana' } } });

        // What the body may carry, checked; not allowed by the app: refused, nothing reaches the runner.
        const before = chats.calls.length;
        expect((await cms.call(cms.member, 'POST', `${path}/approvals/c9`, { approved: 'yes' })).json).toEqual({ error: 'invalid approval' });
        expect((await cms.call(cms.member, 'POST', `${path}/approvals/c9`, { approved: true, input: [1] })).json).toEqual({ error: 'invalid input' });
        expect((await cms.call(cms.member, 'POST', `${path}/approvals/c9`, { approved: false, reason: 'x'.repeat(1001) })).json).toEqual({ error: 'invalid reason' });
        approve = false;
        expect((await cms.call(cms.member, 'POST', `${path}/approvals/c9`, { approved: true })).status).toBe(403);
        approve = true;
        expect((await cms.call(cms.member, 'POST', '/agents/-/agent-chats/e5f6a7b8/approvals/c9', { approved: true })).status).toBe(404);
        expect(chats.calls.length).toBe(before);
    });

    it('CR-094: a runner before 2.24 has no approvals: said, not failed', async () => {
        const runner = fakeRunner();
        const chats = fakeChats();
        const hooks = { authorize: () => true };
        const cms = serverOf('cms', runner, { packages: [designer()] }, memoryStores(), { connectAgentChats: chats.old, agentChats: hooks as never });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        const path = '/agents/-/agent-chats/a1b2c3d4';
        expect((await cms.call(cms.member, 'POST', `${path}/messages`, { text: 'Hi', start: { agent: 'designer', params: {} } })).status).toBe(200);
        const refused = await cms.call(cms.member, 'POST', `${path}/approvals/c1`, { approved: true });
        expect(refused.status).toBe(404);
        expect(refused.json).toEqual({ error: 'no-approval' });
    });

    it('an agent chat: on the runner of the background work, as the organization; its package installed when missing; its files; closed and forgotten', async () => {
        const runner = fakeRunner();
        const chats = fakeChats();
        const cms = serverOf('cms', runner, { packages: [designer()] }, memoryStores(), { connectAgentChats: chats.connect });
        const { json: { runner: entry } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        await cms.server.fleet('cms').assign('acme', entry.id);
        expect(runner.packages.has('agent:cms/designer')).toBe(true);
        const agentChats = cms.server.packages('cms').agentChats;

        // Not on the runner (kept off it): installed in the same step, then started.
        chats.refusals.push('no-package');
        const started = await agentChats.start('acme', { id: 'a1b2c3d4', agent: 'designer', repo: 'acme/shop', project: 'shop' } as never);
        expect(started).toEqual({ id: 'a1b2c3d4', runnerId: entry.id });
        expect(chats.calls.map((call) => call.op)).toEqual(['start', 'start']);
        expect(chats.calls[1]).toMatchObject({ url: 'https://runner.test', key: 'rk_tenant_acme_1', headers: { 'x-runner-app': 'cms', 'x-runner-project': 'shop' }, input: { agent: 'cms/designer', repo: 'acme/shop' } });
        expect(chats.calls[1].input).not.toHaveProperty('project');
        await expect(agentChats.start('acme', { id: 'bad', agent: 'designer' } as never)).rejects.toThrow('invalid chat id');
        await expect(agentChats.start('acme', { id: 'a1b2c3d4', agent: 'other' } as never)).rejects.toThrow('exists');

        // Its copy of what is on behind: given again, once.
        chats.refusals.push('not-active');
        await agentChats.start('acme', { id: 'e5f6a7b8', agent: 'cms/designer' } as never);
        expect(chats.calls.slice(-2).map((call) => call.op)).toEqual(['start', 'start']);

        const events: RunnerChatEvent[] = [];
        for await (const event of agentChats.send('acme', 'a1b2c3d4', { text: 'Design the triage', project: 'shop' })) events.push(event);
        expect(events.map((event) => event.type)).toEqual(['text', 'question']);
        expect(chats.calls.at(-1)).toMatchObject({ op: 'send', headers: { 'x-runner-project': 'shop' }, input: { text: 'Design the triage' } });
        expect((await agentChats.files('acme', 'a1b2c3d4')).files).toEqual([{ path: 'workflow.yaml', status: 'new', bytes: 4 }]);
        expect(await agentChats.file('acme', 'a1b2c3d4', 'workflow.yaml')).toMatchObject({ content: 'name' });
        expect(await agentChats.stop('acme', 'a1b2c3d4')).toBe(true);
        expect((await agentChats.list('acme')).map((item) => [item.id, item.agent, item.moved])).toEqual([['a1b2c3d4', 'cms/designer', false], ['e5f6a7b8', 'cms/designer', false]]);
        // Another organization does not reach it.
        await expect(agentChats.send('globex', 'a1b2c3d4', { text: 'x' })[Symbol.asyncIterator]().next()).rejects.toThrow('no-chat');

        expect(await agentChats.close('acme', 'a1b2c3d4')).toBe(true);
        expect((await agentChats.list('acme')).length).toBe(2);
        await agentChats.close('acme', 'a1b2c3d4', { forget: true });
        expect(chats.calls.at(-1)).toMatchObject({ op: 'close', input: { forget: true } });
        expect((await agentChats.list('acme')).map((item) => item.id)).toEqual(['e5f6a7b8']);
        await expect(agentChats.files('acme', 'a1b2c3d4')).rejects.toThrow('no-chat');
        expect(cms.lines.some((line) => line.includes('agent chat started'))).toBe(true);
    });

    it('an agent of the sessions: said on its page, never an agent of the chats; the runner of before told to the app at a move', async () => {
        const one = fakeRunner();
        const two = fakeRunner();
        const both = { ...one, connection: ((url: string, key?: string) => (url.includes('two') ? two : one).connection(url, key as never)) as typeof one.connection };
        const chats = fakeChats();
        const moved: unknown[] = [];
        const cms = serverOf('cms', both, { packages: [designer()] }, memoryStores(), { tenantOwned: { runners: true }, connectAgentChats: chats.connect, onAgentChatsMoved: async (item) => { moved.push(item); } });
        const ids: Record<string, string> = {};
        for (const name of ['one', 'two']) {
            ids[name] = (await cms.call(cms.platform, 'POST', '/runners', { url: `https://${name}.test`, code: 'Y' })).json.runner.id;
            await cms.stores.records.put('agentico_runners', { ...(await cms.stores.records.get<{ id: string }>('agentico_runners', ids[name]))!, owners: ['acme'] });
        }
        await cms.server.fleet('cms').assign('acme', ids.one);
        const view = (await cms.call(cms.admin, 'GET', '/packages')).json.packages.find((item: any) => item.name === 'cms/designer');
        expect(view).toMatchObject({ kind: 'agent', chat: false, session: true });

        const agentChats = cms.server.packages('cms').agentChats;
        await agentChats.start('acme', { id: 'a1b2c3d4', agent: 'designer' } as never);
        expect(moved).toEqual([]);
        expect((await cms.call(cms.admin, 'PUT', '/organization', { background: { runnerId: ids.two }, install: true })).status).toBe(200);
        expect(moved).toMatchObject([{ namespace: 'acme', from: ids.one, to: ids.two, chats: [{ id: 'a1b2c3d4', agent: 'cms/designer' }] }]);
        expect((await agentChats.list('acme'))[0]).toMatchObject({ id: 'a1b2c3d4', runnerId: ids.one, moved: true });
        // Its runner still answers for it (the app closes it there, with its work).
        expect((await agentChats.files('acme', 'a1b2c3d4')).files.length).toBe(1);
        expect(chats.calls.at(-1)).toMatchObject({ url: 'https://one.test' });
        await agentChats.close('acme', 'a1b2c3d4', { forget: true });
        expect(await agentChats.list('acme')).toEqual([]);
        // A new one opens on the runner of now.
        expect((await agentChats.start('acme', { id: 'b1b2c3d4', agent: 'designer' } as never)).runnerId).toBe(ids.two);
    });
});

describe('CR-095: the tools of runner 2.24 and the configuration of the projects', () => {
    /** A tool of the chats of a project: it writes on GitHub after the person approves, with the project and a card. */
    const openCr = (extra: Partial<Parameters<typeof defineToolPackage>[0]> = {}) => defineToolPackage({
        name: 'open_cr', version: '1.0.0', description: 'Opens a CR.', runtime: 'node24', command: ['node', 'bin/tool.mjs'],
        inputSchema: { type: 'object', properties: { title: { type: 'string' } } }, outputSchema: { type: 'object' },
        effect: 'write', network: ['api.github.com'], approval: 'person', connections: ['github', 'memory'], github: { issues: 'write' }, project: true, display: 'card',
        files: { 'bin/tool.mjs': '' }, ...extra,
    });

    it('declared and checked as the runner does, with its words; written in the manifest', () => {
        expect(checkPackage(openCr())).toEqual([]);
        const manifest = JSON.parse(String(packageFiles(openCr())[0]!.data));
        expect(manifest).toMatchObject({ approval: 'person', connections: ['github', 'memory'], github: { issues: 'write' }, project: true, display: 'card' });
        expect(JSON.parse(String(packageFiles(sitemap())[0]!.data))).not.toHaveProperty('approval');
        expect(checkPackage(openCr({ effect: 'read' }))).toEqual(['open_cr: approval is for a tool that writes (effect "write")']);
        expect(checkPackage(openCr({ network: [] }))).toEqual(['open_cr: a tool with connections needs network (the hosts it reaches)']);
        expect(checkPackage(openCr({ connections: ['memory'] }))).toEqual(['open_cr: github is for a tool with the connection github']);
        expect(checkPackage(openCr({ github: undefined }))).toEqual(['open_cr: a tool with the connection github needs github (the permissions of its token)']);
        expect(checkPackage(openCr({ github: { issues: 'admin' as never } }))).toEqual(['open_cr: github must name its permissions, each "read" or "write"']);
        expect(checkPackage(openCr({ connections: ['github', 'slack' as never] }))).toEqual(['open_cr: connections must be a list of github, memory']);
        expect(checkPackage(openCr({ approval: 'admin' as never, project: false as never, display: 'page' as never }))).toEqual(['open_cr: approval must be "person"', 'open_cr: project must be true', 'open_cr: display must be "card"']);
        expect(needsToolFields(openCr())).toBe(true);
        expect(needsToolFields(sitemap())).toBe(false);
        expect([versionAtLeast('2.24.0', '2.24.0'), versionAtLeast('2.30.1-rc.1', '2.24.0'), versionAtLeast('2.23.9', '2.24.0'), versionAtLeast('10.0.0', '2.24.0'), versionAtLeast('x', '2.24.0')]).toEqual([true, true, false, true, false]);
    });

    it('a runner before 2.24 does not get them: refused in the report, the others installed; one of 2.24 gets them', async () => {
        const runner = fakeRunner();
        const cms = serverOf('cms', runner, { packages: [sitemap(), openCr()] });
        await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        const report = (await cms.server.packages('cms').syncAll())[0]!;
        expect(report.refused).toEqual([{ name: 'cms/open_cr', problems: ['needs runner 2.24.0 (this one is 2.7.0)'] }]);
        expect(runner.packages.has('tool:cms/read_sitemap')).toBe(true);
        expect(runner.packages.has('tool:cms/open_cr')).toBe(false);

        runner.release2_24();
        const again = (await cms.server.packages('cms').syncAll())[0]!;
        expect(again.created).toEqual(['cms/open_cr']);
        expect(again.refused).toEqual([]);
        expect(runner.packages.get('tool:cms/open_cr')!.manifest).toMatchObject({ approval: 'person', connections: ['github', 'memory'], project: true });
    });

    it('the configuration of a project: on the runner of the organization, in its tenant; checked first; kept, and given again after a move', async () => {
        const main = fakeRunner();
        const next = fakeRunner();
        const both = { ...main, connection: ((url: string, key?: string) => (url.includes('runner2') ? next : main).connection(url, key as never)) as typeof main.connection };
        const cms = serverOf('cms', both, { packages: [sitemap()] });
        const { json: { runner: first } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner.test', code: 'Y' });
        const { json: { runner: second } } = await cms.call(cms.platform, 'POST', '/runners', { url: 'https://runner2.test', code: 'Z' });
        for (const { id } of [first, second]) await cms.stores.records.put('agentico_runners', { ...(await cms.stores.records.get<{ id: string }>('agentico_runners', id))!, owners: ['acme'] });
        await cms.server.fleet('cms').assign('acme', first.id);
        const projects = cms.server.packages('cms').projects;

        // A runner before 2.24: said, nothing kept.
        await expect(projects.set('acme', 'shop', { repository: 'acme/shop' })).rejects.toMatchObject({ code: 'conflict', message: 'runner-too-old' });
        expect(await cms.stores.records.list('agentico_project_configs')).toEqual([]);

        main.release2_24();
        next.release2_24();
        const config = { repository: 'acme/shop', branches: { main: 'main' }, deploy: { secret_name: 'DEPLOY_KEY' } };
        // A field named as a secret, a repository that is not one, too big: refused here, before the runner.
        await expect(projects.set('acme', 'shop', config)).rejects.toMatchObject({ code: 'invalid', extra: { problems: ['no secrets in the configuration of a project: /deploy/secret_name'] } });
        await expect(projects.set('acme', 'shop', { repository: 'shop' })).rejects.toMatchObject({ extra: { problems: ['repository must be owner/name'] } });
        await expect(projects.set('acme', 'shop', { notes: 'x'.repeat(70_000) })).rejects.toMatchObject({ extra: { problems: ['at most 64 KB'] } });
        await expect(projects.set('acme', '../shop', { repository: 'acme/shop' })).rejects.toMatchObject({ code: 'invalid', message: 'invalid project' });
        expect(main.projects.size).toBe(0);

        const good = { repository: 'acme/shop', branches: { main: 'main' }, deploy: { variable: 'DEPLOY' } };
        expect(await projects.set('acme', 'shop', good)).toEqual(good);
        expect(main.projects.get('acme/shop')).toEqual(good);
        expect(await projects.get('acme', 'shop')).toEqual(good);
        expect(await projects.get('acme', 'blog')).toBeNull();
        // Never on the log: the name of the project only.
        expect(cms.lines.join('\n')).not.toContain('DEPLOY');
        expect(cms.lines.some((line) => line.includes('project config given') && line.includes('"project":"shop"'))).toBe(true);

        // The organization moves: its configurations go to its runner of now.
        expect((await cms.call(cms.admin, 'PUT', '/organization', { background: { runnerId: second.id } })).status).toBe(200);
        expect(next.projects.get('acme/shop')).toEqual(good);

        expect(await projects.remove('acme', 'shop')).toBe(true);
        expect(next.projects.has('acme/shop')).toBe(false);
        expect(await cms.stores.records.list('agentico_project_configs')).toEqual([]);
        expect(checkProjectConfig([])).toEqual(['an object']);
    });
});
