// CR-067: under a card of the chat that gave a record to a workflow, the agents of the workflow at work on it: one
// box per run (agent · role), with a loader and the time while it runs, then its outcome, summary, duration and cost,
// and Details (the run in Activity). Read from the activity log while the chat is open; nothing else is stored.
import React, { useEffect, useState } from 'react';
import { ActionButton, Badge, ChatMarkdown, Icon, interpolate } from '@llmnative/react';
import type { AgentActivity } from '../domain/agentActivity';
import { durationText, isRowRunning, nextPollMs, roleLabel, runSummary, workflowRuns } from '../domain/workflowObjectRuns';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { money, reasonOf } from './activityFormat';
import { useAgenticoSettings } from './AgenticoSettingsContext';

function outcomeBadge(t: AgenticoDict, row: AgentActivity) {
    if (row.waitsForCredit) return <Badge variant="light">{t.workflowWaitsCredit}</Badge>;
    const failures = row.workflowFailures;
    if (failures && failures.count < failures.of) return <Badge variant="light">{interpolate(t.workflowRetry, { count: String(failures.count), of: String(failures.of) })}</Badge>;
    const label = { ok: t.activityStatusOk, 'below-threshold': t.activityStatusBelow, 'needs-approval': t.activityStatusApproval, error: t.activityStatusError, queued: t.activityStatusQueued, running: t.activityStatusRunning, cancelled: t.activityStatusCancelled }[row.status];
    const variant = ({ ok: 'success', 'below-threshold': 'warning', 'needs-approval': 'info', error: 'danger', queued: 'light', running: 'info', cancelled: 'light' } as const)[row.status];
    return <Badge variant={variant}>{label}</Badge>;
}

function RunBox({ row, now }: { row: AgentActivity; now: number }) {
    const t = useAgenticoI18n();
    const { open } = useAgenticoSettings();
    const running = isRowRunning(row);
    const role = roleLabel(row.context?.role);
    const summary = running ? '' : runSummary(row);
    return (
        <div className="rounded-md border border-border bg-muted/30 px-2.5 py-2" data-testid="workflow-run-box">
            <div className="flex items-center gap-2">
                <Icon name={running ? 'loader-circle' : 'bot'} size={12} className={`shrink-0 ${running ? 'animate-spin' : ''}`} />
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground">{role ? `${row.agent} · ${role}` : row.agent}</span>
                {running
                    ? <span className="text-xs tabular-nums text-muted-foreground">{interpolate(t.workflowRunsWorking, { elapsed: durationText(now - new Date(row.at).getTime()) })}</span>
                    : outcomeBadge(t, row)}
            </div>
            {summary && <ChatMarkdown content={summary} className="mt-1.5 break-words text-xs leading-relaxed text-foreground" />}
            {!running && (
                <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">{durationText(row.usage?.durationMs ?? 0)}</span>
                    {typeof row.cost === 'number' && <span className="tabular-nums">· {money(row.cost)}</span>}
                    <span className="flex-1" />
                    <ActionButton variant="link" label={t.workflowRunsDetails} onClick={() => open('activity', row.id)} />
                </div>
            )}
        </div>
    );
}

/** The runs of the workflow on `object`, as boxes under the card that gave it the object. */
export function WorkflowObjectRuns({ object }: { object: string }) {
    const t = useAgenticoI18n();
    const { backend } = useAgenticoSettings();
    const client = backend?.activity ?? null;
    const [rows, setRows] = useState<AgentActivity[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [now, setNow] = useState(() => Date.now());

    useEffect(() => {
        if (!client) return;
        let stopped = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const read = async () => {
            let next: AgentActivity[] | null = null;
            try {
                next = workflowRuns((await client.list({ object, limit: 50 })).activity);
                if (stopped) return;
                setRows(next);
                setError(null);
            } catch (failure) {
                if (stopped) return;
                setError(interpolate(t.workflowRunsError, { error: reasonOf(failure) }));
            }
            timer = setTimeout(() => void read(), next ? nextPollMs(next, Date.now()) : 60_000);
        };
        void read();
        return () => { stopped = true; if (timer) clearTimeout(timer); };
    }, [client, object, t]);

    // The time of the runs that run, each second.
    const anyRunning = Boolean(rows?.some(isRowRunning));
    useEffect(() => {
        if (!anyRunning) return;
        const tick = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(tick);
    }, [anyRunning]);

    if (!client) return null;
    return (
        <div className="mt-2 space-y-1.5" data-testid="workflow-object-runs">
            {error && <p className="text-xs text-destructive">{error}</p>}
            {rows && rows.length === 0 && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Icon name="loader-circle" size={12} className="shrink-0 animate-spin" />
                    {t.workflowRunsWaiting}
                </p>
            )}
            {rows?.map((row) => <RunBox key={row.id} row={row} now={now} />)}
        </div>
    );
}
