// CR-054: the packages of the app on its runners (runner 2.7, phase A1). The app declares its agents and tools with the
// interfaces of Agentico; here they become packages and go to every runner of the app — when one is connected, and
// once per start of the server (a deploy): only those changed, and those no longer declared are taken away. Disconnecting
// a runner takes all of them away. Every organization switches on the packages it wants (those of the app are on until
// it says otherwise); Agentico keeps its choices and gives the runner a copy, which the runner enforces. A package runs
// on the runner of the organization, and its outcome is an `AgentRun` like any other.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { RunnerClient, RunnerError, type RunnerProjectConfig, type RunnerAgentChatFile, type RunnerAgentChatFiles, type RunnerAgentChatOptions, type RunnerChatEvent, type RunnerChatModel, type RunnerPackage, type RunnerRun, type RunnerRunEvent, type RunnerRunRecord } from '@llmnative/runner/client';
import { isRunSettled, type AgentRun, type AgentRunRequest, type AgentRunStatus, type AgentWrite } from '../domain/agentRun';
import {
    activationKey, checkPackage, groupOf, needsToolFields, TOOL_FIELDS_RUNNER, versionAtLeast, identityOf, nameIn, GITHUB_ISSUES, GITHUB_ISSUES_AGENT, GITHUB_ISSUES_TRIGGERS, GITHUB_ISSUES_WEBHOOK, isActive, isGitHubIssues, MIGRATION_STEPS, PACKAGE_MAX_BYTES, toolLabel,
    type AppPackage, type GitHubIssuesConnection, type GitHubIssuesMigration, type GitHubIssuesPackage, type GitHubIssuesState, type MigrationStep, type PackageKind,
    type PackageSyncReport, type PackageView, type PackagesState, type WebhookFollowed, type WorkflowRulesPatch, type WorkflowState,
} from '../domain/runnerPackages';
import { neededBy, samePackage, uninstallPlan, withNeeds, type MissingPackages, type PackageInstalledOn, type PackageRef, type PackagesInstalled, type PackageUsers, type RunnerPackageItem, type RunnerPackagesState } from '../domain/runnerInstalled';
import { objectOf, runsOwn, switchedWorkflows, workflowsOff, type AppWorkflow, type AppWorkflows, type AppWorkflowView } from '../domain/appWorkflows';
import type { AgentActivity } from '../domain/agentActivity';
import { ACTIVITY, type AgentActivityLog } from './activity';
import { packPackage } from './packing';
import type { AgenticoRecords, AgenticoSecrets } from './ports';
import { NAMESPACES, type Fleet, type NamespaceRecord, type RunnerConnection, type RunnerViewer } from './runners';
import { runnerDefaultModel } from '../domain/projectModels';
import { CLOUD_PLACE } from '../domain/projectSettings';

/** The choices of an organization (id: its key), only those different from the default. */
export const PACKAGE_ACTIVATION = 'agentico_package_activation';
/** How the packages of the app last went to a runner (id: the runner). */
export const PACKAGE_SYNC = 'agentico_package_sync';
/** CR-084: the agent chats of the organizations (id: `<app>_<namespace>_<chat>`): on which runner, with which agent. */
export const AGENT_CHATS = 'agentico_agent_chats';
/**
 * CR-095: the configurations of the projects an app pushed to the runner of an organization (id:
 * `<app>_<namespace>_<project, base64url>`): written again on its runner when it moves. Never a secret.
 */
export const PROJECT_CONFIGS = 'agentico_project_configs';

/** CR-095: the configuration of a project as Agentico keeps it. */
export interface ProjectConfigRecord {
    id: string;
    app: string;
    namespace: string;
    project: string;
    config: RunnerProjectConfig;
    at: string;
}

/** CR-095: a project as the runner names it (a site, a repository). */
export const PROJECT_NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;
const REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
const SECRET_FIELD = /secret|token|password|private_?key|api_?key|credential/i;
const PROJECT_CONFIG_MAX_BYTES = 64 * 1024;

/** CR-095: what the runner would refuse in the configuration of a project, said before it goes (none: it goes). */
export function checkProjectConfig(config: unknown): string[] {
    if (!config || typeof config !== 'object' || Array.isArray(config)) return ['an object'];
    const problems: string[] = [];
    const given = config as RunnerProjectConfig;
    if (given.repository !== undefined && (typeof given.repository !== 'string' || !REPOSITORY.test(given.repository))) problems.push('repository must be owner/name');
    const secrets = (value: unknown, path = ''): string[] => {
        if (Array.isArray(value)) return value.flatMap((item, index) => secrets(item, `${path}/${index}`));
        if (!value || typeof value !== 'object') return [];
        return Object.entries(value as Record<string, unknown>).flatMap(([name, item]) => [...(SECRET_FIELD.test(name) ? [`${path}/${name}`] : []), ...secrets(item, `${path}/${name}`)]);
    };
    const found = secrets(given);
    if (found.length) problems.push(`no secrets in the configuration of a project: ${found.join(', ')}`);
    if (Buffer.byteLength(JSON.stringify(given), 'utf8') > PROJECT_CONFIG_MAX_BYTES) problems.push(`at most ${PROJECT_CONFIG_MAX_BYTES / 1024} KB`);
    return problems;
}

/** CR-084: an agent chat as Agentico keeps it: never what it says, never a secret. */
export interface AgentChatRecord {
    id: string;
    app: string;
    namespace: string;
    chat: string;
    runnerId: string;
    /** `<app>/<name>`. */
    agent: string;
    at: string;
}

/** CR-084: what the app gives to start an agent chat (the agent by its name in the app, or `<app>/<name>`). */
export type AgentChatStart = Omit<RunnerAgentChatOptions, 'agent'> & { id: string; agent: string; project?: string };
/** CR-084: a message of an agent chat. */
export type AgentChatMessage = { text: string; model?: RunnerChatModel; answers?: Record<string, string[][]>; attachments?: Array<{ name: string; mimeType: string; base64: string }>; project?: string; by?: AgentChatPerson };
/** CR-094: a person as the runner is told of them: who wrote a message, who decided a call (from the session, never the browser). */
export type AgentChatPerson = { id: string; name?: string };
/** CR-094: how a person decided a call of a tool waiting in an agent chat (runner 2.24). */
export type AgentChatDecision = { approved: boolean; by: AgentChatPerson; reason?: string; input?: Record<string, unknown> };
/** CR-084: the agent chats of an organization left on the runner it worked on before (told to the app, which closes them). */
export type AgentChatsMoved = { namespace: string; from: string; to?: string; chats: Array<{ id: string; agent: string; at: string }> };
/** CR-084: what Agentico asks of a runner for an agent chat (`RunnerClient.chats`; a fake in the tests). */
export type AgentChatClient = Pick<RunnerClient['chats'], 'start' | 'send' | 'stop' | 'close' | 'files' | 'file'> & Partial<Pick<RunnerClient['chats'], 'approve'>>;

/** CR-075: the packages of the app somebody took off a runner (id: the runner; `out` by `activationKey`): no sync brings them back. */
export const PACKAGE_CHOICES = 'agentico_runner_packages';
type RunnerChoices = { id: string; out: Record<string, { at: string; by?: string }> };

/** CR-076: the workflows of its app an organization switched off (id: its key). */
export const WORKFLOW_SWITCHES = 'agentico_workflow_switches';
type SwitchesRecord = { id: string; off: string[]; updatedAt?: string; updatedBy?: string };

type ActivationRecord = { id: string; choices: Record<string, boolean>; updatedAt?: string; updatedBy?: string };

/**
 * CR-078: the move of an organization to its workflows on GitHub issues (id: its key): `moved` once their switches are
 * their packages', the workflows that were on, and how the move went.
 */
export const GITHUB_ISSUES_MOVES = 'agentico_github_issues_moves';
/** CR-083: `seen`, the count of the events nobody took that the organization has seen ("Seen"), for all who see it. */
type MovesRecord = { id: string; moved?: boolean; wasOn?: string[]; migration?: GitHubIssuesMigration; seen?: { unrouted: number; at: string; by?: string } };

/** CR-056: the runs launched on a runner (id: the runId there), until their outcome is on the activity log. */
export const PACKAGE_RUNS = 'agentico_package_runs';

/** CR-059: the failed runs in a row of an object of a workflow (id: `<namespace>|<workflow>|<object>`), as the runner counts them. */
export const WORKFLOW_FAILURES = 'agentico_workflow_failures';

/** CR-057: until when the runs of the workflows of an organization on a runner were read (id: `<namespace>|<runner>`). */
export const WORKFLOW_SYNC = 'agentico_workflow_sync';
/** CR-081: the rows a read writes again at most. */
const REPAIR_BATCH = 20;
/** CR-057: the secret a runner signs its notifications to the app with. */
export const notifySecret = (app: string, runnerId: string) => `runner/${runnerId}/notify/${app}`;
/** CR-057: how old a notification may be (its timestamp), seconds. */
const NOTIFY_TOLERANCE_S = 300;
/** CR-057: how often the runs of the workflows of an organization are read again at most. */
const RESYNC_MS = 60_000;

/** CR-056: a run launched on a runner, as the server keeps it to follow it. */
export interface PackageLaunch {
    id: string;
    /** The app whose server launched it. */
    app: string;
    namespace: string;
    runnerId: string;
    kind: PackageKind;
    name: string;
    request: AgentRunRequest;
    /** Who launched it. */
    user?: string;
    activityId?: string;
    /** The work area on the runner (an agent `harness`). */
    session?: string;
    /** The chat it was launched from (its work areas go when it is archived). */
    chat?: string;
    background?: boolean;
    status: AgentRunStatus;
    at: string;
    /** The outcome is on the activity log. */
    settled?: boolean;
    /** Who decided on the writes it held (the review is closed with them once it is over). */
    decidedBy?: string;
    /** CR-057: a run of a workflow: which, its trigger, the object it works on, its step. */
    workflow?: { name: string; trigger: string; object?: string; step?: number };
    /** CR-057: its `apply` waits for a person (`rules.approveApply`). */
    awaitingApply?: boolean;
    /** CR-059: it failed: the failures in a row of its object, and how many the workflow takes before `onError`. */
    failures?: { count: number; of: number };
    /** CR-081: its state is not on its row of the activity log yet (the write failed): written at the next read. */
    rowPending?: boolean;
}

/** CR-056: what a stream of a run gives: an event of the runner as it is, then the outcome as Agentico says it. */
export type PackageRunStreamItem = { type: 'event'; event: RunnerRunEvent } | { type: 'run'; run: AgentRun };

/** CR-056: what the runner says once a run is over, or waits for a person. */
const ends = (status: string) => status !== 'queued' && status !== 'running';

export class PackagesError extends Error {
    readonly code: 'invalid' | 'not-found' | 'conflict' | 'no-runner';
    readonly extra?: Record<string, unknown>;

    constructor(code: PackagesError['code'], message: string, extra?: Record<string, unknown>) {
        super(message);
        this.name = 'PackagesError';
        this.code = code;
        this.extra = extra;
    }
}

/** `tenant` (CR-093): the organization whose copy it is, kept in its tenant on the runner (a workflow of that organization). */
type Packed = { pkg: AppPackage; fullName: string; archive: Uint8Array; digest: string; tenant?: string };

/** CR-093: a name as the runner has it — one with a group as it is, one alone of the app. */
const fullNameOf = nameIn;
/** CR-078: the organization a package on the runner is of (a workflow `github-issues`), none: of every one. */
const tenantOf = (item: RunnerPackage): string | undefined => {
    const tenant = (item.manifest as { tenant?: unknown }).tenant;
    return typeof tenant === 'string' ? tenant : undefined;
};
/** CR-078: whether who looks may see a package on the runner: one of an organization only that organization (and the platform). */
const seenBy = (item: RunnerPackage, viewer?: RunnerViewer | { namespace: string }): boolean => {
    const tenant = tenantOf(item);
    if (!tenant || !viewer) return true;
    if ('platform' in viewer && viewer.platform) return true;
    return 'namespace' in viewer && viewer.namespace === tenant;
};
/** CR-078: a connection of the runner as the pages show it (only its fields). */
const connectionView = (view: { name: string; fields: GitHubIssuesConnection['fields']; missing: string[]; complete: boolean }): GitHubIssuesConnection => ({
    name: view.name as GitHubIssuesConnection['name'], fields: view.fields.map(({ name, label, secret, required, given }) => ({ name, ...(label ? { label } : {}), secret, required, given })), missing: view.missing, complete: view.complete,
});
/** CR-078: a package of the runner itself (its agent of the workflows on GitHub issues): always there, in no catalog. */
const ofRunner = (ref: PackageRef) => ref.name.startsWith('runner/');
const sleep = (ms: number) => new Promise((done) => { setTimeout(done, ms).unref?.(); });

/** CR-059: what a workflow shows of `prepare` and of its rules of groups, failures and time. */
const workflowExtras = (hooks: { prepare?: string[] }, rules: { maxPerGroup?: number; failuresToError?: number; runMinutes?: number; maxChanges?: number; failuresToBlock?: number } | undefined): Pick<PackageView, 'prepares' | 'workflowRules'> => {
    const kept = {
        // CR-079: the rules of process of a workflow on GitHub issues, decided by the studio that made it.
        ...(rules?.maxChanges !== undefined ? { maxChanges: rules.maxChanges } : {}),
        ...(rules?.failuresToBlock !== undefined ? { failuresToBlock: rules.failuresToBlock } : {}),
        ...(rules?.maxPerGroup !== undefined ? { maxPerGroup: rules.maxPerGroup } : {}),
        ...(rules?.failuresToError !== undefined && rules.failuresToError > 1 ? { failuresToError: rules.failuresToError } : {}),
        ...(rules?.runMinutes !== undefined ? { runMinutes: rules.runMinutes } : {}),
    };
    return { ...(hooks.prepare?.length ? { prepares: true } : {}), ...(Object.keys(kept).length ? { workflowRules: kept } : {}) };
};
const noRunner = () => new PackagesError('no-runner', 'no-runner');
/** CR-075: how long a page waits for a runner that may be off. */
const READ_MS = 4000;
/** CR-057: a workflow is not run like an agent or a tool: it is started by its triggers (`launchWorkflow`). */
const runnable = (kind: PackageKind): 'agent' | 'tool' => {
    if (kind === 'workflow') throw new PackagesError('invalid', 'workflow-not-runnable');
    return kind;
};

export function createPackages(deps: {
    app: string;
    /** The packages the app declares, and what it could not make a package of (and why). */
    declared: () => { packages: AppPackage[]; skipped: Array<{ name: string; reason: string }> };
    fleet: Fleet;
    records: AgenticoRecords;
    activity?: AgentActivityLog | null;
    /** CR-057: where the secrets of the notifications of the runners are kept. */
    secrets?: AgenticoSecrets;
    /** CR-057: the address a runner notifies (`<publicUrl>/runner-events/<app>/<runner>`); none: its runs are only read again. */
    notifyUrl?: (runnerId: string) => string | undefined;
    /** CR-057: the organization of a namespace (the context of a run of a workflow, which has no person). */
    organizationOf?: (namespace: string) => string | undefined;
    /** CR-076: the workflows the app makes its engines run. */
    workflows?: AppWorkflows;
    /** CR-078: the app moves the source of the events of a workflow to a new address (`agents.onWebhookRotated`). */
    followWebhook?: (input: { namespace: string; workflow: string; trigger: string; url: string; by?: string }) => Promise<WebhookFollowed | undefined>;
    /** CR-078: how long the move waits for the runs of the engine of before, and how often it looks (ms). */
    migrationWait?: { maxMs: number; pollMs: number };
    /** CR-084: the agent chats of an organization left on its runner of before (`agents.onAgentChatsMoved`). */
    agentChatsMoved?: (moved: AgentChatsMoved) => Promise<void>;
    /** CR-084: the chats of a runner for an agent chat, with its key and labels; by default its `RunnerClient`. */
    agentChatClient?: (target: { url: string; key: string; headers: Record<string, string> }) => AgentChatClient;
    now?: () => Date;
    log?: (event: string, details?: Record<string, unknown>) => void;
}) {
    const { app, fleet, records } = deps;
    const now = deps.now ?? (() => new Date());
    const log = deps.log ?? (() => undefined);

    const toolLabels = new Map(deps.declared().packages.flatMap((pkg) => (pkg.kind === 'tool' && pkg.label ? [[identityOf(app, pkg), pkg.label] as const] : [])));
    // CR-084: the agents of the sessions of the app (the runner keeps only their `chat: false`).
    const sessionAgents = new Set(deps.declared().packages.flatMap((pkg) => (pkg.kind === 'agent' && pkg.session ? [identityOf(app, pkg)] : [])));
    // CR-093: the packages of the app have an identity of their own (`<group>/<name>`): "of the app" is what it declares,
    // or a name of before (`<app>/<name>`). The names of the workflows of the organizations join when they are packed.
    const ownNames = new Set(deps.declared().packages.map((pkg) => identityOf(app, pkg)));
    const isOwnName = (name: string) => name.startsWith(`${app}/`) || ownNames.has(name);
    /** CR-093: the name a runner is asked with: alone for `<app>/<name>` (every runner takes it), else the identity (2.23). */
    const askedAs = (name: string) => (name.startsWith(`${app}/`) ? name.slice(app.length + 1) : name);
    let packing: Promise<{ packed: Packed[]; skipped: Array<{ name: string; reason: string }> }> | null = null;
    /** The packages of the app with their archive and digest, made once. */
    const packed = () => {
        if (!packing) {
            packing = (async () => {
                const { packages, skipped } = deps.declared();
                const out: Packed[] = [];
                const refused = [...skipped];
                for (const pkg of packages) {
                    const problems = checkPackage(pkg);
                    if (problems.length) {
                        refused.push({ name: pkg.name, reason: problems.join('; ') });
                        continue;
                    }
                    const made = await packPackage(pkg);
                    // CR-084: as the runner refuses it (its skills may be large).
                    if (made.archive.byteLength > PACKAGE_MAX_BYTES) {
                        refused.push({ name: pkg.name, reason: `${pkg.name}: ${Math.round(PACKAGE_MAX_BYTES / 1024 / 1024)} MB at most packed (${(made.archive.byteLength / 1024 / 1024).toFixed(1)} MB)` });
                        continue;
                    }
                    out.push({ pkg, fullName: identityOf(app, pkg), ...made });
                }
                return { packed: out, skipped: refused };
            })();
        }
        return packing;
    };

    // CR-078: the packages of the workflows of each organization, packed again only when the app says them otherwise.
    const orgPacking = new Map<string, { key: string; packed: Packed[]; skipped: Array<{ name: string; reason: string }> }>();
    /** CR-078: the packages of the workflows of an organization, with its `tenant`; null when the app could not say them. */
    async function orgPacked(namespace: string): Promise<{ packed: Packed[]; skipped: Array<{ name: string; reason: string }> } | null> {
        if (!deps.workflows?.packages) return { packed: [], skipped: [] };
        let given: GitHubIssuesPackage[];
        try {
            given = await deps.workflows.packages(namespace);
        } catch (failure) {
            log('organization packages not read', { app, namespace, error: String(failure) });
            return null;
        }
        const key = JSON.stringify(given);
        const kept = orgPacking.get(namespace);
        if (kept?.key === key) return kept;
        const { packed: ofApp } = await packed();
        const out: Packed[] = [];
        const skipped: Array<{ name: string; reason: string }> = [];
        for (const pkg of given) {
            if (!pkg || !isGitHubIssues(pkg)) {
                skipped.push({ name: String((pkg as { name?: unknown } | undefined)?.name ?? '?'), reason: `not a workflow ${GITHUB_ISSUES}` });
                continue;
            }
            const problems = checkPackage(pkg);
            if (!problems.length && (ofApp.some((item) => item.pkg.name === pkg.name) || out.some((item) => item.pkg.name === pkg.name))) problems.push(`${pkg.name}: the name of another package of the app`);
            if (problems.length) {
                skipped.push({ name: identityOf(app, pkg), reason: problems.join('; ') });
                continue;
            }
            const own: GitHubIssuesPackage = { ...pkg, tenant: namespace };
            ownNames.add(identityOf(app, own));
            out.push({ pkg: own, fullName: identityOf(app, own), tenant: namespace, ...(await packPackage(own)) });
        }
        const made = { key, packed: out, skipped };
        orgPacking.set(namespace, made);
        return made;
    }
    /**
     * CR-078: what the app brings to a runner: its packages, and those of the organizations whose background work is
     * there. `unknown`: the organizations whose packages the app could not say (theirs on the runner stay as they are).
     */
    async function mineOn(runnerId: string): Promise<{ packed: Packed[]; skipped: Array<{ name: string; reason: string }>; unknown: Set<string> }> {
        const base = await packed();
        const out = [...base.packed];
        const skipped = [...base.skipped];
        const unknown = new Set<string>();
        if (!deps.workflows?.packages) return { packed: out, skipped, unknown };
        for (const namespace of await records.list<NamespaceRecord>(NAMESPACES)) {
            if (namespace.runnerId !== runnerId) continue;
            const own = await orgPacked(namespace.id);
            if (!own) {
                unknown.add(namespace.id);
                continue;
            }
            for (const item of own.packed) {
                if (out.some((one) => one.pkg.kind === item.pkg.kind && one.fullName === item.fullName)) skipped.push({ name: item.fullName, reason: 'the name of a package of another organization' });
                else out.push(item);
            }
            skipped.push(...own.skipped);
        }
        return { packed: out, skipped, unknown };
    }

    // CR-075: one change at a time on a runner: a sync under way never brings back what is being uninstalled.
    const turns = new Map<string, Promise<unknown>>();
    function inTurn<T>(runnerId: string, work: () => Promise<T>): Promise<T> {
        const turn = (turns.get(runnerId) ?? Promise.resolve()).then(work);
        turns.set(runnerId, turn.catch(() => undefined));
        return turn;
    }
    const refKey = (item: PackageRef) => activationKey(item.kind, item.name);
    const outOf = async (runnerId: string) => (await records.get<RunnerChoices>(PACKAGE_CHOICES, runnerId))?.out ?? {};
    const keepOut = (runnerId: string, out: RunnerChoices['out']) => (Object.keys(out).length
        ? records.put<RunnerChoices>(PACKAGE_CHOICES, { id: runnerId, out })
        : records.delete(PACKAGE_CHOICES, runnerId));

    /**
     * CR-075: the packages of the app kept off a runner. One a package that stays there needs now (a new version of it)
     * is wanted again: left out, it would break it.
     */
    async function keptOut(runnerId: string, mine: Packed[]): Promise<RunnerChoices['out']> {
        const out = await outOf(runnerId);
        if (!Object.keys(out).length) return out;
        const links = mine.map((item) => declaredView(item, {}));
        const needed = withNeeds(links.filter((item) => !out[refKey(item)]), links).filter((item) => out[refKey(item)]);
        if (!needed.length) return out;
        const next = Object.fromEntries(Object.entries(out).filter(([key]) => !needed.some((item) => refKey(item) === key)));
        await keepOut(runnerId, next);
        log('packages needed again', { app, runner: runnerId, packages: needed.map((item) => item.name) });
        return next;
    }

    const syncRunner = (runnerId: string, runner: RunnerConnection) => inTurn(runnerId, () => syncNow(runnerId, runner));

    /**
     * CR-093: a package of the app that changed its name (`formerly`, e.g. `<app>/<name>` → `<group>/<name>`): the choices
     * of the organizations, what is kept off the runners and the agent chats follow it to the new one, once (before the
     * first sync: the one of before, no longer declared, then leaves the runners).
     */
    async function followFormerNames(): Promise<void> {
        const renames = new Map<string, string>();
        for (const pkg of deps.declared().packages) {
            for (const before of pkg.formerly ?? []) renames.set(activationKey(pkg.kind, before), activationKey(pkg.kind, identityOf(app, pkg)));
        }
        if (!renames.size) return;
        const moved = <T>(given: Record<string, T>): Record<string, T> | null => {
            if (![...renames.keys()].some((from) => from in given)) return null;
            const next = { ...given };
            for (const [from, to] of renames) {
                if (!(from in next)) continue;
                if (!(to in next)) next[to] = next[from]!;
                delete next[from];
            }
            return next;
        };
        let changed = 0;
        for (const record of await records.list<ActivationRecord>(PACKAGE_ACTIVATION)) {
            const next = moved(record.choices ?? {});
            if (!next) continue;
            await records.put<ActivationRecord>(PACKAGE_ACTIVATION, { ...record, choices: next });
            changed += 1;
        }
        for (const record of await records.list<RunnerChoices>(PACKAGE_CHOICES)) {
            const next = moved(record.out);
            if (!next) continue;
            await records.put<RunnerChoices>(PACKAGE_CHOICES, { ...record, out: next });
            changed += 1;
        }
        const agents = new Map([...renames].filter(([from]) => from.startsWith('agent:')).map(([from, to]) => [from.slice('agent:'.length), to.slice('agent:'.length)]));
        for (const chat of await records.list<AgentChatRecord>(AGENT_CHATS)) {
            const to = agents.get(chat.agent);
            if (!to || chat.app !== app) continue;
            await records.put<AgentChatRecord>(AGENT_CHATS, { ...chat, agent: to });
            changed += 1;
        }
        if (changed) log('packages renamed', { app, renames: renames.size, records: changed });
    }

    /** CR-093: where a package is on a runner — common, or the copy of a tenant. */
    const placeOf = (item: { kind: PackageKind; name: string; tenant?: string }) => `${item.kind}:${item.name}@${item.tenant ?? ''}`;
    /** CR-093: the runners that keep the copies of the tenants (2.23); one before answers 404 and they stay common. */
    const tenantless = new WeakSet<RunnerConnection>();
    const tenantRegistry = (runner: RunnerConnection) => (!tenantless.has(runner) && runner.as ? runner : undefined);
    /**
     * CR-093: registers a package of the app on a runner: by its identity, and a workflow of an organization in its tenant
     * (runner 2.23; before, common with its `tenant`, as CR-078 made it). `tenant`: where it went.
     */
    async function registerOn(runner: RunnerConnection, item: Packed): Promise<{ result: 'created' | 'replaced' | 'unchanged'; tenant?: string }> {
        const scoped = item.tenant && tenantRegistry(runner) ? runner.as!({ tenant: item.tenant }) : undefined;
        if (scoped?.registerTenantPackage) {
            try {
                return { ...(await scoped.registerTenantPackage(item.pkg.kind, item.fullName, item.archive, item.digest)), tenant: item.tenant };
            } catch (failure) {
                if (!(failure instanceof RunnerError && failure.status === 404)) throw failure;
                tenantless.add(runner);
                log('runner keeps no copies of the tenants', { app });
            }
        }
        return runner.registerPackage!(item.pkg.kind, askedAs(item.fullName), item.archive, item.digest);
    }
    /** CR-093: takes the app off a package on a runner (the copy of a tenant with the key of the platform for it). */
    async function removeFrom(runner: RunnerConnection, item: { kind: PackageKind; name: string; tenant?: string }): Promise<void> {
        if (item.tenant && runner.as) {
            const scoped = runner.as({ tenant: item.tenant });
            if (scoped.removeTenantPackage) {
                await scoped.removeTenantPackage(item.kind, item.name);
                return;
            }
        }
        await runner.removePackage!(item.kind, askedAs(item.name));
    }

    /** Brings the packages of the app to one runner: only those changed; those no longer declared, or uninstalled there, go. */
    async function syncNow(runnerId: string, runner: RunnerConnection): Promise<PackageSyncReport> {
        const { packed: mine, skipped, unknown } = await mineOn(runnerId);
        const report: PackageSyncReport = { at: now().toISOString(), runner: runnerId, created: [], replaced: [], unchanged: [], removed: [], refused: [], skipped };
        try {
            if (!runner.packages || !runner.registerPackage || !runner.removePackage) throw new Error('runner-too-old');
            const all = await runner.packages();
            const there = all.filter((item) => item.owner === app);
            // CR-095: a tool with the fields of runner 2.24 would run without them on one before: not installed there.
            const tooOld = mine.some((item) => needsToolFields(item.pkg)) ? await olderThanToolFields(runner) : undefined;
            const out = await keptOut(runnerId, mine);
            const isOut = (kind: PackageKind, name: string) => !!out[activationKey(kind, name)];
            const left = mine.filter((item) => isOut(item.pkg.kind, item.fullName)).map((item) => item.fullName);
            if (left.length) report.uninstalled = left;
            // CR-093: where each package of the app is kept now — common, or in the tenant of its organization.
            const kept = new Set<string>();
            for (const item of mine) {
                if (isOut(item.pkg.kind, item.fullName)) continue;
                const tenant = item.tenant && tenantRegistry(runner) ? item.tenant : undefined;
                const present = there.find((pkg) => pkg.kind === item.pkg.kind && pkg.name === item.fullName && pkg.tenant === tenant);
                if (tooOld && needsToolFields(item.pkg)) {
                    report.refused.push({ name: item.fullName, problems: [tooOld] });
                    continue;
                }
                if (present?.digest === item.digest) {
                    kept.add(placeOf(present));
                    report.unchanged.push(item.fullName);
                    continue;
                }
                try {
                    const done = await registerOn(runner, item);
                    kept.add(placeOf({ kind: item.pkg.kind, name: item.fullName, ...(done.tenant ? { tenant: done.tenant } : {}) }));
                    (done.result === 'created' ? report.created : done.result === 'replaced' ? report.replaced : report.unchanged).push(item.fullName);
                } catch (failure) {
                    if (failure instanceof RunnerError && failure.status === 422) report.refused.push({ name: item.fullName, problems: failure.problems ?? [failure.code] });
                    else if (failure instanceof RunnerError && failure.code === 'newer-installed') {
                        // CR-093: another app installed a newer version: it stays, said, not tried again until the app changes it.
                        if (present) kept.add(placeOf(present));
                        (report.newer ??= []).push({ name: item.fullName, problems: failure.problems ?? [] });
                    } else throw failure;
                }
            }
            for (const pkg of there) {
                if (kept.has(placeOf(pkg))) continue;
                const uninstalled = isOut(pkg.kind, pkg.name);
                // CR-078: of an organization whose packages the app could not say now: kept as it is.
                const tenant = tenantOf(pkg);
                if (tenant && unknown.has(tenant)) continue;
                // Uninstalled while it could not be taken away: not if a package of another app came to need it meanwhile.
                if (uninstalled && neededBy(pkg, all.map((item) => viewOf(item, {}))).some((user) => !isOwnName(user.name))) continue;
                await removeFrom(runner, pkg);
                report.removed.push(pkg.name);
            }
        } catch (failure) {
            report.error = failure instanceof RunnerError ? failure.code : failure instanceof Error ? failure.message : 'failed';
        }
        await records.put(PACKAGE_SYNC, { id: runnerId, ...report });
        if (!report.error) await giveNotify(runnerId, runner).catch((failure: unknown) => log('runner notify not set', { app, runner: runnerId, error: String(failure) }));
        log('packages synced', { app, runner: runnerId, created: report.created.length, replaced: report.replaced.length, removed: report.removed.length, refused: report.refused.length, ...(report.error ? { error: report.error } : {}) });
        // What the organizations on it switched on, given again (a package new on the runner is on for them by default).
        if (!report.error) await pushAll(runnerId);
        return report;
    }

    /** CR-095: why a runner cannot take the tools of runner 2.24 (its release before it), or undefined when it can. */
    async function olderThanToolFields(runner: RunnerConnection): Promise<string | undefined> {
        const version = await runner.platform.status().then((status) => status.version, () => undefined);
        if (version && versionAtLeast(version, TOOL_FIELDS_RUNNER)) return undefined;
        return `needs runner ${TOOL_FIELDS_RUNNER}${version ? ` (this one is ${version})` : ''}`;
    }

    /** What every organization on a runner switched on, given to it again. */
    async function pushAll(runnerId: string) {
        for (const namespace of await records.list<NamespaceRecord>(NAMESPACES)) {
            if (namespace.runnerId === runnerId || namespace.keys?.[runnerId]) await push(namespace.id, runnerId).catch(() => undefined);
        }
    }

    // ── CR-075: what is installed on a runner ──

    /** The packages on a runner (of every app), or why they cannot be read. */
    async function packagesOn(runnerId: string): Promise<{ reach: 'ok'; runner: RunnerConnection; items: RunnerPackage[] } | { reach: 'unreachable' | 'too-old' }> {
        try {
            const { connection } = await fleet.platform(runnerId);
            if (!connection.packages || !connection.registerPackage || !connection.removePackage) return { reach: 'too-old' };
            return { reach: 'ok', runner: connection, items: await connection.packages() };
        } catch (failure) {
            return { reach: failure instanceof RunnerError && failure.status === 404 ? 'too-old' : 'unreachable' };
        }
    }
    /** The same, or the refusal to change anything there. */
    async function changeable(runnerId: string) {
        const read = await packagesOn(runnerId);
        if (read.reach !== 'ok') throw new PackagesError('conflict', read.reach === 'too-old' ? 'runner-too-old' : 'runner-unreachable');
        return read;
    }

    /** The organizations that have some packages on and work on the runner: a workflow only where the background work is. */
    async function usersOn(runnerId: string, refs: PackageRef[], viewer: RunnerViewer): Promise<PackageUsers> {
        const users: PackageUsers = { organizations: [], others: 0 };
        for (const namespace of await records.list<NamespaceRecord>(NAMESPACES)) {
            const background = namespace.runnerId === runnerId;
            if (!background && namespace.chatWhere !== runnerId) continue;
            const choices = await choicesOf(namespace.id);
            if (!refs.some((item) => (background || item.kind !== 'workflow') && isActive(item.kind, item.name, isOwnName, choices))) continue;
            if (viewer.platform || viewer.namespace === namespace.id) users.organizations.push(deps.organizationOf?.(namespace.id) ?? namespace.id);
            else users.others += 1;
        }
        users.organizations.sort();
        return users;
    }

    /** Installs packages of the app with what they need; `confirm` false: says what comes along, when something does. */
    async function installOn(runnerId: string, targets: PackageRef[], options: { confirm?: boolean; by?: string }): Promise<void> {
        const { packed: mine } = await mineOn(runnerId);
        const wanted = withNeeds(targets, mine.map((item) => declaredView(item, {}))).filter((ref) => !ofRunner(ref));
        const { runner, items } = await changeable(runnerId);
        const missing = wanted.filter((ref) => !items.some((item) => samePackage(item, ref)));
        // What is of another app only that app brings to the runner.
        const foreign = missing.filter((ref) => !isOwnName(ref.name));
        if (foreign.length) throw new PackagesError('conflict', 'needs-other-app', { packages: foreign.map((item) => item.name) });
        const along = missing.filter((ref) => !targets.some((target) => samePackage(target, ref)));
        if (along.length && !options.confirm) throw new PackagesError('conflict', 'needs-confirmation', { install: missing });
        // The choice first: what the runner does not take now comes with the next sync.
        const out = { ...(await outOf(runnerId)) };
        for (const ref of wanted) delete out[refKey(ref)];
        await keepOut(runnerId, out);
        for (const ref of wanted) {
            const item = mine.find((one) => one.pkg.kind === ref.kind && one.fullName === ref.name);
            if (!item) {
                if (missing.includes(ref)) throw new PackagesError('not-found', 'package not found');
                continue;
            }
            if (items.some((one) => samePackage(one, ref) && one.digest === item.digest)) continue;
            const tooOld = needsToolFields(item.pkg) ? await olderThanToolFields(runner) : undefined;
            if (tooOld) throw new PackagesError('conflict', 'refused', { package: item.fullName, problems: [tooOld] });
            await registerOn(runner, item).catch((failure: unknown) => {
                if (failure instanceof RunnerError && (failure.status === 422 || failure.code === 'newer-installed')) throw new PackagesError('conflict', 'refused', { package: item.fullName, problems: failure.problems ?? [failure.code] });
                throw failure;
            });
        }
        await pushAll(runnerId);
        log('packages installed', { app, runner: runnerId, packages: missing.map((item) => item.name), ...(options.by ? { by: options.by } : {}) });
    }

    let started: Promise<void> | null = null;
    const packages = {
        /** Brings the packages to every runner of the app. */
        syncAll(): Promise<PackageSyncReport[]> {
            const running = (async () => {
                const out: PackageSyncReport[] = [];
                for (const { runner, connection } of await fleet.platforms()) out.push(await syncRunner(runner.id, connection));
                return out;
            })();
            // A sync asked by hand counts as the one of this start.
            started = running.then(() => undefined, () => undefined);
            return running;
        },
        /** Once per start of the server (after a deploy): the runners get what changed. */
        ensureSynced(): Promise<void> {
            if (!started) started = followFormerNames().then(() => packages.syncAll()).then(() => undefined, (failure: unknown) => log('packages sync failed', { app, error: String(failure) }));
            return started;
        },
        /** A runner just connected. */
        async connected(runnerId: string): Promise<void> {
            const { connection } = await fleet.platform(runnerId);
            await syncRunner(runnerId, connection);
        },
        /**
         * A runner about to be disconnected: the app leaves every package it installed there. CR-093 (runner 2.23): one
         * another app uses stays for it; before 2.23 every package of the app goes.
         */
        async removing(runnerId: string, runner: RunnerConnection): Promise<void> {
            if (!runner.removeAllPackages) return;
            const removed = await runner.removeAllPackages().catch(() => []);
            await records.delete(PACKAGE_SYNC, runnerId);
            await records.delete(PACKAGE_CHOICES, runnerId);
            log('packages removed', { app, runner: runnerId, count: removed.length });
        },

        /** CR-075: what is installed on a runner, for its sheet (who asks administers it: checked by the route). */
        async runnerState(runnerId: string, viewer?: RunnerViewer): Promise<RunnerPackagesState> {
            const read = await packagesOn(runnerId);
            if (read.reach !== 'ok') return { reach: read.reach, packages: [] };
            const { packed: all } = await mineOn(runnerId);
            // CR-078: the workflows of an organization only for it.
            const mine = all.filter((item) => !viewer || viewer.platform || !isGitHubIssues(item.pkg) || item.pkg.tenant === viewer.namespace);
            const out = await outOf(runnerId);
            const sync = await records.get<PackageSyncReport & { id: string }>(PACKAGE_SYNC, runnerId);
            const refused = sync?.refused ?? [];
            // CR-093: one another app installed in a newer version is not behind: the app's older one never replaces it.
            const newer = new Set((sync?.newer ?? []).map((item) => item.name));
            const list: RunnerPackageItem[] = read.items.filter((item) => seenBy(item, viewer)).map((item) => {
                const { kind, name, owner, own, label, description, version, status, problem, installedBy } = viewOf(item, {});
                const declared = own ? mine.find((one) => one.pkg.kind === kind && one.fullName === name) : undefined;
                const outdated = !!declared && declared.digest !== item.digest && !newer.has(name);
                const why = problem ?? (outdated ? refused.find((one) => one.name === name)?.problems.join('; ') : undefined);
                // CR-079: the version the app has, said where the state is.
                return { kind, name, owner, own, label, description, version, state: status === 'broken' ? 'broken' : outdated ? 'outdated' : 'ready', ...(outdated ? { latest: declared!.pkg.version } : {}), ...(why ? { problem: why } : {}), ...(installedBy ? { installedBy } : {}) };
            });
            for (const item of mine) {
                const { kind, name, owner, label, description, version } = declaredView(item, {});
                if (list.some((one) => samePackage(one, { kind, name }))) continue;
                const why = refused.find((one) => one.name === name)?.problems.join('; ');
                const chosen = out[activationKey(kind, name)];
                list.push({ kind, name, owner, own: true, label, description, version, state: 'not-installed', ...(chosen ? { uninstalled: chosen } : why ? { problem: why } : {}) });
            }
            // CR-079: why one of the app cannot be uninstalled, said before the click: what needs it (by name; those of
            // an organization the viewer does not see only counted), who has it on.
            const views = read.items.map((item) => ({ item, view: viewOf(item, {}) }));
            const isOwn = (item: PackageRef) => isOwnName(item.name);
            for (const entry of list) {
                if (!entry.own || entry.state === 'not-installed') continue;
                const { remove, blockedBy } = uninstallPlan(entry, views.map((one) => one.view), isOwn);
                if (blockedBy.length) {
                    const seen = blockedBy.map((ref) => views.find((one) => samePackage(one.view, ref))).filter((one) => one && seenBy(one.item, viewer));
                    entry.blocked = { neededBy: seen.map((one) => one!.view.label), ...(blockedBy.length > seen.length ? { others: blockedBy.length - seen.length } : {}) };
                    continue;
                }
                const flows = await usersOn(runnerId, remove.filter((item) => item.kind === 'workflow'), viewer ?? { platform: true });
                if (flows.organizations.length || flows.others) entry.blocked = { on: flows };
            }
            list.sort((a, b) => Number(b.own) - Number(a.own) || a.name.localeCompare(b.name));
            return { reach: 'ok', packages: list };
        },

        /** CR-075: installs a package of the app on a runner, with what it needs (`needs-confirmation`, `install`: all that comes). */
        async install(runnerId: string, target: PackageRef, options: { confirm?: boolean; by?: string } = {}): Promise<void> {
            if (!isOwnName(target.name)) throw new PackagesError('conflict', 'not-own');
            const { packed: mine } = await mineOn(runnerId);
            if (!mine.some((item) => item.pkg.kind === target.kind && item.fullName === target.name)) throw new PackagesError('not-found', 'package not found');
            await inTurn(runnerId, () => installOn(runnerId, [target], options));
        },

        /**
         * CR-075: takes a package of the app off a runner, with what nothing else needs any more; it stays off until it is
         * installed again. Refused when another package needs it (`needed-by`, of any app) and for a workflow an organization
         * has on (`workflow-active`); else confirmed first (`needs-confirmation`: `uninstall`, and who has something of it on).
         */
        async uninstall(runnerId: string, target: PackageRef, viewer: RunnerViewer, options: { confirm?: boolean; by?: string } = {}): Promise<void> {
            if (!isOwnName(target.name)) throw new PackagesError('conflict', 'not-own');
            await inTurn(runnerId, async () => {
                const { runner, items } = await changeable(runnerId);
                if (!items.some((item) => samePackage(item, target))) throw new PackagesError('not-found', 'package not found');
                const own = (item: PackageRef) => isOwnName(item.name);
                const { remove, blockedBy } = uninstallPlan(target, items.map((item) => viewOf(item, {})), own);
                if (blockedBy.length) throw new PackagesError('conflict', 'needed-by', { packages: blockedBy });
                const flows = await usersOn(runnerId, remove.filter((item) => item.kind === 'workflow'), viewer);
                if (flows.organizations.length || flows.others) throw new PackagesError('conflict', 'workflow-active', { ...flows });
                if (!options.confirm) throw new PackagesError('conflict', 'needs-confirmation', { uninstall: remove, ...(await usersOn(runnerId, remove, viewer)) });
                // The choice first: what the runner does not give back now goes with the next sync.
                const at = now().toISOString();
                await keepOut(runnerId, { ...(await outOf(runnerId)), ...Object.fromEntries(remove.map((item) => [refKey(item), { at, ...(options.by ? { by: options.by } : {}) }])) });
                for (const item of remove) await removeFrom(runner, items.find((one) => samePackage(one, item)) ?? item);
                await pushAll(runnerId);
                log('packages uninstalled', { app, runner: runnerId, packages: remove.map((item) => item.name), ...(options.by ? { by: options.by } : {}) });
            });
        },

        /** CR-075: where each package is installed, among the runners given (those who asks may see). */
        async installedOn(runners: Array<{ id: string; name: string; manage: boolean }>, namespace?: string): Promise<PackagesInstalled> {
            const answer: PackagesInstalled = { installed: {}, unread: [] };
            const late = () => new Promise<{ reach: 'unreachable' }>((done) => { setTimeout(() => done({ reach: 'unreachable' }), READ_MS).unref?.(); });
            const reads = await Promise.all(runners.map(async (runner) => ({ runner, read: await Promise.race([packagesOn(runner.id), late()]) })));
            for (const { runner: { id, name, manage }, read } of reads) {
                if (read.reach !== 'ok') {
                    answer.unread.push(name);
                    continue;
                }
                for (const item of read.items) {
                    if (namespace && !seenBy(item, { namespace })) continue;
                    const on: PackageInstalledOn = { runner: { id, name }, version: item.version, manage };
                    (answer.installed[refKey(item)] ??= []).push(on);
                }
            }
            return answer;
        },

        /**
         * CR-075: what an organization uses that a runner does not have, when it is chosen for its background work (its
         * workflows — those on, and those it switched off to move — and its agents) or for its chats (the agents and the
         * tools of other apps a chat offers), with all they need.
         */
        async missingOn(namespace: string, runnerId: string, use: 'background' | 'chat'): Promise<MissingPackages['missing']> {
            const { items } = await changeable(runnerId);
            const { views } = await catalog(namespace);
            const choices = await choicesOf(namespace);
            const used = views.filter((item) => {
                if (item.kind === 'workflow') return use === 'background' && (item.active || refKey(item) in choices);
                if (item.kind === 'agent') return item.active && (use === 'background' || item.chat !== false);
                return use === 'chat' && item.active && !item.own;
            });
            return withNeeds(used, views).filter((ref) => !ofRunner(ref) && !items.some((item) => samePackage(item, ref))).map((ref) => ({
                ...ref, label: views.find((item) => samePackage(item, ref))?.label ?? ref.name, own: isOwnName(ref.name),
            }));
        },
        /** CR-075: installs what is missing (of the app) for the places just chosen. */
        async installMissing(namespace: string, runnerId: string, use: 'background' | 'chat', by?: string): Promise<void> {
            const missing = (await packages.missingOn(namespace, runnerId, use)).filter((item) => item.own);
            if (missing.length) await inTurn(runnerId, () => installOn(runnerId, missing, { confirm: true, ...(by ? { by } : {}) }));
        },

        /** What the pages show to an organization: the packages of the app and those of its runner, with what is on. */
        async state(namespace: string, editable: boolean): Promise<PackagesState> {
            const { views, runner } = await catalog(namespace);
            const sync = runner ? await records.get<PackageSyncReport & { id: string }>(PACKAGE_SYNC, runner.id) : null;
            const { id: _id, ...report } = sync ?? { id: '' };
            const workflows = await declaredWorkflows(namespace);
            const off = workflows ? await offWorkflows(namespace) : new Set<string>();
            const moved = await movedOf(namespace);
            const running = workflows?.flatMap((item): AppWorkflowView[] => {
                // CR-078: in its own package once its organization moved (or with no engine), else on its engine.
                const own = runsOwn(item, moved);
                const runner = own ? item.package : item.engine;
                if (!runner) return [];
                const engine = fullNameOf(app, runner);
                const on = views.some((view) => view.kind === 'workflow' && view.name === engine && view.active);
                return [{
                    id: item.id, name: item.name, ...(item.description ? { description: item.description } : {}), engine, agents: item.agents,
                    ...(item.orchestrator ? { orchestrator: item.orchestrator } : {}),
                    projects: item.projects.map(({ id, name }) => ({ id, name })),
                    active: own ? on : !off.has(item.id) && on,
                    ...(item.package ? { package: fullNameOf(app, item.package) } : {}),
                    ...(own && item.engine ? { before: fullNameOf(app, item.engine) } : {}),
                    ...(own ? { type: GITHUB_ISSUES } : item.package ? { moves: true } : {}),
                }];
            });
            return { packages: views, runner, editable, ...(sync ? { sync: report as PackageSyncReport } : {}), ...(running ? { workflows: running } : {}) };
        },

        /**
         * CR-076: switches a workflow the app declares on or off for an organization. The first on switches its engine on
         * (with its refusals and confirmations, as `setActive`), the last off switches it off; else the engine, which goes
         * on with the others, is told which are off. Nothing is kept of a switch the runner did not take.
         */
        async setWorkflow(namespace: string, id: string, active: boolean, options: { confirm?: boolean; by?: string } = {}): Promise<PackagesState> {
            const { workflow, siblings, moved } = await workflowOf(namespace, id);
            // CR-078: one in its own package: its switch is the package's.
            if (runsOwn(workflow, moved)) {
                const own = fullNameOf(app, workflow.package!);
                const { views } = await catalog(namespace);
                if (active && !views.some((view) => view.kind === 'workflow' && view.name === own && view.status === 'ready')) throw new PackagesError('conflict', 'not-installed', { packages: [own] });
                const next = await packages.setActive(namespace, 'workflow', own, active, options);
                log('workflow switched', { app, namespace, workflow: id, active, ...(options.by ? { by: options.by } : {}) });
                return next;
            }
            const engine = fullNameOf(app, workflow.engine!);
            const engineWasOn = isActive('workflow', engine, isOwnName, await choicesOf(namespace));
            if (!active && !engineWasOn) return packages.state(namespace, true);
            const before = await records.get<SwitchesRecord>(WORKFLOW_SWITCHES, namespace);
            const own = new Set(siblings.map((item) => item.id));
            const next = switchedWorkflows(siblings, new Set(before?.off ?? []), id, active, engineWasOn);
            const kept = [...(before?.off ?? []).filter((item) => !own.has(item)), ...next.off].sort();
            await records.put<SwitchesRecord>(WORKFLOW_SWITCHES, { id: namespace, off: kept, updatedAt: now().toISOString(), ...(options.by ? { updatedBy: options.by } : {}) });
            try {
                if (next.engineOn !== engineWasOn) await packages.setActive(namespace, 'workflow', engine, next.engineOn, options);
                else await withTenant(namespace, (runner) => giveOff(namespace, runner, [engine]));
            } catch (failure) {
                if (before) await records.put(WORKFLOW_SWITCHES, before);
                else await records.delete(WORKFLOW_SWITCHES, namespace);
                if (failure instanceof PackagesError) throw failure;
                log('workflow not switched', { app, namespace, workflow: id, error: String(failure) });
                throw new PackagesError('conflict', 'runner-unreachable');
            }
            log('workflow switched', { app, namespace, workflow: id, active, ...(options.by ? { by: options.by } : {}) });
            return packages.state(namespace, true);
        },

        /** CR-076: "Check now" of a workflow the app declares: its engine started by hand on the projects of this one only. */
        async checkWorkflow(namespace: string, id: string, options: { by?: string } = {}) {
            const { workflow, moved } = await workflowOf(namespace, id);
            const own = runsOwn(workflow, moved);
            const engine = fullNameOf(app, own ? workflow.package! : workflow.engine!);
            if ((!own && (await offWorkflows(namespace)).has(id)) || !isActive('workflow', engine, isOwnName, await choicesOf(namespace))) throw new PackagesError('conflict', 'not-active');
            const done: Awaited<ReturnType<typeof packages.launchWorkflow>> = { launched: [], skipped: [] };
            const events = workflow.projects.flatMap((project) => (project.event ? [project.event] : []));
            // CR-078: its own package sees only its repositories: once, on all of them.
            if (own && !events.length) events.push({});
            for (const event of events) {
                const part = await packages.launchWorkflow(namespace, engine, event, options);
                done.launched.push(...part.launched);
                done.skipped.push(...part.skipped);
            }
            return done;
        },

        /**
         * Switches a package on or off for an organization. Switching on an agent switches on its tools; a tool that asks
         * for a configuration needs it first; switching off a tool an active agent uses asks to confirm (`confirm`), then
         * switches the agent off too. CR-057: switching on a workflow switches on its agents and their tools, once confirmed;
         * switching off an agent or a tool an active workflow uses switches the workflow off too, once confirmed.
         */
        async setActive(namespace: string, kind: PackageKind, name: string, active: boolean, options: { confirm?: boolean; by?: string } = {}): Promise<PackagesState> {
            const { views } = await catalog(namespace);
            const view = views.find((item) => item.kind === kind && item.name === name);
            if (!view) throw new PackagesError('not-found', 'package not found');
            const before = await choicesOf(namespace);
            const choices = { ...before };
            const set = (itemKind: PackageKind, itemName: string, value: boolean) => {
                choices[activationKey(itemKind, itemName)] = value;
            };
            const find = (itemKind: PackageKind, itemName: string) => views.find((item) => item.kind === itemKind && item.name === itemName);
            // CR-075: a workflow whose packages were taken off the runner would be on here and never start there.
            if (active && kind === 'workflow') {
                const gone = withNeeds([view], views).filter((ref) => find(ref.kind, ref.name)?.uninstalled);
                if (gone.length) throw new PackagesError('conflict', 'not-installed', { packages: gone.map((item) => item.name) });
            }
            const missingConfig = (item: PackageView) => (item.config ?? []).filter((field) => field.required !== false && !field.given).map((field) => field.name);
            if (active) {
                if (missingConfig(view).length) throw new PackagesError('conflict', 'needs-config', { fields: missingConfig(view) });
                if (kind === 'workflow') {
                    // #45: a workflow runs agents with no model of their own on the default of the runner: none, no start.
                    const record = await records.get<NamespaceRecord>(NAMESPACES, namespace).catch(() => null);
                    if (!runnerDefaultModel(record?.defaults)) throw new PackagesError('conflict', 'runner-no-default');
                    // CR-078: the agent of the runner of a workflow on GitHub issues is in no catalog, and always there.
                    const agents = (view.agents ?? []).filter((agent) => !agent.startsWith('runner/'));
                    const tools = [...new Set([...(view.tools ?? []), ...agents.flatMap((agent) => find('agent', agent)?.tools ?? [])])];
                    const unset = tools.flatMap((tool) => { const item = find('tool', tool); return item ? missingConfig(item).map((field) => `${tool}: ${field}`) : []; });
                    if (unset.length) throw new PackagesError('conflict', 'needs-config', { fields: unset });
                    const off = [...agents.filter((agent) => !find('agent', agent)?.active), ...tools.filter((tool) => !find('tool', tool)?.active)];
                    // CR-059: a workflow that prepares the container of its agents (a token, variables) is confirmed too.
                    if ((off.length || view.prepares) && !options.confirm) throw new PackagesError('conflict', 'needs-confirmation', { switchOn: off, ...(view.prepares ? { prepares: true } : {}) });
                    for (const agent of agents) set('agent', agent, true);
                    for (const tool of tools) set('tool', tool, true);
                }
                set(kind, name, true);
                for (const tool of view.tools ?? []) set('tool', tool, true);
            } else {
                const users = kind === 'tool' ? views.filter((item) => item.kind === 'agent' && item.active && item.tools?.includes(name)) : [];
                const gone = new Set([name, ...users.map((item) => item.name)]);
                const flows = kind === 'workflow' ? [] : views.filter((item) => item.kind === 'workflow' && item.active && [...(item.agents ?? []), ...(item.tools ?? [])].some((used) => gone.has(used)));
                if ((users.length || flows.length) && !options.confirm) {
                    throw new PackagesError('conflict', 'needs-confirmation', { agents: users.map((item) => item.name), ...(flows.length ? { workflows: flows.map((item) => item.name) } : {}) });
                }
                set(kind, name, false);
                for (const user of users) set('agent', user.name, false);
                for (const flow of flows) set('workflow', flow.name, false);
            }
            const keep = (given: Record<string, boolean>) => records.put<ActivationRecord>(PACKAGE_ACTIVATION, { id: namespace, choices: given, updatedAt: now().toISOString(), ...(options.by ? { updatedBy: options.by } : {}) });
            await keep(choices);
            log('package switched', { app, namespace, kind, package: name, active, ...(options.by ? { by: options.by } : {}) });
            try {
                await push(namespace);
            } catch (failure) {
                // CR-057: the runner switches a workflow on only with all it needs: what it misses, and nothing changed.
                if (failure instanceof RunnerError && failure.code === 'workflow-incomplete') {
                    await keep(before);
                    await push(namespace).catch(() => undefined);
                    throw new PackagesError('conflict', 'workflow-incomplete', { problems: failure.problems ?? [] });
                }
                log('packages not given to the runner', { namespace, error: String(failure) });
            }
            return packages.state(namespace, true);
        },

        /** CR-074: the workflows an organization switched on (their settings and addresses are on its runner). */
        async activeWorkflows(namespace: string): Promise<string[]> {
            const prefix = activationKey('workflow', '');
            return Object.entries(await choicesOf(namespace)).filter(([key, on]) => on && key.startsWith(prefix)).map(([key]) => key.slice(prefix.length)).sort();
        },
        /** CR-074: what the organization switched on, given to the runners it was just put on. */
        async moved(namespace: string): Promise<void> {
            await push(namespace).catch((failure: unknown) => log('packages not given to the runner', { namespace, error: String(failure) }));
            // CR-095: the configurations of its projects, on its runner of now.
            await projectsAgain(namespace).catch((failure: unknown) => log('project configs not given to the runner', { app, namespace, error: String(failure) }));
            // CR-084: the agent chats left on the runner of before: the app closes them (with their work, when there is some).
            await agentChatsLeft(namespace).catch((failure: unknown) => log('agent chats moved not told', { namespace, error: String(failure) }));
        },

        /** The packages on every runner of the app (the page MCP chooses among them): none switched on here. */
        async everywhere(): Promise<PackageView[]> {
            const out = new Map<string, PackageView>();
            for (const { connection } of await fleet.platforms()) {
                if (!connection.packages) continue;
                for (const item of await connection.packages().catch(() => [])) if (!tenantOf(item)) out.set(`${item.kind}:${item.name}`, { ...viewOf(item, {}), active: false });
            }
            return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
        },

        /** Which values of a tool (CR-057: or of a workflow) the organization gave (never the values). */
        async toolConfig(namespace: string, name: string, kind: 'tool' | 'workflow' = 'tool') {
            return withTenant(namespace, (runner) => {
                const read = kind === 'workflow' ? runner.workflowConfig?.bind(runner) : runner.toolConfig?.bind(runner);
                if (!read) throw new PackagesError('conflict', 'runner-too-old');
                return read(name);
            });
        },
        /** Gives the runner the values of a tool (or of a workflow) for the organization: they stay there, never here. */
        async setToolConfig(namespace: string, name: string, values: Record<string, string | null>, kind: 'tool' | 'workflow' = 'tool') {
            const view = await withTenant(namespace, (runner) => {
                const write = kind === 'workflow' ? runner.setWorkflowConfig?.bind(runner) : runner.setToolConfig?.bind(runner);
                if (!write) throw new PackagesError('conflict', 'runner-too-old');
                return write(name, values);
            });
            log(kind === 'workflow' ? 'workflow configured' : 'tool configured', { app, namespace, package: name });
            return view;
        },

        // ── CR-057: the workflows ──

        /** A workflow for an organization: its triggers on the runner (the addresses for whoever may edit), its last runs. */
        async workflow(namespace: string, name: string, editable: boolean, declared?: string): Promise<WorkflowState> {
            // CR-076: of one the app declares, only its own runs.
            const found = declared ? await workflowOf(namespace, declared) : undefined;
            const own = found?.workflow;
            // CR-078: in its own package, all the runs of that package are its own.
            const alone = own ? runsOwn(own, found!.moved) : false;
            if (own && fullNameOf(app, (alone ? own.package : own.engine)!) !== name) throw new PackagesError('not-found', 'workflow not found');
            const active = isActive('workflow', name, isOwnName, await choicesOf(namespace)) && !(declared && !alone && (await offWorkflows(namespace)).has(declared));
            const tenant = await fleet.tenant(namespace).catch(() => null);
            const runnerRef = tenant ? { id: tenant.runner.id, name: tenant.runner.name } : null;
            const empty: WorkflowState = { name, active, editable, triggers: [], pendingApplies: [], runs: [], runner: runnerRef, capable: false };
            if (!tenant?.connection.tenantWorkflow) return empty;
            const view = await withTenant(namespace, (runner) => runner.tenantWorkflow!(name)).catch((failure: unknown) => {
                if (failure instanceof RunnerError && failure.status === 404) return null;
                throw failure;
            });
            if (!view) return { ...empty, capable: true };
            const shared = own && !alone;
            const read = tenant.connection.runs ? await withTenant(namespace, (runner) => runner.runs!({ origin: name, limit: shared ? 200 : 20 })).catch(() => []) : [];
            const listed = shared ? read.filter((record) => objectOf(own, record.origin?.object)).slice(0, 20) : read;
            const pendingApplies = shared ? view.pendingApplies.filter((item) => objectOf(own, item.key)) : view.pendingApplies;
            const waiting = new Set(view.pendingApplies.map((item) => item.runId));
            // What the runner made by itself goes on the activity log too (nobody may have been told).
            const failures = new Map<string, { count: number; of: number }>();
            for (const record of listed) {
                const run = await trackRun(namespace, tenant.runner.id, record, waiting.has(record.runId)).catch(() => null);
                if (run?.workflowFailures) failures.set(record.runId, run.workflowFailures);
            }
            return {
                name, active: shared ? active && view.active : view.active, editable, capable: true, runner: runnerRef,
                // The address of a webhook is for whoever may edit: whoever has it starts the workflow (its `verify` still checks).
                triggers: view.triggers.map(({ url, path, ...trigger }) => ({ ...trigger, ...(editable && url ? { url } : {}), ...(editable && path ? { path } : {}) })),
                pendingApplies,
                // #44 (runner 2.15): the rules of the organization over the manifest's.
                ...(view.rules ? { rules: view.rules } : {}),
                // CR-078 (runner 2.19): its repositories that wait for an update of their package.
                ...(view.githubIssues ? { githubIssues: { repositoriesToUpdate: view.githubIssues.contract, contracts: [...view.githubIssues.contracts] } } : {}),
                runs: listed.map((record) => ({
                    // CR-076: the agent of the workflow that worked (the role its object named), not the one of the engine.
                    runId: record.runId, status: record.status, agent: own?.agents.find((agent) => agent.id === record.origin?.choice?.agent)?.label ?? record.name, at: record.createdAt, ...(record.endedAt ? { endedAt: record.endedAt } : {}),
                    ...(record.origin?.trigger ? { trigger: record.origin.trigger } : {}), ...(record.origin?.object ? { object: record.origin.object } : {}), ...(record.origin?.step ? { step: record.origin.step } : {}),
                    ...(failures.has(record.runId) ? { failures: failures.get(record.runId)! } : {}),
                })),
            };
        },

        /** The times of a workflow for an organization: an expression of its own, off (`false`), the manifest's (`null`); its zone. */
        async setSchedules(namespace: string, name: string, set: { timezone?: string | null; schedules?: Record<string, string | false | null> }, by?: string): Promise<WorkflowState> {
            // CR-077: the times are the workflow's, the same on every runner; the organization chooses only its time zone.
            if (Object.values(set.schedules ?? {}).some((value) => value !== null)) throw new PackagesError('conflict', 'rules-of-the-package');
            await withTenant(namespace, (runner) => {
                if (!runner.setWorkflowSchedules) throw new PackagesError('conflict', 'runner-too-old');
                return runner.setWorkflowSchedules(name, set);
            }).catch(refusal);
            log('workflow schedules set', { app, namespace, package: name, ...(by ? { by } : {}) });
            return packages.workflow(namespace, name, true);
        },

        /**
         * #44 (runner 2.15): the rules of a workflow for an organization — how long a run may last, the failures in a
         * row before the error, the runs at once in a group — over the manifest's; `null` puts the manifest's back.
         */
        async setRules(namespace: string, name: string, patch: WorkflowRulesPatch, by?: string): Promise<WorkflowState> {
            // CR-077: the rules are the workflow's, the same on every runner: only putting the package's back.
            if (Object.values(patch).some((value) => value !== null)) throw new PackagesError('conflict', 'rules-of-the-package');
            const rules = await withTenant(namespace, (runner) => {
                if (!runner.setWorkflowRules) throw new PackagesError('conflict', 'runner-too-old');
                return runner.setWorkflowRules(name, patch);
            }).catch((failure: unknown) => {
                // A runner before 2.15 does not know the address.
                if (failure instanceof RunnerError && failure.status === 404 && failure.code !== 'no-package') throw new PackagesError('conflict', 'runner-too-old');
                return refusal(failure);
            });
            log('workflow rules set', { app, namespace, package: name, runMinutes: rules.runMinutes, failuresToError: rules.failuresToError, maxPerGroup: rules.maxPerGroup, ...(by ? { by } : {}) });
            return packages.workflow(namespace, name, true);
        },

        /** A new address for a webhook of a workflow: the old one no longer answers. */
        async rotateWebhook(namespace: string, name: string, trigger: string, by?: string): Promise<WorkflowState> {
            await withTenant(namespace, async (runner) => {
                if (!runner.rotateWebhook) throw new PackagesError('conflict', 'runner-too-old');
                // CR-078: the webhook of a workflow on GitHub issues is the one address of the organization.
                if (trigger === GITHUB_ISSUES_WEBHOOK && runner.tenantWorkflow && runner.rotateConnectionWebhook && (await runner.tenantWorkflow(name)).githubIssues) return runner.rotateConnectionWebhook();
                return runner.rotateWebhook(name, trigger);
            }).catch(refusal);
            log('workflow webhook rotated', { app, namespace, package: name, trigger, ...(by ? { by } : {}) });
            return packages.workflow(namespace, name, true);
        },

        // ── CR-078: the workflows on GitHub issues (runner 2.19) ──

        /**
         * The connections of the organization on the runner of its background work (which fields are given, never the
         * values), the one address its GitHub App calls, the events no workflow on took, and its move.
         */
        async githubIssues(namespace: string): Promise<GitHubIssuesState> {
            const all = await declaredWorkflows(namespace) ?? [];
            const kept = await records.get<MovesRecord>(GITHUB_ISSUES_MOVES, namespace).catch(() => null);
            const moved = Boolean(kept?.moved);
            const base = {
                toMove: moved ? [] : all.filter((item) => item.package && item.engine).map(({ id, name }) => ({ id, name })),
                moved: all.some((item) => runsOwn(item, moved)),
                ...(kept?.migration ? { migration: kept.migration } : {}),
                ...(kept?.seen ? { eventsSeen: { unrouted: kept.seen.unrouted, at: kept.seen.at } } : {}),
            };
            const tenant = await fleet.tenant(namespace).catch(() => null);
            if (!tenant) return { reach: 'no-runner', ...base };
            const runner = { id: tenant.runner.id, name: tenant.runner.name };
            if (!tenant.connection.connection) return { reach: 'too-old', runner, ...base };
            try {
                const github = await withTenant(namespace, (one) => one.connection!('github'));
                const memory = await withTenant(namespace, (one) => one.connection!('memory'));
                // CR-079: the repositories that name a contract the runner does not know now (its last round), not the
                // count of every event since it started: the warning goes once they are put right.
                const repositoriesToUpdate = await contractRepositories(namespace, all, moved);
                return {
                    reach: 'ok', runner, connections: { github: connectionView(github), memory: connectionView(memory) },
                    webhook: github.webhook ?? null, events: github.events ?? { unrouted: 0, contract: 0 },
                    ...(repositoriesToUpdate ? { repositoriesToUpdate } : {}), ...base,
                };
            } catch (failure) {
                // A runner before 2.19 does not know the address.
                return { reach: failure instanceof RunnerError && failure.status === 404 ? 'too-old' : 'unreachable', runner, ...base };
            }
        },

        /**
         * CR-083: the events nobody took, seen: their count now is kept for the organization, and the warning comes back
         * only with new ones (or, once the runner counts from zero again, with the first one).
         */
        async seeGitHubIssuesEvents(namespace: string, by?: string): Promise<GitHubIssuesState> {
            const github = await withTenant(namespace, (runner) => {
                if (!runner.connection) throw new PackagesError('conflict', 'runner-too-old');
                return runner.connection('github');
            }).catch(tooOld);
            const unrouted = github.events?.unrouted ?? 0;
            const kept = await records.get<MovesRecord>(GITHUB_ISSUES_MOVES, namespace).catch(() => null);
            await records.put<MovesRecord>(GITHUB_ISSUES_MOVES, { ...(kept ?? {}), id: namespace, seen: { unrouted, at: now().toISOString(), ...(by ? { by } : {}) } });
            log('events seen', { app, namespace, unrouted, ...(by ? { by } : {}) });
            return packages.githubIssues(namespace);
        },

        /**
         * Gives the runner of the organization the values of one of its connections (the GitHub App, the memory): they stay
         * there, never here, never in a log (only the names of the fields given). For the server of the app (the studio
         * that made the GitHub App); no page sends them.
         */
        async setConnection(namespace: string, name: 'github' | 'memory', values: Record<string, string | null>, by?: string): Promise<GitHubIssuesConnection> {
            if (name !== 'github' && name !== 'memory') throw new PackagesError('invalid', 'connection: github or memory');
            const view = await withTenant(namespace, (runner) => {
                if (!runner.setConnection) throw new PackagesError('conflict', 'runner-too-old');
                return runner.setConnection(name, values);
            }).catch(tooOld);
            log('connection set', { app, namespace, connection: name, fields: Object.keys(values).sort(), ...(by ? { by } : {}) });
            return connectionView(view);
        },

        /** A new address for the webhook of the GitHub App of the organization (the old one no longer answers). */
        async rotateConnectionWebhook(namespace: string, by?: string): Promise<{ path: string; url?: string } | null> {
            const view = await withTenant(namespace, (runner) => {
                if (!runner.rotateConnectionWebhook) throw new PackagesError('conflict', 'runner-too-old');
                return runner.rotateConnectionWebhook();
            }).catch(tooOld);
            log('connection webhook rotated', { app, namespace, ...(by ? { by } : {}) });
            return view.webhook ?? null;
        },

        /**
         * Moves an organization from the engine of before to its workflows on GitHub issues, one step after the other
         * (`MIGRATION_STEPS`): their packages installed, the engine off once its runs ended, the GitHub App on the one
         * address, the workflows that were on switched on in their packages, a round on every issue, the engine taken
         * off its runner. It goes on by itself: the state says how it goes; it stops at the first step that fails.
         */
        async migrate(namespace: string, options: { by?: string } = {}): Promise<GitHubIssuesMigration> {
            if (migrations.has(namespace)) throw new PackagesError('conflict', 'migration-running');
            const kept = await records.get<MovesRecord>(GITHUB_ISSUES_MOVES, namespace).catch(() => null);
            if (kept?.moved) throw new PackagesError('conflict', 'already-moved');
            const toMove = (await declaredWorkflows(namespace) ?? []).filter((item) => item.package && item.engine);
            if (!toMove.length) throw new PackagesError('conflict', 'nothing-to-move');
            const tenant = await fleet.tenant(namespace).catch(() => null);
            if (!tenant) throw noRunner();
            const migration: GitHubIssuesMigration = {
                status: 'running', steps: MIGRATION_STEPS.map((step) => ({ step, status: 'pending' as const })), startedAt: now().toISOString(), ...(options.by ? { by: options.by } : {}),
            };
            await records.put<MovesRecord>(GITHUB_ISSUES_MOVES, { ...(kept ?? {}), id: namespace, migration });
            log('migration started', { app, namespace, workflows: toMove.map((item) => item.id), ...(options.by ? { by: options.by } : {}) });
            const job = moveNow(namespace, tenant.runner.id, toMove, migration, options.by)
                .catch((failure: unknown) => log('migration failed', { app, namespace, error: String(failure) }))
                .finally(() => migrations.delete(namespace));
            migrations.set(namespace, job);
            return migration;
        },
        /** The move of an organization under way, to wait for it (tests, a command of the app). */
        migrating(namespace: string): Promise<void> | undefined {
            return migrations.get(namespace);
        },

        /** Starts a workflow by hand with an event (a trigger `run`): its runs are on the activity log at once. */
        async launchWorkflow(namespace: string, name: string, event: Record<string, unknown>, options: { trigger?: string; by?: string } = {}): Promise<{ launched: Array<{ key: string; runId: string; agent: string }>; skipped: Array<{ key: string; reason: string }> }> {
            let runnerId = '';
            const done = await withTenant(namespace, (runner, id) => {
                runnerId = id;
                if (!runner.runWorkflow) throw new PackagesError('conflict', 'runner-too-old');
                return runner.runWorkflow(name, event, options.trigger);
            }).catch(refusal);
            for (const item of done.launched) {
                const record = await withTenant(namespace, (runner) => runner.getRun!(item.runId), runnerId).catch(() => null);
                if (record) await trackRun(namespace, runnerId, record).catch(() => undefined);
            }
            log('workflow launched', { app, namespace, package: name, launched: done.launched.length, skipped: done.skipped.length, ...(options.by ? { by: options.by } : {}) });
            return { launched: done.launched.map(({ key, runId, agent }) => ({ key, runId, agent })), skipped: done.skipped };
        },

        /**
         * A notification of a runner (`POST <publicUrl>/runner-events/<app>/<runner>`): signed with the secret Agentico gave
         * it, recent, about an organization on that runner. The run is read from the runner and goes on the activity log.
         */
        async notified(runnerId: string, raw: string, headers: { timestamp?: string | null; signature?: string | null }): Promise<void> {
            const secret = deps.secrets ? await deps.secrets.get(notifySecret(app, runnerId)) : null;
            if (!secret) throw new PackagesError('not-found', 'unknown runner');
            const timestamp = headers.timestamp ?? '';
            const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(`${timestamp}.${raw}`).digest('hex')}`);
            const given = Buffer.from(headers.signature ?? '');
            if (given.length !== expected.length || !timingSafeEqual(given, expected)) throw new PackagesError('invalid', 'bad signature');
            if (!/^\d+$/.test(timestamp) || Math.abs(now().getTime() / 1000 - Number(timestamp)) > NOTIFY_TOLERANCE_S) throw new PackagesError('invalid', 'too old');
            let payload: { tenant?: unknown; runId?: unknown; event?: unknown };
            try {
                payload = JSON.parse(raw) as typeof payload;
            } catch {
                throw new PackagesError('invalid', 'not JSON');
            }
            if (typeof payload.tenant !== 'string' || typeof payload.runId !== 'string') throw new PackagesError('invalid', 'no run');
            const namespace = await records.get<NamespaceRecord>(NAMESPACES, payload.tenant);
            if (!namespace || (namespace.runnerId !== runnerId && !namespace.keys?.[runnerId])) throw new PackagesError('not-found', 'unknown organization');
            const runId = payload.runId;
            const record = await withTenant(namespace.id, (runner) => {
                if (!runner.getRun) throw new PackagesError('conflict', 'runner-too-old');
                return runner.getRun(runId);
            }, runnerId);
            await trackRun(namespace.id, runnerId, record, payload.event === 'apply-approval' ? true : payload.event === 'finished' ? false : undefined);
        },

        /**
         * The runs of the workflows of an organization the runner made since the last read, on the activity log (nobody
         * may have been told: no public address, a notification lost). At most once a minute; never throws.
         */
        async resync(namespace: string, force = false): Promise<void> {
            // CR-081: one read at a time for an organization; who asks meanwhile waits for it.
            const going = resyncing.get(namespace);
            if (going) return going;
            const last = resyncAt.get(namespace) ?? 0;
            if (!force && now().getTime() - last < RESYNC_MS) return;
            resyncAt.set(namespace, now().getTime());
            const reading = readRunsAgain(namespace).finally(() => resyncing.delete(namespace));
            resyncing.set(namespace, reading);
            return reading;
        },

        /**
         * CR-056: launches a package on the runner of the organization without waiting: written on the activity log at
         * once (`queued`/`running`), followed with `events` and `get`. A runner before 2.8 runs it at once: its
         * outcome is there already. An agent gets its work area: the chat's, its own when in the background, or that of
         * the run it resumes.
         */
        async launch(namespace: string, given: { kind: PackageKind; name: string; request: AgentRunRequest; user?: string; chat?: string; background?: boolean; resume?: string; runnerId?: string }): Promise<AgentRun> {
            const { request } = given;
            let session: string | undefined;
            if (given.kind === 'agent') {
                const earlier = given.resume ? await records.get<PackageLaunch>(PACKAGE_RUNS, given.resume) : null;
                if (given.resume && (!earlier || earlier.namespace !== namespace)) throw new PackagesError('not-found', 'run to resume not found');
                session = earlier?.session ?? (given.background ? `j${randomBytes(12).toString('hex')}` : given.chat ? chatSession(namespace, given.chat) : undefined);
            }
            const ask = (runner: RunnerConnection) => {
                if (!runner.run) throw new PackagesError('conflict', 'runner-too-old');
                return runner.run({
                    kind: runnable(given.kind),
                    name: given.name,
                    ...(request.command ? { command: request.command } : {}),
                    input: request.input,
                    context: contextOf(request),
                    options: {
                        ...(request.options?.effort ? { effort: request.options.effort } : {}),
                        ...(session ? { session } : {}),
                        // A tool of the chat runs once the person approved it there.
                        ...(given.kind === 'tool' ? { holdWrites: false } : {}),
                        // CR-057: work in the background finishes by itself: its writes run, kept in the run (runner 2.9).
                        ...(given.kind === 'agent' && given.background ? { writes: 'auto' as const } : {}),
                    },
                }, { async: true });
            };
            const started = await withTenant(namespace, async (runner, runnerId) => {
                try {
                    return { answer: await ask(runner), runnerId };
                } catch (failure) {
                    if (failure instanceof RunnerError && failure.code === 'not-active') {
                        await giveActive(namespace, runner, runnerId);
                        return { answer: await ask(runner), runnerId };
                    }
                    throw failure;
                }
            }, given.runnerId).catch((failure: unknown) => {
                // What the runner refused (not on, a tool off, an input out of its schema, a full queue) said as it is.
                if (failure instanceof RunnerError && failure.status < 500 && failure.status !== 401 && failure.status !== 403) {
                    throw new PackagesError(failure.status === 400 || failure.status === 422 ? 'invalid' : 'conflict', failure.code, failure.problems?.length ? { problems: failure.problems } : undefined);
                }
                throw failure;
            });
            const { answer } = started;
            const status = answer.status as RunnerRunRecord['status'];
            const launch: PackageLaunch = {
                id: answer.runId, app, namespace, runnerId: started.runnerId, kind: given.kind, name: given.name, request: { ...request, agent: given.name },
                ...(given.user ? { user: given.user } : {}), ...(session ? { session } : {}), ...(given.chat ? { chat: given.chat.slice(0, 200) } : {}),
                ...(given.background ? { background: true } : {}), status: 'queued', at: now().toISOString(),
            };
            const first = launchedRun(launch, ends(status) ? answer as RunnerRun : undefined, status);
            const row = deps.activity ? await deps.activity.record(first, launch.request, request.input).catch(() => null) : null;
            if (row) launch.activityId = row.id;
            launch.status = first.status;
            launch.settled = isRunSettled(first.status) && first.status !== 'needs-approval';
            await records.put(PACKAGE_RUNS, launch);
            log('package launched', { app, namespace, package: given.name, kind: given.kind, status: first.status, background: Boolean(given.background) });
            return { ...first, ...(row ? { activityId: row.id, ...(row.reviewId ? { reviewId: row.reviewId } : {}) } : {}) };
        },

        /** CR-056: a run launched on the runner, as it is now (its outcome on the activity log once there). */
        async getRun(namespace: string, runId: string, viewer: { user?: string; admin?: boolean }): Promise<AgentRun> {
            const launch = await launchOf(namespace, runId, viewer);
            const runner = await runnerOf(launch);
            if (!runner.getRun) throw new PackagesError('conflict', 'runner-too-old');
            const record = await runner.getRun(runId).catch((failure: unknown) => {
                if (failure instanceof RunnerError && failure.status === 404) return { status: 'error' as const, result: { runId, status: 'error' as const, error: 'gone' } };
                throw failure;
            });
            return settle(launch, record);
        },

        /**
         * CR-056: the events of a run as the runner gives them (from `after` on), then its outcome as Agentico says it.
         * Nothing is kept here: each event goes on as it comes. The outcome goes on the activity log as it passes.
         */
        async *events(namespace: string, runId: string, viewer: { user?: string; admin?: boolean }, after?: number, signal?: AbortSignal): AsyncGenerator<PackageRunStreamItem> {
            const launch = await launchOf(namespace, runId, viewer);
            const runner = await runnerOf(launch);
            if (!runner.runEvents) throw new PackagesError('conflict', 'runner-too-old');
            let last: RunnerRunEvent | null = null;
            for await (const event of runner.runEvents(runId, after, signal)) {
                yield { type: 'event', event };
                if (event.type === 'status') last = event;
            }
            if (last?.type === 'status' && ends(last.status)) yield { type: 'run', run: await settle(launch, { status: last.status, ...(last.result ? { result: last.result } : {}) }) };
            else if (!signal?.aborted && runner.getRun) {
                // Ended before `after` (a stream asked again): the outcome as the runner keeps it.
                const record = await runner.getRun(runId).catch(() => null);
                if (record && ends(record.status)) yield { type: 'run', run: await settle(launch, record) };
            }
        },

        /** CR-056: stops a run queued, running or waiting for a person. */
        async cancelRun(namespace: string, runId: string, viewer: { user?: string; admin?: boolean }): Promise<AgentRun> {
            const launch = await launchOf(namespace, runId, viewer);
            const runner = await runnerOf(launch);
            if (!runner.cancelRun) throw new PackagesError('conflict', 'runner-too-old');
            return settle(launch, await runner.cancelRun(runId));
        },

        /**
         * CR-056: the decision of a person on the writes a run holds: approved, they run on the runner and the agent
         * answers again (its outcome comes with the stream, or the next read); rejected, they are skipped with why.
         */
        async decideRun(namespace: string, runId: string, viewer: { user?: string; admin?: boolean }, decision: { approved: boolean; by: string; ids?: string[]; reason?: string }): Promise<AgentRun> {
            const launch = await launchOf(namespace, runId, viewer);
            const runner = await runnerOf(launch);
            // CR-057: the `apply` of a workflow waiting for a person: it runs on the source, or the object stays as it is.
            if (launch.awaitingApply && launch.workflow) {
                if (!runner.decideApply || !runner.getRun) throw new PackagesError('conflict', 'runner-too-old');
                await runner.decideApply(launch.workflow.name, runId, decision.approved, decision.reason).catch((failure: unknown) => {
                    if (failure instanceof RunnerError && failure.code === 'nothing-to-apply') return null;
                    throw failure;
                });
                launch.awaitingApply = false;
                log('workflow apply decided', { app, namespace, run: runId, approved: decision.approved, by: decision.by });
                return settle(launch, await runner.getRun(runId), decision.by);
            }
            if (!runner.approveRun || !runner.rejectRun) throw new PackagesError('conflict', 'runner-too-old');
            const ids = decision.ids?.length ? { ids: decision.ids } : {};
            const record = await (decision.approved ? runner.approveRun(runId, ids) : runner.rejectRun(runId, { ...ids, ...(decision.reason ? { reason: decision.reason } : {}) })).catch((failure: unknown) => {
                if (failure instanceof RunnerError && failure.code === 'nothing-to-approve') throw new PackagesError('conflict', 'nothing-to-approve');
                throw failure;
            });
            log('package run decided', { app, namespace, run: runId, approved: decision.approved, by: decision.by });
            return settle(launch, record, decision.by);
        },

        /** CR-056: the work areas of the runs of a chat, taken away on the runner (the chat was archived). */
        async forgetChat(namespace: string, chat: string): Promise<number> {
            const launches = (await records.list<PackageLaunch>(PACKAGE_RUNS)).filter((item) => item.namespace === namespace && item.chat === chat && item.session);
            const done = new Set<string>();
            for (const launch of launches) {
                const key = `${launch.runnerId}|${launch.session}`;
                if (done.has(key)) continue;
                done.add(key);
                const runner = await runnerOf(launch).catch(() => null);
                await runner?.deleteSession?.(launch.session!).catch(() => false);
            }
            return done.size;
        },

        /** CR-056: once per start of the server, the runs whose outcome is not on the activity log yet are read again. */
        ensureSettled(): Promise<void> {
            if (!settling) {
                settling = (async () => {
                    const open = (await records.list<PackageLaunch>(PACKAGE_RUNS).catch(() => [])).filter((item) => !item.settled);
                    for (const launch of open) {
                        const runner = await runnerOf(launch).catch(() => null);
                        const record = runner?.getRun ? await runner.getRun(launch.id).catch(() => null) : null;
                        if (record) await settle(launch, record).catch(() => undefined);
                    }
                })().catch(() => undefined);
            }
            return settling;
        },

        /**
         * CR-084: the agent chats of the organizations (runner 2.20): a chat of the runner with an agent of the app (its
         * sessions: `session: true`), a repository cloned, its work area kept, its questions, its files. Opened on the
         * runner of the background work of the organization with its key, as the organization (no person): the app
         * decides who sees it. Never a route for the browser.
         */
        /**
         * CR-095 (runner 2.24): the configuration of the projects of an organization on its runner, for the tools that ask
         * for it (`project: true`): what they work with besides the repository. Checked here as the runner does (never a
         * secret); a copy kept, written again on the runner the organization moves to. Never on the log.
         */
        projects: {
            /** Its configuration on the runner; null when the app gave none. */
            async get(namespace: string, project: string): Promise<RunnerProjectConfig | null> {
                checkedProject(project);
                return onProjects(namespace, (runner) => runner.project!(project).catch((failure: unknown) => {
                    if (failure instanceof RunnerError && failure.code === 'no-project') return null;
                    throw failure;
                }));
            },
            /** Replaces it (the runner and the copy); refused before the runner when the runner would refuse it. */
            async set(namespace: string, project: string, config: RunnerProjectConfig): Promise<RunnerProjectConfig> {
                checkedProject(project);
                const problems = checkProjectConfig(config);
                if (problems.length) throw new PackagesError('invalid', 'invalid', { problems });
                const saved = await onProjects(namespace, (runner) => runner.setProject!(project, config));
                await records.put<ProjectConfigRecord>(PROJECT_CONFIGS, { id: projectKey(namespace, project), app, namespace, project, config: saved, at: now().toISOString() });
                log('project config given', { app, namespace, project });
                return saved;
            },
            /** Takes it away (the runner and the copy); false when the runner had none. */
            async remove(namespace: string, project: string): Promise<boolean> {
                checkedProject(project);
                const removed = await onProjects(namespace, (runner) => runner.removeProject!(project));
                await records.delete(PROJECT_CONFIGS, projectKey(namespace, project));
                log('project config removed', { app, namespace, project, removed });
                return removed;
            },
        },
        agentChats: {
            /** Starts one (or opens the one there again: `resumed`); its package installed on the runner when missing. */
            async start(namespace: string, given: AgentChatStart): Promise<{ id: string; resumed?: true; runnerId: string }> {
                const { id, agent, project, ...options } = given;
                if (!/^[a-f0-9]{8}$/.test(id ?? '')) throw new PackagesError('invalid', 'invalid chat id');
                const name = agent.includes('/') ? agent : fullNameOf(app, agent);
                const kept = await records.get<AgentChatRecord>(AGENT_CHATS, agentChatKey(namespace, id));
                if (kept && kept.agent !== name) throw new PackagesError('conflict', 'exists');
                const target = await agentChatTarget(namespace, kept?.runnerId, project);
                const ask = () => target.client.start(id, { ...options, agent: name });
                let started: { id: string; resumed?: true };
                try {
                    started = await ask();
                } catch (failure) {
                    if (!(failure instanceof RunnerError)) throw failure;
                    if (failure.code === 'no-package' && isOwnName(name)) {
                        // Not on this runner yet (kept off it, or not synced): the agent and what it needs, as a run would.
                        await packages.install(target.runnerId, { kind: 'agent', name }, { confirm: true, by: 'agent-chat' });
                        started = await ask();
                    } else if (failure.code === 'not-active') {
                        // Its copy of what is on may be behind: given again, once; never switched on here.
                        const tenant = await fleet.tenant(namespace, target.runnerId);
                        if (tenant) await giveActive(namespace, tenant.connection, target.runnerId);
                        started = await ask();
                    } else throw failure;
                }
                if (!kept) await records.put<AgentChatRecord>(AGENT_CHATS, { id: agentChatKey(namespace, id), app, namespace, chat: id, runnerId: target.runnerId, agent: name, at: now().toISOString() });
                log('agent chat started', { app, namespace, chat: id, agent: name, runner: target.runnerId, ...(started.resumed ? { resumed: true } : {}) });
                return { ...started, runnerId: target.runnerId };
            },
            /** A message: its events as the runner gives them (`question` among them). */
            async *send(namespace: string, id: string, message: AgentChatMessage, signal?: AbortSignal): AsyncIterable<RunnerChatEvent> {
                const { project, ...rest } = message;
                const target = await agentChatTarget(namespace, (await agentChatOf(namespace, id)).runnerId, project);
                yield* target.client.send(id, rest, signal);
            },
            async stop(namespace: string, id: string): Promise<boolean> {
                return (await agentChatTarget(namespace, (await agentChatOf(namespace, id)).runnerId)).client.stop(id);
            },
            /**
             * CR-094: a call of a tool waiting for a person, decided (runner 2.24): false when none waits with that id;
             * `no-approval` from a runner that has none (before 2.24).
             */
            async approve(namespace: string, id: string, callId: string, decision: AgentChatDecision): Promise<boolean> {
                const { client } = await agentChatTarget(namespace, (await agentChatOf(namespace, id)).runnerId);
                if (!client.approve) throw new PackagesError('not-found', 'no-approval');
                try {
                    return await client.approve(id, callId, decision);
                } catch (failure) {
                    if (failure instanceof RunnerError && failure.status === 404) throw new PackagesError('not-found', 'no-approval');
                    throw failure;
                }
            },
            /** The files it wrote or changed, and one of them. */
            async files(namespace: string, id: string): Promise<RunnerAgentChatFiles> {
                return (await agentChatTarget(namespace, (await agentChatOf(namespace, id)).runnerId)).client.files(id);
            },
            async file(namespace: string, id: string, path: string): Promise<RunnerAgentChatFile> {
                return (await agentChatTarget(namespace, (await agentChatOf(namespace, id)).runnerId)).client.file(id, path);
            },
            /** Closes it: its work kept on the runner for its next message, or (`forget`) taken away, and forgotten here. */
            async close(namespace: string, id: string, options: { forget?: boolean } = {}): Promise<boolean> {
                const record = await agentChatOf(namespace, id);
                const target = await agentChatTarget(namespace, record.runnerId).catch((failure: unknown) => {
                    // Its runner gone: nothing left to close there.
                    if (options.forget && failure instanceof PackagesError) return null;
                    throw failure;
                });
                const closed = target ? await target.client.close(id, options).catch((failure: unknown) => {
                    if (options.forget && failure instanceof RunnerError && failure.status === 404) return false;
                    throw failure;
                }) : false;
                if (options.forget) await records.delete(AGENT_CHATS, record.id);
                log('agent chat closed', { app, namespace, chat: id, ...(options.forget ? { forgotten: true } : {}) });
                return closed;
            },
            /** The agent chats of an organization, and whether each is still on its runner of the background work. */
            async list(namespace: string): Promise<Array<{ id: string; agent: string; runnerId: string; at: string; moved: boolean }>> {
                const background = (await records.get<NamespaceRecord>(NAMESPACES, namespace).catch(() => null))?.runnerId;
                return (await agentChatsOf(namespace)).map((item) => ({ id: item.chat, agent: item.agent, runnerId: item.runnerId, at: item.at, moved: item.runnerId !== background }));
            },
        },

        /** Runs a package on the runner of the organization: its outcome as an `AgentRun`, in the activity log. */
        async run(namespace: string, given: { kind: PackageKind; name: string; request: AgentRunRequest; runnerId?: string }): Promise<AgentRun> {
            const started = Date.now();
            const { request } = given;
            const ask = (runner: RunnerConnection) => {
                if (!runner.run) throw new PackagesError('conflict', 'runner-too-old');
                return runner.run({
                    kind: runnable(given.kind),
                    name: given.name,
                    ...(request.command ? { command: request.command } : {}),
                    input: request.input,
                    context: contextOf(request),
                    ...(request.options?.effort ? { options: { effort: request.options.effort } } : {}),
                }) as Promise<RunnerRun>;
            };
            let ran: RunnerRun;
            try {
                ran = await withTenant(namespace, async (runner, runnerId) => {
                    try {
                        return await ask(runner);
                    } catch (failure) {
                        // Its copy of what is on may be behind (never given yet): given again, once.
                        if (failure instanceof RunnerError && failure.code === 'not-active') {
                            await giveActive(namespace, runner, runnerId);
                            return ask(runner);
                        }
                        throw failure;
                    }
                }, given.runnerId);
            } catch (failure) {
                if (failure instanceof PackagesError && failure.code === 'no-runner') throw failure;
                const code = failure instanceof RunnerError ? failure.code : failure instanceof PackagesError ? failure.message : 'failed';
                const problems = failure instanceof RunnerError && failure.problems?.length ? `: ${failure.problems.join('; ')}` : '';
                const error = code === 'invalid-input' ? 'invalid-input' : code === 'no-package' ? 'unknown-agent' : code === 'no-command' ? 'unknown-command' : 'unavailable';
                return { status: 'error', agent: given.name, command: request.command ?? '', error, detail: `${code}${problems}`.slice(0, 300), fallback: false, usage: { inputTokens: 0, outputTokens: 0, durationMs: Date.now() - started, fingerprint: given.name }, attempts: [], at: now().toISOString() };
            }
            const run = runOf(given, ran, Date.now() - started);
            if (!deps.activity) return run;
            const row = await deps.activity.record(run, { ...request, agent: given.name }, request.input).catch(() => null);
            return row ? { ...run, activityId: row.id, ...(row.reviewId ? { reviewId: row.reviewId } : {}) } : run;
        },
    };

    /** The context of a run as the runner takes it: short fields, never secrets. */
    function contextOf(request: AgentRunRequest) {
        return {
            app,
            ...(request.context?.organization ? { organization: request.context.organization } : {}),
            ...(request.context?.project ? { project: request.context.project } : {}),
            ...(request.runId ? { runId: request.runId.slice(0, 120) } : {}),
        };
    }

    // ── CR-084: the agent chats ──

    const agentChatKey = (namespace: string, chat: string) => `${app}_${namespace}_${chat}`;
    async function agentChatsOf(namespace: string): Promise<AgentChatRecord[]> {
        return (await records.list<AgentChatRecord>(AGENT_CHATS)).filter((item) => item.app === app && item.namespace === namespace);
    }
    async function agentChatOf(namespace: string, chat: string): Promise<AgentChatRecord> {
        const record = await records.get<AgentChatRecord>(AGENT_CHATS, agentChatKey(namespace, chat));
        if (!record) throw new PackagesError('not-found', 'no-chat');
        return record;
    }
    /** The runner of an agent chat with the key of the organization: the one it is on, or the one of the background work. */
    async function agentChatTarget(namespace: string, runnerId?: string, project?: string): Promise<{ runnerId: string; client: AgentChatClient }> {
        const target = await fleet.route(namespace, runnerId ? { runnerId } : {});
        if (!target) throw noRunner();
        // A chat stays on its runner: one no longer usable is not another's to answer.
        if (runnerId && target.runnerId !== runnerId) throw new PackagesError('conflict', 'moved');
        const headers: Record<string, string> = { 'x-runner-app': app, ...(project ? { 'x-runner-project': project.slice(0, 120) } : {}) };
        const client = deps.agentChatClient ? deps.agentChatClient({ url: target.url, key: target.key, headers }) : new RunnerClient({ url: target.url, key: target.key, headers: () => headers }).chats;
        return { runnerId: target.runnerId, client };
    }
    /** CR-084: the agent chats of an organization not on its runner of the background work now, told to the app. */
    async function agentChatsLeft(namespace: string) {
        if (!deps.agentChatsMoved) return;
        const background = (await records.get<NamespaceRecord>(NAMESPACES, namespace).catch(() => null))?.runnerId;
        const left = (await agentChatsOf(namespace)).filter((item) => item.runnerId !== background);
        const byRunner = new Map<string, AgentChatRecord[]>();
        for (const item of left) byRunner.set(item.runnerId, [...(byRunner.get(item.runnerId) ?? []), item]);
        for (const [from, chats] of byRunner) {
            await deps.agentChatsMoved({ namespace, from, ...(background ? { to: background } : {}), chats: chats.map((item) => ({ id: item.chat, agent: item.agent, at: item.at })) });
            log('agent chats moved told', { app, namespace, from, chats: chats.length });
        }
    }

    const projectKey = (namespace: string, project: string) => `${app}_${namespace}_${Buffer.from(project, 'utf8').toString('base64url')}`;
    /** CR-095: the configuration of a project on the runner of the organization, with the key of its tenant. */
    async function onProjects<T>(namespace: string, work: (runner: RunnerConnection) => Promise<T>): Promise<T> {
        return withTenant(namespace, async (runner) => {
            if (!runner.project || !runner.setProject || !runner.removeProject) throw new PackagesError('conflict', 'runner-too-old');
            try {
                return await work(runner);
            } catch (failure) {
                // A runner before 2.24 has no such route: its 404 is not that of a project without configuration.
                if (failure instanceof RunnerError && failure.status === 404 && failure.code !== 'no-project') throw new PackagesError('conflict', 'runner-too-old');
                if (failure instanceof RunnerError && failure.status === 400) throw new PackagesError('invalid', 'invalid', { problems: failure.problems ?? [failure.code] });
                throw failure;
            }
        });
    }
    /** CR-095: the configurations kept of an organization, written again on its runner (after a move). */
    async function projectsAgain(namespace: string): Promise<void> {
        const kept = (await records.list<ProjectConfigRecord>(PROJECT_CONFIGS)).filter((item) => item.app === app && item.namespace === namespace);
        if (!kept.length) return;
        await onProjects(namespace, async (runner) => {
            for (const item of kept) await runner.setProject!(item.project, item.config);
        });
        log('project configs given again', { app, namespace, projects: kept.length });
    }
    const checkedProject = (project: string) => {
        if (!PROJECT_NAME.test(project)) throw new PackagesError('invalid', 'invalid project');
        return project;
    };

    async function choicesOf(namespace: string): Promise<Record<string, boolean>> {
        return (await records.get<ActivationRecord>(PACKAGE_ACTIVATION, namespace))?.choices ?? {};
    }

    /** A request with the key of the organization on its runner; a key made before runner 2.7 is made again, once. */
    async function withTenant<T>(namespace: string, work: (runner: RunnerConnection, runnerId: string) => Promise<T>, runnerId?: string): Promise<T> {
        const tenant = await fleet.tenant(namespace, runnerId).catch(() => null);
        if (!tenant) throw noRunner();
        try {
            return await work(tenant.connection, tenant.runner.id);
        } catch (failure) {
            if (!(failure instanceof RunnerError && failure.status === 403)) throw failure;
            await fleet.refreshKey(namespace, tenant.runner.id);
            const again = await fleet.tenant(namespace, tenant.runner.id);
            if (!again) throw noRunner();
            return work(again.connection, tenant.runner.id);
        }
    }

    // ── CR-056: the runs in the background ──

    /** A run as the runner gave it, as Agentico says one (its writes, where it is). */
    function launchedRun(launch: PackageLaunch, ran: RunnerRun | undefined, status: RunnerRunRecord['status']): AgentRun {
        const runner = { runId: launch.id, runnerId: launch.runnerId, ...(launch.session ? { session: launch.session } : {}), ...(launch.background ? { background: true } : {}) };
        const given = { kind: launch.kind, name: launch.name, request: launch.request };
        const durationMs = Math.max(0, now().getTime() - new Date(launch.at).getTime());
        if (!ran || status === 'queued' || status === 'running') {
            return { status: status === 'queued' || status === 'running' ? status : 'error', ...(status === 'queued' || status === 'running' ? {} : { error: 'unavailable' as const, detail: 'no outcome' }), agent: launch.name, command: launch.request.command ?? '', fallback: false, usage: { inputTokens: 0, outputTokens: 0, durationMs, fingerprint: `${launch.name}#runner` }, attempts: [], at: launch.at, ...(launch.request.runId ? { runId: launch.request.runId } : {}), runner, ...(launch.activityId ? { activityId: launch.activityId } : {}) };
        }
        const run = runOf(given, ran, durationMs);
        const writes: AgentWrite[] = (ran.writes ?? []).map((write) => ({
            tool: write.tool, input: write.input, id: write.id, status: write.status,
            ...(write.output !== undefined ? { output: write.output } : {}), ...(write.error ? { error: write.error } : {}), ...(write.reason ? { reason: write.reason } : {}),
            ...(write.approvedBy ? { approvedBy: write.approvedBy } : {}),
        }));
        let statusOf: AgentRunStatus = ran.status === 'needs-approval' ? 'needs-approval' : ran.status === 'cancelled' ? 'cancelled' : run.status;
        // CR-057: an `apply` waiting for a person is a write held: the queue and the card decide it like the others.
        if (launch.awaitingApply && launch.workflow && (statusOf === 'ok' || statusOf === 'below-threshold')) {
            statusOf = 'needs-approval';
            writes.push({ tool: `${launch.workflow.name} · apply`, input: { ...(launch.workflow.object ? { object: launch.workflow.object } : {}), output: (ran.output ?? null) as unknown }, id: 'apply', status: 'pending' });
        }
        return { ...run, status: statusOf, at: launch.at, runner, ...(writes.length ? { writes } : {}), ...(launch.activityId ? { activityId: launch.activityId } : {}), ...(launch.failures ? { workflowFailures: launch.failures } : {}), ...(launch.workflow && ran.status === 'no-credit' ? { waitsForCredit: ran.until ? { until: ran.until } : {} } : {}) };
    }

    /** CR-059: how many failed runs in a row a workflow of the app takes before `onError` (1: each failure is one). */
    async function failuresToErrorOf(workflow: string): Promise<number> {
        const { packed: mine } = await packed();
        const found = mine.find((item) => item.fullName === workflow && item.pkg.kind === 'workflow');
        return found?.pkg.kind === 'workflow' ? found.pkg.rules?.failuresToError ?? 1 : 1;
    }

    /**
     * CR-059: a run of a workflow ended: the failures in a row of its object counted as the runner counts them. Under
     * `rules.failuresToError` the runner tries the object again (no `apply`): the run says it is a retry, not an outcome.
     */
    async function countFailures(launch: PackageLaunch, status: RunnerRunRecord['status']) {
        const object = launch.workflow?.object;
        if (!object || launch.failures) return;
        const of = await failuresToErrorOf(launch.workflow!.name);
        if (of <= 1) return;
        const id = `${launch.namespace}|${launch.workflow!.name}|${object}`;
        // Out of credit is no failure for the runner 2.11: the count stays as it was.
        if (status === 'no-credit') return;
        const kept = await records.get<{ id: string; count: number }>(WORKFLOW_FAILURES, id);
        if (status === 'ok' || status === 'below-threshold' || status === 'needs-approval') {
            if (kept) await records.delete(WORKFLOW_FAILURES, id);
            return;
        }
        const count = (kept?.count ?? 0) + 1;
        launch.failures = { count, of };
        // At the threshold `apply` got `onError`: the count starts again.
        if (count >= of) await records.delete(WORKFLOW_FAILURES, id);
        else await records.put(WORKFLOW_FAILURES, { id, count });
    }

    /** The state of a run the runner gave: kept, and written on the activity log once it changed. */
    async function settle(launch: PackageLaunch, record: { status: RunnerRunRecord['status']; result?: RunnerRun }, decidedBy?: string): Promise<AgentRun> {
        if (decidedBy) launch.decidedBy = decidedBy;
        if (ends(record.status) && !launch.settled) await countFailures(launch, record.status).catch(() => undefined);
        const run = launchedRun(launch, record.result, record.status);
        const changed = run.status !== launch.status || (ends(record.status) && !launch.settled) || Boolean(launch.rowPending);
        if (changed || decidedBy) {
            const writes = Boolean(launch.activityId && deps.activity);
            const row = writes ? await deps.activity!.update(launch.activityId!, run, launch.decidedBy) : null;
            // CR-081: a row not written stays to write, or nobody would write it again (the state is the same next time).
            const { rowPending: _pending, ...kept } = launch;
            const next: PackageLaunch = { ...kept, status: run.status, settled: isRunSettled(run.status) && run.status !== 'needs-approval', ...(writes && !row ? { rowPending: true } : {}) };
            await records.put(PACKAGE_RUNS, next).catch(() => undefined);
            delete launch.rowPending;
            Object.assign(launch, next);
            if (row?.reviewId) return { ...run, reviewId: row.reviewId };
        }
        return run;
    }

    /** A run of an organization that who asks may see: theirs, or any of it for an admin. */
    async function launchOf(namespace: string, runId: string, viewer: { user?: string; admin?: boolean }): Promise<PackageLaunch> {
        const launch = await records.get<PackageLaunch>(PACKAGE_RUNS, runId);
        if (!launch || launch.namespace !== namespace || (!viewer.admin && launch.user && viewer.user !== launch.user)) throw new PackagesError('not-found', 'run not found');
        return launch;
    }

    /** The connection to the runner of a run. */
    async function runnerOf(launch: PackageLaunch): Promise<RunnerConnection> {
        const tenant = await fleet.tenant(launch.namespace, launch.runnerId).catch(() => null);
        if (!tenant) throw noRunner();
        return tenant.connection;
    }

    /** The work area of a chat on the runner: one per organization and chat. */
    const chatSession = (namespace: string, chat: string) => `c${createHash('sha256').update(`${namespace}|${chat}`).digest('hex').slice(0, 40)}`;

    let settling: Promise<void> | null = null;
    const resyncAt = new Map<string, number>();
    const resyncing = new Map<string, Promise<void>>();
    /** CR-081: the organizations whose rows were checked once since the server started. */
    const rowsChecked = new Set<string>();

    /**
     * The runs of the workflows of an organization the runner made since the last read, on the activity log (nobody
     * may have been told: no public address, a notification lost). Never throws.
     */
    async function readRunsAgain(namespace: string): Promise<void> {
        try {
            const tenant = await fleet.tenant(namespace).catch(() => null);
            if (!tenant?.connection.runs) return;
            const key = `${namespace}|${tenant.runner.id}`;
            const kept = await records.get<{ id: string; since: string }>(WORKFLOW_SYNC, key);
            const since = kept?.since ?? new Date(now().getTime() - 86_400_000).toISOString();
            const started = now();
            const listed = await withTenant(namespace, (runner) => runner.runs!({ origin: 'workflow', since, limit: 500 }));
            const pending = new Map<string, Set<string>>();
            for (const record of listed) {
                const flow = record.origin?.workflow;
                let waiting: boolean | undefined;
                if (flow && (record.status === 'ok' || record.status === 'below-threshold') && tenant.connection.tenantWorkflow) {
                    if (!pending.has(flow)) {
                        const view = await withTenant(namespace, (runner) => runner.tenantWorkflow!(flow)).catch(() => null);
                        pending.set(flow, new Set(view?.pendingApplies.map((item) => item.runId) ?? []));
                    }
                    waiting = pending.get(flow)!.has(record.runId);
                }
                await trackRun(namespace, tenant.runner.id, record, waiting).catch(() => undefined);
            }
            // A minute back: a run that changed while this read was under way is read again next time.
            await records.put(WORKFLOW_SYNC, { id: key, since: new Date(started.getTime() - 60_000).toISOString() });
            await repairRows(namespace);
        } catch (failure) {
            log('workflow runs not read again', { app, namespace, error: String(failure) });
        }
    }

    /**
     * CR-081: the rows of the activity log a write missed (the file held a moment by another program). Once since the
     * start, a row still in line or at work whose run has ended is marked to write; then each read writes those marked,
     * from the run as the runner keeps it. A run the runner no longer has gets the state Agentico kept; a row gone is
     * forgotten.
     */
    async function repairRows(namespace: string): Promise<void> {
        const launches = (await records.list<PackageLaunch>(PACKAGE_RUNS)).filter((item) => item.app === app && item.namespace === namespace && item.activityId);
        if (!rowsChecked.has(namespace)) {
            rowsChecked.add(namespace);
            const live = new Set((await records.list<AgentActivity>(ACTIVITY)).filter((row) => !isRunSettled(row.status)).map((row) => row.id));
            for (const launch of launches) {
                if (!launch.settled || launch.rowPending || !live.has(launch.activityId!)) continue;
                launch.rowPending = true;
                await records.put(PACKAGE_RUNS, launch);
            }
        }
        for (const launch of launches.filter((item) => item.rowPending).slice(0, REPAIR_BATCH)) {
            if (!(await records.get<AgentActivity>(ACTIVITY, launch.activityId!))) {
                const { rowPending: _pending, ...kept } = launch;
                await records.put(PACKAGE_RUNS, kept);
                continue;
            }
            const record = await withTenant(namespace, (runner) => {
                if (!runner.getRun) throw new PackagesError('conflict', 'runner-too-old');
                return runner.getRun(launch.id);
            }, launch.runnerId).catch((failure: unknown) => (failure instanceof RunnerError && failure.status === 404 ? 'gone' as const : null));
            if (record === 'gone') {
                const { rowPending: _pending, ...kept } = launch;
                const run = { ...launchedRun(launch, undefined, 'queued'), status: launch.status };
                if (await deps.activity?.update(launch.activityId!, run, launch.decidedBy)) await records.put(PACKAGE_RUNS, kept);
            } else if (record) {
                await trackRun(namespace, launch.runnerId, record).catch(() => undefined);
            }
        }
    }

    /**
     * What the organization switched on, as the runner keeps it (CR-057: its workflows too). CR-074: the workflows only
     * on the runner of its background work, so that none runs twice; on another (its chats) the agents and the tools.
     */
    async function giveActive(namespace: string, runner: RunnerConnection, runnerId: string) {
        if (!runner.setTenantPackages || !runner.packages) return;
        const background = (await records.get<NamespaceRecord>(NAMESPACES, namespace).catch(() => null))?.runnerId;
        const workflows = !background || background === runnerId;
        const choices = await choicesOf(namespace);
        const all = await runner.packages();
        const on = (kind: PackageKind) => all.filter((item) => item.kind === kind && isActive(kind, item.name, isOwnName, choices)).map((item) => item.name).sort();
        // CR-076: told first which of its workflows are off, so that an engine never starts one that is.
        if (workflows) await giveOff(namespace, runner, on('workflow'), all);
        await runner.setTenantPackages({ agents: on('agent'), tools: on('tool'), workflows: workflows ? on('workflow') : [] });
        if (workflows) await packageRules(namespace, runner, on('workflow'));
    }

    /**
     * CR-077: the rules and the times of the workflows of an organization back to those of their package, where its admin
     * changed them before (#44): the workflow decides them, the same on every runner. Its time zone stays its own.
     */
    async function packageRules(namespace: string, runner: RunnerConnection, names: string[]) {
        if (!runner.tenantWorkflow) return;
        for (const name of names) {
            try {
                const view = await runner.tenantWorkflow(name);
                const rules = Object.entries(view.rules?.source ?? {}).filter(([, source]) => source === 'tenant').map(([rule]) => rule);
                if (rules.length && runner.setWorkflowRules) await runner.setWorkflowRules(name, Object.fromEntries(rules.map((rule) => [rule, null])));
                const times = view.triggers.filter((trigger) => trigger.type === 'schedule' && (!trigger.enabled || (trigger.cron !== undefined && trigger.default !== undefined && trigger.cron !== trigger.default)));
                if (times.length && runner.setWorkflowSchedules) await runner.setWorkflowSchedules(name, { schedules: Object.fromEntries(times.map((trigger) => [trigger.id, null])) });
                if (rules.length || times.length) log('workflow rules back to the package', { app, namespace, package: name, rules, times: times.map((trigger) => trigger.id) });
            } catch (failure) {
                log('workflow rules not put back', { app, namespace, package: name, error: String(failure) });
            }
        }
    }

    /** CR-076: the workflows the app declares for an organization (undefined: it declares none, for any). */
    const declaredWorkflows = async (namespace: string): Promise<AppWorkflow[] | undefined> => (deps.workflows ? deps.workflows.list(namespace) : undefined);
    const offWorkflows = async (namespace: string) => new Set((await records.get<SwitchesRecord>(WORKFLOW_SWITCHES, namespace))?.off ?? []);
    /** CR-078: whether the organization moved to its workflows on GitHub issues (their switches are their packages'). */
    const movedOf = async (namespace: string) => Boolean((await records.get<MovesRecord>(GITHUB_ISSUES_MOVES, namespace).catch(() => null))?.moved);
    async function workflowOf(namespace: string, id: string): Promise<{ workflow: AppWorkflow; siblings: AppWorkflow[]; moved: boolean }> {
        const all = await declaredWorkflows(namespace) ?? [];
        const workflow = all.find((item) => item.id === id);
        if (!workflow || (!workflow.engine && !workflow.package)) throw new PackagesError('not-found', 'workflow not found');
        const moved = await movedOf(namespace);
        return { workflow, siblings: all.filter((item) => item.engine && item.engine === workflow.engine && !runsOwn(item, moved)), moved };
    }

    /** CR-076: gives the engines of an organization the workflows it switched off (nothing ever switched: nothing given). */
    async function giveOff(namespace: string, runner: RunnerConnection, engines: string[], given?: RunnerPackage[]) {
        const record = deps.workflows ? await records.get<SwitchesRecord>(WORKFLOW_SWITCHES, namespace) : null;
        if (!record) return;
        const off = new Set(record.off);
        const all = await declaredWorkflows(namespace) ?? [];
        const moved = await movedOf(namespace);
        const field = deps.workflows?.offField;
        const there = given ?? (runner.packages ? await runner.packages() : []);
        for (const engine of engines) {
            // CR-078: those in their own package are not the engine's.
            const own = all.filter((item) => item.engine && !runsOwn(item, moved) && fullNameOf(app, item.engine) === engine);
            if (!own.length) continue;
            const list = workflowsOff(own, off);
            const manifest = there.find((item) => item.kind === 'workflow' && item.name === engine)?.manifest as { config?: Array<{ name: string }> } | undefined;
            if (!field || !runner.setWorkflowConfig || !manifest?.config?.some((item) => item.name === field)) {
                // An engine that cannot be told would go on with them: not with some off.
                if (list.length) throw new PackagesError('conflict', 'engine-too-old');
                continue;
            }
            await runner.setWorkflowConfig(engine, { [field]: list.length ? JSON.stringify(list) : null });
        }
    }

    // ── CR-078: the move to the workflows on GitHub issues ──
    const migrations = new Map<string, Promise<void>>();
    const waitFor = deps.migrationWait ?? { maxMs: 60 * 60_000, pollMs: 15_000 };

    /** The steps of a move, one after the other; the first that fails stops it (said in its state). */
    async function moveNow(namespace: string, runnerId: string, toMove: AppWorkflow[], migration: GitHubIssuesMigration, by?: string): Promise<void> {
        const save = async (extra: Partial<MovesRecord> = {}) => {
            const kept = await records.get<MovesRecord>(GITHUB_ISSUES_MOVES, namespace).catch(() => null);
            await records.put<MovesRecord>(GITHUB_ISSUES_MOVES, { ...(kept ?? {}), ...extra, id: namespace, migration });
        };
        const step = async (name: MigrationStep, work: () => Promise<{ detail?: string; skipped?: boolean } | void>) => {
            const item = migration.steps.find((one) => one.step === name)!;
            item.status = 'running';
            item.at = now().toISOString();
            await save();
            try {
                const done = await work();
                item.status = done?.skipped ? 'skipped' : 'done';
                if (done?.detail) item.detail = done.detail.slice(0, 500);
                await save();
            } catch (failure) {
                item.status = 'failed';
                item.detail = (failure instanceof PackagesError ? [failure.message, ...((failure.extra?.problems as string[] | undefined) ?? (failure.extra?.packages as string[] | undefined) ?? [])].join(': ') : failure instanceof RunnerError ? failure.code : String(failure)).slice(0, 500);
                migration.status = 'failed';
                migration.endedAt = now().toISOString();
                await save();
                log('migration stopped', { app, namespace, step: name, error: item.detail });
                throw failure;
            }
        };
        const engines = [...new Set(toMove.map((item) => fullNameOf(app, item.engine!)))];
        const own = (item: AppWorkflow) => fullNameOf(app, item.package!);
        const how = { confirm: true, ...(by ? { by } : {}) };
        let wasOn: string[] = [];

        await step('prepare', async () => {
            const state = await packages.githubIssues(namespace);
            if (state.reach !== 'ok') throw new PackagesError('conflict', state.reach === 'too-old' ? 'runner-too-old' : state.reach === 'no-runner' ? 'no-runner' : 'runner-unreachable');
            if (!state.connections!.github.complete) throw new PackagesError('conflict', 'connection-github-missing', { problems: state.connections!.github.missing });
            // An engine that runs workflows with no package of their own too would stop them: not moved.
            const staying = (await declaredWorkflows(namespace) ?? []).filter((item) => !item.package && item.engine && engines.includes(fullNameOf(app, item.engine)));
            if (staying.length) throw new PackagesError('conflict', 'engine-runs-others', { problems: staying.map((item) => item.id) });
            const given = await orgPacked(namespace);
            if (!given) throw new PackagesError('conflict', 'packages-not-read');
            const missing = toMove.filter((item) => !given.packed.some((one) => one.fullName === own(item))).map(own);
            if (missing.length) throw new PackagesError('conflict', 'package-missing', { packages: missing });
            await inTurn(runnerId, () => installOn(runnerId, toMove.map((item) => ({ kind: 'workflow' as const, name: own(item) })), how));
            return { detail: toMove.map(own).join(', ') };
        });

        await step('stop', async () => {
            const choices = await choicesOf(namespace);
            const off = await offWorkflows(namespace);
            wasOn = toMove.filter((item) => isActive('workflow', fullNameOf(app, item.engine!), isOwnName, choices) && !off.has(item.id)).map((item) => item.id);
            await save({ wasOn });
            for (const engine of engines) if (isActive('workflow', engine, isOwnName, choices)) await packages.setActive(namespace, 'workflow', engine, false, how);
            // An issue is never of two engines: the new one starts once the old one has no run going nor waiting.
            const started = Date.now();
            for (;;) {
                let going = 0;
                for (const engine of engines) {
                    const runs = await withTenant(namespace, (runner) => (runner.runs ? runner.runs({ origin: engine, limit: 200 }) : Promise.resolve([])));
                    going += runs.filter((run) => run.status === 'queued' || run.status === 'running').length;
                    const view = await withTenant(namespace, (runner) => (runner.tenantWorkflow ? runner.tenantWorkflow(engine) : Promise.resolve(null))).catch(() => null);
                    going += view?.pendingApplies.length ?? 0;
                }
                if (!going) break;
                if (Date.now() - started >= waitFor.maxMs) throw new PackagesError('conflict', 'runs-still-going');
                await sleep(waitFor.pollMs);
            }
            return { detail: wasOn.join(', ') };
        });

        await step('webhook', async () => {
            let address = (await packages.githubIssues(namespace)).webhook ?? null;
            if (!address) address = await packages.rotateConnectionWebhook(namespace, by);
            const url = address?.url;
            if (!url) throw new PackagesError('conflict', 'runner-no-public-url');
            const followed = deps.followWebhook ? await deps.followWebhook({ namespace, workflow: GITHUB_ISSUES, trigger: GITHUB_ISSUES_WEBHOOK, url, ...(by ? { by } : {}) }) : undefined;
            if (followed && !followed.ok) throw new PackagesError('conflict', 'webhook-not-followed', { problems: followed.detail ? [followed.detail] : [] });
            // Nobody moves it: the page shows the address to put in the GitHub App.
            return followed ? { detail: url } : { skipped: true, detail: url };
        });

        await step('start', async () => {
            // From here the switches of its workflows are their packages'.
            await save({ moved: true });
            for (const item of toMove) if (wasOn.includes(item.id)) await packages.setActive(namespace, 'workflow', own(item), true, how);
            return { detail: wasOn.length ? toMove.filter((item) => wasOn.includes(item.id)).map(own).join(', ') : undefined };
        });

        await step('reconcile', async () => {
            const on = toMove.filter((item) => wasOn.includes(item.id));
            if (!on.length) return { skipped: true };
            let launched = 0;
            for (const item of on) launched += (await packages.launchWorkflow(namespace, own(item), {}, by ? { by } : {})).launched.length;
            return { detail: String(launched) };
        });

        await step('remove', async () => {
            const removed: string[] = [];
            const kept: string[] = [];
            for (const engine of engines) {
                try {
                    await packages.uninstall(runnerId, { kind: 'workflow', name: engine }, { platform: true }, how);
                    removed.push(engine);
                } catch (failure) {
                    // Another organization still uses it, or it is gone already: it stays (or is not there), the move is done.
                    if (!(failure instanceof PackagesError && ['workflow-active', 'needed-by', 'not-found'].includes(failure.message))) throw failure;
                    kept.push(`${engine} (${failure.message})`);
                }
            }
            return { detail: [...removed, ...kept].join(', '), ...(removed.length ? {} : { skipped: true }) };
        });

        migration.status = 'done';
        migration.endedAt = now().toISOString();
        await save();
        log('migration done', { app, namespace });
    }

    /** CR-078: a refusal of a runner before 2.19 (it does not know the address) said as such. */
    function tooOld(failure: unknown): never {
        if (failure instanceof RunnerError && failure.status === 404 && failure.code !== 'no-package') throw new PackagesError('conflict', 'runner-too-old');
        return refusal(failure);
    }

    /** CR-057: tells a runner where the app hears of the runs of its workflows, signed with a secret kept here. */
    async function giveNotify(runnerId: string, runner: RunnerConnection) {
        const url = deps.notifyUrl?.(runnerId);
        if (!url || !runner.setNotify || !deps.secrets) return;
        const name = notifySecret(app, runnerId);
        let secret = await deps.secrets.get(name);
        if (!secret) {
            secret = randomBytes(32).toString('hex');
            await deps.secrets.set(name, secret);
        }
        await runner.setNotify({ url, secret });
    }

    /** CR-057: a refusal of the runner about a workflow, said as it is. */
    function refusal(failure: unknown): never {
        if (failure instanceof RunnerError && failure.status < 500 && failure.status !== 401 && failure.status !== 403) {
            throw new PackagesError(failure.status === 400 ? 'invalid' : failure.status === 404 ? 'not-found' : 'conflict', failure.code, failure.problems?.length ? { problems: failure.problems } : undefined);
        }
        throw failure;
    }

    /**
     * CR-057: a run of a workflow the runner made: on the activity log (its row made the first time, as a run of a trigger
     * every member of the organization sees), then kept up to date as the others.
     */
    async function trackRun(namespace: string, runnerId: string, record: RunnerRunRecord, awaitingApply?: boolean): Promise<AgentRun | null> {
        let launch = await records.get<PackageLaunch>(PACKAGE_RUNS, record.runId);
        if (launch && launch.namespace !== namespace) return null;
        if (!launch) {
            const origin = record.origin;
            if (!origin) return null;
            const organization = deps.organizationOf?.(namespace);
            // CR-064 (runner 2.17): the project and the role of the run, as the object of the workflow named them.
            const { project, role } = choiceContext(origin.choice, organization);
            const request: AgentRunRequest = {
                agent: record.name,
                ...(record.command ? { command: record.command } : {}),
                input: {},
                context: { ...(organization ? { organization } : {}), ...(project ? { project } : {}), ...(role ? { role } : {}), refs: { workflow: origin.workflow, trigger: origin.trigger, ...(origin.object ? { object: origin.object } : {}) } },
                caller: { kind: 'trigger', id: `workflow:${origin.workflow}:${origin.trigger}` },
                runId: record.runId,
            };
            launch = {
                id: record.runId, app, namespace, runnerId, kind: 'agent', name: record.name, request, background: true,
                ...(record.session ? { session: record.session } : {}), status: 'queued', at: record.createdAt,
                workflow: { name: origin.workflow, trigger: origin.trigger, ...(origin.object ? { object: origin.object } : {}), ...(origin.step ? { step: origin.step } : {}) },
            };
            const first = launchedRun(launch, undefined, 'queued');
            const row = deps.activity ? await deps.activity.record(first, request, {}).catch(() => null) : null;
            if (row) launch.activityId = row.id;
            await records.put(PACKAGE_RUNS, launch);
        }
        if (awaitingApply !== undefined && Boolean(launch.awaitingApply) !== awaitingApply) launch.awaitingApply = awaitingApply;
        return settle(launch, record);
    }

    /** Gives the runners of the organization (or a given one) what it switched on: what its background one refuses is said. */
    async function push(namespace: string, runnerId?: string) {
        await withTenant(namespace, (runner, id) => giveActive(namespace, runner, id), runnerId);
        if (runnerId) return;
        // CR-074: the others it has a key on, where its chats go or went.
        const record = await records.get<NamespaceRecord>(NAMESPACES, namespace).catch(() => null);
        const others = new Set([...(record?.chatWhere && record.chatWhere !== CLOUD_PLACE ? [record.chatWhere] : []), ...Object.keys(record?.keys ?? {})]);
        others.delete(record?.runnerId ?? '');
        for (const other of others) {
            await withTenant(namespace, (runner, id) => giveActive(namespace, runner, id), other).catch((failure: unknown) => log('packages not given to the runner', { namespace, runner: other, error: String(failure) }));
        }
    }

    /**
     * CR-079: the repositories of the workflows on GitHub issues an organization runs in their own packages that name a
     * version of the contract the runner does not know, as its last round saw them. Undefined when none could be read.
     */
    async function contractRepositories(namespace: string, workflows: AppWorkflow[], moved: boolean): Promise<string[] | undefined> {
        const names = workflows.filter((item) => runsOwn(item, moved)).map((item) => fullNameOf(app, item.package!));
        let read = false;
        const repositories = new Set<string>();
        for (const name of names) {
            const view = await withTenant(namespace, (runner) => (runner.tenantWorkflow ? runner.tenantWorkflow(name) : Promise.resolve(null))).catch(() => null);
            if (!view) continue;
            read = true;
            for (const repository of view.githubIssues?.contract ?? []) repositories.add(repository);
        }
        return read ? [...repositories].sort() : undefined;
    }

    /** The packages an organization sees: those of the app (declared) and those on its runner. */
    async function catalog(namespace: string): Promise<{ views: Array<PackageView & { tools?: string[] }>; runner: PackagesState['runner'] }> {
        const choices = await choicesOf(namespace);
        // CR-078: with the packages of the workflows of this organization; those of another are never seen.
        const mine = [...(await packed()).packed, ...((await orgPacked(namespace))?.packed ?? [])];
        const tenant = await fleet.tenant(namespace).catch(() => null);
        let onRunner: RunnerPackage[] = [];
        if (tenant) {
            const platform = await fleet.platform(tenant.runner.id).catch(() => null);
            onRunner = platform?.connection.packages ? (await platform.connection.packages().catch(() => [])).filter((item) => seenBy(item, { namespace })) : [];
        }
        const out = tenant ? await outOf(tenant.runner.id) : {};
        const views: Array<PackageView & { tools?: string[] }> = onRunner.map((item) => {
            const view = viewOf(item, choices);
            // CR-077: the app has another version of one of its own than the runner: "Update" on its sheet.
            const declared = item.owner === app ? mine.find((one) => one.pkg.kind === item.kind && one.fullName === item.name) : undefined;
            return declared && declared.digest !== item.digest ? { ...view, latest: declared.pkg.version } : view;
        });
        // Those of the app not on the runner (no runner, or not registered yet).
        for (const item of mine) {
            if (views.some((view) => view.kind === item.pkg.kind && view.name === item.fullName)) continue;
            const view = declaredView(item, choices);
            if (!tenant && view.kind !== 'agent') view.needsRunner = true;
            if (out[refKey(view)]) view.uninstalled = true;
            views.push(view);
        }
        // CR-076: what an engine is told of its workflows is not a value for a person to give.
        const offField = deps.workflows?.offField;
        if (offField) {
            for (const view of views) if (view.kind === 'workflow' && view.own && view.config) view.config = view.config.filter((field) => field.name !== offField);
        }
        // Which values of the tools (CR-057: and of the workflows) that ask for some the organization gave (names only).
        if (tenant) {
            for (const view of views) {
                if (view.kind === 'agent' || !view.config?.length || view.status === 'not-registered') continue;
                const read = view.kind === 'workflow' ? tenant.connection.workflowConfig?.bind(tenant.connection) : tenant.connection.toolConfig?.bind(tenant.connection);
                const given = read ? await read(view.name).catch(() => null) : null;
                if (given) view.config = view.config.map((field) => ({ ...field, given: given.fields.some((item) => item.name === field.name && item.given) }));
            }
        }
        views.sort((a, b) => Number(b.own) - Number(a.own) || a.name.localeCompare(b.name));
        return { views, runner: tenant ? { id: tenant.runner.id, name: tenant.runner.name } : null };
    }

    /** A package of the app as the pages show it when it is not on the runner. */
    function declaredView({ pkg, fullName }: Packed, choices: Record<string, boolean>): PackageView {
        const full = (ref: string) => nameIn(pkg.group ?? app, ref);
        const base = {
            kind: pkg.kind, name: fullName, owner: app, own: true, version: pkg.version,
            label: pkg.kind === 'tool' ? pkg.label ?? toolLabel(pkg.name) : pkg.label, description: pkg.description,
            status: 'not-registered' as const, active: isActive(pkg.kind, fullName, isOwnName, choices),
        };
        // CR-078: what the runner 2.19 makes of it: its engine, its agent, its webhook and its times.
        if (isGitHubIssues(pkg)) {
            return {
                ...base, writes: false, type: GITHUB_ISSUES, runtime: 'node24', agents: [GITHUB_ISSUES_AGENT],
                triggers: [{ id: GITHUB_ISSUES_WEBHOOK, type: 'webhook' }, ...(pkg.triggers ?? GITHUB_ISSUES_TRIGGERS).map(({ description: _d, ...trigger }) => trigger)],
                ...workflowExtras({}, pkg.rules),
            };
        }
        if (pkg.kind === 'workflow') return { ...base, writes: false, runtime: pkg.runtime, agents: pkg.agents.map(full), ...(pkg.tools?.length ? { tools: pkg.tools.map(full) } : {}), triggers: pkg.triggers.map(({ description: _d, ...trigger }) => trigger), ...(pkg.config?.length ? { config: pkg.config } : {}), ...workflowExtras(pkg.hooks, pkg.rules) };
        if (pkg.kind === 'agent') return { ...base, writes: false, commands: pkg.commands.map(({ instruction: _i, ...command }) => command), ...(pkg.defaults ? { defaults: pkg.defaults } : {}), ...(pkg.execution === 'harness' ? { execution: 'harness' as const } : {}), ...(pkg.tools?.length ? { tools: pkg.tools.map(full) } : {}), ...(pkg.chat === false || pkg.session ? { chat: false as const } : {}), ...(pkg.session ? { session: true as const } : {}) };
        return { ...base, writes: pkg.effect === 'write', runtime: pkg.runtime, inputSchema: pkg.inputSchema, outputSchema: pkg.outputSchema, ...(pkg.config?.length ? { config: pkg.config } : {}) };
    }

    /** A package on a runner as the pages show it. */
    function viewOf(item: RunnerPackage, choices: Record<string, boolean>): PackageView & { tools?: string[] } {
        const manifest = item.manifest;
        const base = {
            kind: item.kind, name: item.name, owner: item.owner, own: item.owner === app, version: item.version,
            ...(item.installedBy?.length ? { installedBy: item.installedBy.map(({ app: by, version }) => ({ app: by, version })) } : {}),
            // CR-076: the runner does not keep the name of a tool for people: that of the app, else made from its name.
            label: manifest.kind === 'tool' ? (item.owner === app ? toolLabels.get(item.name) : undefined) ?? (manifest as { label?: string }).label ?? toolLabel(manifest.name) : manifest.label,
            description: manifest.description,
            status: item.status, ...(item.problem ? { problem: item.problem } : {}),
            active: isActive(item.kind, item.name, isOwnName, choices),
        };
        if (manifest.kind === 'workflow') {
            const full = (ref: string) => (ref.includes('/') ? ref : `${groupOf(item.name)}/${ref}`);
            const typed = (manifest as { type?: unknown }).type === GITHUB_ISSUES ? { type: GITHUB_ISSUES as typeof GITHUB_ISSUES } : {};
            return { ...base, writes: false, runtime: manifest.runtime, agents: manifest.agents.map(full), ...(manifest.tools.length ? { tools: manifest.tools.map(full) } : {}), triggers: manifest.triggers, ...(manifest.config.length ? { config: manifest.config } : {}), ...workflowExtras(manifest.hooks, manifest.rules), ...typed };
        }
        if (manifest.kind === 'agent') {
            return { ...base, writes: false, commands: manifest.commands.map(({ instruction: _i, ...command }) => command) as PackageView['commands'], ...((manifest as { defaults?: PackageView['defaults'] }).defaults ? { defaults: (manifest as { defaults?: PackageView['defaults'] }).defaults! } : {}), ...(manifest.execution === 'harness' ? { execution: 'harness' as const } : {}), tools: manifest.tools.map((tool) => (tool.includes('/') ? tool : `${groupOf(item.name)}/${tool}`)), ...((manifest as { chat?: boolean }).chat === false ? { chat: false as const } : {}), ...(item.owner === app && sessionAgents.has(item.name) ? { session: true as const } : {}) };
        }
        return { ...base, writes: manifest.effect === 'write', runtime: manifest.runtime, inputSchema: manifest.inputSchema as PackageView['inputSchema'], outputSchema: manifest.outputSchema as PackageView['outputSchema'], ...(manifest.config.length ? { config: manifest.config } : {}) };
    }

    /** A run of the runner as Agentico says one: an agent answers in its envelope (confidence, reason, result), or its own object. */
    function runOf(given: { kind: PackageKind; name: string; request: AgentRunRequest }, ran: RunnerRun, durationMs: number): AgentRun {
        const usage = {
            ...(ran.model ? { model: ran.model } : {}),
            ...(ran.resolvedModel ? { resolvedModel: ran.resolvedModel } : {}),
            ...(ran.paidBy ? { paidBy: ran.paidBy } : {}),
            inputTokens: ran.usage?.inputTokens ?? 0,
            outputTokens: ran.usage?.outputTokens ?? 0,
            ...(typeof ran.usage?.costUsd === 'number' ? { costUsd: ran.usage.costUsd } : {}),
            durationMs,
            fingerprint: `${given.name}#runner`,
        };
        const base = { agent: given.name, command: given.request.command ?? '', fallback: false, usage, attempts: [], at: now().toISOString(), ...(given.request.runId ? { runId: given.request.runId } : {}) };
        if (ran.status === 'no-credit') return { ...base, status: 'error', error: 'unavailable', detail: `no-credit${ran.until ? ` until ${ran.until}` : ''}` };
        if (ran.status === 'error') return { ...base, status: 'error', error: 'unavailable', detail: `${ran.error ?? 'failed'}${ran.problems?.length ? `: ${ran.problems.join('; ')}` : ''}`.slice(0, 300) };
        const status = ran.status === 'below-threshold' ? 'below-threshold' : 'ok';
        if (given.kind === 'tool') return { ...base, status, result: ran.output };
        const output = (ran.output ?? {}) as Record<string, unknown>;
        // An agent made from the registry answers in the envelope; one written as a package may answer its own object
        // (`{ issue, left, next, summary }`): then that is its result.
        const enveloped = 'result' in output && ('confidence' in output || 'reason' in output);
        return {
            ...base,
            status,
            result: enveloped ? output.result : ran.output,
            ...(typeof output.confidence === 'number' ? { confidence: output.confidence } : {}),
            ...(typeof output.reason === 'string' ? { reason: output.reason } : {}),
        };
    }

    return packages;
}

export type AgenticoPackages = ReturnType<typeof createPackages>;

/**
 * CR-064: the project and the role of a run of a workflow, from the choice its object named (runner 2.17). The choice
 * names the project by its key (`<organization>/<project>`, as the choices are written on the runner): the activity
 * keeps the project of the organization as every other run does, its id.
 */
export function choiceContext(choice: { project?: unknown; agent?: unknown } | undefined, organization?: string): { project?: string; role?: string } {
    if (!choice) return {};
    const key = typeof choice.project === 'string' ? choice.project.trim().slice(0, 300) : '';
    const project = organization && key.startsWith(`${organization}/`) ? key.slice(organization.length + 1) : key;
    const role = typeof choice.agent === 'string' ? choice.agent.trim().slice(0, 120) : '';
    return { ...(project ? { project } : {}), ...(role ? { role } : {}) };
}
