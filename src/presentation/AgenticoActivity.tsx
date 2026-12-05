// CR-036 (architettura §6.3, §6.7): the views of what Agentico keeps of the runs of the agents on the server —
// Activity (the log, with its filters and the detail of a run: run again, correct), To review (the queue of the
// triggers below the threshold or waiting for approval: approve, correct, discard) and the Overview (the three totals
// and what is to do). Each reads the backend of the app (`backend.activity`); the app puts them where it wants.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActionButton, Alert, Badge, Card, Code, CodeEditor, DescriptionList, Form, Input, LoadingButton, Modal, Select, Table, interpolate } from '@llmnative/react';
import type { AgenticoActivityClient, AgenticoActivityFilter, AgenticoActivityOverview, AgenticoBackend } from '../backend/agenticoBackend';
import type { AgentActivity, AgentReview } from '../domain/agentActivity';
import type { AgentRun } from '../domain/agentRun';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';

const reasonOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

function useClient(backend: AgenticoBackend): AgenticoActivityClient | null {
    return backend.activity ?? null;
}

function money(value: number | undefined, currency: string, locale?: string): string {
    if (typeof value !== 'number') return '—';
    return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2 }).format(value);
}

function statusBadge(t: AgenticoDict, run: Pick<AgentRun, 'status' | 'confidence'>) {
    const label = { ok: t.activityStatusOk, 'below-threshold': t.activityStatusBelow, 'needs-approval': t.activityStatusApproval, error: t.activityStatusError }[run.status];
    const variant = ({ ok: 'success', 'below-threshold': 'warning', 'needs-approval': 'info', error: 'danger' } as const)[run.status];
    return <Badge variant={variant}>{typeof run.confidence === 'number' ? `${label} ${run.confidence.toFixed(2)}` : label}</Badge>;
}

function callerText(t: AgenticoDict, row: AgentActivity) {
    if (row.caller.kind === 'trigger') return `${t.activityCallerTrigger} · ${row.caller.id}`;
    return interpolate(row.caller.kind === 'chat' ? t.activityCallerChat : t.activityCallerUser, { id: row.caller.id });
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
        <Modal title={t.activityCorrect} size="lg" position="right" stackedBehind onClose={onClose} onSave={save}>
            <p className="mb-2 text-sm text-muted-foreground">{t.activityCorrectHelp}</p>
            {error && <Alert variant="danger">{error}</Alert>}
            <Form appearance="empty" showNotice={false} defaultValues={{ corrected: text }}>
                <CodeEditor name="corrected" language="json" minHeight={200} maxHeight={500} onChange={({ value }) => setText(String(value ?? ''))} />
            </Form>
        </Modal>
    );
}

/** The detail of a run: what it got, what it answered, how it went; run it again or correct it. */
function RunDetail({ client, row, currency, locale, onClose, onChanged }: { client: AgenticoActivityClient; row: AgentActivity; currency: string; locale?: string; onClose: () => void; onChanged: () => void }) {
    const t = useAgenticoI18n();
    const [correcting, setCorrecting] = useState(false);
    const [notice, setNotice] = useState<{ variant: 'success' | 'danger' | 'info'; text: string } | null>(null);
    const usage = row.usage;
    return (
        <Modal title={interpolate(t.activityDetailOf, { agent: row.agent })} size="xl" position="right" onClose={onClose} showCancel={false}>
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
                        { label: t.activityCost, value: row.unpriced && row.cost === undefined ? t.activityUnpriced : money(row.cost, currency, locale) },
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

/** Activity: the runs of the agents where the person is (a member: only theirs), with their filters. */
export function AgenticoActivityView({ backend, locale, projects }: { backend: AgenticoBackend; locale?: string; projects?: Array<{ id: string; name?: string }> }) {
    const t = useAgenticoI18n();
    const client = useClient(backend);
    const [filter, setFilter] = useState<AgenticoActivityFilter>({});
    const [rows, setRows] = useState<AgentActivity[] | null>(null);
    const [currency, setCurrency] = useState('USD');
    const [error, setError] = useState<string | null>(null);
    const [open, setOpen] = useState<AgentActivity | null>(null);

    const load = useCallback(async () => {
        if (!client) return;
        try {
            const answer = await client.list(filter);
            setRows(answer.activity);
            setCurrency(answer.currency);
            setError(null);
        } catch (failure) {
            setError(interpolate(t.activityLoadError, { error: reasonOf(failure) }));
        }
    }, [client, filter, t]);
    useEffect(() => { void load(); }, [load]);

    // The agents in the filter: those seen in the runs loaded without an agent chosen.
    const [agents, setAgents] = useState<string[]>([]);
    useEffect(() => {
        if (rows && !filter.agent) setAgents((known) => [...new Set([...known, ...rows.map((row) => row.agent)])].sort());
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
                    <Select name="agent" placeholderOption={{ label: t.activityAllAgents, value: '' }} options={agents.map((agent) => ({ label: agent, value: agent }))} onChange={({ value }) => set({ agent: value ? String(value) : undefined })} />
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
                    columns={[
                        { key: 'when', label: t.activityWhen },
                        { key: 'agent', label: t.activityAgent },
                        { key: 'project', label: t.activityProject },
                        { key: 'caller', label: t.activityCaller },
                        { key: 'outcome', label: t.activityOutcome },
                        { key: 'model', label: t.activityModel },
                        { key: 'cost', label: t.activityCost },
                        { key: 'duration', label: t.activityDuration },
                    ]}
                    records={rows.map((row) => ({ _key: row.id }))}
                    pagination={{ limit: 25 }}
                    onRowClick={(record) => setOpen(rows.find((row) => row.id === record._key) ?? null)}
                    renderCell={(record, key) => {
                        const row = rows.find((item) => item.id === record._key)!;
                        switch (key) {
                            case 'when': return new Date(row.at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
                            case 'agent': return row.agent;
                            case 'project': return row.context.project ?? '—';
                            case 'caller': return callerText(t, row);
                            case 'outcome': return statusBadge(t, row);
                            case 'model': return row.usage.model ?? '—';
                            case 'cost': return row.unpriced && row.cost === undefined ? t.activityUnpriced : money(row.cost, currency, locale);
                            case 'duration': return `${(row.usage.durationMs / 1000).toFixed(1)} s`;
                            default: return null;
                        }
                    }}
                />
            )}
            {open && <RunDetail client={client} row={open} currency={currency} locale={locale} onClose={() => setOpen(null)} onChanged={() => void load()} />}
        </Card>
    );
}

/** To review: one box per run of a trigger below the threshold or waiting for approval, with what to decide. */
export function AgenticoReviewQueue({ backend, locale, project, onCount }: { backend: AgenticoBackend; locale?: string; project?: string; onCount?: (open: number) => void }) {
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
        <Card title={t.reviewsTitle} header={<ActionButton variant="link" icon="refresh-cw" ariaLabel={t.reviewsTitle} onClick={() => void load()} />}>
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

/** The overview: activity of 30 days, what is to review, the spend of the month against the budget, and what is to do. */
export function AgenticoOverview({ backend, locale, onOpenReviews }: { backend: AgenticoBackend; locale?: string; onOpenReviews?: (project: string) => void }) {
    const t = useAgenticoI18n();
    const client = useClient(backend);
    const [overview, setOverview] = useState<AgenticoActivityOverview | null>(null);
    const [error, setError] = useState<string | null>(null);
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

    const budget = useMemo(() => {
        const spend = overview?.spend;
        if (!spend) return null;
        const total = Object.values(spend.budgets.projects ?? {}).reduce((sum, value) => sum + value, 0);
        return { spent: money(spend.spend.total, spend.currency, locale), budget: total > 0 ? money(total, spend.currency, locale) : null };
    }, [overview, locale]);

    if (!client) return null;
    return (
        <div className="space-y-3">
            {error && <Alert variant="danger">{error}</Alert>}
            {overview && (
                <>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                        <Card title={t.overviewActivity}>
                            <p className="text-2xl font-semibold">{interpolate(t.overviewRuns, { runs: String(overview.activity.runs) })}</p>
                            <div className="mt-1 flex flex-wrap gap-1">
                                {Object.entries(overview.activity.byStatus).map(([status, count]) => (
                                    <span key={status}>{statusBadge(t, { status: status as AgentRun['status'] })} {count}</span>
                                ))}
                            </div>
                        </Card>
                        <Card title={t.overviewToReview}>
                            <p className="text-2xl font-semibold">{overview.review.open}</p>
                        </Card>
                        {budget && (
                            <Card title={t.overviewSpend}>
                                <p className="text-2xl font-semibold">{budget.budget ? interpolate(t.overviewOfBudget, { spend: budget.spent, budget: budget.budget }) : budget.spent}</p>
                                {!budget.budget && <p className="text-xs text-muted-foreground">{t.overviewNoBudget}</p>}
                            </Card>
                        )}
                    </div>
                    <Card title={t.overviewTodo}>
                        {overview.todo.length === 0 && <p className="text-sm text-muted-foreground">{t.overviewNothing}</p>}
                        <ul className="space-y-2">
                            {overview.todo.map((item) => {
                                if (item.kind === 'review') {
                                    return (
                                        <li key={`review-${item.project}`}>
                                            <ActionButton variant="link" label={interpolate(t.overviewTodoReview, { count: String(item.count), project: item.project })} onClick={() => onOpenReviews?.(item.project)} />
                                        </li>
                                    );
                                }
                                if (item.kind === 'alert') {
                                    const alert = item.alert;
                                    const text = alert.kind === 'spend'
                                        ? interpolate(t.overviewTodoSpend, { target: alert.target, threshold: String(alert.threshold ?? ''), value: String(alert.value), limit: String(alert.limit) })
                                        : interpolate(t.overviewTodoFallbacks, { target: alert.target, value: String(alert.value), limit: String(alert.limit) });
                                    return (
                                        <li key={item.id} className="flex items-center gap-2">
                                            <Badge variant="warning">!</Badge>
                                            <span className="flex-1 text-sm">{text}</span>
                                            <LoadingButton variant="link" label={t.overviewCloseAlert} onClick={async () => { await client.closeAlert(item.id); await load(); }} />
                                        </li>
                                    );
                                }
                                return <li key={item.id} className="text-sm">{interpolate(t.overviewTodoProposal, { agent: item.agent })}</li>;
                            })}
                        </ul>
                    </Card>
                </>
            )}
        </div>
    );
}
