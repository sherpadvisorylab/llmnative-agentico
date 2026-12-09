// CR-037 (architettura §6.8): in Projects, the spend of the month of each project of the organization on its budget,
// and its budget, changed by an admin (the server refuses the others). Amounts in the currency of the organization,
// kept in USD. CR-041: a click on the row opens the project, its budget and its models in one window.
import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Badge, Percentage, Table, interpolate } from '@llmnative/react';
import type { AgenticoBackend, AgenticoBudgetsView, AgenticoMe, AgenticoProject } from '../backend/agenticoBackend';
import { useAgenticoI18n } from '../i18n';
import { money, reasonOf } from './activityFormat';
import { AgenticoProjectEditor, type AgenticoModelOption } from './AgenticoProjectModels';

type Row = { key: string; name: string; spent: number; limit?: number };

/** The budget of the month of each project of the organization, with what it spent; an admin changes it. */
export function AgenticoProjectBudgets({ backend, me, locale, onStack, models = [] }: {
    backend: AgenticoBackend;
    me: AgenticoMe;
    locale?: string;
    onStack?: (open: boolean) => void;
    /** CR-038: the models the editor of the models of a project offers. */
    models?: AgenticoModelOption[];
}) {
    const t = useAgenticoI18n();
    const client = backend.activity ?? null;
    const [view, setView] = useState<AgenticoBudgetsView | null>(null);
    const [projects, setProjects] = useState<AgenticoProject[]>([]);
    const [organization, setOrganization] = useState<string | undefined>(me.organization);
    const [editing, setEditing] = useState<Row | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        if (!client) return;
        try {
            const [budgets, list] = await Promise.all([client.budgets.get(), backend.projects.list()]);
            setView(budgets);
            setProjects(list.projects ?? []);
            setOrganization(list.organization ?? me.organization);
            setError(null);
        } catch (failure) {
            setError(reasonOf(failure));
        }
    }, [client, backend, me.organization]);
    useEffect(() => { void load(); }, [load]);
    useEffect(() => { onStack?.(editing !== null); }, [editing, onStack]);

    if (!client || me.role === 'member') return null;
    const keyOf = (project: string) => (organization ? `${organization}/${project}` : project);
    const currency = view?.budgets.currency;
    const known = new Map(projects.map((project) => [keyOf(project.id), project.name ?? project.id]));
    for (const key of [...Object.keys(view?.budgets.projects ?? {}), ...Object.keys(view?.spend.projects ?? {})]) {
        if (!known.has(key) && (!organization || key.startsWith(`${organization}/`))) known.set(key, key.slice(organization ? organization.length + 1 : 0));
    }
    const rows: Row[] = [...known.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, name]) => ({
        key,
        name,
        spent: view?.spend.projects[key] ?? 0,
        ...(view?.budgets.projects?.[key] !== undefined ? { limit: view.budgets.projects[key] } : {}),
    }));

    return (
        <section className="space-y-2">
            <h4 className="text-sm font-medium">{t.projectsBudget}</h4>
            {error && <Alert variant="danger">{interpolate(t.activityLoadError, { error })}</Alert>}
            {view && rows.length === 0 && <p className="text-sm text-muted-foreground">{t.budgetsNone}</p>}
            {view && rows.length > 0 && (
                <Table
                    columns={[{ key: 'name', label: t.budgetsProject }, { key: 'spend', label: t.projectsBudget }, { key: 'used', label: t.budgetsUsed }]}
                    records={rows.map((row) => ({ _key: row.key }))}
                    onRowClick={(record) => setEditing(rows.find((row) => row.key === record._key) ?? null)}
                    renderCell={(record, key) => {
                        const row = rows.find((item) => item.key === record._key)!;
                        const pct = row.limit === undefined ? undefined : row.limit > 0 ? Math.round((row.spent / row.limit) * 100) : row.spent > 0 ? 100 : 0;
                        switch (key) {
                            case 'name': return row.name;
                            case 'spend': return row.limit === undefined
                                ? <span>{interpolate(t.projectsBudgetSpentOnly, { spent: money(row.spent, locale, currency) })} <span className="text-muted-foreground">· {t.projectsBudgetNone}</span></span>
                                : interpolate(t.projectsBudgetSpent, { spent: money(row.spent, locale, currency), limit: money(row.limit, locale, currency) });
                            case 'used': return pct === undefined ? '—' : (
                                <span className="flex items-center gap-2">
                                    <span className="w-24"><Percentage value={Math.min(pct, 100)} appearance="bar" showText={false} variant={pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'success'} /></span>
                                    {pct >= 100 ? <Badge variant="danger">{t.projectsBudgetAtLimit}</Badge> : <span className="text-xs text-muted-foreground">{`${pct}%`}</span>}
                                </span>
                            );
                            default: return null;
                        }
                    }}
                />
            )}
            {editing && view && (
                <AgenticoProjectEditor
                    client={client}
                    project={editing.key}
                    name={editing.name}
                    models={models}
                    budget={{
                        spent: editing.spent,
                        ...(editing.limit !== undefined ? { limit: editing.limit } : {}),
                        ...(currency ? { currency } : {}),
                        ...(locale ? { locale } : {}),
                        save: async (limit) => {
                            const { projects: before = {}, ...rest } = view.budgets;
                            const { [editing.key]: _old, ...others } = before;
                            const next = limit === undefined ? others : { ...others, [editing.key]: limit };
                            setView(await client.budgets.set({ ...rest, ...(Object.keys(next).length ? { projects: next } : {}) }));
                        },
                    }}
                    onClose={() => setEditing(null)}
                />
            )}
        </section>
    );
}
