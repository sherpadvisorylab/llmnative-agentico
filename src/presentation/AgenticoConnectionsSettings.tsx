// CR-026: the tabs Connections, Memory and Projects of the settings, on the server of Agentico (CR-025). CR-039 (the
// prototype): Connections in sections, one under the other — my subscriptions, the Cloud, one per runner of the project
// with its subscriptions and defaults, Add a runner; a section and its providers open the modals (Cloud: the AI providers
// of the framework; a runner: its state and accounts; Add a runner: installed or connected with the challenge on the
// runner). Switches, never checkboxes.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    AIConnections,
    AI_PROVIDER_DESCRIPTORS,
    ActionButton,
    Alert,
    Badge,
    Card,
    DangerZone,
    Form,
    Icon,
    ListCard,
    LoadingButton,
    Modal,
    ModalYesNo,
    Password,
    Select,
    String as TextInput,
    Table,
    interpolate,
    useI18n,
} from '@llmnative/react';
import type { AIConnectionsProps } from '@llmnative/react';
import { AgenticoKeySpend } from './AgenticoKeySpend';
import { RUNNER_KEY_PROVIDERS, type RunnerProvider, type RunnerStatus } from '@llmnative/runner/client';

/** CR-040: what a person and a workspace connect on a runner: the subscriptions, then the keys by use. */
const RUNNER_OFFERED: RunnerProvider[] = ['claude-code', 'opencode-go', 'opencode', ...RUNNER_KEY_PROVIDERS];
import { AddRunner, RunnerAccounts, textsFor, type RunnerEntry } from '@llmnative/runner/ui';
import type { AgenticoBackend, AgenticoMe, AgenticoMemory, AgenticoMemoryCheck, AgenticoMemoryNamespace, AgenticoNamespaceRow, AgenticoRunnerCoolify, AgenticoRunnerDefault, AgenticoRunnerUpdate } from '../backend/agenticoBackend';
import { useAgenticoI18n } from '../i18n';
import { nameOfHost } from './hostName';
import { ModelEffortPicker, ModelEffortPill, type AgenticoEffort, type ModelEffortGroup, type ModelEffortValue } from './ModelEffortPicker';

const reason = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/** Who is asking, read once per backend. */
export function useAgenticoMe(backend: AgenticoBackend | undefined) {
    const [me, setMe] = useState<AgenticoMe | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        if (!backend) return;
        let live = true;
        backend.me().then((value) => { if (live) setMe(value); }, (failure) => { if (live) setError(reason(failure)); });
        return () => { live = false; };
    }, [backend]);
    return { me, error };
}

/** CR-039: the name and icon of a provider of a runner (a subscription, or a key by use that opencode runs). */
const RUNNER_PROVIDERS: Record<string, { label: string; icon: string }> = {
    'claude-code': { label: 'Claude Code', icon: 'sparkles' },
    'opencode-go': { label: 'opencode Go', icon: 'terminal' },
    'opencode-zen': { label: 'opencode Zen', icon: 'terminal' },
};
export const runnerProvider = (id: string) => RUNNER_PROVIDERS[id] ?? { label: id, icon: 'terminal' };

/** CR-039: the accounts of a list, counted by provider, in the order they come. */
function countByProvider(accounts: Array<{ provider: string }>): Array<[string, number]> {
    const counts = new Map<string, number>();
    for (const account of accounts) counts.set(account.provider, (counts.get(account.provider) ?? 0) + 1);
    return [...counts.entries()];
}

/** CR-039: a provider in a section of Connections: its icon, name, what it is, how many accounts. */
function ProviderCard({ icon, title, subtitle, count, onClick }: { icon: string; title: string; subtitle?: string; count?: number; onClick?: () => void }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon name={icon} size={18} /></span>
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-foreground">{title}</span>
                {subtitle && <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>}
            </span>
            {typeof count === 'number' && <Badge variant="info" className="shrink-0 rounded-full">{count}</Badge>}
        </button>
    );
}

/** CR-039: a section of Connections (my subscriptions, the Cloud, a runner): a header with its action, its providers, a footer. */
function ConnectionSection({ icon, title, description, badges, action, onOpen, onEdit, editLabel, children, footer }: {
    icon: string;
    /** CR-040: a pencil next to the title, to the settings of what the section is (a runner). */
    onEdit?: () => void;
    editLabel?: string;
    title: React.ReactNode;
    description?: React.ReactNode;
    badges?: React.ReactNode;
    action?: React.ReactNode;
    /** The title opens the section (its modal). */
    onOpen?: () => void;
    children?: React.ReactNode;
    footer?: React.ReactNode;
}) {
    return (
        <section className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon name={icon} size={18} /></span>
                <div className="min-w-0 flex-1">
                    {onOpen ? (
                        <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 text-sm font-semibold text-foreground hover:underline">
                            {title}<Icon name="chevron-right" size={14} />
                        </button>
                    ) : <p className="inline text-sm font-semibold text-foreground">{title}</p>}
                    {onEdit && (
                        <button type="button" aria-label={editLabel} title={editLabel} onClick={onEdit} className="ml-2 inline-flex rounded p-1 align-middle text-muted-foreground hover:bg-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <Icon name="pencil" size={14} />
                        </button>
                    )}
                    {description && <p className="truncate text-xs text-muted-foreground">{description}</p>}
                </div>
                {badges}
                {action}
            </div>
            {children && <div className="grid gap-3 p-4 sm:grid-cols-2">{children}</div>}
            {footer && <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">{footer}</div>}
        </section>
    );
}

/** CR-042: the default of a runner: the first subscription of the namespace with a model (where its chats start). */
type RunnerPick = { provider: string; model: string; reasoning?: AgenticoEffort };
function runnerDefaultOf(defaults: Record<string, AgenticoRunnerDefault>): RunnerPick | null {
    const found = Object.entries(defaults).find(([, value]) => value.model);
    return found ? { provider: found[0], model: found[1].model!, ...(found[1].reasoning ? { reasoning: found[1].reasoning } : {}) } : null;
}
/** CR-042: a model of the Cloud is `provider:model`; its name is what follows. */
const cloudModelName = (id: string) => (id.includes(':') ? id.slice(id.indexOf(':') + 1) : id);

/** CR-042: "+ Provider" as an icon, with no border and no text (its name for screen readers and as a tooltip). */
function AddProviderButton({ label, onClick }: { label: string; onClick: () => void }) {
    return <ActionButton variant="link" icon="plus" ariaLabel={label} title={label} onClick={onClick} />;
}

/** CR-042: the footer of a section: its default model and effort, only shown (it is changed in its sheet). */
function DefaultFooter({ value, label }: { value: ModelEffortValue | null; label?: string }) {
    const t = useAgenticoI18n();
    return (
        <>
            <span>{t.connDefault}</span>
            <span className="inline-flex items-center rounded-full border border-border bg-card px-2.5 py-0.5 text-xs">
                <ModelEffortPill {...(value ?? {})} {...(label ? { label } : {})} placeholder={t.connDefaultNone} />
            </span>
        </>
    );
}

/**
 * Connections: my subscriptions, the Cloud, the runners, Add a runner (CR-042: as the prototype). `cloud`: the
 * connections of the host when it keeps its AI keys itself (its own store, the providers it allows); without it, those
 * of the server of Agentico.
 */
export function AgenticoConnectionsTab({ backend, me, cloud, onStack, onOpenChats }: {
    backend: AgenticoBackend;
    me: AgenticoMe;
    cloud?: Omit<AIConnectionsProps, 'className'>;
    /** A modal of the tab is open over the settings (they dim behind it). */
    onStack?: (open: boolean) => void;
    /** CR-039: the tab of the chats, where the person picks the default model of their chats (the footer of my subscriptions). */
    onOpenChats?: () => void;
}) {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const platform = me.role === 'platform';
    const admin = me.role !== 'member';
    // CR-028: the admin of a namespace connects and administers its own runners; the platform all of them.
    const administers = me.administers?.runners ?? platform;
    const store = useMemo(() => cloud?.store ?? backend.connections(), [backend, cloud?.store]);
    const [connected, setConnected] = useState<number | null>(null);
    const [runners, setRunners] = useState<RunnerEntry[] | null>(null);
    // CR-039: what the sections show — the providers of the Cloud with their accounts, my subscriptions, the accounts and
    // default of the runner of the namespace, the state of each runner and the projects on it.
    const [cloudProviders, setCloudProviders] = useState<Array<{ id: string; accounts: number }>>([]);
    const [cloudDefault, setCloudDefault] = useState<AgenticoRunnerDefault | null>(null);
    const [mine, setMine] = useState<Array<[string, number]>>([]);
    const [ownRunner, setOwnRunner] = useState<string | null>(null);
    const [ownAccounts, setOwnAccounts] = useState<Array<[string, number]>>([]);
    const [ownDefault, setOwnDefault] = useState<RunnerPick | null>(null);
    const [statuses, setStatuses] = useState<Record<string, RunnerStatus | null>>({});
    const [projectsOn, setProjectsOn] = useState<Record<string, string[]>>({});
    const [error, setError] = useState<string | null>(null);
    const [open, setOpenState] = useState<'cloud' | 'cloudSheet' | 'add' | 'mine' | { edit: RunnerEntry } | { providers: RunnerEntry } | null>(null);
    // A modal of a subscription over "My subscriptions": that one dims behind it.
    const [mineStacked, setMineStacked] = useState(false);
    // Every modal of the tab opens on the right, over the settings, which dim behind it.
    const setOpen = (next: typeof open) => {
        setOpenState(next);
        onStack?.(next !== null);
    };

    const cloudLabel = (id: string) => AI_PROVIDER_DESCRIPTORS.find((descriptor) => descriptor.id === id)?.label ?? id;
    const load = useCallback(async () => {
        try {
            const snapshot = await store.load();
            setConnected(snapshot.providers.length);
            setCloudProviders(snapshot.providers.map((provider) => ({ id: provider.id, accounts: provider.accounts?.length ?? 1 })));
            backend.cloudDefault.get().then(setCloudDefault, () => setCloudDefault(null));
            if (me.hasRunner) {
                backend.runner().accounts.list().then((read) => setMine(countByProvider(read.accounts.filter((account) => account.scope === 'user'))), () => setMine([]));
            }
            if (administers) {
                const list = await backend.fleet.list();
                setRunners(list);
                for (const runner of list) {
                    backend.fleet.status(runner.id).then((status) => setStatuses((before) => ({ ...before, [runner.id]: status })), () => setStatuses((before) => ({ ...before, [runner.id]: null })));
                }
                backend.projects.list().then((read) => {
                    const on: Record<string, string[]> = {};
                    for (const row of read.namespaces) if (row.runner) (on[row.runner.id] ??= []).push(row.name ?? row.tenant ?? row.namespace);
                    setProjectsOn(on);
                    const own = read.namespaces.find((row) => row.namespace === me.namespace)?.runner?.id ?? null;
                    setOwnRunner(own);
                    if (own) {
                        backend.runnerOfNamespace().accounts.list().then((accounts) => setOwnAccounts(countByProvider(accounts.accounts)), () => setOwnAccounts([]));
                        backend.runnerDefaults.get().then((defaults) => setOwnDefault(runnerDefaultOf(defaults)), () => setOwnDefault(null));
                    }
                }, () => undefined);
            }
            setError(null);
        } catch (failure) {
            setError(reason(failure));
        }
    }, [backend, store, administers, me.hasRunner, me.namespace]);
    useEffect(() => { void load(); }, [load]);
    const close = () => {
        setOpen(null);
        void load();
    };
    const cloudEditable = !(cloud?.readOnly ?? me.role === 'member');

    return (
        <div className="flex flex-col gap-4">
            {error && <Alert variant="danger">{interpolate(t.connectionsError, { error })}</Alert>}
            {/* CR-043: no default runner of the project: without one, chat and agents on subscriptions do not start. */}
            {!me.hasRunner && <Alert variant="warning">{t.connNoRunner}</Alert>}
            {me.hasRunner && (
                <ConnectionSection
                    icon="user"
                    title={t.connMineTitle}
                    description={t.connMineDescription}
                    action={<AddProviderButton label={t.connAddProvider} onClick={() => setOpen('mine')} />}
                    {...(onOpenChats ? {
                        footer: (
                            <span className="inline-flex flex-wrap items-center gap-1">
                                <Icon name="info" size={14} />
                                {t.connMineFooter}
                                <button type="button" className="font-medium text-primary hover:underline" onClick={onOpenChats}>{t.connMineFooterLink}</button>
                            </span>
                        ),
                    } : {})}
                >
                    {mine.length === 0
                        ? <p className="text-sm text-muted-foreground sm:col-span-2">{t.connNone}</p>
                        : mine.map(([provider, count]) => (
                            <ProviderCard key={provider} icon={runnerProvider(provider).icon} title={runnerProvider(provider).label} subtitle={provider === 'claude-code' || provider === 'opencode-go' ? t.connSubscription : t.connByUse} count={count} onClick={() => setOpen('mine')} />
                        ))}
                </ConnectionSection>
            )}
            <ConnectionSection
                icon="cloud"
                title={t.cloudTitle}
                description={t.connCloudDescription}
                // CR-042: the title opens the sheet of the Cloud (its default), for its admins.
                {...(admin && cloudEditable ? { onOpen: () => setOpen('cloudSheet') } : {})}
                {...(cloudEditable ? { action: <AddProviderButton label={t.connAddProvider} onClick={() => setOpen('cloud')} /> } : {})}
                footer={<DefaultFooter value={cloudDefault} {...(cloudDefault?.model ? { label: cloudModelName(cloudDefault.model) } : {})} />}
            >
                {!connected || cloudProviders.length === 0
                    ? <p className="text-sm text-muted-foreground sm:col-span-2">{t.cloudNone}</p>
                    : cloudProviders.map((provider) => (
                        <ProviderCard key={provider.id} icon="cloud" title={cloudLabel(provider.id)} subtitle={t.connApiKey} count={provider.accounts} onClick={() => setOpen('cloud')} />
                    ))}
            </ConnectionSection>
            {administers && runners?.map((runner) => {
                const status = statuses[runner.id];
                const own = runner.id === ownRunner;
                const projects = projectsOn[runner.id] ?? [];
                return (
                    <ConnectionSection
                        key={runner.id}
                        icon="server"
                        title={interpolate(t.connRunnerOf, { name: runner.name || nameOfHost(runner.url) })}
                        description={<><span className="font-mono">{runner.url}</span>{projects.length > 0 && <> · {interpolate(t.connRunnerProjects, { projects: projects.join(', ') })}</>}</>}
                        // CR-042: the title opens the sheet of the runner (as the prototype: no pencil).
                        onOpen={() => setOpen({ edit: runner })}
                        badges={(
                            <span className="flex items-center gap-2">
                                {status !== undefined && <Badge variant={status ? 'success' : 'danger'}>{status ? t.connOnline : t.connOffline}</Badge>}
                                {status?.version && <span className="text-xs text-muted-foreground">v{status.version}</span>}
                            </span>
                        )}
                        // CR-040: the accounts of the workspace are on its runner only: there they are added, as on the Cloud.
                        {...(own ? { action: <AddProviderButton label={t.connAddProvider} onClick={() => setOpen({ providers: runner })} /> } : {})}
                        {...(own ? { footer: <DefaultFooter value={ownDefault} /> } : {})}
                    >
                        {own && ownAccounts.length > 0
                            ? ownAccounts.map(([provider, count]) => (
                                <ProviderCard key={provider} icon={runnerProvider(provider).icon} title={runnerProvider(provider).label} subtitle={provider === 'claude-code' || provider === 'opencode-go' ? t.connSubscription : t.connByUse} count={count} onClick={() => setOpen({ providers: runner })} />
                            ))
                            : null}
                    </ConnectionSection>
                );
            })}
            {administers && (
                <ListCard icon="plus" dashed title={t.runnerAdd} description={t.runnerAddDescription} onClick={() => setOpen('add')} />
            )}
            {open === 'cloud' && (
                <Modal title={t.cloudTitle} position="right" size="xl" onClose={close} footer={<ActionButton variant="link" label={t.settingsClose} onClick={close} />}>
                    <AIConnections
                        intro={false}
                        {...(cloud ?? {})}
                        store={store}
                        readOnly={!cloudEditable}
                        renderProvider={(provider) => (
                            <>
                                {cloud?.renderProvider?.(provider)}
                                {/* CR-038: the keys kept in Agentico, with their spend and limit (not those of an app's store). */}
                                {!cloud?.store && backend.activity && me.role !== 'member' && <AgenticoKeySpend provider={provider} store={store} client={backend.activity} locale={locale} />}
                            </>
                        )}
                    />
                </Modal>
            )}
            {open === 'cloudSheet' && <CloudModal backend={backend} store={store} providers={cloudProviders.map((provider) => provider.id)} labelOf={cloudLabel} value={cloudDefault} onClose={close} />}
            {open === 'mine' && (
                <Modal title={t.connMineTitle} position="right" size="xl" stackedBehind={mineStacked} onClose={close} footer={<ActionButton variant="link" label={t.settingsClose} onClick={close} />}>
                    <RunnerAccounts client={backend.runner()} scope="user" locale={locale} onStack={setMineStacked} framed={false} providers={RUNNER_OFFERED} />
                </Modal>
            )}
            {open === 'add' && (
                <AddRunner fleet={backend.fleet} t={textsFor(locale)} locale={locale} position="right" onClose={close} onAdded={close} />
            )}
            {open && typeof open === 'object' && 'edit' in open && (
                <RunnerModal
                    backend={backend}
                    runner={open.edit}
                    platform={platform}
                    projects={projectsOn[open.edit.id] ?? []}
                    {...(open.edit.id === ownRunner ? { runnerDefault: { value: ownDefault } } : {})}
                    onClose={close}
                />
            )}
            {open && typeof open === 'object' && 'providers' in open && <RunnerProvidersModal backend={backend} runner={open.providers} onClose={close} />}
        </div>
    );
}

/** CR-042: the sheet of the Cloud (prototype `defaultsModal`): its default model and effort, saved with Save. */
function CloudModal({ backend, store, providers, labelOf, value, onClose }: {
    backend: AgenticoBackend;
    store: AIConnectionsProps['store'];
    providers: string[];
    labelOf: (id: string) => string;
    value: AgenticoRunnerDefault | null;
    onClose: () => void;
}) {
    const t = useAgenticoI18n();
    const [draft, setDraft] = useState<ModelEffortValue>({ ...(value?.model ? { model: value.model } : {}), ...(value?.reasoning ? { reasoning: value.reasoning } : {}) });
    const [groups, setGroups] = useState<ModelEffortGroup[]>([]);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        let live = true;
        Promise.all(providers.map(async (id) => ({ id, label: labelOf(id), icon: 'cloud', where: { id: 'cloud', label: t.cloudTitle, icon: 'cloud' }, models: (await store!.models!(id).catch(() => [])).map((model) => ({ value: model.id, label: model.label })) })))
            .then((read) => { if (live) setGroups(read.filter((group) => group.models.length)); });
        return () => { live = false; };
    }, [store, providers, labelOf, t.cloudTitle]);
    const save = async () => {
        try {
            await backend.cloudDefault.set({ ...(draft.model ? { model: draft.model } : {}), ...(draft.reasoning ? { reasoning: draft.reasoning } : {}) });
            onClose();
            return true;
        } catch (failure) {
            setError(interpolate(t.connectionsError, { error: reason(failure) }));
            return false;
        }
    };
    return (
        <Modal title={t.cloudTitle} header={<span className="text-sm text-muted-foreground">{t.connCloudDescription}</span>} position="right" size="lg" wrapperClassName={NARROW_SHEET} onClose={onClose} onSave={save}>
            <div className="flex flex-col gap-2">
                {error && <Alert variant="danger">{error}</Alert>}
                <span className="text-sm font-medium text-foreground">{t.connDefaultTitle}</span>
                <ModelEffortPicker groups={groups} value={draft} onChange={setDraft} placeholder={t.connDefaultNone} ariaLabel={t.connDefaultTitle} />
                <p className="text-xs text-muted-foreground">{t.connDefaultHelp}</p>
            </div>
        </Modal>
    );
}

/**
 * As the prototype (`modalShell` with `max-w-lg`): the sheets of a runner and of the Cloud are narrow. Stacked on the
 * settings, a side panel of the framework takes their width; `!` keeps this one (no change to the framework).
 */
const NARROW_SHEET = '!w-[32rem]';

/** CR-040: the providers of the workspace on its runner (subscriptions and keys by use), as the Cloud: its accounts. */
function RunnerProvidersModal({ backend, runner, onClose }: { backend: AgenticoBackend; runner: RunnerEntry; onClose: () => void }) {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const [stacked, setStacked] = useState(false);
    const runnerClient = useMemo(() => backend.runnerOfNamespace(), [backend]);
    return (
        <Modal
            title={interpolate(t.connRunnerOf, { name: runner.name || nameOfHost(runner.url) })}
            position="right"
            size="xl"
            stackedBehind={stacked}
            onClose={onClose}
            footer={<ActionButton variant="link" label={t.settingsClose} onClick={onClose} />}
        >
            <RunnerAccounts client={runnerClient} scope="tenant" locale={locale} framed={false} providers={RUNNER_OFFERED} onStack={setStacked} />
        </Modal>
    );
}

/** CR-034: whether `a` is a release after `b` (x.y.z). */
function newerVersion(a: string, b: string): boolean {
    const parts = (value: string) => value.split('-')[0].split('.').map((part) => Number(part) || 0);
    const [x, y] = [parts(a), parts(b)];
    for (let index = 0; index < 3; index += 1) if ((x[index] ?? 0) !== (y[index] ?? 0)) return (x[index] ?? 0) > (y[index] ?? 0);
    return false;
}

/**
 * CR-042: the sheet of a runner, as the prototype (`runnerModal`): state and version, name, address, the default model
 * and effort (on the runner of the workspace), the update only when there is one (or one going on), the switches of the
 * platform, Disconnect in the danger zone; Save saves the name, the address and the default together.
 */
function RunnerModal({ backend, runner, platform, projects, runnerDefault, onClose }: {
    backend: AgenticoBackend;
    runner: RunnerEntry;
    platform: boolean;
    /** The projects that run on it: it is not disconnected while there are. */
    projects: string[];
    /** The default of the runner of the workspace (absent: another runner, no default here). */
    runnerDefault?: { value: RunnerPick | null };
    onClose: () => void;
}) {
    const t = useAgenticoI18n();
    const [status, setStatus] = useState<RunnerStatus | null>(null);
    const [error, setError] = useState<string | null>(null);
    // CR-045: a name never chosen (none, or taken from the address) follows the address: the field is empty and shows it.
    const hostOf = (address: string) => { try { return new URL(address.trim()).hostname; } catch { return ''; } };
    const nameFollows = !runner.name || runner.name === hostOf(runner.url) || runner.name === nameOfHost(runner.url);
    const nameBefore = nameFollows ? '' : runner.name;
    const [name, setName] = useState(nameBefore);
    const [url, setUrl] = useState(runner.url);
    const initial = runnerDefault?.value ?? null;
    const [pick, setPick] = useState<ModelEffortValue>(initial ? { model: `${initial.provider}::${initial.model}`, ...(initial.reasoning ? { reasoning: initial.reasoning } : {}) } : {});
    const [groups, setGroups] = useState<ModelEffortGroup[]>([]);
    // CR-034: the latest release of the runner, and its update by itself (runner 2.5).
    const [latest, setLatest] = useState<string | null>(null);
    const [asking, setAsking] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);
    /** Whether an update goes on (read by the reads of its state, which outlive a render). */
    const updating = useRef(false);
    useEffect(() => {
        let live = true;
        backend.fleet.status(runner.id).then((value) => {
            if (!live) return;
            setStatus(value);
            // It answers again (after an update that restarted it): what it said while away is old.
            setError(null);
        }, (failure) => {
            // While it updates it restarts, and its proxy answers 502 for a while: expected, not an error to show.
            if (live && !updating.current) setError(interpolate(t.runnerUnreachable, { error: reason(failure) }));
        });
        return () => { live = false; };
    }, [backend, runner.id, reloadKey, t]);
    // The models of the runner, grouped by provider, for its default (the runner answers its models to a person).
    useEffect(() => {
        if (!runnerDefault) return undefined;
        let live = true;
        backend.runner().models().then((read) => {
            // Only the providers the workspace can run there (an account available), as the composer of the chat.
            const where = { id: runner.id, label: interpolate(t.connRunnerOf, { name: runner.name || nameOfHost(runner.url) }), icon: 'server' };
            if (live) setGroups(read.providers.filter((provider) => provider.available > 0 && (provider.yours > 0 || provider.tenant > 0)).map((provider) => ({ id: provider.id, label: runnerProvider(provider.id).label, icon: runnerProvider(provider.id).icon, where, models: provider.models.map((model) => ({ value: `${provider.id}::${model}`, label: model })) })));
        }, () => undefined);
        return () => { live = false; };
    }, [backend, runnerDefault, runner, t.connRunnerOf]);
    // CR-034 (runner 2.6): the resource of Coolify that runs it, when linked here.
    const [coolify, setCoolify] = useState<AgenticoRunnerCoolify | undefined>((runner as RunnerEntry & { coolify?: AgenticoRunnerCoolify }).coolify);
    useEffect(() => {
        let live = true;
        backend.runnerUpdates.latest().then((value) => { if (live) setLatest(value); }, () => undefined);
        return () => { live = false; };
    }, [backend]);
    const update = (status as unknown as { update?: AgenticoRunnerUpdate } | null)?.update;
    const updatable = Boolean((status as { updatable?: boolean } | null)?.updatable);
    const running = update?.status === 'running';
    updating.current = running || asking;
    // While it updates the runner goes away and comes back: read again every few seconds until it says how it went.
    useEffect(() => {
        if (!running && !asking) return;
        const timer = setTimeout(() => setReloadKey((value) => value + 1), 4000);
        return () => clearTimeout(timer);
    }, [running, asking, reloadKey]);
    const newer = latest && status?.version && newerVersion(latest, status.version) ? latest : null;
    const startUpdate = async (version: string) => {
        setAsking(true);
        setError(null);
        try {
            await backend.runnerUpdates.start(runner.id, version);
            setReloadKey((value) => value + 1);
        } catch (failure) {
            setError(reason(failure));
        }
        setAsking(false);
    };
    const urlWords: Record<string, string> = { RUNNER_UNREACHABLE: t.runnerUrlUnreachable, INVALID_URL: t.runnerUrlInvalid, RUNNER_ALREADY_CONNECTED: t.runnerUrlTaken };
    // CR-042: what changed (Save is on only then), and the check of a new address before saving it.
    const urlChanged = url.trim().replace(/\/+$/, '') !== runner.url;
    const pickedBefore = initial ? `${initial.provider}::${initial.model}` : undefined;
    const defaultChanged = Boolean(runnerDefault) && ((pick.model ?? undefined) !== pickedBefore || (pick.reasoning ?? undefined) !== (initial?.reasoning ?? undefined));
    const dirty = name.trim() !== nameBefore || urlChanged || defaultChanged;
    const [urlCheck, setUrlCheck] = useState<{ ok: boolean; text: string } | null>(null);
    const checkUrl = async () => {
        try {
            await backend.checkRunnerUrl(runner.id, url);
            setUrlCheck({ ok: true, text: t.runnerUrlChecked });
        } catch (failure) {
            const code = reason(failure);
            setUrlCheck({ ok: false, text: urlWords[code] ?? code });
        }
    };

    const save = async () => {
        setError(null);
        try {
            const nextUrl = url.trim().replace(/\/+$/, '');
            if (nextUrl && nextUrl !== runner.url) {
                try {
                    await backend.setRunnerUrl(runner.id, nextUrl);
                } catch (failure) {
                    const code = reason(failure);
                    setError(urlWords[code] ?? code);
                    return false;
                }
            }
            // After the address: a name that follows it is taken from the new one by the server; empty goes back to it.
            const trimmedName = name.trim();
            if (trimmedName !== nameBefore) await backend.fleet.update(runner.id, { name: trimmedName });
            if (runnerDefault) {
                const [provider, model] = pick.model ? pick.model.split('::') : [undefined, undefined];
                const before = initial;
                const changed = provider !== before?.provider || model !== before?.model || (pick.reasoning ?? undefined) !== (before?.reasoning ?? undefined);
                if (changed) {
                    // One default per runner: the chats start on the subscription that has a model, so the others have none.
                    const saved = await backend.runnerDefaults.get();
                    for (const [other, value] of Object.entries(saved)) if (other !== provider && value.model) await backend.runnerDefaults.set(other, {});
                    if (provider && model) await backend.runnerDefaults.set(provider, { model, ...(pick.reasoning ? { reasoning: pick.reasoning } : {}) });
                }
            }
            onClose();
            return true;
        } catch (failure) {
            setError(reason(failure));
            return false;
        }
    };

    return (
        <Modal
            title={interpolate(t.connRunnerOf, { name: runner.name || nameOfHost(runner.url) })}
            header={<span className="font-mono text-sm text-muted-foreground">{runner.url}</span>}
            position="right"
            size="lg"
            wrapperClassName={NARROW_SHEET}
            onClose={onClose}
            footer={(
                <>
                    <LoadingButton variant="primary" label={t.settingsSave} disabled={!dirty} onClick={async () => { await save(); }} />
                    <ActionButton variant="link" label={t.cancelEdit} onClick={onClose} />
                </>
            )}
        >
            <div className="flex flex-col gap-4">
                {error && <Alert variant="danger">{error}</Alert>}
                <div className="flex flex-wrap items-center gap-2">
                    {status !== null && <Badge variant="success">{t.connOnline}</Badge>}
                    {status?.version && <Badge variant="light">v{status.version}</Badge>}
                    {newer && !running && <Badge variant="warning">{interpolate(t.runnerAvailable, { version: newer })}</Badge>}
                </div>
                <Form appearance="empty" showNotice={false} defaultValues={{ runnerName: name, runnerUrl: url }} onSubmit={() => false}>
                    <div className="flex flex-col gap-4">
                        <TextInput name="runnerName" label={t.runnerNameLabel} placeholder={nameOfHost(url) || nameOfHost(runner.url)} feedback={t.runnerNameHelp} onChange={({ value }: { value?: unknown }) => setName(String(value ?? ''))} />
                        <div className="flex flex-col gap-1">
                            {/* "Check" inside the field, on its right (aligned with it): only once the address changed. */}
                            <TextInput
                                name="runnerUrl"
                                label={t.runnerUrlLabel}
                                // Room on the right for "Check" (the inset of the framework leaves room for an icon only).
                                className={urlChanged ? 'font-mono pr-24' : 'font-mono'}
                                // Always an inset (empty until the address changes): adding or taking it away rebuilds the field, which loses the focus.
                                afterInset={<span className="inline-flex">{urlChanged && <LoadingButton variant="link" className="!px-2 !py-0.5 text-sm" label={t.runnerUrlCheck} onClick={checkUrl} />}</span>}
                                onChange={({ value }: { value?: unknown }) => { setUrl(String(value ?? '')); setUrlCheck(null); }}
                            />
                            <p className="text-xs text-muted-foreground">{t.runnerUrlHelp}</p>
                            {urlCheck && <Alert variant={urlCheck.ok ? 'success' : 'danger'}>{urlCheck.text}</Alert>}
                        </div>
                    </div>
                </Form>
                {runnerDefault && (
                    <div className="flex flex-col gap-2">
                        <span className="text-sm font-medium text-foreground">{t.connDefaultTitle}</span>
                        <ModelEffortPicker groups={groups} value={pick} onChange={setPick} placeholder={t.connDefaultNone} ariaLabel={t.connDefaultTitle} labelOf={(value) => value.split('::')[1]} />
                        <p className="text-xs text-muted-foreground">{t.connDefaultHelp}</p>
                    </div>
                )}
                {(running || asking) && update && <Alert variant="info">{interpolate(t.runnerUpdating, { from: update.from, to: update.to })}</Alert>}
                {update?.status === 'failed' && !running && (
                    <Alert variant="danger">
                        {update.error === 'timeout'
                            // Coolify puts nothing back by itself: what is there is to be seen in its panel.
                            ? interpolate(t.runnerUpdateTimeout, { to: update.to })
                            : interpolate(t.runnerUpdateFailed, { to: update.to, from: update.from, why: update.error === 'pull' ? t.runnerUpdateError_pull : update.error === 'unhealthy' ? t.runnerUpdateError_unhealthy : t.runnerUpdateError_start })}
                    </Alert>
                )}
                {newer && !running && !asking && (
                    // CR-042: the update only when there is one; how it went shows only while it goes on (or if it failed).
                    <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="text-sm">{updatable ? interpolate(t.runnerUpdateBox, { version: newer }) : interpolate(t.runnerUpdateManual, { version: newer })}</span>
                            {updatable && <ActionButton variant="outline-primary" icon="download" label={t.runnerUpdateButton} onClick={() => void startUpdate(newer)} />}
                        </div>
                        {(coolify || !updatable) && (
                            <RunnerCoolifyLink backend={backend} runnerId={runner.id} coolify={coolify} onChange={(next) => { setCoolify(next); setReloadKey((value) => value + 1); }} />
                        )}
                    </div>
                )}
                <DangerZone actions={[{
                    title: t.runnerDisconnectTitle,
                    // CR-044: never blocked; the projects on it are told they are left with no runner.
                    description: projects.length ? interpolate(t.runnerDisconnectUsed, { projects: projects.join(', ') }) : t.runnerDisconnectFree,
                    label: t.runnerRemove,
                    icon: 'unplug',
                    confirm: { message: [interpolate(t.runnerRemoveConfirm, { name: runner.name || nameOfHost(runner.url) }), ...(projects.length ? [interpolate(t.runnerDisconnectUsed, { projects: projects.join(', ') })] : [])].join(' ') },
                    onConfirm: async () => {
                        try {
                            await backend.fleet.remove(runner.id);
                            onClose();
                            return true;
                        } catch (failure) {
                            setError(reason(failure));
                            return false;
                        }
                    },
                }]} />
            </div>
        </Modal>
    );
}

/**
 * CR-034 (runner 2.6): a runner on Coolify is updated through Coolify — its panel, a token of its API, the UUID of the
 * resource. The token goes to the server of Agentico and stays there.
 */
function RunnerCoolifyLink({ backend, runnerId, coolify, onChange }: {
    backend: AgenticoBackend;
    runnerId: string;
    coolify: AgenticoRunnerCoolify | undefined;
    onChange: (coolify: AgenticoRunnerCoolify | undefined) => void;
}) {
    const t = useAgenticoI18n();
    const [open, setOpen] = useState(false);
    const [values, setValues] = useState({ url: coolify?.url ?? '', serviceUuid: coolify?.serviceUuid ?? '', token: '' });
    const [error, setError] = useState<string | null>(null);
    const field = (name: keyof typeof values) => ({ value }: { value?: unknown }) => setValues((current) => ({ ...current, [name]: String(value ?? '') }));
    const ready = values.url.trim() && values.serviceUuid.trim() && (coolify || values.token.trim());
    return (
        <section className="flex flex-col gap-2 rounded-md border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm">
                    {coolify ? interpolate(t.runnerCoolifyLinked, { name: coolify.name ?? coolify.serviceUuid, url: nameOfHost(coolify.url) }) : t.runnerCoolifyHint}
                </span>
                <span className="flex gap-2">
                    {!open && <ActionButton variant="outline-primary" icon="link" label={coolify ? t.runnerCoolifyEdit : t.runnerCoolifyLink} onClick={() => setOpen(true)} />}
                    {coolify && !open && (
                        <ActionButton variant="link" label={t.runnerCoolifyUnlink} onClick={async () => {
                            try {
                                await backend.runnerUpdates.unlinkCoolify(runnerId);
                                onChange(undefined);
                            } catch (failure) {
                                setError(reason(failure));
                            }
                        }} />
                    )}
                </span>
            </div>
            {error && <Alert variant="danger">{interpolate(t.runnerCoolifyError, { error })}</Alert>}
            {open && (
                <>
                    <Form appearance="empty" showNotice={false} onSubmit={() => false}>
                        <div className="flex flex-col gap-2">
                            <TextInput name="coolifyUrl" label={t.runnerCoolifyUrl} placeholder="https://coolify.example.com" defaultValue={values.url} onChange={field('url')} />
                            <TextInput name="coolifyService" label={t.runnerCoolifyService} feedback={t.runnerCoolifyServiceHint} defaultValue={values.serviceUuid} onChange={field('serviceUuid')} />
                            <Password
                                name="coolifyToken"
                                label={t.runnerCoolifyToken}
                                autoComplete="off"
                                placeholder={coolify ? t.memoryKeySaved : undefined}
                                feedback={coolify ? t.memoryKeyKeep : t.runnerCoolifyTokenHint}
                                onChange={field('token')}
                            />
                        </div>
                    </Form>
                    <span className="flex gap-2">
                        <LoadingButton variant="primary" label={t.runnerCoolifySave} disabled={!ready} onClick={async () => {
                            setError(null);
                            try {
                                const linked = await backend.runnerUpdates.linkCoolify(runnerId, {
                                    url: values.url.trim(),
                                    serviceUuid: values.serviceUuid.trim(),
                                    ...(values.token.trim() ? { token: values.token.trim() } : {}),
                                });
                                setOpen(false);
                                setValues((current) => ({ ...current, token: '' }));
                                onChange(linked);
                            } catch (failure) {
                                setError(reason(failure));
                            }
                        }} />
                        <ActionButton variant="link" label={t.settingsClose} onClick={() => setOpen(false)} />
                    </span>
                </>
            )}
        </section>
    );
}

const checkText = (t: ReturnType<typeof useAgenticoI18n>, check: AgenticoMemoryCheck) => (
    check.ok ? t.memoryOk : check.error === 'rejected' ? t.memoryRejected : check.error === 'unreachable' ? t.memoryUnreachable : t.memoryInvalid
);

/** Memory: a box per memory of the project, Add a memory. */
export function AgenticoMemoryTab({ backend, onStack }: { backend: AgenticoBackend; onStack?: (open: boolean) => void }) {
    const t = useAgenticoI18n();
    const [memories, setMemories] = useState<AgenticoMemory[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [open, setOpenState] = useState<AgenticoMemory | 'add' | null>(null);
    const setOpen = (next: typeof open) => {
        setOpenState(next);
        onStack?.(next !== null);
    };
    const load = useCallback(async () => {
        try {
            setMemories(await backend.memories.list());
            setError(null);
        } catch (failure) {
            setError(reason(failure));
        }
    }, [backend]);
    useEffect(() => { void load(); }, [load]);
    const close = () => {
        setOpen(null);
        void load();
    };
    return (
        <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t.memoryIntro}</p>
            {error && <Alert variant="danger">{interpolate(t.connectionsError, { error })}</Alert>}
            {memories && !memories.length && <p className="text-sm text-muted-foreground">{t.memoryNone}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
                {memories?.map((memory) => (
                    <ListCard key={memory.id} icon="database" title={nameOfHost(memory.apiUrl)} description={memory.apiUrl} meta={memory.mcpUrl} onClick={() => setOpen(memory)} />
                ))}
                <ListCard icon="plus" dashed title={t.memoryAdd} description={t.memoryAddDescription} onClick={() => setOpen('add')} />
            </div>
            {/* CR-046 (prototype `memory`): the namespaces of every memory in one table, each with its memory (flat, as the projects pick them). */}
            {memories && memories.length > 0 && <MemoryNamespaces backend={backend} memories={memories} onOpen={setOpen} />}
            {open && <MemoryModal backend={backend} memory={open === 'add' ? null : open} onClose={close} />}
        </div>
    );
}

/**
 * CR-046: the namespaces of all the memories in one flat table (the prototype's `memory`), each with the memory it is in,
 * how many documents and memories it holds; a row opens its memory. A memory that does not answer is said apart.
 */
function MemoryNamespaces({ backend, memories, onOpen }: { backend: AgenticoBackend; memories: AgenticoMemory[]; onOpen: (memory: AgenticoMemory) => void }) {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const [rows, setRows] = useState<Array<AgenticoMemoryNamespace & { memory: AgenticoMemory }> | null>(null);
    const [failures, setFailures] = useState<Array<{ memory: AgenticoMemory; error: string }>>([]);
    useEffect(() => {
        let live = true;
        setRows(null);
        Promise.all(memories.map((memory) => backend.memories.namespaces(memory.id).then(
            (list) => ({ memory, list, error: null as string | null }),
            (error) => ({ memory, list: [] as AgenticoMemoryNamespace[], error: reason(error) }),
        ))).then((read) => {
            if (!live) return;
            setRows(read.flatMap(({ memory, list }) => list.map((item) => ({ ...item, memory }))).sort((a, b) => a.namespace.localeCompare(b.namespace) || nameOfHost(a.memory.apiUrl).localeCompare(nameOfHost(b.memory.apiUrl))));
            setFailures(read.filter((item) => item.error).map((item) => ({ memory: item.memory, error: item.error! })));
        });
        return () => { live = false; };
    }, [backend, memories]);
    // CR-047: the projects that write or read each namespace (as their admin sees them; none for the others).
    const [usedBy, setUsedBy] = useState<Record<string, Array<{ name: string; writes: boolean }>>>({});
    useEffect(() => {
        let live = true;
        Promise.resolve().then(() => backend.projects.list()).then((read) => {
            const out: Record<string, Array<{ name: string; writes: boolean }>> = {};
            const nameOf = (id: string) => read.projects?.find((item) => item.id === id)?.name ?? id;
            const add = (memoryId: string | undefined, namespace: string, name: string, writes: boolean) => {
                if (memoryId) (out[`${memoryId}\u0000${namespace}`] ??= []).push({ name, writes });
            };
            for (const place of read.places ?? []) {
                const write = place.settings.memory ?? place.memory;
                add(write.memoryId, write.namespace, nameOf(place.project), true);
                for (const item of place.settings.reads ?? []) add(item.memoryId, item.namespace, nameOf(place.project), false);
            }
            if (live) setUsedBy(out);
        }, () => undefined);
        return () => { live = false; };
    }, [backend]);
    const count = (value: number) => value.toLocaleString(locale);
    const keyOf = (row: { memory: AgenticoMemory; namespace: string }) => `${row.memory.id} ${row.namespace}`;
    return (
        <section className="mt-3 flex flex-col gap-2" aria-label={t.memoryColNamespace}>
            <h5 className="text-sm font-semibold">{t.memoryColNamespace}</h5>
            {failures.map(({ memory, error }) => (
                <Alert key={memory.id} variant="warning">{`${nameOfHost(memory.apiUrl)}: ${interpolate(t.connectionsError, { error })}`}</Alert>
            ))}
            {!rows && <p className="text-xs text-muted-foreground">{t.memoryNamespacesLoading}</p>}
            {rows && !rows.length && !failures.length && <p className="text-xs text-muted-foreground">{t.memoryNamespacesNone}</p>}
            {rows && rows.length > 0 && (
                <Table
                    columns={[
                        { key: 'namespace', label: t.memoryColNamespace },
                        { key: 'memory', label: t.memoryColMemory },
                        { key: 'documents', label: t.memoryColDocuments, className: 'text-right' },
                        { key: 'memories', label: t.memoryColMemories, className: 'text-right' },
                        { key: 'usedBy', label: t.memoryColUsedBy },
                    ]}
                    records={rows.map((row) => ({ _key: keyOf(row) }))}
                    onRowClick={(record) => { const row = rows.find((item) => keyOf(item) === record._key); if (row) onOpen(row.memory); }}
                    renderCell={(record, key) => {
                        const row = rows.find((item) => keyOf(item) === record._key)!;
                        switch (key) {
                            case 'namespace': return <span className="font-mono">{row.namespace}</span>;
                            case 'memory': return <span className="inline-flex items-center gap-1.5"><Icon name="database" size={14} className="text-muted-foreground" />{nameOfHost(row.memory.apiUrl)}</span>;
                            case 'documents': return <span className="block text-right tabular-nums">{count(row.documents)}</span>;
                            case 'memories': return <span className="block text-right tabular-nums">{count(row.memories)}</span>;
                            case 'usedBy': return (
                                <span className="text-xs text-muted-foreground">
                                    {(usedBy[keyOf(row)] ?? []).map((use) => `${use.name} · ${use.writes ? t.memoryUsedWrites : t.memoryUsedReads}`).join(', ') || '—'}
                                </span>
                            );
                            default: return null;
                        }
                    }}
                />
            )}
        </section>
    );
}

/**
 * A memory: its MCP server, the address of its API (where it is written) and its key, in that order; its name comes
 * from its address. Its namespaces are on the page (CR-046).
 */
function MemoryModal({ backend, memory, onClose }: { backend: AgenticoBackend; memory: AgenticoMemory | null; onClose: () => void }) {
    const t = useAgenticoI18n();
    const [values, setValues] = useState({ apiUrl: memory?.apiUrl ?? '', mcpUrl: memory?.mcpUrl ?? '', key: '' });
    const [notice, setNotice] = useState<{ variant: 'success' | 'danger'; text: string } | null>(null);
    const [removing, setRemoving] = useState(false);
    const field = (name: keyof typeof values) => ({ value }: { value?: unknown }) => setValues((all) => ({ ...all, [name]: String(value ?? '') }));
    const fail = (failure: unknown) => setNotice({ variant: 'danger', text: interpolate(t.connectionsError, { error: reason(failure) }) });
    const name = values.apiUrl.trim() ? nameOfHost(values.apiUrl) : t.memoryAdd;
    // Checked with the key typed, or (a memory already connected) with the one kept.
    const canCheck = !!values.apiUrl.trim() && (!!values.key.trim() || !!memory);

    return (
        <Modal
            title={memory ? nameOfHost(memory.apiUrl) : name}
            position="right"
            size="lg"
            onClose={onClose}
            footer={(
                <>
                    {memory && <ActionButton variant="outline-danger" icon="trash" label={t.memoryRemove} onClick={() => setRemoving(true)} />}
                    <LoadingButton
                        variant="outline-primary"
                        label={t.memoryCheck}
                        disabled={!canCheck || (!memory && !values.key.trim())}
                        onClick={async () => {
                            const check = await backend.memories.check({ apiUrl: values.apiUrl, key: values.key }).catch((failure) => ({ ok: false as const, error: 'unreachable' as const, failure }));
                            setNotice({ variant: check.ok ? 'success' : 'danger', text: checkText(t, check) });
                        }}
                    />
                    <LoadingButton
                        variant="primary"
                        label={t.memorySave}
                        disabled={memory ? !values.apiUrl.trim() : !values.apiUrl.trim() || !values.key.trim()}
                        onClick={async () => {
                            try {
                                const named = nameOfHost(values.apiUrl);
                                if (memory) {
                                    await backend.memories.update(memory.id, {
                                        name: named,
                                        mcpUrl: values.mcpUrl.trim() || null,
                                        ...(values.apiUrl.trim() !== memory.apiUrl ? { apiUrl: values.apiUrl.trim() } : {}),
                                        ...(values.key.trim() ? { key: values.key } : {}),
                                    });
                                } else {
                                    await backend.memories.add({ name: named, apiUrl: values.apiUrl, mcpUrl: values.mcpUrl.trim() || undefined, key: values.key });
                                }
                                onClose();
                            } catch (failure) {
                                fail(failure);
                            }
                        }}
                    />
                </>
            )}
        >
            <div className="flex flex-col gap-5">
                <Form appearance="empty" showNotice={false} onSubmit={() => false}>
                    <div className="flex flex-col gap-3">
                        {notice && <Alert variant={notice.variant}>{notice.text}</Alert>}
                        <TextInput name="mcpUrl" label={t.memoryMcpUrl} feedback={t.memoryMcpUrlHint} placeholder="https://memory.example.com/mcp" defaultValue={values.mcpUrl} onChange={field('mcpUrl')} />
                        <TextInput name="apiUrl" label={t.memoryApiUrl} placeholder="https://memory.example.com" defaultValue={values.apiUrl} onChange={field('apiUrl')} />
                        <Password
                            name="key"
                            label={t.memoryKey}
                            autoComplete="off"
                            placeholder={memory ? t.memoryKeySaved : undefined}
                            feedback={memory ? t.memoryKeyKeep : undefined}
                            onChange={field('key')}
                        />
                    </div>
                </Form>
            </div>
            {removing && memory && (
                <ModalYesNo
                    title={t.memoryRemove}
                    danger
                    onClose={() => setRemoving(false)}
                    onYes={async () => {
                        try {
                            await backend.memories.remove(memory.id);
                            onClose();
                        } catch (failure) {
                            fail(failure);
                        }
                        setRemoving(false);
                        return true;
                    }}
                >
                    {interpolate(t.memoryRemoveConfirm, { name: nameOfHost(memory.apiUrl) })}
                </ModalYesNo>
            )}
        </Modal>
    );
}

/** Projects: each namespace of the project as a card, with the runner and the memory it uses. */
export function AgenticoProjectsTab({ backend, me }: { backend: AgenticoBackend; me: AgenticoMe }) {
    const t = useAgenticoI18n();
    const platform = me.role === 'platform';
    const [rows, setRows] = useState<AgenticoNamespaceRow[] | null>(null);
    const [runners, setRunners] = useState<RunnerEntry[]>([]);
    const [memories, setMemories] = useState<AgenticoMemory[]>([]);
    const [error, setError] = useState<string | null>(null);
    const load = useCallback(async () => {
        try {
            const [projects, runnerList, memoryList] = await Promise.all([
                backend.projects.list(),
                backend.fleet.list(),
                backend.memories.list(),
            ]);
            setRows(projects.namespaces);
            setRunners(runnerList);
            setMemories(memoryList);
            setError(null);
        } catch (failure) {
            setError(reason(failure));
        }
    }, [backend, platform]);
    useEffect(() => { void load(); }, [load]);
    const set = async (namespace: string, patch: { runnerId?: string; memoryId?: string | null }) => {
        try {
            await backend.projects.set(namespace, patch);
            await load();
        } catch (failure) {
            setError(reason(failure));
        }
    };
    const runnerName = (row: AgenticoNamespaceRow) => {
        const runner = runners.find((item) => item.id === row.runner?.id);
        return runner ? nameOfHost(runner.url) : row.runner?.name ?? t.projectsNoRunner;
    };
    const memoryName = (row: AgenticoNamespaceRow) => {
        const memory = memories.find((item) => item.id === row.memory?.id);
        return memory ? nameOfHost(memory.apiUrl) : row.memory?.name ?? t.projectsNoMemory;
    };
    /** One choice of the card: an icon, what it is, and its select (or its value, read only). */
    const choice = (icon: string, label: string, control: React.ReactNode) => (
        <div className="flex items-start gap-3">
            <span className="mt-6 flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><Icon name={icon} /></span>
            <div className="min-w-0 flex-1">{control ?? <span className="text-sm">{label}</span>}</div>
        </div>
    );
    return (
        <div className="flex flex-col gap-3">
            <p className="text-sm text-muted-foreground">{t.projectsIntro}</p>
            {!platform && <p className="text-xs text-muted-foreground">{t.projectsReadOnly}</p>}
            {error && <Alert variant="danger">{interpolate(t.connectionsError, { error })}</Alert>}
            {rows?.map((row) => {
                const editable = platform || row.namespace === me.namespace;
                return (
                    <Card
                        key={row.namespace}
                        headerClassName="justify-between"
                        header={(
                            <>
                                <span className="font-medium">{row.name ?? row.tenant ?? row.namespace}</span>
                                <Badge variant="light"><span className="font-mono">{row.namespace}</span></Badge>
                            </>
                        )}
                    >
                        <Form appearance="empty" showNotice={false} onSubmit={() => false}>
                            <div className="grid gap-4 sm:grid-cols-2">
                                {choice('server', runnerName(row), editable && (platform || runners.length > 0) ? (
                                    <Select
                                        name={`runner-${row.namespace}`}
                                        label={t.projectsRunner}
                                        defaultValue={row.runner?.id ?? ''}
                                        placeholderOption={{ label: t.projectsNoRunner, value: '' }}
                                        options={runners.map((runner) => ({ label: nameOfHost(runner.url), value: runner.id }))}
                                        onChange={({ value }: { value?: unknown }) => { if (value) void set(row.namespace, { runnerId: String(value) }); }}
                                    />
                                ) : null)}
                                {choice('database', memoryName(row), editable ? (
                                    <Select
                                        name={`memory-${row.namespace}`}
                                        label={t.projectsMemory}
                                        defaultValue={row.memory?.id ?? ''}
                                        placeholderOption={{ label: t.projectsNoMemory, value: '' }}
                                        options={memories.map((memory) => ({ label: nameOfHost(memory.apiUrl), value: memory.id }))}
                                        onChange={({ value }: { value?: unknown }) => void set(row.namespace, { memoryId: value ? String(value) : null })}
                                    />
                                ) : null)}
                            </div>
                        </Form>
                    </Card>
                );
            })}
        </div>
    );
}
