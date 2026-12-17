// CR-036 (architettura §6.3, §6.7): the views of what Agentico keeps of the runs of the agents on the server —
// Activity (the log, with its filters and the detail of a run: run again, correct), To review (the queue of the
// triggers below the threshold or waiting for approval: approve, correct, discard) and the Overview (the three totals
// and what is to do). Each reads the backend of the app (`backend.activity`); the app puts them where it wants.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActionButton, Alert, Badge, Card, Code, CodeEditor, DescriptionList, Form, Input, LoadingButton, Modal, Percentage, Select, Table, Icon, interpolate } from '@llmnative/react';
import type { AgenticoActivityClient, AgenticoActivityFilter, AgenticoActivityOverview, AgenticoBackend, AgenticoMe } from '../backend/agenticoBackend';
import type { AgentActivity, AgentReview } from '../domain/agentActivity';
import type { AgentRun } from '../domain/agentRun';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { alertText, money, reasonOf, type AgenticoCurrency } from './activityFormat';
import { SaveFooter } from './saveState';
import { roleLabel } from '../domain/workflowObjectRuns';
import { useAgenticoSettings } from './AgenticoSettingsContext';

function useClient(backend: AgenticoBackend): AgenticoActivityClient | null {
    return backend.activity ?? null;
}

/** CR-064: the agent of a run, with the role it worked as when a workflow named one (`agent · role`, CR-067: short). */
export function agentOf(row: Pick<AgentActivity, 'agent' | 'context'>): string {
    return row.context?.role ? `${row.agent} · ${roleLabel(row.context.role)}` : row.agent;
}

// The value of a choice of the filter of the agents: the agent, and its role after a newline (never in either).
const agentKey = (agent: string, role?: string) => (role ? `${agent}\n${role}` : agent);
const agentLabel = (key: string) => { const [agent, role] = key.split('\n'); return role ? `${agent} · ${roleLabel(role)}` : agent; };
function agentFilter(key: string): AgenticoActivityFilter {
    const [agent, role] = key.split('\n');
    return { agent: agent || undefined, role: role || undefined };
}

function statusBadge(t: AgenticoDict, run: Pick<AgentRun, 'status' | 'confidence' | 'workflowFailures' | 'waitsForCredit'>) {
    // Runner 2.11: a run of a workflow out of credit is no error: its object waits.
    if (run.waitsForCredit) return <Badge variant="light">{run.waitsForCredit.until ? interpolate(t.workflowWaitsCreditUntil, { until: run.waitsForCredit.until.slice(0, 16).replace('T', ' ') }) : t.workflowWaitsCredit}</Badge>;
    // CR-059: a run of a workflow tried again is no error; the one at the threshold says after how many attempts.
    const failures = run.workflowFailures;
    if (failures && failures.count < failures.of) return <Badge variant="light">{interpolate(t.workflowRetry, { count: String(failures.count), of: String(failures.of) })}</Badge>;
    if (failures && run.status === 'error') return <Badge variant="danger">{`${t.activityStatusError} · ${interpolate(t.workflowFailedAfter, { count: String(failures.count) })}`}</Badge>;
    const label = { ok: t.activityStatusOk, 'below-threshold': t.activityStatusBelow, 'needs-approval': t.activityStatusApproval, error: t.activityStatusError, queued: t.activityStatusQueued, running: t.activityStatusRunning, cancelled: t.activityStatusCancelled }[run.status];
    const variant = ({ ok: 'success', 'below-threshold': 'warning', 'needs-approval': 'info', error: 'danger', queued: 'light', running: 'info', cancelled: 'light' } as const)[run.status];
    return <Badge variant={variant}>{typeof run.confidence === 'number' ? `${label} ${run.confidence.toFixed(2)}` : label}</Badge>;
}

function callerText(t: AgenticoDict, row: AgentActivity) {
    if (row.caller.kind === 'trigger') return `${t.activityCallerTrigger} · ${row.caller.id}`;
    return interpolate(row.caller.kind === 'chat' ? t.activityCallerChat : t.activityCallerUser, { id: row.caller.id });
}

/** A cell of the Activity: its value, and under it a muted line; cut with an ellipsis, the whole in its tooltip. */
function Cell({ main, sub, title, nowrap = false, right = false }: { main: React.ReactNode; sub?: React.ReactNode; title?: string; nowrap?: boolean; right?: boolean }) {
    return (
        <span className={`flex min-w-0 flex-col leading-tight ${right ? 'items-end text-right' : ''}`} title={title || undefined}>
            <span className={`${nowrap ? 'whitespace-nowrap' : 'line-clamp-1 break-all'} tabular-nums text-foreground`}>{main}</span>
            {sub ? <span className={`${nowrap ? 'whitespace-nowrap' : 'line-clamp-1 break-all'} mt-0.5 text-xs text-muted-foreground`}>{sub}</span> : null}
        </span>
    );
}

/** The name of a run in the Activity: its role (`Reviewer`), else the last part of its agent. */
function runName(row: Pick<AgentActivity, 'agent' | 'context'>): string {
    const name = (row.context?.role ? roleLabel(row.context.role) : undefined) ?? row.agent.split('/').pop() ?? row.agent;
    return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * A model by its short name, as the runner names it: without its provider, and a Claude by its family
 * (`anthropic/claude-sonnet-5-5` → `sonnet`); the whole in the tooltip.
 */
const modelShort = (model: string) => {
    const bare = model.replace(/^[^/:]+[/:]/, '');
    return bare.match(/^claude-(opus|sonnet|haiku|fable)(?:-[\d.-]+)?$/)?.[1] ?? bare;
};

/** Whether a run was paid by a subscription (a fixed cost: nothing real to show). */
const onSubscription = (row: AgentActivity) => row.usage.paidBy?.kind === 'subscription' || row.subscriptionCost !== undefined;

/** Who asked, short: the kind of the trigger (its id in the tooltip), the person or the chat. */
function callerShort(t: AgenticoDict, row: AgentActivity) {
    if (row.caller.kind !== 'trigger') return callerText(t, row);
    const last = row.caller.id.split(/[:/]/).pop();
    return last ? `${t.activityCallerTrigger} · ${last}` : t.activityCallerTrigger;
}

const pretty = (value: unknown) => JSON.stringify(value ?? null, null, 2);

/** The answer a person writes for a run (JSON in the shape of its result): saved as a correction. */
function CorrectionEditor({ initial, onSave, onClose }: { initial: unknown; onSave: (corrected: unknown) => Promise<void>; onClose: () => void }) {
    const t = useAgenticoI18n();
    const [text, setText] = useState(pretty(initial));
    const [error, setError] = useState<string | null>(null);
    const save = async () => {
        let corrected: unknown;
        try {
            corrected = JSON.parse(text);
        } catch {
            setError(t.activityCorrectInvalid);
            return false;
        }
        try {
            await onSave(corrected);
            onClose();
            return true;
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
            return false;
        }
    };
    return (
        <Modal title={t.activityCorrect} size="lg" position="right" stackedBehind onClose={onClose} footer={<SaveFooter dirty={text !== pretty(initial)} onSave={save} onCancel={onClose} />}>
            <p className="mb-2 text-sm text-muted-foreground">{t.activityCorrectHelp}</p>
            {error && <Alert variant="danger">{error}</Alert>}
            <Form appearance="empty" showNotice={false} defaultValues={{ corrected: text }}>
                <CodeEditor name="corrected" language="json" minHeight={200} maxHeight={500} onChange={({ value }) => setText(String(value ?? ''))} />
            </Form>
        </Modal>
    );
}

/** The detail of a run: what it got, what it answered, how it went; run it again or correct it. */
function RunDetail({ client, row, locale, currency, onClose, onChanged }: { client: AgenticoActivityClient; row: AgentActivity; locale?: string; currency?: AgenticoCurrency; onClose: () => void; onChanged: () => void }) {
    const t = useAgenticoI18n();
    const [correcting, setCorrecting] = useState(false);
    const [notice, setNotice] = useState<{ variant: 'success' | 'danger' | 'info'; text: string } | null>(null);
    const usage = row.usage;
    return (
        <Modal title={interpolate(t.activityDetailOf, { agent: agentOf(row) })} size="xl" position="right" onClose={onClose} showCancel={false}>
            <div className="space-y-4">
                {notice && <Alert variant={notice.variant}>{notice.text}</Alert>}
                <div className="flex flex-wrap items-center gap-2">
                    {statusBadge(t, row)}
                    {row.fallback && <Badge variant="secondary">{t.activityFallback}</Badge>}
                    {row.trial && <Badge variant="secondary">{t.activityTrial}</Badge>}
                    <span className="flex-1" />
                    <LoadingButton
                        variant="outline-secondary"
                        icon="refresh-cw"
                        label={t.activityRerun}
                        onClick={async () => {
                            try {
                                const run = await client.rerun(row.id);
                                setNotice({ variant: run.status === 'error' ? 'danger' : 'success', text: interpolate(t.activityRerunDone, { status: run.error ?? run.status }) });
                                onChanged();
                            } catch (failure) {
                                setNotice({ variant: 'danger', text: interpolate(t.activityActionError, { error: reasonOf(failure) }) });
                            }
                        }}
                    />
                    {row.status !== 'error' && <ActionButton variant="outline-primary" icon="pencil" label={t.activityCorrect} onClick={() => setCorrecting(true)} />}
                </div>
                <DescriptionList
                    columns={2}
                    items={[
                        { label: t.activityWhen, value: new Date(row.at).toLocaleString(locale) },
                        { label: t.activityCaller, value: callerText(t, row) },
                        { label: t.activityProject, value: row.context.project ?? '—' },
                        { label: t.activityVersion, value: usage.fingerprint || '—' },
                        { label: t.activityModel, value: usage.model ?? '—' },
                        { label: t.activityPaidBy, value: usage.paidBy ? `${usage.paidBy.provider}${usage.paidBy.account ? ` · ${usage.paidBy.account}` : ''} (${usage.paidBy.kind})` : '—' },
                        { label: t.activityTokens, value: `${usage.inputTokens} / ${usage.outputTokens}` },
                        { label: t.activityCost, value: row.unpriced && row.cost === undefined ? t.activityUnpriced : money(row.cost, locale, currency) },
                        // CR-069: a run on a subscription, at its cost of use: apart, never in the cost.
                        ...(row.subscriptionCost !== undefined ? [{ label: t.activitySubscriptionCost, value: money(row.subscriptionCost, locale, currency) }] : []),
                        { label: t.activityDuration, value: `${(usage.durationMs / 1000).toFixed(1)} s` },
                        ...(row.reason ? [{ label: t.activityReason, value: row.reason }] : []),
                        ...(row.error ? [{ label: t.activityErrorDetail, value: `${row.error}${row.detail ? `: ${row.detail}` : ''}` }] : []),
                    ]}
                />
                <Card title={t.activityInput}><Code language="json">{pretty(row.input)}</Code></Card>
                {row.result !== undefined && <Card title={t.activityResult}><Code language="json">{pretty(row.result)}</Code></Card>}
                {row.writes?.length ? <Card title={t.activityWrites}><Code language="json">{pretty(row.writes)}</Code></Card> : null}
                {Object.keys(row.context).length > 0 && <Card title={t.activityContext}><Code language="json">{pretty(row.context)}</Code></Card>}
                {row.attempts.length > 0 && (
                    <Card title={t.activityAttempts}>
                        <Table
                            columns={[{ key: 'model', label: t.activityModel }, { key: 'outcome', label: t.activityOutcome }, { key: 'tokens', label: t.activityTokens }, { key: 'when', label: t.activityWhen }]}
                            records={row.attempts.map((attempt, index) => ({
                                _key: String(index),
                                model: `${attempt.model}${attempt.fallback ? ` (${t.activityFallback})` : ''}`,
                                outcome: `${attempt.status}${attempt.confidence !== null ? ` ${attempt.confidence.toFixed(2)}` : ''}${attempt.error ? ` · ${attempt.error}` : ''}`,
                                tokens: `${attempt.inputTokens} / ${attempt.outputTokens}`,
                                when: new Date(attempt.at).toLocaleTimeString(locale),
                            }))}
                        />
                    </Card>
                )}
            </div>
            {correcting && (
                <CorrectionEditor
                    initial={row.result}
                    onClose={() => setCorrecting(false)}
                    onSave={async (corrected) => {
                        await client.correct(row.id, corrected);
                        setNotice({ variant: 'success', text: t.activityCorrected });
                    }}
                />
            )}
        </Modal>
    );
}

/**
 * Activity: the runs of the agents where the person is (a member: only theirs), with their filters. `currency`: the
 * currency the costs are shown in (kept in USD); none, USD.
 */
export function AgenticoActivityView({ backend, locale, projects, currency }: { backend: AgenticoBackend; locale?: string; projects?: Array<{ id: string; name?: string }>; currency?: AgenticoCurrency }) {
    const t = useAgenticoI18n();
    const client = useClient(backend);
    const [filter, setFilter] = useState<AgenticoActivityFilter>({});
    const [rows, setRows] = useState<AgentActivity[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [open, setOpen] = useState<AgentActivity | null>(null);
    // CR-067: a link to a run (`open('activity', <id>)`, the Details of a box of the chat) opens its detail.
    const { tab, target } = useAgenticoSettings();
    const [followed, setFollowed] = useState<string | undefined>(undefined);
    useEffect(() => {
        if (!client || tab !== 'activity' || !target || target === followed) return;
        setFollowed(target);
        void client.get(target).then((row) => { if (row) setOpen(row); }).catch(() => undefined);
    }, [client, tab, target, followed]);

    const load = useCallback(async () => {
        if (!client) return;
        try {
            const answer = await client.list(filter);
            setRows(answer.activity);
            setError(null);
        } catch (failure) {
            setError(interpolate(t.activityLoadError, { error: reasonOf(failure) }));
        }
    }, [client, filter, t]);
    useEffect(() => { void load(); }, [load]);

    // The agents in the filter: those seen in the runs loaded without an agent chosen.
    // CR-064: an agent and the role it worked as (a generic agent of a workflow), one choice each.
    const [agents, setAgents] = useState<string[]>([]);
    useEffect(() => {
        if (rows && !filter.agent) setAgents((known) => [...new Set([...known, ...rows.map((row) => agentKey(row.agent, row.context.role))])].sort());
    }, [rows, filter.agent]);

    if (!client) return null;
    const set = (patch: AgenticoActivityFilter) => setFilter((current) => {
        const next = { ...current, ...patch };
        for (const key of Object.keys(next) as Array<keyof AgenticoActivityFilter>) if (next[key] === undefined || next[key] === '') delete next[key];
        return next;
    });
    return (
        <Card title={t.activityTitle} header={<ActionButton variant="link" icon="refresh-cw" ariaLabel={t.activityRerun} onClick={() => void load()} />}>
            <Form appearance="empty" showNotice={false} defaultValues={{}}>
                <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-5">
                    <Select name="agent" placeholderOption={{ label: t.activityAllAgents, value: '' }} options={agents.map((key) => ({ label: agentLabel(key), value: key }))} onChange={({ value }) => set(agentFilter(value ? String(value) : ''))} />
                    <Select
                        name="caller"
                        placeholderOption={{ label: t.activityAllCallers, value: '' }}
                        options={[{ label: t.activityCallerTrigger, value: 'trigger' }, { label: 'chat', value: 'chat' }, { label: t.activityCallerUser.replace(/ · \{id\}$/, ''), value: 'user' }]}
                        onChange={({ value }) => set({ caller: value ? (String(value) as AgenticoActivityFilter['caller']) : undefined })}
                    />
                    <Select
                        name="status"
                        placeholderOption={{ label: t.activityAllOutcomes, value: '' }}
                        options={[{ label: t.activityStatusOk, value: 'ok' }, { label: t.activityStatusBelow, value: 'below-threshold' }, { label: t.activityStatusApproval, value: 'needs-approval' }, { label: t.activityStatusError, value: 'error' }]}
                        onChange={({ value }) => set({ status: value ? (String(value) as AgentRun['status']) : undefined })}
                    />
                    <Select name="project" placeholderOption={{ label: t.activityAllProjects, value: '' }} options={(projects ?? []).map((project) => ({ label: project.name ?? project.id, value: project.id }))} onChange={({ value }) => set({ project: value ? String(value) : undefined })} />
                    <Input name="from" type="date" placeholder={t.activityFrom} onChange={({ value }) => set({ from: value ? `${String(value)}T00:00:00.000Z` : undefined })} />
                </div>
            </Form>
            {error && <Alert variant="danger">{error}</Alert>}
            {rows && rows.length === 0 && <p className="text-sm text-muted-foreground">{t.activityEmpty}</p>}
            {rows && rows.length > 0 && (
                <Table
                    // Five columns, each a value and a muted line under it (as the logs of runs of the big consoles): no
                    // scroll to the side; the whole of each in its tooltip and in the detail of the run.
                    columns={[
                        { key: 'when', label: t.activityWhen, className: 'w-px' },
                        { key: 'agent', label: t.activityAgent },
                        { key: 'outcome', label: t.activityOutcome, className: 'w-px' },
                        { key: 'model', label: t.activityModel },
                        { key: 'cost', label: t.activityCost, className: 'w-px text-right' },
                    ]}
                    records={rows.map((row) => ({ _key: row.id }))}
                    pagination={{ limit: 25, sticky: false }}
                    onRowClick={(record) => setOpen(rows.find((row) => row.id === record._key) ?? null)}
                    renderCell={(record, key) => {
                        const row = rows.find((item) => item.id === record._key)!;
                        const at = new Date(row.at);
                        switch (key) {
                            case 'when': return (
                                <Cell
                                    main={at.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
                                    sub={at.toLocaleDateString(locale, { day: '2-digit', month: 'short' })}
                                    title={at.toLocaleString(locale)}
                                    nowrap
                                />
                            );
                            case 'agent': return (
                                <Cell
                                    main={runName(row)}
                                    sub={[row.agent, row.context.project].filter(Boolean).join(' · ')}
                                    title={[agentOf(row), row.context.project].filter(Boolean).join(' · ')}
                                />
                            );
                            case 'outcome': return (
                                <span className="flex flex-col items-start gap-0.5" title={callerText(t, row)}>
                                    {statusBadge(t, row)}
                                    <span className="whitespace-nowrap text-xs text-muted-foreground">{callerShort(t, row)}</span>
                                </span>
                            );
                            case 'model': return (
                                <Cell
                                    main={row.usage.model ? modelShort(row.usage.model) : '—'}
                                    sub={`${(row.usage.durationMs / 1000).toFixed(1)} s`}
                                    title={row.usage.model ?? ''}
                                />
                            );
                            case 'cost': return (
                                <Cell
                                    main={onSubscription(row) && !row.cost ? t.activitySubscription : row.unpriced && row.cost === undefined ? t.activityUnpriced : money(row.cost, locale, currency)}
                                    // CR-069: the cost of use of a run on a subscription, not real, under the real one.
                                    {...(row.subscriptionCost ? { sub: interpolate(t.activityNotReal, { amount: money(row.subscriptionCost, locale, currency) }), title: t.activitySubscriptionCost } : {})}
                                    nowrap
                                    right
                                />
                            );
                            default: return null;
                        }
                    }}
                />
            )}
            {open && <RunDetail client={client} row={open} locale={locale} currency={currency} onClose={() => setOpen(null)} onChanged={() => void load()} />}
        </Card>
    );
}

/** To review: one box per run of a trigger below the threshold or waiting for approval, with what to decide. */
/** CR-072: `actions`, on top of the queue next to its refresh (the button of the guidelines). */
export function AgenticoReviewQueue({ backend, locale, project, onCount, actions }: { backend: AgenticoBackend; locale?: string; project?: string; onCount?: (open: number) => void; actions?: React.ReactNode }) {
    const t = useAgenticoI18n();
    const client = useClient(backend);
    const [items, setItems] = useState<Array<{ review: AgentReview; row: AgentActivity | null }> | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [correcting, setCorrecting] = useState<{ review: AgentReview; row: AgentActivity | null } | null>(null);

    const load = useCallback(async () => {
        if (!client) return;
        try {
            const reviews = await client.reviews({ status: 'open', ...(project ? { project } : {}) });
            const rows = await Promise.all(reviews.map((review) => client.get(review.activityId).catch(() => null)));
            setItems(reviews.map((review, index) => ({ review, row: rows[index] })));
            onCount?.(reviews.length);
            setError(null);
        } catch (failure) {
            setError(interpolate(t.activityLoadError, { error: reasonOf(failure) }));
        }
    }, [client, project, onCount, t]);
    useEffect(() => { void load(); }, [load]);

    if (!client) return null;
    const act = async (work: () => Promise<AgentReview>) => {
        try {
            const review = await work();
            if (review.applied?.length) setError(null);
            await load();
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
        }
    };
    return (
        <Card title={t.reviewsTitle} header={<span className="flex items-center gap-1">{actions}<ActionButton variant="link" icon="refresh-cw" ariaLabel={t.reviewsTitle} onClick={() => void load()} /></span>}>
            {error && <Alert variant="danger">{error}</Alert>}
            {items && items.length === 0 && <p className="text-sm text-muted-foreground">{t.reviewsEmpty}</p>}
            <div className="space-y-3">
                {items?.map(({ review, row }) => (
                    <Card
                        key={review.id}
                        title={`${review.agent}${review.project ? ` · ${review.project}` : ''}`}
                        header={<Badge variant={review.reason === 'needs-approval' ? 'info' : 'warning'}>{review.reason === 'needs-approval' ? t.reviewsApproval : t.reviewsBelow}{row && typeof row.confidence === 'number' ? ` ${row.confidence.toFixed(2)}` : ''}</Badge>}
                        footer={(
                            <div className="flex flex-wrap justify-end gap-2">
                                <LoadingButton variant="outline-danger" icon="x" label={t.reviewsDiscard} onClick={() => act(() => client.discard(review.id))} />
                                {row && <ActionButton variant="outline-primary" icon="pencil" label={t.activityCorrect} onClick={() => setCorrecting({ review, row })} />}
                                <LoadingButton variant="primary" icon="check" label={t.reviewsApprove} onClick={() => act(() => client.approve(review.id))} />
                            </div>
                        )}
                    >
                        <p className="mb-2 text-xs text-muted-foreground">{new Date(review.at).toLocaleString(locale)}{row?.reason ? ` · ${row.reason}` : ''}</p>
                        {row && <Code language="json">{pretty(review.reason === 'needs-approval' ? row.writes : row.result)}</Code>}
                    </Card>
                ))}
            </div>
            {correcting && (
                <CorrectionEditor
                    initial={correcting.row?.result}
                    onClose={() => setCorrecting(null)}
                    onSave={async (corrected) => {
                        await client.correctReview(correcting.review.id, corrected);
                        await load();
                    }}
                />
            )}
        </Card>
    );
}

/** CR-039: one of the three totals on top of the overview, as in the prototype. */
function OverviewTile({ label, value, note, bar, footer }: { label: string; value: React.ReactNode; note?: React.ReactNode; bar?: number; footer?: React.ReactNode }) {
    return (
        <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-1 text-2xl font-semibold text-foreground">{value}</p>
            {note && <p className="mt-0.5 text-xs text-muted-foreground">{note}</p>}
            {typeof bar === 'number' && (
                <div className="mt-2">
                    <Percentage value={Math.min(bar, 100)} appearance="bar" showText={false} variant={bar >= 100 ? 'danger' : bar >= 80 ? 'warning' : 'primary'} />
                </div>
            )}
            {footer && <p className="mt-2 text-xs text-muted-foreground">{footer}</p>}
        </div>
    );
}

/**
 * CR-037, CR-039 (the prototype): the three totals (activity of 30 days, to review, spend of the month on the budget),
 * what is to do, and the projects of the organization with where they run, their activity, what is to review and their
 * spend on the budget of the month.
 */
export function AgenticoOverview({ backend, me, locale, currency, onOpenReviews, onOpenGuidelines, onOpenProjects }: {
    backend: AgenticoBackend;
    /** Who looks: the projects of the organization and the one the person works in. */
    me?: AgenticoMe;
    locale?: string;
    currency?: AgenticoCurrency;
    onOpenReviews?: (project: string) => void;
    onOpenGuidelines?: (agent: string) => void;
    /** A row of the projects: the tab of the projects. */
    onOpenProjects?: () => void;
}) {
    const t = useAgenticoI18n();
    const client = useClient(backend);
    const [overview, setOverview] = useState<AgenticoActivityOverview | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [runner, setRunner] = useState<string | null | undefined>(undefined);
    const load = useCallback(async () => {
        if (!client) return;
        try {
            setOverview(await client.overview());
            setError(null);
        } catch (failure) {
            setError(interpolate(t.activityLoadError, { error: reasonOf(failure) }));
        }
    }, [client, t]);
    useEffect(() => { void load(); }, [load]);
    // Where the projects of the organization run: the runner of its namespace (who may read it), else the Cloud.
    useEffect(() => {
        if (!me || me.role === 'member') return undefined;
        let live = true;
        backend.projects.list().then((read) => {
            if (!live) return;
            const own = read.namespaces.find((row) => row.namespace === me.namespace);
            setRunner(own?.runner ? own.runner.name ?? own.runner.id : null);
        }, () => undefined);
        return () => { live = false; };
    }, [backend, me]);
    // CR-037: the currency given, else the one of the organization.
    const shown = currency ?? overview?.currency;
    const keyOf = (project: string) => (me?.organization ? `${me.organization}/${project}` : project);

    const totals = useMemo(() => {
        const spend = overview?.spend;
        if (!spend) return null;
        const budget = Object.values(spend.budgets.projects ?? {}).reduce((sum, value) => sum + value, 0);
        return { spent: spend.spend.total, budget, notReal: spend.spend.subscription?.total ?? 0 };
    }, [overview]);

    if (!client) return null;
    const projects = me?.projects ?? [];
    const activeProjects = Object.keys(overview?.activity.byProject ?? {}).filter((id) => id !== '-').length;
    const nameOf = (id: string) => projects.find((project) => project.id === id)?.name ?? id;
    return (
        <div className="space-y-5">
            {error && <Alert variant="danger">{error}</Alert>}
            {!overview && !error && <p className="text-sm text-muted-foreground">…</p>}
            {overview && (
                <>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <OverviewTile
                            label={t.overviewActivity}
                            value={overview.activity.runs}
                            {...(activeProjects ? { note: interpolate(t.overviewProjectsCount, { count: String(activeProjects) }) } : {})}
                        />
                        <OverviewTile label={t.overviewToReview} value={overview.review.open} note={t.overviewWaiting} />
                        {totals && (
                            <OverviewTile
                                label={t.overviewSpend}
                                value={money(totals.spent, locale, shown)}
                                note={totals.budget > 0 ? interpolate(t.overviewOfBudgetLine, { budget: money(totals.budget, locale, shown) }) : t.overviewNoBudget}
                                {...(totals.budget > 0 ? { bar: (totals.spent / totals.budget) * 100 } : {})}
                                // CR-069: the runs on a subscription at their cost of use, apart from the spend.
                                {...(totals.notReal > 0 ? { footer: interpolate(t.overviewSubscriptionLine, { amount: money(totals.notReal, locale, shown) }) } : {})}
                            />
                        )}
                    </div>

                    <section className="space-y-2">
                        <h3 className="text-sm font-semibold text-foreground">{t.overviewTodo}</h3>
                        {overview.todo.length === 0 ? (
                            <p className="text-sm text-muted-foreground">{t.overviewNothing}</p>
                        ) : (
                            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
                                {overview.todo.map((item) => {
                                    if (item.kind === 'review') {
                                        return (
                                            <li key={`review-${item.project}`} className="flex items-center gap-3 px-4 py-3">
                                                <Icon name="inbox" size={16} className="shrink-0 text-warning" />
                                                <span className="min-w-0 flex-1 text-sm">{interpolate(t.overviewTodoReview, { count: String(item.count), project: item.project === '-' ? '—' : nameOf(item.project) })}</span>
                                                <ActionButton variant="link" label={t.overviewReview} onClick={() => onOpenReviews?.(item.project)} />
                                            </li>
                                        );
                                    }
                                    if (item.kind === 'alert') {
                                        return (
                                            <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                                                <Icon name="triangle-alert" size={16} className="shrink-0 text-warning" />
                                                <span className="min-w-0 flex-1 text-sm">{alertText(t, item.alert, locale, shown)}</span>
                                                <LoadingButton variant="link" label={t.overviewCloseAlert} onClick={async () => { await client.closeAlert(item.id); await load(); }} />
                                            </li>
                                        );
                                    }
                                    return (
                                        <li key={item.id} className="flex items-center gap-3 px-4 py-3">
                                            <Icon name="file-pen" size={16} className="shrink-0 text-info" />
                                            <span className="min-w-0 flex-1 text-sm">{interpolate(t.overviewTodoProposal, { agent: item.agent })}</span>
                                            <ActionButton variant="link" label={t.overviewReview} onClick={() => onOpenGuidelines?.(item.agent)} />
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </section>

                    {projects.length > 0 && (
                        <section className="space-y-2">
                            <h3 className="text-sm font-semibold text-foreground">{t.overviewProjects}</h3>
                            <div className="overflow-x-auto rounded-xl border border-border">
                                <table className="w-full min-w-[36rem] text-sm">
                                    <thead className="bg-muted/40 text-xs text-muted-foreground">
                                        <tr>
                                            <th className="px-4 py-2 text-left font-medium">{t.overviewProject}</th>
                                            <th className="px-4 py-2 text-left font-medium">{t.overviewWhere}</th>
                                            <th className="px-4 py-2 text-right font-medium">{t.overviewRunsColumn}</th>
                                            <th className="px-4 py-2 text-right font-medium">{t.overviewToReview}</th>
                                            <th className="px-4 py-2 text-left font-medium">{t.overviewSpend}</th>
                                            {onOpenProjects && <th className="w-8" aria-hidden="true" />}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border">
                                        {projects.map((project) => {
                                            const key = keyOf(project.id);
                                            const spent = overview.spend?.spend.projects[key] ?? 0;
                                            const budget = overview.spend?.budgets.projects?.[key];
                                            const open = overview.review.byProject[project.id] ?? 0;
                                            return (
                                                <tr
                                                    key={project.id}
                                                    className={onOpenProjects ? 'cursor-pointer hover:bg-muted/40' : undefined}
                                                    onClick={onOpenProjects}
                                                >
                                                    <td className="px-4 py-3 font-medium text-foreground">
                                                        <span className="inline-flex items-center gap-2">
                                                            {project.name ?? project.id}
                                                            {project.id === me?.project && <Badge variant="info">{t.overviewHere}</Badge>}
                                                        </span>
                                                    </td>
                                                    <td className="px-4 py-3 text-muted-foreground">
                                                        {runner === undefined ? '—' : (
                                                            <span className="inline-flex items-center gap-1.5">
                                                                <Icon name={runner ? 'server' : 'cloud'} size={14} className="text-primary" />
                                                                {runner ?? t.overviewCloud}
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="px-4 py-3 text-right tabular-nums">{overview.activity.byProject?.[project.id] ?? 0}</td>
                                                    <td className="px-4 py-3 text-right">{open > 0 ? <Badge variant="warning">{open}</Badge> : <span className="text-muted-foreground">0</span>}</td>
                                                    <td className="px-4 py-3">
                                                        {overview.spend ? (
                                                            <div className="min-w-[9rem] space-y-1">
                                                                <div className="flex justify-between gap-2 text-xs">
                                                                    <span className="tabular-nums text-foreground">{money(spent, locale, shown)}</span>
                                                                    {budget ? <span className="text-muted-foreground">{interpolate(t.overviewOf, { budget: money(budget, locale, shown) })}</span> : null}
                                                                </div>
                                                                {budget ? <Percentage value={Math.min((spent / budget) * 100, 100)} appearance="bar" showText={false} variant={spent >= budget ? 'danger' : spent / budget >= 0.8 ? 'warning' : 'primary'} /> : null}
                                                                {overview.spend.spend.subscription?.projects[key] ? (
                                                                    <p className="text-xs text-muted-foreground" title={t.activitySubscriptionCost}>{interpolate(t.activityNotReal, { amount: money(overview.spend.spend.subscription.projects[key], locale, shown) })}</p>
                                                                ) : null}
                                                            </div>
                                                        ) : '—'}
                                                    </td>
                                                    {onOpenProjects && <td className="px-2 py-3 text-muted-foreground"><Icon name="chevron-right" size={16} /></td>}
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        </section>
                    )}
                </>
            )}
        </div>
    );
}

