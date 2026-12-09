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
    DescriptionList,
    Form,
    Icon,
    ListCard,
    LoadingButton,
    Modal,
    ModalYesNo,
    Password,
    Select,
    String as TextInput,
    Switch,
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
const runnerProvider = (id: string) => RUNNER_PROVIDERS[id] ?? { label: id, icon: 'terminal' };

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

/**
 * Connections: Cloud, the runners of the project, Add a runner. `cloud`: the connections of the host when it keeps its
 * AI keys itself (its own store, the providers it allows); without it, those of the server of Agentico.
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
    // CR-028: the admin of a namespace connects and administers its own runners; the platform all of them.
    const administers = me.administers?.runners ?? platform;
    const store = useMemo(() => cloud?.store ?? backend.connections(), [backend, cloud?.store]);
    const [connected, setConnected] = useState<number | null>(null);
    const [runners, setRunners] = useState<RunnerEntry[] | null>(null);
    // CR-039: what the sections show — the providers of the Cloud with their accounts, my subscriptions, the accounts and
    // defaults of the runner of the namespace, the state of each runner and the projects on it.
    const [cloudProviders, setCloudProviders] = useState<Array<{ id: string; accounts: number }>>([]);
    const [mine, setMine] = useState<Array<[string, number]>>([]);
    const [ownRunner, setOwnRunner] = useState<string | null>(null);
    const [ownAccounts, setOwnAccounts] = useState<Array<[string, number]>>([]);
    const [ownDefaults, setOwnDefaults] = useState<Record<string, AgenticoRunnerDefault>>({});
    const [statuses, setStatuses] = useState<Record<string, RunnerStatus | null>>({});
    const [projectsOn, setProjectsOn] = useState<Record<string, string[]>>({});
    const [error, setError] = useState<string | null>(null);
    const [open, setOpenState] = useState<'cloud' | 'add' | 'mine' | { edit: RunnerEntry } | { providers: RunnerEntry } | null>(null);
    // A modal of a subscription over "My subscriptions": that one dims behind it.
    const [mineStacked, setMineStacked] = useState(false);
    // Every modal of the tab opens on the right, over the settings, which dim behind it.
    const setOpen = (next: typeof open) => {
        setOpenState(next);
        onStack?.(next !== null);
    };

    const cloudLabel = (id: string) => AI_PROVIDER_DESCRIPTORS.find((descriptor) => descriptor.id === id)?.label ?? id;
    const reasoningLabel = (level: string) => ({ low: t.settingsReasoningLow, medium: t.settingsReasoningMedium, high: t.settingsReasoningHigh, max: t.settingsReasoningMax } as Record<string, string>)[level] ?? level;
    const load = useCallback(async () => {
        try {
            const snapshot = await store.load();
            setConnected(snapshot.providers.length);
            setCloudProviders(snapshot.providers.map((provider) => ({ id: provider.id, accounts: provider.accounts?.length ?? 1 })));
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
                        backend.runnerDefaults.get().then(setOwnDefaults, () => setOwnDefaults({}));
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

    return (
        <div className="flex flex-col gap-4">
            {error && <Alert variant="danger">{interpolate(t.connectionsError, { error })}</Alert>}
            {me.hasRunner && (
                <ConnectionSection
                    icon="user"
                    title={t.connMineTitle}
                    description={t.connMineDescription}
                    onOpen={() => setOpen('mine')}
                    action={<ActionButton variant="outline-primary" icon="plus" label={t.connProvider} onClick={() => setOpen('mine')} />}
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
                onOpen={() => setOpen('cloud')}
                {...((cloud?.readOnly ?? me.role === 'member') ? {} : { action: <ActionButton variant="outline-primary" icon="plus" label={t.connProvider} onClick={() => setOpen('cloud')} /> })}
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
                const defaults = own ? Object.entries(ownDefaults).filter(([, value]) => value.model) : [];
                return (
                    <ConnectionSection
                        key={runner.id}
                        icon="server"
                        title={interpolate(t.connRunnerOf, { name: nameOfHost(runner.url) })}
                        description={<><span className="font-mono">{runner.url}</span>{projects.length > 0 && <> · {interpolate(t.connRunnerProjects, { projects: projects.join(', ') })}</>}</>}
                        {...(own ? { onOpen: () => setOpen({ providers: runner }) } : {})}
                        onEdit={() => setOpen({ edit: runner })}
                        editLabel={t.connEdit}
                        badges={(
                            <span className="flex items-center gap-2">
                                {runner.draining && <Badge variant="warning">{t.runnerDraining}</Badge>}
                                {runner.isDefault && <Badge variant="info">{t.runnerDefault}</Badge>}
                                {status !== undefined && <Badge variant={status ? 'success' : 'danger'}>{status ? t.connOnline : t.connOffline}</Badge>}
                                {status?.version && <span className="text-xs text-muted-foreground">v{status.version}</span>}
                            </span>
                        )}
                        // CR-040: the accounts of the workspace are on its runner only: there they are added, as on the Cloud.
                        {...(own ? { action: <ActionButton variant="outline-primary" icon="plus" label={t.connProvider} onClick={() => setOpen({ providers: runner })} /> } : {})}
                        {...(defaults.length > 0 ? {
                            footer: (
                                <>
                                    <span>{t.connDefault}</span>
                                    {defaults.map(([provider, value]) => (
                                        <span key={provider} className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-xs">
                                            <span className="font-medium text-foreground">{value.model}</span>
                                            {value.reasoning && <span className="text-muted-foreground">{reasoningLabel(value.reasoning)}</span>}
                                        </span>
                                    ))}
                                </>
                            ),
                        } : {})}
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
                        readOnly={cloud?.readOnly ?? me.role === 'member'}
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
            {open === 'mine' && (
                <Modal title={t.connMineTitle} position="right" size="xl" stackedBehind={mineStacked} onClose={close} footer={<ActionButton variant="link" label={t.settingsClose} onClick={close} />}>
                    <RunnerAccounts client={backend.runner()} scope="user" locale={locale} onStack={setMineStacked} framed={false} providers={RUNNER_OFFERED} />
                </Modal>
            )}
            {open === 'add' && (
                <AddRunner fleet={backend.fleet} t={textsFor(locale)} locale={locale} position="right" onClose={close} onAdded={close} />
            )}
            {open && typeof open === 'object' && 'edit' in open && <RunnerModal backend={backend} runner={open.edit} platform={platform} onClose={close} />}
            {open && typeof open === 'object' && 'providers' in open && <RunnerProvidersModal backend={backend} runner={open.providers} onClose={close} />}
        </div>
    );
}

/** CR-040: the address of a runner, changed when the same runner answers at the new one (its platform key). */
function RunnerUrlField({ backend, runner, onSaved }: { backend: AgenticoBackend; runner: RunnerEntry; onSaved: (url: string) => void }) {
    const t = useAgenticoI18n();
    const [value, setValue] = useState(runner.url);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState(false);
    const words: Record<string, string> = { RUNNER_UNREACHABLE: t.runnerUrlUnreachable, INVALID_URL: t.runnerUrlInvalid, RUNNER_ALREADY_CONNECTED: t.runnerUrlTaken };
    const changed = value.trim().replace(/\/+$/, '') !== runner.url;
    return (
        <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-end gap-2">
                <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-sm">
                    <span className="font-medium text-foreground">{t.runnerUrlLabel}</span>
                    <input
                        type="url"
                        value={value}
                        onChange={(event) => { setValue(event.target.value); setSaved(false); setError(null); }}
                        className="rounded-md border border-input bg-background px-3 py-2 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                </label>
                <LoadingButton
                    variant="primary"
                    label={t.runnerUrlSave}
                    disabled={!changed}
                    onClick={async () => {
                        try {
                            await backend.setRunnerUrl(runner.id, value);
                            setSaved(true);
                            setError(null);
                            onSaved(value.trim().replace(/\/+$/, ''));
                        } catch (failure) {
                            const code = reason(failure);
                            setError(words[code] ?? code);
                        }
                    }}
                />
            </div>
            <p className="text-xs text-muted-foreground">{t.runnerUrlHelp}</p>
            {saved && <Alert variant="success">{t.runnerUrlSaved}</Alert>}
            {error && <Alert variant="danger">{error}</Alert>}
        </div>
    );
}

/** CR-040: the providers of the workspace on its runner (subscriptions and keys by use), as the Cloud: its accounts and defaults. */
function RunnerProvidersModal({ backend, runner, onClose }: { backend: AgenticoBackend; runner: RunnerEntry; onClose: () => void }) {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const [stacked, setStacked] = useState(false);
    const defaults = useRunnerDefaults(backend);
    const runnerClient = useMemo(() => backend.runnerOfNamespace(), [backend]);
    return (
        <Modal
            title={interpolate(t.connRunnerOf, { name: nameOfHost(runner.url) })}
            position="right"
            size="xl"
            stackedBehind={stacked}
            onClose={onClose}
            footer={<ActionButton variant="link" label={t.settingsClose} onClick={onClose} />}
        >
            <RunnerAccounts
                client={runnerClient}
                scope="tenant"
                locale={locale}
                framed={false}
                providers={RUNNER_OFFERED}
                onStack={setStacked}
                onChange={() => void defaults.reload()}
                renderProvider={(provider, accounts) => (accounts.length ? <RunnerDefaults provider={provider} defaults={defaults} /> : null)}
            />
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

/** One runner of the project: its state, its accounts for the namespace, default and draining, remove. */
function RunnerModal({ backend, runner, platform, onClose }: { backend: AgenticoBackend; runner: RunnerEntry; platform: boolean; onClose: () => void }) {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const [status, setStatus] = useState<RunnerStatus | null>(null);
    const [error, setError] = useState<string | null>(null);
    // CR-040: its address, changed from its settings.
    const [url, setUrl] = useState(runner.url);
    const [removing, setRemoving] = useState(false);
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
            if (live && !updating.current) setError(reason(failure));
        });
        return () => { live = false; };
    }, [backend, runner.id, reloadKey]);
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
    const set = (patch: { isDefault?: boolean; draining?: boolean }) => backend.fleet.update(runner.id, patch).catch((failure) => setError(reason(failure)));

    return (
        <Modal
            // Its name, from its address (no name to type).
            title={`${t.connEdit} · ${nameOfHost(url)}`}
            position="right"
            size="lg"
            onClose={onClose}
            footer={(
                <>
                    <ActionButton variant="outline-danger" icon="trash" label={t.runnerRemove} onClick={() => setRemoving(true)} />
                    <ActionButton variant="link" label={t.settingsClose} onClick={onClose} />
                </>
            )}
        >
            <div className="flex flex-col gap-4">
                {error && <Alert variant="danger">{interpolate(t.runnerUnreachable, { error })}</Alert>}
                {update && (
                    // CR-034: how the last update went (the runner keeps it after it restarts).
                    <Alert variant={update.status === 'failed' ? 'danger' : update.status === 'done' ? 'success' : 'info'}>
                        {update.status === 'running'
                            ? interpolate(t.runnerUpdating, { from: update.from, to: update.to })
                            : update.status === 'done'
                                ? interpolate(t.runnerUpdated, { from: update.from, to: update.to })
                                : update.error === 'timeout'
                                    // Coolify puts nothing back by itself: what is there is to be seen in its panel.
                                    ? interpolate(t.runnerUpdateTimeout, { to: update.to })
                                    : interpolate(t.runnerUpdateFailed, { to: update.to, from: update.from, why: update.error === 'pull' ? t.runnerUpdateError_pull : update.error === 'unhealthy' ? t.runnerUpdateError_unhealthy : t.runnerUpdateError_start })}
                    </Alert>
                )}
                <DescriptionList items={[
                    {
                        label: t.runnerVersion,
                        value: (
                            <span className="inline-flex flex-wrap items-center gap-2">
                                <span>{status?.version ?? '…'}</span>
                                {newer && updatable && !running && (
                                    <ActionButton variant="primary" icon="download" disabled={asking} label={interpolate(t.runnerUpdateTo, { version: newer })} onClick={() => void startUpdate(newer)} />
                                )}
                                {newer && !updatable && status && <span className="text-xs text-muted-foreground">{interpolate(t.runnerUpdateManual, { version: newer })}</span>}
                            </span>
                        ),
                    },
                    { label: t.runnerLoad, value: status ? interpolate(t.runnerLoadValue, { chats: status.load.chats, max: status.load.maxChats }) : '…' },
                ]} />
                {status && (coolify || !updatable) && (
                    <RunnerCoolifyLink backend={backend} runnerId={runner.id} coolify={coolify} onChange={(next) => { setCoolify(next); setReloadKey((value) => value + 1); }} />
                )}
                <RunnerUrlField backend={backend} runner={runner} onSaved={(url) => { setUrl(url); setReloadKey((value) => value + 1); }} />
                <Form appearance="empty" showNotice={false} onSubmit={() => false}>
                    <div className="flex flex-col gap-3">
                        {platform && !(runner as RunnerEntry & { owners?: string[] }).owners?.length && (
                            <div>
                                <Switch name="isDefault" label={t.runnerSetDefault} defaultValue={runner.isDefault ? 'on' : ''} onChange={({ value }: { value?: unknown }) => void set({ isDefault: Boolean(value) })} />
                                <p className="ml-12 text-xs text-muted-foreground">{t.runnerSetDefaultHelp}</p>
                            </div>
                        )}
                        <div>
                            <Switch name="draining" label={t.runnerSetDraining} defaultValue={runner.draining ? 'on' : ''} onChange={({ value }: { value?: unknown }) => void set({ draining: Boolean(value) })} />
                            <p className="ml-12 text-xs text-muted-foreground">{t.runnerSetDrainingHelp}</p>
                        </div>
                    </div>
                </Form>
            </div>
            {removing && (
                <ModalYesNo
                    title={t.runnerRemove}
                    danger
                    onClose={() => setRemoving(false)}
                    onYes={async () => {
                        try {
                            await backend.fleet.remove(runner.id);
                            onClose();
                        } catch (failure) {
                            setError(reason(failure));
                        }
                        setRemoving(false);
                        return true;
                    }}
                >
                    {interpolate(t.runnerRemoveConfirm, { name: runner.name })}
                </ModalYesNo>
            )}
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

/** CR-030: the defaults of the subscriptions of the namespace, and the models each runs, read together. */
function useRunnerDefaults(backend: AgenticoBackend) {
    const [values, setValues] = useState<Record<string, AgenticoRunnerDefault>>({});
    const [models, setModels] = useState<Record<string, string[]>>({});
    const [error, setError] = useState<string | null>(null);
    const reload = useCallback(async () => {
        try {
            // The models of the runner as its people see them: the runner answers its models to a person, not to the
            // namespace alone (404).
            const [given, read] = await Promise.all([backend.runnerDefaults.get(), backend.runner().models()]);
            setValues(given);
            setModels(Object.fromEntries(read.providers.map((provider) => [provider.id, provider.models])));
            setError(null);
        } catch (failure) {
            setError(reason(failure));
        }
    }, [backend]);
    useEffect(() => { void reload(); }, [reload]);
    // CR-034: the provider saved last, said for a moment next to its fields (they save as they change: no button).
    const [savedNow, setSavedNow] = useState<string | null>(null);
    useEffect(() => {
        if (!savedNow) return;
        const timer = setTimeout(() => setSavedNow(null), 2500);
        return () => clearTimeout(timer);
    }, [savedNow]);
    const save = async (provider: string, value: AgenticoRunnerDefault) => {
        try {
            setValues(await backend.runnerDefaults.set(provider, value));
            setError(null);
            setSavedNow(provider);
        } catch (failure) {
            setError(reason(failure));
        }
    };
    return { values, models, error, reload, save, savedNow };
}

/** CR-030: under a subscription of the runner, the model the chats of Agentico start with on it and how much it reasons. */
function RunnerDefaults({ provider, defaults }: { provider: RunnerProvider; defaults: ReturnType<typeof useRunnerDefaults> }) {
    const t = useAgenticoI18n();
    const saved = defaults.values[provider] ?? {};
    const offered = defaults.models[provider] ?? [];
    const levels: Record<NonNullable<AgenticoRunnerDefault['reasoning']>, string> = { low: t.settingsReasoningLow, medium: t.settingsReasoningMedium, high: t.settingsReasoningHigh, max: t.settingsReasoningMax };
    const save = (patch: AgenticoRunnerDefault) => {
        const next = { ...saved, ...patch };
        void defaults.save(provider, { ...(next.model ? { model: next.model } : {}), ...(next.reasoning ? { reasoning: next.reasoning } : {}) });
    };
    return (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
            <h6 className="flex items-center gap-2 text-sm font-semibold">
                {t.runnerDefaultsTitle}
                {defaults.savedNow === provider && <span className="inline-flex items-center gap-1 text-xs font-normal text-success" role="status"><Icon name="check" size={12} />{t.runnerDefaultSaved}</span>}
            </h6>
            <p className="text-xs text-muted-foreground">{t.runnerDefaultsIntro}</p>
            {defaults.error && <Alert variant="danger">{interpolate(t.connectionsError, { error: defaults.error })}</Alert>}
            <Form appearance="empty" showNotice={false} defaultValues={{ model: saved.model ?? '', reasoning: saved.reasoning ?? '' }} onSubmit={() => false}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                        name="model"
                        label={t.runnerDefaultModel}
                        placeholderOption={{ label: t.runnerDefaultModelNone, value: '' }}
                        options={[...new Set([...offered, ...(saved.model ? [saved.model] : [])])].map((model) => ({ label: model, value: model }))}
                        onChange={({ value }: { value?: unknown }) => save({ model: String(value ?? '') || undefined })}
                    />
                    <Select
                        name="reasoning"
                        label={t.runnerDefaultReasoning}
                        placeholderOption={{ label: t.runnerDefaultReasoningNone, value: '' }}
                        options={(Object.keys(levels) as Array<keyof typeof levels>).map((level) => ({ label: levels[level], value: level }))}
                        onChange={({ value }: { value?: unknown }) => save({ reasoning: (String(value ?? '') || undefined) as AgenticoRunnerDefault['reasoning'] })}
                    />
                </div>
            </Form>
        </div>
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
            {open && <MemoryModal backend={backend} memory={open === 'add' ? null : open} onClose={close} />}
        </div>
    );
}

/**
 * A memory: its MCP server, the address of its API (where it is written) and its key, in that order; its name comes
 * from its address. Once connected, the namespaces it keeps, with how much each holds.
 */
function MemoryModal({ backend, memory, onClose }: { backend: AgenticoBackend; memory: AgenticoMemory | null; onClose: () => void }) {
    const t = useAgenticoI18n();
    const [values, setValues] = useState({ apiUrl: memory?.apiUrl ?? '', mcpUrl: memory?.mcpUrl ?? '', key: '' });
    const [notice, setNotice] = useState<{ variant: 'success' | 'danger'; text: string } | null>(null);
    const [removing, setRemoving] = useState(false);
    const [namespaces, setNamespaces] = useState<AgenticoMemoryNamespace[] | null>(null);
    const [namespacesError, setNamespacesError] = useState<string | null>(null);
    const field = (name: keyof typeof values) => ({ value }: { value?: unknown }) => setValues((all) => ({ ...all, [name]: String(value ?? '') }));
    const fail = (failure: unknown) => setNotice({ variant: 'danger', text: interpolate(t.connectionsError, { error: reason(failure) }) });
    useEffect(() => {
        if (!memory) return undefined;
        let live = true;
        backend.memories.namespaces(memory.id).then((list) => { if (live) setNamespaces(list); }, (failure) => { if (live) setNamespacesError(reason(failure)); });
        return () => { live = false; };
    }, [backend, memory]);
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
                {memory && (
                    <section className="flex flex-col gap-2">
                        <h5 className="text-sm font-semibold">{interpolate(t.memoryNamespaces, { count: namespaces?.length ?? 0 })}</h5>
                        {namespacesError && <Alert variant="warning">{interpolate(t.connectionsError, { error: namespacesError })}</Alert>}
                        {!namespaces && !namespacesError && <p className="text-xs text-muted-foreground">{t.memoryNamespacesLoading}</p>}
                        {namespaces && !namespaces.length && <p className="text-xs text-muted-foreground">{t.memoryNamespacesNone}</p>}
                        {namespaces && namespaces.length > 0 && (
                            <ul className="divide-y divide-border rounded-md border border-border text-sm">
                                {namespaces.map((item) => (
                                    <li key={item.namespace} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                                        <span className="font-mono text-xs">{item.namespace}</span>
                                        <span className="flex flex-wrap items-center gap-1">
                                            <Badge variant="light">{interpolate(t.memoryDocuments, { count: item.documents })}</Badge>
                                            <Badge variant="light">{interpolate(t.memoryMemories, { count: item.memories })}</Badge>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                )}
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
        return runner ? nameOfHost(runner.url) : row.runner?.name ?? t.projectsDefaultRunner;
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
                                        placeholderOption={{ label: t.projectsDefaultRunner, value: '' }}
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
