// CR-036 (architettura §6.8): budgets and limits of the organization with the spend of the month, and its alerts.
// An admin edits them (the server refuses the others); the app puts the view where it wants.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActionButton, Alert, Badge, Card, Form, Input, LoadingButton, Modal, Table, interpolate } from '@llmnative/react';
import type { AgenticoBackend, AgenticoBudgetsView } from '../backend/agenticoBackend';
import type { AgentAlert, AgentBudgets } from '../domain/agentActivity';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import { alertText, money, reasonOf } from './activityFormat';

const DEFAULT_THRESHOLDS = [50, 90, 100];

/** The share of a limit spent, as a badge: past the last threshold red, past the first amber. */
function usedBadge(t: AgenticoDict, spent: number, limit: number | undefined, thresholds: number[]) {
    if (limit === undefined) return <span className="text-muted-foreground">{t.budgetsNoLimit}</span>;
    const pct = limit > 0 ? Math.round((spent / limit) * 100) : spent > 0 ? 100 : 0;
    const variant = pct >= thresholds[thresholds.length - 1] ? 'danger' : pct >= thresholds[0] ? 'warning' : 'success';
    return <Badge variant={variant}>{`${pct}%`}</Badge>;
}

type Draft = { projects: Record<string, string>; keys: Record<string, string>; rates: Record<string, string>; thresholds: string };

const toText = (map: Record<string, number> | undefined) => Object.fromEntries(Object.entries(map ?? {}).map(([name, value]) => [name, String(value)]));

/** The draft back to budgets: an empty field is no limit; anything else a number of 0 or more. */
function fromDraft(t: AgenticoDict, draft: Draft): AgentBudgets | string {
    const amounts = (map: Record<string, string>, label: string): Record<string, number> | string => {
        const out: Record<string, number> = {};
        for (const [name, text] of Object.entries(map)) {
            if (!name.trim() || !text.trim()) continue;
            const value = Number(text.replace(',', '.'));
            if (!Number.isFinite(value) || value < 0) return interpolate(t.budgetsInvalid, { field: `${label} ${name}` });
            out[name.trim()] = value;
        }
        return out;
    };
    const projects = amounts(draft.projects, t.budgetsProject);
    if (typeof projects === 'string') return projects;
    const keys = amounts(draft.keys, t.budgetsKey);
    if (typeof keys === 'string') return keys;
    const fallbackRates = amounts(draft.rates, t.budgetsAgent);
    if (typeof fallbackRates === 'string') return fallbackRates;
    const parts = draft.thresholds.split(/[,;\s]+/).filter(Boolean);
    const thresholds = parts.map(Number);
    if (thresholds.some((value) => !Number.isFinite(value) || value <= 0 || value > 1000)) return interpolate(t.budgetsInvalid, { field: t.budgetsThresholds });
    return {
        ...(Object.keys(projects).length ? { projects } : {}),
        ...(Object.keys(keys).length ? { keys } : {}),
        ...(Object.keys(fallbackRates).length ? { fallbackRates } : {}),
        ...(thresholds.length ? { thresholds } : {}),
    };
}

/**
 * One group of amounts in the editor: a field per name, and a name and a value to add one. Its form starts again from
 * the draft when a name is added (the fields of the framework take their values from the form).
 */
function AmountFields({ group, title, help, names, draft, onChange }: { group: string; title: string; help?: string; names: string[]; draft: Record<string, string>; onChange: (next: Record<string, string>) => void }) {
    const t = useAgenticoI18n();
    const [added, setAdded] = useState<string[]>([]);
    const [fresh, setFresh] = useState({ name: '', value: '' });
    const all = [...new Set([...names, ...added])];
    const field = (index: number) => `${group}-${index}`;
    return (
        <fieldset className="space-y-2">
            <legend className="text-sm font-medium">{title}</legend>
            {help && <p className="text-xs text-muted-foreground">{help}</p>}
            <Form key={added.length} appearance="empty" showNotice={false} defaultValues={Object.fromEntries(all.map((item, index) => [field(index), draft[item] ?? '']))}>
                <div className="space-y-2">
                    {all.map((item, index) => (
                        <Input key={item} name={field(index)} label={item} type="number" min={0} step={0.01} onChange={({ value }) => onChange({ ...draft, [item]: String(value ?? '') })} />
                    ))}
                    <div className="flex items-end gap-2">
                        <Input name={`${group}-new-name`} label={t.budgetsNewName} onChange={({ value }) => setFresh((current) => ({ ...current, name: String(value ?? '') }))} />
                        <Input name={`${group}-new-value`} label={t.budgetsNewValue} type="number" min={0} step={0.01} onChange={({ value }) => setFresh((current) => ({ ...current, value: String(value ?? '') }))} />
                        <ActionButton
                            variant="outline-secondary"
                            icon="plus"
                            label={t.budgetsAdd}
                            onClick={() => {
                                const key = fresh.name.trim();
                                if (!key) return;
                                onChange({ ...draft, [key]: fresh.value });
                                setAdded((list) => [...list, key]);
                                setFresh({ name: '', value: '' });
                            }}
                        />
                    </div>
                </div>
            </Form>
        </fieldset>
    );
}

function BudgetsEditor({ view, agents, onSave, onClose }: { view: AgenticoBudgetsView; agents: string[]; onSave: (budgets: AgentBudgets) => Promise<void>; onClose: () => void }) {
    const t = useAgenticoI18n();
    const { budgets, spend } = view;
    const [draft, setDraft] = useState<Draft>({
        projects: toText(budgets.projects),
        keys: toText(budgets.keys),
        rates: toText(budgets.fallbackRates),
        thresholds: (budgets.thresholds ?? []).join(', '),
    });
    const [error, setError] = useState<string | null>(null);
    const save = async () => {
        const next = fromDraft(t, draft);
        if (typeof next === 'string') {
            setError(next);
            return false;
        }
        try {
            await onSave(next);
            onClose();
            return true;
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
            return false;
        }
    };
    const names = (map: Record<string, unknown> | undefined, more: Record<string, unknown> | string[] = []) =>
        [...new Set([...Object.keys(map ?? {}), ...(Array.isArray(more) ? more : Object.keys(more))])].sort();
    return (
        <Modal title={t.budgetsTitle} size="lg" position="right" onClose={onClose} onSave={save}>
            {error && <Alert variant="danger">{error}</Alert>}
            <div className="space-y-5">
                    <AmountFields group="projects" title={`${t.budgetsProjects} (USD)`} names={names(budgets.projects, spend.projects)} draft={draft.projects} onChange={(projects) => setDraft((d) => ({ ...d, projects }))} />
                    <AmountFields group="keys" title={`${t.budgetsKeys} (USD)`} names={names(budgets.keys, spend.keys)} draft={draft.keys} onChange={(keys) => setDraft((d) => ({ ...d, keys }))} />
                    <Form appearance="empty" showNotice={false} defaultValues={{ thresholds: draft.thresholds }}>
                        <Input name="thresholds" label={t.budgetsThresholds} placeholder={DEFAULT_THRESHOLDS.join(', ')} onChange={({ value }) => setDraft((d) => ({ ...d, thresholds: String(value ?? '') }))} />
                        <p className="mt-1 text-xs text-muted-foreground">{t.budgetsThresholdsHelp}</p>
                    </Form>
                    <AmountFields group="rates" title={t.budgetsFallbacks} help={t.budgetsFallbacksHelp} names={names(budgets.fallbackRates, agents)} draft={draft.rates} onChange={(rates) => setDraft((d) => ({ ...d, rates }))} />
            </div>
        </Modal>
    );
}

/**
 * Budgets and limits: the spend of the month (USD), the budget of each project and the limit of each key that pays
 * with what they spent, the thresholds of the alerts and the fallback rates; then the alerts, to close.
 * `agents`: the agents of the app, offered in the fallback rates.
 */
export function AgenticoBudgets({ backend, locale, agents = [] }: { backend: AgenticoBackend; locale?: string; agents?: string[] }) {
    const t = useAgenticoI18n();
    const client = backend.activity ?? null;
    const [view, setView] = useState<AgenticoBudgetsView | null>(null);
    const [alerts, setAlerts] = useState<AgentAlert[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);

    const load = useCallback(async () => {
        if (!client) return;
        try {
            const [budgets, all] = await Promise.all([client.budgets.get(), client.alerts(true)]);
            setView(budgets);
            setAlerts(all);
            setError(null);
        } catch (failure) {
            setError(interpolate(t.activityLoadError, { error: reasonOf(failure) }));
        }
    }, [client, t]);
    useEffect(() => { void load(); }, [load]);

    const thresholds = useMemo(() => (view?.budgets.thresholds?.length ? [...view.budgets.thresholds].sort((a, b) => a - b) : DEFAULT_THRESHOLDS), [view]);
    if (!client) return null;

    const rows = (limits: Record<string, number> | undefined, spent: Record<string, number>) =>
        [...new Set([...Object.keys(limits ?? {}), ...Object.keys(spent)])].sort().map((name) => ({ name, limit: limits?.[name], spent: spent[name] ?? 0 }));
    const table = (label: string, items: ReturnType<typeof rows>, exhausted: boolean) => (items.length === 0
        ? <p className="text-sm text-muted-foreground">{t.budgetsNone}</p>
        : (
            <Table
                columns={[{ key: 'name', label }, { key: 'limit', label: t.budgetsLimit }, { key: 'spent', label: t.budgetsSpent }, { key: 'used', label: t.budgetsUsed }]}
                records={items.map((item) => ({ _key: item.name }))}
                renderCell={(record, key) => {
                    const item = items.find((entry) => entry.name === record._key)!;
                    switch (key) {
                        case 'name': return item.name;
                        case 'limit': return item.limit === undefined ? '—' : money(item.limit, locale);
                        case 'spent': return money(item.spent, locale);
                        case 'used': return (
                            <span className="flex items-center gap-2">
                                {usedBadge(t, item.spent, item.limit, thresholds)}
                                {exhausted && item.limit !== undefined && item.spent >= item.limit && <Badge variant="danger">{t.budgetsExhausted}</Badge>}
                            </span>
                        );
                        default: return null;
                    }
                }}
            />
        ));
    const open = alerts.filter((alert) => !alert.closedAt);
    const closed = alerts.filter((alert) => alert.closedAt);

    return (
        <div className="space-y-3">
            <Card
                title={t.budgetsTitle}
                header={(
                    <div className="flex items-center gap-1">
                        <ActionButton variant="link" icon="refresh-cw" ariaLabel={t.budgetsTitle} onClick={() => void load()} />
                        {view && <ActionButton variant="outline-primary" icon="pencil" label={t.budgetsEdit} onClick={() => setEditing(true)} />}
                    </div>
                )}
            >
                {error && <Alert variant="danger">{error}</Alert>}
                {notice && <Alert variant="success">{notice}</Alert>}
                {view && (
                    <div className="space-y-4">
                        <div>
                            <p className="text-sm text-muted-foreground">{t.budgetsSpendOfMonth}</p>
                            <p className="text-2xl font-semibold">{money(view.spend.total, locale)}</p>
                            {view.spend.unpriced > 0 && <p className="text-xs text-muted-foreground">{interpolate(t.budgetsUnpriced, { count: String(view.spend.unpriced) })}</p>}
                        </div>
                        <div>
                            <h4 className="mb-1 text-sm font-medium">{t.budgetsProjects}</h4>
                            {table(t.budgetsProject, rows(view.budgets.projects, view.spend.projects), false)}
                        </div>
                        <div>
                            <h4 className="mb-1 text-sm font-medium">{t.budgetsKeys}</h4>
                            {table(t.budgetsKey, rows(view.budgets.keys, view.spend.keys), true)}
                        </div>
                        <p className="text-sm">
                            <span className="font-medium">{t.budgetsThresholds}: </span>
                            {thresholds.map((value) => `${value}%`).join(', ')}
                            {!view.budgets.thresholds?.length && <span className="text-muted-foreground">{` (${t.budgetsDefault})`}</span>}
                        </p>
                        {Object.keys(view.budgets.fallbackRates ?? {}).length > 0 && (
                            <p className="text-sm">
                                <span className="font-medium">{t.budgetsFallbacks}: </span>
                                {Object.entries(view.budgets.fallbackRates ?? {}).map(([agent, rate]) => `${agent} ${rate}`).join(', ')}
                            </p>
                        )}
                    </div>
                )}
            </Card>
            <Card title={t.alertsTitle}>
                {alerts.length === 0 && <p className="text-sm text-muted-foreground">{t.alertsEmpty}</p>}
                <ul className="space-y-2">
                    {open.map((alert) => (
                        <li key={alert.id} className="flex items-center gap-2">
                            <Badge variant="warning">!</Badge>
                            <span className="flex-1 text-sm">{alertText(t, alert, locale)}</span>
                            <span className="text-xs text-muted-foreground">{new Date(alert.at).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}</span>
                            <LoadingButton variant="link" label={t.overviewCloseAlert} onClick={async () => { await client.closeAlert(alert.id); await load(); }} />
                        </li>
                    ))}
                    {closed.map((alert) => (
                        <li key={alert.id} className="flex items-center gap-2 text-muted-foreground">
                            <span className="flex-1 text-sm">{alertText(t, alert, locale)}</span>
                            <span className="text-xs">{interpolate(t.alertsClosedBy, { by: alert.closedBy ?? '—' })}</span>
                        </li>
                    ))}
                </ul>
            </Card>
            {editing && view && (
                <BudgetsEditor
                    view={view}
                    agents={agents}
                    onClose={() => setEditing(false)}
                    onSave={async (budgets) => {
                        setView(await client.budgets.set(budgets));
                        setNotice(t.budgetsSaved);
                    }}
                />
            )}
        </div>
    );
}
