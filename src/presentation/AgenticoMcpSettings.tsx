// CR-052: the page MCP (prototype `mcp`): the MCP server of the app — its address, what it exposes (CR-053: the agents
// and tools on the server, those the endpoint serves) — and who reaches it:
// the public access (anyone, without a key, only what reads), the chat of Agentico (internal) and the keys, each with
// its own set of subagents and tools. A key is shown once, when it is made; the platform (the admin of Agentico)
// changes the page, everyone else reads it.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActionButton,
    Alert,
    Badge,
    DangerZone,
    Form,
    Icon,
    Input,
    Modal,
    Select,
    Switch,
    Table,
    interpolate,
} from '@llmnative/react';
import { SaveFooter, useDirty } from './saveState';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { mcpKeyExpired, mcpReach, type McpAccessItems, type McpAccessView, type McpCatalog, type McpKeyView } from '../domain/mcpAccess';
import type { AgenticoMcpAccessClient } from '../backend/agenticoBackend';

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
const DAY_MS = 86_400_000;
const KINDS = ['runner', 'ide', 'app'] as const;
const KIND_ICONS: Record<string, string> = { runner: 'server', ide: 'code', app: 'app-window' };

/** The accesses of the MCP server as the server of Agentico keeps them; `reload` reads them again. */
export function useMcpAccess(): { client?: AgenticoMcpAccessClient; access?: McpAccessView; error?: string; reload: () => void } {
    const { backend } = useAgenticoSettings();
    const client = backend?.mcpAccess;
    const [access, setAccess] = useState<McpAccessView>();
    const [error, setError] = useState<string>();
    const [turn, setTurn] = useState(0);
    useEffect(() => {
        if (!client) return undefined;
        let live = true;
        client.get().then((read) => { if (live) { setAccess(read); setError(undefined); } }, (failure) => { if (live) setError(errorOf(failure)); });
        return () => { live = false; };
    }, [client, turn]);
    const reload = useCallback(() => setTurn((value) => value + 1), []);
    return { ...(client ? { client } : {}), ...(access ? { access } : {}), ...(error ? { error } : {}), reload };
}

const dateOf = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const whenOf = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function kindLabel(t: AgenticoDict, kind: string): string {
    if (kind === 'runner') return t.mcpKindRunner;
    if (kind === 'ide') return t.mcpKindIde;
    if (kind === 'app') return t.mcpKindApp;
    return kind;
}

/** "All subagents and tools", or how many of each. */
function scopeText(t: AgenticoDict, items: McpAccessItems, catalog: McpCatalog): string {
    const subagents = catalog.subagents.filter((item) => items.subagents.includes(item.id)).length;
    const tools = catalog.tools.filter((item) => items.tools.includes(item.id)).length;
    if (subagents === catalog.subagents.length && tools === catalog.tools.length && subagents + tools > 0) return t.mcpAllItems;
    return interpolate(t.mcpSomeItems, { subagents: String(subagents), tools: String(tools) });
}

async function copy(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}

export function CopyButton({ text, label, copiedLabel, variant = 'outline-secondary', iconOnly = false }: { text: string; label: string; copiedLabel: string; variant?: 'outline-secondary' | 'primary'; /** CR-082: the icon alone, the text as its tooltip and name. */ iconOnly?: boolean }) {
    const [copied, setCopied] = useState(false);
    const shown = copied ? copiedLabel : label;
    return <ActionButton icon={copied ? 'check' : 'copy'} variant={variant} {...(iconOnly ? { ariaLabel: shown, title: shown } : { label: shown })} onClick={async () => { setCopied(await copy(text)); }} />;
}

/**
 * The two lists of what an access opens (Subagents, Tools): a switch per row, and "All" in the header of each. With
 * `readersOnly` (the public access), those that write cannot be switched on.
 */
function AccessLists({ t, catalog, items, onChange, readersOnly = false, disabled = false }: {
    t: AgenticoDict;
    catalog: McpCatalog;
    items: McpAccessItems;
    onChange: (next: McpAccessItems) => void;
    readersOnly?: boolean;
    disabled?: boolean;
}) {
    // The switches of the framework keep their value in a form: an "All" redraws them from `items`.
    const [turn, setTurn] = useState(0);
    const group = (what: keyof McpAccessItems, title: string, list: McpCatalog['subagents']) => {
        const open = list.filter((item) => !(readersOnly && item.writes));
        const on = open.filter((item) => items[what].includes(item.id));
        const allOn = open.length > 0 && on.length === open.length;
        const set = (ids: string[]) => onChange({ ...items, [what]: ids });
        return (
            <div className="overflow-hidden rounded-lg border border-border bg-card" data-mcp-list={what}>
                <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/50 px-3 py-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {title} <span className="font-normal normal-case tracking-normal">· {interpolate(t.mcpListCount, { on: String(on.length), total: String(open.length) })}</span>
                    </span>
                    <span className="flex items-center gap-2 text-xs text-muted-foreground">
                        {t.mcpListAll}
                        <Switch
                            name={`all_${what}`}
                            valueChecked="on"
                            ariaLabel={interpolate(t.mcpListAllOf, { list: title })}
                            disabled={disabled || open.length === 0}
                            inheritWrapperClassName={false}
                            wrapperClassName="m-0"
                            onChange={({ value }) => { set(value ? open.map((item) => item.id) : []); setTurn((n) => n + 1); }}
                        />
                    </span>
                </div>
                <div className="max-h-64 divide-y divide-border overflow-auto">
                    {list.length === 0 && <p className="px-3 py-2 text-xs text-muted-foreground">{t.mcpListEmpty}</p>}
                    {list.map((item) => {
                        const locked = readersOnly && item.writes;
                        return (
                            <div key={item.id} className="flex items-center gap-3 px-3 py-2" data-mcp-item={item.id}>
                                <span className={`min-w-0 flex-1 text-sm ${what === 'tools' ? 'font-mono' : ''}`}>{item.label}</span>
                                {item.writes && <Badge variant="warning">{readersOnly ? t.mcpWritesNotPublic : t.mcpWrites}</Badge>}
                                <Switch
                                    name={`${what}_${item.id}`}
                                    valueChecked="on"
                                    ariaLabel={item.label}
                                    disabled={disabled || locked}
                                    inheritWrapperClassName={false}
                                    wrapperClassName="m-0"
                                    onChange={({ value }) => { set(value ? [...new Set([...items[what], item.id])] : items[what].filter((id) => id !== item.id)); setTurn((n) => n + 1); }}
                                />
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };
    const defaults = Object.fromEntries((['subagents', 'tools'] as const).flatMap((what) => {
        const list = catalog[what];
        const open = list.filter((item) => !(readersOnly && item.writes));
        return [
            [`all_${what}`, open.length > 0 && open.every((item) => items[what].includes(item.id)) ? 'on' : ''],
            ...list.map((item) => [`${what}_${item.id}`, !(readersOnly && item.writes) && items[what].includes(item.id) ? 'on' : '']),
        ];
    }));
    return (
        <Form key={turn} appearance="empty" showNotice={false} defaultValues={defaults} onSubmit={() => false}>
            <div className="grid gap-3">
                {group('subagents', t.mcpListSubagents, catalog.subagents)}
                {group('tools', t.mcpListTools, catalog.tools)}
            </div>
        </Form>
    );
}

/** Only the items the catalog knows, and of the public access only those that read. */
function itemsWithin(items: McpAccessItems, catalog: McpCatalog, readersOnly: boolean): McpAccessItems {
    const keep = (list: McpCatalog['subagents'], ids: string[]) => ids.filter((id) => list.some((item) => item.id === id && !(readersOnly && item.writes)));
    return { subagents: keep(catalog.subagents, items.subagents), tools: keep(catalog.tools, items.tools) };
}

function PublicModal({ t, access, catalog, client, onDone, onClose }: {
    t: AgenticoDict;
    access: McpAccessView;
    catalog: McpCatalog;
    client: AgenticoMcpAccessClient;
    onDone: () => void;
    onClose: () => void;
}) {
    const [enabled, setEnabled] = useState(access.public.enabled);
    const [items, setItems] = useState<McpAccessItems>(() => itemsWithin(access.public, catalog, true));
    const [error, setError] = useState<string>();
    const dirty = useDirty({ enabled, items: { subagents: [...items.subagents].sort(), tools: [...items.tools].sort() } });
    const save = async () => {
        setError(undefined);
        try {
            await client.setPublic({ enabled, ...itemsWithin(items, catalog, true) });
            onDone();
        } catch (failure) {
            setError(interpolate(t.mcpSaveError, { error: errorOf(failure) }));
        }
    };
    return (
        <Modal title={t.mcpPublicTitle} header={<span className="font-mono text-sm text-muted-foreground">{access.url}</span>} position="right" size="lg" onClose={onClose} footer={<SaveFooter dirty={dirty} onSave={save} onCancel={onClose} />}>
            <div className="grid gap-4">
                <Form appearance="empty" showNotice={false} defaultValues={{ enabled: enabled ? 'on' : '' }} onSubmit={() => false}>
                    <div className="flex items-start justify-between gap-4 rounded-lg border border-border bg-card p-3">
                        <div>
                            <div className="text-sm font-medium">{t.mcpPublicActive}</div>
                            <div className="text-xs text-muted-foreground">{t.mcpPublicActiveHelp}</div>
                        </div>
                        <Switch name="enabled" valueChecked="on" ariaLabel={t.mcpPublicActive} inheritWrapperClassName={false} wrapperClassName="m-0" onChange={({ value }) => setEnabled(Boolean(value))} />
                    </div>
                </Form>
                <div className={enabled ? '' : 'pointer-events-none opacity-50'} aria-disabled={!enabled}>
                    <div className="mb-1.5 text-sm font-medium">{t.mcpPublicSees}</div>
                    <AccessLists t={t} catalog={catalog} items={items} onChange={setItems} readersOnly disabled={!enabled} />
                    <p className="mt-1 text-xs text-muted-foreground">{t.mcpPublicReadersOnly}</p>
                </div>
                {error && <Alert variant="danger">{error}</Alert>}
            </div>
        </Modal>
    );
}

type Expiry = 'keep' | '30' | '90' | '365' | 'never';

function KeyModal({ t, keyView, catalog, organizations, client, onMade, onDone, onClose }: {
    t: AgenticoDict;
    organizations: McpAccessView['organizations'];
    /** null: a new key. */
    keyView: McpKeyView | null;
    catalog: McpCatalog;
    client: AgenticoMcpAccessClient;
    onMade: (made: { key: McpKeyView; secret: string }) => void;
    onDone: () => void;
    onClose: () => void;
}) {
    const isNew = keyView === null;
    const [name, setName] = useState(keyView?.name ?? '');
    const [kind, setKind] = useState<string>(keyView?.kind ?? 'ide');
    const [organization, setOrganization] = useState<string>(keyView?.organization ?? '');
    const [items, setItems] = useState<McpAccessItems>(() => (keyView ? itemsWithin(keyView, catalog, false) : { subagents: [], tools: [] }));
    const [expiry, setExpiry] = useState<Expiry>(isNew ? '90' : 'keep');
    const [error, setError] = useState<string>();
    const dirty = useDirty({ name: name.trim(), kind, organization, expiry, items: { subagents: [...items.subagents].sort(), tools: [...items.tools].sort() } });
    const expiresAt = (): string | null => {
        if (expiry === 'keep') return keyView?.expiresAt ?? null;
        if (expiry === 'never') return null;
        return new Date(Date.now() + Number(expiry) * DAY_MS).toISOString();
    };
    const save = async () => {
        setError(undefined);
        const input = { name: name.trim(), kind, ...(organization ? { organization } : {}), expiresAt: expiresAt(), ...itemsWithin(items, catalog, false) };
        try {
            if (keyView) {
                await client.updateKey(keyView.id, input);
                onDone();
            } else {
                onMade(await client.createKey(input));
            }
        } catch (failure) {
            setError(interpolate(t.mcpSaveError, { error: errorOf(failure) }));
        }
    };
    const revoke = async () => {
        if (!keyView) return false;
        try {
            await client.revokeKey(keyView.id);
            onDone();
            return true;
        } catch (failure) {
            setError(interpolate(t.mcpSaveError, { error: errorOf(failure) }));
            return false;
        }
    };
    const kinds = [...KINDS, ...(KINDS.includes(kind as typeof KINDS[number]) ? [] : [kind])];
    const expiries: Array<{ label: string; value: Expiry }> = [
        ...(isNew ? [] : [{ label: interpolate(t.mcpExpiresKeep, { date: keyView.expiresAt ? dateOf(keyView.expiresAt) : t.mcpNever }), value: 'keep' as const }]),
        { label: t.mcpExpires30, value: '30' },
        { label: t.mcpExpires90, value: '90' },
        { label: t.mcpExpires365, value: '365' },
        { label: t.mcpNever, value: 'never' },
    ];
    return (
        <Modal
            title={isNew ? t.mcpNewKey : keyView.name}
            header={<span className="text-sm text-muted-foreground">{isNew ? t.mcpNewKeySubtitle : interpolate(t.mcpKeySubtitle, { kind: kindLabel(t, keyView.kind), last: keyView.lastUsedAt ? whenOf(keyView.lastUsedAt) : t.mcpNeverUsed })}</span>}
            position="right"
            size="lg"
            onClose={onClose}
            footer={<SaveFooter dirty={dirty} disabled={!name.trim()} label={isNew ? t.mcpCreateKey : t.settingsSave} onSave={save} onCancel={onClose} />}
        >
            <div className="grid gap-4">
                <Form appearance="empty" showNotice={false} defaultValues={{ name, kind, organization }} onSubmit={() => false}>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Input name="name" label={t.mcpFieldName} placeholder={t.mcpFieldNamePlaceholder} maxLength={120} required onChange={({ value }) => setName(String(value ?? ''))} />
                        <Select name="kind" label={t.mcpFieldKind} options={kinds.map((value) => ({ label: kindLabel(t, value), value }))} onChange={({ value }) => value && setKind(String(value))} />
                    </div>
                    {(organizations.length > 0 || organization) && (
                        <div className="mt-3">
                            <Select
                                name="organization"
                                label={t.mcpFieldOrganization}
                                placeholderOption={{ label: t.mcpOrganizationApp, value: '' }}
                                options={[...organizations, ...(organization && !organizations.some((item) => item.id === organization) ? [{ id: organization, name: organization }] : [])].map((item) => ({ label: item.name, value: item.id }))}
                                onChange={({ value }) => setOrganization(value ? String(value) : '')}
                            />
                            <p className="mt-1 text-xs text-muted-foreground">{t.mcpOrganizationHelp}</p>
                        </div>
                    )}
                </Form>
                <div>
                    <div className="mb-1.5 text-sm font-medium">{t.mcpKeySees}</div>
                    <AccessLists t={t} catalog={catalog} items={items} onChange={setItems} />
                    <p className="mt-1 text-xs text-muted-foreground">{t.mcpWritersApproval}</p>
                </div>
                <Form appearance="empty" showNotice={false} defaultValues={{ expiry }} onSubmit={() => false}>
                    <div className="sm:w-1/2">
                        <Select name="expiry" label={t.mcpFieldExpires} options={expiries} onChange={({ value }) => value && setExpiry(String(value) as Expiry)} />
                    </div>
                </Form>
                {error && <Alert variant="danger">{error}</Alert>}
                {!isNew && (
                    <DangerZone actions={[{
                        title: t.mcpRevokeTitle,
                        description: t.mcpRevokeText,
                        label: t.mcpRevoke,
                        icon: 'key-round',
                        confirm: { message: interpolate(t.mcpRevokeConfirm, { name: keyView.name }) },
                        onConfirm: revoke,
                    }]} />
                )}
            </div>
        </Modal>
    );
}

/** The key just made: shown here once, never again. */
function SecretModal({ t, made, url, onClose }: { t: AgenticoDict; made: { key: McpKeyView; secret: string }; url: string; onClose: () => void }) {
    return (
        <Modal
            title={interpolate(t.mcpSecretTitle, { name: made.key.name })}
            header={<span className="text-sm text-muted-foreground">{t.mcpSecretSubtitle}</span>}
            size="md"
            onClose={onClose}
            footer={<ActionButton variant="primary" label={t.mcpSecretDone} onClick={onClose} />}
        >
            <div className="grid gap-3 text-sm">
                <code className="select-all break-all rounded-md border border-border bg-muted px-3 py-2 font-mono text-sm" data-mcp-secret>{made.secret}</code>
                <CopyButton text={made.secret} label={t.mcpCopyKey} copiedLabel={t.mcpCopied} />
                <p className="text-xs text-muted-foreground">{interpolate(t.mcpSecretHelp, { url })}</p>
            </div>
        </Modal>
    );
}

type Editing = { kind: 'public' } | { kind: 'key'; key: McpKeyView | null } | { kind: 'secret'; made: { key: McpKeyView; secret: string } };

/** Props of the tab: the window open on top (the settings modal dims behind it). */
export interface AgenticoMcpSettingsProps {
    onStack?: (open: boolean) => void;
}

export function AgenticoMcpSettings({ onStack }: AgenticoMcpSettingsProps) {
    const t = useAgenticoI18n();
    const { client, access, error, reload } = useMcpAccess();
    const [editing, setEditing] = useState<Editing | null>(null);
    const open = (next: Editing | null) => { setEditing(next); onStack?.(next !== null); };
    const done = () => { open(null); reload(); };

    if (!client) return null;
    if (error && !access) return <Alert variant="warning">{interpolate(t.mcpLoadError, { error })}</Alert>;
    if (!access) return <p className="text-sm text-muted-foreground">…</p>;
    const editable = access.editable;
    const catalog = access.catalog;
    const writers = catalog.tools.filter((tool) => tool.writes).length;
    const now = new Date();
    const PUBLIC = '-public';
    const CHAT = '-chat';
    const records = [{ _key: PUBLIC }, { _key: CHAT }, ...access.keys.map((key) => ({ _key: key.id }))];

    return (
        <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t.mcpIntro}</p>
            <div className="rounded-lg border border-border bg-card p-4" data-mcp-server>
                <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-md bg-primary/10 text-primary"><Icon name="network" size={20} /></span>
                    <div className="min-w-0 flex-1">
                        <div className="text-xs text-muted-foreground">{t.mcpAddress}</div>
                        <div className="break-all font-mono text-sm">{access.url}</div>
                    </div>
                    <Badge variant={access.public.enabled ? 'warning' : 'light'}>{access.public.enabled ? t.mcpPublicBadge : t.mcpKeyOnlyBadge}</Badge>
                    <CopyButton text={access.url} label={t.mcpCopy} copiedLabel={t.mcpCopied} />
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                    <Badge variant="light">{interpolate(t.mcpCountSubagents, { count: String(catalog.subagents.length) })}</Badge>
                    <Badge variant="light">{interpolate(t.mcpCountTools, { count: String(catalog.tools.length) })}</Badge>
                    {writers > 0 && <Badge variant="warning">{interpolate(t.mcpCountWriters, { count: String(writers) })}</Badge>}
                </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                <h4 className="min-w-0 flex-1 text-sm font-semibold">{t.mcpAccessTitle}</h4>
                {editable && <ActionButton icon="plus" label={t.mcpAddKey} variant="outline-primary" onClick={() => open({ kind: 'key', key: null })} />}
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">{t.mcpAccessHelp}</p>
            {error && <Alert variant="warning">{interpolate(t.mcpLoadError, { error })}</Alert>}
            <Table
                columns={[
                    { key: 'who', label: t.mcpColWho },
                    { key: 'sees', label: t.mcpColSees },
                    { key: 'expires', label: t.mcpColExpires },
                    { key: 'last', label: t.mcpColLastUse },
                    { key: 'open', label: '' },
                ]}
                records={records}
                onRowClick={(record) => {
                    if (!editable || record._key === CHAT) return;
                    if (record._key === PUBLIC) open({ kind: 'public' });
                    else open({ kind: 'key', key: access.keys.find((key) => key.id === record._key) ?? null });
                }}
                renderCell={(record, column) => {
                    if (record._key === PUBLIC) {
                        switch (column) {
                            case 'who': return (
                                <div data-mcp-access="public">
                                    <div className="flex flex-wrap items-center gap-2 font-medium"><Icon name="globe" size={16} className="text-primary" />{t.mcpPublicRow}<Badge variant={access.public.enabled ? 'warning' : 'light'}>{access.public.enabled ? t.mcpPublicBadge : t.mcpOff}</Badge></div>
                                    <div className="text-xs text-muted-foreground">{t.mcpPublicKind}</div>
                                </div>
                            );
                            case 'sees': return <span className="text-xs">{access.public.enabled ? scopeText(t, access.public, catalog) : <span className="text-muted-foreground">{t.mcpNothing}</span>}</span>;
                            case 'expires': case 'last': return <span className="text-xs text-muted-foreground">—</span>;
                            case 'open': return editable ? <Icon name="chevron-right" size={16} className="text-muted-foreground" /> : null;
                            default: return null;
                        }
                    }
                    if (record._key === CHAT) {
                        switch (column) {
                            case 'who': return <div className="flex flex-wrap items-center gap-2 font-medium" data-mcp-access="chat"><Icon name="bot" size={16} className="text-primary" />{t.mcpChatRow}<Badge variant="light">{t.mcpInternal}</Badge></div>;
                            case 'sees': return <span className="text-xs">{t.mcpChatSees}</span>;
                            case 'expires': return <span className="text-xs text-muted-foreground">—</span>;
                            case 'last': return <span className="text-xs text-muted-foreground">{t.mcpNow}</span>;
                            default: return null;
                        }
                    }
                    const key = access.keys.find((item) => item.id === record._key);
                    if (!key) return null;
                    const expired = mcpKeyExpired(key, now);
                    switch (column) {
                        case 'who': return (
                            <div data-mcp-access={key.id}>
                                <div className="flex flex-wrap items-center gap-2 font-medium"><Icon name={KIND_ICONS[key.kind] ?? 'key-round'} size={16} className="text-primary" />{key.name}{expired && <Badge variant="danger">{t.mcpExpired}</Badge>}</div>
                                <div className="text-xs text-muted-foreground">{kindLabel(t, key.kind)}{key.organization ? ` · ${access.organizations.find((item) => item.id === key.organization)?.name ?? key.organization}` : ''}</div>
                            </div>
                        );
                        case 'sees': return <span className="text-xs">{scopeText(t, key, catalog)}</span>;
                        case 'expires': return <span className="text-xs text-muted-foreground">{key.expiresAt ? dateOf(key.expiresAt) : t.mcpNever}</span>;
                        case 'last': return <span className="text-xs text-muted-foreground">{key.lastUsedAt ? whenOf(key.lastUsedAt) : t.mcpNeverUsed}</span>;
                        case 'open': return editable ? <Icon name="chevron-right" size={16} className="text-muted-foreground" /> : null;
                        default: return null;
                    }
                }}
            />
            <p className="text-xs text-muted-foreground">{t.mcpFootnote}{editable ? '' : ` ${t.mcpFootnoteReadOnly}`}</p>
            {editing?.kind === 'public' && <PublicModal t={t} access={access} catalog={catalog} client={client} onDone={done} onClose={() => open(null)} />}
            {editing?.kind === 'key' && (
                <KeyModal
                    t={t}
                    keyView={editing.key}
                    catalog={catalog}
                    organizations={access.organizations}
                    client={client}
                    onMade={(made) => { reload(); open({ kind: 'secret', made }); }}
                    onDone={done}
                    onClose={() => open(null)}
                />
            )}
            {editing?.kind === 'secret' && <SecretModal t={t} made={editing.made} url={access.url} onClose={() => open(null)} />}
        </div>
    );
}

/** CR-052: who reaches a subagent or a tool through MCP, in one cell: "public", "N keys", or "no". */
export function McpReachBadges({ t, access, what, id }: { t: AgenticoDict; access?: McpAccessView; what: 'subagents' | 'tools'; id: string }) {
    if (!access) return <span className="text-xs text-muted-foreground">—</span>;
    const reach = mcpReach(access, what, id);
    if (!reach.public && !reach.keys.length) return <span className="text-xs text-muted-foreground">{t.mcpNo}</span>;
    return (
        <div className="flex flex-wrap gap-1">
            {reach.public && <Badge variant="warning">{t.mcpPublicBadge}</Badge>}
            {reach.keys.length > 0 && <Badge variant="light">{reach.keys.length === 1 ? t.mcpOneKey : interpolate(t.mcpKeysCount, { count: String(reach.keys.length) })}</Badge>}
        </div>
    );
}

/** CR-052: the section "On MCP" of a subagent or a tool. */
export function McpReachSection({ t, access, what, id }: { t: AgenticoDict; access?: McpAccessView; what: 'subagents' | 'tools'; id: string }) {
    if (!access) return null;
    const reach = mcpReach(access, what, id);
    return (
        <section className="flex flex-col gap-1" aria-label={t.mcpOnMcp} data-mcp-reach={id}>
            <h4 className="mt-2 text-sm font-semibold">{t.mcpOnMcp}</h4>
            <div className="text-sm">{reach.public ? <><Badge variant="warning">{t.mcpPublicBadge}</Badge> {t.mcpReachPublic}</> : t.mcpNotPublic}</div>
            <div className="text-sm">{reach.keys.length ? interpolate(t.mcpReachKeys, { names: reach.keys.map((key) => key.name).join(', ') }) : t.mcpNoKeys}</div>
        </section>
    );
}
