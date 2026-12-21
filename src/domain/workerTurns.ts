// CR-080: the workers of an organization in real time. A turn of a worker is a run of a workflow of the organization on
// one of its runners (a row of the activity log, written as the runner tells it): who works, as what, on which object
// and since when. The stream of the workers gives the state once, then every turn that starts, changes or ends.
import type { AgentActivity } from './agentActivity';
import type { AgentRunStatus } from './agentRun';
import { roleLabel } from './workflowObjectRuns';

export interface WorkerTurn {
    /** Its row in the activity log. */
    id: string;
    /** The run on the runner (its live events), when known. */
    runId?: string;
    /** The runner it runs on, when known. */
    runnerId?: string;
    /** The workflow that started it (`<app>/<name>`). */
    workflow: string;
    /** What it works on (`owner/repo#12`), when the workflow names it. */
    object?: string;
    /** The agent that runs (the package of the runner, e.g. `runner/github-issues-agent`). */
    agent: string;
    /** The role it works as, short (`architect`), when the workflow names one. */
    role?: string;
    /** The project of the organization it works for, when named. */
    project?: string;
    status: AgentRunStatus;
    /** When it started. */
    at: string;
    model?: string;
}

/** A runner of the organization and how many turns it runs at once (`null`: not known). */
export interface WorkersRunner {
    id: string;
    name: string;
    slots: number | null;
}

/** What the stream gives when it opens. */
export interface WorkersState {
    runners: WorkersRunner[];
    turns: WorkerTurn[];
}

/** An item of the stream: the state at the start, then a turn that changed. */
export type WorkersStreamItem = { type: 'state'; state: WorkersState } | { type: 'turn'; turn: WorkerTurn };

/** The turn of a row of the log: only the runs of a workflow. */
export function workerTurnOf(row: AgentActivity): WorkerTurn | null {
    const workflow = row.context?.refs?.workflow;
    if (!workflow) return null;
    const runId = row.runner?.runId ?? row.runId;
    const role = roleLabel(row.context.role);
    return {
        id: row.id,
        ...(runId ? { runId } : {}),
        ...(row.runner?.runnerId ? { runnerId: row.runner.runnerId } : {}),
        workflow,
        ...(row.context.refs?.object ? { object: row.context.refs.object } : {}),
        agent: row.agent,
        ...(role ? { role } : {}),
        ...(row.context.project ? { project: row.context.project } : {}),
        status: row.status,
        at: row.at,
        ...(row.usage?.model ? { model: row.usage.model } : {}),
    };
}

/** A turn at work: started and not ended. */
export const isWorkerTurnLive = (turn: Pick<WorkerTurn, 'status'>) => turn.status === 'queued' || turn.status === 'running';

/** The turns at work after a change: the turn replaced (by its row), dropped once it ended; oldest first. */
export function applyWorkerTurn(turns: readonly WorkerTurn[], next: WorkerTurn): WorkerTurn[] {
    const others = turns.filter((turn) => turn.id !== next.id);
    const kept = isWorkerTurnLive(next) ? [...others, next] : others;
    return kept.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** A box of a worker: its runner, its number (from 1) and the turn it has, if any. */
export interface WorkerSlot {
    runner: WorkersRunner;
    index: number;
    turn?: WorkerTurn;
}

/**
 * The boxes of the workers, runner by runner: as many as the runner runs at once (one when not known), more when more
 * turns are at work; the turns in the order they started. A turn on a runner not listed gets a box of its own runner.
 */
export function workerSlots(state: WorkersState): WorkerSlot[] {
    const runners = [...state.runners];
    for (const turn of state.turns) {
        if (turn.runnerId && !runners.some((runner) => runner.id === turn.runnerId)) runners.push({ id: turn.runnerId, name: turn.runnerId, slots: null });
    }
    if (!runners.length && state.turns.length) runners.push({ id: '', name: '', slots: null });
    const slots: WorkerSlot[] = [];
    for (const runner of runners) {
        const turns = state.turns.filter((turn) => (turn.runnerId ?? '') === runner.id || (!turn.runnerId && runner === runners[0]));
        const count = Math.max(runner.slots ?? 1, turns.length);
        for (let index = 0; index < count; index += 1) slots.push({ runner, index: index + 1, ...(turns[index] ? { turn: turns[index] } : {}) });
    }
    return slots;
}
