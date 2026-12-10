// CR-023: the routing in the settings modal, in three tabs.
// - Subagents: a box per subagent (where it is offered, what it does, the tools it uses); a click
//   opens a modal on top to change its paths and its tools.
// - Tools: a box per data-collection tool (what it does, the subagents that use it, or all of them);
//   a click opens a modal to choose them.
// - Pages: the context the model gets per path, an ordered list (the first matching rule wins).
// Changes go to the host store (route.store); without it, or read-only, the boxes are only shown.
import React, { useEffect, useMemo, useState } from 'react';
import {
    ActionButton,
    Alert,
    Badge,
    Card,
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
import { renderToolCli } from '../domain/cli/renderToolCli';
import type { AgentTool } from '../domain/agentDefinition';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { findSubagentManifest, getSubagentRegistry } from '../domain/subagentRegistry';
import { createCrossAgentTools } from '../domain/crossAgentTools';
import {
    matchAgenticoPage,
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

/** A box that opens its editor when the routing can be changed. */
function Box({ onOpen, children }: { onOpen: (() => void) | null; children: React.ReactNode }) {
    if (!onOpen) return <Card>{children}</Card>;
    return (
        <button type="button" className="block w-full rounded-lg text-left transition hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary" onClick={onOpen}>
            <Card>{children}</Card>
        </button>
    );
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

/** The editor modal on top of the settings modal: the settings one is dimmed behind it. */
function EditorModal({ title, titleBefore, onClose, onSave, onRestore, errors, children, dirty }: {
    title: string;
    /** Whether something changed: Save is on only then. */
    dirty: boolean;
    /** Shown left of the title, in the head of the modal (the switch "Active" of a page rule). */
    titleBefore?: React.ReactNode;
    onClose: () => void;
    onSave: () => Promise<void>;
    /** Present when what is edited differs from the default of the host. */
    onRestore?: (() => Promise<void>) | null;
    errors: string[];
    children: React.ReactNode;
}) {
    const t = useAgenticoI18n();
    const [saving, setSaving] = useState(false);
    const save = async () => {
        setSaving(true);
        try { await onSave(); } finally { setSaving(false); }
    };
    return (
        <Modal
            title={titleBefore ? <span className="flex items-center gap-3 [&_form]:m-0">{titleBefore}<span>{title}</span></span> : title}
            position="right"
            size="md"
            onClose={onClose}
            footer={(
                <>
                    {onRestore && <ActionButton variant="outline-secondary" icon="rotate-ccw" label={t.routingRestore} onClick={() => void onRestore()} disabled={saving} className="mr-auto" />}
                    <ActionButton variant="primary" label={t.routingSave} onClick={save} disabled={saving || !dirty} />
                    <ActionButton variant="link" label={t.routingCancel} onClick={onClose} />
                </>
            )}
        >
            <div className="space-y-4">
                {children}
                {errors.map((error, i) => <p key={i} className="text-sm text-destructive">{error}</p>)}
            </div>
        </Modal>
    );
}

// ── Subagents ───────────────────────────────────────────────────────────────────────────────────

/** A field of the input or the output of a command, as its schema says it. */
type SchemaField = { name: string; type: string; required: boolean; note?: string };

/** The fields of a JSON Schema of an object: name, type, required, description. */
function fieldsOf(schema: Record<string, unknown> | undefined): SchemaField[] {
    const properties = (schema?.properties ?? {}) as Record<string, Record<string, unknown>>;
    const required = Array.isArray(schema?.required) ? (schema!.required as string[]) : [];
    const typeOf = (property: Record<string, unknown>): string => {
        if (Array.isArray(property.enum)) return (property.enum as unknown[]).map(String).join(' | ');
        const type = Array.isArray(property.type) ? (property.type as string[]).filter((item) => item !== 'null').join(' | ') : String(property.type ?? (property.anyOf ? 'any' : 'object'));
        if (type === 'array') return `${typeOf((property.items ?? {}) as Record<string, unknown>)}[]`;
        return property.format ? `${type} (${String(property.format)})` : type;
    };
    return Object.entries(properties).map(([name, property]) => ({
        name,
        type: typeOf(property),
        required: required.includes(name),
        ...(typeof property.description === 'string' ? { note: property.description } : {}),
    }));
}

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
            records={fields.map((field) => ({ _key: field.name }))}
            renderCell={(record, key) => {
                const field = fields.find((item) => item.name === record._key)!;
                switch (key) {
                    case 'name': return <span className="font-mono text-xs">{field.name}</span>;
                    case 'type': return <span className="text-xs">{field.type}</span>;
                    case 'required': return <span className="text-xs">{field.required ? t.subagentsYes : t.subagentsNo}</span>;
                    case 'note': return <span className="text-xs text-muted-foreground">{field.note ?? ''}</span>;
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
    // The paths are rows of a Repeat of the framework, read from the record of the form.
    const form = useFormController();
    const [everywhere, setEverywhere] = useState(!entry?.paths);
    const [tools, setTools] = useState<string[]>(() => entry?.tools ?? subagent.crossAgentToolIds ?? []);
    const [errors, setErrors] = useState<string[]>([]);
    const everywhereTools = Object.entries(routing.tools ?? {}).filter(([, e]) => e.everywhere).map(([name]) => name);
    // Each row of the Repeat is a record { path } (its field is named on the row).
    const written = Array.isArray(form.record?.paths) ? (form.record!.paths as Array<{ path?: unknown } | null>) : (entry?.paths ?? []).map((path) => ({ path }));
    const paths = written.map((row) => String(row?.path ?? '').trim()).filter(Boolean);
    const dirty = useDirty({ everywhere, paths: everywhere ? [] : paths, tools: [...tools].sort() });
    const formDefaults = useMemo(() => ({
        everywhere: everywhere ? 'true' : '',
        paths: (entry?.paths ?? []).map((path) => ({ path })),
        ...Object.fromEntries(known.tools.map((tool) => [`tool_${tool.name}`, tools.includes(tool.name) || everywhereTools.includes(tool.name) ? 'on' : ''])),
    // The form is filled once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }), []);

    const save = async () => {
        const next: AgenticoRouting = {
            ...routing,
            subagents: { ...routing.subagents, [subagent.id]: { ...(everywhere ? {} : { paths }), tools: tools.filter((name) => !everywhereTools.includes(name)) } },
        };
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
            await onSave({ ...routing, subagents: { ...routing.subagents, [subagent.id]: hostDefaults.subagents?.[subagent.id] ?? {} } });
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
                <p className="max-w-prose text-sm">{subagent.description}</p>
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
                        <section className="flex flex-col gap-2" aria-label={t.subagentsWhereTitle}>
                            {section(t.subagentsWhereTitle)}
                            <Switch name="everywhere" label={t.routingFieldEverywhere} valueChecked="true" disabled={!editable} onChange={({ value }) => setEverywhere(Boolean(value))} />
                            {!everywhere && (
                                <div className="flex flex-col gap-2">
                                    <p className="text-xs text-muted-foreground">{t.routingFieldPathsFeedback}</p>
                                    {paths.length === 0 && <p className="text-xs text-muted-foreground">{t.routingNowhere}</p>}
                                    <Repeat name="paths" layout="inline" readOnly={!editable}>
                                        {({ index }) => <TextInput name={`paths.${index}.path`} className="font-mono" placeholder="^/sites/[^/]+/pages/[^/]+$" />}
                                    </Repeat>
                                </div>
                            )}
                        </section>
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
        const paths = state.routing.subagents?.[subagent.id]?.paths;
        if (!paths) return t.routingEverywhere;
        if (!paths.length) return t.routingNowhere;
        return interpolate(t.subagentsPaths, { n: String(paths.length) });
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
                    modified={!!state.changes.subagents?.[editing.id]}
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
                <p className="max-w-prose whitespace-pre-line text-sm">{tool.description}</p>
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
                    <pre className="overflow-x-auto rounded-md border border-border bg-muted/40 p-3 font-mono text-xs">{renderToolCli(tool)}</pre>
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
                        <TextInput name="query" placeholder={t.toolsSearch} onChange={({ value }) => setQuery(String(value ?? ''))} />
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
export type AgenticoPageRuleForm = { id: string; label: string; pattern: string; flags: string; context: string; active: string };

function toForm(rule: AgenticoPageRule | null): AgenticoPageRuleForm {
    return {
        id: rule?.id ?? '',
        label: rule?.label ?? '',
        pattern: rule?.pattern ?? '',
        flags: rule?.flags ?? '',
        context: rule?.context ?? '',
        active: rule?.disabled ? '' : 'true',
    };
}

/** The page rule written in the editor; empty optional fields left out. */
export function pageRuleFromForm(record: Partial<Record<keyof AgenticoPageRuleForm, unknown>>): AgenticoPageRule {
    const text = (value: unknown) => String(value ?? '').trim();
    const label = text(record.label);
    const flags = text(record.flags);
    const context = text(record.context);
    return {
        id: text(record.id),
        ...(label ? { label } : {}),
        pattern: text(record.pattern),
        ...(flags ? { flags } : {}),
        ...(context ? { context } : {}),
        ...(record.active ? {} : { disabled: true }),
    };
}

const ORIGIN_VARIANT = { default: 'secondary', modified: 'warning', added: 'info' } as const;

function PageEditor({ t, rule, index, pages, routing, known, onSave, onClose }: {
    t: AgenticoDict;
    /** null = a new rule, added first (the first matching rule wins). */
    rule: AgenticoPageRule | null;
    index: number;
    pages: AgenticoPageRule[];
    routing: AgenticoRouting;
    known: Known;
    onSave: (next: AgenticoRouting) => Promise<void>;
    onClose: () => void;
}) {
    const form = useFormController();
    const initial = useMemo(() => toForm(rule), [rule]);
    const [active, setActive] = useState(initial.active);
    // A new rule is to be written anyway; one there, only once something changed.
    const pageDirty = useDirty({ ...pageRuleFromForm({ ...initial, ...(form.record ?? {}) } as Partial<Record<keyof AgenticoPageRuleForm, unknown>>), active }) || !rule;
    const [errors, setErrors] = useState<string[]>([]);

    const save = async () => {
        const edited = pageRuleFromForm({ ...initial, ...(form.record ?? {}), active, ...(rule ? { id: rule.id } : {}) } as Partial<Record<keyof AgenticoPageRuleForm, unknown>>);
        const position = rule ? index : 0;
        const nextPages = rule ? pages.map((r, i) => (i === index ? edited : r)) : [edited, ...pages];
        const messages = validateAgenticoRouting({ pages: nextPages }, known)
            .filter((issue) => issue.where === 'page' && issue.index === position && issue.level === 'error')
            .map((issue) => issueText(t, issue));
        if (!edited.pattern) messages.push(interpolate(t.routingIssueInvalidPattern, { detail: t.routingPatternRequired }));
        if (messages.length > 0) { setErrors(messages); return; }
        try {
            await onSave({ ...routing, pages: nextPages });
            onClose();
        } catch (error) {
            setErrors([interpolate(t.routingSaveError, { error: errorOf(error) })]);
        }
    };

    return (
        <EditorModal
            title={rule ? interpolate(t.routingEditOf, { label: rule.label ?? rule.id }) : t.routingNewRule}
            titleBefore={(
                // Its own form: the head of the modal is outside the form of the rule.
                <Form appearance="empty" showNotice={false} defaultValues={{ active: initial.active }}>
                    <Switch name="active" valueChecked="true" title={t.routingFieldActiveFeedback} ariaLabel={t.routingFieldActive} inheritWrapperClassName={false} wrapperClassName="m-0" onChange={({ value }) => setActive(value ? 'true' : '')} />
                </Form>
            )}
            dirty={pageDirty}
            onClose={onClose}
            onSave={save}
            errors={errors}
        >
            {!active && <Alert variant="warning">{t.routingFieldActiveFeedback}</Alert>}
            <Form controller={form} appearance="empty" showNotice={false} defaultValues={initial}>
                <div className="space-y-3">
                    {!rule && <TextInput name="id" label={t.routingFieldId} feedback={t.routingFieldIdFeedback} required />}
                    <TextInput name="label" label={t.routingFieldLabel} />
                    <TextInput name="pattern" label={t.routingFieldPattern} feedback={t.routingFieldPatternFeedback} required />
                    <TextArea name="context" label={t.routingContext} feedback={t.routingFieldContextFeedback} minHeight={120} />
                </div>
            </Form>
        </EditorModal>
    );
}

export function AgenticoPagesSettings({ onStack }: RoutingTabProps) {
    const { t, state, known, persist, notices } = useRoutingEditor();
    const pages = state.pages;
    const issues = useMemo(() => validateAgenticoRouting({ pages }, known), [pages, known]);
    const [editing, setEditing] = useState<{ rule: AgenticoPageRuleWithOrigin | null; index: number } | null>(null);
    const open = (next: typeof editing) => { setEditing(next); onStack?.(next !== null); };
    const plain = (): AgenticoPageRule[] => pages.map(({ origin: _origin, defaultRule: _defaultRule, ...rule }) => rule);
    const write = (nextPages: AgenticoPageRule[]) => { void persist({ ...state.routing, pages: nextPages }).catch(() => undefined); };
    const move = (index: number, delta: -1 | 1) => {
        const next = plain();
        const [moved] = next.splice(index, 1);
        next.splice(index + delta, 0, moved);
        write(next);
    };
    const current = state.path !== null ? matchAgenticoPage(pages, state.path) : null;
    const matching = null as Set<string> | null;
    const filterMatch = null as ReturnType<typeof matchAgenticoPage> | null;
    const winnerIndex = -1;

    return (
        <div className="space-y-4">
            {notices}
            <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 text-xs text-muted-foreground">{t.routingPagesIntro}</p>
                {state.save && <ActionButton icon="plus" label={t.routingNewRule} variant="outline-secondary" onClick={() => open({ rule: null, index: 0 })} />}
            </div>
            {pages.map((rule, index) => {
                if (matching !== null && !matching.has(rule.id)) return null;
                const origin = { default: t.routingOriginDefault, modified: t.routingOriginModified, added: t.routingOriginAdded }[rule.origin];
                return (
                    <div key={rule.id} className="flex items-start gap-2">
                        <span className="mt-4 w-5 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{index + 1}</span>
                        <div className="min-w-0 flex-1">
                            <Box onOpen={state.save ? () => open({ rule, index }) : null}>
                                <div className="space-y-1.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-sm font-medium">{rule.label ?? rule.id}</span>
                                        <Badge variant={ORIGIN_VARIANT[rule.origin]}>{origin}</Badge>
                                        {rule.disabled && <Badge variant="dark">{t.routingRuleOff}</Badge>}
                                        {matching === null && current?.rule.id === rule.id && <Badge variant="success" className="ml-auto">{t.routingHereBadge}</Badge>}
                                        {matching !== null && (index === winnerIndex
                                            ? <Badge variant="success" className="ml-auto">{t.routingApplies}</Badge>
                                            : <Badge variant="secondary" className="ml-auto">{interpolate(t.routingOverridden, { n: String(winnerIndex + 1) })}</Badge>)}
                                    </div>
                                    <code className="block break-all rounded bg-muted px-2 py-1 text-xs">{rule.pattern}{rule.flags ? `  /${rule.flags}` : ''}</code>
                                    {rule.context && <p className="whitespace-pre-wrap text-xs text-muted-foreground">{index === winnerIndex && filterMatch?.context ? filterMatch.context : rule.context}</p>}
                                    <Issues t={t} issues={issues.filter((issue) => issue.index === index)} />
                                </div>
                            </Box>
                        </div>
                        {state.save && (
                            <div className="mt-2 flex shrink-0 flex-col">
                                <ActionButton icon="arrow-up" title={t.routingMoveUp} ariaLabel={t.routingMoveUp} variant="link" disabled={index === 0} onClick={() => move(index, -1)} />
                                <ActionButton icon="arrow-down" title={t.routingMoveDown} ariaLabel={t.routingMoveDown} variant="link" disabled={index === pages.length - 1} onClick={() => move(index, 1)} />
                                {rule.origin === 'modified' && <ActionButton icon="rotate-ccw" title={t.routingRestore} ariaLabel={t.routingRestore} variant="link" onClick={() => write(plain().map((r, i) => (i === index && rule.defaultRule ? rule.defaultRule : r)))} />}
                                {rule.origin === 'added' && <ActionButton icon="trash-2" title={t.routingRemove} ariaLabel={t.routingRemove} variant="link" onClick={() => write(plain().filter((_, i) => i !== index))} />}
                            </div>
                        )}
                    </div>
                );
            })}
            {editing && (
                <PageEditor
                    t={t}
                    rule={editing.rule}
                    index={editing.index}
                    pages={plain()}
                    routing={state.routing}
                    known={known}
                    onSave={persist}
                    onClose={() => open(null)}
                />
            )}
        </div>
    );
}
