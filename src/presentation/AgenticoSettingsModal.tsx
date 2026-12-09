// CR-022: the settings modal of Agentico: the settings the host lets the person change, and the connectors of the
// AI providers (the page of the framework, CR-134), subscriptions on a runner included when the host has them.
// CR-037 (architettura §6.2): the tabs in groups, vertical — on top Overview, Activity and To review; then the
// Workspace (Connections, Memory, Projects, Budgets and alerts, Chat) and the App (Subagents, Tools, Pages); the tabs
// of the host last. Each group and tab only to who can use it.
// CR-039 (the prototype, docs/agentico-ui.html): titled Agentico with the organization and the project under it, an icon
// for each tab and the number to review as a badge, a narrow menu split from the content by a line.
import React, { useEffect, useState } from 'react';
import { AIConnections, Badge, Form, Icon, LoadingButton, ActionButton, Modal, Select, Switch, Tab, TabGroup, TabItem, interpolate, useAIProviderRegistry, useFormController, useI18n, type AIReasoningLevel } from '@llmnative/react';
import { AgenticoPagesSettings, AgenticoSubagentsSettings, AgenticoToolsSettings } from './AgenticoRoutingSettings';
import { getSubagentRegistry } from '../domain/subagentRegistry';
import { useAgenticoI18n } from '../i18n';
import type { AgenticoSettings } from '../domain/settings';
import { useAgenticoSettings, type AgenticoPanelTab } from './AgenticoSettingsContext';
import { useAIModelCatalog } from './useAIModelCatalog';
import { AgenticoConnectionsTab, AgenticoMemoryTab, AgenticoProjectsTab, useAgenticoMe } from './AgenticoConnectionsSettings';
import { AgenticoActivityView, AgenticoOverview, AgenticoReviewQueue } from './AgenticoActivity';
import { AgenticoBudgets } from './AgenticoBudgets';
import { AgenticoProjectBudgets } from './AgenticoProjectBudgets';
import type { AgenticoCurrency } from './activityFormat';

const LEVELS: AIReasoningLevel[] = ['low', 'medium', 'high', 'max'];

/** Whether the modal has anything to show: a setting the person changes, the subagents, tools and pages (CR-023), or the connectors. */
export function useHasAgenticoSettings(): boolean {
    const { shown, connections, backend } = useAgenticoSettings();
    return shown.length > 0 || Boolean(connections) || Boolean(backend) || getSubagentRegistry().length > 0;
}

type Entry = { id: AgenticoPanelTab; label: string; node: React.ReactNode; count?: number };

/** CR-039: the icon of each tab, as in the prototype. */
const TAB_ICONS: Record<string, string> = {
    overview: 'layout-dashboard',
    activity: 'activity',
    reviews: 'inbox',
    connections: 'plug',
    memory: 'database',
    projects: 'folders',
    budgets: 'wallet',
    chats: 'message-square',
    subagents: 'bot',
    tools: 'wrench',
    pages: 'map',
};

export function AgenticoSettingsModal() {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const { settings, shown, connections, models: hostModels, tabs, backend, save, isOpen, close, tab: wanted } = useAgenticoSettings();
    const { me } = useAgenticoMe(isOpen ? backend : undefined);
    const form = useFormController();
    const registry = useAIProviderRegistry()?.registry ?? {};
    const { modelsByProvider } = useAIModelCatalog({ unfiltered: true });
    // The tab shown, and a turn that starts the tabs again on it when the panel moves there by itself (the tabs start
    // again on it too when they change, e.g. when who looks is known).
    const [active, setActive] = useState<AgenticoPanelTab | undefined>(wanted);
    const [turn, setTurn] = useState(0);
    const [reviewProject, setReviewProject] = useState<string | undefined>(undefined);
    // CR-037: the currency of the organization and the number to review, from the overview.
    const [currency, setCurrency] = useState<AgenticoCurrency | undefined>(undefined);
    const [toReview, setToReview] = useState(0);
    // An editor open on top: this modal is dimmed behind it (CR-023).
    const [stacked, setStacked] = useState(false);
    const client = backend?.activity;

    useEffect(() => {
        if (!isOpen) return;
        setActive(wanted);
        setTurn((value) => value + 1);
    }, [isOpen, wanted]);
    useEffect(() => {
        if (!isOpen || !client || !me) return undefined;
        let live = true;
        client.overview().then((overview) => {
            if (!live) return;
            setCurrency(overview.currency);
            setToReview(overview.review.open);
        }, () => undefined);
        return () => { live = false; };
    }, [isOpen, client, me]);
    if (!isOpen) return null;
    const hasAgents = getSubagentRegistry().length > 0;

    const providerIds = Object.keys(registry);
    const labelOf = (id: string) => registry[id]?.label ?? id;
    // CR-029: the models of the host when it gives them (providers on its server), else the AI catalog of the browser.
    const modelOptions = hostModels
        ? hostModels.map((model) => ({ label: model.group ? `${model.group} / ${model.label}` : model.label, value: model.value }))
        : Object.values(modelsByProvider).flat().map((model) => ({ label: `${model.providerLabel ?? model.provider} / ${model.model}`, value: model.id }));
    // CR-038: the same models for the models of a project, each with where it processes the data (the catalog says it).
    const projectModelOptions = hostModels
        ? hostModels.map((model) => ({ label: model.label, value: model.value, ...(model.group ? { group: model.group } : {}) }))
        : Object.values(modelsByProvider).flat().map((model) => ({ label: model.model, value: model.id, group: model.providerLabel ?? model.provider, outsideEu: model.dataRegion !== 'eu' }));
    const levels: Record<AIReasoningLevel, string> = { low: t.settingsReasoningLow, medium: t.settingsReasoningMedium, high: t.settingsReasoningHigh, max: t.settingsReasoningMax };
    const show = (key: keyof AgenticoSettings) => shown.includes(key);
    const defaults: Record<string, string> = {
        defaultModel: settings.defaultModel ?? '',
        reasoning: settings.reasoning ?? '',
        chatTitles: settings.chatTitles ? 'on' : '',
        threadEvents: settings.threadEvents ? 'on' : '',
        ...Object.fromEntries(providerIds.map((id) => [`provider_${id}`, !settings.providers || settings.providers.includes(id) ? 'on' : ''])),
    };
    const goTo = (id: AgenticoPanelTab) => {
        setActive(id);
        setTurn((value) => value + 1);
    };

    const chats = (
        <Form
            appearance="empty"
            controller={form}
            showNotice={false}
            defaultValues={defaults}
            onSave={async ({ record }) => {
                const value = (key: string) => String(record?.[key] ?? '');
                const allowed = providerIds.filter((id) => value(`provider_${id}`) === 'on');
                await save({
                    ...(show('defaultModel') ? { defaultModel: value('defaultModel') || undefined } : {}),
                    ...(show('reasoning') ? { reasoning: (value('reasoning') || undefined) as AIReasoningLevel | undefined } : {}),
                    ...(show('providers') ? { providers: allowed.length === providerIds.length ? undefined : allowed } : {}),
                    ...(show('chatTitles') ? { chatTitles: value('chatTitles') === 'on' } : {}),
                    ...(show('threadEvents') ? { threadEvents: value('threadEvents') === 'on' } : {}),
                });
                close();
                return undefined;
            }}
        >
            <div className="space-y-3">
                {show('defaultModel') && (
                    <Select
                        name="defaultModel"
                        label={t.settingsDefaultModel}
                        placeholderOption={{ label: t.settingsDefaultModelNone, value: '' }}
                        options={modelOptions}
                    />
                )}
                {show('reasoning') && (
                    <Select
                        name="reasoning"
                        label={t.settingsReasoning}
                        placeholderOption={{ label: t.settingsReasoningDefault, value: '' }}
                        options={LEVELS.map((level) => ({ label: levels[level], value: level }))}
                    />
                )}
                {show('providers') && providerIds.length > 0 && (
                    <fieldset className="space-y-1">
                        <legend className="text-sm font-medium">{t.settingsProviders}</legend>
                        {providerIds.map((id) => <Switch key={id} name={`provider_${id}`} label={labelOf(id)} />)}
                    </fieldset>
                )}
                {show('chatTitles') && <Switch name="chatTitles" label={t.settingsChatTitles} />}
                {show('threadEvents') && <Switch name="threadEvents" label={t.settingsThreadEvents} />}
            </div>
        </Form>
    );

    const member = me?.role === 'member';
    const top: Entry[] = backend && me && client ? [
        {
            id: 'overview',
            label: t.overviewTitle,
            node: <AgenticoOverview backend={backend} me={me} locale={locale} {...(currency ? { currency } : {})} onOpenReviews={(project) => { setReviewProject(project === '-' ? undefined : project); goTo('reviews'); }} {...(member ? {} : { onOpenProjects: () => goTo('projects') })} />,
        },
        { id: 'activity', label: member ? t.panelMyActivity : t.activityTitle, node: <AgenticoActivityView backend={backend} locale={locale} {...(me.projects ? { projects: me.projects } : {})} {...(currency ? { currency } : {})} /> },
        ...(member ? [] : [{
            id: 'reviews' as const,
            label: t.reviewsTitle,
            count: toReview,
            node: <AgenticoReviewQueue backend={backend} locale={locale} {...(reviewProject ? { project: reviewProject } : {})} onCount={(count) => { if (!reviewProject) setToReview(count); }} />,
        }]),
    ] : [];
    const workspace: Entry[] = [
        ...(backend && me ? [{ id: 'connections' as const, label: t.connectionsTab, node: <AgenticoConnectionsTab backend={backend} me={me} onStack={setStacked} {...(connections ? { cloud: connections } : {})} {...(shown.length > 0 ? { onOpenChats: () => goTo('chats') } : {})} /> }] : []),
        ...(backend && me && (me.administers?.memories ?? me.role === 'platform') ? [{ id: 'memory' as const, label: t.memoryTab, node: <AgenticoMemoryTab backend={backend} onStack={setStacked} /> }] : []),
        ...(backend && me && !member ? [{
            id: 'projects' as const,
            label: t.projectsTab,
            node: (
                <div className="space-y-6">
                    <AgenticoProjectsTab backend={backend} me={me} />
                    <AgenticoProjectBudgets backend={backend} me={me} locale={locale} onStack={setStacked} models={projectModelOptions} />
                </div>
            ),
        }] : []),
        ...(backend && me && client && !member ? [{
            id: 'budgets' as const,
            label: t.panelBudgets,
            node: <AgenticoBudgets backend={backend} locale={locale} agents={getSubagentRegistry().map((agent) => agent.id)} />,
        }] : []),
        ...(shown.length > 0 ? [{ id: 'chats' as const, label: t.settingsChats, node: chats }] : []),
        // Before the server of Agentico: the connectors of the host's AI providers.
        ...(connections && !backend ? [{ id: 'connections' as const, label: t.settingsConnectors, node: <AIConnections {...connections} /> }] : []),
    ];
    const app: Entry[] = hasAgents ? [
        { id: 'subagents', label: t.settingsSubagents, node: <AgenticoSubagentsSettings onStack={setStacked} /> },
        { id: 'tools', label: t.settingsTools, node: <AgenticoToolsSettings onStack={setStacked} /> },
        { id: 'pages', label: t.settingsPages, node: <AgenticoPagesSettings onStack={setStacked} /> },
    ] : [];
    // CR-024: the host's tabs, drawn by the host.
    const host: Entry[] = (tabs ?? []).map((extra) => ({ id: `host-${extra.id}` as const, label: extra.label, node: extra.render() }));
    const all = [...top, ...workspace, ...app, ...host];
    const found = active ? all.findIndex((entry) => entry.id === active) : -1;
    const index = found >= 0 ? found : 0;
    const item = (entry: Entry) => (
        <TabItem
            key={entry.id}
            label={(
                <span className="flex w-full min-w-0 items-center gap-2.5">
                    <Icon name={TAB_ICONS[entry.id] ?? 'puzzle'} size={16} className="shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                    {entry.count ? <Badge variant="info" className="shrink-0">{entry.count}</Badge> : null}
                </span>
            )}
        >
            {entry.node}
        </TabItem>
    );
    const workspaceLabel = me?.organization ? interpolate(t.panelWorkspaceOf, { name: me.organization }) : t.panelWorkspace;
    // CR-039: where the person works, under the title: the organization and the project (the name the app gives it).
    const projectName = me?.project ? me.projects?.find((project) => project.id === me.project)?.name ?? me.project : undefined;
    const context = me?.organization && projectName
        ? interpolate(t.panelContext, { organization: me.organization, project: projectName })
        : me?.organization ?? projectName;

    return (
        <Modal
            title={t.panelTitle}
            {...(context ? { header: context } : {})}
            position="right"
            size="2xl"
            stackedBehind={stacked}
            onClose={close}
            // CR-039: on a wide screen the body does not scroll: the menu stays, the tab scrolls on its own.
            bodyClassName="md:overflow-hidden"
            footer={(
                <>
                    {all[index]?.id === 'chats' && <LoadingButton variant="primary" label={t.settingsSave} onClick={(event) => form.save(event)} />}
                    <ActionButton variant="link" label={t.settingsClose} onClick={close} />
                </>
            )}
        >
            <Tab
                key={`${turn}:${all.map((entry) => entry.id).join(',')}`}
                layout="left"
                defaultIndex={index}
                onChange={(next) => setActive(all[next]?.id)}
                // CR-039: a narrow menu with a line on its right, the content without a box around it; on a wide screen
                // each scrolls on its own, as tall as the body (the menu stays where it is while the tab scrolls).
                wrapperClassName="h-full"
                className="h-full"
                menuClassName="md:w-56 md:gap-0.5 md:self-stretch md:overflow-y-auto md:border-r md:border-border/60 md:pr-3"
                contentClassName="min-w-0 rounded-none border-0 bg-transparent p-0 shadow-none md:self-stretch md:overflow-y-auto md:pl-1 md:pr-1"
            >
                {top.map(item)}
                {workspace.length > 0 && <TabGroup label={workspaceLabel}>{workspace.map(item)}</TabGroup>}
                {app.length > 0 && <TabGroup label={t.panelApp}>{app.map(item)}</TabGroup>}
                {host.map(item)}
            </Tab>
        </Modal>
    );
}
