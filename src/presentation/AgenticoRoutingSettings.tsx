// CR-023: the routing in the settings modal, in three tabs.
// - Subagents: a box per subagent (where it is offered, what it does, the tools it uses); a click
//   opens a modal on top to change its paths and its tools.
// - Tools: a box per data-collection tool (what it does, the subagents that use it, or all of them);
//   a click opens a modal to choose them.
// - Pages: the context the model gets per path and the subagents offered in chat there, an ordered list (the first
//   matching rule wins), then the final rule "All other pages" (CR-050).
// Changes go to the host store (route.store); without it, or read-only, the boxes are only shown.
import React, { useEffect, useMemo, useState } from 'react';
import {
    ActionButton,
    Alert,
    Autocomplete,
    Badge,
    DangerZone,
    Form,
    Icon,
    Modal,
    Repeat,
    String as TextInput,
    Switch,
    Table,
    TextArea,
    interpolate,
    useFormController,
} from '@llmnative/react';
import { SaveFooter, useDirty } from './saveState';
import { useEffortLabel } from './ModelEffortPicker';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import type { AgenticoAgentCard } from '../backend/agenticoBackend';
import { toJsonSchema } from '../domain/mcpTool';
import { FieldTable, fieldsOf } from './schemaFieldTable';
import { renderToolCli } from '../domain/cli/renderToolCli';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { findSubagentManifest } from '../domain/subagentRegistry';
import {
    FALLBACK_RULE_ID,
    offerSubagentOn,
    rulesOfferingSubagent,
    subagentToolsOf,
    validateAgenticoRouting,
    type AgenticoPageRule,
    type AgenticoPageRuleWithOrigin,
    type AgenticoRouting,
    type AgenticoRoutingIssue,
    type AgenticoRoutingIssueCode,
} from '../domain/routing';
import { useAgentico } from './AgenticoContext';
import { McpReachBadges, McpReachSection, useMcpAccess } from './AgenticoMcpSettings';
import type { McpAccessView } from '../domain/mcpAccess';

import { useKnown, type Known, type KnownSubagent } from './knownCatalog';
import { InstalledOn, PackageConfig, PackageModal, PackageSwitch, StateBadges, usePackageEditor, usePackages } from './AgenticoPackagesSection';
import { useModelNames } from './modelNames';
import { CommandSections, recommendedText, RecommendedSection, SheetSection, toolCount, ToolLines, ToolTitle } from './agentSheet';
import { activationKey, packageName, toolLabel, type PackagesState, type PackageView } from '../domain/runnerPackages';
import type { PackageInstalledOn } from '../domain/runnerInstalled';
import { chatPackageId } from '../domain/chatPackages';

const ISSUE_KEYS: Record<AgenticoRoutingIssueCode, keyof AgenticoDict> = {
    'invalid-pattern': 'routingIssueInvalidPattern',
    'missing-pattern': 'routingIssueMissingPattern',
    'duplicate-id': 'routingIssueDuplicateId',
    'missing-id': 'routingIssueMissingId',
    'unknown-subagent': 'routingIssueUnknownSubagent',
    'unknown-tool': 'routingIssueUnknownTool',
    'anchored-subagent': 'routingIssueAnchoredSubagent',
};

function issueText(t: AgenticoDict, issue: AgenticoRoutingIssue): string {
    return interpolate(t[ISSUE_KEYS[issue.code]], { detail: issue.detail ?? '' });
}

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

function Issues({ t, issues }: { t: AgenticoDict; issues: AgenticoRoutingIssue[] }) {
    return <>{issues.map((issue, i) => <p key={i} className={issue.level === 'error' ? 'text-xs text-destructive' : 'text-xs text-warning'}>{issueText(t, issue)}</p>)}</>;
}

/** State shared by the three tabs: what is kept, and the save of a new routing. */
function useRoutingEditor() {
    const t = useAgenticoI18n();
    const { route, routing: state } = useAgentico();
    const known = useKnown();
    const [saveError, setSaveError] = useState<string | null>(null);
    const persist = async (next: AgenticoRouting) => {
        if (!state.save) return;
        setSaveError(null);
        try {
            await state.save(next);
        } catch (error) {
            setSaveError(interpolate(t.routingSaveError, { error: errorOf(error) }));
            throw error;
        }
    };
    const notices = (
        <>
            {state.error && <Alert variant="warning">{interpolate(t.routingLoadError, { error: state.error })}</Alert>}
            {saveError && <Alert variant="danger" onClose={() => setSaveError(null)}>{saveError}</Alert>}
            {!state.save && state.path !== null && <p className="text-xs text-muted-foreground">{t.routingReadOnly}</p>}
            {state.path === null && <p className="text-xs text-muted-foreground">{t.routingNoRouting}</p>}
        </>
    );
    return { t, route, state, known, persist, notices };
}

// ── Subagents ───────────────────────────────────────────────────────────────────────────────────


/**
 * A subagent (prototype `agentModal`): what it does, what it recommends, its commands with their input and output; then
 * its settings — where the chat offers it and the tools it uses (switches) — saved with Save, on only once something
 * changed; "Reset" goes back to the routing of the app.
 */
function SubagentModal({ t, subagent, card, routing, defaults: hostDefaults, modified, known, editable, mcp, twin, packagesEditable, runnerTools, installedOn, onOpenRunner, onOpenTool, onPackages, onSave, onClose }: {
    t: AgenticoDict;
    subagent: KnownSubagent;
    /** Its card on the server of Agentico, when there is one (its recommended model and threshold). */
    card?: AgenticoAgentCard;
    routing: AgenticoRouting;
    /** The routing of the host in code, for "Reset". */
    defaults: AgenticoRouting;
    modified: boolean;
    known: Known;
    editable: boolean;
    /** CR-052: who reaches it through MCP (absent: no MCP page). */
    mcp?: McpAccessView;
    /** CR-076: the same agent as a package on the runner, when it is one too. */
    twin?: PackageView;
    packagesEditable: boolean;
    /** The tools its workflow gives it on the runner. */
    runnerTools: PackageView[];
    installedOn?: PackageInstalledOn[];
    onOpenRunner?: (id: string) => void;
    onOpenTool?: (name: string) => void;
    onPackages: (state?: PackagesState) => void;
    onSave: (next: AgenticoRouting) => Promise<void>;
    onClose: () => void;
}) {
    const manifest = findSubagentManifest(subagent.id);
    const entry = routing.subagents?.[subagent.id];
    const form = useFormController();
    // CR-050: where the chat offers it = the page rules that name it (FALLBACK_RULE_ID = "All other pages").
    const rules = [...(routing.pages ?? []).map((rule) => ({ id: rule.id, label: rule.label ?? rule.id, patterns: rule.patterns ?? [], off: !!rule.disabled })), { id: FALLBACK_RULE_ID, label: t.routingFallbackLabel, patterns: [] as string[], off: false }];
    const [offeredOn, setOfferedOn] = useState<string[]>(() => rulesOfferingSubagent(routing, subagent.id));
    const [tools, setTools] = useState<string[]>(() => entry?.tools ?? subagent.crossAgentToolIds ?? []);
    const [errors, setErrors] = useState<string[]>([]);
    const everywhereTools = Object.entries(routing.tools ?? {}).filter(([, e]) => e.everywhere).map(([name]) => name);
    const routed = useDirty({ offeredOn: [...offeredOn].sort(), tools: [...tools].sort() });
    // CR-076: an agent of the app is always on; one switched off before can be switched on again.
    const off = twin && twin.status === 'ready' && !twin.active ? twin : undefined;
    const editor = usePackageEditor(t, off);
    const dirty = routed || editor.dirty;
    const canSave = editable || (packagesEditable && !!off);
    const formDefaults = useMemo(() => ({
        ...Object.fromEntries(rules.map((rule) => [`rule_${rule.id}`, offeredOn.includes(rule.id) ? 'on' : ''])),
        ...Object.fromEntries(known.tools.map((tool) => [`tool_${tool.name}`, tools.includes(tool.name) || everywhereTools.includes(tool.name) ? 'on' : ''])),
    // The form is filled once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), []);

    const save = async (confirm = false) => {
        if (editor.dirty) {
            const saved = await editor.save(confirm);
            if (!saved) return;
            onPackages(saved.state);
        }
        if (!routed) { onClose(); return; }
        const next = offerSubagentOn({
            ...routing,
            subagents: { ...routing.subagents, [subagent.id]: { tools: tools.filter((name) => !everywhereTools.includes(name)) } },
        }, subagent.id, offeredOn);
        const problems = validateAgenticoRouting(next, { subagents: known.subagents, toolNames: known.toolNames })
            .filter((issue) => issue.where === 'subagent' && issue.key === subagent.id && issue.level === 'error');
        if (problems.length > 0) { setErrors(problems.map((issue) => issueText(t, issue))); return; }
        try {
            await onSave(next);
            onClose();
        } catch (error) {
            setErrors([interpolate(t.routingSaveError, { error: errorOf(error) })]);
        }
    };
    const restore = async () => {
        try {
            await onSave(offerSubagentOn(
                { ...routing, subagents: { ...routing.subagents, [subagent.id]: hostDefaults.subagents?.[subagent.id] ?? {} } },
                subagent.id,
                rulesOfferingSubagent(hostDefaults, subagent.id),
            ));
            onClose();
            return true;
        } catch (error) {
            setErrors([interpolate(t.routingSaveError, { error: errorOf(error) })]);
            return false;
        }
    };

    const recommended = card?.defaults?.model ? card.defaults : { ...subagent.defaults, ...card?.defaults };
    // Its sheet opens only when nothing here would be lost.
    const openTool = dirty ? undefined : onOpenTool;
    return (
        <Modal
            title={subagent.label}
            header={<span className="text-sm text-muted-foreground"><code>{subagent.id}</code> · {t.packagesOwn}{manifest?.version ? ` · ${interpolate(t.subagentsVersion, { version: manifest.version })}` : ''}</span>}
            position="right"
            size="xl"
            onClose={onClose}
            footer={canSave ? <SaveFooter dirty={dirty} onSave={() => save()} onCancel={onClose} /> : <ActionButton variant="link" label={t.settingsClose} onClick={onClose} />}
        >
            <div className="flex flex-col gap-4">
                <p className="whitespace-pre-line text-sm">{subagent.description}</p>
                {subagent.onlyWhenAnchored && <Alert variant="info">{interpolate(t.routingIssueAnchoredSubagent, { detail: subagent.label })}</Alert>}
                <PackageSwitch t={t} editor={editor} active={!off} disabled={!off || !packagesEditable} help={off ? t.packagesActiveHelp : t.agentsAlwaysActive} onConfirm={() => { void save(true); }} />
                <RecommendedSection t={t} defaults={recommended} />
                <Form controller={form} appearance="empty" showNotice={false} defaultValues={formDefaults} onSubmit={() => false}>
                    <div className="flex flex-col gap-4">
                        <SheetSection id="tools" label={t.subagentsToolsTitle} title={t.subagentsToolsTitle}>
                            {runnerTools.length > 0 && <ToolLines t={t} tools={runnerTools} {...(openTool ? { onOpenTool: openTool } : {})} />}
                            {known.tools.length === 0 && runnerTools.length === 0 && <p className="text-xs text-muted-foreground">{t.routingNoTools}</p>}
                            {known.tools.length > 0 && (
                                <div className="divide-y divide-border rounded-lg border border-border bg-card">
                                    {known.tools.map((tool) => {
                                        const always = everywhereTools.includes(tool.name);
                                        return (
                                            <div key={tool.name} className="flex items-center gap-3 px-4 py-2.5" data-tool={tool.name}>
                                                <div className="min-w-0 flex-1">
                                                    <div className="text-sm"><ToolTitle tool={{ name: tool.name, label: toolLabel(tool.name) }} {...(openTool ? { onOpenTool: openTool } : {})} t={t} /></div>
                                                    <div className="line-clamp-2 text-xs text-muted-foreground">{always ? t.subagentsToolEverywhere : tool.description}</div>
                                                </div>
                                                <Switch
                                                    name={`tool_${tool.name}`}
                                                    valueChecked="on"
                                                    ariaLabel={toolLabel(tool.name)}
                                                    disabled={!editable || always}
                                                    inheritWrapperClassName={false}
                                                    wrapperClassName="m-0"
                                                    onChange={({ value }) => setTools((all) => (value ? [...new Set([...all, tool.name])] : all.filter((name) => name !== tool.name)))}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </SheetSection>
                        {!subagent.onlyWhenAnchored && (
                            <SheetSection id="where" label={t.subagentsWhereTitle} title={t.subagentsWhereTitle} help={t.subagentsWhereHelp}>
                                <div className="divide-y divide-border rounded-lg border border-border bg-card">
                                    {rules.map((rule) => (
                                        <div key={rule.id} className="flex items-center gap-3 px-4 py-2.5" data-rule={rule.id}>
                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-1.5 text-sm">{rule.label}{rule.off && <Badge variant="dark">{t.routingRuleOff}</Badge>}</div>
                                                {rule.patterns.length
                                                    ? rule.patterns.map((pattern) => <div key={pattern} className="break-all font-mono text-xs text-muted-foreground">{pattern}</div>)
                                                    : <div className="text-xs text-muted-foreground">{t.routingFallbackHint}</div>}
                                            </div>
                                            <Switch
                                                name={`rule_${rule.id}`}
                                                valueChecked="on"
                                                ariaLabel={rule.label}
                                                disabled={!editable}
                                                inheritWrapperClassName={false}
                                                wrapperClassName="m-0"
                                                onChange={({ value }) => setOfferedOn((all) => (value ? [...new Set([...all, rule.id])] : all.filter((id) => id !== rule.id)))}
                                            />
                                        </div>
                                    ))}
                                </div>
                            </SheetSection>
                        )}
                    </div>
                </Form>
                <McpReachSection t={t} access={mcp} what="subagents" id={subagent.id} />
                {installedOn && <SheetSection id="installed" title={t.packagesInstalledOn}><InstalledOn t={t} on={installedOn} {...(onOpenRunner ? { onOpenRunner } : {})} /></SheetSection>}
                <CommandSections t={t} prefix={`/${subagent.id}`} commands={(manifest?.commands ?? []).map((command) => ({ name: command.name, summary: command.summary, inputSchema: toJsonSchema(command.inputSchema), outputSchema: toJsonSchema(command.outputSchema) }))} />
                {errors.map((error, i) => <p key={i} className="text-sm text-destructive">{error}</p>)}
                {editable && modified && (
                    <DangerZone actions={[{
                        title: t.subagentsRestoreTitle,
                        description: t.subagentsRestoreText,
                        label: t.routingRestore,
                        icon: 'rotate-ccw',
                        confirm: { message: interpolate(t.subagentsRestoreConfirm, { label: subagent.label }) },
                        onConfirm: restore,
                    }]} />
                )}
            </div>
        </Modal>
    );
}

/** Props of the three tabs: the editor open on top (the settings modal dims behind it). */
interface RoutingTabProps {
    onStack?: (open: boolean) => void;
    /** CR-075: opens the sheet of a runner, from where a package is installed. */
    onOpenRunner?: (id: string) => void;
    /** CR-076: opens the sheet of a tool, in its page. */
    onOpenTool?: (name: string) => void;
}

function Nothing({ text }: { text: string }) {
    return <p className="text-sm text-muted-foreground">{text}</p>;
}

/** A row of the page: a sub agent of the app, or an agent that is only a package on the runner; or both (`pkg`: its package). */
interface AgentRow {
    key: string;
    group: string;
    label: string;
    description: string;
    icon?: string;
    version?: string;
    subagent?: KnownSubagent;
    pkg?: PackageView;
    /** The tools its workflow gives it on the runner. */
    runnerTools: PackageView[];
    /** CR-079: the package of a workflow on GitHub issues that brings it (it is no package of its own): where it is installed. */
    carrier?: PackageView;
    /** CR-090: the orchestrator of its workflow (the first row of the group). */
    orchestrator?: true;
    /** CR-090: one of the agents of a workflow (worked in the background, on an item of the workflow). */
    inWorkflow?: true;
}

/** CR-076: the agents that only run the workflows the app declares (its engine's): not agents a person knows. */
function engineAgents(state: PackagesState | null): Set<string> {
    if (!state?.workflows) return new Set();
    const engines = new Set(state.workflows.map((workflow) => workflow.engine));
    // Before the organization has any workflow too: its agent is for workflows only (`chat: false`).
    const alone = new Set(state.packages.filter((pkg) => pkg.own && pkg.chat === false && !pkg.session).map((pkg) => pkg.name));
    return new Set(state.packages.filter((pkg) => pkg.kind === 'workflow' && pkg.own).flatMap((pkg) => (pkg.agents ?? []).filter((name) => engines.has(pkg.name) || alone.has(name))));
}

/**
 * All the sub agents, grouped (CR-090): each workflow of the app with its orchestrator first (by the name the workflow
 * gives it), then its agents; then the others of the app, each in its group (`SubagentManifest.group`, else the app's),
 * with the packages of the app that are no sub agent's; then those of each other app. A sub agent and the package that
 * does its work (`SubagentManifest.package`, else the one named as it) are one row.
 */
function agentRows(t: AgenticoDict, known: Known, state: PackagesState | null): AgentRow[] {
    const packages = state?.packages ?? [];
    const agents = packages.filter((pkg) => pkg.kind === 'agent');
    const hidden = engineAgents(state);
    const twins = new Set<string>();
    const keys = new Set<string>();
    const rowOf = (subagent: KnownSubagent, group: string, extra: Partial<AgentRow> = {}): AgentRow => {
        const wanted = subagent.package ?? packageName(subagent.id);
        // CR-093: `package` is its name in the app, or its identity `<group>/<name>`.
        const pkg = agents.find((item) => item.own && (item.name === wanted || item.name.slice(item.name.indexOf('/') + 1) === wanted));
        if (pkg) twins.add(pkg.name);
        // The same orchestrator for two workflows: a row in each.
        const key = keys.has(subagent.id) ? `${subagent.id}@${group}` : subagent.id;
        keys.add(key);
        const { carrier, ...rest } = extra;
        return { key, group, label: subagent.label, description: subagent.description, ...(subagent.icon ? { icon: subagent.icon } : {}), ...(subagent.version ? { version: subagent.version } : {}), subagent, ...(pkg ? { pkg } : {}), runnerTools: [], ...rest, ...(!pkg && carrier ? { carrier } : {}) };
    };
    const placed = new Set<string>();
    const rows = (state?.workflows ?? []).flatMap((workflow) => {
        const engine = packages.find((pkg) => pkg.kind === 'workflow' && pkg.name === workflow.engine);
        const names = new Set(agents.filter((pkg) => engine?.agents?.includes(pkg.name)).flatMap((pkg) => pkg.tools ?? []));
        const given = packages.filter((pkg) => pkg.kind === 'tool' && names.has(pkg.name));
        const lead = workflow.orchestrator ? known.subagents.find((item) => item.id === workflow.orchestrator!.id) : undefined;
        if (lead) placed.add(lead.id);
        const head = lead ? [rowOf(lead, workflow.name, { label: workflow.orchestrator!.label, orchestrator: true })] : [];
        return [...head, ...workflow.agents.flatMap((agent) => {
            const subagent = known.subagents.find((item) => item.id === agent.id);
            if (!subagent || placed.has(agent.id)) return [];
            placed.add(agent.id);
            // CR-079: one of a workflow on GitHub issues is in the package of the workflow.
            return [rowOf(subagent, workflow.name, { runnerTools: given, inWorkflow: true, ...(workflow.type && engine ? { carrier: engine } : {}) })];
        })];
    });
    const others = known.subagents.filter((item) => !placed.has(item.id)).map((item) => rowOf(item, item.group ?? t.agentsGroupApp));
    const alone = agents.filter((pkg) => !twins.has(pkg.name) && !hidden.has(pkg.name))
        .map((pkg): AgentRow => ({ key: pkg.name, group: pkg.own ? t.agentsGroupApp : interpolate(t.agentsGroupOther, { name: pkg.owner }), label: pkg.label, description: pkg.description, version: pkg.version, pkg, runnerTools: packages.filter((item) => item.kind === 'tool' && pkg.tools?.includes(item.name)) }));
    // The groups of the app in the order they first come, each whole.
    const mine = [...others, ...alone.filter((row) => row.pkg!.own)];
    const order = [...new Set(mine.map((row) => row.group))];
    rows.push(...order.flatMap((group) => mine.filter((row) => row.group === group)));
    rows.push(...alone.filter((row) => !row.pkg!.own).sort((a, b) => a.pkg!.name.localeCompare(b.pkg!.name)));
    return rows;
}

/** What the runner of the organization says of the packages, above and under a table. */
function PackagesNotices({ t, packages, shown }: { t: AgenticoDict; packages: ReturnType<typeof usePackages>; shown: boolean }) {
    return (
        <>
            {packages.error && <Alert variant="danger">{interpolate(t.packagesLoadError, { error: packages.error })}</Alert>}
            {packages.state && !packages.state.runner && <p className="text-xs text-muted-foreground">{t.packagesNoRunner}</p>}
            {shown && packages.installed && packages.installed.unread.length > 0 && <p className="text-xs text-muted-foreground">{interpolate(t.packagesInstalledUnread, { runners: packages.installed.unread.join(', ') })}</p>}
        </>
    );
}

/**
 * The sub agents (prototype `agents`; CR-076: one table, of the app and of the runner): one row each — what it is, what
 * it recommends, where the chat offers it, how many tools it uses — and a click opens its sheet.
 */
export function AgenticoSubagentsSettings({ onStack, onOpenRunner, onOpenTool }: RoutingTabProps) {
    const { t, state, known, persist, notices } = useRoutingEditor();
    const effortLabel = useEffortLabel();
    const { backend } = useAgenticoSettings();
    const [cards, setCards] = useState<AgenticoAgentCard[]>([]);
    const { access: mcp } = useMcpAccess();
    const packages = usePackages();
    useEffect(() => {
        let live = true;
        backend?.activity?.cards?.().then((read) => { if (live) setCards(read); }, () => undefined);
        return () => { live = false; };
    }, [backend]);
    const [editing, setEditing] = useState<string | null>(null);
    const issues = useMemo(() => validateAgenticoRouting(state.routing, known), [state.routing, known]);
    const open = (key: string | null) => { setEditing(key); onStack?.(key !== null); };
    const rows = agentRows(t, known, packages.state);
    // CR-071: the card of the server, else what the app recommends in the manifest. CR-100: by the name of its model.
    const recommendedOf = (row: AgentRow): { model?: string; effort?: string } | undefined => {
        const card = row.subagent && cards.find((item) => item.id === row.subagent!.id);
        return card?.defaults?.model ? card.defaults : row.subagent ? row.subagent.defaults : row.pkg?.defaults;
    };
    const modelNames = useModelNames(rows.map((row) => recommendedOf(row)?.model));
    const rulesOf = (id: string) => rulesOfferingSubagent(state.routing, id)
        .map((rule) => (rule === FALLBACK_RULE_ID ? t.routingFallbackLabel : state.pages.find((item) => item.id === rule)?.label ?? rule));
    // The sheet of a package keeps the long answer: the pages and rules the chat offers it on.
    const sheetWhereOf = (pkg: PackageView) => {
        if (pkg.session) return t.agentsWhereSessions;
        if (pkg.chat === false) return t.agentsWhereWorkflow;
        if (!pkg.active || pkg.status !== 'ready') return t.agentsWhereOff;
        return [t.agentsWhereMenu, ...rulesOf(chatPackageId(pkg.name))].join(', ');
    };
    // CR-090: how the agent is used, in a few words: in the chat (streaming with the person), in the background (a run
    // whose answer comes as an event), or both; the pages it is offered on are in its sheet.
    const useOf = ({ subagent, pkg, inWorkflow }: AgentRow) => {
        if (inWorkflow) return t.agentsUseBackground;
        if (subagent) return subagent.onlyWhenAnchored ? t.agentsUseOwnPage : rulesOf(subagent.id).length ? t.agentsUseChat : t.agentsUseNowhere;
        // CR-084: an agent of the sessions of the app: the chat its page opens.
        if (pkg!.session) return t.agentsUseOwnPage;
        if (pkg!.chat === false) return t.agentsUseBackground;
        if (!pkg!.active || pkg!.status !== 'ready') return t.agentsUseOff;
        return t.agentsUseBoth;
    };
    const installedOf = (pkg?: PackageView, carrier?: PackageView) => {
        if (!packages.installed) return undefined;
        if (pkg) return packages.installed.installed[activationKey('agent', pkg.name)] ?? [];
        return carrier ? packages.installed.installed[activationKey('workflow', carrier.name)] ?? [] : undefined;
    };
    const mcpId = ({ subagent, pkg }: AgentRow) => subagent?.id ?? pkg!.name.replace('/', '.');
    const current = rows.find((row) => row.key === editing);
    const saved = (next?: PackagesState) => { if (next) packages.setState(next); else void packages.reload(); };
    const links = { ...(onOpenRunner ? { onOpenRunner } : {}), ...(onOpenTool ? { onOpenTool } : {}), ...(mcp ? { mcp } : {}) };

    return (
        <div className="space-y-4">
            {notices}
            <p className="text-sm text-muted-foreground">{t.subagentsIntro}{packages.client ? ` ${t.packagesIntroAgents}` : ''}</p>
            {rows.length === 0 && <Nothing text={t.subagentsNone} />}
            {rows.length > 0 && (
                <Table
                    columns={[
                        { key: 'agent', label: t.subagentsColAgent },
                        ...(packages.client ? [{ key: 'owner', label: t.packagesColApp }] : []),
                        { key: 'model', label: t.subagentsColModel },
                        { key: 'where', label: t.subagentsColWhere, className: 'whitespace-nowrap' },
                        { key: 'tools', label: t.subagentsColTools },
                        ...(mcp ? [{ key: 'mcp', label: t.mcpOnMcp }] : []),
                        ...(packages.installed ? [{ key: 'installed', label: t.packagesInstalledOn }] : []),
                        ...(packages.client ? [{ key: 'active', label: t.agentsColActive }] : []),
                        { key: 'open', label: '' },
                    ]}
                    records={rows.map((row) => ({ _key: row.key, group: row.group }))}
                    {...(new Set(rows.map((row) => row.group)).size > 1 ? { groupBy: 'group' } : {})}
                    onRowClick={(record) => open(String(record._key))}
                    renderCell={(record, key) => {
                        const row = rows.find((item) => item.key === record._key)!;
                        const { subagent, pkg } = row;
                        switch (key) {
                            case 'agent': return (
                                <div className="flex items-start gap-2.5" {...(subagent ? { 'data-subagent': subagent.id } : { 'data-package': pkg!.name })}>
                                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><Icon name={row.icon || 'bot'} size={14} /></span>
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                            {row.label}
                                            {row.orchestrator && <Badge variant="light">{t.agentsOrchestrator}</Badge>}
                                            {row.version && <span className="text-xs font-normal text-muted-foreground">v{row.version}</span>}
                                            {subagent && state.changes.subagents?.[subagent.id] && <Badge variant="warning">{t.routingModified}</Badge>}
                                        </div>
                                        <div className="line-clamp-1 text-xs text-muted-foreground">{row.description}</div>
                                        {subagent && <Issues t={t} issues={issues.filter((issue) => issue.where === 'subagent' && issue.key === subagent.id)} />}
                                    </div>
                                </div>
                            );
                            case 'owner': return !pkg || pkg.own ? <Badge variant="light">{t.packagesOwn}</Badge> : <span className="font-mono text-xs">{pkg.owner}</span>;
                            case 'model': return <span className="text-xs">{recommendedText(recommendedOf(row), effortLabel, modelNames)}</span>;
                            case 'where': return <span className="whitespace-nowrap text-xs">{useOf(row)}</span>;
                            case 'mcp': return <McpReachBadges t={t} access={mcp} what="subagents" id={mcpId(row)} />;
                            case 'tools': return <span className="text-xs">{toolCount(t, subagent ? new Set([...subagentToolsOf(state.routing, subagent), ...row.runnerTools.map((tool) => tool.name)]).size : pkg!.tools?.length ?? 0)}</span>;
                            case 'installed': return installedOf(pkg, row.carrier) ? <InstalledOn t={t} on={installedOf(pkg, row.carrier)!} {...(onOpenRunner ? { onOpenRunner } : {})} /> : <span className="text-xs text-muted-foreground">—</span>;
                            // One of the app is always on, unless it was switched off before CR-076.
                            case 'active': return pkg && (!subagent || (pkg.status === 'ready' && !pkg.active)) ? <StateBadges t={t} pkg={pkg} /> : <Badge variant="success">{t.packagesActive}</Badge>;
                            case 'open': return <Icon name="chevron-right" size={16} className="text-muted-foreground" />;
                            default: return null;
                        }
                    }}
                />
            )}
            <PackagesNotices t={t} packages={packages} shown={rows.length > 0} />
            {current?.subagent && (
                <SubagentModal
                    t={t}
                    subagent={current.subagent}
                    {...(cards.find((item) => item.id === current.subagent!.id) ? { card: cards.find((item) => item.id === current.subagent!.id)! } : {})}
                    {...(current.pkg ? { twin: current.pkg } : {})}
                    {...(installedOf(current.pkg, current.carrier) ? { installedOn: installedOf(current.pkg, current.carrier)! } : {})}
                    packagesEditable={Boolean(packages.state?.editable)}
                    runnerTools={current.runnerTools}
                    onPackages={saved}
                    routing={state.routing}
                    defaults={state.defaults}
                    modified={!!state.changes.subagents?.[current.subagent.id] || rulesOfferingSubagent(state.routing, current.subagent.id).join() !== rulesOfferingSubagent(state.defaults, current.subagent.id).join()}
                    known={known}
                    editable={Boolean(state.save)}
                    {...links}
                    onSave={persist}
                    onClose={() => open(null)}
                />
            )}
            {current && !current.subagent && packages.state && (
                <PackageModal
                    t={t}
                    pkg={current.pkg!}
                    packages={packages.state.packages}
                    where={sheetWhereOf(current.pkg!)}
                    {...(installedOf(current.pkg) ? { installedOn: installedOf(current.pkg)! } : {})}
                    {...links}
                    editable={packages.state.editable && current.pkg!.status === 'ready'}
                    onSaved={saved}
                    onClose={() => open(null)}
                />
            )}
        </div>
    );
}

// ── Tools ───────────────────────────────────────────────────────────────────────────────────────

/** A tool of the app as the panel knows it: its contract as a CLI (CR-049). */
type KnownTool = Known['tools'][number];

/**
 * A tool (prototype `toolModal`): what it does and its effect, its parameters and its result from its schemas, its help
 * as a CLI; then its setting — the subagents that use it (all of them, or one switch each) — saved with Save, on only
 * once something changed.
 */
function ToolModal({ t, tool, twin, packagesEditable, installedOn, onOpenRunner, onPackages, routing, known, editable, mcp, onSave, onClose }: {
    t: AgenticoDict;
    tool: KnownTool;
    /** CR-076: the same tool as a package on the runner: its switch and its configuration are there. */
    twin?: PackageView;
    packagesEditable: boolean;
    installedOn?: PackageInstalledOn[];
    onOpenRunner?: (id: string) => void;
    onPackages: (state?: PackagesState) => void;
    routing: AgenticoRouting;
    known: Known;
    editable: boolean;
    mcp?: McpAccessView;
    onSave: (next: AgenticoRouting) => Promise<void>;
    onClose: () => void;
}) {
    const usersNow = known.subagents.filter((s) => (routing.subagents?.[s.id]?.tools ?? s.crossAgentToolIds ?? []).includes(tool.name)).map((s) => s.id);
    const [everywhere, setEverywhere] = useState(!!routing.tools?.[tool.name]?.everywhere);
    const [users, setUsers] = useState<string[]>(usersNow);
    const routed = useDirty({ everywhere, users: [...users].sort() });
    const editor = usePackageEditor(t, twin);
    const dirty = routed || editor.dirty;
    const [errors, setErrors] = useState<string[]>([]);
    const formDefaults = useMemo(() => ({
        everywhere: everywhere ? 'true' : '',
        ...Object.fromEntries(known.subagents.map((s) => [`user_${s.id}`, usersNow.includes(s.id) ? 'on' : ''])),
        // The form is filled once.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), []);

    const save = async (confirm = false) => {
        if (editor.dirty) {
            const saved = await editor.save(confirm);
            if (!saved) return;
            onPackages(saved.state);
        }
        if (!routed) { onClose(); return; }
        // The relation is kept on the subagent side: only the subagents whose use changes get an entry.
        const subagents = { ...routing.subagents };
        for (const s of known.subagents) {
            const own = routing.subagents?.[s.id]?.tools ?? s.crossAgentToolIds ?? [];
            const uses = users.includes(s.id);
            if (uses === own.includes(tool.name)) continue;
            subagents[s.id] = { ...routing.subagents?.[s.id], tools: uses ? [...own, tool.name] : own.filter((name) => name !== tool.name) };
        }
        // An explicit `false`, not a missing entry: the merge would bring a default "everywhere" back.
        const tools = { ...routing.tools, [tool.name]: { everywhere } };
        try {
            await onSave({ ...routing, subagents, tools });
            onClose();
        } catch (error) {
            setErrors([interpolate(t.routingSaveError, { error: errorOf(error) })]);
        }
    };

    return (
        <Modal
            title={toolLabel(tool.name)}
            header={<span className="text-sm text-muted-foreground"><code>{tool.name}</code> · {t.packagesOwn}</span>}
            position="right"
            size="xl"
            onClose={onClose}
            footer={editable || (twin && packagesEditable) ? <SaveFooter dirty={dirty} onSave={() => save()} onCancel={onClose} /> : <ActionButton variant="link" label={t.settingsClose} onClick={onClose} />}
        >
            <div className="flex flex-col gap-4">
                <p className="whitespace-pre-line text-sm">{tool.description}</p>
                <span><EffectBadge t={t} effect={tool.effect} /></span>
                {twin?.status === 'ready' && <PackageSwitch t={t} editor={editor} active={twin.active} disabled={!packagesEditable} help={t.packagesActiveHelp} onConfirm={() => { void save(true); }} />}
                <Form appearance="empty" showNotice={false} defaultValues={formDefaults} onSubmit={() => false}>
                    <SheetSection id="users" label={t.toolsUsedBy} title={t.toolsUsedBy}>
                        <Switch name="everywhere" label={t.routingFieldAllSubagents} valueChecked="true" disabled={!editable} onChange={({ value }) => setEverywhere(Boolean(value))} />
                        {!everywhere && (
                            <div className="divide-y divide-border rounded-lg border border-border bg-card">
                                {known.subagents.map((s) => (
                                    <div key={s.id} className="flex items-center gap-3 px-4 py-2.5" data-user={s.id}>
                                        <Icon name={s.icon || 'bot'} size={16} className="shrink-0 text-primary" />
                                        <span className="min-w-0 flex-1 text-sm">{s.label}</span>
                                        <Switch
                                            name={`user_${s.id}`}
                                            valueChecked="on"
                                            ariaLabel={s.label}
                                            disabled={!editable}
                                            inheritWrapperClassName={false}
                                            wrapperClassName="m-0"
                                            onChange={({ value }) => setUsers((all) => (value ? [...new Set([...all, s.id])] : all.filter((id) => id !== s.id)))}
                                        />
                                    </div>
                                ))}
                            </div>
                        )}
                    </SheetSection>
                </Form>
                <McpReachSection t={t} access={mcp} what="tools" id={tool.name} />
                {installedOn && <SheetSection id="installed" title={t.packagesInstalledOn}><InstalledOn t={t} on={installedOn} {...(onOpenRunner ? { onOpenRunner } : {})} /></SheetSection>}
                {twin && <PackageConfig t={t} editor={editor} pkg={twin} editable={packagesEditable && twin.status === 'ready'} />}
                <SheetSection id="params" title={t.toolsParams}><FieldTable t={t} fields={fieldsOf(toJsonSchema(tool.inputSchema))} /></SheetSection>
                <SheetSection id="result" title={t.toolsResult}><FieldTable t={t} fields={fieldsOf(toJsonSchema(tool.outputSchema))} /></SheetSection>
                <SheetSection id="cli" title={t.toolsCli}>
                    <pre className="whitespace-pre-wrap break-words rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">{renderToolCli(tool)}</pre>
                </SheetSection>
                {errors.map((error, i) => <p key={i} className="text-sm text-destructive">{error}</p>)}
            </div>
        </Modal>
    );
}

function EffectBadge({ t, effect }: { t: AgenticoDict; effect: 'read' | 'write' }) {
    return <Badge variant={effect === 'write' ? 'warning' : 'light'}>{effect === 'write' ? t.toolsWrite : t.toolsRead}</Badge>;
}

/** A row of the page: a tool of the app, or a package on the runner; or both (`pkg`: its package). */
interface ToolRow { key: string; label: string; description: string; effect: 'read' | 'write'; tool?: KnownTool; pkg?: PackageView }

function toolRows(known: Known, state: PackagesState | null): ToolRow[] {
    const packages = (state?.packages ?? []).filter((pkg) => pkg.kind === 'tool');
    const twins = new Set<string>();
    const own = known.tools.map((tool): ToolRow => {
        const pkg = packages.find((item) => item.own && item.name.slice(item.name.indexOf('/') + 1) === packageName(tool.name));
        if (pkg) twins.add(pkg.name);
        return { key: tool.name, label: toolLabel(tool.name), description: tool.description, effect: tool.effect, tool, ...(pkg ? { pkg } : {}) };
    });
    return [...own, ...packages.filter((pkg) => !twins.has(pkg.name)).map((pkg): ToolRow => ({ key: pkg.name, label: pkg.label, description: pkg.description, effect: pkg.writes ? 'write' : 'read', pkg }))];
}

/**
 * The tools (prototype `tools`; CR-076: one table, of the app and of the runner): searched by name and description,
 * filtered by effect; one row each — the tool, its effect, the sub agents that use it — and a click opens its sheet.
 */
export function AgenticoToolsSettings({ onStack, onOpenRunner, openTool, onToolOpened }: Omit<RoutingTabProps, 'onOpenTool'> & {
    /** CR-076: a tool to open at once (by its id), from the sheet of an agent. */
    openTool?: string;
    onToolOpened?: () => void;
}) {
    const { t, state, known, persist, notices } = useRoutingEditor();
    const { access: mcp } = useMcpAccess();
    const packages = usePackages();
    const [query, setQuery] = useState('');
    const [effect, setEffect] = useState<'all' | 'read' | 'write'>('all');
    const [editing, setEditing] = useState<string | null>(null);
    const open = (key: string | null) => { setEditing(key); onStack?.(key !== null); };
    const rows = toolRows(known, packages.state);
    const words = query.trim().toLowerCase();
    const shown = rows.filter((row) => (effect === 'all' || row.effect === effect) && (!words || `${row.key} ${row.label} ${row.description}`.toLowerCase().includes(words)));
    const wanted = openTool ? rows.find((row) => row.key === openTool || row.pkg?.name === openTool) : undefined;
    useEffect(() => {
        if (!wanted) return;
        open(wanted.key);
        onToolOpened?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wanted?.key]);
    const hidden = engineAgents(packages.state);
    const usersOf = ({ tool, pkg }: ToolRow): string[] => {
        const all = packages.state?.packages ?? [];
        const using = pkg ? all.filter((item) => item.kind === 'agent' && item.tools?.includes(pkg.name)) : [];
        // The agents of an engine are no agents a person knows: the workflows it runs are.
        const workflows = (packages.state?.workflows ?? []).filter((workflow) => all.find((item) => item.kind === 'workflow' && item.name === workflow.engine)?.agents?.some((name) => using.some((item) => item.name === name)));
        return [...new Set([
            ...(tool ? known.subagents.filter((item) => subagentToolsOf(state.routing, item).includes(tool.name)).map((item) => item.label) : []),
            ...using.filter((item) => !hidden.has(item.name)).map((item) => item.label),
            ...workflows.map((item) => item.name),
        ])];
    };
    const installedOf = (pkg?: PackageView) => (packages.installed && pkg ? packages.installed.installed[activationKey('tool', pkg.name)] ?? [] : undefined);
    const current = rows.find((row) => row.key === editing);
    const saved = (next?: PackagesState) => { if (next) packages.setState(next); else void packages.reload(); };
    const links = { ...(onOpenRunner ? { onOpenRunner } : {}), ...(mcp ? { mcp } : {}) };

    return (
        <div className="space-y-4">
            {notices}
            {packages.client && <p className="text-sm text-muted-foreground">{t.packagesIntroTools}</p>}
            <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[14rem] flex-1">
                    <Form appearance="empty" showNotice={false} defaultValues={{ query: '' }} onSubmit={() => false}>
                        {/* Without the margin of a field of a form: the search sits on the line of the filters. */}
                        <TextInput name="query" placeholder={t.toolsSearch} inheritWrapperClassName={false} wrapperClassName="m-0" onChange={({ value }) => setQuery(String(value ?? ''))} />
                    </Form>
                </div>
                {(['all', 'read', 'write'] as const).map((value) => (
                    <ActionButton
                        key={value}
                        label={{ all: t.toolsAll, read: t.toolsRead, write: t.toolsWrite }[value]}
                        variant={effect === value ? 'primary' : 'outline-secondary'}
                        onClick={() => setEffect(value)}
                    />
                ))}
            </div>
            {rows.length === 0 && <Nothing text={t.toolsNone} />}
            {rows.length > 0 && shown.length === 0 && <Nothing text={t.toolsNoMatch} />}
            {shown.length > 0 && (
                <Table
                    columns={[
                        { key: 'tool', label: t.toolsTool },
                        ...(packages.client ? [{ key: 'owner', label: t.packagesColApp }] : []),
                        { key: 'effect', label: t.toolsEffect },
                        { key: 'users', label: t.toolsUsedBy },
                        ...(mcp ? [{ key: 'mcp', label: t.mcpOnMcp }] : []),
                        ...(packages.installed ? [{ key: 'installed', label: t.packagesInstalledOn }] : []),
                        ...(packages.client ? [{ key: 'active', label: t.agentsColActive }] : []),
                        { key: 'open', label: '' },
                    ]}
                    records={shown.map((row) => ({ _key: row.key }))}
                    onRowClick={(record) => open(String(record._key))}
                    renderCell={(record, key) => {
                        const row = rows.find((item) => item.key === record._key)!;
                        const { tool, pkg } = row;
                        switch (key) {
                            case 'tool': return (
                                <div className="min-w-0" {...(tool ? { 'data-tool': tool.name } : { 'data-package': pkg!.name })}>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-sm font-medium">{row.label}</span>
                                        <code className="text-xs text-muted-foreground">{row.key}</code>
                                        {tool && state.changes.tools?.[tool.name] && <Badge variant="warning">{t.routingModified}</Badge>}
                                    </div>
                                    <div className="line-clamp-1 text-xs text-muted-foreground">{row.description}</div>
                                </div>
                            );
                            case 'owner': return !pkg || pkg.own ? <Badge variant="light">{t.packagesOwn}</Badge> : <span className="font-mono text-xs">{pkg.owner}</span>;
                            case 'effect': return <EffectBadge t={t} effect={row.effect} />;
                            case 'mcp': return <McpReachBadges t={t} access={mcp} what="tools" id={tool?.name ?? pkg!.name.replace('/', '.')} />;
                            case 'users': {
                                if (tool && state.routing.tools?.[tool.name]?.everywhere) return <span className="text-xs text-muted-foreground">{t.routingAllSubagents}</span>;
                                const users = usersOf(row);
                                return <span className="text-xs">{users.length ? users.join(', ') : <span className="text-muted-foreground">{t.routingNoSubagents}</span>}</span>;
                            }
                            case 'installed': return pkg ? <InstalledOn t={t} on={installedOf(pkg)!} {...(onOpenRunner ? { onOpenRunner } : {})} /> : <span className="text-xs text-muted-foreground">—</span>;
                            case 'active': return pkg && (!tool || pkg.status !== 'not-registered') ? <StateBadges t={t} pkg={pkg} /> : <Badge variant="success">{t.packagesActive}</Badge>;
                            case 'open': return <Icon name="chevron-right" size={16} className="text-muted-foreground" />;
                            default: return null;
                        }
                    }}
                />
            )}
            <PackagesNotices t={t} packages={packages} shown={shown.length > 0} />
            {current?.tool && (
                <ToolModal
                    t={t}
                    tool={current.tool}
                    {...(current.pkg ? { twin: current.pkg } : {})}
                    {...(installedOf(current.pkg) ? { installedOn: installedOf(current.pkg)! } : {})}
                    packagesEditable={Boolean(packages.state?.editable)}
                    onPackages={saved}
                    routing={state.routing}
                    known={known}
                    editable={Boolean(state.save)}
                    {...links}
                    onSave={persist}
                    onClose={() => open(null)}
                />
            )}
            {current && !current.tool && packages.state && (
                <PackageModal
                    t={t}
                    pkg={current.pkg!}
                    packages={packages.state.packages}
                    {...(installedOf(current.pkg) ? { installedOn: installedOf(current.pkg)! } : {})}
                    {...links}
                    editable={packages.state.editable && current.pkg!.status === 'ready'}
                    onSaved={saved}
                    onClose={() => open(null)}
                />
            )}
        </div>
    );
}

// ── Pages ───────────────────────────────────────────────────────────────────────────────────────

/** The editor of a page rule. `flags` is not shown (only `i` would matter, paths are lower case): kept as it is.
 * `active`: the switch on = the rule applies; a default rule is switched off instead of deleted. */
export type AgenticoPageRuleForm = { id: string; label: string; patterns: Array<{ pattern: string }>; flags: string; context: string; active: string; subagents: string[] };

function toForm(rule: AgenticoPageRule | null): AgenticoPageRuleForm {
    return {
        id: rule?.id ?? '',
        label: rule?.label ?? '',
        // CR-051: a row { pattern } each, for the Repeat of the framework (its field is named on the row).
        patterns: (rule?.patterns ?? ['^/']).map((pattern) => ({ pattern })),
        flags: rule?.flags ?? '',
        context: rule?.context ?? '',
        active: rule?.disabled ? '' : 'true',
        subagents: rule?.subagents ?? [],
    };
}

/** The page rule written in the editor; empty optional fields left out. */
export function pageRuleFromForm(record: Partial<Record<keyof AgenticoPageRuleForm, unknown>>): AgenticoPageRule {
    const text = (value: unknown) => String(value ?? '').trim();
    const label = text(record.label);
    const flags = text(record.flags);
    const context = text(record.context);
    const subagents = Array.isArray(record.subagents) ? [...new Set(record.subagents.map(String).filter(Boolean))] : [];
    const rows = Array.isArray(record.patterns) ? record.patterns as unknown[] : [];
    const patterns = [...new Set(rows.map((row) => text(row && typeof row === 'object' ? (row as { pattern?: unknown }).pattern : row)).filter(Boolean))];
    return {
        id: text(record.id),
        ...(label ? { label } : {}),
        patterns,
        ...(flags ? { flags } : {}),
        ...(context ? { context } : {}),
        ...(record.active ? {} : { disabled: true }),
        ...(subagents.length ? { subagents } : {}),
    };
}

/** The id of a new rule: its name made a slug, unique among `taken`. */
function newRuleId(label: string, taken: readonly string[]): string {
    const base = label.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'rule';
    let id = base;
    for (let n = 2; taken.includes(id) || id === FALLBACK_RULE_ID; n++) id = `${base}-${n}`;
    return id;
}

/** The subagents a rule offers in chat, one badge each; light when turned off in Chat. */
function OfferedBadges({ t, ids, known, off }: { t: AgenticoDict; ids: readonly string[] | undefined; known: Known; off: readonly string[] }) {
    const list = (ids ?? []).map((id) => known.subagents.find((item) => item.id === id) ?? { id, label: id });
    if (list.length === 0) return <span className="text-xs text-muted-foreground">{t.routingNoneOffered}</span>;
    return (
        <div className="flex flex-wrap gap-1">
            {list.map((item) => off.includes(item.id)
                ? <Badge key={item.id} variant="light">{interpolate(t.routingAgentOffInChat, { label: item.label })}</Badge>
                : <Badge key={item.id} variant="primary">{item.label}</Badge>)}
        </div>
    );
}

/** What the page modal edits: a page rule (`index` in the list, `null` rule = a new one) or the final rule. */
type PageEditing = { kind: 'rule'; rule: AgenticoPageRuleWithOrigin | null; index: number } | { kind: 'fallback' };

/**
 * A page rule (prototype `pageModal`): its name, its path, the context for the model, the subagents offered in chat;
 * the final rule has only the last two. Save is on only once something changed. A rule added by people is deleted in the
 * danger zone, a changed default one restored there; a default one is switched off (the switch in the head).
 */
function PageModal({ t, editing, pages, routing, defaults, known, editable, onSave, onClose }: {
    t: AgenticoDict;
    editing: PageEditing;
    pages: AgenticoPageRule[];
    routing: AgenticoRouting;
    defaults: AgenticoRouting;
    known: Known;
    editable: boolean;
    onSave: (next: AgenticoRouting) => Promise<void>;
    onClose: () => void;
}) {
    const form = useFormController();
    const fallback = editing.kind === 'fallback';
    const rule = editing.kind === 'rule' ? editing.rule : null;
    const initial = useMemo(
        () => (fallback ? { ...toForm(null), patterns: [], context: routing.fallback?.context ?? '', subagents: routing.fallback?.subagents ?? [] } : toForm(rule)),
        // The form is filled once.
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [],
    );
    const [active, setActive] = useState(initial.active);
    const written = pageRuleFromForm({ ...initial, ...(form.record ?? {}), active } as Partial<Record<keyof AgenticoPageRuleForm, unknown>>);
    const dirty = useDirty(written);
    const [errors, setErrors] = useState<string[]>([]);
    const options = known.subagents.filter((item) => !item.onlyWhenAnchored).map((item) => ({ label: item.label, value: item.id }));

    const write = async (next: AgenticoRouting) => {
        try {
            await onSave(next);
            onClose();
            return true;
        } catch (error) {
            setErrors([interpolate(t.routingSaveError, { error: errorOf(error) })]);
            return false;
        }
    };
    const save = async () => {
        if (fallback) {
            await write({ ...routing, fallback: { ...(written.context ? { context: written.context } : {}), ...(written.subagents ? { subagents: written.subagents } : {}) } });
            return;
        }
        const id = rule ? rule.id : newRuleId(written.label ?? '', pages.map((item) => item.id));
        const edited = { ...written, id, ...(rule?.flags ? { flags: rule.flags } : {}) };
        // A new rule goes last: the first matching rule wins, so it does not take the paths of the ones already there.
        const position = rule ? editing.kind === 'rule' ? editing.index : 0 : pages.length;
        const nextPages = rule ? pages.map((item, i) => (i === position ? edited : item)) : [...pages, edited];
        const messages = validateAgenticoRouting({ pages: nextPages }, known)
            .filter((issue) => issue.where === 'page' && issue.index === position && issue.level === 'error')
            .map((issue) => issueText(t, issue));
        if (edited.patterns.length === 0 && !messages.length) messages.push(t.routingIssueMissingPattern);
        if (messages.length > 0) { setErrors(messages); return; }
        await write({ ...routing, pages: nextPages });
    };

    const danger = !editable || fallback || !rule ? [] : rule.origin === 'added'
        ? [{
            title: t.routingDeleteTitle,
            description: t.routingDeleteText,
            label: t.routingRemove,
            icon: 'trash-2',
            confirm: { message: interpolate(t.routingDeleteConfirm, { label: rule.label ?? rule.id }) },
            onConfirm: () => write({ ...routing, pages: pages.filter((item) => item.id !== rule.id) }),
        }]
        : rule.origin === 'modified' && rule.defaultRule
            ? [{
                title: t.routingRestoreRuleTitle,
                description: t.routingRestoreRuleText,
                label: t.routingRestore,
                icon: 'rotate-ccw',
                confirm: { message: interpolate(t.routingRestoreRuleConfirm, { label: rule.label ?? rule.id }) },
                onConfirm: () => write({ ...routing, pages: pages.map((item) => (item.id === rule.id ? rule.defaultRule! : item)) }),
            }]
            : [];
    const fallbackChanged = fallback && JSON.stringify(routing.fallback ?? {}) !== JSON.stringify(defaults.fallback ?? {});
    if (editable && fallbackChanged) {
        danger.push({
            title: t.routingRestoreRuleTitle,
            description: t.routingRestoreRuleText,
            label: t.routingRestore,
            icon: 'rotate-ccw',
            confirm: { message: interpolate(t.routingRestoreRuleConfirm, { label: t.routingFallbackLabel }) },
            onConfirm: () => write({ ...routing, fallback: defaults.fallback ?? {} }),
        });
    }

    const title = fallback ? t.routingFallbackLabel : rule ? rule.label ?? rule.id : t.routingNewRule;
    return (
        <Modal
            title={!fallback && rule && editable ? (
                <span className="flex items-center gap-3 [&_form]:m-0">
                    {/* Its own form: the head of the modal is outside the form of the rule. */}
                    <Form appearance="empty" showNotice={false} defaultValues={{ active: initial.active }}>
                        <Switch name="active" valueChecked="true" title={t.routingFieldActiveFeedback} ariaLabel={t.routingFieldActive} inheritWrapperClassName={false} wrapperClassName="m-0" onChange={({ value }) => setActive(value ? 'true' : '')} />
                    </Form>
                    <span>{title}</span>
                </span>
            ) : title}
            header={<span className="text-sm text-muted-foreground">{fallback ? t.routingFallbackSubtitle : t.routingRuleSubtitle}</span>}
            position="right"
            size="md"
            onClose={onClose}
            footer={editable ? <SaveFooter dirty={dirty} onSave={save} onCancel={onClose} /> : <ActionButton variant="link" label={t.settingsClose} onClick={onClose} />}
        >
            <div className="flex flex-col gap-4">
                {!active && <Alert variant="warning">{t.routingFieldActiveFeedback}</Alert>}
                <Form controller={form} appearance="empty" showNotice={false} defaultValues={initial} onSubmit={() => false}>
                    <div className="flex flex-col gap-3">
                        {fallback && <p className="text-sm text-muted-foreground">{t.routingFallbackText}</p>}
                        {!fallback && <TextInput name="label" label={t.routingFieldLabel} disabled={!editable} />}
                        {!fallback && (
                            <div className="flex flex-col gap-2" role="group" aria-label={t.routingFieldPatterns}>
                                <span className="text-sm font-medium">{t.routingFieldPatterns}</span>
                                <Repeat name="patterns" layout="inline" readOnly={!editable}>
                                    {({ index }) => <TextInput name={`patterns.${index}.pattern`} className="font-mono" placeholder="^/sites/(?<siteId>[^/]+)/pages/?$" />}
                                </Repeat>
                                <p className="text-xs text-muted-foreground">{t.routingFieldPatternFeedback}</p>
                            </div>
                        )}
                        <TextArea name="context" label={t.routingContext} feedback={t.routingFieldContextFeedback} minHeight={96} disabled={!editable} />
                        <Autocomplete
                            name="subagents"
                            label={t.routingFieldSubagents}
                            options={options}
                            placeholder={t.routingFieldSubagentsPlaceholder}
                            disabled={!editable}
                        />
                    </div>
                </Form>
                {errors.map((error, i) => <p key={i} className="text-sm text-destructive">{error}</p>)}
                {danger.length > 0 && <DangerZone actions={danger} />}
            </div>
        </Modal>
    );
}

/**
 * The page rules (prototype `pages`): a table in their order — drag a row to move it, the first matching rule wins — and
 * last the final rule "All other pages"; a click opens its modal.
 */
export function AgenticoPagesSettings({ onStack }: RoutingTabProps) {
    const { t, state, known: ownKnown, persist, notices } = useRoutingEditor();
    // CR-055: the Pages may offer the agents of other apps on the runner the organization switched on too.
    const known = useMemo(() => ({ ...ownKnown, subagents: [...ownKnown.subagents, ...ownKnown.packages] }), [ownKnown]);
    const { chatAgentsOff } = useAgentico();
    const pages = state.pages;
    const issues = useMemo(() => validateAgenticoRouting({ pages, ...(state.routing.fallback ? { fallback: state.routing.fallback } : {}) }, known), [pages, state.routing.fallback, known]);
    const [editing, setEditing] = useState<PageEditing | null>(null);
    const open = (next: PageEditing | null) => { setEditing(next); onStack?.(next !== null); };
    const plain = (): AgenticoPageRule[] => pages.map(({ origin: _origin, defaultRule: _defaultRule, ...rule }) => rule);
    const editable = Boolean(state.save);
    const off = chatAgentsOff ?? [];
    const fallback = state.routing.fallback;
    const fallbackIssues = issues.filter((issue) => issue.where === 'fallback');

    const fallbackRow = (
        <tr
            className="cursor-pointer border-t border-border hover:bg-muted/20"
            data-rule={FALLBACK_RULE_ID}
            tabIndex={0}
            onClick={() => open({ kind: 'fallback' })}
            onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open({ kind: 'fallback' }); } }}
        >
            {editable && <td className="px-3 py-2" />}
            <td className="px-3 py-2 align-top">
                <div className="text-sm font-medium">{t.routingFallbackLabel}</div>
                <div className="text-xs text-muted-foreground">{t.routingFallbackHint}</div>
                <Issues t={t} issues={fallbackIssues} />
            </td>
            <td className="px-3 py-2 align-top"><div className="line-clamp-2 text-xs text-muted-foreground">{fallback?.context ?? t.routingNoContext}</div></td>
            <td className="px-3 py-2 align-top"><OfferedBadges t={t} ids={fallback?.subagents} known={known} off={off} /></td>
            <td className="px-3 py-2 align-top"><Icon name="chevron-right" size={16} className="text-muted-foreground" /></td>
        </tr>
    );

    return (
        <div className="space-y-4">
            {notices}
            <div className="flex flex-wrap items-center gap-2">
                <h4 className="min-w-0 flex-1 text-sm font-semibold">{t.routingRulesTitle}</h4>
                {editable && <ActionButton icon="plus" label={t.routingAddRule} variant="outline-primary" onClick={() => open({ kind: 'rule', rule: null, index: pages.length })} />}
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">{t.routingPagesIntro}</p>
            <Table
                columns={[
                    { key: 'rule', label: t.routingColRule },
                    { key: 'context', label: t.routingColContext },
                    { key: 'subagents', label: t.routingColSubagents },
                    { key: 'open', label: '' },
                ]}
                records={pages.map((rule) => ({ _key: rule.id }))}
                onRowClick={(record) => {
                    const index = pages.findIndex((rule) => rule.id === record._key);
                    if (index >= 0) open({ kind: 'rule', rule: pages[index], index });
                }}
                {...(editable ? {
                    onReorder: (records: Array<Record<string, unknown>>) => {
                        const byId = new Map(plain().map((rule) => [rule.id, rule]));
                        const next = records.map((record) => byId.get(String(record._key))).filter((rule): rule is AgenticoPageRule => !!rule);
                        void persist({ ...state.routing, pages: next }).catch(() => undefined);
                    },
                } : {})}
                footer={fallbackRow}
                renderCell={(record, key) => {
                    const index = pages.findIndex((rule) => rule.id === record._key);
                    const rule = pages[index];
                    if (!rule) return null;
                    switch (key) {
                        case 'rule': return (
                            <div className="min-w-0" data-rule={rule.id}>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="tabular-nums text-xs text-muted-foreground">{index + 1}</span>
                                    <span className="text-sm font-medium">{rule.label ?? rule.id}</span>
                                    {rule.origin !== 'default' && <Badge variant={rule.origin === 'modified' ? 'warning' : 'info'}>{rule.origin === 'modified' ? t.routingOriginModified : t.routingOriginAdded}</Badge>}
                                    {rule.disabled && <Badge variant="dark">{t.routingRuleOff}</Badge>}
                                </div>
                                {(rule.patterns ?? []).map((pattern) => <code key={pattern} className="block break-all font-mono text-xs text-muted-foreground">{pattern}{rule.flags ? `  /${rule.flags}` : ''}</code>)}
                                <Issues t={t} issues={issues.filter((issue) => issue.where === 'page' && issue.index === index)} />
                            </div>
                        );
                        case 'context': return <div className="line-clamp-2 text-xs text-muted-foreground">{rule.context ?? t.routingNoContext}</div>;
                        case 'subagents': return <OfferedBadges t={t} ids={rule.subagents} known={known} off={off} />;
                        case 'open': return <Icon name="chevron-right" size={16} className="text-muted-foreground" />;
                        default: return null;
                    }
                }}
            />
            {editing && (
                <PageModal
                    t={t}
                    editing={editing}
                    pages={plain()}
                    routing={state.routing}
                    defaults={state.defaults}
                    known={known}
                    editable={editable}
                    onSave={persist}
                    onClose={() => open(null)}
                />
            )}
        </div>
    );
}
