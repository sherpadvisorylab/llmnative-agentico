// CR-025: the runners of an app (from the fleet of the CMS, docs/31-runners.md there). The platform key of each
// runner and the key of each namespace on its runner live only in the secrets; documents hold names, addresses and
// state. CR-031: with the names of the organization the platform key is paired for the app (runner 2.0) and the
// tenant is the organization, shared with the other apps of the suite; before, it was paired with the project and
// owned `<project>` and `<project>-…` (runner 1.2).
import { RunnerClient, RunnerError, type RunnerActivePackages, type RunnerConnectionName, type RunnerConnectionView, type RunnerKey, type RunnerLimits, type RunnerLimitsPatch, type RunnerPackage, type RunnerPackageKind, type RunnerPairingPoll, type RunnerPairingRequest, type RunnerPermission, type RunnerProjectConfig, type RunnerRun, type RunnerRunEvent, type RunnerRunRecord, type RunnerRunRequest, type RunnerStatus, type RunnerTenant, type RunnerToolConfigView, type RunnerWorkflowLaunch, type RunnerWorkflowRules, type RunnerWorkflowRulesPatch, type RunnerWorkflowTriggerView, type RunnerWorkflowView } from '@llmnative/runner/client';
import { checkCoolify, CoolifyError, installOverSsh, updateOnCoolify, type InstallProgress, type SshTarget } from '@llmnative/runner/setup';
import type { AgenticoRecords, AgenticoSecrets } from './ports';

export const RUNNERS = 'agentico_runners';
export const PAIRINGS = 'agentico_runner_pairings';
export const NAMESPACES = 'agentico_namespaces';
export const RUNNER_CHATS = 'agentico_runner_chats';
export const INSTALLS = 'agentico_runner_installs';

export interface RunnerRecord {
    id: string;
    name: string;
    url: string;
    /** The id of the platform key on the runner, to revoke it when the runner is removed. */
    keyId?: string;
    hostFingerprint?: string;
    /**
     * CR-028: the namespaces that administer it (a tenant's own runner; several: shared). None: a runner of the
     * project, administered by the platform, that any namespace may be put on.
     */
    owners?: string[];
    /** CR-034 (runner 2.6): the resource of Coolify that runs it, to update it through Coolify (the token is a secret). */
    coolify?: RunnerCoolify;
    createdAt: number;
    updatedAt: number;
}

/** CR-034: a runner on Coolify — the panel, the resource, and the update asked last (Coolify keeps no outcome). */
export interface RunnerCoolify {
    url: string;
    serviceUuid: string;
    name?: string;
    update?: { from: string; to: string; at: string };
}

/** What the pages see of a runner: never its key, nor the token of its Coolify. */
export type RunnerEntry = { id: string; name: string; url: string; owners?: string[]; coolify?: { url: string; serviceUuid: string; name?: string } };

/** Who looks at the runners: the platform (all of them), or the admin of a namespace (its own). */
export type RunnerViewer = { platform: true } | { platform: false; namespace: string };

/** Whether a viewer administers a runner. */
export const administersRunner = (viewer: RunnerViewer, record: Pick<RunnerRecord, 'owners'>) => viewer.platform || !!record.owners?.includes(viewer.namespace);

/** Whether a namespace may work on a runner: one of the project, or one it owns. */
export const usableBy = (namespace: string, record: Pick<RunnerRecord, 'owners'>) => !record.owners?.length || record.owners.includes(namespace);

/** Which runner and memory a namespace uses. */
export interface NamespaceRecord {
    id: string;
    runnerId?: string;
    /** The id of the key of the namespace on its runner. */
    runnerKeyId?: string;
    memoryId?: string;
    /**
     * CR-047: the keys of the namespace on other runners (by runner id: the id of the key there), made when one of its
     * projects is put on a runner that is not the one of the namespace. Revoked when that runner goes.
     */
    keys?: Record<string, string>;
    /** CR-030: per subscription of the runner (claude-code, opencode-go…), the model its chats start with and how much it reasons. */
    defaults?: Record<string, RunnerDefault>;
    /** The subagents the chat of the organization does not offer (its admin turns them off for everyone in it). */
    chatAgentsOff?: string[];
    /** CR-042: the model and effort of the Cloud of the organization, for the chat and the agents whose model is not there. */
    cloudDefault?: RunnerDefault;
    /** CR-074: where the chats go — a runner, or `cloud`; none: the runner of the background work (`runnerId`). */
    chatWhere?: string;
    /** CR-074: the model (`<provider>::<model>` on a runner, the id of the catalog on the Cloud) and effort of the chats. */
    chatDefault?: RunnerDefault;
    /** CR-074: the projects that had chosen another place (CR-047), said to the admin until they save. */
    placesLeft?: Array<{ project: string; where: string }>;
}

/** How the chats of a namespace use a subscription of its runner (CR-030). */
export interface RunnerDefault {
    model?: string;
    reasoning?: 'low' | 'medium' | 'high' | 'max';
}

interface PairingRecord { id: string; name: string; url: string; startedBy: string; expiresAt: string; owner?: string }
interface ChatRecord { id: string; runnerId: string }
export interface InstallRecord { id: string; status: 'running' | 'done' | 'error'; lines: string[]; runnerId?: string; error?: string; startedBy: string }

/** The part of RunnerClient the fleet uses (a fake one in the tests). */
export interface RunnerConnection {
    pair(code: string, name?: string, scope?: string | { app?: string; project?: string }): Promise<{ key: string; record: RunnerKey; version: string }>;
    requestPairing(name: string, scope?: string | { app?: string; project?: string }): Promise<RunnerPairingRequest>;
    pollPairing(request: string): Promise<RunnerPairingPoll>;
    platform: {
        status(): Promise<RunnerStatus>;
        tenants(): Promise<RunnerTenant[]>;
        createTenant(id: string, options?: { name?: string; key?: boolean; keyPermissions?: RunnerPermission[] }): Promise<{ tenant: RunnerTenant; key?: string; keyRecord?: RunnerKey }>;
        createKey(tenant: string, input?: { name?: string; permissions?: RunnerPermission[] }): Promise<{ key: string; record: RunnerKey }>;
        revokeKey(tenant: string, id: string): Promise<boolean>;
        revokePlatformKey(id: string): Promise<boolean>;
        /** CR-034 (runner 2.5): the runner updates itself; absent on a client before 2.5. */
        update?(version: string): Promise<RunnerSelfUpdate>;
        updateState?(): Promise<RunnerSelfUpdate | null>;
        /** #44 (runner 2.14): the limits of the machine (workers, memory and cores of each); absent on a client before 2.14. */
        limits?(): Promise<RunnerLimits>;
        setLimits?(patch: RunnerLimitsPatch): Promise<RunnerLimits>;
    };
    // CR-054 (runner 2.7): the packages — with the platform key of the app (register, remove, the catalog), and with
    // the key of a namespace (what it switched on, the configuration of a tool, a run). Absent on a client before 2.7.
    packages?(): Promise<RunnerPackage[]>;
    registerPackage?(kind: RunnerPackageKind, name: string, archive: Uint8Array, digest?: string): Promise<{ result: 'created' | 'replaced' | 'unchanged'; package: RunnerPackage }>;
    removePackage?(kind: RunnerPackageKind, name: string): Promise<boolean>;
    removeAllPackages?(): Promise<Array<{ kind: RunnerPackageKind; name: string }>>;
    /** CR-093 (runner 2.23): the copy of a package for the tenant of the client (`as({ tenant })`). */
    registerTenantPackage?(kind: RunnerPackageKind, name: string, archive: Uint8Array, digest?: string): Promise<{ result: 'created' | 'replaced' | 'unchanged'; package: RunnerPackage }>;
    removeTenantPackage?(kind: RunnerPackageKind, name: string): Promise<boolean>;
    /** CR-093: the same connection for a tenant (the key of the platform with `X-Runner-Tenant`). */
    as?(scope: { tenant?: string; user?: string }): RunnerConnection;
    tenantPackages?(): Promise<RunnerActivePackages>;
    /** CR-095 (runner 2.24): the configuration of a project of the tenant of the key, as the app pushed it. */
    project?(project: string): Promise<RunnerProjectConfig>;
    setProject?(project: string, config: RunnerProjectConfig): Promise<RunnerProjectConfig>;
    removeProject?(project: string): Promise<boolean>;
    setTenantPackages?(active: RunnerActivePackages): Promise<RunnerActivePackages>;
    toolConfig?(name: string): Promise<RunnerToolConfigView>;
    setToolConfig?(name: string, values: Record<string, string | null>): Promise<RunnerToolConfigView>;
    run?(request: RunnerRunRequest, how?: { wait?: number; async?: boolean }): Promise<RunnerRun | { runId: string; status: 'queued' | 'running' }>;
    // CR-056 (runner 2.8): the runs in the background, their events, the writes they hold, the work areas. Absent before.
    getRun?(runId: string): Promise<RunnerRunRecord>;
    runEvents?(runId: string, after?: number, signal?: AbortSignal): AsyncIterable<RunnerRunEvent>;
    approveRun?(runId: string, writes?: { ids?: string[]; inputs?: Record<string, Record<string, unknown>> }): Promise<RunnerRunRecord>;
    rejectRun?(runId: string, writes?: { ids?: string[]; reason?: string }): Promise<RunnerRunRecord>;
    cancelRun?(runId: string): Promise<RunnerRunRecord>;
    deleteSession?(session: string): Promise<boolean>;
    // CR-057 (runner 2.9): the workflows — with the key of a namespace (its view, its times, its addresses, a run by
    // hand, an apply waiting, its configuration, its runs), and with the platform key (where the app hears of them).
    runs?(filter?: { status?: RunnerRunRecord['status']; since?: string; limit?: number; origin?: string }): Promise<RunnerRunRecord[]>;
    tenantWorkflow?(name: string): Promise<RunnerWorkflowView>;
    setWorkflowSchedules?(name: string, set: { timezone?: string | null; schedules?: Record<string, string | false | null> }): Promise<RunnerWorkflowTriggerView[]>;
    /** #44 (runner 2.15): the rules of a workflow for the tenant (runMinutes, failuresToError, maxPerGroup). */
    setWorkflowRules?(name: string, patch: RunnerWorkflowRulesPatch): Promise<RunnerWorkflowRules>;
    rotateWebhook?(name: string, trigger: string): Promise<RunnerWorkflowView>;
    decideApply?(name: string, runId: string, approved: boolean, reason?: string): Promise<RunnerWorkflowView>;
    runWorkflow?(name: string, event: Record<string, unknown>, trigger?: string): Promise<RunnerWorkflowLaunch>;
    workflowConfig?(name: string): Promise<RunnerToolConfigView>;
    setWorkflowConfig?(name: string, values: Record<string, string | null>): Promise<RunnerToolConfigView>;
    setNotify?(set: { url: string | null; secret?: string }): Promise<{ url: string | null; secret?: string }>;
    // CR-078 (runner 2.19): the connections of the tenant (its GitHub App, its memory) and the one address of its GitHub App.
    connection?(name: RunnerConnectionName): Promise<RunnerConnectionView>;
    setConnection?(name: RunnerConnectionName, values: Record<string, string | null>): Promise<RunnerConnectionView>;
    rotateConnectionWebhook?(): Promise<RunnerConnectionView>;
}

/** CR-034: an update of a runner by itself (runner 2.5): running, done, or failed with why (the previous version back). */
export type RunnerSelfUpdate = { status: 'running' | 'done' | 'failed'; from: string; to: string; at: string; error?: 'pull' | 'unhealthy' | 'start' | 'timeout' };

/** CR-034: how long a runner on Coolify has to answer with the new version before the update counts as failed. */
export const COOLIFY_UPDATE_TIMEOUT_MS = 15 * 60_000;

export type FleetErrorCode = 'invalid' | 'not-found' | 'conflict';

export class FleetError extends Error {
    readonly code: FleetErrorCode;

    constructor(code: FleetErrorCode, reason: string) {
        super(reason);
        this.name = 'FleetError';
        this.code = code;
    }
}

/** What the backend of the host does for the people of a namespace: always as one of them (act-as-user). */
export const NAMESPACE_KEY_PERMISSIONS: RunnerPermission[] = ['complete', 'chat', 'chat:tools', 'accounts', 'act-as-user'];
/**
 * The same plus the accounts of the namespace itself, for who administers it; CR-054 (runner 2.7): its packages
 * (what it switched on, the configuration of its tools) and their runs.
 */
export const ADMIN_KEY_PERMISSIONS: RunnerPermission[] = [...NAMESPACE_KEY_PERMISSIONS, 'accounts:tenant', 'packages:tenant', 'run'];

const platformSecret = (runnerId: string) => `runner/${runnerId}/platform`;
const pairingSecret = (pairingId: string) => `runner-pairing/${pairingId}`;
const namespaceSecret = (namespace: string, runnerId: string) => `namespace/${namespace}/runner/${runnerId}`;
const coolifySecret = (runnerId: string) => `runner/${runnerId}/coolify`;

/** The address of a panel of Coolify: https, without the path of its API. */
export function normalizeCoolifyUrl(value: string): string {
    let parsed: URL;
    try {
        parsed = new URL(value.trim().replace(/\/+$/, '').replace(/\/api\/v1$/, ''));
    } catch {
        throw new FleetError('invalid', 'INVALID_COOLIFY_URL');
    }
    if (parsed.protocol !== 'https:' || (parsed.pathname !== '/' && parsed.pathname !== '') || parsed.search || parsed.hash) throw new FleetError('invalid', 'INVALID_COOLIFY_URL');
    return parsed.origin;
}

export function normalizeRunnerUrl(value: string): string {
    let parsed: URL;
    try {
        parsed = new URL(value.trim().replace(/\/+$/, ''));
    } catch {
        throw new FleetError('invalid', 'INVALID_URL');
    }
    if (parsed.protocol !== 'https:' || parsed.pathname !== '/' || parsed.search || parsed.hash) throw new FleetError('invalid', 'INVALID_URL');
    return parsed.origin;
}

const entryOf = (record: RunnerRecord): RunnerEntry => ({
    id: record.id,
    name: record.name,
    url: record.url,
    ...(record.owners?.length ? { owners: [...record.owners] } : {}),
    ...(record.coolify ? { coolify: { url: record.coolify.url, serviceUuid: record.coolify.serviceUuid, ...(record.coolify.name ? { name: record.coolify.name } : {}) } } : {}),
});

/** CR-034: how the update of a runner on Coolify goes, from the version the runner answers with (null: it does not answer). */
/** #50 (runner 2.18): the release of a runner: of its image when it is built FROM llmnative-runner, else its own. */
export const releaseOf = (status: Pick<RunnerStatus, 'version' | 'image'>): string => status.image?.version ?? status.version;

function coolifyUpdateState(coolify: RunnerCoolify | undefined, version: string | null, at: number): RunnerSelfUpdate | null {
    const update = coolify?.update;
    if (!update) return null;
    if (version === update.to) return { status: 'done', ...update };
    if (at - Date.parse(update.at) > COOLIFY_UPDATE_TIMEOUT_MS) return { status: 'failed', ...update, error: 'timeout' };
    return { status: 'running', ...update };
}

/** A refusal of an update, as the runner gives one: the route answers 409 with its code. */
const refusal = (code: string) => Object.assign(new Error(code), { code });

export type FleetDeps = {
    /** The app (`crm`, `cms`, `playbook`); the project of the keys of the runner before CR-031. */
    project: string;
    /** CR-031: `organization` pairs for the app (the tenant is the organization), `legacy` with the project. */
    naming?: 'legacy' | 'organization';
    /** How the platform is named on the runner (its console shows it): e.g. the name of the host. */
    platformName: string;
    records: AgenticoRecords;
    secrets: AgenticoSecrets;
    connect?: (url: string, key?: string) => RunnerConnection;
    install?: typeof installOverSsh;
    /** CR-034: how the API of Coolify is called (the fetch of the server; a fake one in the tests). */
    coolifyFetch?: typeof fetch;
    newId?: () => string;
    now?: () => number;
    /** CR-054: a runner just connected (the packages of the app go to it). A failure is logged, the runner stays. */
    onConnected?: (runnerId: string) => Promise<void>;
    /** CR-054: a runner about to be disconnected, its platform key still valid (the packages of the app leave it). */
    onRemoving?: (runnerId: string, runner: RunnerConnection) => Promise<void>;
};

/** Where a request of a person goes. */
export type RunnerTarget = { runnerId: string; url: string; key: string };

export function createFleet(deps: FleetDeps) {
    const { project, records, secrets } = deps;
    /** How a platform key is paired: for the app (runner 2.0), or with the project (before CR-031). */
    const pairing = deps.naming === 'organization' ? { app: project } : project;
    const connect = deps.connect ?? ((url: string, key?: string) => new RunnerClient({ url, ...(key ? { key } : {}) }));
    const install = deps.install ?? installOverSsh;
    const newId = deps.newId ?? (() => crypto.randomUUID().replace(/-/g, '').slice(0, 12));
    const now = deps.now ?? Date.now;

    /** A runner (one the viewer administers, when a viewer is given: another's looks the same as none). */
    const runnerOf = async (id: string, viewer?: RunnerViewer) => {
        const record = await records.get<RunnerRecord>(RUNNERS, id);
        if (!record || (viewer && !administersRunner(viewer, record))) throw new FleetError('not-found', 'RUNNER_NOT_FOUND');
        return record;
    };
    const keyOf = async (name: string) => {
        const key = await secrets.get(name);
        if (!key) throw new FleetError('not-found', 'KEY_NOT_FOUND');
        return key;
    };
    const connectTo = async (record: RunnerRecord) => connect(record.url, await keyOf(platformSecret(record.id)));
    /** A key of the namespace on a runner (its tenant made there if missing), kept as a secret. */
    const makeKey = async (namespace: string, record: RunnerRecord, name?: string): Promise<{ key: string; keyId: string }> => {
        const runner = await connectTo(record);
        const present = (await runner.platform.tenants()).some((item) => item.id === namespace);
        let made: { key: string; keyId: string };
        if (present) {
            const created = await runner.platform.createKey(namespace, { name: deps.platformName, permissions: ADMIN_KEY_PERMISSIONS });
            made = { key: created.key, keyId: created.record.id };
        } else {
            const created = await runner.platform.createTenant(namespace, { ...(name ? { name } : {}), keyPermissions: ADMIN_KEY_PERMISSIONS }).catch((error: unknown) => {
                // CR-031: the organization is there, made by another app: the admin of the runner grants it.
                if (error instanceof RunnerError && error.code === 'needs-grant') throw new FleetError('conflict', 'NEEDS_GRANT');
                throw error;
            });
            if (!created.key || !created.keyRecord) throw new Error('the runner made the tenant without a key');
            made = { key: created.key, keyId: created.keyRecord.id };
        }
        await secrets.set(namespaceSecret(namespace, record.id), made.key);
        return made;
    };
    const newUrl = async (value: string) => {
        const url = normalizeRunnerUrl(value);
        if ((await records.list<RunnerRecord>(RUNNERS)).some((record) => record.url === url)) throw new FleetError('conflict', 'RUNNER_ALREADY_CONNECTED');
        return url;
    };
    const nameOf = (url: string, name?: string) => String(name ?? '').trim() || new URL(url).hostname;
    const keep = async (input: { name: string; url: string; key: string; keyId?: string; hostFingerprint?: string; owner?: string }): Promise<RunnerEntry> => {
        const id = newId();
        const at = now();
        await secrets.set(platformSecret(id), input.key);
        const record: RunnerRecord = {
            id,
            name: input.name,
            url: input.url,
            ...(input.owner ? { owners: [input.owner] } : {}),
            ...(input.keyId ? { keyId: input.keyId } : {}),
            ...(input.hostFingerprint ? { hostFingerprint: input.hostFingerprint } : {}),
            createdAt: at,
            updatedAt: at,
        };
        await records.put(RUNNERS, record);
        if (deps.onConnected) await deps.onConnected(id).catch(() => undefined);
        return entryOf(record);
    };
    const namespaceRecord = async (namespace: string) => (await records.get<NamespaceRecord>(NAMESPACES, namespace)) ?? { id: namespace };

    const fleet = {
        /** The runners a viewer administers (all of them without a viewer). */
        async list(viewer?: RunnerViewer): Promise<RunnerEntry[]> {
            return (await records.list<RunnerRecord>(RUNNERS)).filter((record) => !viewer || administersRunner(viewer, record)).map(entryOf).sort((a, b) => a.name.localeCompare(b.name));
        },

        /** Whether a namespace has a runner to work on: the one it is put on, or one it owns (CR-043: no default of the project). */
        async hasRunnerFor(namespace: string, runnerId?: string): Promise<boolean> {
            const current = await namespaceRecord(namespace);
            const runners = await records.list<RunnerRecord>(RUNNERS);
            // CR-047: the runner a project is put on, when the namespace may use it.
            if (runnerId && runners.some((record) => record.id === runnerId && usableBy(namespace, record))) return true;
            return runners.some((record) => record.id === current.runnerId && usableBy(namespace, record)) || runners.some((record) => !!record.owners?.includes(namespace));
        },

        /** A namespace becomes an owner of a runner (shared), or stops being one. */
        async share(id: string, namespace: string): Promise<void> {
            const record = await runnerOf(id);
            if (!record.owners?.includes(namespace)) await records.put<RunnerRecord>(RUNNERS, { ...record, owners: [...(record.owners ?? []), namespace], updatedAt: now() });
        },
        async unshare(id: string, namespace: string): Promise<void> {
            const record = await runnerOf(id);
            if (record.owners?.includes(namespace)) await records.put<RunnerRecord>(RUNNERS, { ...record, owners: record.owners.filter((owner) => owner !== namespace), updatedAt: now() });
        },

        /** Connects a runner with a pairing code (the key it gives, of this project, stays here). */
        async add(input: { name?: string; url: string; code?: string; key?: string }, extra: { hostFingerprint?: string } = {}, owner?: string): Promise<RunnerEntry> {
            const url = await newUrl(String(input.url ?? ''));
            const name = nameOf(url, input.name);
            if (input.code) {
                const paired = await connect(url).pair(String(input.code).trim(), deps.platformName, pairing);
                return keep({ name, url, key: paired.key, keyId: paired.record.id, ...extra, ...(owner ? { owner } : {}) });
            }
            if (input.key) {
                const key = String(input.key).trim();
                await connect(url, key).platform.status();
                return keep({ name, url, key, ...extra, ...(owner ? { owner } : {}) });
            }
            throw new FleetError('invalid', 'CODE_OR_KEY_REQUIRED');
        },

        /** Asks a runner to connect (device flow, with the project): its admin approves in its console. */
        async startPairing(input: { name?: string; url: string }, startedBy: string, owner?: string): Promise<{ id: string; code: string; approveUrl: string; expiresAt: string }> {
            const url = await newUrl(String(input.url ?? ''));
            const made = await connect(url).requestPairing(deps.platformName, pairing);
            const id = newId();
            await secrets.set(pairingSecret(id), made.request);
            await records.put<PairingRecord>(PAIRINGS, { id, name: nameOf(url, input.name), url, startedBy, expiresAt: made.expiresAt, ...(owner ? { owner } : {}) });
            return { id, code: made.code, approveUrl: made.approveUrl, expiresAt: made.expiresAt };
        },

        /** How a request goes; approved, the runner is connected with the key it gave (once). */
        async pairingStatus(id: string, startedBy: string): Promise<{ status: 'pending' | 'denied' | 'expired' } | { status: 'approved'; runner: RunnerEntry }> {
            const pending = await records.get<PairingRecord>(PAIRINGS, id);
            const request = await secrets.get(pairingSecret(id));
            const end = async () => {
                await records.delete(PAIRINGS, id);
                await secrets.delete(pairingSecret(id));
            };
            if (!pending || pending.startedBy !== startedBy || !request) return { status: 'expired' };
            if (Date.parse(pending.expiresAt) <= now()) {
                await end();
                return { status: 'expired' };
            }
            const polled = await connect(pending.url).pollPairing(request);
            if (polled.status === 'pending') return { status: 'pending' };
            await end();
            if (polled.status !== 'approved') return { status: polled.status };
            return { status: 'approved', runner: await keep({ name: pending.name, url: pending.url, key: polled.key, keyId: polled.record.id, ...(pending.owner ? { owner: pending.owner } : {}) }) };
        },

        /** CR-042: whether this same runner answers at a new address (its platform key), without saving it. */
        async checkUrl(id: string, given: string, viewer?: RunnerViewer): Promise<{ url: string; version?: string }> {
            const record = await runnerOf(id, viewer);
            if (normalizeRunnerUrl(given) === record.url) return { url: record.url };
            const url = await newUrl(given);
            try {
                const status = await connect(url, await keyOf(platformSecret(record.id))).platform.status();
                return { url, ...(typeof (status as { version?: unknown })?.version === 'string' ? { version: (status as { version: string }).version } : {}) };
            } catch {
                throw new FleetError('conflict', 'RUNNER_UNREACHABLE');
            }
        },

        async update(id: string, patch: { name?: string; url?: string }, viewer?: RunnerViewer): Promise<void> {
            const record = await runnerOf(id, viewer);
            // CR-040: a new address of the same runner (a new domain, a proxy): kept only when a runner answers there to
            // the platform key of this one (it is the same runner, not another one).
            let url: string | undefined;
            if (typeof patch.url === 'string' && normalizeRunnerUrl(patch.url) !== record.url) {
                url = await newUrl(patch.url);
                try {
                    await connect(url, await keyOf(platformSecret(record.id))).platform.status();
                } catch {
                    throw new FleetError('conflict', 'RUNNER_UNREACHABLE');
                }
            }
            const next: RunnerRecord = { ...record, updatedAt: now() };
            // CR-045: a name never chosen (none, or the host of its address) follows the address; an empty one goes back to it.
            const follows = !record.name || record.name === new URL(record.url).hostname;
            if (url) {
                next.url = url;
                if (follows) next.name = new URL(url).hostname;
            }
            if (typeof patch.name === 'string') next.name = patch.name.trim().slice(0, 100) || new URL(next.url).hostname;
            await records.put(RUNNERS, next);
        },

        /** Only a runner no namespace uses: its people would lose their chats and subscriptions there. */
        /**
         * CR-044: disconnects a runner even with namespaces on it: they are left with no runner (their key there revoked,
         * their chats there forgotten) and get `no-runner` until another is given to them. One owner of a shared runner
         * leaves it to the others, its own namespace taken off it.
         */
        async remove(id: string, viewer?: RunnerViewer): Promise<void> {
            const record = await runnerOf(id, viewer);
            const release = async (namespace: NamespaceRecord) => {
                const keyId = namespace.runnerId === id ? namespace.runnerKeyId : namespace.keys?.[id];
                if (keyId) await connectTo(record).then((runner) => runner.platform.revokeKey(namespace.id, keyId)).catch(() => false);
                await secrets.delete(namespaceSecret(namespace.id, id));
                const { runnerId, runnerKeyId, keys, ...kept } = namespace;
                // CR-074: the chats that went there follow the background work again.
                const { chatWhere, chatDefault, ...others } = kept;
                const rest = chatWhere === id ? others : kept;
                // CR-047: a key made for a project put on this runner goes too.
                const { [id]: _gone, ...otherKeys } = keys ?? {};
                await records.put<NamespaceRecord>(NAMESPACES, {
                    ...rest,
                    ...(runnerId && runnerId !== id ? { runnerId, ...(runnerKeyId ? { runnerKeyId } : {}) } : {}),
                    ...(Object.keys(otherKeys).length ? { keys: otherKeys } : {}),
                });
            };
            const uses = (namespace: NamespaceRecord) => namespace.runnerId === id || namespace.chatWhere === id || !!namespace.keys?.[id];
            if (viewer && !viewer.platform && (record.owners?.length ?? 0) > 1) {
                const own = await namespaceRecord(viewer.namespace);
                if (uses(own)) await release(own);
                await fleet.unshare(id, viewer.namespace);
                return;
            }
            for (const namespace of await records.list<NamespaceRecord>(NAMESPACES)) if (uses(namespace)) await release(namespace);
            for (const chat of await records.list<ChatRecord>(RUNNER_CHATS)) if (chat.runnerId === id) await records.delete(RUNNER_CHATS, chat.id);
            if (deps.onRemoving) await connectTo(record).then((runner) => deps.onRemoving!(id, runner)).catch(() => undefined);
            if (record.keyId) await connectTo(record).then((runner) => runner.platform.revokePlatformKey(record.keyId!)).catch(() => false);
            await secrets.delete(platformSecret(id));
            await secrets.delete(coolifySecret(id));
            await records.delete(RUNNERS, id);
        },

        /** Its state; a runner on Coolify linked here is updatable, and its update is the one asked through Coolify. */
        async status(id: string, viewer?: RunnerViewer): Promise<RunnerStatus> {
            const record = await runnerOf(id, viewer);
            const status = await (await connectTo(record)).platform.status();
            if (!record.coolify) return status;
            const update = coolifyUpdateState(record.coolify, releaseOf(status), now());
            return { ...status, updatable: true, ...(update ? { update } : {}) } as RunnerStatus;
        },

        /**
         * CR-034: links a runner to the resource of Coolify that runs it (runner 2.6), checked with Coolify first. The
         * token stays a secret; without one, the one linked before is kept.
         */
        async linkCoolify(id: string, input: { url?: string; token?: string; serviceUuid?: string }, viewer?: RunnerViewer): Promise<RunnerEntry> {
            const record = await runnerOf(id, viewer);
            const url = normalizeCoolifyUrl(String(input.url ?? ''));
            const serviceUuid = String(input.serviceUuid ?? '').trim();
            if (!/^[A-Za-z0-9_-]{4,64}$/.test(serviceUuid)) throw new FleetError('invalid', 'INVALID_COOLIFY_SERVICE');
            const token = String(input.token ?? '').trim() || (record.coolify ? await secrets.get(coolifySecret(id)) : null);
            if (!token) throw new FleetError('invalid', 'COOLIFY_TOKEN_REQUIRED');
            let checked: Awaited<ReturnType<typeof checkCoolify>>;
            try {
                checked = await checkCoolify({ url, token, serviceUuid }, deps.coolifyFetch);
            } catch (failure) {
                if (failure instanceof CoolifyError) throw new FleetError('invalid', `COOLIFY_${failure.code.toUpperCase().replace('-', '_')}`);
                throw failure;
            }
            await secrets.set(coolifySecret(id), token);
            const next: RunnerRecord = { ...record, coolify: { url, serviceUuid, ...(checked.service.name ? { name: checked.service.name } : {}) }, updatedAt: now() };
            await records.put(RUNNERS, next);
            return entryOf(next);
        },

        /** CR-034: the runner is no longer updated through Coolify from here (its token is forgotten). */
        async unlinkCoolify(id: string, viewer?: RunnerViewer): Promise<void> {
            const record = await runnerOf(id, viewer);
            await secrets.delete(coolifySecret(id));
            const { coolify: _gone, ...rest } = record;
            await records.put<RunnerRecord>(RUNNERS, { ...rest, updatedAt: now() });
        },

        /**
         * CR-034: updates a runner to `version`: by itself (runner 2.5, refused by it when busy, the same…), or through
         * Coolify when it is linked to its resource (the variable of the version set, the resource deployed again).
         */
        async selfUpdate(id: string, version: string, viewer?: RunnerViewer): Promise<RunnerSelfUpdate> {
            const record = await runnerOf(id, viewer);
            const runner = await connectTo(record);
            if (record.coolify) {
                if (!/^\d+\.\d+\.\d+$/.test(version)) throw refusal('invalid');
                const current = await runner.platform.status();
                // #50: Coolify sets the version of llmnative-runner; a runner built FROM it is updated by who builds it.
                if (current.image) throw refusal('image-on-coolify');
                const from = current.version;
                if (from === version) throw refusal('same');
                if (coolifyUpdateState(record.coolify, from, now())?.status === 'running') throw refusal('running');
                try {
                    await updateOnCoolify({ url: record.coolify.url, token: await keyOf(coolifySecret(id)), serviceUuid: record.coolify.serviceUuid }, version, deps.coolifyFetch);
                } catch (failure) {
                    if (failure instanceof CoolifyError) throw refusal(`coolify-${failure.code}`);
                    throw failure;
                }
                const update = { from, to: version, at: new Date(now()).toISOString() };
                await records.put<RunnerRecord>(RUNNERS, { ...record, coolify: { ...record.coolify, update }, updatedAt: now() });
                return { status: 'running', ...update };
            }
            const platform = runner.platform as RunnerConnection['platform'];
            if (!platform.update) throw new FleetError('conflict', 'RUNNER_CANNOT_UPDATE');
            return platform.update(version);
        },

        /** CR-034: how the last update of a runner went (null: none asked yet); on Coolify, from the version it answers with. */
        async selfUpdateState(id: string, viewer?: RunnerViewer): Promise<RunnerSelfUpdate | null> {
            const record = await runnerOf(id, viewer);
            const runner = await connectTo(record);
            if (record.coolify) {
                const version = await runner.platform.status().then(releaseOf, () => null);
                return coolifyUpdateState(record.coolify, version, now());
            }
            const platform = runner.platform as RunnerConnection['platform'];
            return platform.updateState ? platform.updateState() : null;
        },

        /**
         * #44 (runner 2.14): the limits of the machine of a runner — the workers (the agents of the runs at once), the
         * memory and the cores of each — for whoever administers it (the platform, or the admin of an organization that
         * owns it, as its update). A runner before 2.14 answers 404: it is to be updated (RUNNER_TOO_OLD).
         */
        async limits(id: string, viewer?: RunnerViewer): Promise<RunnerLimits> {
            const platform = (await connectTo(await runnerOf(id, viewer))).platform as RunnerConnection['platform'];
            if (!platform.limits) throw new FleetError('conflict', 'RUNNER_TOO_OLD');
            return platform.limits().catch((failure: unknown) => {
                throw failure instanceof RunnerError && failure.status === 404 ? new FleetError('conflict', 'RUNNER_TOO_OLD') : failure;
            });
        },

        /** #44: sets them for the next agents (no restart); `null` goes back to the environment of the runner. */
        async setLimits(id: string, patch: RunnerLimitsPatch, viewer?: RunnerViewer): Promise<RunnerLimits> {
            const platform = (await connectTo(await runnerOf(id, viewer))).platform as RunnerConnection['platform'];
            if (!platform.setLimits) throw new FleetError('conflict', 'RUNNER_TOO_OLD');
            return platform.setLimits(patch).catch((failure: unknown) => {
                throw failure instanceof RunnerError && failure.status === 404 ? new FleetError('conflict', 'RUNNER_TOO_OLD') : failure;
            });
        },

        /**
         * Puts a namespace on a runner: the tenant there (made if missing) and a key of its own, kept as a secret.
         * Moving it, the key on the runner before is revoked unless `keepBefore` (chats still going there).
         */
        async assign(namespace: string, runnerId: string, options: { keepBefore?: boolean; name?: string } = {}): Promise<void> {
            const current = await namespaceRecord(namespace);
            const record = await runnerOf(runnerId);
            if (!usableBy(namespace, record)) throw new FleetError('not-found', 'RUNNER_NOT_FOUND');
            if (current.runnerId === runnerId && await secrets.get(namespaceSecret(namespace, runnerId))) return;
            // CR-047: a key made before for a project put on this runner becomes the key of the namespace there.
            const made = current.keys?.[runnerId] && await secrets.get(namespaceSecret(namespace, runnerId))
                ? { keyId: current.keys[runnerId] }
                : await makeKey(namespace, record, options.name);
            if (!options.keepBefore && current.runnerId && current.runnerId !== runnerId && current.runnerKeyId) {
                const before = await records.get<RunnerRecord>(RUNNERS, current.runnerId);
                if (before) await connectTo(before).then((old) => old.platform.revokeKey(namespace, current.runnerKeyId!)).catch(() => false);
                await secrets.delete(namespaceSecret(namespace, current.runnerId));
            }
            const { [runnerId]: _now, ...keys } = current.keys ?? {};
            const { keys: _keys, ...rest } = current;
            // CR-074: kept, the key on the runner before is known among the others (revoked when that runner goes).
            if (options.keepBefore && current.runnerId && current.runnerId !== runnerId && current.runnerKeyId) keys[current.runnerId] = current.runnerKeyId;
            await records.put<NamespaceRecord>(NAMESPACES, { ...rest, runnerId, runnerKeyId: made.keyId, ...(Object.keys(keys).length ? { keys } : {}) });
        },

        /**
         * Where a request of a person of a namespace goes. A chat going stays on the runner it started on; the others go
         * to the runner the namespace is put on. CR-043: no default runner of the project any more: a namespace put on
         * none works on its own runner (the first it owns), or nowhere (null: the caller answers `no-runner`).
         */
        async route(namespace: string, request: { newChat?: boolean; chat?: string; user?: string; runnerId?: string } = {}): Promise<RunnerTarget | null> {
            if (request.chat && request.user) {
                const started = await records.get<ChatRecord>(RUNNER_CHATS, `${namespace}_${request.user}_${request.chat}`);
                const record = started ? await records.get<RunnerRecord>(RUNNERS, started.runnerId) : null;
                const key = record ? await secrets.get(namespaceSecret(namespace, record.id)) : null;
                if (record && key) return { runnerId: record.id, url: record.url, key };
            }
            // Only the runners this namespace may work on: those of the project and its own, never another's.
            const runners = (await records.list<RunnerRecord>(RUNNERS)).filter((record) => usableBy(namespace, record));
            let current = await namespaceRecord(namespace);
            // CR-047: the runner a project is put on, when the namespace may use it (else the one of the namespace).
            const chosen = request.runnerId ? runners.find((record) => record.id === request.runnerId) : undefined;
            if (chosen && chosen.id !== current.runnerId) {
                let key = await secrets.get(namespaceSecret(namespace, chosen.id));
                if (!key) {
                    const made = await makeKey(namespace, chosen);
                    key = made.key;
                    current = await namespaceRecord(namespace);
                    await records.put<NamespaceRecord>(NAMESPACES, { ...current, keys: { ...(current.keys ?? {}), [chosen.id]: made.keyId } });
                }
                return { runnerId: chosen.id, url: chosen.url, key };
            }
            const using = current.runnerId ? runners.find((record) => record.id === current.runnerId) : undefined;
            if (!using) {
                const own = runners.find((record) => !!record.owners?.includes(namespace));
                if (!own) return null;
                await fleet.assign(namespace, own.id);
                current = await namespaceRecord(namespace);
            }
            const record = current.runnerId ? await records.get<RunnerRecord>(RUNNERS, current.runnerId) : null;
            const key = record ? await secrets.get(namespaceSecret(namespace, record.id)) : null;
            return record && key ? { runnerId: record.id, url: record.url, key } : null;
        },

        /** CR-054: the runners of the app, each with its platform key (the packages of the app go to all of them). */
        async platforms(): Promise<Array<{ runner: RunnerEntry; connection: RunnerConnection }>> {
            const all = await records.list<RunnerRecord>(RUNNERS);
            const out: Array<{ runner: RunnerEntry; connection: RunnerConnection }> = [];
            for (const record of all) {
                const key = await secrets.get(platformSecret(record.id));
                if (key) out.push({ runner: entryOf(record), connection: connect(record.url, key) });
            }
            return out;
        },

        /** CR-054: one runner with its platform key. */
        async platform(id: string): Promise<{ runner: RunnerEntry; connection: RunnerConnection }> {
            const record = await runnerOf(id);
            return { runner: entryOf(record), connection: await connectTo(record) };
        },

        /** CR-054: the runner of a namespace with the key of the namespace there (null: none). */
        async tenant(namespace: string, runnerId?: string): Promise<{ runner: RunnerEntry; connection: RunnerConnection } | null> {
            const target = await fleet.route(namespace, runnerId ? { runnerId } : {});
            if (!target) return null;
            const record = await records.get<RunnerRecord>(RUNNERS, target.runnerId);
            return record ? { runner: entryOf(record), connection: connect(target.url, target.key) } : null;
        },

        /**
         * CR-054: a new key of the namespace on a runner, with the permissions of now (a key made before runner 2.7 has
         * neither `packages:tenant` nor `run`); the one before revoked once the new one is kept.
         */
        async refreshKey(namespace: string, runnerId: string): Promise<void> {
            const record = await runnerOf(runnerId);
            const current = await namespaceRecord(namespace);
            const before = current.runnerId === runnerId ? current.runnerKeyId : current.keys?.[runnerId];
            const made = await makeKey(namespace, record);
            const next: NamespaceRecord = current.runnerId === runnerId
                ? { ...current, runnerKeyId: made.keyId }
                : { ...current, keys: { ...(current.keys ?? {}), [runnerId]: made.keyId } };
            await records.put<NamespaceRecord>(NAMESPACES, next);
            if (before) await connectTo(record).then((runner) => runner.platform.revokeKey(namespace, before)).catch(() => false);
        },

        /** A chat started: where, so that its next messages go there too. */
        async chatStarted(namespace: string, user: string, chat: string, runnerId: string) {
            await records.put<ChatRecord>(RUNNER_CHATS, { id: `${namespace}_${user}_${chat}`, runnerId });
        },
        async chatClosed(namespace: string, user: string, chat: string) {
            await records.delete(RUNNER_CHATS, `${namespace}_${user}_${chat}`);
        },

        /**
         * Installs a runner over SSH and connects it; the log goes to its document as it comes. The SSH access is used
         * for this connection only, never kept.
         */
        async install(input: { name?: string; domain: string; access: SshTarget; version?: string }, startedBy: string, onProgress?: (progress: InstallProgress) => void, owner?: string): Promise<{ installId: string; done: Promise<RunnerEntry> }> {
            if (!input.access?.host || !input.access.username || (!input.access.privateKey && !input.access.password)) throw new FleetError('invalid', 'SSH_ACCESS_REQUIRED');
            if (!String(input.domain ?? '').trim()) throw new FleetError('invalid', 'DOMAIN_REQUIRED');
            const installId = newId();
            const state: InstallRecord = { id: installId, status: 'running', lines: [], startedBy };
            await records.put(INSTALLS, state);
            let writing = Promise.resolve();
            const progress = (item: InstallProgress) => {
                onProgress?.(item);
                state.lines = [...state.lines, item.line].slice(-2000);
                writing = writing.then(() => records.put(INSTALLS, state)).catch(() => undefined);
            };
            const done = (async () => {
                try {
                    const installed = await install(input.access, { domain: input.domain, ...(input.version ? { version: input.version } : {}), onProgress: progress });
                    const runner = await fleet.add({ name: input.name, url: installed.url, code: installed.pairingCode }, { hostFingerprint: installed.hostFingerprint }, owner);
                    await writing;
                    await records.put<InstallRecord>(INSTALLS, { ...state, status: 'done', runnerId: runner.id });
                    return runner;
                } catch (error) {
                    await writing;
                    await records.put<InstallRecord>(INSTALLS, { ...state, status: 'error', error: error instanceof Error ? error.message : String(error) });
                    throw error;
                }
            })();
            done.catch(() => undefined);
            return { installId, done };
        },

        /** The log of an installation from a line on. */
        async installState(installId: string, startedBy: string, from = 0): Promise<{ status: InstallRecord['status']; lines: string[]; next: number; runnerId?: string; error?: string } | null> {
            const state = await records.get<InstallRecord>(INSTALLS, installId);
            if (!state || state.startedBy !== startedBy) return null;
            return { status: state.status, lines: state.lines.slice(from), next: state.lines.length, ...(state.runnerId ? { runnerId: state.runnerId } : {}), ...(state.error ? { error: state.error } : {}) };
        },
    };
    return fleet;
}

export type Fleet = ReturnType<typeof createFleet>;
