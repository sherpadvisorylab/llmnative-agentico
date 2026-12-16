// CR-067: after the turn with a card of the chat that gave a record to a workflow, the turns of its agents on that
// record as the host tells them (its thread events with that `object`): one box per turn, the loader while the agent
// works, what it did once over, and a wait (with a loader) before the first turn and between two turns.
// CR-068: with the runs of the record as they start and end (Agentico, from the runner): a box at once when a run starts
// (until the host tells its turn), what the agent writes live in it, its time and cost once over.
import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Icon, interpolate, useI18n } from '@llmnative/react';
import type { AgentActivityEntry } from './useAgent';
import type { ThreadEvent } from '../domain/threadEvents';
import { durationText, isObjectRunLive, mergeObjectRuns, type ObjectRun } from '../domain/objectRuns';
import { followedObjects, objectTurns, roleLabel, splitObjectEvents, type ObjectTurn } from '../domain/workflowObjectRuns';
import { useAgenticoI18n } from '../i18n';
import { ThreadEventCard } from './ThreadEvents';
import { RunLive } from './RunLive';
import { sheetOfRun } from './TurnSheet';
import { money } from './activityFormat';
import { useAgentico } from './AgenticoContext';
import { useAgenticoSettings } from './AgenticoSettingsContext';

/** What the boxes of the objects of a chat read: the events and the runs of each object, and the thread of the chat. */
export interface ObjectEventsValue {
    events: ReadonlyMap<string, ThreadEvent[]>;
    runs: ReadonlyMap<string, ObjectRun[]>;
    thread?: string;
}

/** None without a source of events. */
export const ObjectEventsContext = createContext<ObjectEventsValue | null>(null);

/**
 * The events of a chat for its log: those of the objects its cards follow go after the cards (`byObject`), the others
 * among the turns (`loose`, only when the person shows the events).
 */
export function useObjectEvents(activity: readonly AgentActivityEntry[], events: readonly ThreadEvent[], showEvents: boolean) {
    const followed = useMemo(() => followedObjects(activity), [activity]);
    return useMemo(() => {
        const { byObject, loose } = splitObjectEvents(events, followed);
        return { follows: followed.size > 0, objects: [...followed].sort(), byObject, loose: showEvents ? loose : [] };
    }, [events, followed, showEvents]);
}

/**
 * CR-068: the runs on `objects`, as they start, change and end (the stream of Agentico; asked again when it drops). When
 * one starts or ends the host is asked to read its events again (`ThreadEventsSource.refresh`).
 */
export function useObjectRuns(objects: readonly string[], thread: string | undefined): ReadonlyMap<string, ObjectRun[]> {
    const { backend } = useAgenticoSettings();
    const { threadEvents } = useAgentico();
    const [runs, setRuns] = useState<ReadonlyMap<string, ObjectRun[]>>(new Map());
    const key = objects.join('\n');
    const refresh = useRef<() => void>(() => undefined);
    const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
    refresh.current = () => {
        if (!thread || !threadEvents?.refresh) return;
        clearTimeout(pending.current);
        // A burst (a run that starts and its first change): read once.
        pending.current = setTimeout(() => threadEvents.refresh?.(thread), 500);
    };
    useEffect(() => {
        const stream = backend?.activity?.stream;
        if (!stream || !key) { setRuns(new Map()); return; }
        const abort = new AbortController();
        const status = new Map<string, string>();
        void (async () => {
            while (!abort.signal.aborted) {
                try {
                    for await (const run of stream(key.split('\n'), abort.signal)) {
                        const before = status.get(run.id);
                        status.set(run.id, run.status);
                        setRuns((current) => {
                            const next = new Map(current);
                            next.set(run.object, mergeObjectRuns(current.get(run.object) ?? [], run));
                            return next;
                        });
                        // Started (a new one at work) or ended since it was seen: the host tells its turn now.
                        if (before !== undefined ? before !== run.status && (isObjectRunLive({ status: before as ObjectRun['status'] }) !== isObjectRunLive(run)) : isObjectRunLive(run)) refresh.current();
                    }
                } catch {
                    // Dropped: asked again below.
                }
                if (!abort.signal.aborted) await new Promise((done) => setTimeout(done, 3_000));
            }
        })();
        return () => { abort.abort(); clearTimeout(pending.current); };
    }, [backend, key]);
    return runs;
}

/** How long a run took and what it cost, beside the time of its box. */
function runMeta(run: ObjectRun | undefined, locale?: string): string | undefined {
    if (!run || isObjectRunLive(run)) return undefined;
    // A subscription pays no run (a fixed cost): no amount here, its sheet tells what it would have cost.
    const paid = run.paidBy?.kind !== 'subscription' && typeof run.cost === 'number' ? money(run.cost, locale) : '';
    const parts = [run.durationMs ? durationText(run.durationMs) : '', paid].filter(Boolean);
    return parts.length ? parts.join(' · ') : undefined;
}

function TurnBox({ turn, thread }: { turn: ObjectTurn; thread?: string }) {
    const t = useAgenticoI18n();
    const { threadEvents } = useAgentico();
    const { locale } = useI18n();
    const live = turn.live && turn.run?.runId ? <RunLive runId={turn.run.runId} /> : null;
    if (turn.event) return <ThreadEventCard event={turn.live && !turn.event.running ? { ...turn.event, running: true } : turn.event} meta={runMeta(turn.run, locale)} sheets={turn.run ? [sheetOfRun(turn.run)] : []}>{live}</ThreadEventCard>;
    const run = turn.run!;
    const role = run.role ?? run.agent;
    const author = (thread && run.role ? threadEvents?.authorOf?.(thread, run.role) : undefined) ?? { name: roleLabel(role) ?? role };
    const event: ThreadEvent = { id: `run:${run.id}`, at: Date.parse(run.at), author, title: interpolate(t.workflowRunAtWork, { agent: author.name }), running: true };
    return <ThreadEventCard event={event} sheets={[sheetOfRun(run)]}>{live}</ThreadEventCard>;
}

/** The turns of the workflow on `object`, after the turn with the card that follows it. */
export function ObjectTurns({ object }: { object: string }) {
    const t = useAgenticoI18n();
    const value = useContext(ObjectEventsContext);
    if (!value) return null;
    const { turns, waitingFirst, waitingNext } = objectTurns(value.events.get(object) ?? [], value.runs.get(object) ?? []);
    return (
        <>
            {turns.map((turn) => <TurnBox key={turn.event?.id ?? `run:${turn.run!.id}`} turn={turn} thread={value.thread} />)}
            {(waitingFirst || waitingNext) && (
                <li className="flex items-center gap-2 py-1 text-xs text-muted-foreground" aria-busy data-testid="object-turns-wait">
                    <span className="flex w-6 shrink-0 justify-center"><Icon name="loader-circle" size={12} className="animate-spin" /></span>
                    {waitingFirst ? t.workflowRunsWaiting : t.workflowRunsNext}
                </li>
            )}
        </>
    );
}
