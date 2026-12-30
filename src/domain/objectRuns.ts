// CR-068: a run of a workflow on an object (a record a card of the chat gave it), as the chat follows it: who, as what,
// how it is going, how long and how much. Its `runId` opens the live events of the run (what the agent writes).
import type { AgentActivity } from './agentActivity';
import type { AgentPaidBy, AgentRunStatus } from './agentRun';
import { roleLabel } from './workflowObjectRuns';

export interface ObjectRun {
    /** Its row in the activity log. */
    id: string;
    /** The run on the runner (its live events), when known. */
    runId?: string;
    object: string;
    agent: string;
    /** The role the agent worked as, short (the agent of the workflow, e.g. `architect`, not `playbook__…__architect`). */
    role?: string;
    status: AgentRunStatus;
    /** When it started. */
    at: string;
    durationMs?: number;
    /** In USD, what was paid (a subscription: 0, a fixed cost). */
    cost?: number;
    /** CR-068, for its technical sheet: the model, who paid, the tokens and the cost the runner gave (also for a subscription). */
    model?: string;
    /** CR-101: the model an alias ran as, when the runner said it. */
    resolvedModel?: string;
    paidBy?: AgentPaidBy;
    inputTokens?: number;
    outputTokens?: number;
    costUsd?: number;
}

/** The run of a row of the log on an object; none for a row on no object. */
export function objectRunOf(row: AgentActivity): ObjectRun | null {
    const object = row.context?.refs?.object;
    if (!object) return null;
    const runId = row.runner?.runId ?? row.runId;
    const paidBy = row.usage?.paidBy ?? [...(row.attempts ?? [])].reverse().find((attempt) => attempt.paidBy)?.paidBy;
    return {
        id: row.id,
        ...(runId ? { runId } : {}),
        object,
        agent: row.agent,
        ...(roleLabel(row.context.role) ? { role: roleLabel(row.context.role) } : {}),
        status: row.status,
        at: row.at,
        ...(row.usage?.durationMs ? { durationMs: row.usage.durationMs } : {}),
        ...(typeof row.cost === 'number' ? { cost: row.cost } : {}),
        ...(row.usage?.model ? { model: row.usage.model } : {}),
        ...(row.usage?.resolvedModel ? { resolvedModel: row.usage.resolvedModel } : {}),
        ...(paidBy ? { paidBy } : {}),
        ...(row.usage?.inputTokens ? { inputTokens: row.usage.inputTokens } : {}),
        ...(row.usage?.outputTokens ? { outputTokens: row.usage.outputTokens } : {}),
        ...(typeof row.usage?.costUsd === 'number' ? { costUsd: row.usage.costUsd } : {}),
    };
}

/** A run that has not ended. */
export const isObjectRunLive = (run: Pick<ObjectRun, 'status'>) => run.status === 'queued' || run.status === 'running';

/** The runs of an object, kept by row (the latest of each), oldest first. */
export function mergeObjectRuns(known: readonly ObjectRun[], next: ObjectRun): ObjectRun[] {
    const others = known.filter((run) => run.id !== next.id);
    return [...others, next].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** A time in seconds, minutes or hours (`42 s`, `3 min 5 s`, `1 h 2 min`). */
export function durationText(ms: number): string {
    const seconds = Math.max(0, Math.round(ms / 1000));
    if (seconds < 60) return `${seconds} s`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return seconds % 60 ? `${minutes} min ${seconds % 60} s` : `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
}
