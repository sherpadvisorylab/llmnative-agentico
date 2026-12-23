// CR-054: the packages on the runner of the organization (runner 2.7), under the Sub agents and the Tools of the app.
// One row each — the package, the app it belongs to, its version and state — and a click opens it: what it does, its
// input and output, the switch that turns it on for the organization (its admin) and, for a tool, the configuration it
// asks for. The values of the configuration stay on the runner: the page sends them and only sees which are given.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActionButton, Alert, Badge, Form, Icon, LoadingButton, Modal, Password, String as TextInput, Switch, Table, interpolate } from '@llmnative/react';
import { AgenticoBackendError } from '../backend/agenticoBackend';
import { installedByText, type PackageInstalledOn, type PackagesInstalled } from '../domain/runnerInstalled';
import { activationKey, switchOnEffects, toolLabel, type PackagesState, type PackageView } from '../domain/runnerPackages';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { SaveFooter, useDirty } from './saveState';
import { FieldTable, fieldsOf } from './schemaFieldTable';
import { reloadChatPackages } from '../domain/chatPackages';
import { AgenticoWorkflowDetails } from './AgenticoWorkflowDetails';
import { CommandSections, RecommendedSection, SheetSection, ToolLines, type ToolLine } from './agentSheet';
import type { AppWorkflowView } from '../domain/appWorkflows';
import { McpReachSection } from './AgenticoMcpSettings';
import { AgenticoGitHubIssues } from './AgenticoGitHubIssues';
import type { McpAccessView } from '../domain/mcpAccess';

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The state of the packages of the organization, read once and again after a change. */
export function usePackages() {
    const { backend } = useAgenticoSettings();
    const client = backend?.packages;
    const [state, setState] = useState<PackagesState | null>(null);
    const [error, setError] = useState<string | null>(null);
    // CR-075: on which runners each is installed, read apart: a runner that is off does not hold the page.
    const [installed, setInstalled] = useState<PackagesInstalled | null>(null);
    const live = useRef(true);
    useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
    const readInstalled = useCallback(() => {
        client?.installed?.().then((read) => { if (live.current) setInstalled(read); }, () => undefined);
    }, [client]);
    const reload = useCallback(async () => {
        if (!client) return;
        try {
            setState(await client.get());
            setError(null);
        } catch (failure) {
            setError(errorOf(failure));
        }
        // CR-079: read again with the rest (after a move a workflow is in another package, on its runner).
        readInstalled();
    }, [client, readInstalled]);
    useEffect(() => { void reload(); }, [reload]);
    return { client, state, setState, error, reload, installed };
}

export function StateBadges({ t, pkg }: { t: AgenticoDict; pkg: PackageView }) {
    return (
        <span className="flex flex-wrap items-center gap-1">
            {pkg.status === 'broken' && <Badge variant="danger">{t.packagesBroken}</Badge>}
            {pkg.status === 'not-registered' && (pkg.uninstalled ? <Badge variant="light">{t.runnerPackagesNotInstalled}</Badge> : <Badge variant="warning">{t.packagesNotRegistered}</Badge>)}
            {pkg.status === 'ready' && <Badge variant={pkg.active ? 'success' : 'light'}>{pkg.active ? t.packagesActive : t.packagesInactive}</Badge>}
            {pkg.needsRunner && <Badge variant="warning">{t.packagesNeedsRunner}</Badge>}
            {/* CR-079: an update of one of the app, in the row too and not only in its sheet. */}
            {pkg.latest && <Badge variant="warning">{interpolate(t.packagesLatestBadge, { version: pkg.latest })}</Badge>}
        </span>
    );
}

/** A row: a package, or a workflow the app declares with the package that runs it. */
type Row = { key: string; label: string; description: string; pkg: PackageView; workflow?: AppWorkflowView };

/** CR-075: the runners a package is installed on, with the version there; the sheet of those the person administers opens. */
export function InstalledOn({ t, on, onOpenRunner }: { t: AgenticoDict; on: PackageInstalledOn[]; onOpenRunner?: (id: string) => void }) {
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

/** CR-076: the tools named, as they are read: from the packages, else made from the id. */
export const toolLines = (names: readonly string[], packages: readonly PackageView[]): ToolLine[] => names.map((name) => {
    const pkg = packages.find((item) => item.kind === 'tool' && item.name === name);
    return { name, label: pkg?.label ?? toolLabel(name), ...(pkg ? { description: pkg.description } : {}) };
});

/** The workflows: those the app declares, and those on the runner; nothing without packages (an app without runner 2.7). */
export function AgenticoWorkflowsSettings({ onStack, onOpenRunner, openWorkflow, onWorkflowOpened }: {
    onStack?: (open: boolean) => void;
    /** CR-075: opens the sheet of a runner. */
    onOpenRunner?: (id: string) => void;
    /**
     * CR-082: a workflow to open at once (`#agentico/workflows/<id>`): the id the app declares it with, or the name of a
     * package workflow the app does not declare. One nobody sees here opens nothing: the tab stays as it is.
     */
    openWorkflow?: string;
    onWorkflowOpened?: () => void;
}) {
    const t = useAgenticoI18n();
    const { client, state, setState, error, reload, installed } = usePackages();
    const [editing, setEditing] = useState<string | null>(null);
    const open = (name: string | null) => { setEditing(name); onStack?.(name !== null); };
    // CR-076: the workflows the app declares, in place of the package that runs them (its engine).
    const declared = state?.workflows ?? [];
    // CR-078: nor its own package before its organization moves, nor the engine it ran on after.
    const packages = (state?.packages ?? []).filter((pkg) => pkg.kind === 'workflow' && !declared.some((item) => [item.engine, item.package, item.before].includes(pkg.name)));
    const rows: Row[] = [
        ...declared.flatMap((workflow): Row[] => {
            const pkg = state?.packages.find((item) => item.kind === 'workflow' && item.name === workflow.engine);
            return pkg ? [{ key: `declared:${workflow.id}`, label: workflow.name, description: workflow.description ?? '', pkg: { ...pkg, active: workflow.active }, workflow }] : [];
        }),
        ...packages.map((pkg) => ({ key: pkg.name, label: pkg.label, description: pkg.description, pkg })),
    ];
    // CR-082: the sheet of the workflow the link names, once the workflows are known; an id nobody sees here: only the tab.
    const wanted = openWorkflow && state ? rows.find((row) => (row.workflow ? row.workflow.id === openWorkflow : row.key === openWorkflow)) ?? null : undefined;
    useEffect(() => {
        if (wanted === undefined) return;
        if (wanted) open(wanted.key);
        onWorkflowOpened?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wanted === undefined ? undefined : wanted?.key ?? null]);
    if (!client) return null;
    if (!error && !state) return null;
    const onOf = (pkg: PackageView) => installed?.installed[activationKey(pkg.kind, pkg.name)] ?? [];
    const current = rows.find((row) => row.key === editing);

    return (
        <section className="flex flex-col gap-2" data-section="packages" data-kind="workflow">
            <p className="text-xs text-muted-foreground">{t.workflowsIntro}</p>
            {state && !rows.length && <p className="text-xs text-muted-foreground">{t.workflowsEmpty}</p>}
            {error && <Alert variant="danger">{interpolate(t.packagesLoadError, { error })}</Alert>}
            {state && !state.runner && <p className="text-xs text-muted-foreground">{t.packagesNoRunner}</p>}
            {/* CR-078: its connections, the address of its GitHub App and the move, for its admin. */}
            {state?.editable && declared.some((item) => item.package) && <AgenticoGitHubIssues t={t} onChanged={() => { void reload(); }} />}
            {rows.length > 0 && (
                <Table
                    columns={[
                        { key: 'package', label: t.packagesColPackage },
                        ...(declared.length ? [{ key: 'projects', label: t.workflowColProjects }] : []),
                        { key: 'owner', label: t.packagesColApp },
                        { key: 'state', label: t.packagesColState },
                        ...(installed ? [{ key: 'installed', label: t.packagesInstalledOn }] : []),
                        { key: 'open', label: '' },
                    ]}
                    records={rows.map((row) => ({ _key: row.key }))}
                    onRowClick={(record) => open(String(record._key))}
                    renderCell={(record, key) => {
                        const { pkg, label, description, workflow } = rows.find((item) => item.key === record._key)!;
                        switch (key) {
                            case 'package': return (
                                <div className="min-w-0" data-package={workflow ? workflow.id : pkg.name}>
                                    <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                        {label}
                                        {!workflow && <span className="text-xs font-normal text-muted-foreground">v{pkg.version}</span>}
                                    </div>
                                    <div className="line-clamp-1 text-xs text-muted-foreground">{description}</div>
                                    {workflow && <div className="line-clamp-1 text-xs">{workflow.agents.map((agent) => agent.label).join(', ') || t.workflowNoAgents}</div>}
                                </div>
                            );
                            case 'projects': return <span className="text-xs">{!workflow ? '—' : workflow.projects.map((project) => project.name).join(', ') || <span className="text-muted-foreground">{t.workflowNoProjects}</span>}</span>;
                            case 'owner': return pkg.own ? <Badge variant="light">{t.packagesOwn}</Badge> : <span className="font-mono text-xs">{pkg.owner}</span>;
                            case 'state': return <StateBadges t={t} pkg={pkg} />;
                            case 'installed': return <InstalledOn t={t} on={onOf(pkg)} {...(onOpenRunner ? { onOpenRunner } : {})} />;
                            case 'open': return <Icon name="chevron-right" size={16} className="text-muted-foreground" />;
                            default: return null;
                        }
                    }}
                />
            )}
            {installed && installed.unread.length > 0 && rows.length > 0 && <p className="text-xs text-muted-foreground">{interpolate(t.packagesInstalledUnread, { runners: installed.unread.join(', ') })}</p>}
            {current && state && (
                <PackageModal
                    t={t}
                    pkg={current.pkg}
                    {...(current.workflow ? { workflow: current.workflow } : {})}
                    packages={state.packages}
                    {...(installed ? { installedOn: onOf(current.pkg) } : {})}
                    {...(onOpenRunner ? { onOpenRunner } : {})}
                    editable={state.editable && current.pkg.status === 'ready'}
                    onSaved={(next) => { if (next) setState(next); else void reload(); }}
                    onClose={() => open(null)}
                />
            )}
        </section>
    );
}

/** CR-076: what a sheet changes of a package: on or off for the organization, its configuration. Without one, nothing. */
export function usePackageEditor(t: AgenticoDict, pkg?: PackageView, workflow?: AppWorkflowView, packages: readonly PackageView[] = []) {
    const { backend } = useAgenticoSettings();
    const client = backend?.packages;
    const [active, setActive] = useState(Boolean(pkg?.active));
    const [values, setValues] = useState<Record<string, string>>({});
    const [errors, setErrors] = useState<string[]>([]);
    const [confirming, setConfirming] = useState<{ text: string; on: boolean } | null>(null);
    const typed = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== ''));
    const dirty = useDirty({ active, typed });
    // CR-079: what switching it on brings, said next to the switch before Save: Save is then the confirmation.
    const effects = pkg && active && !pkg.active ? switchOnEffects(pkg, packages) : null;
    const notice = effects && (effects.prepares || effects.switchOn.length) ? effects : null;

    /** Saves what changed: the state it answers (none: only the configuration); null when refused or to confirm (said). */
    const save = async (confirmed = false): Promise<{ state?: PackagesState } | null> => {
        setErrors([]);
        if (!pkg || !client || !dirty) return {};
        // Confirmed by Save only with what it brings in sight; anything else the server asks is asked as before.
        const confirm = confirmed || Boolean(notice);
        try {
            if (Object.keys(typed).length) await (pkg.kind === 'workflow' ? client.setToolConfig(pkg.name, typed, 'workflow') : client.setToolConfig(pkg.name, typed));
            const next = active === pkg.active ? undefined : workflow && client.setWorkflow ? await client.setWorkflow(workflow.id, active, confirm) : await client.setActive(pkg.kind, pkg.name, active, confirm);
            // CR-055: the chat offers what is on now.
            void reloadChatPackages();
            return next ? { state: next } : {};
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
                return null;
            }
            if (error instanceof AgenticoBackendError && error.code === 'workflow-incomplete') {
                const problems = Array.isArray(error.details.problems) ? error.details.problems.map(String) : [];
                setErrors([interpolate(t.packagesWorkflowIncomplete, { problems: problems.join('; ') })]);
                return null;
            }
            if (error instanceof AgenticoBackendError && error.code === 'needs-config') {
                const fields = Array.isArray(error.details.fields) ? error.details.fields.map(String) : [];
                setErrors([interpolate(t.packagesNeedsConfig, { fields: fields.join(', ') })]);
                return null;
            }
            if (error instanceof AgenticoBackendError && (error.code === 'engine-too-old' || error.code === 'runner-unreachable')) {
                setErrors([error.code === 'engine-too-old' ? t.workflowEngineTooOld : t.workflowNotSwitched]);
                return null;
            }
            // CR-075: something it uses was taken off the runner.
            if (error instanceof AgenticoBackendError && error.code === 'not-installed') {
                setErrors([interpolate(t.packagesNotInstalledNeeds, { packages: Array.isArray(error.details.packages) ? error.details.packages.map(String).join(', ') : '' })]);
                return null;
            }
            // #45: a workflow does not start on a runner without its default model.
            if (error instanceof AgenticoBackendError && error.code === 'runner-no-default') {
                setErrors([t.packagesRunnerNoDefault]);
                return null;
            }
            setErrors([error instanceof AgenticoBackendError && error.code === 'no-runner' ? t.packagesNoRunner : interpolate(t.routingSaveError, { error: errorOf(error) })]);
            return null;
        }
    };
    return {
        dirty, save, errors, confirming, notice,
        /** Being switched on: Save says so while it waits. */
        switchingOn: Boolean(pkg && active && !pkg.active),
        change: (value: boolean) => { setActive(value); setConfirming(null); },
        type: (name: string, value: string) => setValues((all) => ({ ...all, [name]: value })),
    };
}
type PackageEditor = ReturnType<typeof usePackageEditor>;

/** The switch of a package, and next to it, where the person looks when saving, a confirmation to give or why it was refused. */
export function PackageSwitch({ t, editor, active, disabled, help, onConfirm }: { t: AgenticoDict; editor: PackageEditor; active: boolean; disabled: boolean; help: string; onConfirm: () => void }) {
    const { confirming, errors, notice } = editor;
    return (
        <>
            <Form appearance="empty" showNotice={false} defaultValues={{ active: active ? 'true' : '' }} onSubmit={() => false}>
                <Switch name="active" label={t.packagesActive} valueChecked="true" disabled={disabled} onChange={({ value }) => editor.change(Boolean(value))} />
                <p className="text-xs text-muted-foreground">{help}</p>
            </Form>
            {/* CR-079: what switching it on brings, before Save; Save confirms it. */}
            {notice && !confirming && (
                <Alert variant="info">
                    <div className="flex flex-col gap-1" data-section="switch-on-notice">
                        {notice.switchOn.length > 0 && <span>{interpolate(t.packagesNeedsConfirmationOn, { items: notice.switchOn.join(', ') })}</span>}
                        {notice.prepares && <span>{t.workflowPrepares}</span>}
                        {notice.prepares && <span className="text-xs">{t.workflowPreparesHelp}</span>}
                        <span className="text-xs">{t.packagesSwitchOnSaveConfirms}</span>
                    </div>
                </Alert>
            )}
            {confirming && (
                <Alert variant="warning">
                    <div className="flex flex-col gap-2">
                        <span>{confirming.text}</span>
                        <span><ActionButton variant="outline-secondary" label={confirming.on ? t.packagesConfirmOn : t.packagesConfirm} onClick={onConfirm} /></span>
                    </div>
                </Alert>
            )}
            {errors.length > 0 && <Alert variant="danger">{errors.map((error, i) => <p key={i} className="text-sm">{error}</p>)}</Alert>}
        </>
    );
}

/** The configuration a package asks for: its values stay on the runner, here only which are given. */
export function PackageConfig({ t, editor, pkg, editable }: { t: AgenticoDict; editor: PackageEditor; pkg: PackageView; editable: boolean }) {
    if (!pkg.config?.length) return null;
    return (
        <SheetSection id="config" title={t.packagesConfig} help={t.packagesConfigHelp}>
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
                        onChange: ({ value }: { value: unknown }) => editor.type(field.name, String(value ?? '')),
                    };
                    return <div key={field.name} data-config={field.name}>{field.secret ? <Password {...props} /> : <TextInput {...props} />}</div>;
                })}
            </Form>
        </SheetSection>
    );
}

/**
 * CR-077: the app has another version of one of its own: "Update" installs it on the runners of who administers them
 * (CR-075); the others are named. To change what a workflow decides (its rules, its times) is to update it.
 */
export function PackageUpdate({ t, pkg, on, onUpdated }: { t: AgenticoDict; pkg: PackageView; on: PackageInstalledOn[]; onUpdated: () => void }) {
    const { backend } = useAgenticoSettings();
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState<string[]>([]);
    const client = backend?.runnerPackages;
    const update = async (runnerId: string) => {
        setError(null);
        try {
            // Asked for by a click on "Update": what the new version needs comes with it.
            await client!.change(runnerId, 'install', { kind: pkg.kind, name: pkg.name }, true);
            setDone((all) => [...all, runnerId]);
            onUpdated();
        } catch (failure) {
            setError(interpolate(t.routingSaveError, { error: errorOf(failure) }));
        }
    };
    return (
        <div className="flex flex-col gap-2" data-update={pkg.name}>
            <Alert variant="info">{interpolate(t.packagesUpdateAvailable, { version: pkg.latest ?? '' })}</Alert>
            <span className="flex flex-wrap items-center gap-2">
                {on.filter((item) => item.manage && client && !done.includes(item.runner.id)).map((item) => (
                    <LoadingButton key={item.runner.id} variant="outline-primary" icon="download" label={interpolate(t.packagesUpdateOn, { name: item.runner.name })} onClick={() => update(item.runner.id)} />
                ))}
            </span>
            {done.length > 0 && <p className="text-xs text-muted-foreground">{t.packagesUpdated}</p>}
            {!on.some((item) => item.manage) && <p className="text-xs text-muted-foreground">{t.packagesUpdateAsk}</p>}
            {error && <Alert variant="danger">{error}</Alert>}
        </div>
    );
}

/** A package: what it does, its input and output, and — for the admin — on or off and its configuration. */
export function PackageModal({ t, pkg, workflow, packages, mcp, where, onOpenTool, installedOn, onOpenRunner, editable, onSaved, onClose }: {
    t: AgenticoDict;
    pkg: PackageView;
    /** CR-076: a workflow the app declares: `pkg` is the package that runs it (its engine). */
    workflow?: AppWorkflowView;
    /** The others, for the names of the tools it uses. */
    packages: PackageView[];
    /** CR-052: who reaches it through MCP. */
    mcp?: McpAccessView;
    /** An agent: where the chat offers it. */
    where?: string;
    onOpenTool?: (name: string) => void;
    /** CR-075: the runners it is on (missing: not known). */
    installedOn?: PackageInstalledOn[];
    onOpenRunner?: (id: string) => void;
    editable: boolean;
    onSaved: (state?: PackagesState) => void;
    onClose: () => void;
}) {
    const editor = usePackageEditor(t, pkg, workflow, packages);
    const dirty = editor.dirty;
    const save = async (confirm = false) => {
        const saved = await editor.save(confirm);
        if (!saved) return;
        onSaved(saved.state);
        onClose();
    };

    // CR-076: the agents of the app are always on; one switched off before can only be switched on again.
    const always = pkg.kind === 'agent' && pkg.own && pkg.active;
    return (
        <Modal
            title={workflow?.name ?? pkg.label}
            header={<span className="text-sm text-muted-foreground">{workflow ? t.packagesOwn : <><code>{pkg.name}</code> · {pkg.own ? t.packagesOwn : interpolate(t.agentsGroupOther, { name: pkg.owner })} · v{pkg.version}{(pkg.installedBy?.length ?? 0) > 1 ? <> · {interpolate(t.packagesInstalledBy, { apps: installedByText(pkg.installedBy!) })}</> : null}</>}</span>}
            position="right"
            size="xl"
            onClose={onClose}
            footer={editable ? <SaveFooter dirty={dirty} onSave={() => save()} onCancel={onClose} {...(editor.switchingOn ? { loadingLabel: t.packagesSwitchingOn } : {})} /> : <ActionButton variant="link" label={t.settingsClose} onClick={onClose} />}
        >
            <div className="flex flex-col gap-4" data-package-modal={workflow?.id ?? pkg.name}>
                {(workflow ? workflow.description : pkg.description) && <p className="whitespace-pre-line text-sm">{workflow ? workflow.description : pkg.description}</p>}
                <span className="flex flex-wrap items-center gap-1.5">
                    {pkg.kind === 'tool' && <Badge variant={pkg.writes ? 'warning' : 'light'}>{pkg.writes ? t.toolsWrite : t.toolsRead}</Badge>}
                    {!workflow && pkg.runtime && <Badge variant="light">{pkg.runtime}</Badge>}
                    {pkg.kind === 'agent' && pkg.execution === 'harness' && <Badge variant="info">{t.packagesWithTools}</Badge>}
                    <StateBadges t={t} pkg={pkg} />
                </span>
                {pkg.problem && <Alert variant="warning">{pkg.problem}</Alert>}
                {pkg.status === 'ready' && <PackageSwitch t={t} editor={editor} active={pkg.active} disabled={!editable || always} help={workflow ? t.workflowActiveHelp : always ? t.agentsAlwaysActive : t.packagesActiveHelp} onConfirm={() => { void save(true); }} />}
                {pkg.kind === 'agent' && pkg.defaults && <RecommendedSection t={t} defaults={pkg.defaults} />}
                {workflow && (
                    <SheetSection id="projects" title={t.workflowColProjects}>
                        <p className="text-sm">{workflow.projects.map((project) => project.name).join(', ') || <span className="text-muted-foreground">{t.workflowNoProjects}</span>}</p>
                    </SheetSection>
                )}
                {/* CR-056: the tools an agent works with (switched on with it). CR-076: by name, each with its sheet. */}
                {pkg.kind === 'agent' && (
                    <SheetSection id="tools" title={t.subagentsToolsTitle} {...(pkg.tools?.length ? { help: t.packagesAgentToolsHelp } : {})}>
                        <ToolLines t={t} tools={toolLines(pkg.tools ?? [], packages)} {...(onOpenTool ? { onOpenTool } : {})} />
                    </SheetSection>
                )}
                {pkg.kind === 'agent' && where && <SheetSection id="where" title={t.subagentsWhereTitle}><p className="text-sm">{where}</p></SheetSection>}
                {pkg.kind !== 'workflow' && <McpReachSection t={t} access={mcp} what={pkg.kind === 'agent' ? 'subagents' : 'tools'} id={pkg.name.replace('/', '.')} />}
                {pkg.kind === 'workflow' && <AgenticoWorkflowDetails t={t} pkg={pkg} editable={editable} {...(workflow ? { workflow } : {})} />}
                {installedOn && (
                    <SheetSection id="installed" title={t.packagesInstalledOn}>
                        <InstalledOn t={t} on={installedOn} {...(onOpenRunner ? { onOpenRunner } : {})} />
                        {pkg.latest && <PackageUpdate t={t} pkg={pkg} on={installedOn} onUpdated={() => onSaved()} />}
                    </SheetSection>
                )}
                <PackageConfig t={t} editor={editor} pkg={pkg} editable={editable} />
                {pkg.commands && <CommandSections t={t} commands={pkg.commands as unknown as Parameters<typeof CommandSections>[0]['commands']} />}
                {pkg.inputSchema && <SheetSection id="params" title={t.toolsParams}><FieldTable t={t} fields={fieldsOf(pkg.inputSchema as Record<string, unknown>)} /></SheetSection>}
                {pkg.outputSchema && <SheetSection id="result" title={t.toolsResult}><FieldTable t={t} fields={fieldsOf(pkg.outputSchema as Record<string, unknown>)} /></SheetSection>}
            </div>
        </Modal>
    );
}
