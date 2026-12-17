// CR-054: the packages on the runner of the organization (runner 2.7), under the Sub agents and the Tools of the app.
// One row each — the package, the app it belongs to, its version and state — and a click opens it: what it does, its
// input and output, the switch that turns it on for the organization (its admin) and, for a tool, the configuration it
// asks for. The values of the configuration stay on the runner: the page sends them and only sees which are given.
import React, { useCallback, useEffect, useState } from 'react';
import { ActionButton, Alert, Badge, Form, Icon, Modal, Password, String as TextInput, Switch, Table, interpolate } from '@llmnative/react';
import { AgenticoBackendError } from '../backend/agenticoBackend';
import type { PackageInstalledOn, PackagesInstalled } from '../domain/runnerInstalled';
import { activationKey, type PackageKind, type PackagesState, type PackageView } from '../domain/runnerPackages';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { SaveFooter, useDirty } from './saveState';
import { FieldTable, fieldsOf } from './schemaFieldTable';
import { reloadChatPackages } from '../domain/chatPackages';
import { AgenticoWorkflowDetails } from './AgenticoWorkflowDetails';

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The state of the packages of the organization, read once and again after a change. */
function usePackages() {
    const { backend } = useAgenticoSettings();
    const client = backend?.packages;
    const [state, setState] = useState<PackagesState | null>(null);
    const [error, setError] = useState<string | null>(null);
    const reload = useCallback(async () => {
        if (!client) return;
        try {
            setState(await client.get());
            setError(null);
        } catch (failure) {
            setError(errorOf(failure));
        }
    }, [client]);
    useEffect(() => { void reload(); }, [reload]);
    // CR-075: on which runners each is installed, read apart: a runner that is off does not hold the page.
    const [installed, setInstalled] = useState<PackagesInstalled | null>(null);
    useEffect(() => {
        let live = true;
        client?.installed?.().then((read) => { if (live) setInstalled(read); }, () => undefined);
        return () => { live = false; };
    }, [client]);
    return { client, state, setState, error, reload, installed };
}

function StateBadges({ t, pkg }: { t: AgenticoDict; pkg: PackageView }) {
    return (
        <span className="flex flex-wrap items-center gap-1">
            {pkg.status === 'broken' && <Badge variant="danger">{t.packagesBroken}</Badge>}
            {pkg.status === 'not-registered' && (pkg.uninstalled ? <Badge variant="light">{t.runnerPackagesNotInstalled}</Badge> : <Badge variant="warning">{t.packagesNotRegistered}</Badge>)}
            {pkg.status === 'ready' && <Badge variant={pkg.active ? 'success' : 'light'}>{pkg.active ? t.packagesActive : t.packagesInactive}</Badge>}
            {pkg.needsRunner && <Badge variant="warning">{t.packagesNeedsRunner}</Badge>}
        </span>
    );
}

/** CR-075: the runners a package is installed on, with the version there; the sheet of those the person administers opens. */
function InstalledOn({ t, on, onOpenRunner }: { t: AgenticoDict; on: PackageInstalledOn[]; onOpenRunner?: (id: string) => void }) {
    if (!on.length) return <span className="text-xs text-muted-foreground">{t.packagesInstalledNowhere}</span>;
    return (
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {on.map(({ runner, version, manage }) => (
                <span key={runner.id} className="inline-flex items-center gap-1" data-installed-on={runner.id}>
                    {manage && onOpenRunner
                        // Its own click: not that of the row.
                        ? <span onClick={(event) => event.stopPropagation()}><ActionButton variant="link" className="!p-0 text-xs" label={runner.name} title={interpolate(t.packagesOpenRunner, { name: runner.name })} onClick={() => onOpenRunner(runner.id)} /></span>
                        : <span>{runner.name}</span>}
                    <span className="text-muted-foreground">v{version}</span>
                </span>
            ))}
        </span>
    );
}

/** The packages of one kind on the runner; nothing when the backend has none (an app without runner 2.7). */
export function AgenticoPackagesSection({ kind, onStack, onOpenRunner, showEmpty = false }: {
    kind: PackageKind;
    onStack?: (open: boolean) => void;
    /** CR-075: opens the sheet of a runner. */
    onOpenRunner?: (id: string) => void;
    showEmpty?: boolean;
}) {
    const t = useAgenticoI18n();
    const { client, state, setState, error, reload, installed } = usePackages();
    const [editing, setEditing] = useState<string | null>(null);
    const open = (name: string | null) => { setEditing(name); onStack?.(name !== null); };
    if (!client) return null;
    const packages = (state?.packages ?? []).filter((pkg) => pkg.kind === kind);
    if (!error && !packages.length && state?.runner && !showEmpty) return null;
    if (!error && !state) return null;
    const onOf = (pkg: PackageView) => installed?.installed[activationKey(pkg.kind, pkg.name)] ?? [];
    const current = packages.find((pkg) => pkg.name === editing);

    return (
        <section className="flex flex-col gap-2" data-section="packages" data-kind={kind}>
            {kind !== 'workflow' && <h4 className="mt-2 text-sm font-semibold">{t.packagesTitle}</h4>}
            <p className="text-xs text-muted-foreground">{kind === 'agent' ? t.packagesIntroAgents : kind === 'tool' ? t.packagesIntroTools : t.workflowsIntro}</p>
            {kind === 'workflow' && state && !packages.length && <p className="text-xs text-muted-foreground">{t.workflowsEmpty}</p>}
            {error && <Alert variant="danger">{interpolate(t.packagesLoadError, { error })}</Alert>}
            {state && !state.runner && <p className="text-xs text-muted-foreground">{t.packagesNoRunner}</p>}
            {packages.length > 0 && (
                <Table
                    columns={[
                        { key: 'package', label: t.packagesColPackage },
                        { key: 'owner', label: t.packagesColApp },
                        { key: 'state', label: t.packagesColState },
                        ...(installed ? [{ key: 'installed', label: t.packagesInstalledOn }] : []),
                        { key: 'open', label: '' },
                    ]}
                    records={packages.map((pkg) => ({ _key: pkg.name }))}
                    onRowClick={(record) => open(String(record._key))}
                    renderCell={(record, key) => {
                        const pkg = packages.find((item) => item.name === record._key)!;
                        switch (key) {
                            case 'package': return (
                                <div className="min-w-0" data-package={pkg.name}>
                                    <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                        {pkg.label}
                                        <span className="text-xs font-normal text-muted-foreground">v{pkg.version}</span>
                                    </div>
                                    <div className="line-clamp-1 text-xs text-muted-foreground">{pkg.description}</div>
                                </div>
                            );
                            case 'owner': return pkg.own ? <Badge variant="light">{t.packagesOwn}</Badge> : <span className="font-mono text-xs">{pkg.owner}</span>;
                            case 'state': return <StateBadges t={t} pkg={pkg} />;
                            case 'installed': return <InstalledOn t={t} on={onOf(pkg)} {...(onOpenRunner ? { onOpenRunner } : {})} />;
                            case 'open': return <Icon name="chevron-right" size={16} className="text-muted-foreground" />;
                            default: return null;
                        }
                    }}
                />
            )}
            {installed && installed.unread.length > 0 && packages.length > 0 && <p className="text-xs text-muted-foreground">{interpolate(t.packagesInstalledUnread, { runners: installed.unread.join(', ') })}</p>}
            {current && state && (
                <PackageModal
                    t={t}
                    pkg={current}
                    {...(installed ? { installedOn: onOf(current) } : {})}
                    {...(onOpenRunner ? { onOpenRunner } : {})}
                    editable={state.editable && current.status === 'ready'}
                    onSaved={(next) => { if (next) setState(next); else void reload(); }}
                    onClose={() => open(null)}
                />
            )}
        </section>
    );
}

/** A package: what it does, its input and output, and — for the admin — on or off and its configuration. */
function PackageModal({ t, pkg, installedOn, onOpenRunner, editable, onSaved, onClose }: {
    t: AgenticoDict;
    pkg: PackageView;
    /** CR-075: the runners it is on (missing: not known). */
    installedOn?: PackageInstalledOn[];
    onOpenRunner?: (id: string) => void;
    editable: boolean;
    onSaved: (state?: PackagesState) => void;
    onClose: () => void;
}) {
    const { backend } = useAgenticoSettings();
    const client = backend!.packages!;
    const [active, setActive] = useState(pkg.active);
    const [values, setValues] = useState<Record<string, string>>({});
    const [errors, setErrors] = useState<string[]>([]);
    const [confirming, setConfirming] = useState<{ text: string; on: boolean } | null>(null);
    const typed = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ''));
    const dirty = useDirty({ active, typed });

    const save = async (confirm = false) => {
        setErrors([]);
        try {
            if (Object.keys(typed).length) await (pkg.kind === 'workflow' ? client.setToolConfig(pkg.name, typed, 'workflow') : client.setToolConfig(pkg.name, typed));
            const next = active !== pkg.active ? await client.setActive(pkg.kind, pkg.name, active, confirm) : undefined;
            onSaved(next);
            // CR-055: the chat offers what is on now.
            void reloadChatPackages();
            onClose();
        } catch (error) {
            if (error instanceof AgenticoBackendError && error.code === 'needs-confirmation') {
                const list = (value: unknown) => (Array.isArray(value) ? value.map(String) : []);
                // CR-057: a workflow on switches on what it uses; an agent or a tool off switches off the workflows using it.
                const on = list(error.details.switchOn);
                const agents = list(error.details.agents);
                const workflows = list(error.details.workflows);
                // CR-059: a workflow that prepares the container of its agents says it, and is confirmed with that.
                const prepares = error.details.prepares === true;
                setConfirming(on.length || prepares
                    ? { on: true, text: [on.length ? interpolate(t.packagesNeedsConfirmationOn, { items: on.join(', ') }) : '', prepares ? t.workflowPrepares : ''].filter(Boolean).join(' ') }
                    : { on: false, text: [agents.length ? interpolate(t.packagesNeedsConfirmation, { agents: agents.join(', ') }) : '', workflows.length ? interpolate(t.packagesNeedsConfirmationWorkflows, { workflows: workflows.join(', ') }) : ''].filter(Boolean).join(' ') });
                return;
            }
            if (error instanceof AgenticoBackendError && error.code === 'workflow-incomplete') {
                const problems = Array.isArray(error.details.problems) ? error.details.problems.map(String) : [];
                setErrors([interpolate(t.packagesWorkflowIncomplete, { problems: problems.join('; ') })]);
                return;
            }
            if (error instanceof AgenticoBackendError && error.code === 'needs-config') {
                const fields = Array.isArray(error.details.fields) ? error.details.fields.map(String) : [];
                setErrors([interpolate(t.packagesNeedsConfig, { fields: fields.join(', ') })]);
                return;
            }
            // CR-075: something it uses was taken off the runner.
            if (error instanceof AgenticoBackendError && error.code === 'not-installed') {
                setErrors([interpolate(t.packagesNotInstalledNeeds, { packages: Array.isArray(error.details.packages) ? error.details.packages.map(String).join(', ') : '' })]);
                return;
            }
            // #45: a workflow does not start on a runner without its default model.
            if (error instanceof AgenticoBackendError && error.code === 'runner-no-default') {
                setErrors([t.packagesRunnerNoDefault]);
                return;
            }
            setErrors([error instanceof AgenticoBackendError && error.code === 'no-runner' ? t.packagesNoRunner : interpolate(t.routingSaveError, { error: errorOf(error) })]);
        }
    };

    const section = (title: React.ReactNode) => <h4 className="mt-2 text-sm font-semibold">{title}</h4>;
    return (
        <Modal
            title={pkg.label}
            header={<span className="font-mono text-sm text-muted-foreground">{pkg.name} · v{pkg.version}</span>}
            position="right"
            size="xl"
            onClose={onClose}
            footer={editable ? <SaveFooter dirty={dirty} onSave={() => save()} onCancel={onClose} /> : <ActionButton variant="link" label={t.settingsClose} onClick={onClose} />}
        >
            <div className="flex flex-col gap-4" data-package-modal={pkg.name}>
                <p className="whitespace-pre-line text-sm">{pkg.description}</p>
                <span className="flex flex-wrap items-center gap-1.5">
                    {pkg.own ? <Badge variant="light">{t.packagesOwn}</Badge> : <Badge variant="light">{pkg.owner}</Badge>}
                    {pkg.kind === 'tool' && <Badge variant={pkg.writes ? 'warning' : 'light'}>{pkg.writes ? t.toolsWrite : t.toolsRead}</Badge>}
                    {pkg.runtime && <Badge variant="light">{pkg.runtime}</Badge>}
                    {pkg.kind === 'agent' && pkg.execution === 'harness' && <Badge variant="info">{t.packagesWithTools}</Badge>}
                    <StateBadges t={t} pkg={pkg} />
                </span>
                {installedOn && (
                    <section className="flex flex-col gap-1" data-section="installed">
                        {section(t.packagesInstalledOn)}
                        <InstalledOn t={t} on={installedOn} {...(onOpenRunner ? { onOpenRunner } : {})} />
                    </section>
                )}
                {pkg.problem && <Alert variant="warning">{pkg.problem}</Alert>}
                {/* CR-056: the tools an agent works with (switched on with it). */}
                {pkg.kind === 'agent' && (pkg.tools?.length ?? 0) > 0 && (
                    <section className="flex flex-col gap-1" data-section="tools">
                        {section(t.packagesAgentTools)}
                        <p className="font-mono text-xs">{pkg.tools!.join(', ')}</p>
                        <p className="text-xs text-muted-foreground">{t.packagesAgentToolsHelp}</p>
                    </section>
                )}
                {pkg.kind === 'workflow' && <AgenticoWorkflowDetails t={t} pkg={pkg} editable={editable} />}
                {pkg.status === 'ready' && (
                    <Form appearance="empty" showNotice={false} defaultValues={{ active: pkg.active ? 'true' : '' }} onSubmit={() => false}>
                        <Switch name="active" label={t.packagesActive} valueChecked="true" disabled={!editable} onChange={({ value }) => { setActive(Boolean(value)); setConfirming(null); }} />
                        <p className="text-xs text-muted-foreground">{t.packagesActiveHelp}</p>
                    </Form>
                )}
                {/* Next to the switch, where the person looks when saving: a confirmation to give, or why it was refused. */}
                {confirming && (
                    <Alert variant="warning">
                        <div className="flex flex-col gap-2">
                            <span>{confirming.text}</span>
                            <span><ActionButton variant="outline-secondary" label={confirming.on ? t.packagesConfirmOn : t.packagesConfirm} onClick={() => { void save(true); }} /></span>
                        </div>
                    </Alert>
                )}
                {errors.length > 0 && <Alert variant="danger">{errors.map((error, i) => <p key={i} className="text-sm">{error}</p>)}</Alert>}
                {pkg.config && pkg.config.length > 0 && (
                    <section className="flex flex-col gap-2" data-section="config">
                        {section(t.packagesConfig)}
                        <p className="text-xs text-muted-foreground">{t.packagesConfigHelp}</p>
                        <Form appearance="empty" showNotice={false} defaultValues={Object.fromEntries(pkg.config.map((field) => [field.name, '']))} onSubmit={() => false}>
                            {pkg.config.map((field) => {
                                const label = (
                                    <span className="flex items-center gap-1.5">
                                        {field.label ?? field.name}
                                        <Badge variant={field.given ? 'success' : field.required === false ? 'light' : 'warning'}>{field.given ? t.packagesGiven : t.packagesMissing}</Badge>
                                    </span>
                                );
                                const props = {
                                    name: field.name,
                                    label,
                                    disabled: !editable,
                                    placeholder: field.given ? t.packagesKeep : '',
                                    onChange: ({ value }: { value: unknown }) => setValues((all) => ({ ...all, [field.name]: String(value ?? '') })),
                                };
                                return <div key={field.name} data-config={field.name}>{field.secret ? <Password {...props} /> : <TextInput {...props} />}</div>;
                            })}
                        </Form>
                    </section>
                )}
                {pkg.commands?.map((command) => (
                    <section key={command.name} className="flex flex-col gap-2" data-command={command.name}>
                        {section(<><span className="font-mono">{command.name}</span> <span className="font-normal text-muted-foreground">· {command.summary}</span></>)}
                        <p className="text-xs font-medium">{t.packagesInput}</p>
                        <FieldTable t={t} fields={fieldsOf(command.inputSchema as Record<string, unknown>)} />
                        <p className="text-xs font-medium">{t.packagesOutput}</p>
                        <FieldTable t={t} fields={fieldsOf(command.outputSchema as Record<string, unknown>)} />
                    </section>
                ))}
                {pkg.inputSchema && (
                    <section className="flex flex-col gap-2" data-section="params">
                        {section(t.toolsParams)}
                        <FieldTable t={t} fields={fieldsOf(pkg.inputSchema as Record<string, unknown>)} />
                    </section>
                )}
                {pkg.outputSchema && (
                    <section className="flex flex-col gap-2" data-section="result">
                        {section(t.toolsResult)}
                        <FieldTable t={t} fields={fieldsOf(pkg.outputSchema as Record<string, unknown>)} />
                    </section>
                )}
            </div>
        </Modal>
    );
}
