// CR-047 (prototype `projects` and `projectModal`): the projects of the organization — the memory each writes and those
// it reads, its budget of the month, its activity of the last 30 days — and a click opens the project: the model and
// effort of its chat and of each agent, its memories, its monthly budget with the thresholds of its alerts, "Reset".
// CR-074: they are on the card of their organization, whose title opens where it works (`AgenticoOrganization.tsx`).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActionButton,
    Alert,
    Autocomplete,
    Badge,
    Card,
    DangerZone,
    DropdownSelect,
    Form,
    Icon,
    Input,
    LoadingButton,
    Modal,
    Percentage,
    Table,
    interpolate,
    withModelsDevNames,
    type AIModelDescriptor,
} from '@llmnative/react';
import type { AgentBudgets } from '../domain/agentActivity';
import { DEFAULT_EFFORT, resolveAgentModel, runnerDefaultModel, type AgentEffort, type AgentModelChoice, type AgentProjectModels, type ChatModelSource } from '../domain/projectModels';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { CLOUD_PLACE, type MemoryPlace, type ProjectSettings } from '../domain/projectSettings';
import type {
    AgenticoActivityClient,
    AgenticoActivityOverview,
    AgenticoAgentCard,
    AgenticoBackend,
    AgenticoBudgetsView,
    AgenticoMe,
    AgenticoMemory,
    AgenticoProject,
    AgenticoProjectPlace,
    AgenticoRunnerDefault,
    AgenticoUsable,
} from '../backend/agenticoBackend';
import { useAgenticoI18n } from '../i18n';
import { currencyCode, fromUsd, money, reasonOf, toUsd } from './activityFormat';
import { nameOfHost } from './hostName';
import { memoryPlaceLabel, memoryServerName, type MemoryPlaceRef } from './memoryLabel';
import { SaveFooter, useDirty } from './saveState';
import { ModelEffortPicker, cloudModelName, cloudProviderLabel, useEffortLabel, type ModelEffortGroup, type ModelEffortValue } from './ModelEffortPicker';
import { runnerProvider } from './AgenticoConnectionsSettings';
import { getSubagentRegistry } from '../domain/subagentRegistry';
import { runnerModelLabel, runnerModelNames } from '../backend/runnerHarness';
import type { OrganizationPlace } from '../domain/organizationPlace';
import { OrganizationModal, OrganizationSummary, placeModelName, type AgenticoPlace } from './AgenticoOrganization';

export type { AgenticoPlace } from './AgenticoOrganization';
/** CR-074: the target of a link that opens the settings of the organization (`#agentico/projects/@organization`). */
export const ORGANIZATION_TARGET = '@organization';

const CHAT = 'chat';
const READS_SPLIT = '|';
const placeKey = (place: MemoryPlace) => `${place.memoryId}${READS_SPLIT}${place.namespace}`;
const placeOfKey = (key: string): MemoryPlace => {
    const at = key.indexOf(READS_SPLIT);
    return { memoryId: key.slice(0, at), namespace: key.slice(at + 1) };
};
const cloudLabel = cloudProviderLabel;
const pctOf = (spent: number, limit?: number) => (limit === undefined ? undefined : limit > 0 ? Math.round((spent / limit) * 100) : spent > 0 ? 100 : 0);
const barVariant = (pct: number) => (pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'success');

/** The default of a runner: the subscription that has a model (#45: the one rule of the domain). */
function runnerDefault(defaults: Record<string, AgenticoRunnerDefault>, labelOf: (model: string) => string | undefined = () => undefined): AgenticoPlace['default'] {
    const found = runnerDefaultModel(defaults);
    // CR-100: the default by the name of the version of its alias, when the runner knows it.
    return found ? { model: found.model!, label: labelOf(found.model!) ?? found.label, ...(found.effort ? { reasoning: found.effort } : {}) } : null;
}

/**
 * CR-100: the name of a model among the models of a row: only one shown by its name (with its id or alias as detail);
 * none when it is not there or has no name.
 */
export function modelLabelIn(groups: readonly ModelEffortGroup[], model: string | undefined): string | undefined {
    const found = model ? groups.flatMap((group) => group.models).find((item) => item.value === model) : undefined;
    // A name, not the alias or the id itself (an alias with its version as detail has no name yet).
    return found?.detail && model && found.label !== modelRefOf(model)?.model ? found.label : undefined;
}

/**
 * CR-100: how the default of a row is named: the name models.dev gives its model, else its label when it is already a
 * name (the default of a runner by the version of its alias), else the name among the models of the row, else its label.
 */
export function defaultLabelOf(value: { model?: string; label?: string }, groups: readonly ModelEffortGroup[], names: Record<string, string>): string {
    const model = value.model ?? '';
    const named = value.label && value.label !== placeModelName(model) ? value.label : undefined;
    return (model ? names[model] : undefined) ?? named ?? modelLabelIn(groups, model) ?? versionName(groups, model, names) ?? value.label ?? model;
}

/** CR-100: an alias of the runner with its version as detail but no name: the name of that version (`provider::version`). */
function versionName(groups: readonly ModelEffortGroup[], model: string, names: Record<string, string>): string | undefined {
    const found = groups.flatMap((group) => group.models).find((item) => item.value === model);
    const ref = modelRefOf(model);
    return found?.detail && ref && found.label === ref.model ? names[`${ref.provider}::${found.detail}`] : undefined;
}

/** CR-100: the versions of the aliases of the runner without a name in these groups, as `provider::version`. */
export function unnamedVersions(groups: readonly ModelEffortGroup[]): string[] {
    return groups.flatMap((group) => group.models.flatMap((item) => {
        const ref = modelRefOf(item.value);
        return item.detail && ref && item.label === ref.model ? [`${ref.provider}::${item.detail}`] : [];
    }));
}

/** CR-100: `provider::model` (the runner) or `provider/model` (the Cloud) → its provider and model. */
export function modelRefOf(value: string): { provider: string; model: string } | null {
    const at = value.indexOf('::');
    if (at > 0) return { provider: value.slice(0, at), model: value.slice(at + 2) };
    const slash = value.indexOf('/');
    return slash > 0 ? { provider: value.slice(0, slash), model: value.slice(slash + 1) } : null;
}

/** CR-100: the names models.dev gives the models of these values (`opencode::claude-sonnet-5-5` → Claude Sonnet 5.5). */
export async function modelNamesOf(values: readonly string[]): Promise<Record<string, string>> {
    const byProvider = new Map<string, Array<{ value: string; model: string }>>();
    for (const value of new Set(values)) {
        const ref = modelRefOf(value);
        if (ref) byProvider.set(ref.provider, [...(byProvider.get(ref.provider) ?? []), { value, model: ref.model }]);
    }
    const names: Record<string, string> = {};
    for (const [provider, items] of byProvider) {
        const named = await withModelsDevNames(provider, items.map((item) => ({ id: item.value, provider, model: item.model, label: item.model }))).catch(() => []);
        for (const model of named) if (model.name) names[model.id] = model.name;
    }
    return names;
}

/** CR-100: a model of the Cloud in the tables: the name of models.dev with the id as detail, else the id. */
export function cloudModelOption(model: AIModelDescriptor): { value: string; label: string; detail?: string } {
    const id = cloudModelName(model.id);
    return model.name ? { value: model.id, label: model.name, detail: id } : { value: model.id, label: cloudModelName(model.label ?? model.id) };
}

/** The models of the Cloud of the organization, as its chats name them. */
async function readCloudModels(backend: AgenticoBackend, label: string): Promise<ModelEffortGroup[]> {
    const store = backend.connections();
    const snapshot = await store.load();
    const groups = await Promise.all(snapshot.providers.map(async (provider) => ({
        id: provider.id,
        label: cloudLabel(provider.id),
        icon: 'cloud',
        where: { id: CLOUD_PLACE, label, icon: 'cloud' },
        // CR-100: the name of models.dev with the id small next to it, as in the composer.
        models: (await withModelsDevNames(provider.id, await (store.models ? store.models(provider.id) : Promise.resolve([])).catch(() => [])).catch(() => [])).map((model) => cloudModelOption(model)),
    })));
    return groups.filter((group) => group.models.length);
}

/** The projects of the organization, and the window of each. */
export function AgenticoProjects({ backend, me, locale, onStack }: { backend: AgenticoBackend; me: AgenticoMe; locale?: string; onStack?: (open: boolean) => void }) {
    const t = useAgenticoI18n();
    const effortLabel = useEffortLabel();
    const client = backend.activity ?? null;
    const [places, setPlaces] = useState<AgenticoProjectPlace[] | null>(null);
    const [projects, setProjects] = useState<AgenticoProject[]>([]);
    const [usable, setUsable] = useState<AgenticoUsable>({ runners: [], memories: [] });
    const [organization, setOrganization] = useState<OrganizationPlace | null>(null);
    const [organizationOpen, setOrganizationOpen] = useState(false);
    const [organizationName, setOrganizationName] = useState<string | undefined>(undefined);
    const [view, setView] = useState<AgenticoBudgetsView | null>(null);
    const [overview, setOverview] = useState<AgenticoActivityOverview | null>(null);
    const [where, setWhere] = useState<Record<string, AgenticoPlace>>({});
    const [editing, setEditing] = useState<string | null>(null);
    const [currencyOpen, setCurrencyOpen] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // #45: a link of an app (`#agentico/projects/<id>`) opens the window of that project, once the list is read.
    const { target } = useAgenticoSettings();
    const [followed, setFollowed] = useState<string | undefined>(undefined);
    useEffect(() => {
        if (!target || target === followed || !places) return;
        setFollowed(target);
        if (target === ORGANIZATION_TARGET) {
            setOrganizationOpen(true);
            return;
        }
        const found = places.find((place) => place.project === target || place.key === target);
        if (found) setEditing(found.key);
    }, [target, followed, places]);

    const load = useCallback(async () => {
        try {
            const [list, budgets, totals, cloudDefault, snapshot, at] = await Promise.all([
                backend.projects.list(),
                client ? client.budgets.get().catch(() => null) : Promise.resolve(null),
                client ? client.overview().catch(() => null) : Promise.resolve(null),
                backend.cloudDefault.get().catch(() => null),
                backend.connections().load().catch(() => null),
                backend.organization ? backend.organization.get() : Promise.resolve(null),
            ]);
            setPlaces(list.places ?? []);
            setProjects(list.projects ?? []);
            const reach = list.usable ?? { runners: [], memories: [] };
            setUsable(reach);
            const row = list.namespaces.find((item) => item.namespace === me.namespace);
            setOrganizationName(row?.name);
            // A backend written before CR-074 says only the runner of the organization.
            const runnerId = row?.runner?.id;
            setOrganization(at ?? { background: { ...(runnerId ? { runnerId } : {}), default: null }, chat: { ...(runnerId ? { where: runnerId } : {}), chosen: false, default: null, ownDefault: false } });
            setView(budgets);
            setOverview(totals);
            setError(null);
            // The Cloud: its providers and its default (its models are read when a project opens).
            const cloud: AgenticoPlace = {
                id: CLOUD_PLACE,
                label: t.cloudTitle,
                icon: 'cloud',
                providers: (snapshot?.providers ?? []).map((provider) => cloudLabel(provider.id)),
                default: cloudDefault?.model ? { model: cloudDefault.model, label: cloudModelName(cloudDefault.model), ...(cloudDefault.reasoning ? { reasoning: cloudDefault.reasoning } : {}) } : null,
                groups: [],
            };
            setWhere((before) => ({ ...before, [CLOUD_PLACE]: { ...cloud, groups: before[CLOUD_PLACE]?.groups ?? [] } }));
            // Each runner: what the organization has there (its models, its default), as it answers.
            for (const runner of reach.runners) {
                const label = runner.name || nameOfHost(runner.url);
                const base: AgenticoPlace = { id: runner.id, label, icon: 'server', providers: [], default: null, groups: [] };
                setWhere((before) => ({ ...before, [runner.id]: before[runner.id] ?? base }));
                if (!backend.projects.runner) continue;
                backend.projects.runner(runner.id).then(async (read) => {
                    // CR-100: the names of the versions of its aliases, as in the composer.
                    const names = read.models ? await runnerModelNames(read.models).catch(() => ({})) : {};
                    const offered = (read.models?.providers ?? []).filter((provider) => provider.available > 0 && (provider.yours > 0 || provider.tenant > 0));
                    const at = { id: runner.id, label: interpolate(t.connRunnerOf, { name: label }), icon: 'server' };
                    setWhere((before) => ({
                        ...before,
                        [runner.id]: {
                            ...base,
                            providers: offered.map((provider) => runnerProvider(provider.id).label),
                            default: runnerDefault(read.defaults, (value) => {
                                const [provider, model] = value.split('::');
                                const found = offered.find((item) => item.id === provider);
                                return found && model && found.resolved?.[model] ? runnerModelLabel(found, model, names).label : undefined;
                            }),
                            read: true,
                            groups: offered.map((provider) => ({ id: provider.id, label: runnerProvider(provider.id).label, icon: runnerProvider(provider.id).icon, where: at, models: provider.models.map((model) => ({ value: `${provider.id}::${model}`, ...runnerModelLabel(provider, model, names) })) })),
                        },
                    }));
                }, () => undefined);
            }
        } catch (failure) {
            setError(reasonOf(failure));
        }
    }, [backend, client, me.namespace, t]);
    useEffect(() => { void load(); }, [load]);
    useEffect(() => { onStack?.(editing !== null || currencyOpen || organizationOpen); }, [editing, currencyOpen, organizationOpen, onStack]);

    const currency = view?.budgets.currency;
    const nameOf = (id: string) => projects.find((project) => project.id === id)?.name ?? id;
    const writeOf = (place: AgenticoProjectPlace) => place.settings.memory ?? place.memory;
    // CR-087: the memories of the projects by their namespace; the server only when a namespace is on two.
    const knownPlaces: MemoryPlaceRef[] = (places ?? []).flatMap((place) => [place.memory, ...(place.settings.memory ? [place.settings.memory] : []), ...(place.settings.reads ?? [])]);
    const memoryLabel = (item: MemoryPlaceRef) => memoryPlaceLabel(item, knownPlaces, usable.memories);
    const rows = places ?? [];
    const open = rows.find((place) => place.key === editing) ?? null;
    // CR-074: the runners the organization may use, then the Cloud.
    const reach = [...usable.runners.map((runner) => where[runner.id]).filter((item): item is AgenticoPlace => Boolean(item)), ...(where[CLOUD_PLACE] ? [where[CLOUD_PLACE]] : [])];
    const background = organization?.background.runnerId ? where[organization.background.runnerId] : undefined;
    const chat = organization?.chat.where ? where[organization.chat.where] : undefined;
    const title = organizationName ?? me.organization ?? me.app;
    const onCloudModels = (groups: ModelEffortGroup[]) => setWhere((before) => (before[CLOUD_PLACE] ? { ...before, [CLOUD_PLACE]: { ...before[CLOUD_PLACE], groups } } : before));
    const editable = Boolean(backend.organization);

    const table = (
        <Table
            columns={[
                { key: 'project', label: t.projectsColProject },
                { key: 'memory', label: t.projectsColMemory },
                { key: 'budget', label: t.projectsBudget },
                { key: 'days', label: t.projectsCol30, className: 'text-right' },
                { key: 'open', label: '' },
            ]}
            records={rows.map((place) => ({ _key: place.key }))}
            onRowClick={(record) => setEditing(String(record._key))}
            renderCell={(record, key) => {
                const place = rows.find((item) => item.key === record._key)!;
                const spent = view?.spend.projects[place.key] ?? 0;
                const limit = view?.budgets.projects?.[place.key];
                const pct = pctOf(spent, limit);
                const runs = overview?.activity.byProject?.[place.project] ?? 0;
                const review = overview?.review.byProject?.[place.project] ?? 0;
                switch (key) {
                    case 'project': return (
                        <div>
                            <div className="font-medium">{nameOf(place.project)}</div>
                            <div className="font-mono text-xs text-muted-foreground">{place.key}</div>
                        </div>
                    );
                    case 'memory': return (
                        <div>
                            <div className="font-mono text-xs">{memoryLabel(writeOf(place))}</div>
                            <div className="text-xs text-muted-foreground">
                                {place.settings.reads?.length ? <>{t.projectsReadsLine} <span className="font-mono">{place.settings.reads.map(memoryLabel).join(', ')}</span></> : t.projectsReadsNone}
                            </div>
                        </div>
                    );
                    case 'budget': return (
                        <div className="w-40">
                            <div className="flex items-baseline justify-between gap-2 text-xs">
                                <b className="text-sm font-medium">{money(spent, locale, currency)}</b>
                                <span className="text-muted-foreground">{limit === undefined ? t.projectsBudgetNone : interpolate(t.projectsBudgetOf, { limit: money(limit, locale, currency) })}</span>
                            </div>
                            {pct !== undefined && <Percentage value={Math.min(pct, 100)} appearance="bar" showText={false} variant={barVariant(pct)} />}
                            {pct !== undefined && pct >= 100 && <div className="mt-1"><Badge variant="danger">{t.projectsBudgetAtLimit}</Badge></div>}
                            {/* CR-069: its runs on a subscription at their cost of use, out of the budget. */}
                            {view?.spend.subscription?.projects[place.key] ? (
                                <div className="mt-1 text-xs text-muted-foreground" title={t.activitySubscriptionCost}>{interpolate(t.activityNotReal, { amount: money(view.spend.subscription.projects[place.key], locale, currency) })}</div>
                            ) : null}
                        </div>
                    );
                    case 'days': return (
                        <div className="text-right text-xs text-muted-foreground">
                            <div>{interpolate(t.projectsRuns, { count: String(runs) })}</div>
                            <div>{review ? interpolate(t.projectsToReview, { count: String(review) }) : t.projectsNothingToReview}</div>
                        </div>
                    );
                    case 'open': return <Icon name="chevron-right" size={16} className="text-muted-foreground" />;
                    default: return null;
                }
            }}
        />
    );

    return (
        <div className="flex flex-col gap-4">
            {error && <Alert variant="danger">{interpolate(t.connectionsError, { error })}</Alert>}
            {view && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
                    <span>{currency ? interpolate(t.currencyShown, { code: currency.code, rate: String(currency.perUsd) }) : interpolate(t.projectsCurrencyUsd, { code: 'USD' })}</span>
                    <ActionButton variant="link" icon="coins" label={t.currencyTitle} onClick={() => setCurrencyOpen(true)} />
                </div>
            )}
            {places && organization && (
                <Card
                    header={(
                        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                            {editable
                                ? <ActionButton variant="link" icon="building-2" label={title} title={t.organizationTitle} onClick={() => setOrganizationOpen(true)} />
                                : <span className="font-medium">{title}</span>}
                        </span>
                    )}
                >
                    <div className="flex flex-col gap-4">
                        <OrganizationSummary place={organization} places={where} />
                        {organization.left && organization.left.length > 0 && (
                            <Alert variant="warning">
                                <span className="flex flex-wrap items-center justify-between gap-2">
                                    <span>{t.organizationLeft}</span>
                                    <ActionButton variant="link" icon="settings" label={t.organizationTitle} onClick={() => setOrganizationOpen(true)} />
                                </span>
                            </Alert>
                        )}
                        {rows.length > 0 ? table : <p className="text-sm text-muted-foreground">{t.projectsNone}</p>}
                    </div>
                </Card>
            )}

            {organizationOpen && organization && editable && (
                <OrganizationModal
                    backend={backend}
                    name={title}
                    place={organization}
                    places={reach}
                    projectName={(key) => nameOf(key.slice(key.lastIndexOf('/') + 1))}
                    onOpen={() => { void readCloudModels(backend, t.cloudTitle).then(onCloudModels, () => undefined); }}
                    onClose={(saved) => { setOrganizationOpen(false); if (saved) void load(); }}
                />
            )}
            {open && (
                <AgenticoProjectModal
                    backend={backend}
                    client={client}
                    place={open}
                    name={nameOf(open.project)}
                    {...(where[CLOUD_PLACE] ? { cloud: where[CLOUD_PLACE] } : {})}
                    {...(background ? { background } : {})}
                    {...(chat ? { chat } : {})}
                    chatDefault={organization?.chat.ownDefault ? organization.chat.default : null}
                    {...(editable ? { onOrganization: () => { setEditing(null); setOrganizationOpen(true); } } : {})}
                    memories={usable.memories}
                    view={view}
                    runs={overview?.activity.byProject?.[open.project] ?? 0}
                    {...(locale ? { locale } : {})}
                    onCloudModels={onCloudModels}
                    onClose={(saved) => { setEditing(null); if (saved) void load(); }}
                />
            )}
            {currencyOpen && view && client && (
                <CurrencyEditor
                    budgets={view.budgets}
                    onSave={async (budgets) => { setView(await client.budgets.set(budgets)); }}
                    onClose={() => setCurrencyOpen(false)}
                />
            )}
        </div>
    );
}

/** One row of the models: the chat, or an agent. */
/** CR-070: the levels under the project that give a row its model and effort (the agent's default, where it runs). */
type RowSources = { agent?: { model?: string; effort?: AgentEffort }; organization?: { model?: string; effort?: AgentEffort }; place?: { model?: string; effort?: AgentEffort }; where: string };
type ModelRow = { id: string; label: string; icon: string; groups: ModelEffortGroup[]; fallback: { value: ModelEffortValue & { label?: string }; origin: string } | null; sources: RowSources };

/** The window of a project (prototype `projectModal`). Save writes what changed; Reset goes back to the defaults. */
function AgenticoProjectModal({ backend, client, place, name, cloud, background, chat, chatDefault, memories, view, runs, locale, onOrganization, onCloudModels, onClose }: {
    backend: AgenticoBackend;
    client: AgenticoActivityClient | null;
    place: AgenticoProjectPlace;
    name: string;
    cloud?: AgenticoPlace;
    /** CR-074: the runner of the background work, and where the chats go, with the default the organization gave them. */
    background?: AgenticoPlace;
    chat?: AgenticoPlace;
    chatDefault: OrganizationPlace['chat']['default'];
    memories: AgenticoMemory[];
    view: AgenticoBudgetsView | null;
    runs: number;
    locale?: string;
    onOrganization?: () => void;
    onCloudModels: (groups: ModelEffortGroup[]) => void;
    onClose: (saved: boolean) => void;
}) {
    const t = useAgenticoI18n();
    const effortLabel = useEffortLabel();
    const currency = view?.budgets.currency;
    const [models, setModels] = useState<AgentProjectModels | null>(client?.models ? null : {});
    const [cards, setCards] = useState<AgenticoAgentCard[]>([]);
    // CR-100: the names of the default models of the agents, read from models.dev.
    const [defaultNames, setDefaultNames] = useState<Record<string, string>>({});
    const [namespaces, setNamespaces] = useState<Array<{ memory: AgenticoMemory; namespace: string }>>([]);
    const [error, setError] = useState<string | null>(null);
    const write = place.settings.memory ?? place.memory;
    const [writeKey, setWriteKey] = useState(write.memoryId ? placeKey(write as MemoryPlace) : '');
    const [reads, setReads] = useState<string[]>((place.settings.reads ?? []).map(placeKey));
    const limit = view?.budgets.projects?.[place.key];
    const shownLimit = limit === undefined ? '' : String(Math.round(fromUsd(limit, currency) * 100) / 100);
    const [limitText, setLimitText] = useState(shownLimit);
    const ownThresholds = view?.budgets.projectThresholds?.[place.key] ?? [];
    const [thresholds, setThresholds] = useState<string[]>(ownThresholds.map(String));
    // Save only once something changed (the models are read first).
    const projectDirty = useDirty({ models, writeKey, reads, limitText, thresholds }, models !== null);

    useEffect(() => {
        let live = true;
        if (client?.models) {
            Promise.all([client.models.get(place.key), client.cards ? client.cards().catch(() => []) : Promise.resolve([])]).then(([saved, agents]) => {
                if (!live) return;
                setModels(saved);
                setCards(agents.filter((card) => card.id !== 'agenticoReviewer'));
            }, (failure) => live && setError(interpolate(t.activityLoadError, { error: reasonOf(failure) })));
        }
        // The namespaces of each memory, for the memory it writes and those it reads.
        Promise.all(memories.map((memory) => backend.memories.namespaces(memory.id).then((list) => list.map((item) => ({ memory, namespace: item.namespace })), () => [])))
            .then((read) => { if (live) setNamespaces(read.flat()); });
        // The models of the Cloud (for the agents, and for the chats on the Cloud).
        void readCloudModels(backend, t.cloudTitle).then((groups) => { if (live) onCloudModels(groups); }, () => undefined);
        return () => { live = false; };
        // Read once, when the window opens.
    }, []);

    // The agents run with the keys of the Cloud: their models are `provider/model`.
    const agentGroups: ModelEffortGroup[] = (cloud?.groups ?? []).map((group) => ({ ...group, models: group.models.map((model) => ({ value: `${group.id}/${cloudModelName(model.value)}`, label: model.label ?? cloudModelName(model.value), ...(model.detail ? { detail: model.detail } : {}) })) }));
    const levelOf = (value: ModelEffortValue | undefined) => (value ? { ...(value.model ? { model: value.model } : {}), ...(value.reasoning ? { effort: value.reasoning } : {}) } : undefined);
    type Under = Pick<ModelRow, 'groups' | 'fallback' | 'sources'>;
    const under = (at: AgenticoPlace | undefined): Under => ({
        groups: at?.groups ?? [],
        fallback: at?.default ? { value: at.default, origin: interpolate(t.projectsOriginPlace, { where: at.label }) } : null,
        sources: { ...(at?.default ? { place: levelOf(at.default)! } : {}), where: at?.label ?? '' },
    });
    const inBackground = under(background);
    // CR-074: the chats start with the default the organization gave them, else with the one of where they go.
    const there = under(chat);
    const inChat: Under = {
        ...there,
        fallback: chatDefault?.model ? { value: { model: chatDefault.model, label: placeModelName(chatDefault.model), ...(chatDefault.effort ? { reasoning: chatDefault.effort } : {}) }, origin: t.projectsOriginOrganization } : there.fallback,
        sources: { ...there.sources, ...(chatDefault ? { organization: chatDefault } : {}) },
    };
    // A subagent of a project of the app works in the background too (CR-061: it is resolved there); another runs in the
    // chat. The agents on the server of Agentico run with the keys of the Cloud.
    const subagents = getSubagentRegistry().filter((manifest) => !cards.some((card) => card.id === manifest.id));
    const defaultModels = [...subagents.map((manifest) => manifest.defaults?.model), ...cards.map((card) => card.defaults?.model), ...unnamedVersions([...(background?.groups ?? []), ...(chat?.groups ?? [])])].filter((model): model is string => !!model).sort();
    const defaultModelsKey = JSON.stringify([...new Set(defaultModels)]);
    useEffect(() => {
        let live = true;
        void modelNamesOf(JSON.parse(defaultModelsKey) as string[]).then((names) => { if (live) setDefaultNames(names); }, () => undefined);
        return () => { live = false; };
    }, [defaultModelsKey]);
    const rows: ModelRow[] = [
        { id: CHAT, label: t.projectsChatRow, icon: 'message-square', ...inChat },
        // CR-071: a subagent the app recommends a model for has it as the default of the agent, before where it runs.
        ...subagents.map((manifest): ModelRow => {
            const own = manifest.defaults;
            const runs = manifest.definition.modelProject ? inBackground : inChat;
            return {
                id: manifest.id, label: manifest.label, icon: manifest.icon || 'bot', groups: runs.groups,
                fallback: own?.model
                    ? { value: { model: own.model, label: own.model.split('::')[1] ?? own.model, ...(own.effort ? { reasoning: own.effort } : {}) }, origin: t.projectsOriginAgent }
                    : runs.fallback,
                sources: { ...runs.sources, ...(own ? { agent: { ...(own.model ? { model: own.model } : {}), ...(own.effort ? { effort: own.effort } : {}) } } : {}) },
            };
        }),
        ...cards.map((card): ModelRow => ({
            id: card.id,
            label: card.label,
            icon: 'bot',
            groups: agentGroups,
            fallback: card.defaults?.model
                ? { value: { model: card.defaults.model, label: card.defaults.model.split('/').slice(1).join('/') || card.defaults.model, ...(card.defaults.effort ? { reasoning: card.defaults.effort } : {}) }, origin: t.projectsOriginAgent }
                : cloud?.default ? { value: cloud.default, origin: interpolate(t.projectsOriginPlace, { where: cloud.label }) } : null,
            sources: { ...(card.defaults ? { agent: { ...(card.defaults.model ? { model: card.defaults.model } : {}), ...(card.defaults.effort ? { effort: card.defaults.effort } : {}) } } : {}), ...(cloud?.default ? { place: levelOf(cloud.default)! } : {}), where: cloud?.label ?? t.cloudTitle },
        })),
    ];
    const rowOf = (id: string): AgentModelChoice => (id === CHAT ? models?.chat : models?.agents?.[id]) ?? {};
    const setRow = (id: string, value: ModelEffortValue) => setModels((before) => {
        const base = before ?? {};
        const { model: _model, effort: _effort, ...others } = id === CHAT ? base.chat ?? {} : base.agents?.[id] ?? {};
        const next: AgentModelChoice = { ...others, ...(value.model ? { model: value.model } : {}), ...(value.reasoning ? { effort: value.reasoning } : {}) };
        if (id === CHAT) return { ...base, chat: next };
        return { ...base, agents: { ...(base.agents ?? {}), [id]: next } };
    });

    // CR-087: under the short name of its server (as the Memory tab names it); as a value, its namespace only.
    const options = useMemo(() => {
        const places = new Map<string, { memory: AgenticoMemory; namespace: string }>();
        const add = (memoryId: string | undefined, namespace: string) => {
            const memory = memories.find((item) => item.id === memoryId);
            if (!memory) return;
            const key = placeKey({ memoryId: memory.id, namespace });
            if (!places.has(key)) places.set(key, { memory, namespace });
        };
        for (const item of namespaces) add(item.memory.id, item.namespace);
        add(place.memory.memoryId, place.memory.namespace);
        if (place.settings.memory) add(place.settings.memory.memoryId, place.settings.memory.namespace);
        for (const item of place.settings.reads ?? []) add(item.memoryId, item.namespace);
        const known: MemoryPlaceRef[] = [...places.values()].map((item) => ({ memoryId: item.memory.id, namespace: item.namespace }));
        return [...places.entries()].map(([key, item]) => {
            const label = memoryPlaceLabel({ memoryId: item.memory.id, namespace: item.namespace }, known, memories);
            return { label, value: key, group: memoryServerName(item.memory), selectedLabel: label };
        }).sort((a, b) => a.group.localeCompare(b.group) || a.label.localeCompare(b.label));
    }, [namespaces, memories, place]);

    const parseThresholds = (): number[] | string => {
        const out: number[] = [];
        for (const text of thresholds) {
            const value = Number(String(text).replace('%', '').replace(',', '.').trim());
            if (!Number.isFinite(value) || value <= 0 || value > 1000) return interpolate(t.budgetsInvalid, { field: t.projectsThresholdsTitle });
            out.push(value);
        }
        return [...new Set(out)].sort((a, b) => a - b);
    };

    const saveBudget = async (nextLimit: number | undefined, nextThresholds: number[]) => {
        if (!client || !view) return;
        const { projects: before = {}, projectThresholds: thresholdsBefore = {}, ...rest } = view.budgets;
        const { [place.key]: _limit, ...otherLimits } = before;
        const { [place.key]: _thresholds, ...otherThresholds } = thresholdsBefore;
        const projectsNext = nextLimit === undefined ? otherLimits : { ...otherLimits, [place.key]: nextLimit };
        const thresholdsNext = nextThresholds.length ? { ...otherThresholds, [place.key]: nextThresholds } : otherThresholds;
        const budgets: AgentBudgets = { ...rest, ...(Object.keys(projectsNext).length ? { projects: projectsNext } : {}), ...(Object.keys(thresholdsNext).length ? { projectThresholds: thresholdsNext } : {}) };
        await client.budgets.set(budgets);
    };

    const save = async () => {
        setError(null);
        const trimmed = limitText.trim();
        const amount = Number(trimmed.replace(',', '.'));
        if (trimmed && (!Number.isFinite(amount) || amount < 0)) {
            setError(interpolate(t.budgetsInvalid, { field: t.projectsBudget }));
            return;
        }
        const nextThresholds = parseThresholds();
        if (typeof nextThresholds === 'string') {
            setError(nextThresholds);
            return;
        }
        const defaultWrite = place.memory.memoryId ? placeKey(place.memory as MemoryPlace) : '';
        const settings: ProjectSettings = {
            ...(writeKey && writeKey !== defaultWrite ? { memory: placeOfKey(writeKey) } : {}),
            ...(reads.length ? { reads: reads.filter((key) => key !== writeKey).map(placeOfKey) } : {}),
        };
        try {
            if (backend.projects.settings) await backend.projects.settings(place.key, settings);
            if (client?.models && models) await client.models.set(place.key, models);
            const limitChanged = trimmed !== shownLimit;
            const thresholdsChanged = nextThresholds.join(',') !== ownThresholds.join(',');
            if (limitChanged || thresholdsChanged) await saveBudget(trimmed ? toUsd(amount, currency) : undefined, nextThresholds);
            onClose(true);
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
        }
    };

    const reset = async () => {
        try {
            if (backend.projects.settings) await backend.projects.settings(place.key, {});
            if (client?.models) await client.models.set(place.key, {});
            await saveBudget(undefined, []);
            onClose(true);
            return true;
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
            return false;
        }
    };

    const spent = view?.spend.projects[place.key] ?? 0;
    const draftLimit = (() => {
        const value = Number(limitText.trim().replace(',', '.'));
        return limitText.trim() && Number.isFinite(value) && value >= 0 ? toUsd(value, currency) : undefined;
    })();
    const pct = pctOf(spent, draftLimit);
    const defaultThresholds = view?.defaultThresholds ?? [80];

    return (
        <Modal
            title={name}
            header={<span className="font-mono text-sm text-muted-foreground">{place.key}</span>}
            position="right"
            size="xl"
            onClose={() => onClose(false)}
            footer={(
                <>
                    <LoadingButton variant="primary" label={t.settingsSave} disabled={!projectDirty} onClick={save} />
                    <ActionButton variant="link" label={t.cancelEdit} onClick={() => onClose(false)} />
                </>
            )}
        >
            <div className="flex flex-col gap-6">
                {error && <Alert variant="danger">{error}</Alert>}
                {/* #45: a runner without a default leaves the agents without a model of their own with none. */}
                {background?.read && !background.default && (
                    <Alert variant="warning">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                            <span>{interpolate(t.projectsPlaceNoDefault, { where: background.label })}</span>
                            {onOrganization && <ActionButton variant="link" icon="settings" label={t.projectsSetPlaceDefault} onClick={onOrganization} />}
                        </span>
                    </Alert>
                )}

                {models && (
                    <section className="flex flex-col gap-2" aria-label={t.projectsModelsTitle}>
                        <span className="flex items-center gap-1.5 text-sm font-medium"><Icon name="cpu" size={16} className="text-primary" />{t.projectsModelsTitle}</span>
                        <div className="rounded-lg border border-border bg-card">
                            {rows.map((row) => {
                                const own = rowOf(row.id);
                                const value: ModelEffortValue = { ...(own.model ? { model: own.model } : {}), ...(own.effort ? { reasoning: own.effort } : {}) };
                                const picked = Boolean(own.model || own.effort);
                                // #45: what the agent will use when the project chose no model — the model of the default; CR-070:
                                // with the effort resolved along the chain (the project, the agent, where it runs, else medium).
                                const resolved = resolveAgentModel({ project: { ...(own.model ? { model: own.model } : {}), ...(own.effort ? { effort: own.effort } : {}) }, ...(row.sources.agent ? { agent: row.sources.agent } : {}), ...(row.sources.organization ? { organization: row.sources.organization } : {}), ...(row.sources.place ? { place: row.sources.place } : {}) });
                                const fallbackLabel = row.fallback ? `${defaultLabelOf(row.fallback.value, row.groups, defaultNames)} · ${effortLabel(resolved.effort ?? DEFAULT_EFFORT)}` : t.projectsNoModel;
                                const noModel = !own.model && !row.fallback;
                                const sourceLabel = (source: ChatModelSource | undefined) => (source === 'project' ? t.projectsOriginProject : source === 'agent' ? t.projectsOriginAgent : source === 'organization' ? t.projectsOriginOrganization : source === 'place' ? interpolate(t.projectsOriginPlace, { where: row.sources.where }) : t.projectsEffortEnd);
                                // CR-070: where the effort comes from, when not from where the model does.
                                const effortFrom = resolved.from.effort && resolved.from.effort !== resolved.from.model ? ` · ${interpolate(t.projectsEffortFrom, { source: sourceLabel(resolved.from.effort) })}` : '';
                                return (
                                    <div key={row.id} className="flex items-center gap-3 border-t border-border px-3 py-2 first:border-t-0" data-model-row={row.id}>
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5 text-sm font-medium"><Icon name={row.icon} size={14} className="text-primary" />{row.label}</div>
                                            <div className="mt-0.5 text-xs text-muted-foreground">{own.model ? t.projectsOriginProject : row.fallback?.origin ?? t.connDefaultNone}{noModel ? '' : effortFrom}</div>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-1.5">
                                            {noModel && <Badge variant="warning">{t.projectsNoModel}</Badge>}
                                            <ModelEffortPicker
                                                groups={row.groups}
                                                value={value}
                                                onChange={(next) => setRow(row.id, next)}
                                                placeholder={fallbackLabel}
                                                {...(resolved.effort ? { effortResolved: resolved.effort } : {})}
                                                ariaLabel={row.label}
                                                position="end"
                                                labelOf={(model) => model.split('::')[1] ?? (model.includes('/') ? model.slice(model.indexOf('/') + 1) : undefined)}
                                            />
                                            {picked && <ActionButton variant="link" icon="rotate-ccw" ariaLabel={t.projectsUseDefault} title={t.projectsUseDefault} onClick={() => setRow(row.id, {})} />}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </section>
                )}

                <Form appearance="empty" showNotice={false} defaultValues={{ write: writeKey, reads, limit: limitText, thresholds }} onSubmit={() => false}>
                    <div className="flex flex-col gap-6">
                        <section className="flex flex-col gap-4">
                            <div className="flex flex-col gap-1">
                                <DropdownSelect
                                    name="write"
                                    label={<span className="inline-flex items-center gap-1.5"><Icon name="database" size={16} className="text-primary" />{t.projectsMemoryTitle}</span>}
                                    options={options}
                                    placeholder={place.memory.namespace}
                                    onChange={({ value }: { value?: unknown }) => setWriteKey(String(value ?? ''))}
                                />
                                <span className="text-xs text-muted-foreground">{t.projectsMemoryReadWrite}</span>
                            </div>
                            <Autocomplete
                                name="reads"
                                label={<span className="inline-flex items-center gap-1.5"><Icon name="book-open" size={16} className="text-primary" />{t.projectsReadsTitle}</span>}
                                options={options.filter((option) => option.value !== writeKey)}
                                placeholder={t.projectsReadsPlaceholder}
                                onChange={({ value }: { value?: unknown }) => setReads(Array.isArray(value) ? value.map(String) : [])}
                            />
                        </section>

                        <section className="flex flex-col gap-2">
                            <div className="max-w-[12rem]">
                                <Input
                                    name="limit"
                                    type="number"
                                    min={0}
                                    step={5}
                                    label={<span className="inline-flex items-center gap-1.5"><Icon name="wallet" size={16} className="text-primary" />{interpolate(t.projectsBudgetTitle, { code: currencyCode(currency) })}</span>}
                                    onChange={({ value }: { value?: unknown }) => setLimitText(value === undefined || value === null ? '' : String(value))}
                                />
                            </div>
                            <div className="flex items-baseline justify-between text-xs">
                                <span>{draftLimit === undefined ? interpolate(t.projectsBudgetSpentOnly, { spent: money(spent, locale, currency) }) : interpolate(t.projectsBudgetMonth, { spent: money(spent, locale, currency), limit: money(draftLimit, locale, currency) })}</span>
                                <span className="text-muted-foreground">{interpolate(t.projectsLaunches, { count: String(runs) })}</span>
                            </div>
                            {pct !== undefined && <Percentage value={Math.min(pct, 100)} appearance="bar" showText={false} variant={barVariant(pct)} />}
                            <p className="text-xs text-muted-foreground">{t.projectsBudgetCapHelp}</p>
                            <Autocomplete
                                name="thresholds"
                                label={t.projectsThresholdsTitle}
                                options={['50', '80', '90'].map((value) => ({ label: `${value}%`, value }))}
                                creatable
                                placeholder={interpolate(t.projectsThresholdsPlaceholder, { list: defaultThresholds.map((value) => `${value}%`).join(', ') })}
                                onChange={({ value }: { value?: unknown }) => setThresholds(Array.isArray(value) ? value.map(String) : [])}
                            />
                            <p className="text-xs text-muted-foreground">{interpolate(t.projectsThresholdsHelp, { list: defaultThresholds.map((value) => `${value}%`).join(', ') })}</p>
                        </section>
                    </div>
                </Form>

                <DangerZone actions={[{
                    title: t.projectsResetTitle,
                    description: t.projectsResetText,
                    label: t.projectsResetButton,
                    icon: 'rotate-ccw',
                    confirm: { message: interpolate(t.projectsResetConfirm, { name }) },
                    onConfirm: reset,
                }]} />
            </div>
        </Modal>
    );
}

/** CR-037: the currency of the organization: its code and how much of it a dollar is. */
function CurrencyEditor({ budgets, onSave, onClose }: { budgets: AgentBudgets; onSave: (budgets: AgentBudgets) => Promise<void>; onClose: () => void }) {
    const t = useAgenticoI18n();
    const [draft, setDraft] = useState({ code: budgets.currency?.code ?? 'USD', rate: String(budgets.currency?.perUsd ?? 1) });
    const currencyDirty = useDirty(draft);
    const [error, setError] = useState<string | null>(null);
    const save = async () => {
        const code = draft.code.trim().toUpperCase();
        const perUsd = Number(draft.rate.replace(',', '.'));
        if (!/^[A-Z]{3}$/.test(code) || !Number.isFinite(perUsd) || perUsd <= 0) {
            setError(t.currencyInvalid);
            return false;
        }
        const { currency: _currency, ...rest } = budgets;
        try {
            await onSave(code === 'USD' ? rest : { ...rest, currency: { code, perUsd } });
            onClose();
            return true;
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
            return false;
        }
    };
    return (
        <Modal title={t.currencyTitle} size="md" position="right" onClose={onClose} footer={<SaveFooter dirty={currencyDirty} onSave={save} onCancel={onClose} />}>
            {error && <Alert variant="danger">{error}</Alert>}
            <Form appearance="empty" showNotice={false} defaultValues={draft}>
                <div className="space-y-3">
                    <p className="text-sm text-muted-foreground">{t.currencyHelp}</p>
                    <Input name="code" label={t.currencyCode} placeholder="EUR" onChange={({ value }) => setDraft((d) => ({ ...d, code: String(value ?? '') }))} />
                    <Input name="rate" label={t.currencyRate} inputMode="decimal" placeholder="0.92" onChange={({ value }) => setDraft((d) => ({ ...d, rate: String(value ?? '') }))} />
                </div>
            </Form>
        </Modal>
    );
}
