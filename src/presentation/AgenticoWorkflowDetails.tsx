// CR-057: a workflow on the runner of the organization, inside its package card: the agents it launches, its triggers
// (the address of a webhook to copy or make again, the times of a schedule and their zone), "Launch now" with an
// event, and its last runs. Every member sees it; only its admin changes it. The runs themselves are on the activity
// log, where every member of the organization sees them.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Form, LoadingButton, String as TextInput, Switch, Table, TextArea, interpolate } from '@llmnative/react';
import type { PackageView, WorkflowState } from '../domain/runnerPackages';
import type { AgenticoDict } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { CopyButton } from './AgenticoMcpSettings';

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const when = (at: string) => {
    const date = new Date(at);
    return Number.isNaN(date.getTime()) ? at : date.toLocaleString();
};

export function AgenticoWorkflowDetails({ t, pkg, editable }: { t: AgenticoDict; pkg: PackageView; editable: boolean }) {
    const { backend } = useAgenticoSettings();
    const client = backend?.packages;
    const [state, setState] = useState<WorkflowState | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [crons, setCrons] = useState<Record<string, string>>({});
    const [enabled, setEnabled] = useState<Record<string, boolean>>({});
    const [timezone, setTimezone] = useState<string | null>(null);
    const [event, setEvent] = useState('{}');

    const reload = useCallback(async () => {
        if (!client?.workflow) return;
        try {
            setState(await client.workflow(pkg.name));
            setError(null);
        } catch (failure) {
            setError(errorOf(failure));
        }
    }, [client, pkg.name]);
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
            setState(await client.setWorkflowSchedules(pkg.name, { schedules: set, ...(timezone !== null ? { timezone: timezone.trim() || null } : {}) }));
            setCrons({});
            setEnabled({});
            setTimezone(null);
            setNotice(t.workflowSaved);
        } catch (failure) {
            setError(errorOf(failure));
        }
    };

    const rotate = async (trigger: string) => {
        if (!client?.rotateWebhook) return;
        setError(null);
        try {
            setState(await client.rotateWebhook(pkg.name, trigger));
            setNotice(t.workflowRotated);
        } catch (failure) {
            setError(errorOf(failure));
        }
    };

    const launch = async () => {
        if (!client?.launchWorkflow) return;
        setError(null);
        let given: unknown;
        try {
            given = JSON.parse(event || '{}');
        } catch {
            setError(t.workflowEventInvalid);
            return;
        }
        if (!given || typeof given !== 'object' || Array.isArray(given)) {
            setError(t.workflowEventInvalid);
            return;
        }
        try {
            const done = await client.launchWorkflow(pkg.name, given as Record<string, unknown>);
            setNotice(interpolate(t.workflowLaunched, { launched: String(done.launched.length), skipped: String(done.skipped.length) })
                + (done.skipped.length ? ` (${done.skipped.map((item) => `${item.key}: ${item.reason}`).join(', ')})` : ''));
            await reload();
        } catch (failure) {
            setError(errorOf(failure));
        }
    };

    return (
        <div className="flex flex-col gap-4" data-section="workflow">
            {agents.length > 0 && (
                <section className="flex flex-col gap-1" data-section="agents">
                    {section(t.workflowAgents)}
                    <p className="font-mono text-xs">{agents.join(', ')}</p>
                    <p className="text-xs text-muted-foreground">{t.workflowAgentsHelp}</p>
                </section>
            )}
            {pkg.prepares && (
                <section className="flex flex-col gap-1" data-section="prepare">
                    <Alert variant="warning">{t.workflowPrepares}</Alert>
                    <p className="text-xs text-muted-foreground">{t.workflowPreparesHelp}</p>
                </section>
            )}
            {pkg.workflowRules && (
                <section className="flex flex-col gap-1" data-section="rules">
                    {section(t.workflowRules)}
                    <ul className="list-disc pl-5 text-xs">
                        {pkg.workflowRules.maxPerGroup !== undefined && <li data-rule="maxPerGroup">{interpolate(t.workflowMaxPerGroup, { count: String(pkg.workflowRules.maxPerGroup) })}</li>}
                        {pkg.workflowRules.failuresToError !== undefined && <li data-rule="failuresToError">{interpolate(t.workflowFailuresToError, { count: String(pkg.workflowRules.failuresToError) })}</li>}
                        {pkg.workflowRules.runMinutes !== undefined && <li data-rule="runMinutes">{interpolate(t.workflowRunMinutes, { minutes: String(pkg.workflowRules.runMinutes) })}</li>}
                    </ul>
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

            {canEdit && pkg.active && (
                <section className="flex flex-col gap-2" data-section="launch">
                    {section(t.workflowLaunch)}
                    <p className="text-xs text-muted-foreground">{t.workflowLaunchHelp}</p>
                    <Form appearance="empty" showNotice={false} defaultValues={{ event: '{}' }} onSubmit={() => false}>
                        <TextArea name="event" label={t.workflowEvent} minHeight={72} onChange={({ value }) => setEvent(String(value ?? ''))} />
                    </Form>
                    <span><LoadingButton variant="primary" label={t.workflowLaunch} onClick={launch} /></span>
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
            {error && <p className="text-sm text-destructive">{error}</p>}
        </div>
    );
}
