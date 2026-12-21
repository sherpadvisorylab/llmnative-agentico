// CR-068: what an agent at work writes and does, live, in its box: the last lines of its text and the steps and tools it
// runs, from the events of its run on the runner (through Agentico). Gone once its turn is over (the summary stays).
import React, { useEffect, useRef, useState } from 'react';
import type { AgenticoBackend } from '../backend/agenticoBackend';
import { useAgenticoSettings } from './AgenticoSettingsContext';

type Line = { kind: 'text'; text: string } | { kind: 'step'; text: string };

/** The lines kept (the last ones), and the characters of a text kept. */
const MAX_LINES = 6;
const MAX_TEXT = 400;

/** The lines of a run so far, with an event of it added. */
export function liveLines(lines: readonly Line[], event: { type: string; text?: string; label?: string; status?: string; tool?: string }): Line[] {
    const next = [...lines];
    if (event.type === 'text' && event.text) {
        const last = next[next.length - 1];
        if (last?.kind === 'text') next[next.length - 1] = { kind: 'text', text: (last.text + event.text).slice(-MAX_TEXT) };
        else next.push({ kind: 'text', text: event.text.slice(-MAX_TEXT) });
    } else if (event.type === 'step' && event.status === 'running' && event.label) next.push({ kind: 'step', text: event.label });
    else if (event.type === 'tool-call' && event.tool) next.push({ kind: 'step', text: event.tool });
    else return lines as Line[];
    return next.slice(-MAX_LINES);
}

/** The live events of run `runId`, compact. Nothing without the packages of the backend. */
export function RunLive({ runId, backend: given }: { runId: string; /** CR-080: outside the provider of Agentico. */ backend?: AgenticoBackend }) {
    const settings = useAgenticoSettings();
    const backend = given ?? settings.backend;
    const [lines, setLines] = useState<Line[]>([]);
    const box = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const client = backend?.packages;
        if (!client?.runEvents) return;
        const abort = new AbortController();
        let after: number | undefined;
        void (async () => {
            // The connection may drop (a proxy, the runner): asked again from the last event, a few times.
            for (let attempt = 0; attempt < 5 && !abort.signal.aborted; attempt++) {
                try {
                    for await (const item of client.runEvents!(runId, after, abort.signal)) {
                        if (item.type !== 'event') continue;
                        after = item.event.seq;
                        setLines((current) => liveLines(current, item.event as never));
                    }
                    return;
                } catch {
                    if (abort.signal.aborted) return;
                    await new Promise((done) => setTimeout(done, 2_000));
                }
            }
        })();
        return () => abort.abort();
    }, [backend, runId]);
    useEffect(() => { box.current?.scrollTo?.({ top: box.current.scrollHeight }); }, [lines]);
    if (!lines.length) return null;
    return (
        <div ref={box} className="mt-1.5 max-h-28 overflow-y-auto rounded border border-border/60 bg-background/70 px-2 py-1 font-mono text-[11px] leading-snug text-muted-foreground" data-testid="run-live" aria-live="polite">
            {lines.map((line, index) => (
                <div key={index} className={line.kind === 'step' ? 'truncate text-primary/80' : 'whitespace-pre-wrap break-words'}>
                    {line.kind === 'step' ? `› ${line.text}` : line.text}
                </div>
            ))}
        </div>
    );
}
