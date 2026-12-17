// CR-036 (architettura §6.7): the guidelines of an agent in the project — the approved ones, the proposals of the
// people and of the Reviewer with their trial, and the Reviewer to run. Approving, rejecting, removing and running the
// Reviewer are of an admin (the server refuses the others); anyone of the organization proposes.
import React, { useCallback, useEffect, useState } from 'react';
import { ActionButton, Alert, Badge, Card, Form, LoadingButton, Modal, ModalYesNo, Repeat, Select, String as TextInput, Table, TextArea, interpolate, useFormController } from '@llmnative/react';
import type { AgenticoBackend } from '../backend/agenticoBackend';
import type { AgentGuidelines, AgentProposal } from '../domain/agentActivity';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { reasonOf } from './activityFormat';
import { SaveFooter } from './saveState';

/** The id the Reviewer writes its proposals with (`REVIEWER_AGENT` of the server). */
export const REVIEWER = 'agenticoReviewer';

/**
 * CR-063: the tab Guidelines of the panel: the agents of the server (their cards, the Reviewer aside) and, for the one
 * chosen, its approved guidelines and the proposals to decide. Nothing without the activity log of a server.
 */
export function AgenticoGuidelinesTab({ backend, agent, locale }: { backend: AgenticoBackend; agent?: string; locale?: string }) {
    const t = useAgenticoI18n();
    const [agents, setAgents] = useState<Array<{ id: string; label?: string }> | null>(null);
    const [error, setError] = useState<string | null>(null);
    const client = backend.activity;
    useEffect(() => {
        if (!client?.cards) return undefined;
        let live = true;
        client.cards().then(
            (cards) => { if (live) setAgents(cards.filter((card) => card.id !== REVIEWER).map((card) => ({ id: card.id, label: card.label }))); },
            (failure) => { if (live) setError(interpolate(t.activityLoadError, { error: reasonOf(failure) })); },
        );
        return () => { live = false; };
    }, [client, t]);
    if (!client) return null;
    if (error) return <Alert variant="danger">{error}</Alert>;
    if (!agents) return null;
    return <AgenticoGuidelines backend={backend} agents={agents} {...(agent ? { agent } : {})} {...(locale ? { locale } : {})} />;
}

const byText = (t: AgenticoDict, by: string) => (by === REVIEWER ? t.guidelinesReviewer : by);

/** Why the Reviewer proposed nothing, in words. */
function skippedText(t: AgenticoDict, skipped: string, errors: number): string {
    if (skipped === 'not enough errors') return interpolate(t.guidelinesSkipFewErrors, { errors: String(errors) });
    if (skipped === 'not a declarative agent') return t.guidelinesSkipNotDeclarative;
    if (skipped === 'no guidelines proposed') return t.guidelinesSkipNoneProposed;
    return skipped;
}

function Lines({ lines }: { lines: string[] }) {
    return (
        <ul className="list-disc space-y-1 pl-5 text-sm">
            {lines.map((line, index) => <li key={index}>{line}</li>)}
        </ul>
    );
}

function ProposeEditor({ onSave, onClose }: { onSave: (lines: string[], reason: string) => Promise<void>; onClose: () => void }) {
    const t = useAgenticoI18n();
    // The guidelines are rows of a Repeat of the framework (one guideline each), read from the record of the form.
    const form = useFormController();
    const [reason, setReason] = useState('');
    const [error, setError] = useState<string | null>(null);
    const rows = Array.isArray(form.record?.lines) ? (form.record!.lines as Array<{ text?: unknown } | null>) : [];
    const lines = rows.map((row) => String(row?.text ?? '').trim()).filter(Boolean);
    const save = async () => {
        if (!lines.length || !reason.trim()) {
            setError(t.guidelinesProposeEmpty);
            return false;
        }
        try {
            await onSave(lines, reason.trim());
            onClose();
            return true;
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
            return false;
        }
    };
    return (
        <Modal title={t.guidelinesPropose} size="lg" position="right" onClose={onClose} footer={<SaveFooter dirty={Boolean(lines.length || reason.trim())} onSave={save} onCancel={onClose} />}>
            {error && <Alert variant="danger">{error}</Alert>}
            <Form controller={form} appearance="empty" showNotice={false} defaultValues={{ lines: [{ text: '' }], reason: '' }}>
                <div className="space-y-3">
                    <Repeat name="lines" label={t.guidelinesProposeLines} layout="inline" minItems={1}>
                        {({ index }) => <TextInput name={`lines.${index}.text`} placeholder={t.guidelinesProposeLinePlaceholder} />}
                    </Repeat>
                    <TextArea name="reason" label={t.guidelinesProposeReason} minHeight={72} onChange={({ value }) => setReason(String(value ?? ''))} />
                </div>
            </Form>
        </Modal>
    );
}

/**
 * Guidelines: for the agent chosen among `agents` (the app knows its agents), the guidelines approved in the project,
 * the open proposals (what changes, why, from how many errors, the trial on the cases already decided) to approve or
 * reject, those decided before, and the Reviewer to run. `agent`: the one to open with (e.g. from the Overview).
 */
export function AgenticoGuidelines({ backend, agents, agent: initial, locale }: { backend: AgenticoBackend; agents: Array<{ id: string; label?: string }>; agent?: string; locale?: string }) {
    const t = useAgenticoI18n();
    const client = backend.activity ?? null;
    const [agent, setAgent] = useState(initial ?? agents[0]?.id ?? '');
    const [data, setData] = useState<{ guidelines: AgentGuidelines | null; proposals: AgentProposal[] } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<{ variant: 'success' | 'info'; text: string } | null>(null);
    const [proposing, setProposing] = useState(false);
    const [clearing, setClearing] = useState(false);

    useEffect(() => { if (initial) setAgent(initial); }, [initial]);

    const load = useCallback(async () => {
        if (!client || !agent) return;
        try {
            setData(await client.guidelines(agent));
            setError(null);
        } catch (failure) {
            setError(interpolate(t.activityLoadError, { error: reasonOf(failure) }));
        }
    }, [client, agent, t]);
    useEffect(() => { setData(null); setNotice(null); void load(); }, [load]);

    if (!client) return null;
    if (!agents.length) return <p className="text-sm text-muted-foreground">{t.guidelinesNoAgents}</p>;

    const act = async (work: () => Promise<unknown>) => {
        try {
            await work();
            await load();
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
        }
    };
    const when = (iso: string) => new Date(iso).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' });
    const open = data?.proposals.filter((proposal) => proposal.status === 'open') ?? [];
    const decided = data?.proposals.filter((proposal) => proposal.status !== 'open') ?? [];
    const statusLabel = { approved: t.guidelinesStatusApproved, rejected: t.guidelinesStatusRejected, superseded: t.guidelinesStatusSuperseded, open: '' };
    const statusVariant = ({ approved: 'success', rejected: 'danger', superseded: 'secondary', open: 'info' } as const);

    return (
        <Card
            title={t.guidelinesTitle}
            header={(
                <div className="flex items-center gap-1">
                    <ActionButton variant="link" icon="refresh-cw" ariaLabel={t.guidelinesTitle} onClick={() => void load()} />
                    <ActionButton variant="outline-secondary" icon="plus" label={t.guidelinesPropose} onClick={() => setProposing(true)} />
                    <LoadingButton
                        variant="outline-primary"
                        icon="sparkles"
                        label={t.guidelinesRunReviewer}
                        onClick={() => act(async () => {
                            const answer = await client.review(agent);
                            setNotice(answer.proposal
                                ? { variant: 'success', text: interpolate(t.guidelinesReviewerDone, { errors: String(answer.errors) }) }
                                : { variant: 'info', text: interpolate(t.guidelinesReviewerSkipped, { reason: skippedText(t, answer.skipped ?? '', answer.errors) }) });
                        })}
                    />
                </div>
            )}
        >
            <div className="space-y-4">
                <Form key={agent} appearance="empty" showNotice={false} defaultValues={{ agent }}>
                    <Select name="agent" label={t.guidelinesAgent} options={agents.map((item) => ({ label: item.label ?? item.id, value: item.id }))} onChange={({ value }) => value && setAgent(String(value))} />
                </Form>
                {error && <Alert variant="danger">{error}</Alert>}
                {notice && <Alert variant={notice.variant}>{notice.text}</Alert>}
                {data && (
                    <>
                        <section className="space-y-2">
                            <div className="flex items-center gap-2">
                                <h4 className="flex-1 text-sm font-medium">{t.guidelinesApproved}</h4>
                                {data.guidelines?.lines.length ? <ActionButton variant="outline-danger" icon="trash-2" label={t.guidelinesClear} onClick={() => setClearing(true)} /> : null}
                            </div>
                            {data.guidelines?.lines.length ? (
                                <>
                                    <Lines lines={data.guidelines.lines} />
                                    <p className="text-xs text-muted-foreground">{interpolate(t.guidelinesApprovedBy, { by: data.guidelines.approvedBy, at: when(data.guidelines.approvedAt) })}</p>
                                </>
                            ) : <p className="text-sm text-muted-foreground">{t.guidelinesNone}</p>}
                        </section>
                        <section className="space-y-2">
                            <h4 className="text-sm font-medium">{t.guidelinesProposals}</h4>
                            {open.length === 0 && <p className="text-sm text-muted-foreground">{t.guidelinesNoProposals}</p>}
                            {open.map((proposal) => (
                                <Card
                                    key={proposal.id}
                                    title={interpolate(t.guidelinesProposedBy, { by: byText(t, proposal.by), at: when(proposal.at) })}
                                    header={typeof proposal.errors === 'number' ? <Badge variant="secondary">{interpolate(t.guidelinesErrors, { count: String(proposal.errors) })}</Badge> : undefined}
                                    footer={(
                                        <div className="flex flex-wrap justify-end gap-2">
                                            <LoadingButton variant="outline-danger" icon="x" label={t.guidelinesReject} onClick={() => act(() => client.decide(agent, proposal.id, false))} />
                                            <LoadingButton variant="primary" icon="check" label={t.guidelinesApprove} onClick={() => act(() => client.decide(agent, proposal.id, true))} />
                                        </div>
                                    )}
                                >
                                    <p className="mb-2 text-sm">{proposal.reason}</p>
                                    {proposal.trial && (
                                        <p className="mb-2 text-xs text-muted-foreground">
                                            {interpolate(t.guidelinesTrial, { cases: String(proposal.trial.cases), before: String(proposal.trial.before), after: String(proposal.trial.after) })}
                                        </p>
                                    )}
                                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                        <div>
                                            <p className="mb-1 text-xs font-medium text-muted-foreground">{t.guidelinesCurrent}</p>
                                            {proposal.current.length ? <Lines lines={proposal.current} /> : <p className="text-sm text-muted-foreground">—</p>}
                                        </div>
                                        <div>
                                            <p className="mb-1 text-xs font-medium text-muted-foreground">{t.guidelinesProposed}</p>
                                            <Lines lines={proposal.proposed} />
                                        </div>
                                    </div>
                                </Card>
                            ))}
                        </section>
                        {decided.length > 0 && (
                            <section className="space-y-2">
                                <h4 className="text-sm font-medium">{t.guidelinesHistory}</h4>
                                <Table
                                    columns={[{ key: 'when', label: t.activityWhen }, { key: 'by', label: t.guidelinesProposeReason }, { key: 'status', label: t.activityOutcome }]}
                                    records={decided.map((proposal) => ({ _key: proposal.id }))}
                                    pagination={{ limit: 10, sticky: false }}
                                    renderCell={(record, key) => {
                                        const proposal = decided.find((item) => item.id === record._key)!;
                                        switch (key) {
                                            case 'when': return when(proposal.at);
                                            case 'by': return `${byText(t, proposal.by)} · ${proposal.reason}`;
                                            case 'status': return <Badge variant={statusVariant[proposal.status]}>{statusLabel[proposal.status]}</Badge>;
                                            default: return null;
                                        }
                                    }}
                                />
                            </section>
                        )}
                    </>
                )}
            </div>
            {proposing && <ProposeEditor onClose={() => setProposing(false)} onSave={async (lines, reason) => { await client.propose(agent, lines, reason); await load(); }} />}
            {clearing && (
                <ModalYesNo
                    title={t.guidelinesClear}
                    danger
                    yesLabel={t.guidelinesClear}
                    onClose={() => setClearing(false)}
                    onYes={async () => { await act(() => client.clearGuidelines(agent)); setClearing(false); return true; }}
                >
                    {t.guidelinesClearConfirm}
                </ModalYesNo>
            )}
        </Card>
    );
}
