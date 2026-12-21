// CR-080: the workers of an organization in real time, pushed to the browser (server-sent events): the state when the
// stream opens (its runners and how many turns each runs at once, the turns at work), then every turn that starts,
// changes or ends. The turns are the runs of its workflows on the activity log, written as the runners tell them; while
// a stream is open the runs are also read again from the runner every few seconds (`liveResync`, shared with CR-068),
// so a studio the runner cannot reach (no public address) sees them too. Nothing is read when no stream is open.
import type { AgentActivity } from '../domain/agentActivity';
import { isWorkerTurnLive, workerTurnOf, type WorkersRunner, type WorkerTurn } from '../domain/workerTurns';
import type { AgentActivityViewer } from './activity';

/** The part of the activity log the stream reads. */
export interface WorkersSource {
    list(viewer: AgentActivityViewer, filter: { from?: string; limit?: number }): Promise<AgentActivity[]>;
    onChange(listener: (row: AgentActivity) => void): () => void;
    sees(row: AgentActivity, viewer: AgentActivityViewer): boolean;
}

/** How far back a turn still at work is looked for when the stream opens (a turn lasts at most an hour or two). */
export const WORKERS_LOOKBACK_MS = 6 * 60 * 60_000;
/** The rows read when the stream opens. */
const WORKERS_LIMIT = 500;

/** The turns at work among the rows of the log, each once (its latest row), oldest first. */
export function liveWorkerTurns(rows: readonly AgentActivity[]): WorkerTurn[] {
    const byId = new Map<string, WorkerTurn>();
    for (const row of rows) {
        const turn = workerTurnOf(row);
        if (turn) byId.set(turn.id, turn);
    }
    return [...byId.values()].filter(isWorkerTurnLive).sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * The stream of the workers `viewer` sees: an event `state` (`{ runners, turns }`) first, then an event `turn` for each
 * turn written on the log (at work, or ended: the browser drops it). `runners` says the runners of the organization and
 * their workers; a comment every 15 s keeps the connection open.
 */
export function workersStream(source: WorkersSource, viewer: AgentActivityViewer, runners: () => Promise<WorkersRunner[]>, options: { signal?: AbortSignal; onClose?: () => void; now?: () => number } = {}): Response {
    const encoder = new TextEncoder();
    const now = options.now ?? (() => Date.now());
    let stop: () => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({
        async start(controller) {
            let open = true;
            const send = (text: string) => {
                if (!open) return;
                try { controller.enqueue(encoder.encode(text)); } catch { close(); }
            };
            const push = (row: AgentActivity) => {
                const turn = workerTurnOf(row);
                if (turn) send(`event: turn\ndata: ${JSON.stringify(turn)}\n\n`);
            };
            const alive = setInterval(() => send(': ping\n\n'), 15_000);
            // What is written while the state is read: sent after it, so that none is lost or comes before it.
            const early: AgentActivity[] = [];
            let ready = false;
            const unsubscribe = source.onChange((row) => {
                if (!source.sees(row, viewer)) return;
                if (ready) push(row);
                else early.push(row);
            });
            function close() {
                if (!open) return;
                open = false;
                clearInterval(alive);
                unsubscribe();
                options.onClose?.();
                try { controller.close(); } catch { /* closed already */ }
            }
            stop = close;
            options.signal?.addEventListener('abort', close, { once: true });
            send(': open\n\n');
            const from = new Date(now() - WORKERS_LOOKBACK_MS).toISOString();
            const [rows, known] = await Promise.all([
                source.list(viewer, { from, limit: WORKERS_LIMIT }).catch(() => [] as AgentActivity[]),
                runners().catch(() => [] as WorkersRunner[]),
            ]);
            send(`event: state\ndata: ${JSON.stringify({ runners: known, turns: liveWorkerTurns([...rows].reverse()) })}\n\n`);
            ready = true;
            for (const row of early) push(row);
            early.length = 0;
        },
        cancel() {
            stop();
        },
    });
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}
