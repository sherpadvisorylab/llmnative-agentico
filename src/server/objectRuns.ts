// CR-068: the runs of the workflows on the objects a chat follows (the cards that gave them a record), pushed to the
// browser as they start, change and end (server-sent events). While a chat listens, the runs of the organization are
// read again from the runner every few seconds, so a studio the runner cannot reach (no public address) sees them too.
import type { AgentActivity } from '../domain/agentActivity';
import { objectRunOf, type ObjectRun } from '../domain/objectRuns';
import type { AgentActivityViewer } from './activity';

export type { ObjectRun };

/** The part of the activity log a stream reads. */
export interface ObjectRunsSource {
    list(viewer: AgentActivityViewer, filter: { object: string; limit: number }): Promise<AgentActivity[]>;
    onChange(listener: (row: AgentActivity) => void): () => void;
    sees(row: AgentActivity, viewer: AgentActivityViewer): boolean;
}

/** The objects a stream may follow at once. */
export const MAX_OBJECTS = 20;
/** How often the runs are read again from the runner while a chat listens. */
export const LIVE_RESYNC_MS = 3_000;

/**
 * Reads the runs of an organization again while at least one stream of it is open, once for all of them: `hold` when a
 * stream opens, the function it returns when it closes.
 */
export function liveResync(resync: (namespace: string) => Promise<void>, intervalMs = LIVE_RESYNC_MS) {
    const held = new Map<string, { count: number; timer: ReturnType<typeof setInterval> }>();
    return {
        hold(namespace: string): () => void {
            const known = held.get(namespace);
            if (known) known.count += 1;
            else {
                let busy = false;
                const timer = setInterval(() => {
                    if (busy) return;
                    busy = true;
                    void resync(namespace).catch(() => undefined).finally(() => { busy = false; });
                }, intervalMs);
                held.set(namespace, { count: 1, timer });
            }
            let released = false;
            return () => {
                if (released) return;
                released = true;
                const entry = held.get(namespace);
                if (!entry) return;
                entry.count -= 1;
                if (entry.count <= 0) {
                    clearInterval(entry.timer);
                    held.delete(namespace);
                }
            };
        },
        /** The organizations read again now (for the tests). */
        held: () => [...held.keys()],
    };
}

/**
 * The stream of the runs on `objects` that `viewer` sees: those on the log at once, then every one written. Each is an
 * event `run` with an `ObjectRun`; a comment every 15 s keeps the connection open.
 */
export function objectRunsStream(source: ObjectRunsSource, viewer: AgentActivityViewer, objects: readonly string[], options: { signal?: AbortSignal; onClose?: () => void } = {}): Response {
    const followed = new Set(objects);
    const encoder = new TextEncoder();
    let stop: () => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({
        async start(controller) {
            let open = true;
            const send = (text: string) => {
                if (!open) return;
                try { controller.enqueue(encoder.encode(text)); } catch { close(); }
            };
            const push = (row: AgentActivity) => {
                const run = objectRunOf(row);
                if (run && followed.has(run.object)) send(`event: run\ndata: ${JSON.stringify(run)}\n\n`);
            };
            const alive = setInterval(() => send(': ping\n\n'), 15_000);
            // What is written from now on (kept until the first ones are sent, so that none is lost or comes before them).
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
            for (const object of followed) {
                const rows = await source.list(viewer, { object, limit: 50 }).catch(() => [] as AgentActivity[]);
                for (const row of [...rows].reverse()) push(row);
            }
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
