// CR-022: the settings modal of Agentico: the settings the host lets the person change, and the connectors of the
// AI providers (the page of the framework, CR-134), subscriptions on a runner included when the host has them.
// CR-037 (architettura §6.2): the tabs in groups, vertical — on top Overview, Activity and To review; then the
// Workspace (Connections, Memory, Projects, Budgets and alerts, Chat) and the App (Subagents, Tools, Pages); the tabs
// of the host last. Each group and tab only to who can use it.
// CR-039 (the prototype, docs/agentico-ui.html): titled Agentico with the organization and the project under it, an icon
// for each tab and the number to review as a badge, a narrow menu split from the content by a line.
import React, { useEffect, useState } from 'react';
import { AIConnections, Badge, Icon, LoadingButton, ActionButton, Modal, Tab, TabGroup, TabItem, interpolate, useI18n } from '@llmnative/react';
import { AgenticoPagesSettings, AgenticoSubagentsSettings, AgenticoToolsSettings } from './AgenticoRoutingSettings';
import { AgenticoMcpSettings } from './AgenticoMcpSettings';
import { AgenticoWorkflowsSettings } from './AgenticoPackagesSection';
import { getSubagentRegistry } from '../domain/subagentRegistry';
import { useAgenticoI18n } from '../i18n';
import { useAgenticoSettings, type AgenticoPanelTab } from './AgenticoSettingsContext';
import { AgenticoConnectionsTab, AgenticoMemoryTab, useAgenticoMe } from './AgenticoConnectionsSettings';
import { AgenticoActivityView, AgenticoOverview, AgenticoReviewQueue } from './AgenticoActivity';
import { AgenticoGuidelinesTab, REVIEWER } from './AgenticoGuidelines';
import { AgenticoProjects } from './AgenticoProjects';
import { AgenticoChatsTab, type AgenticoChatsState } from './AgenticoChats';
import { AgenticoUpdatesMenu, useAgenticoUpdates } from './AgenticoUpdates';
import type { AgenticoCurrency } from './activityFormat';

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
    workflows: 'workflow',
    pages: 'map',
    mcp: 'network',
};

export function AgenticoSettingsModal() {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const { shown, connections, tabs, backend, isOpen, close, tab: wanted, target } = useAgenticoSettings();
    const { me } = useAgenticoMe(isOpen ? backend : undefined);
    // The tab shown, and a turn that starts the tabs again on it when the panel moves there by itself (the tabs start
    // again on it too when they change, e.g. when who looks is known).
    const [active, setActive] = useState<AgenticoPanelTab | undefined>(wanted);
    const [turn, setTurn] = useState(0);
    const [reviewProject, setReviewProject] = useState<string | undefined>(undefined);
    // CR-063: the agent the Guidelines open on (a proposal of the overview).
    const [guidelinesAgent, setGuidelinesAgent] = useState<string | undefined>(undefined);
    // CR-037: the currency of the organization and the number to review, from the overview.
    const [currency, setCurrency] = useState<AgenticoCurrency | undefined>(undefined);
    const [toReview, setToReview] = useState(0);
    // CR-072: the guidelines are a view of To review (they grow from the corrections made there), with the number of the
    // proposals to decide; only with agents of the server (the Reviewer aside), which they are for.
    const [guidelinesShown, setGuidelinesShown] = useState(false);
    const [proposals, setProposals] = useState(0);
    const [serverAgents, setServerAgents] = useState(0);
    // An editor open on top: this modal is dimmed behind it (CR-023).
    const [stacked, setStacked] = useState(false);
    // The Chat tab says whether something changed and how to save it (the Save of the foot).
    const [chatsState, setChatsState] = useState<AgenticoChatsState | null>(null);
    const client = backend?.activity;
    // CR-066: the updates available (the runners the person administers), in the header; the runner a row opens.
    const { updates, reload: reloadUpdates } = useAgenticoUpdates(isOpen ? backend : undefined, me);
    const [runnerToOpen, setRunnerToOpen] = useState<string | undefined>(undefined);
    const [toolToOpen, setToolToOpen] = useState<string | undefined>(undefined);
    const [workflowToOpen, setWorkflowToOpen] = useState<string | undefined>(undefined);

    useEffect(() => {
        if (!isOpen) return;
        // CR-072: `guidelines` (a link, `open('guidelines')`) is To review on its guidelines.
        setGuidelinesShown(wanted === 'guidelines');
        setActive(wanted === 'guidelines' ? 'reviews' : wanted);
        // CR-075: `#agentico/connections/<runner>` opens its sheet.
        if (wanted === 'connections' && target) setRunnerToOpen(target);
        // CR-082: `#agentico/workflows/<id>` opens the sheet of that workflow.
        if (wanted === 'workflows' && target) setWorkflowToOpen(target);
        setTurn((value) => value + 1);
    }, [isOpen, wanted, target]);
    useEffect(() => {
        if (!isOpen || !client || !me) return undefined;
        let live = true;
        client.overview().then((overview) => {
            if (!live) return;
            setCurrency(overview.currency);
            setToReview(overview.review.open);
            setProposals(overview.todo.filter((item) => item.kind === 'proposal').length);
        }, () => undefined);
        client.cards?.().then((cards) => { if (live) setServerAgents(cards.filter((card) => card.id !== REVIEWER).length); }, () => undefined);
        return () => { live = false; };
    }, [isOpen, client, me]);
    if (!isOpen) return null;
    const hasAgents = getSubagentRegistry().length > 0;

    const goTo = (id: AgenticoPanelTab) => {
        setActive(id);
        setTurn((value) => value + 1);
    };

    // CR-075: the sheet of a runner, from where a package is installed.
    const openRunner = (id: string) => {
        setStacked(false);
        setRunnerToOpen(id);
        goTo('connections');
    };

    // CR-076: the sheet of a tool, from the agent that uses it.
    const openTool = (name: string) => {
        setStacked(false);
        setToolToOpen(name);
        goTo('tools');
    };

    const chats = <AgenticoChatsTab me={me} onState={setChatsState} />;

    const member = me?.role === 'member';
    const top: Entry[] = backend && me && client ? [
        {
            id: 'overview',
            label: t.overviewTitle,
            node: <AgenticoOverview backend={backend} me={me} locale={locale} {...(currency ? { currency } : {})} onOpenReviews={(project) => { setReviewProject(project === '-' ? undefined : project); goTo('reviews'); }} {...(member ? {} : { onOpenProjects: () => goTo('projects'), onOpenGuidelines: (agent: string) => { setGuidelinesAgent(agent); setGuidelinesShown(true); goTo('reviews'); } })} />,
        },
        { id: 'activity', label: member ? t.panelMyActivity : t.activityTitle, node: <AgenticoActivityView backend={backend} locale={locale} {...(me.projects ? { projects: me.projects } : {})} {...(currency ? { currency } : {})} /> },
        // CR-072: To review only when something may fill it — the agents of the server, the runs on the runner that wait
        // for a person (the packages), or reviews already open.
        ...(member || !(serverAgents > 0 || backend.packages || toReview > 0) ? [] : [{
            id: 'reviews' as const,
            label: t.reviewsTitle,
            count: toReview,
            node: guidelinesShown && serverAgents > 0 ? (
                // CR-063: the guidelines of each agent and the proposals of the Reviewer to decide, back to the queue.
                <div className="space-y-3">
                    <ActionButton variant="link" icon="arrow-left" label={t.reviewsTitle} onClick={() => setGuidelinesShown(false)} />
                    <AgenticoGuidelinesTab backend={backend} {...(guidelinesAgent ? { agent: guidelinesAgent } : {})} {...(locale ? { locale } : {})} />
                </div>
            ) : (
                <AgenticoReviewQueue
                    backend={backend}
                    locale={locale}
                    {...(reviewProject ? { project: reviewProject } : {})}
                    onCount={(count) => { if (!reviewProject) setToReview(count); }}
                    {...(serverAgents > 0 ? {
                        actions: (
                            <ActionButton variant="secondary" icon="lightbulb" label={proposals ? interpolate(t.reviewsGuidelinesCount, { count: String(proposals) }) : t.guidelinesTitle} onClick={() => { setGuidelinesAgent(undefined); setGuidelinesShown(true); }} />
                        ),
                    } : {})}
                />
            ),
        }]),
    ] : [];
    const workspace: Entry[] = [
        ...(backend && me ? [{ id: 'connections' as const, label: t.connectionsTab, node: <AgenticoConnectionsTab backend={backend} me={me} onStack={setStacked} {...(connections ? { cloud: connections } : {})} {...(shown.length > 0 ? { onOpenChats: () => goTo('chats') } : {})} {...(runnerToOpen ? { openRunner: runnerToOpen } : {})} onRunnerOpened={() => setRunnerToOpen(undefined)} /> }] : []),
        ...(backend && me && (me.administers?.memories ?? me.role === 'platform') ? [{ id: 'memory' as const, label: t.memoryTab, node: <AgenticoMemoryTab backend={backend} onStack={setStacked} keyCopy={!!me.memoryKeyCopy} /> }] : []),
        ...(backend && me && !member ? [{
            id: 'projects' as const,
            label: t.projectsTab,
            // CR-047: the projects as the prototype (the Budgets page is gone: the budgets are of the projects).
            node: <AgenticoProjects backend={backend} me={me} {...(locale ? { locale } : {})} onStack={setStacked} />,
        }] : []),
        ...(shown.length > 0 || backend?.chatAgents ? [{ id: 'chats' as const, label: t.settingsChats, node: chats }] : []),
        // Before the server of Agentico: the connectors of the host's AI providers.
        ...(connections && !backend ? [{ id: 'connections' as const, label: t.settingsConnectors, node: <AIConnections {...connections} /> }] : []),
    ];
    const app: Entry[] = hasAgents ? [
        { id: 'subagents', label: t.settingsSubagents, node: <AgenticoSubagentsSettings onStack={setStacked} onOpenRunner={openRunner} onOpenTool={openTool} /> },
        { id: 'tools', label: t.settingsTools, node: <AgenticoToolsSettings onStack={setStacked} onOpenRunner={openRunner} {...(toolToOpen ? { openTool: toolToOpen } : {})} onToolOpened={() => setToolToOpen(undefined)} /> },
        // CR-057: the workflows of the app and of the runner (when the server of Agentico has the packages).
        ...(backend?.packages ? [{ id: 'workflows' as const, label: t.settingsWorkflows, node: <AgenticoWorkflowsSettings onStack={setStacked} onOpenRunner={openRunner} {...(workflowToOpen ? { openWorkflow: workflowToOpen } : {})} onWorkflowOpened={() => setWorkflowToOpen(undefined)} /> }] : []),
        { id: 'pages', label: t.settingsPages, node: <AgenticoPagesSettings onStack={setStacked} /> },
        // CR-052: the MCP server of the app and who reaches it.
        ...(backend?.mcpAccess ? [{ id: 'mcp' as const, label: t.settingsMcp, node: <AgenticoMcpSettings onStack={setStacked} /> }] : []),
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
    // CR-066: under the title, next to where the person works; nothing when there is no update.
    const updatesMenu = updates.length > 0 ? (
        <AgenticoUpdatesMenu
            updates={updates}
            onChanged={reloadUpdates}
            onOpen={(update) => {
                if (update.target.kind !== 'runner') return;
                setRunnerToOpen(update.target.id);
                goTo('connections');
            }}
        />
    ) : null;
    const header = updatesMenu
        ? <span className="flex flex-wrap items-center gap-x-3 gap-y-1">{context && <span>{context}</span>}{updatesMenu}</span>
        : context;

    return (
        <Modal
            title={t.panelTitle}
            {...(header ? { header } : {})}
            position="right"
            size="2xl"
            stackedBehind={stacked}
            onClose={close}
            // CR-039: on a wide screen the body does not scroll: the menu stays, the tab scrolls on its own. Important:
            // the CSS of the framework comes after the app's and has `.overflow-auto` (the body's base) in the same layer,
            // so a plain `md:overflow-hidden` loses to it and the body scrolls too (two scrollbars).
            bodyClassName="md:!overflow-hidden"
            footer={(
                <>
                    {all[index]?.id === 'chats' && chatsState && <LoadingButton variant="primary" label={t.settingsSave} disabled={!chatsState.dirty} onClick={() => chatsState.save()} />}
                    <ActionButton variant="link" label={t.settingsClose} onClick={close} />
                </>
            )}
        >
            <Tab
                key={`${turn}:${all.map((entry) => entry.id).join(',')}`}
                layout="left"
                defaultIndex={index}
                onChange={(next) => {
                    setActive(all[next]?.id);
                    // CR-072: back on To review, its queue again.
                    setGuidelinesShown(false);
                }}
                // CR-039: a narrow menu with a line on its right, the content without a box around it; on a wide screen
                // each scrolls on its own, as tall as the body (the menu stays where it is while the tab scrolls). The
                // tab scrolls in the pane of the framework (side layouts): its box does not, or there are two scrollbars. The
                // menu's scroll is important too: the framework's `md:overflow-visible` of the menu comes after it.
                wrapperClassName="h-full"
                className="h-full"
                menuClassName="md:w-56 md:gap-0.5 md:self-stretch md:!overflow-y-auto md:border-r md:border-border/60 md:pr-3"
                contentClassName="min-w-0 rounded-none border-0 bg-transparent p-0 shadow-none md:self-stretch md:pl-1 md:pr-1"
            >
                {top.map(item)}
                {workspace.length > 0 && <TabGroup label={workspaceLabel}>{workspace.map(item)}</TabGroup>}
                {app.length > 0 && <TabGroup label={t.panelApp}>{app.map(item)}</TabGroup>}
                {host.map(item)}
            </Tab>
        </Modal>
    );
}
