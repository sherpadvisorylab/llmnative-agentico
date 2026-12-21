// CR-080: the workers of an organization in real time, for a page of activity: a box per worker of each runner, free
// or with the agent at work, what it works on and for how long. A click opens the detail of the turn with what the agent
// writes live. Only events: the stream is open while the boxes are shown and the page is visible, closed otherwise.
import React, { useEffect, useRef, useState } from 'react';
import { ActionButton, Icon, Modal, interpolate, useI18n } from '@llmnative/react';
import type { AgenticoBackend } from '../backend/agenticoBackend';
import { durationText } from '../domain/objectRuns';
import { applyWorkerTurn, isWorkerTurnLive, workerSlots, type WorkerSlot, type WorkerTurn, type WorkersState } from '../domain/workerTurns';
import { useAgenticoI18n } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { RunLive } from './RunLive';

/** How long before the stream is asked again after it dropped. */
const RETRY_MS = 3_000;
/** A burst of turns (several start together): `onChange` once. */
const CHANGE_MS = 500;

/** Whether the page is shown (a hidden tab holds no stream). */
function usePageVisible(): boolean {
    const [visible, setVisible] = useState(() => typeof document === 'undefined' || document.visibilityState !== 'hidden');
    useEffect(() => {
        if (typeof document === 'undefined') return;
        const changed = () => setVisible(document.visibilityState !== 'hidden');
        document.addEventListener('visibilitychange', changed);
        return () => document.removeEventListener('visibilitychange', changed);
    }, []);
    return visible;
}

export interface AgenticoWorkersValue {
    /** `null` until the stream gave its state. */
    state: WorkersState | null;
    /** The stream dropped and is asked again. */
    offline: boolean;
    /** The last version of each turn seen, also once ended (the detail of a turn that was open). */
    seen: ReadonlyMap<string, WorkerTurn>;
}

/**
 * CR-080: the workers of the organization of `backend`, as their turns start and end: the stream is open while the
 * component is mounted and the page visible, asked again when it drops. `onChange` when a turn starts or ends.
 */
export function useAgenticoWorkers(backend: AgenticoBackend | undefined, onChange?: (turn: WorkerTurn) => void): AgenticoWorkersValue {
    const visible = usePageVisible();
    const [state, setState] = useState<WorkersState | null>(null);
    const [offline, setOffline] = useState(false);
    const [seen, setSeen] = useState<ReadonlyMap<string, WorkerTurn>>(new Map());
    const changed = useRef(onChange);
    changed.current = onChange;
    const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
    useEffect(() => {
        const workers = backend?.activity?.workers;
        if (!workers || !visible) return;
        const abort = new AbortController();
        /** The turns at work, as the stream told them. */
        const working = new Set<string>();
        const notify = (turn: WorkerTurn) => {
            clearTimeout(pending.current);
            pending.current = setTimeout(() => changed.current?.(turn), CHANGE_MS);
        };
        void (async () => {
            while (!abort.signal.aborted) {
                try {
                    for await (const item of workers(abort.signal)) {
                        setOffline(false);
                        if (item.type === 'state') {
                            working.clear();
                            for (const turn of item.state.turns) working.add(turn.id);
                            setState(item.state);
                            setSeen((current) => {
                                const next = new Map(current);
                                for (const turn of item.state.turns) next.set(turn.id, turn);
                                return next;
                            });
                            continue;
                        }
                        const turn = item.turn;
                        // Started or ended since it was seen: the host is told.
                        const was = working.has(turn.id);
                        if (isWorkerTurnLive(turn)) working.add(turn.id);
                        else working.delete(turn.id);
                        setState((current) => (current ? { ...current, turns: applyWorkerTurn(current.turns, turn) } : current));
                        setSeen((current) => new Map(current).set(turn.id, turn));
                        if (was !== working.has(turn.id)) notify(turn);
                    }
                } catch {
                    // Dropped: asked again below.
                }
                if (abort.signal.aborted) break;
                setOffline(true);
                await new Promise((done) => setTimeout(done, RETRY_MS));
            }
        })();
        return () => { abort.abort(); clearTimeout(pending.current); };
    }, [backend, visible]);
    return { state, offline, seen };
}

/** Now, every second while a turn is at work (its time in the box); no clock when all are free. */
function useNow(running: boolean): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!running) return;
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), 1_000);
        return () => clearInterval(timer);
    }, [running]);
    return now;
}

const since = (turn: WorkerTurn, now: number) => durationText(Math.max(0, now - Date.parse(turn.at)));

export interface AgenticoWorkersProps {
    /** The server of Agentico; absent: that of the provider. */
    backend?: AgenticoBackend;
    /** How the host names an object (`owner/repo#12`); absent: as it is. */
    objectLabel?: (object: string) => string;
    /** Where an object opens (its page on the host, or outside), in the detail of a turn. */
    objectHref?: (object: string) => string | undefined;
    /** A click on a box at work, in place of the detail of Agentico (e.g. the page of the object on the host). */
    onSelect?: (turn: WorkerTurn) => void;
    /** A turn started or ended (e.g. the host reads its other boxes again). Not used with `value`. */
    onChange?: (turn: WorkerTurn) => void;
    /** What `useAgenticoWorkers` gives, when the host reads the turns too: no stream of its own. */
    value?: AgenticoWorkersValue;
    className?: string;
}

export function AgenticoWorkers({ backend: given, objectLabel, objectHref, onSelect, onChange, value, className }: AgenticoWorkersProps) {
    const t = useAgenticoI18n();
    const settings = useAgenticoSettings();
    const backend = given ?? settings.backend;
    // Given the value of the host, its stream: none here.
    const own = useAgenticoWorkers(value ? undefined : backend, onChange);
    const { state, offline, seen } = value ?? own;
    const [open, setOpen] = useState<string | null>(null);
    const now = useNow(!!state?.turns.length);
    if (!value && !backend?.activity?.workers) return null;

    const label = (object: string) => objectLabel?.(object) ?? object;
    const who = (turn: WorkerTurn) => turn.role ?? turn.agent;
    const slots = state ? workerSlots(state) : [];
    const runners = [...new Map(slots.map((slot) => [slot.runner.id, slot.runner])).values()];
    const many = runners.length > 1;
    const opened = open ? seen.get(open) : undefined;

    const box = (slot: WorkerSlot) => {
        const name = interpolate(t.workersSlot, { n: String(slot.index) });
        const turn = slot.turn;
        if (!turn) {
            return (
                <li key={`${slot.runner.id}:${slot.index}`} data-worker="free" title={`${name} · ${t.workersFree}`}
                    className="flex min-w-0 items-center gap-2 rounded-md border border-dashed border-border px-2.5 py-1.5 text-xs text-muted-foreground">
                    <Icon name="circle-dashed" size={12} className="shrink-0" />
                    <span className="truncate">{name}</span>
                    <span className="ml-auto shrink-0">{t.workersFree}</span>
                </li>
            );
        }
        const summary = [name, who(turn), turn.object ? label(turn.object) : '', turn.workflow, since(turn, now)].filter(Boolean).join(' · ');
        return (
            <li key={`${slot.runner.id}:${slot.index}`} data-worker="busy" className="min-w-0">
                <button type="button" title={summary} onClick={() => (onSelect ? onSelect(turn) : setOpen(turn.id))}
                    className="flex w-full min-w-0 items-center gap-2 rounded-md border border-border bg-muted/40 px-2.5 py-1.5 text-left text-xs hover:bg-muted">
                    <Icon name={turn.status === 'running' ? 'loader-circle' : 'clock'} size={12} className={`shrink-0 ${turn.status === 'running' ? 'animate-spin text-primary' : 'text-muted-foreground'}`} />
                    <span className="shrink-0 font-medium text-foreground">{who(turn)}</span>
                    {turn.object && <span className="truncate text-muted-foreground">{label(turn.object)}</span>}
                    <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{since(turn, now)}</span>
                </button>
            </li>
        );
    };

    return (
        <section className={`flex flex-col gap-2 ${className ?? ''}`} data-section="agentico-workers" aria-busy={!state}>
            {offline && <span className="text-xs text-muted-foreground" role="status">{t.workersOffline}</span>}
            {!state ? (
                <span className="flex items-center gap-2 text-xs text-muted-foreground"><Icon name="loader-circle" size={12} className="animate-spin" />{t.workersLoading}</span>
            ) : !slots.length ? (
                <span className="text-xs text-muted-foreground">{t.workersNone}</span>
            ) : (
                runners.map((runner) => (
                    <div key={runner.id} className="flex flex-col gap-1" data-runner={runner.id}>
                        {many && <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground"><Icon name="server" size={12} />{runner.name || t.workersRunnerUnknown}</span>}
                        <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">{slots.filter((slot) => slot.runner.id === runner.id).map(box)}</ul>
                    </div>
                ))
            )}
            {opened && (
                <WorkerTurnModal turn={opened} backend={backend} now={now} runnerName={runners.find((runner) => runner.id === opened.runnerId)?.name}
                    objectLabel={label} objectHref={objectHref} onClose={() => setOpen(null)} />
            )}
        </section>
    );
}

function WorkerTurnModal({ turn, backend, now, runnerName, objectLabel, objectHref, onClose }: {
    turn: WorkerTurn;
    backend?: AgenticoBackend;
    now: number;
    runnerName?: string;
    objectLabel: (object: string) => string;
    objectHref?: (object: string) => string | undefined;
    onClose: () => void;
}) {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const live = isWorkerTurnLive(turn);
    const href = turn.object ? objectHref?.(turn.object) : undefined;
    const started = new Date(turn.at);
    const status = turn.status === 'queued' ? t.workersQueued : turn.status === 'running' ? t.workersRunning : t.workersEnded;
    const rows: Array<[string, React.ReactNode]> = [
        [t.workersAgent, turn.agent],
        ...(turn.role ? [[t.workersRole, turn.role] as [string, React.ReactNode]] : []),
        ...(turn.object ? [[t.workersObject, href ? <a href={href} target={/^https?:/.test(href) ? '_blank' : undefined} rel="noreferrer" className="text-primary hover:underline">{objectLabel(turn.object)}</a> : objectLabel(turn.object)] as [string, React.ReactNode]] : []),
        [t.workersWorkflow, turn.workflow],
        ...(turn.project ? [[t.workersProject, turn.project] as [string, React.ReactNode]] : []),
        ...(turn.runnerId ? [[t.workersRunner, runnerName ?? turn.runnerId] as [string, React.ReactNode]] : []),
        [t.workersStatus, live ? `${status} · ${since(turn, now)}` : status],
        [t.workersStarted, Number.isNaN(started.getTime()) ? turn.at : started.toLocaleString(locale)],
        ...(turn.model ? [[t.workersModel, turn.model] as [string, React.ReactNode]] : []),
    ];
    return (
        <Modal title={turn.role ?? turn.agent} size="lg" onClose={onClose} footer={<ActionButton label={t.cardClose} variant="outline-secondary" onClick={onClose} />}>
            <div className="flex flex-col gap-3" data-testid="worker-turn">
                <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
                    {rows.map(([name, value]) => (
                        <React.Fragment key={name}>
                            <dt className="text-muted-foreground">{name}</dt>
                            <dd className="min-w-0 break-words">{value}</dd>
                        </React.Fragment>
                    ))}
                </dl>
                {live && turn.runId && <RunLive runId={turn.runId} backend={backend} />}
            </div>
        </Modal>
    );
}
