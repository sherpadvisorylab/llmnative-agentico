// CR-057: a workflow on the runner of the organization, inside its package card: the agents it launches, its triggers
// (the address of a webhook to copy or make again, the times of a schedule and their zone), "Check now" (CR-073: the
// round of a trigger `run` at once, no event to write), and its last runs. Every member sees it; only its admin changes it. The runs themselves are on the activity
// log, where every member of the organization sees them.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Form, LoadingButton, String as TextInput, Table, interpolate } from '@llmnative/react';
import type { PackageView, WorkflowRuleName, WorkflowState } from '../domain/runnerPackages';
import type { AgenticoDict } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import type { AppWorkflowView } from '../domain/appWorkflows';
import { findSubagentManifest } from '../domain/subagentRegistry';
import { CopyButton } from './AgenticoMcpSettings';
import { useEffortLabel } from './ModelEffortPicker';
import { recommendedText, SheetSection } from './agentSheet';
import { useModelNames } from './modelNames';

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const RULES: WorkflowRuleName[] = ['maxPerGroup', 'failuresToError', 'runMinutes'];
/** CR-079: the rules of process of a workflow on GitHub issues, from its package only. */
const PROCESS_RULES = ['maxChanges', 'failuresToBlock'] as const;

/**
 * The rules of a workflow as lines to read: those of groups, failures and time as they hold, then its rules of process
 * (CR-079). One and many said apart: "1 times" is no sentence.
 */
export function ruleTexts(t: AgenticoDict, rules: Partial<Record<WorkflowRuleName, number | null>> | undefined, extra: PackageView['workflowRules']): Array<{ rule: string; text: string }> {
    const said = (one: string, many: string, value: number) => (value === 1 ? one : interpolate(many, { count: String(value), minutes: String(value) }));
    const text = (rule: WorkflowRuleName | typeof PROCESS_RULES[number], value: number) => {
        switch (rule) {
            case 'maxPerGroup': return said(t.workflowMaxPerGroupOne, t.workflowMaxPerGroup, value);
            case 'failuresToError': return said(t.workflowFailuresToErrorOne, t.workflowFailuresToError, value);
            case 'runMinutes': return said(t.workflowRunMinutesOne, t.workflowRunMinutes, value);
            case 'maxChanges': return said(t.workflowMaxChangesOne, t.workflowMaxChanges, value);
            case 'failuresToBlock': return said(t.workflowFailuresToBlockOne, t.workflowFailuresToBlock, value);
        }
    };
    const lines: Array<{ rule: string; text: string }> = [];
    for (const rule of RULES) {
        const value = rules?.[rule];
        if (typeof value === 'number') lines.push({ rule, text: text(rule, value) });
    }
    for (const rule of PROCESS_RULES) {
        const value = extra?.[rule];
        if (typeof value === 'number') lines.push({ rule, text: text(rule, value) });
    }
    return lines;
}

const when = (at: string) => {
    const date = new Date(at);
    return Number.isNaN(date.getTime()) ? at : date.toLocaleString();
};

export function AgenticoWorkflowDetails({ t, pkg, editable, workflow }: {
    t: AgenticoDict;
    pkg: PackageView;
    editable: boolean;
    /** CR-076: the one the app declares, when the package is its engine: its agents, its runs, its "Check now". */
    workflow?: AppWorkflowView;
}) {
    const { backend } = useAgenticoSettings();
    const effortLabel = useEffortLabel();
    const modelNames = useModelNames((workflow?.agents ?? []).map((agent) => findSubagentManifest(agent.id)?.defaults?.model));
    const client = backend?.packages;
    const [state, setState] = useState<WorkflowState | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    // CR-073: the new address of a webhook its source does not follow (the app could not move it).
    const [warning, setWarning] = useState<string | null>(null);
    // CR-077: of the times, the organization chooses only its time zone.
    const [timezone, setTimezone] = useState<string | null>(null);

    const reload = useCallback(async () => {
        if (!client?.workflow) return;
        try {
            setState(await (workflow ? client.workflow(pkg.name, workflow.id) : client.workflow(pkg.name)));
            setError(null);
        } catch (failure) {
            setError(errorOf(failure));
        }
    }, [client, pkg.name, workflow?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    // What a change of the engine answers has the runs of all its workflows: those of this one read again.
    const settled = async (next: WorkflowState) => { if (workflow) await reload(); else setState(next); };
    useEffect(() => { void reload(); }, [reload]);

    const section = (title: React.ReactNode) => <h4 className="mt-2 text-sm font-semibold">{title}</h4>;
    const agents = pkg.agents ?? [];
    const triggers = state?.triggers ?? [];
    const schedules = triggers.filter((trigger) => trigger.type === 'schedule');
    // Before the runner answers (or a runner before 2.9): the triggers as the package declares them.
    const shown: WorkflowState['triggers'] = state?.capable ? triggers : (pkg.triggers ?? []).map((trigger) => ({
        id: trigger.id, type: trigger.type, enabled: true,
        ...(trigger.type === 'schedule' ? { default: trigger.cron, ...(trigger.timezone ? { timezone: trigger.timezone } : {}) } : {}),
    }));
    const canEdit = editable && Boolean(state?.editable) && Boolean(state?.capable);

    const saveTimezone = async () => {
        if (!client?.setWorkflowSchedules || timezone === null) return;
        setError(null);
        try {
            await settled(await client.setWorkflowSchedules(pkg.name, { timezone: timezone.trim() || null }));
            setTimezone(null);
            setNotice(t.workflowSaved);
        } catch (failure) {
            setError(errorOf(failure));
        }
    };

    // CR-077: as they hold, the workflow's: the same on every runner (those of the organization of before are put back).
    const rules = state?.rules ?? (pkg.workflowRules ? { maxPerGroup: pkg.workflowRules.maxPerGroup ?? null, failuresToError: pkg.workflowRules.failuresToError ?? null, runMinutes: pkg.workflowRules.runMinutes ?? null } : undefined);
    const ruleLines = ruleTexts(t, rules, pkg.workflowRules);

    const rotate = async (trigger: string) => {
        if (!client?.rotateWebhook) return;
        setError(null);
        setWarning(null);
        try {
            const { followed, ...next } = await client.rotateWebhook(pkg.name, trigger);
            await settled(next);
            // CR-073: whether the source of the events (e.g. the GitHub App) follows it, when the app moves it.
            if (followed && !followed.ok) {
                setNotice(null);
                setWarning(interpolate(t.workflowRotatedNotFollowed, { detail: followed.detail ?? '' }));
            } else {
                setNotice(followed?.ok ? t.workflowRotatedFollowed : t.workflowRotated);
            }
        } catch (failure) {
            setError(errorOf(failure));
        }
    };

    // CR-073: "Check now" — the round of its trigger `run` at once, on every object (as its periodic round).
    const runTrigger = shown.find((trigger) => trigger.type === 'run');
    const checkNow = async () => {
        if (!client?.launchWorkflow || !runTrigger) return;
        setError(null);
        try {
            const done = workflow && client.checkWorkflow ? await client.checkWorkflow(workflow.id) : await client.launchWorkflow(pkg.name, {}, runTrigger.id);
            setNotice(done.launched.length || done.skipped.length
                ? interpolate(t.workflowChecked, { launched: String(done.launched.length), skipped: String(done.skipped.length) })
                    + (done.skipped.length ? ` (${done.skipped.map((item) => `${item.key}: ${item.reason}`).join(', ')})` : '')
                : t.workflowCheckedNothing);
            await reload();
        } catch (failure) {
            setError(errorOf(failure));
        }
    };

    return (
        <div className="flex flex-col gap-4" data-section="workflow">
            {workflow && (
                <SheetSection id="agents" title={t.workflowAgents}>
                    {workflow.agents.length === 0 ? <p className="text-xs text-muted-foreground">{t.workflowNoAgents}</p> : (
                        <div className="divide-y divide-border rounded-lg border border-border bg-card">
                            {workflow.agents.map((agent) => {
                                const model = findSubagentManifest(agent.id)?.defaults;
                                return (
                                    <div key={agent.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm" data-agent={agent.id}>
                                        <span>{agent.label}</span>
                                        {model?.model && <span className="text-xs text-muted-foreground">{`${t.subagentsColModel}: ${recommendedText(model, effortLabel, modelNames)}`}</span>}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </SheetSection>
            )}
            {workflow && <SheetSection id="engine" title={t.workflowEngine} help={workflow.type ? interpolate(t.githubIssuesEngine, { version: pkg.version }) : interpolate(t.workflowEngineHelp, { name: pkg.label, version: pkg.version })} />}
            {/* CR-078: still on the engine of before; its repositories that wait for an update of their package. */}
            {workflow?.moves && <Alert variant="info">{t.githubIssuesMoves}</Alert>}
            {state?.githubIssues && state.githubIssues.repositoriesToUpdate.length > 0 && (
                <Alert variant="warning">{interpolate(t.githubIssuesToUpdate, { contracts: state.githubIssues.contracts.join(', '), repositories: state.githubIssues.repositoriesToUpdate.join(', ') })}</Alert>
            )}
            {!workflow && agents.length > 0 && (
                <section className="flex flex-col gap-1" data-section="agents">
                    {section(t.workflowAgents)}
                    <p className="font-mono text-xs">{agents.join(', ')}</p>
                    <p className="text-xs text-muted-foreground">{t.workflowAgentsHelp}</p>
                </section>
            )}
            {pkg.prepares && (
                <section className="flex flex-col gap-1" data-section="prepare">
                    {/* CR-073: a declared exception, said so; not a warning. */}
                    <Alert variant="info">{t.workflowPrepares}</Alert>
                    <p className="text-xs text-muted-foreground">{t.workflowPreparesHelp}</p>
                </section>
            )}
            {ruleLines.length > 0 && (
                <SheetSection id="rules" title={t.workflowRules} help={t.workflowRulesHelp}>
                    <ul className="list-disc pl-5 text-xs">
                        {ruleLines.map(({ rule, text }) => <li key={rule} data-rule={rule}>{text}</li>)}
                    </ul>
                </SheetSection>
            )}
            {state && !state.runner && <p className="text-xs text-muted-foreground">{t.packagesNoRunner}</p>}
            {state && state.runner && !state.capable && <Alert variant="warning">{t.workflowRunnerTooOld}</Alert>}
            {state && !editable && <p className="text-xs text-muted-foreground">{t.workflowReadOnly}</p>}

            <section className="flex flex-col gap-2" data-section="triggers">
                {section(t.workflowTriggers)}
                {shown.map((trigger) => (
                    <div key={trigger.id} className="flex flex-col gap-1 rounded-md border p-2" data-trigger={trigger.id}>
                        <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono text-sm">{trigger.id}</span>
                            <Badge variant="light">{trigger.type === 'webhook' ? t.workflowWebhook : trigger.type === 'schedule' ? t.workflowSchedule : t.workflowManual}</Badge>
                            {!trigger.enabled && <Badge variant="warning">{t.workflowOff}</Badge>}
                        </span>
                        {trigger.type === 'webhook' && (trigger.url || trigger.path) && (
                            <div className="flex flex-wrap items-center gap-2">
                                <code className="break-all text-xs">{trigger.url ?? trigger.path}</code>
                                <CopyButton text={trigger.url ?? trigger.path ?? ''} label={t.mcpCopy} copiedLabel={t.mcpCopied} />
                                {canEdit && <LoadingButton variant="outline-secondary" label={t.workflowRotate} onClick={() => rotate(trigger.id)} />}
                            </div>
                        )}
                        {trigger.type === 'webhook' && <p className="text-xs text-muted-foreground">{t.workflowWebhookHelp}</p>}
                        {trigger.type === 'schedule' && (
                            <p className="text-xs"><span className="font-mono">{trigger.cron ?? trigger.default}</span>{trigger.timezone ? ` · ${trigger.timezone}` : ''}</p>
                        )}
                    </div>
                ))}
                {canEdit && schedules.length > 0 && (
                    <Form appearance="empty" showNotice={false} defaultValues={{ timezone: '' }} onSubmit={() => false}>
                        <TextInput name="timezone" label={t.workflowTimezone} placeholder="Europe/Rome" onChange={({ value }) => setTimezone(String(value ?? ''))} />
                        <p className="text-xs text-muted-foreground">{t.workflowTimezoneHelp}</p>
                        <span><LoadingButton variant="outline-secondary" label={t.workflowSaveSchedules} disabled={timezone === null} onClick={saveTimezone} /></span>
                    </Form>
                )}
            </section>

            {canEdit && pkg.active && runTrigger && (
                <section className="flex flex-col gap-2" data-section="check">
                    {section(t.workflowCheckNow)}
                    <p className="text-xs text-muted-foreground">{workflow ? t.workflowCheckNowOwn : t.workflowCheckNowHelp}</p>
                    <span><LoadingButton variant="primary" icon="refresh-cw" label={t.workflowCheckNow} onClick={checkNow} /></span>
                </section>
            )}

            {state?.capable && (
                <section className="flex flex-col gap-2" data-section="runs">
                    {section(t.workflowRuns)}
                    {state.pendingApplies.length > 0 && <Alert variant="info">{interpolate(t.workflowPendingApplies, { count: String(state.pendingApplies.length) })}</Alert>}
                    {state.runs.length === 0 ? <p className="text-xs text-muted-foreground">{t.workflowRunsEmpty}</p> : (
                        <Table
                            columns={[
                                { key: 'at', label: t.workflowColWhen },
                                { key: 'agent', label: t.workflowColAgent },
                                { key: 'object', label: t.workflowColObject },
                                { key: 'status', label: t.workflowColStatus },
                            ]}
                            records={state.runs.map((run) => ({ _key: run.runId }))}
                            renderCell={(record, key) => {
                                const run = state.runs.find((item) => item.runId === record._key)!;
                                switch (key) {
                                    case 'at': return <span className="text-xs">{when(run.at)}</span>;
                                    case 'agent': return <span className="font-mono text-xs">{run.agent}{run.step && run.step > 1 ? ` · ${run.step}` : ''}</span>;
                                    case 'object': return <span className="font-mono text-xs">{run.object ?? '—'}</span>;
                                    case 'status': return run.failures && run.failures.count < run.failures.of
                                        ? <Badge variant="light">{interpolate(t.workflowRetry, { count: String(run.failures.count), of: String(run.failures.of) })}</Badge>
                                        : <Badge variant={run.status === 'ok' ? 'success' : run.status === 'error' || run.status === 'interrupted' ? 'danger' : run.status === 'needs-approval' ? 'warning' : 'light'}>{run.status}</Badge>;
                                    default: return null;
                                }
                            }}
                        />
                    )}
                    <p className="text-xs text-muted-foreground">{t.workflowRunsHelp}</p>
                </section>
            )}
            {notice && <Alert variant="success">{notice}</Alert>}
            {warning && <Alert variant="warning">{warning}</Alert>}
            {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
    );
}
