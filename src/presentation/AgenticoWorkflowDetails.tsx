// CR-057: a workflow on the runner of the organization, inside its package card: the agents it launches, its triggers
// (the address of a webhook to copy or make again, the times of a schedule and their zone), "Check now" (CR-073: the
// round of a trigger `run` at once, no event to write), and its last runs. Every member sees it; only its admin changes it. The runs themselves are on the activity
// log, where every member of the organization sees them.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Form, Input, LoadingButton, String as TextInput, Switch, Table, interpolate } from '@llmnative/react';
import type { PackageView, WorkflowRuleName, WorkflowRulesPatch, WorkflowRulesState, WorkflowState } from '../domain/runnerPackages';
import type { AgenticoDict } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import type { AppWorkflowView } from '../domain/appWorkflows';
import { findSubagentManifest } from '../domain/subagentRegistry';
import { CopyButton } from './AgenticoMcpSettings';
import { useEffortLabel } from './ModelEffortPicker';
import { recommendedText, SheetSection } from './agentSheet';

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const RULES: WorkflowRuleName[] = ['runMinutes', 'failuresToError', 'maxPerGroup'];

/** #44: the bounds of a rule on the runner (runMinutes never past a claim). */
const boundsOf = (rule: WorkflowRuleName, rules: WorkflowRulesState): [number, number] => (rule === 'runMinutes' ? [1, rules.claimMinutes] : rule === 'failuresToError' ? [1, 20] : [1, 100]);

/** #44: what the fields changed say: a whole number, or null (empty: the manifest's again); invalid: null overall. */
export function rulesPatchOf(drafts: Partial<Record<WorkflowRuleName, string>>, rules: WorkflowRulesState): WorkflowRulesPatch | null {
    const patch: WorkflowRulesPatch = {};
    for (const rule of RULES) {
        const text = drafts[rule];
        if (text === undefined) continue;
        if (text.trim() === '') {
            patch[rule] = null;
            continue;
        }
        const value = Number(text);
        const [min, max] = boundsOf(rule, rules);
        if (!Number.isInteger(value) || value < min || value > max) return null;
        patch[rule] = value;
    }
    return patch;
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
    const client = backend?.packages;
    const [state, setState] = useState<WorkflowState | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    // CR-073: the new address of a webhook its source does not follow (the app could not move it).
    const [warning, setWarning] = useState<string | null>(null);
    const [crons, setCrons] = useState<Record<string, string>>({});
    const [enabled, setEnabled] = useState<Record<string, boolean>>({});
    const [timezone, setTimezone] = useState<string | null>(null);
    // #44: the rules changed in their fields (by rule, as typed), and the key that rebuilds them once saved.
    const [ruleDrafts, setRuleDrafts] = useState<Partial<Record<WorkflowRuleName, string>>>({});
    const [rulesKey, setRulesKey] = useState(0);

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

    const saveSchedules = async () => {
        if (!client?.setWorkflowSchedules) return;
        setError(null);
        try {
            const set: Record<string, string | false | null> = {};
            for (const trigger of schedules) {
                const cron = crons[trigger.id];
                const on = enabled[trigger.id];
                if (on === false) set[trigger.id] = false;
                else if (cron !== undefined) set[trigger.id] = cron.trim() ? cron.trim() : null;
                else if (on === true && !trigger.enabled) set[trigger.id] = null;
            }
            await settled(await client.setWorkflowSchedules(pkg.name, { schedules: set, ...(timezone !== null ? { timezone: timezone.trim() || null } : {}) }));
            setCrons({});
            setEnabled({});
            setTimezone(null);
            setNotice(t.workflowSaved);
        } catch (failure) {
            setError(errorOf(failure));
        }
    };

    const rules = state?.rules;
    const rulesPatch = rules ? rulesPatchOf(ruleDrafts, rules) : null;
    const saveRules = async () => {
        if (!client?.setWorkflowRules || !rulesPatch) return;
        setError(null);
        try {
            await settled(await client.setWorkflowRules(pkg.name, rulesPatch));
            setRuleDrafts({});
            setRulesKey((value) => value + 1);
            setNotice(t.workflowSaved);
        } catch (failure) {
            setError(errorOf(failure) === 'runner-too-old' ? t.workflowRulesTooOld : errorOf(failure));
        }
    };
    const ruleLabel = (rule: WorkflowRuleName) => (rule === 'runMinutes' ? t.workflowRuleRunMinutes : rule === 'failuresToError' ? t.workflowRuleFailures : t.workflowRuleMaxPerGroup);
    const manifestValue = (value: number | null) => (value === null ? t.workflowRuleNoLimit : String(value));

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
                                        {model?.model && <span className="text-xs text-muted-foreground">{`${t.subagentsColModel}: ${recommendedText(model, effortLabel)}`}</span>}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </SheetSection>
            )}
            {workflow && <SheetSection id="engine" title={t.workflowEngine} help={interpolate(t.workflowEngineHelp, { name: pkg.label, version: pkg.version })} />}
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
            {rules && (
                // #44 (runner 2.15): the rules as they hold for the organization; its admin changes them.
                <section className="flex flex-col gap-2" data-section="rules">
                    {section(t.workflowRules)}
                    {canEdit && client?.setWorkflowRules ? (
                        <>
                            <p className="text-xs text-muted-foreground">{t.workflowRulesHelp}</p>
                            <Form key={rulesKey} appearance="empty" showNotice={false} defaultValues={Object.fromEntries(RULES.map((rule) => [rule, rules.source[rule] === 'tenant' && rules[rule] !== null ? String(rules[rule]) : '']))} onSubmit={() => false}>
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                    {RULES.map((rule) => {
                                        const [min, max] = boundsOf(rule, rules);
                                        return (
                                            <Input
                                                key={rule}
                                                name={rule}
                                                type="number"
                                                min={min}
                                                max={max}
                                                step={1}
                                                label={ruleLabel(rule)}
                                                placeholder={manifestValue(rules.manifest[rule])}
                                                feedback={rules.source[rule] === 'tenant' ? interpolate(t.workflowRuleOwn, { value: manifestValue(rules.manifest[rule]) }) : interpolate(t.workflowRuleFromManifest, { value: manifestValue(rules.manifest[rule]) })}
                                                onChange={({ value }: { value?: unknown }) => setRuleDrafts((before) => ({ ...before, [rule]: value === undefined || value === null ? '' : String(value) }))}
                                            />
                                        );
                                    })}
                                </div>
                            </Form>
                            {!rulesPatch && <Alert variant="warning">{interpolate(t.workflowRulesInvalid, { claim: String(rules.claimMinutes) })}</Alert>}
                            <span><LoadingButton variant="outline-secondary" label={t.workflowSaveRules} disabled={!rulesPatch || Object.keys(rulesPatch).length === 0} onClick={saveRules} /></span>
                        </>
                    ) : (
                        <ul className="list-disc pl-5 text-xs">
                            {rules.maxPerGroup !== null && <li data-rule="maxPerGroup">{interpolate(t.workflowMaxPerGroup, { count: String(rules.maxPerGroup) })}</li>}
                            <li data-rule="failuresToError">{interpolate(t.workflowFailuresToError, { count: String(rules.failuresToError) })}</li>
                            {rules.runMinutes !== null && <li data-rule="runMinutes">{interpolate(t.workflowRunMinutes, { minutes: String(rules.runMinutes) })}</li>}
                        </ul>
                    )}
                </section>
            )}
            {!rules && pkg.workflowRules && (
                <section className="flex flex-col gap-1" data-section="rules">
                    {section(t.workflowRules)}
                    <ul className="list-disc pl-5 text-xs">
                        {pkg.workflowRules.maxPerGroup !== undefined && <li data-rule="maxPerGroup">{interpolate(t.workflowMaxPerGroup, { count: String(pkg.workflowRules.maxPerGroup) })}</li>}
                        {pkg.workflowRules.failuresToError !== undefined && <li data-rule="failuresToError">{interpolate(t.workflowFailuresToError, { count: String(pkg.workflowRules.failuresToError) })}</li>}
                        {pkg.workflowRules.runMinutes !== undefined && <li data-rule="runMinutes">{interpolate(t.workflowRunMinutes, { minutes: String(pkg.workflowRules.runMinutes) })}</li>}
                    </ul>
                    {canEdit && <p className="text-xs text-muted-foreground">{t.workflowRulesTooOld}</p>}
                </section>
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
                        {trigger.type === 'schedule' && !canEdit && (
                            <p className="text-xs"><span className="font-mono">{trigger.cron ?? trigger.default}</span>{trigger.timezone ? ` · ${trigger.timezone}` : ''}</p>
                        )}
                        {trigger.type === 'schedule' && canEdit && (
                            <Form appearance="empty" showNotice={false} defaultValues={{ cron: trigger.cron && trigger.cron !== trigger.default ? trigger.cron : '', on: trigger.enabled ? 'true' : '' }} onSubmit={() => false}>
                                <TextInput name="cron" label={t.workflowCron} placeholder={trigger.default ?? ''} onChange={({ value }) => setCrons((all) => ({ ...all, [trigger.id]: String(value ?? '') }))} />
                                <p className="text-xs text-muted-foreground">{interpolate(t.workflowCronHelp, { cron: trigger.default ?? '' })}</p>
                                <Switch name="on" label={t.workflowScheduleOn} valueChecked="true" onChange={({ value }) => setEnabled((all) => ({ ...all, [trigger.id]: Boolean(value) }))} />
                            </Form>
                        )}
                    </div>
                ))}
                {canEdit && schedules.length > 0 && (
                    <Form appearance="empty" showNotice={false} defaultValues={{ timezone: '' }} onSubmit={() => false}>
                        <TextInput name="timezone" label={t.workflowTimezone} placeholder="Europe/Rome" onChange={({ value }) => setTimezone(String(value ?? ''))} />
                        <p className="text-xs text-muted-foreground">{t.workflowTimezoneHelp}</p>
                        <span><LoadingButton variant="outline-secondary" label={t.workflowSaveSchedules} onClick={saveSchedules} /></span>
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
