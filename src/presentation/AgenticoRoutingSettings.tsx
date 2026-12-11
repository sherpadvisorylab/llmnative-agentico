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
    proxyFetch,
    useFormController,
} from '@llmnative/react';
import { SaveFooter, useDirty } from './saveState';
import { useEffortLabel } from './ModelEffortPicker';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import type { AgenticoAgentCard } from '../backend/agenticoBackend';
import { toJsonSchema } from '../domain/mcpTool';
import { schemaFields, type SchemaField } from '../domain/schemaFields';
import { renderToolCli } from '../domain/cli/renderToolCli';
import type { AgentTool } from '../domain/agentDefinition';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { findSubagentManifest, getSubagentRegistry } from '../domain/subagentRegistry';
import { createCrossAgentTools } from '../domain/crossAgentTools';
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

interface KnownSubagent { id: string; label: string; description: string; icon?: string; version?: string; onlyWhenAnchored?: boolean; crossAgentToolIds?: string[] }
interface Known {
    subagents: KnownSubagent[];
    tools: Array<Pick<AgentTool, 'name' | 'description' | 'inputSchema' | 'outputSchema' | 'effect'>>;
    toolNames: string[];
}

/** The subagents and the data-collection tools the host registers. The tools are only listed, never run. */
function useKnown(): Known {
    return useMemo(() => {
        const subagents = getSubagentRegistry().map((m) => ({ id: m.id, label: m.label, description: m.description, icon: m.icon, ...(m.version ? { version: m.version } : {}), onlyWhenAnchored: m.onlyWhenAnchored, crossAgentToolIds: m.crossAgentToolIds }));
        const tools = createCrossAgentTools({ attachmentsRef: undefined, collected: {}, proxyFetch }).map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema, outputSchema: tool.outputSchema, effect: tool.effect }));
        return { subagents, tools, toolNames: tools.map((tool) => tool.name) };
    }, []);
}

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

/** A tool name made readable: `read_sitemap` → "Read sitemap". The name itself stays in the editor title. */
export function toolLabel(name: string): string {
    const words = name.replace(/[_-]+/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The tools as one badge each. */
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

/** A field of the input or the output of a command, as its schema says it. */
/** The fields of a JSON Schema of an object, nested ones exploded (`fonts[].family`): see schemaFields. */
const fieldsOf = (schema: Record<string, unknown> | undefined): SchemaField[] => schemaFields(schema ?? {});

function FieldTable({ t, fields }: { t: AgenticoDict; fields: SchemaField[] }) {
    if (!fields.length) return <p className="text-xs text-muted-foreground">{t.subagentsNoFields}</p>;
    return (
        <Table
            columns={[
                { key: 'name', label: t.subagentsField },
                { key: 'type', label: t.subagentsType },
                { key: 'required', label: t.subagentsRequired },
                { key: 'note', label: t.subagentsNotes },
            ]}
            records={fields.map((field) => ({ _key: field.path }))}
            renderCell={(record, key) => {
                const field = fields.find((item) => item.path === record._key)!;
                // A nested field (an element of a list, a field of an object): its path, indented under its parent.
                const cut = field.depth ? Math.max(field.path.lastIndexOf('.'), field.path.lastIndexOf('[]') + 1, field.path.lastIndexOf('{}') + 1) + 1 : 0;
                switch (key) {
                    case 'name': return (
                        <span className="font-mono text-xs" style={{ paddingLeft: `${field.depth}rem` }}>
                            {cut > 0 && <span className="text-muted-foreground">{field.path.slice(0, cut)}</span>}{field.path.slice(cut)}
                        </span>
                    );
                    case 'type': return <span className="text-xs">{field.type}</span>;
                    case 'required': return <span className="text-xs">{field.required ? t.subagentsYes : t.subagentsNo}</span>;
                    case 'note': return <span className="text-xs text-muted-foreground">{field.description ?? ''}</span>;
                    default: return null;
                }
            }}
        />
    );
}

/**
 * A subagent (prototype `agentModal`): what it does, what it recommends, its commands with their input and output; then
 * its settings — where the chat offers it and the tools it uses (switches) — saved with Save, on only once something
 * changed; "Reset" goes back to the routing of the app.
 */
function SubagentModal({ t, subagent, card, routing, defaults: hostDefaults, modified, known, editable, onSave, onClose }: {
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
    onSave: (next: AgenticoRouting) => Promise<void>;
    onClose: () => void;
}) {
    const effortLabel = useEffortLabel();
    const manifest = findSubagentManifest(subagent.id);
    const entry = routing.subagents?.[subagent.id];
    const form = useFormController();
    // CR-050: where the chat offers it = the page rules that name it (FALLBACK_RULE_ID = "All other pages").
    const rules = [...(routing.pages ?? []).map((rule) => ({ id: rule.id, label: rule.label ?? rule.id, patterns: rule.patterns ?? [], off: !!rule.disabled })), { id: FALLBACK_RULE_ID, label: t.routingFallbackLabel, patterns: [] as string[], off: false }];
    const [offeredOn, setOfferedOn] = useState<string[]>(() => rulesOfferingSubagent(routing, subagent.id));
    const [tools, setTools] = useState<string[]>(() => entry?.tools ?? subagent.crossAgentToolIds ?? []);
    const [errors, setErrors] = useState<string[]>([]);
    const everywhereTools = Object.entries(routing.tools ?? {}).filter(([, e]) => e.everywhere).map(([name]) => name);
    const dirty = useDirty({ offeredOn: [...offeredOn].sort(), tools: [...tools].sort() });
    const formDefaults = useMemo(() => ({
        ...Object.fromEntries(rules.map((rule) => [`rule_${rule.id}`, offeredOn.includes(rule.id) ? 'on' : ''])),
        ...Object.fromEntries(known.tools.map((tool) => [`tool_${tool.name}`, tools.includes(tool.name) || everywhereTools.includes(tool.name) ? 'on' : ''])),
    // The form is filled once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), []);

    const save = async () => {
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

    const section = (title: React.ReactNode) => <h4 className="mt-2 text-sm font-semibold">{title}</h4>;
    const recommended = card?.defaults;
    return (
        <Modal
            title={subagent.label}
            header={<span className="text-sm text-muted-foreground">{manifest?.version ? interpolate(t.subagentsVersion, { version: manifest.version }) : t.subagentsColAgent}</span>}
            position="right"
            size="xl"
            onClose={onClose}
            footer={editable ? <SaveFooter dirty={dirty} onSave={save} onCancel={onClose} /> : <ActionButton variant="link" label={t.settingsClose} onClick={onClose} />}
        >
            <div className="flex flex-col gap-4">
                <p className="text-sm">{subagent.description}</p>
                {subagent.onlyWhenAnchored && <Alert variant="info">{interpolate(t.routingIssueAnchoredSubagent, { detail: subagent.label })}</Alert>}
                {recommended && (recommended.model || recommended.threshold !== undefined) && (
                    <section className="flex flex-col gap-2">
                        {section(t.subagentsRecommended)}
                        <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[6rem_minmax(0,1fr)]">
                            {recommended.model && <><dt className="text-muted-foreground">{t.subagentsModel}</dt><dd>{`${recommended.model} · ${effortLabel(recommended.effort)}`}</dd></>}
                            {recommended.threshold !== undefined && <><dt className="text-muted-foreground">{t.subagentsThreshold}</dt><dd>{String(recommended.threshold)} <span className="text-muted-foreground">· {t.subagentsThresholdHelp}</span></dd></>}
                        </dl>
                    </section>
                )}
                {(manifest?.commands ?? []).map((command) => (
                    <section key={command.name} className="flex flex-col gap-2" data-command={command.name}>
                        {section(<>{t.subagentsCommand} <span className="font-mono">{`/${subagent.id} ${command.name}`}</span></>)}
                        <p className="text-xs text-muted-foreground">{command.summary}</p>
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t.subagentsInput}</span>
                        <FieldTable t={t} fields={fieldsOf(toJsonSchema(command.inputSchema))} />
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{t.subagentsOutput}</span>
                        <FieldTable t={t} fields={fieldsOf(toJsonSchema(command.outputSchema))} />
                    </section>
                ))}
                <Form controller={form} appearance="empty" showNotice={false} defaultValues={formDefaults} onSubmit={() => false}>
                    <div className="flex flex-col gap-4">
                        {!subagent.onlyWhenAnchored && (
                            <section className="flex flex-col gap-2" aria-label={t.subagentsWhereTitle}>
                                {section(t.subagentsWhereTitle)}
                                <p className="text-xs text-muted-foreground">{t.subagentsWhereHelp}</p>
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
                            </section>
                        )}
                        <section className="flex flex-col gap-2" aria-label={t.subagentsToolsTitle}>
                            {section(t.subagentsToolsTitle)}
                            {known.tools.length === 0 && <p className="text-xs text-muted-foreground">{t.routingNoTools}</p>}
                            {known.tools.length > 0 && (
                                <div className="divide-y divide-border rounded-lg border border-border bg-card">
                                    {known.tools.map((tool) => {
                                        const always = everywhereTools.includes(tool.name);
                                        return (
                                            <div key={tool.name} className="flex items-center gap-3 px-4 py-2.5" data-tool={tool.name}>
                                                <div className="min-w-0 flex-1">
                                                    <div className="text-sm">{toolLabel(tool.name)} <code className="text-xs text-muted-foreground">{tool.name}</code></div>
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
                        </section>
                    </div>
                </Form>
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
}

function Nothing({ text }: { text: string }) {
    return <p className="text-sm text-muted-foreground">{text}</p>;
}

/**
 * The subagents of the app (prototype `agents`): one row each — what it is, what it recommends, where the chat offers
 * it, the tools it uses — and a click opens it.
 */
export function AgenticoSubagentsSettings({ onStack }: RoutingTabProps) {
    const { t, state, known, persist, notices } = useRoutingEditor();
    const effortLabel = useEffortLabel();
    const { backend } = useAgenticoSettings();
    const [cards, setCards] = useState<AgenticoAgentCard[]>([]);
    useEffect(() => {
        let live = true;
        backend?.activity?.cards?.().then((read) => { if (live) setCards(read); }, () => undefined);
        return () => { live = false; };
    }, [backend]);
    const [editing, setEditing] = useState<KnownSubagent | null>(null);
    const issues = useMemo(() => validateAgenticoRouting(state.routing, known), [state.routing, known]);
    const open = (subagent: KnownSubagent | null) => { setEditing(subagent); onStack?.(subagent !== null); };
    const whereOf = (subagent: KnownSubagent) => {
        if (subagent.onlyWhenAnchored) return t.routingOnlyAnchored;
        const labels = rulesOfferingSubagent(state.routing, subagent.id)
            .map((id) => (id === FALLBACK_RULE_ID ? t.routingFallbackLabel : state.pages.find((rule) => rule.id === id)?.label ?? id));
        return labels.length ? labels.join(', ') : t.routingNowhere;
    };

    return (
        <div className="space-y-4">
            {notices}
            <p className="text-sm text-muted-foreground">{t.subagentsIntro}</p>
            {known.subagents.length === 0 && <Nothing text={t.subagentsNone} />}
            {known.subagents.length > 0 && (
                <Table
                    columns={[
                        { key: 'agent', label: t.subagentsColAgent },
                        { key: 'model', label: t.subagentsColModel },
                        { key: 'where', label: t.subagentsColWhere },
                        { key: 'tools', label: t.subagentsColTools },
                        { key: 'open', label: '' },
                    ]}
                    records={known.subagents.map((subagent) => ({ _key: subagent.id }))}
                    onRowClick={(record) => open(known.subagents.find((item) => item.id === record._key) ?? null)}
                    renderCell={(record, key) => {
                        const subagent = known.subagents.find((item) => item.id === record._key)!;
                        const card = cards.find((item) => item.id === subagent.id);
                        const tools = subagentToolsOf(state.routing, subagent);
                        const problems = issues.filter((issue) => issue.where === 'subagent' && issue.key === subagent.id);
                        switch (key) {
                            case 'agent': return (
                                <div className="flex items-start gap-2.5" data-subagent={subagent.id}>
                                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary"><Icon name={subagent.icon || 'bot'} size={14} /></span>
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                            {subagent.label}
                                            {subagent.version && <span className="text-xs font-normal text-muted-foreground">v{subagent.version}</span>}
                                            {state.changes.subagents?.[subagent.id] && <Badge variant="warning">{t.routingModified}</Badge>}
                                        </div>
                                        <div className="line-clamp-1 text-xs text-muted-foreground">{subagent.description}</div>
                                        <Issues t={t} issues={problems} />
                                    </div>
                                </div>
                            );
                            case 'model': return <span className="text-xs">{card?.defaults?.model ? `${card.defaults.model} · ${effortLabel(card.defaults.effort)}` : '—'}</span>;
                            case 'where': return <span className="text-xs">{whereOf(subagent)}</span>;
                            case 'tools': return <span className="text-xs">{tools.length ? tools.map(toolLabel).join(', ') : <span className="text-muted-foreground">{t.routingNoTools}</span>}</span>;
                            case 'open': return <Icon name="chevron-right" size={16} className="text-muted-foreground" />;
                            default: return null;
                        }
                    }}
                />
            )}
            {editing && (
                <SubagentModal
                    t={t}
                    subagent={editing}
                    {...(cards.find((item) => item.id === editing.id) ? { card: cards.find((item) => item.id === editing.id)! } : {})}
                    routing={state.routing}
                    defaults={state.defaults}
                    modified={!!state.changes.subagents?.[editing.id] || rulesOfferingSubagent(state.routing, editing.id).join() !== rulesOfferingSubagent(state.defaults, editing.id).join()}
                    known={known}
                    editable={Boolean(state.save)}
                    onSave={persist}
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
function ToolModal({ t, tool, routing, known, editable, onSave, onClose }: {
    t: AgenticoDict;
    tool: KnownTool;
    routing: AgenticoRouting;
    known: Known;
    editable: boolean;
    onSave: (next: AgenticoRouting) => Promise<void>;
    onClose: () => void;
}) {
    const usersNow = known.subagents.filter((s) => (routing.subagents?.[s.id]?.tools ?? s.crossAgentToolIds ?? []).includes(tool.name)).map((s) => s.id);
    const [everywhere, setEverywhere] = useState(!!routing.tools?.[tool.name]?.everywhere);
    const [users, setUsers] = useState<string[]>(usersNow);
    const dirty = useDirty({ everywhere, users: [...users].sort() });
    const [errors, setErrors] = useState<string[]>([]);
    const formDefaults = useMemo(() => ({
        everywhere: everywhere ? 'true' : '',
        ...Object.fromEntries(known.subagents.map((s) => [`user_${s.id}`, usersNow.includes(s.id) ? 'on' : ''])),
        // The form is filled once.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }), []);

    const save = async () => {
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

    const section = (title: React.ReactNode) => <h4 className="mt-2 text-sm font-semibold">{title}</h4>;
    return (
        <Modal
            title={<span className="font-mono">{tool.name}</span>}
            header={<span className="text-sm text-muted-foreground">{t.toolsTool}</span>}
            position="right"
            size="xl"
            onClose={onClose}
            footer={editable ? <SaveFooter dirty={dirty} onSave={save} onCancel={onClose} /> : <ActionButton variant="link" label={t.settingsClose} onClick={onClose} />}
        >
            <div className="flex flex-col gap-4">
                <p className="whitespace-pre-line text-sm">{tool.description}</p>
                <span><EffectBadge t={t} effect={tool.effect} /></span>
                <section className="flex flex-col gap-2" data-section="params">
                    {section(t.toolsParams)}
                    <FieldTable t={t} fields={fieldsOf(toJsonSchema(tool.inputSchema))} />
                </section>
                <section className="flex flex-col gap-2" data-section="result">
                    {section(t.toolsResult)}
                    <FieldTable t={t} fields={fieldsOf(toJsonSchema(tool.outputSchema))} />
                </section>
                <Form appearance="empty" showNotice={false} defaultValues={formDefaults} onSubmit={() => false}>
                    <section className="flex flex-col gap-2" aria-label={t.toolsUsedBy}>
                        {section(t.toolsUsedBy)}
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
                    </section>
                </Form>
                <section className="flex flex-col gap-2" data-section="cli">
                    {section(t.toolsCli)}
                    <pre className="whitespace-pre-wrap break-words rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">{renderToolCli(tool)}</pre>
                </section>
                {errors.map((error, i) => <p key={i} className="text-sm text-destructive">{error}</p>)}
            </div>
        </Modal>
    );
}

function EffectBadge({ t, effect }: { t: AgenticoDict; effect: 'read' | 'write' }) {
    return <Badge variant={effect === 'write' ? 'warning' : 'light'}>{effect === 'write' ? t.toolsWrite : t.toolsRead}</Badge>;
}

/**
 * The tools of the app (prototype `tools`): searched by name and description, filtered by effect; one row each — the
 * tool, its effect, the subagents that use it — and a click opens it.
 */
export function AgenticoToolsSettings({ onStack }: RoutingTabProps) {
    const { t, state, known, persist, notices } = useRoutingEditor();
    const [query, setQuery] = useState('');
    const [effect, setEffect] = useState<'all' | 'read' | 'write'>('all');
    const [editing, setEditing] = useState<KnownTool | null>(null);
    const open = (tool: KnownTool | null) => { setEditing(tool); onStack?.(tool !== null); };
    const words = query.trim().toLowerCase();
    const shown = known.tools.filter((tool) => (effect === 'all' || tool.effect === effect) && (!words || `${tool.name} ${tool.description}`.toLowerCase().includes(words)));

    return (
        <div className="space-y-4">
            {notices}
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
            {known.tools.length === 0 && <Nothing text={t.toolsNone} />}
            {known.tools.length > 0 && shown.length === 0 && <Nothing text={t.toolsNoMatch} />}
            {shown.length > 0 && (
                <Table
                    columns={[
                        { key: 'tool', label: t.toolsTool },
                        { key: 'effect', label: t.toolsEffect },
                        { key: 'users', label: t.toolsUsedBy },
                        { key: 'open', label: '' },
                    ]}
                    records={shown.map((tool) => ({ _key: tool.name }))}
                    onRowClick={(record) => open(known.tools.find((tool) => tool.name === record._key) ?? null)}
                    renderCell={(record, key) => {
                        const tool = known.tools.find((item) => item.name === record._key)!;
                        const everywhere = !!state.routing.tools?.[tool.name]?.everywhere;
                        const users = known.subagents.filter((s) => subagentToolsOf(state.routing, s).includes(tool.name));
                        switch (key) {
                            case 'tool': return (
                                <div className="min-w-0" data-tool={tool.name}>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-mono text-sm font-medium">{tool.name}</span>
                                        {state.changes.tools?.[tool.name] && <Badge variant="warning">{t.routingModified}</Badge>}
                                    </div>
                                    <div className="line-clamp-1 text-xs text-muted-foreground">{tool.description}</div>
                                </div>
                            );
                            case 'effect': return <EffectBadge t={t} effect={tool.effect} />;
                            case 'users': return everywhere
                                ? <span className="text-xs text-muted-foreground">{t.routingAllSubagents}</span>
                                : <span className="text-xs">{users.length ? users.map((s) => s.label).join(', ') : <span className="text-muted-foreground">{t.routingNoSubagents}</span>}</span>;
                            case 'open': return <Icon name="chevron-right" size={16} className="text-muted-foreground" />;
                            default: return null;
                        }
                    }}
                />
            )}
            {editing && <ToolModal t={t} tool={editing} routing={state.routing} known={known} editable={Boolean(state.save)} onSave={persist} onClose={() => open(null)} />}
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
    const { t, state, known, persist, notices } = useRoutingEditor();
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
