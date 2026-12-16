// CR-067: a card of the chat that gave a record to a workflow (e.g. a CR opened on GitHub) shows, under it, the turns
// of the agents of the workflow on that record, as the host tells them (its thread events with that `object`): one box
// per turn, with a loader while the agent works and what it did once it is over, and a wait between two turns.
// Nothing is stored in the card but the object.
import type { AgentCardPart } from './messageParts';
import type { ThreadEvent } from './threadEvents';
import { isObjectRunLive, type ObjectRun } from './objectRuns';

/** The key of the card data naming the object a workflow works on (e.g. `owner/repo#9`). */
export const WORKFLOW_OBJECT_KEY = 'agenticoWorkflowObject';

/** The object a card follows, when its data name one. */
export function workflowObjectOf(part: Pick<AgentCardPart, 'data'>): string | null {
    const value = part.data?.[WORKFLOW_OBJECT_KEY];
    return typeof value === 'string' && value.trim() ? value.trim() : null;
}

/**
 * The role a run worked as, short: the last part of a qualified role (`playbook__software-delivery__reviewer` →
 * `reviewer`).
 */
export function roleLabel(role: string | undefined): string | undefined {
    if (!role) return undefined;
    const last = role.split('__').filter(Boolean).pop();
    return last || role;
}

/** The objects the cards of a chat follow. */
export function followedObjects(activity: ReadonlyArray<{ parts?: ReadonlyArray<{ type: string }> }>): Set<string> {
    const objects = new Set<string>();
    for (const entry of activity) {
        for (const part of entry.parts ?? []) {
            if (part.type !== 'card') continue;
            const object = workflowObjectOf(part as AgentCardPart);
            if (object) objects.add(object);
        }
    }
    return objects;
}

/** The events of a chat split: those of an object a card follows (shown under it), and the others (among the turns). */
export function splitObjectEvents(events: readonly ThreadEvent[], followed: ReadonlySet<string>): { byObject: Map<string, ThreadEvent[]>; loose: ThreadEvent[] } {
    const byObject = new Map<string, ThreadEvent[]>();
    const loose: ThreadEvent[] = [];
    for (const event of events) {
        if (event.object && followed.has(event.object)) {
            const list = byObject.get(event.object) ?? [];
            list.push(event);
            byObject.set(event.object, list);
        } else loose.push(event);
    }
    return { byObject, loose };
}

/** A box under the card: a turn the host told (`event`), or a run the host did not tell yet; with its run, when known. */
export interface ObjectTurn {
    event?: ThreadEvent;
    run?: ObjectRun;
    /** The agent is at work: a loader, and the live events of its run. */
    live: boolean;
}

/** What a card shows of the turns on its object. */
export interface ObjectTurns {
    /** The turns in order of time; a turn that ended stands in place of its start (`completes`). */
    turns: ObjectTurn[];
    /** Nothing happened yet: the workflow is about to take the object. */
    waitingFirst: boolean;
    /** The last turn is over, the work is not and nobody waits on the person: the next agent is about to take it. */
    waitingNext: boolean;
}

/**
 * The boxes of an object: the turns the host told, each with its run (CR-068: the same role; at work, the run at work;
 * over, the last run that ended before it), then the runs at work whose turn is not told yet.
 */
export function objectTurns(events: readonly ThreadEvent[], runs: readonly ObjectRun[] = []): ObjectTurns {
    const ended = new Set(events.map((event) => event.completes).filter((id): id is string => Boolean(id)));
    const told = events.filter((event) => !ended.has(event.id)).sort((a, b) => a.at - b.at);
    const working = runs.filter(isObjectRunLive);
    const used = new Set<string>();
    const turns: ObjectTurn[] = told.map((event) => {
        const over = Boolean(event.completes);
        if (!event.role) return { event, live: Boolean(event.running) };
        if (!over) {
            const run = working.find((item) => roleLabel(item.role) === roleLabel(event.role) && !used.has(item.id));
            if (run) {
                used.add(run.id);
                return { event, run, live: true };
            }
            return { event, live: Boolean(event.running) };
        }
        const run = [...runs].reverse().find((item) => roleLabel(item.role) === roleLabel(event.role) && !isObjectRunLive(item) && !used.has(item.id) && Date.parse(item.at) <= event.at);
        if (run) used.add(run.id);
        return { event, ...(run ? { run } : {}), live: false };
    });
    for (const run of working) if (!used.has(run.id)) turns.push({ run, live: true });
    const last = turns[turns.length - 1];
    return {
        turns,
        waitingFirst: turns.length === 0,
        waitingNext: Boolean(last && !last.live && !last.event?.final && !last.event?.actions?.length),
    };
}
