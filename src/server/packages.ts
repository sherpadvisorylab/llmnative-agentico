// CR-054: the packages of the app on its runners (runner 2.7, phase A1). The app declares its agents and tools with the
// interfaces of Agentico; here they become packages and go to every runner of the app — when one is connected, and
// once per start of the server (a deploy): only those changed, and those no longer declared are taken away. Disconnecting
// a runner takes all of them away. Every organization switches on the packages it wants (those of the app are on until
// it says otherwise); Agentico keeps its choices and gives the runner a copy, which the runner enforces. A package runs
// on the runner of the organization, and its outcome is an `AgentRun` like any other.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { RunnerError, type RunnerPackage, type RunnerRun, type RunnerRunEvent, type RunnerRunRecord } from '@llmnative/runner/client';
import { isRunSettled, type AgentRun, type AgentRunRequest, type AgentRunStatus, type AgentWrite } from '../domain/agentRun';
import { activationKey, checkPackage, isActive, toolLabel, type AppPackage, type PackageKind, type PackageSyncReport, type PackageView, type PackagesState, type WorkflowRulesPatch, type WorkflowState } from '../domain/runnerPackages';
import { neededBy, samePackage, uninstallPlan, withNeeds, type MissingPackages, type PackageInstalledOn, type PackageRef, type PackagesInstalled, type PackageUsers, type RunnerPackageItem, type RunnerPackagesState } from '../domain/runnerInstalled';
import { objectOf, switchedWorkflows, workflowsOff, type AppWorkflow, type AppWorkflows, type AppWorkflowView } from '../domain/appWorkflows';
import type { AgentActivityLog } from './activity';
import { packPackage } from './packing';
import type { AgenticoRecords, AgenticoSecrets } from './ports';
import { NAMESPACES, type Fleet, type NamespaceRecord, type RunnerConnection, type RunnerViewer } from './runners';
import { runnerDefaultModel } from '../domain/projectModels';
import { CLOUD_PLACE } from '../domain/projectSettings';

/** The choices of an organization (id: its key), only those different from the default. */
export const PACKAGE_ACTIVATION = 'agentico_package_activation';
/** How the packages of the app last went to a runner (id: the runner). */
export const PACKAGE_SYNC = 'agentico_package_sync';

/** CR-075: the packages of the app somebody took off a runner (id: the runner; `out` by `activationKey`): no sync brings them back. */
export const PACKAGE_CHOICES = 'agentico_runner_packages';
type RunnerChoices = { id: string; out: Record<string, { at: string; by?: string }> };

/** CR-076: the workflows of its app an organization switched off (id: its key). */
export const WORKFLOW_SWITCHES = 'agentico_workflow_switches';
type SwitchesRecord = { id: string; off: string[]; updatedAt?: string; updatedBy?: string };

type ActivationRecord = { id: string; choices: Record<string, boolean>; updatedAt?: string; updatedBy?: string };

/** CR-056: the runs launched on a runner (id: the runId there), until their outcome is on the activity log. */
export const PACKAGE_RUNS = 'agentico_package_runs';

/** CR-059: the failed runs in a row of an object of a workflow (id: `<namespace>|<workflow>|<object>`), as the runner counts them. */
export const WORKFLOW_FAILURES = 'agentico_workflow_failures';

/** CR-057: until when the runs of the workflows of an organization on a runner were read (id: `<namespace>|<runner>`). */
export const WORKFLOW_SYNC = 'agentico_workflow_sync';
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

type Packed = { pkg: AppPackage; fullName: string; archive: Uint8Array; digest: string };

const fullNameOf = (app: string, name: string) => `${app}/${name}`;

/** CR-059: what a workflow shows of `prepare` and of its rules of groups, failures and time. */
const workflowExtras = (hooks: { prepare?: string[] }, rules: { maxPerGroup?: number; failuresToError?: number; runMinutes?: number } | undefined): Pick<PackageView, 'prepares' | 'workflowRules'> => {
    const kept = {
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
    now?: () => Date;
    log?: (event: string, details?: Record<string, unknown>) => void;
}) {
    const { app, fleet, records } = deps;
    const now = deps.now ?? (() => new Date());
    const log = deps.log ?? (() => undefined);

    const toolLabels = new Map(deps.declared().packages.flatMap((pkg) => (pkg.kind === 'tool' && pkg.label ? [[fullNameOf(app, pkg.name), pkg.label] as const] : [])));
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
                    out.push({ pkg, fullName: fullNameOf(app, pkg.name), ...(await packPackage(pkg)) });
                }
                return { packed: out, skipped: refused };
            })();
        }
        return packing;
    };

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

    /** Brings the packages of the app to one runner: only those changed; those no longer declared, or uninstalled there, go. */
    async function syncNow(runnerId: string, runner: RunnerConnection): Promise<PackageSyncReport> {
        const { packed: mine, skipped } = await packed();
        const report: PackageSyncReport = { at: now().toISOString(), runner: runnerId, created: [], replaced: [], unchanged: [], removed: [], refused: [], skipped };
        try {
            if (!runner.packages || !runner.registerPackage || !runner.removePackage) throw new Error('runner-too-old');
            const all = await runner.packages();
            const there = all.filter((item) => item.owner === app);
            const out = await keptOut(runnerId, mine);
            const isOut = (kind: PackageKind, name: string) => !!out[activationKey(kind, name)];
            const left = mine.filter((item) => isOut(item.pkg.kind, item.fullName)).map((item) => item.fullName);
            if (left.length) report.uninstalled = left;
            for (const item of mine) {
                if (isOut(item.pkg.kind, item.fullName)) continue;
                const present = there.find((pkg) => pkg.kind === item.pkg.kind && pkg.name === item.fullName);
                if (present?.digest === item.digest) {
                    report.unchanged.push(item.fullName);
                    continue;
                }
                try {
                    const done = await runner.registerPackage(item.pkg.kind, item.pkg.name, item.archive, item.digest);
                    (done.result === 'created' ? report.created : done.result === 'replaced' ? report.replaced : report.unchanged).push(item.fullName);
                } catch (failure) {
                    if (failure instanceof RunnerError && failure.status === 422) report.refused.push({ name: item.fullName, problems: failure.problems ?? [failure.code] });
                    else throw failure;
                }
            }
            for (const pkg of there) {
                const uninstalled = isOut(pkg.kind, pkg.name);
                if (!uninstalled && mine.some((item) => item.pkg.kind === pkg.kind && item.fullName === pkg.name)) continue;
                // Uninstalled while it could not be taken away: not if a package of another app came to need it meanwhile.
                if (uninstalled && neededBy(pkg, all.map((item) => viewOf(item, {}))).some((user) => !user.name.startsWith(`${app}/`))) continue;
                await runner.removePackage(pkg.kind, pkg.name.slice(app.length + 1));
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
            if (!refs.some((item) => (background || item.kind !== 'workflow') && isActive(item.kind, item.name, app, choices))) continue;
            if (viewer.platform || viewer.namespace === namespace.id) users.organizations.push(deps.organizationOf?.(namespace.id) ?? namespace.id);
            else users.others += 1;
        }
        users.organizations.sort();
        return users;
    }

    /** Installs packages of the app with what they need; `confirm` false: says what comes along, when something does. */
    async function installOn(runnerId: string, targets: PackageRef[], options: { confirm?: boolean; by?: string }): Promise<void> {
        const { packed: mine } = await packed();
        const wanted = withNeeds(targets, mine.map((item) => declaredView(item, {})));
        const { runner, items } = await changeable(runnerId);
        const missing = wanted.filter((ref) => !items.some((item) => samePackage(item, ref)));
        // What is of another app only that app brings to the runner.
        const foreign = missing.filter((ref) => !ref.name.startsWith(`${app}/`));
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
            await runner.registerPackage!(item.pkg.kind, item.pkg.name, item.archive, item.digest).catch((failure: unknown) => {
                if (failure instanceof RunnerError && failure.status === 422) throw new PackagesError('conflict', 'refused', { package: item.fullName, problems: failure.problems ?? [failure.code] });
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
            if (!started) started = packages.syncAll().then(() => undefined, (failure: unknown) => log('packages sync failed', { app, error: String(failure) }));
            return started;
        },
        /** A runner just connected. */
        async connected(runnerId: string): Promise<void> {
            const { connection } = await fleet.platform(runnerId);
            await syncRunner(runnerId, connection);
        },
        /** A runner about to be disconnected: every package of the app leaves it, even those other apps use. */
        async removing(runnerId: string, runner: RunnerConnection): Promise<void> {
            if (!runner.removeAllPackages) return;
            const removed = await runner.removeAllPackages().catch(() => []);
            await records.delete(PACKAGE_SYNC, runnerId);
            await records.delete(PACKAGE_CHOICES, runnerId);
            log('packages removed', { app, runner: runnerId, count: removed.length });
        },

        /** CR-075: what is installed on a runner, for its sheet (who asks administers it: checked by the route). */
        async runnerState(runnerId: string): Promise<RunnerPackagesState> {
            const read = await packagesOn(runnerId);
            if (read.reach !== 'ok') return { reach: read.reach, packages: [] };
            const { packed: mine } = await packed();
            const out = await outOf(runnerId);
            const refused = (await records.get<PackageSyncReport & { id: string }>(PACKAGE_SYNC, runnerId))?.refused ?? [];
            const list: RunnerPackageItem[] = read.items.map((item) => {
                const { kind, name, owner, own, label, description, version, status, problem } = viewOf(item, {});
                const declared = own ? mine.find((one) => one.pkg.kind === kind && one.fullName === name) : undefined;
                const outdated = !!declared && declared.digest !== item.digest;
                const why = problem ?? (outdated ? refused.find((one) => one.name === name)?.problems.join('; ') : undefined);
                return { kind, name, owner, own, label, description, version, state: status === 'broken' ? 'broken' : outdated ? 'outdated' : 'ready', ...(why ? { problem: why } : {}) };
            });
            for (const item of mine) {
                const { kind, name, owner, label, description, version } = declaredView(item, {});
                if (list.some((one) => samePackage(one, { kind, name }))) continue;
                const why = refused.find((one) => one.name === name)?.problems.join('; ');
                const chosen = out[activationKey(kind, name)];
                list.push({ kind, name, owner, own: true, label, description, version, state: 'not-installed', ...(chosen ? { uninstalled: chosen } : why ? { problem: why } : {}) });
            }
            list.sort((a, b) => Number(b.own) - Number(a.own) || a.name.localeCompare(b.name));
            return { reach: 'ok', packages: list };
        },

        /** CR-075: installs a package of the app on a runner, with what it needs (`needs-confirmation`, `install`: all that comes). */
        async install(runnerId: string, target: PackageRef, options: { confirm?: boolean; by?: string } = {}): Promise<void> {
            if (!target.name.startsWith(`${app}/`)) throw new PackagesError('conflict', 'not-own');
            const { packed: mine } = await packed();
            if (!mine.some((item) => item.pkg.kind === target.kind && item.fullName === target.name)) throw new PackagesError('not-found', 'package not found');
            await inTurn(runnerId, () => installOn(runnerId, [target], options));
        },

        /**
         * CR-075: takes a package of the app off a runner, with what nothing else needs any more; it stays off until it is
         * installed again. Refused when another package needs it (`needed-by`, of any app) and for a workflow an organization
         * has on (`workflow-active`); else confirmed first (`needs-confirmation`: `uninstall`, and who has something of it on).
         */
        async uninstall(runnerId: string, target: PackageRef, viewer: RunnerViewer, options: { confirm?: boolean; by?: string } = {}): Promise<void> {
            if (!target.name.startsWith(`${app}/`)) throw new PackagesError('conflict', 'not-own');
            await inTurn(runnerId, async () => {
                const { runner, items } = await changeable(runnerId);
                if (!items.some((item) => samePackage(item, target))) throw new PackagesError('not-found', 'package not found');
                const own = (item: PackageRef) => item.name.startsWith(`${app}/`);
                const { remove, blockedBy } = uninstallPlan(target, items.map((item) => viewOf(item, {})), own);
                if (blockedBy.length) throw new PackagesError('conflict', 'needed-by', { packages: blockedBy });
                const flows = await usersOn(runnerId, remove.filter((item) => item.kind === 'workflow'), viewer);
                if (flows.organizations.length || flows.others) throw new PackagesError('conflict', 'workflow-active', { ...flows });
                if (!options.confirm) throw new PackagesError('conflict', 'needs-confirmation', { uninstall: remove, ...(await usersOn(runnerId, remove, viewer)) });
                // The choice first: what the runner does not give back now goes with the next sync.
                const at = now().toISOString();
                await keepOut(runnerId, { ...(await outOf(runnerId)), ...Object.fromEntries(remove.map((item) => [refKey(item), { at, ...(options.by ? { by: options.by } : {}) }])) });
                for (const item of remove) await runner.removePackage!(item.kind, item.name.slice(app.length + 1));
                await pushAll(runnerId);
                log('packages uninstalled', { app, runner: runnerId, packages: remove.map((item) => item.name), ...(options.by ? { by: options.by } : {}) });
            });
        },

        /** CR-075: where each package is installed, among the runners given (those who asks may see). */
        async installedOn(runners: Array<{ id: string; name: string; manage: boolean }>): Promise<PackagesInstalled> {
            const answer: PackagesInstalled = { installed: {}, unread: [] };
            const late = () => new Promise<{ reach: 'unreachable' }>((done) => { setTimeout(() => done({ reach: 'unreachable' }), READ_MS).unref?.(); });
            const reads = await Promise.all(runners.map(async (runner) => ({ runner, read: await Promise.race([packagesOn(runner.id), late()]) })));
            for (const { runner: { id, name, manage }, read } of reads) {
                if (read.reach !== 'ok') {
                    answer.unread.push(name);
                    continue;
                }
                for (const item of read.items) {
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
            return withNeeds(used, views).filter((ref) => !items.some((item) => samePackage(item, ref))).map((ref) => ({
                ...ref, label: views.find((item) => samePackage(item, ref))?.label ?? ref.name, own: ref.name.startsWith(`${app}/`),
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
            const running = workflows?.map((item): AppWorkflowView => {
                const engine = fullNameOf(app, item.engine);
                return {
                    id: item.id, name: item.name, ...(item.description ? { description: item.description } : {}), engine, agents: item.agents,
                    projects: item.projects.map(({ id, name }) => ({ id, name })),
                    active: !off.has(item.id) && views.some((view) => view.kind === 'workflow' && view.name === engine && view.active),
                };
            });
            return { packages: views, runner, editable, ...(sync ? { sync: report as PackageSyncReport } : {}), ...(running ? { workflows: running } : {}) };
        },

        /**
         * CR-076: switches a workflow the app declares on or off for an organization. The first on switches its engine on
         * (with its refusals and confirmations, as `setActive`), the last off switches it off; else the engine, which goes
         * on with the others, is told which are off. Nothing is kept of a switch the runner did not take.
         */
        async setWorkflow(namespace: string, id: string, active: boolean, options: { confirm?: boolean; by?: string } = {}): Promise<PackagesState> {
            const { workflow, siblings } = await workflowOf(namespace, id);
            const engine = fullNameOf(app, workflow.engine);
            const engineWasOn = isActive('workflow', engine, app, await choicesOf(namespace));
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
            const { workflow } = await workflowOf(namespace, id);
            const engine = fullNameOf(app, workflow.engine);
            if ((await offWorkflows(namespace)).has(id) || !isActive('workflow', engine, app, await choicesOf(namespace))) throw new PackagesError('conflict', 'not-active');
            const done: Awaited<ReturnType<typeof packages.launchWorkflow>> = { launched: [], skipped: [] };
            for (const project of workflow.projects) {
                if (!project.event) continue;
                const part = await packages.launchWorkflow(namespace, engine, project.event, options);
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
                    const agents = view.agents ?? [];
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
        },

        /** The packages on every runner of the app (the page MCP chooses among them): none switched on here. */
        async everywhere(): Promise<PackageView[]> {
            const out = new Map<string, PackageView>();
            for (const { connection } of await fleet.platforms()) {
                if (!connection.packages) continue;
                for (const item of await connection.packages().catch(() => [])) out.set(`${item.kind}:${item.name}`, { ...viewOf(item, {}), active: false });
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
            const own = declared ? (await workflowOf(namespace, declared)).workflow : undefined;
            if (own && fullNameOf(app, own.engine) !== name) throw new PackagesError('not-found', 'workflow not found');
            const active = isActive('workflow', name, app, await choicesOf(namespace)) && !(declared && (await offWorkflows(namespace)).has(declared));
            const tenant = await fleet.tenant(namespace).catch(() => null);
            const runnerRef = tenant ? { id: tenant.runner.id, name: tenant.runner.name } : null;
            const empty: WorkflowState = { name, active, editable, triggers: [], pendingApplies: [], runs: [], runner: runnerRef, capable: false };
            if (!tenant?.connection.tenantWorkflow) return empty;
            const view = await withTenant(namespace, (runner) => runner.tenantWorkflow!(name)).catch((failure: unknown) => {
                if (failure instanceof RunnerError && failure.status === 404) return null;
                throw failure;
            });
            if (!view) return { ...empty, capable: true };
            const read = tenant.connection.runs ? await withTenant(namespace, (runner) => runner.runs!({ origin: name, limit: own ? 200 : 20 })).catch(() => []) : [];
            const listed = own ? read.filter((record) => objectOf(own, record.origin?.object)).slice(0, 20) : read;
            const pendingApplies = own ? view.pendingApplies.filter((item) => objectOf(own, item.key)) : view.pendingApplies;
            const waiting = new Set(view.pendingApplies.map((item) => item.runId));
            // What the runner made by itself goes on the activity log too (nobody may have been told).
            const failures = new Map<string, { count: number; of: number }>();
            for (const record of listed) {
                const run = await trackRun(namespace, tenant.runner.id, record, waiting.has(record.runId)).catch(() => null);
                if (run?.workflowFailures) failures.set(record.runId, run.workflowFailures);
            }
            return {
                name, active: own ? active && view.active : view.active, editable, capable: true, runner: runnerRef,
                // The address of a webhook is for whoever may edit: whoever has it starts the workflow (its `verify` still checks).
                triggers: view.triggers.map(({ url, path, ...trigger }) => ({ ...trigger, ...(editable && url ? { url } : {}), ...(editable && path ? { path } : {}) })),
                pendingApplies,
                // #44 (runner 2.15): the rules of the organization over the manifest's.
                ...(view.rules ? { rules: view.rules } : {}),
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
            await withTenant(namespace, (runner) => {
                if (!runner.rotateWebhook) throw new PackagesError('conflict', 'runner-too-old');
                return runner.rotateWebhook(name, trigger);
            }).catch(refusal);
            log('workflow webhook rotated', { app, namespace, package: name, trigger, ...(by ? { by } : {}) });
            return packages.workflow(namespace, name, true);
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
            const last = resyncAt.get(namespace) ?? 0;
            if (!force && now().getTime() - last < RESYNC_MS) return;
            resyncAt.set(namespace, now().getTime());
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
            } catch (failure) {
                log('workflow runs not read again', { app, namespace, error: String(failure) });
            }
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
        const changed = run.status !== launch.status || (ends(record.status) && !launch.settled);
        if (changed || decidedBy) {
            const row = launch.activityId && deps.activity ? await deps.activity.update(launch.activityId, run, launch.decidedBy) : null;
            const next: PackageLaunch = { ...launch, status: run.status, settled: isRunSettled(run.status) && run.status !== 'needs-approval' };
            await records.put(PACKAGE_RUNS, next).catch(() => undefined);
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
        const on = (kind: PackageKind) => all.filter((item) => item.kind === kind && isActive(kind, item.name, app, choices)).map((item) => item.name).sort();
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
    async function workflowOf(namespace: string, id: string): Promise<{ workflow: AppWorkflow; siblings: AppWorkflow[] }> {
        const all = await declaredWorkflows(namespace) ?? [];
        const workflow = all.find((item) => item.id === id);
        if (!workflow) throw new PackagesError('not-found', 'workflow not found');
        return { workflow, siblings: all.filter((item) => item.engine === workflow.engine) };
    }

    /** CR-076: gives the engines of an organization the workflows it switched off (nothing ever switched: nothing given). */
    async function giveOff(namespace: string, runner: RunnerConnection, engines: string[], given?: RunnerPackage[]) {
        const record = deps.workflows ? await records.get<SwitchesRecord>(WORKFLOW_SWITCHES, namespace) : null;
        if (!record) return;
        const off = new Set(record.off);
        const all = await declaredWorkflows(namespace) ?? [];
        const there = given ?? (runner.packages ? await runner.packages() : []);
        for (const engine of engines) {
            const own = all.filter((item) => fullNameOf(app, item.engine) === engine);
            if (!own.length) continue;
            const list = workflowsOff(own, off);
            const manifest = there.find((item) => item.kind === 'workflow' && item.name === engine)?.manifest as { config?: Array<{ name: string }> } | undefined;
            if (!runner.setWorkflowConfig || !manifest?.config?.some((field) => field.name === deps.workflows!.offField)) {
                // An engine that cannot be told would go on with them: not with some off.
                if (list.length) throw new PackagesError('conflict', 'engine-too-old');
                continue;
            }
            await runner.setWorkflowConfig(engine, { [deps.workflows!.offField]: list.length ? JSON.stringify(list) : null });
        }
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

    /** The packages an organization sees: those of the app (declared) and those on its runner. */
    async function catalog(namespace: string): Promise<{ views: Array<PackageView & { tools?: string[] }>; runner: PackagesState['runner'] }> {
        const choices = await choicesOf(namespace);
        const { packed: mine } = await packed();
        const tenant = await fleet.tenant(namespace).catch(() => null);
        let onRunner: RunnerPackage[] = [];
        if (tenant) {
            const platform = await fleet.platform(tenant.runner.id).catch(() => null);
            onRunner = platform?.connection.packages ? await platform.connection.packages().catch(() => []) : [];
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
        if (deps.workflows) {
            for (const view of views) if (view.kind === 'workflow' && view.own && view.config) view.config = view.config.filter((field) => field.name !== deps.workflows!.offField);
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
        const full = (ref: string) => (ref.includes('/') ? ref : `${app}/${ref}`);
        const base = {
            kind: pkg.kind, name: fullName, owner: app, own: true, version: pkg.version,
            label: pkg.kind === 'tool' ? pkg.label ?? toolLabel(pkg.name) : pkg.label, description: pkg.description,
            status: 'not-registered' as const, active: isActive(pkg.kind, fullName, app, choices),
        };
        if (pkg.kind === 'workflow') return { ...base, writes: false, runtime: pkg.runtime, agents: pkg.agents.map(full), ...(pkg.tools?.length ? { tools: pkg.tools.map(full) } : {}), triggers: pkg.triggers.map(({ description: _d, ...trigger }) => trigger), ...(pkg.config?.length ? { config: pkg.config } : {}), ...workflowExtras(pkg.hooks, pkg.rules) };
        if (pkg.kind === 'agent') return { ...base, writes: false, commands: pkg.commands.map(({ instruction: _i, ...command }) => command), ...(pkg.defaults ? { defaults: pkg.defaults } : {}), ...(pkg.execution === 'harness' ? { execution: 'harness' as const } : {}), ...(pkg.tools?.length ? { tools: pkg.tools.map(full) } : {}), ...(pkg.chat === false ? { chat: false as const } : {}) };
        return { ...base, writes: pkg.effect === 'write', runtime: pkg.runtime, inputSchema: pkg.inputSchema, outputSchema: pkg.outputSchema, ...(pkg.config?.length ? { config: pkg.config } : {}) };
    }

    /** A package on a runner as the pages show it. */
    function viewOf(item: RunnerPackage, choices: Record<string, boolean>): PackageView & { tools?: string[] } {
        const manifest = item.manifest;
        const base = {
            kind: item.kind, name: item.name, owner: item.owner, own: item.owner === app, version: item.version,
            // CR-076: the runner does not keep the name of a tool for people: that of the app, else made from its name.
            label: manifest.kind === 'tool' ? (item.owner === app ? toolLabels.get(item.name) : undefined) ?? (manifest as { label?: string }).label ?? toolLabel(manifest.name) : manifest.label,
            description: manifest.description,
            status: item.status, ...(item.problem ? { problem: item.problem } : {}),
            active: isActive(item.kind, item.name, app, choices),
        };
        if (manifest.kind === 'workflow') {
            const full = (ref: string) => (ref.includes('/') ? ref : `${item.owner}/${ref}`);
            return { ...base, writes: false, runtime: manifest.runtime, agents: manifest.agents.map(full), ...(manifest.tools.length ? { tools: manifest.tools.map(full) } : {}), triggers: manifest.triggers, ...(manifest.config.length ? { config: manifest.config } : {}), ...workflowExtras(manifest.hooks, manifest.rules) };
        }
        if (manifest.kind === 'agent') {
            return { ...base, writes: false, commands: manifest.commands.map(({ instruction: _i, ...command }) => command) as PackageView['commands'], ...((manifest as { defaults?: PackageView['defaults'] }).defaults ? { defaults: (manifest as { defaults?: PackageView['defaults'] }).defaults! } : {}), ...(manifest.execution === 'harness' ? { execution: 'harness' as const } : {}), tools: manifest.tools.map((tool) => (tool.includes('/') ? tool : `${item.owner}/${tool}`)), ...((manifest as { chat?: boolean }).chat === false ? { chat: false as const } : {}) };
        }
        return { ...base, writes: manifest.effect === 'write', runtime: manifest.runtime, inputSchema: manifest.inputSchema as PackageView['inputSchema'], outputSchema: manifest.outputSchema as PackageView['outputSchema'], ...(manifest.config.length ? { config: manifest.config } : {}) };
    }

    /** A run of the runner as Agentico says one: an agent answers in its envelope (confidence, reason, result), or its own object. */
    function runOf(given: { kind: PackageKind; name: string; request: AgentRunRequest }, ran: RunnerRun, durationMs: number): AgentRun {
        const usage = {
            ...(ran.model ? { model: ran.model } : {}),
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
