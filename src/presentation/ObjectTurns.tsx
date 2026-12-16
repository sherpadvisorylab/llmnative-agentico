// CR-067: after the turn with a card of the chat that gave a record to a workflow, the turns of its agents on that record as the host
// tells them (its thread events with that `object`): one box per turn, the loader while the agent works, what it did
// once over, and a wait (with a loader) before the first turn and between two turns, until the work is over.
import React, { createContext, useContext, useMemo } from 'react';
import { Icon } from '@llmnative/react';
import type { AgentActivityEntry } from './useAgent';
import type { ThreadEvent } from '../domain/threadEvents';
import { followedObjects, objectTurns, splitObjectEvents } from '../domain/workflowObjectRuns';
import { useAgenticoI18n } from '../i18n';
import { ThreadEventCard } from './ThreadEvents';

/** The events of each object a card of the chat follows; none without a source of events. */
export const ObjectEventsContext = createContext<ReadonlyMap<string, ThreadEvent[]> | null>(null);

/**
 * The events of a chat for its log: those of the objects its cards follow go under the cards (`byObject`), the others
 * among the turns (`loose`, only when the person shows the events).
 */
export function useObjectEvents(activity: readonly AgentActivityEntry[], events: readonly ThreadEvent[], showEvents: boolean) {
    const followed = useMemo(() => followedObjects(activity), [activity]);
    return useMemo(() => {
        const { byObject, loose } = splitObjectEvents(events, followed);
        return { follows: followed.size > 0, byObject, loose: showEvents ? loose : [] };
    }, [events, followed, showEvents]);
}

/** The turns of the workflow on `object`, under the card that follows it. */
export function ObjectTurns({ object }: { object: string }) {
    const t = useAgenticoI18n();
    const byObject = useContext(ObjectEventsContext);
    if (!byObject) return null;
    const { turns, waitingFirst, waitingNext } = objectTurns(byObject.get(object) ?? []);
    return (
        <>
            {turns.map((event) => <ThreadEventCard key={event.id} event={event} />)}
            {(waitingFirst || waitingNext) && (
                <li className="flex items-center gap-2 py-1 text-xs text-muted-foreground" aria-busy data-testid="object-turns-wait">
                    <span className="flex w-6 shrink-0 justify-center"><Icon name="loader-circle" size={12} className="animate-spin" /></span>
                    {waitingFirst ? t.workflowRunsWaiting : t.workflowRunsNext}
                </li>
            )}
        </>
    );
}
