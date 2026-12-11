// CR-054: the packages of the app on its runners (runner 2.7, phase A1). The app declares its agents and tools with the
// interfaces of Agentico; here they become packages and go to every runner of the app — when one is connected, and
// once per start of the server (a deploy): only those changed, and those no longer declared are taken away. Disconnecting
// a runner takes all of them away. Every organization switches on the packages it wants (those of the app are on until
// it says otherwise); Agentico keeps its choices and gives the runner a copy, which the runner enforces. A package runs
// on the runner of the organization, and its outcome is an `AgentRun` like any other.
import { createHash, randomBytes } from 'node:crypto';
import { RunnerError, type RunnerPackage, type RunnerRun, type RunnerRunEvent, type RunnerRunRecord } from '@llmnative/runner/client';
import { isRunSettled, type AgentRun, type AgentRunRequest, type AgentRunStatus, type AgentWrite } from '../domain/agentRun';
import { activationKey, checkPackage, isActive, type AppPackage, type PackageKind, type PackageSyncReport, type PackageView, type PackagesState } from '../domain/runnerPackages';
import type { AgentActivityLog } from './activity';
import { packPackage } from './packing';
import type { AgenticoRecords } from './ports';
import { NAMESPACES, type Fleet, type NamespaceRecord, type RunnerConnection } from './runners';

/** The choices of an organization (id: its key), only those different from the default. */
export const PACKAGE_ACTIVATION = 'agentico_package_activation';
/** How the packages of the app last went to a runner (id: the runner). */
export const PACKAGE_SYNC = 'agentico_package_sync';

type ActivationRecord = { id: string; choices: Record<string, boolean>; updatedAt?: string; updatedBy?: string };

/** CR-056: the runs launched on a runner (id: the runId there), until their outcome is on the activity log. */
export const PACKAGE_RUNS = 'agentico_package_runs';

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
const noRunner = () => new PackagesError('no-runner', 'no-runner');

export function createPackages(deps: {
    app: string;
    /** The packages the app declares, and what it could not make a package of (and why). */
    declared: () => { packages: AppPackage[]; skipped: Array<{ name: string; reason: string }> };
    fleet: Fleet;
    records: AgenticoRecords;
    activity?: AgentActivityLog | null;
    now?: () => Date;
    log?: (event: string, details?: Record<string, unknown>) => void;
}) {
    const { app, fleet, records } = deps;
    const now = deps.now ?? (() => new Date());
    const log = deps.log ?? (() => undefined);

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

    /** Brings the packages of the app to one runner: only those changed; those no longer declared go. */
    async function syncRunner(runnerId: string, runner: RunnerConnection): Promise<PackageSyncReport> {
        const { packed: mine, skipped } = await packed();
        const report: PackageSyncReport = { at: now().toISOString(), runner: runnerId, created: [], replaced: [], unchanged: [], removed: [], refused: [], skipped };
        try {
            if (!runner.packages || !runner.registerPackage || !runner.removePackage) throw new Error('runner-too-old');
            const there = (await runner.packages()).filter((item) => item.owner === app);
            for (const item of mine) {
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
                if (mine.some((item) => item.pkg.kind === pkg.kind && item.fullName === pkg.name)) continue;
                await runner.removePackage(pkg.kind, pkg.name.slice(app.length + 1));
                report.removed.push(pkg.name);
            }
        } catch (failure) {
            report.error = failure instanceof RunnerError ? failure.code : failure instanceof Error ? failure.message : 'failed';
        }
        await records.put(PACKAGE_SYNC, { id: runnerId, ...report });
        log('packages synced', { app, runner: runnerId, created: report.created.length, replaced: report.replaced.length, removed: report.removed.length, refused: report.refused.length, ...(report.error ? { error: report.error } : {}) });
        // What the organizations on it switched on, given again (a package new on the runner is on for them by default).
        if (!report.error) {
            for (const namespace of await records.list<NamespaceRecord>(NAMESPACES)) {
                if (namespace.runnerId === runnerId || namespace.keys?.[runnerId]) await push(namespace.id, runnerId).catch(() => undefined);
            }
        }
        return report;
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
            log('packages removed', { app, runner: runnerId, count: removed.length });
        },

        /** What the pages show to an organization: the packages of the app and those of its runner, with what is on. */
        async state(namespace: string, editable: boolean): Promise<PackagesState> {
            const { views, runner } = await catalog(namespace);
            const sync = runner ? await records.get<PackageSyncReport & { id: string }>(PACKAGE_SYNC, runner.id) : null;
            const { id: _id, ...report } = sync ?? { id: '' };
            return { packages: views, runner, editable, ...(sync ? { sync: report as PackageSyncReport } : {}) };
        },

        /**
         * Switches a package on or off for an organization. Switching on an agent switches on its tools; a tool that asks
         * for a configuration needs it first; switching off a tool an active agent uses asks to confirm (`confirm`), then
         * switches the agent off too.
         */
        async setActive(namespace: string, kind: PackageKind, name: string, active: boolean, options: { confirm?: boolean; by?: string } = {}): Promise<PackagesState> {
            const { views } = await catalog(namespace);
            const view = views.find((item) => item.kind === kind && item.name === name);
            if (!view) throw new PackagesError('not-found', 'package not found');
            const choices = { ...(await choicesOf(namespace)) };
            const set = (itemKind: PackageKind, itemName: string, value: boolean) => {
                choices[activationKey(itemKind, itemName)] = value;
            };
            if (active) {
                if (view.config?.some((field) => field.required !== false && !field.given)) throw new PackagesError('conflict', 'needs-config', { fields: view.config.filter((field) => field.required !== false && !field.given).map((field) => field.name) });
                set(kind, name, true);
                for (const tool of view.tools ?? []) set('tool', tool, true);
            } else {
                const users = kind === 'tool' ? views.filter((item) => item.kind === 'agent' && item.active && item.tools?.includes(name)) : [];
                if (users.length && !options.confirm) throw new PackagesError('conflict', 'needs-confirmation', { agents: users.map((item) => item.name) });
                set(kind, name, false);
                for (const user of users) set('agent', user.name, false);
            }
            await records.put<ActivationRecord>(PACKAGE_ACTIVATION, { id: namespace, choices, updatedAt: now().toISOString(), ...(options.by ? { updatedBy: options.by } : {}) });
            log('package switched', { app, namespace, kind, package: name, active, ...(options.by ? { by: options.by } : {}) });
            await push(namespace).catch((failure: unknown) => log('packages not given to the runner', { namespace, error: String(failure) }));
            return packages.state(namespace, true);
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

        /** Which values of a tool the organization gave (never the values). */
        async toolConfig(namespace: string, name: string) {
            return withTenant(namespace, (runner) => {
                if (!runner.toolConfig) throw new PackagesError('conflict', 'runner-too-old');
                return runner.toolConfig(name);
            });
        },
        /** Gives the runner the values of a tool for the organization: they stay there, never here. */
        async setToolConfig(namespace: string, name: string, values: Record<string, string | null>) {
            const view = await withTenant(namespace, (runner) => {
                if (!runner.setToolConfig) throw new PackagesError('conflict', 'runner-too-old');
                return runner.setToolConfig(name, values);
            });
            log('tool configured', { app, namespace, package: name });
            return view;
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
                    kind: given.kind,
                    name: given.name,
                    ...(request.command ? { command: request.command } : {}),
                    input: request.input,
                    context: contextOf(request),
                    options: {
                        ...(request.options?.effort ? { effort: request.options.effort } : {}),
                        ...(session ? { session } : {}),
                        // A tool of the chat runs once the person approved it there.
                        ...(given.kind === 'tool' ? { holdWrites: false } : {}),
                    },
                }, { async: true });
            };
            const started = await withTenant(namespace, async (runner, runnerId) => {
                try {
                    return { answer: await ask(runner), runnerId };
                } catch (failure) {
                    if (failure instanceof RunnerError && failure.code === 'not-active') {
                        await giveActive(namespace, runner);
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
                    kind: given.kind,
                    name: given.name,
                    ...(request.command ? { command: request.command } : {}),
                    input: request.input,
                    context: contextOf(request),
                    ...(request.options?.effort ? { options: { effort: request.options.effort } } : {}),
                }) as Promise<RunnerRun>;
            };
            let ran: RunnerRun;
            try {
                ran = await withTenant(namespace, async (runner) => {
                    try {
                        return await ask(runner);
                    } catch (failure) {
                        // Its copy of what is on may be behind (never given yet): given again, once.
                        if (failure instanceof RunnerError && failure.code === 'not-active') {
                            await giveActive(namespace, runner);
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
        const writes: AgentWrite[] | undefined = ran.writes?.map((write) => ({
            tool: write.tool, input: write.input, id: write.id, status: write.status,
            ...(write.output !== undefined ? { output: write.output } : {}), ...(write.error ? { error: write.error } : {}), ...(write.reason ? { reason: write.reason } : {}),
        }));
        const statusOf: AgentRunStatus = ran.status === 'needs-approval' ? 'needs-approval' : ran.status === 'cancelled' ? 'cancelled' : run.status;
        return { ...run, status: statusOf, at: launch.at, runner, ...(writes?.length ? { writes } : {}), ...(launch.activityId ? { activityId: launch.activityId } : {}) };
    }

    /** The state of a run the runner gave: kept, and written on the activity log once it changed. */
    async function settle(launch: PackageLaunch, record: { status: RunnerRunRecord['status']; result?: RunnerRun }, decidedBy?: string): Promise<AgentRun> {
        if (decidedBy) launch.decidedBy = decidedBy;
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

    /** What the organization switched on, as the runner keeps it. */
    async function giveActive(namespace: string, runner: RunnerConnection) {
        if (!runner.setTenantPackages || !runner.packages) return;
        const choices = await choicesOf(namespace);
        const all = await runner.packages();
        const on = (kind: PackageKind) => all.filter((item) => item.kind === kind && isActive(kind, item.name, app, choices)).map((item) => item.name).sort();
        await runner.setTenantPackages({ agents: on('agent'), tools: on('tool') });
    }

    /** Gives the runner of the organization (or a given one) what it switched on. */
    async function push(namespace: string, runnerId?: string) {
        await withTenant(namespace, (runner) => giveActive(namespace, runner), runnerId);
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
        const views: Array<PackageView & { tools?: string[] }> = onRunner.map((item) => viewOf(item, choices));
        // Those of the app not on the runner (no runner, or not registered yet).
        for (const item of mine) {
            if (views.some((view) => view.kind === item.pkg.kind && view.name === item.fullName)) continue;
            const pkg = item.pkg;
            const base = {
                kind: pkg.kind, name: item.fullName, owner: app, own: true, version: pkg.version,
                label: pkg.kind === 'agent' ? pkg.label : pkg.name, description: pkg.description,
                status: 'not-registered' as const, active: isActive(pkg.kind, item.fullName, app, choices),
            };
            if (pkg.kind === 'agent') views.push({ ...base, writes: false, commands: pkg.commands.map(({ instruction: _i, ...command }) => command), ...(pkg.execution === 'harness' ? { execution: 'harness' as const } : {}), ...(pkg.tools?.length ? { tools: pkg.tools.map((tool) => (tool.includes('/') ? tool : `${app}/${tool}`)) } : {}) });
            else views.push({ ...base, writes: pkg.effect === 'write', runtime: pkg.runtime, inputSchema: pkg.inputSchema, outputSchema: pkg.outputSchema, ...(pkg.config?.length ? { config: pkg.config } : {}), ...(!tenant ? { needsRunner: true } : {}) });
        }
        // Which values of the tools that ask for some the organization gave (names only).
        if (tenant?.connection.toolConfig) {
            for (const view of views) {
                if (view.kind !== 'tool' || !view.config?.length || view.status === 'not-registered') continue;
                const given = await tenant.connection.toolConfig(view.name).catch(() => null);
                if (given) view.config = view.config.map((field) => ({ ...field, given: given.fields.some((item) => item.name === field.name && item.given) }));
            }
        }
        views.sort((a, b) => Number(b.own) - Number(a.own) || a.name.localeCompare(b.name));
        return { views, runner: tenant ? { id: tenant.runner.id, name: tenant.runner.name } : null };
    }

    /** A package on a runner as the pages show it. */
    function viewOf(item: RunnerPackage, choices: Record<string, boolean>): PackageView & { tools?: string[] } {
        const manifest = item.manifest;
        const base = {
            kind: item.kind, name: item.name, owner: item.owner, own: item.owner === app, version: item.version,
            label: manifest.kind === 'agent' ? manifest.label : manifest.name,
            description: manifest.description,
            status: item.status, ...(item.problem ? { problem: item.problem } : {}),
            active: isActive(item.kind, item.name, app, choices),
        };
        if (manifest.kind === 'agent') {
            return { ...base, writes: false, commands: manifest.commands.map(({ instruction: _i, ...command }) => command) as PackageView['commands'], ...(manifest.execution === 'harness' ? { execution: 'harness' as const } : {}), tools: manifest.tools.map((tool) => (tool.includes('/') ? tool : `${item.owner}/${tool}`)) };
        }
        return { ...base, writes: manifest.effect === 'write', runtime: manifest.runtime, inputSchema: manifest.inputSchema as PackageView['inputSchema'], outputSchema: manifest.outputSchema as PackageView['outputSchema'], ...(manifest.config.length ? { config: manifest.config } : {}) };
    }

    /** A run of the runner as Agentico says one: an agent answers in its envelope (confidence, reason, result). */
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
        return {
            ...base,
            status,
            result: output.result,
            ...(typeof output.confidence === 'number' ? { confidence: output.confidence } : {}),
            ...(typeof output.reason === 'string' ? { reason: output.reason } : {}),
        };
    }

    return packages;
}

export type AgenticoPackages = ReturnType<typeof createPackages>;
