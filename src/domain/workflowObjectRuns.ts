// CR-067: a card of the chat that gave a record to a workflow (e.g. a CR opened on GitHub) follows the runs of the
// agents of the workflow on it, read from the activity log: one box per run, running or done. Nothing is stored in
// the card but the object: the boxes come back from the log each time.
import type { AgentActivity } from './agentActivity';
import type { AgentCardPart } from './messageParts';

/** The key of the card data naming the object a workflow works on (its `context.refs.object`, e.g. `owner/repo#9`). */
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

/** A run that has not ended yet. */
export const isRowRunning = (row: Pick<AgentActivity, 'status'>) => row.status === 'queued' || row.status === 'running';

/** The runs of the object, oldest first, without trials. */
export function workflowRuns(rows: readonly AgentActivity[]): AgentActivity[] {
    return rows.filter((row) => !row.trial).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/** When a run ended (its start and its duration), for a run that ended. */
export function endedAt(row: Pick<AgentActivity, 'at' | 'usage'>): number {
    return new Date(row.at).getTime() + (row.usage?.durationMs ?? 0);
}

export const FAST_POLL_MS = 5_000;
export const SLOW_POLL_MS = 60_000;
/** After the last run ended, the next agent usually starts within this time: the card keeps checking often. */
export const RECENT_MS = 10 * 60_000;

/**
 * How long until the card reads the log again: often while nothing ran yet (the workflow is about to take the
 * object), a run is running or the last one ended a few minutes ago; else once a minute.
 */
export function nextPollMs(rows: readonly AgentActivity[], now: number): number {
    if (!rows.length || rows.some(isRowRunning)) return FAST_POLL_MS;
    const last = Math.max(...rows.map(endedAt));
    return now - last < RECENT_MS ? FAST_POLL_MS : SLOW_POLL_MS;
}

const MAX_SUMMARY = 400;

/** What a run that ended says, in short: its text, the summary of its result, its reason or its error. */
export function runSummary(row: Pick<AgentActivity, 'result' | 'reason' | 'error' | 'detail'>): string {
    const result = row.result as unknown;
    let text = '';
    if (typeof result === 'string') text = result;
    else if (result && typeof result === 'object') {
        const record = result as Record<string, unknown>;
        const found = ['summary', 'text', 'message', 'answer'].map((key) => record[key]).find((value) => typeof value === 'string' && value.trim());
        if (typeof found === 'string') text = found;
    }
    if (!text && row.reason) text = row.reason;
    if (!text && row.error) text = row.detail ? `${row.error}: ${row.detail}` : String(row.error);
    text = text.trim();
    return text.length > MAX_SUMMARY ? `${text.slice(0, MAX_SUMMARY).trimEnd()}…` : text;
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
