// CR-066: the updates available, in the header of the settings. "Update all" with a menu, only when there is one: a
// row per update (what, from → to, "Update", its sheet), all of them one at a time with the outcome of each; a failed
// one stays in the list with its reason. First source: the runners the person administers and that update by
// themselves (runner 2.5); an update is an `AgenticoUpdate`, so other sources (e.g. packages) add rows of their own.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActionButton, Badge, Dropdown, Icon, interpolate } from '@llmnative/react';
import type { AgenticoBackend, AgenticoMe, AgenticoRunnerUpdate } from '../backend/agenticoBackend';
import type { AgenticoDict } from '../i18n/types';
import { useAgenticoI18n } from '../i18n';
import { nameOfHost } from './hostName';
import { failedUpdateMessage, failedUpdateStillHolds, newerVersion } from './runnerUpdateOutcome';

export type AgenticoUpdateOutcome = { ok: true } | { ok: false; error: string };

/** One update available: what, from which version to which, and how to run it (it resolves when it is over). */
export interface AgenticoUpdate {
    id: string;
    /** What is updated (e.g. "Runner · sherpalab"). */
    label: string;
    from: string;
    to: string;
    /** It is going on already (started elsewhere): the menu waits for it. */
    running?: boolean;
    /** The last update failed: its reason. */
    error?: string;
    /** The thing it updates, for the link to its sheet. */
    target: { kind: 'runner'; id: string } | { kind: string; id: string };
    run(): Promise<AgenticoUpdateOutcome>;
}

const reason = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));
const sleep = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });
/** The runner gives up on an update after 15 minutes (`timeout`): a little more here. */
const WAIT_AT_MOST = 16 * 60_000;

/** The update of a runner, from its status and its latest release; `null` when there is none it can make by itself. */
export function runnerUpdateOf(t: AgenticoDict, backend: AgenticoBackend, runner: { id: string; name?: string; url: string }, read: {
    status: { version?: string; image?: { version?: string } | null; updatable?: boolean; update?: AgenticoRunnerUpdate } | null;
    latest: string | null;
}, pollMs = 4000): AgenticoUpdate | null {
    const { status, latest } = read;
    // Only what the person can update from here: a runner that updates by itself (not one of Coolify not linked, or by hand).
    if (!status?.updatable) return null;
    const release = status.image?.version ?? status.version;
    const update = status.update;
    const running = update?.status === 'running';
    const to = running ? update.to : latest && release && newerVersion(latest, release) ? latest : null;
    if (!to || !release) return null;
    const failed = failedUpdateStillHolds(update, release) ? failedUpdateMessage(t, update) : undefined;
    const from = running ? update.from : release;
    return {
        id: `runner:${runner.id}`,
        label: interpolate(t.updatesRunner, { name: runner.name || nameOfHost(runner.url) }),
        from,
        to,
        ...(running ? { running: true } : {}),
        ...(failed ? { error: failed } : {}),
        target: { kind: 'runner', id: runner.id },
        run: async () => {
            const started = Date.now();
            if (!running) {
                try {
                    await backend.runnerUpdates.start(runner.id, to);
                } catch (failure) {
                    return { ok: false, error: reason(failure) };
                }
            }
            // The runner restarts while it updates: its state does not answer for a while, then says how it went.
            for (;;) {
                await sleep(pollMs);
                const state = await backend.runnerUpdates.state(runner.id).catch(() => undefined);
                if (state && state.status !== 'running') {
                    return state.status === 'done' ? { ok: true } : { ok: false, error: failedUpdateMessage(t, state) };
                }
                if (Date.now() - started > WAIT_AT_MOST) return { ok: false, error: interpolate(t.runnerUpdateTimeout, { to }) };
            }
        },
    };
}

/** CR-066: the updates of the runners the person administers (none for whoever does not). */
export function useAgenticoUpdates(backend: AgenticoBackend | undefined, me: AgenticoMe | null | undefined, options: { pollMs?: number } = {}): { updates: AgenticoUpdate[]; reload: () => void } {
    const t = useAgenticoI18n();
    const [updates, setUpdates] = useState<AgenticoUpdate[]>([]);
    const [turn, setTurn] = useState(0);
    const administers = Boolean(me && (me.administers?.runners ?? me.role === 'platform'));
    const pollMs = options.pollMs ?? 4000;
    useEffect(() => {
        if (!backend || !administers) {
            setUpdates([]);
            return undefined;
        }
        let live = true;
        (async () => {
            const runners = await backend.fleet.list().catch(() => []);
            const rows = await Promise.all(runners.map(async (runner) => {
                const [status, latest] = await Promise.all([
                    backend.fleet.status(runner.id).catch(() => null),
                    backend.runnerUpdates.latest(runner.id).catch(() => null),
                ]);
                return runnerUpdateOf(t, backend, runner, { status: status as Parameters<typeof runnerUpdateOf>[3]['status'], latest }, pollMs);
            }));
            if (live) setUpdates(rows.filter((row): row is AgenticoUpdate => row !== null));
        })();
        return () => { live = false; };
    }, [backend, administers, turn, t, pollMs]);
    const reload = useCallback(() => setTurn((value) => value + 1), []);
    return { updates, reload };
}

type RowState = { status: 'running' } | { status: 'done' } | { status: 'failed'; error: string };

/** CR-066: "Update all" and its menu; nothing when there is no update. */
export function AgenticoUpdatesMenu({ updates, onChanged, onOpen }: {
    updates: AgenticoUpdate[];
    /** An update is over: read the updates again. */
    onChanged?: () => void;
    /** The link of a row: the sheet of what it updates. */
    onOpen?: (update: AgenticoUpdate) => void;
}) {
    const t = useAgenticoI18n();
    const [states, setStates] = useState<Record<string, RowState>>({});
    const [all, setAll] = useState(false);
    const waiting = useRef(new Set<string>());
    const shown = updates.filter((update) => states[update.id]?.status !== 'done');

    const runOne = useCallback(async (update: AgenticoUpdate) => {
        if (waiting.current.has(update.id)) return;
        waiting.current.add(update.id);
        setStates((before) => ({ ...before, [update.id]: { status: 'running' } }));
        const outcome = await update.run();
        waiting.current.delete(update.id);
        setStates((before) => ({ ...before, [update.id]: outcome.ok ? { status: 'done' } : { status: 'failed', error: outcome.error } }));
    }, []);
    // One going on already (started from its sheet, or before): wait for how it goes.
    useEffect(() => {
        for (const update of updates) if (update.running && !states[update.id]) void runOne(update).then(() => onChanged?.());
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [updates]);

    if (shown.length === 0) return null;
    const runAll = async () => {
        setAll(true);
        // One at a time: a runner restarts while it updates.
        for (const update of shown) if (states[update.id]?.status !== 'running' && !update.running) await runOne(update);
        setAll(false);
        onChanged?.();
    };

    return (
        <Dropdown
            trigger={(
                <span className="inline-flex items-center gap-1.5">
                    <Icon name="download" size={14} />
                    {t.updatesAll}
                    <Badge variant="warning">{shown.length}</Badge>
                </span>
            )}
            triggerProps={{ 'aria-label': interpolate(t.updatesAllCount, { count: shown.length }) }}
            triggerClassName="inline-flex h-7 items-center rounded-md border border-border px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            closeOnSelect={false}
            position="start"
            menuClassName="w-80 max-w-[90vw]"
            header={<span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.updatesTitle}</span>}
            footer={<ActionButton variant="primary" icon="download" className="w-full" label={t.updatesAll} disabled={all} onClick={() => void runAll()} />}
        >
            <div className="flex flex-col">
                {shown.map((update) => {
                    const state = states[update.id];
                    const busy = state?.status === 'running' || update.running;
                    const error = state?.status === 'failed' ? state.error : state ? undefined : update.error;
                    return (
                        <div key={update.id} className="flex flex-col gap-0.5 border-b border-border/60 px-3 py-2 last:border-b-0" data-update={update.id}>
                            <div className="flex items-center justify-between gap-3">
                                {onOpen ? (
                                    <button type="button" className="min-w-0 truncate text-left text-sm font-medium text-foreground hover:underline" title={t.updatesOpen} onClick={() => onOpen(update)}>{update.label}</button>
                                ) : <span className="min-w-0 truncate text-sm font-medium text-foreground">{update.label}</span>}
                                {busy ? (
                                    <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                                        <Icon name="loader-circle" size={14} className="animate-spin" />
                                        {t.updatesRunning}
                                    </span>
                                ) : (
                                    <ActionButton variant="link" className="!px-0 !py-0 text-sm" label={t.runnerUpdateButton} disabled={all} onClick={() => void runOne(update).then(() => onChanged?.())} />
                                )}
                            </div>
                            <span className="font-mono text-xs text-muted-foreground">{update.from} → {update.to}</span>
                            {error && <span className="text-xs text-destructive">{error}</span>}
                        </div>
                    );
                })}
            </div>
        </Dropdown>
    );
}
