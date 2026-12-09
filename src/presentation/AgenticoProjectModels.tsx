// CR-041 (architettura §6.8): a project in one window — its budget of the month (CR-037) and its models (CR-038):
// one row for the chat and one per agent on the server, each with model, fallback, effort, threshold, retries and the
// daily cap of fallbacks. An empty field keeps what the card recommends (its `defaults`), and every row says where its
// values come from. A model outside the EU is warned about. One Save writes what changed.
import React, { useEffect, useState } from 'react';
import { Alert, Badge, DropdownSelect, Form, Input, Modal, Percentage, Select, interpolate } from '@llmnative/react';
import type { AgenticoActivityClient, AgenticoAgentCard } from '../backend/agenticoBackend';
import { cleanProjectModels, resolveModelChoice, type AgentModelChoice, type AgentProjectModels } from '../domain/projectModels';
import { useAgenticoI18n } from '../i18n';
import { currencyCode, fromUsd, money, reasonOf, toUsd, type AgenticoCurrency } from './activityFormat';

/** A model the editor offers: `outsideEu` when the catalog says it processes the data outside the EU. */
export type AgenticoModelOption = { label: string; value: string; group?: string; outsideEu?: boolean };

const CHAT = '__chat';
type Draft = Record<string, Record<string, string>>;

const toDraft = (models: AgentProjectModels): Draft => {
    const rows: Draft = {};
    const add = (id: string, row: AgentModelChoice | undefined) => {
        if (!row) return;
        rows[id] = Object.fromEntries(Object.entries(row).map(([field, value]) => [field, String(value)]));
    };
    add(CHAT, models.chat);
    for (const [id, row] of Object.entries(models.agents ?? {})) add(id, row);
    return rows;
};

/** The draft as models: numbers parsed (a comma is a decimal point), empty fields dropped. */
const fromDraft = (draft: Draft): AgentProjectModels => {
    const row = (given: Record<string, string> | undefined): AgentModelChoice | undefined => {
        if (!given) return undefined;
        const out: Record<string, unknown> = {};
        for (const [field, text] of Object.entries(given)) {
            const value = text.trim();
            if (!value) continue;
            out[field] = ['threshold', 'retries', 'fallbacksPerDay'].includes(field) ? Number(value.replace(',', '.')) : value;
        }
        return out as AgentModelChoice;
    };
    const agents = Object.fromEntries(Object.keys(draft).filter((id) => id !== CHAT).map((id) => [id, row(draft[id])!]));
    return cleanProjectModels({ chat: row(draft[CHAT]), agents });
};

/** The budget of the month of a project: what it spent and its limit, in USD; `save` writes a new limit (none: removed). */
export type AgenticoProjectBudget = {
    spent: number;
    limit?: number;
    currency?: AgenticoCurrency;
    locale?: string;
    save: (limit: number | undefined) => Promise<void>;
};

export function AgenticoProjectEditor({ client, project, name, models: options, budget, onClose }: {
    client: AgenticoActivityClient;
    /** The key of the project (`organization/project`). */
    project: string;
    name: string;
    models: AgenticoModelOption[];
    budget: AgenticoProjectBudget;
    onClose: () => void;
}) {
    const t = useAgenticoI18n();
    const withModels = Boolean(client.models);
    const [cards, setCards] = useState<AgenticoAgentCard[] | null>(null);
    const [draft, setDraft] = useState<Draft | null>(null);
    const [error, setError] = useState<string | null>(null);
    const { currency, locale } = budget;
    const shownLimit = budget.limit === undefined ? '' : String(Math.round(fromUsd(budget.limit, currency) * 10_000) / 10_000);
    const [limitText, setLimitText] = useState(shownLimit);

    useEffect(() => {
        if (!withModels) return;
        let live = true;
        Promise.all([client.models!.get(project), client.cards ? client.cards() : Promise.resolve([])]).then(([saved, agents]) => {
            if (!live) return;
            setDraft(toDraft(saved));
            setCards(agents.filter((card) => card.id !== 'agenticoReviewer'));
        }, (failure) => live && setError(interpolate(t.activityLoadError, { error: reasonOf(failure) })));
        return () => { live = false; };
    }, [client, project, t, withModels]);

    const set = (id: string, field: string) => ({ value }: { value?: unknown }) => {
        setDraft((before) => ({ ...before, [id]: { ...(before?.[id] ?? {}), [field]: value === undefined || value === null ? '' : String(value) } }));
    };
    const save = async () => {
        // The budget first: a value that is not a number saves nothing.
        const trimmed = limitText.trim();
        let limit: number | undefined = budget.limit;
        if (trimmed !== shownLimit) {
            const value = Number(trimmed.replace(',', '.'));
            if (trimmed && (!Number.isFinite(value) || value < 0)) {
                setError(interpolate(t.budgetsInvalid, { field: t.projectsBudget }));
                return false;
            }
            limit = trimmed ? toUsd(value, currency) : undefined;
        }
        let models: AgentProjectModels | undefined;
        if (withModels && draft) {
            try {
                models = fromDraft(draft);
            } catch (failure) {
                setError(interpolate(t.budgetsInvalid, { field: reasonOf(failure) }));
                return false;
            }
        }
        try {
            if (trimmed !== shownLimit) await budget.save(limit);
            if (models) await client.models!.set(project, models);
            onClose();
            return true;
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
            return false;
        }
    };

    const byValue = new Map(options.map((option) => [option.value, option]));
    /** The options, with a model saved before and no longer listed kept as a choice. */
    const choices = (saved: string | undefined, fallbackLabel: string) => {
        const list = options.map(({ label, value, group }) => ({ label, value, ...(group ? { group } : {}), ...(byValue.get(value)?.outsideEu ? { hint: t.modelsOutsideEuHint } : {}) }));
        const all = saved && !byValue.has(saved) ? [{ label: interpolate(t.modelsNotListed, { model: saved }), value: saved }, ...list] : list;
        return [{ label: fallbackLabel, value: '' }, ...all];
    };
    const rows: Array<{ id: string; label: string; description?: string; card?: AgenticoAgentCard['defaults'] }> = [
        { id: CHAT, label: t.modelsChat, description: t.modelsChatHelp },
        ...(cards ?? []).map((card) => ({ id: card.id, label: card.label, ...(card.description ? { description: card.description } : {}), ...(card.defaults ? { card: card.defaults } : {}) })),
    ];
    const outsideEu = draft ? rows.some((row) => ['model', 'fallbackModel'].some((field) => {
        const chosen = draft[row.id]?.[field] || (row.card as Record<string, unknown> | undefined)?.[field];
        return typeof chosen === 'string' && byValue.get(chosen)?.outsideEu;
    })) : false;
    const efforts = [
        { label: t.settingsReasoningLow, value: 'low' },
        { label: t.settingsReasoningMedium, value: 'medium' },
        { label: t.settingsReasoningHigh, value: 'high' },
        { label: t.settingsReasoningMax, value: 'max' },
    ];
    const originLabel = { request: '', project: t.modelsOriginProject, app: t.modelsOriginApp, card: t.modelsOriginCard, default: t.modelsOriginDefault } as const;

    const pct = budget.limit === undefined ? undefined : budget.limit > 0 ? Math.round((budget.spent / budget.limit) * 100) : budget.spent > 0 ? 100 : 0;
    const budgetSection = (
        <section className="space-y-2 border-b border-border pb-4" data-section="budget">
            <h4 className="text-sm font-medium">{t.projectsBudget}</h4>
            <div className="flex flex-wrap items-center gap-3 text-sm">
                <span>{budget.limit === undefined
                    ? <>{interpolate(t.projectsBudgetSpentOnly, { spent: money(budget.spent, locale, currency) })} <span className="text-muted-foreground">· {t.projectsBudgetNone}</span></>
                    : interpolate(t.projectsBudgetSpent, { spent: money(budget.spent, locale, currency), limit: money(budget.limit, locale, currency) })}</span>
                {pct !== undefined && (
                    <span className="flex items-center gap-2">
                        <span className="w-24"><Percentage value={Math.min(pct, 100)} appearance="bar" showText={false} variant={pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'success'} /></span>
                        {pct >= 100 ? <Badge variant="danger">{t.projectsBudgetAtLimit}</Badge> : <span className="text-xs text-muted-foreground">{`${pct}%`}</span>}
                    </span>
                )}
            </div>
            <div className="max-w-xs">
                <Input name="limit" label={`${t.projectsBudget} (${currencyCode(currency)})`} type="number" min={0} step={0.01} onChange={({ value }) => setLimitText(value === undefined || value === null ? '' : String(value))} />
            </div>
            <p className="text-xs text-muted-foreground">{interpolate(t.projectsBudgetHelp, { code: currencyCode(currency) })}</p>
        </section>
    );
    const defaults = {
        limit: shownLimit,
        ...(draft ? Object.fromEntries(Object.entries(draft).flatMap(([id, row]) => Object.entries(row).map(([field, value]) => [`${id}.${field}`, value]))) : {}),
    };

    return (
        <Modal title={`${t.projectTitle} · ${name}`} size="xl" position="right" onClose={onClose} onSave={save}>
            {error && <Alert variant="danger">{error}</Alert>}
            {withModels && !draft && !error && <p className="text-sm text-muted-foreground">…</p>}
            {(!withModels || draft || error) && (
                <Form key={draft ? 'loaded' : 'budget'} appearance="empty" showNotice={false} defaultValues={defaults}>
                    {budgetSection}
                    {withModels && draft && (
                    <div className="mt-4 space-y-4" data-section="models">
                        <div className="space-y-2">
                            <h4 className="text-sm font-medium">{t.modelsTitle}</h4>
                            <p className="text-sm text-muted-foreground">{t.modelsHelp}</p>
                            {outsideEu && <Alert variant="warning">{t.modelsOutsideEu}</Alert>}
                        </div>
                        {rows.map((row) => {
                            const own = draft[row.id] ?? {};
                            const project = fromDraftSafe(own);
                            const resolved = resolveModelChoice({ project, card: row.card });
                            const from = (field: keyof AgentModelChoice) => {
                                const origin = resolved.origin[field];
                                const value = resolved.values[field];
                                if (!origin || origin === 'project') return undefined;
                                return value === undefined ? undefined : `${originLabel[origin]}: ${field.endsWith('odel') ? byValue.get(String(value))?.label ?? value : value}`;
                            };
                            const fromProject = Object.keys(project).length > 0;
                            return (
                                <div key={row.id} className="space-y-2 border-b border-border pb-4 last:border-0" data-agent={row.id}>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-sm font-medium">{row.label}</span>
                                        <Badge variant={fromProject ? 'info' : 'secondary'}>{fromProject ? t.modelsOriginProject : row.card ? t.modelsOriginCard : t.modelsOriginDefault}</Badge>
                                    </div>
                                    {row.description && <p className="text-xs text-muted-foreground">{row.description}</p>}
                                    <div className="grid gap-3 sm:grid-cols-2">
                                        <DropdownSelect name={`${row.id}.model`} label={t.modelsModel} placeholder={from('model') ?? t.modelsNone} feedback={from('model')} options={choices(own.model, row.card ? t.modelsUseDefault : t.modelsOriginDefault)} onChange={set(row.id, 'model')} />
                                        <DropdownSelect name={`${row.id}.fallbackModel`} label={t.modelsFallback} placeholder={from('fallbackModel') ?? t.modelsNone} feedback={from('fallbackModel')} options={choices(own.fallbackModel, row.card ? t.modelsUseDefault : t.modelsOriginDefault)} onChange={set(row.id, 'fallbackModel')} />
                                        <Select name={`${row.id}.effort`} label={t.modelsEffort} placeholderOption={{ label: from('effort') ?? (row.card ? t.modelsUseDefault : t.modelsOriginDefault), value: '' }} options={efforts} onChange={set(row.id, 'effort')} />
                                        {row.id !== CHAT && (
                                            <Input name={`${row.id}.threshold`} label={t.modelsThreshold} type="number" min={0} max={1} step={0.05} placeholder={String(resolved.values.threshold)} feedback={from('threshold')} onChange={set(row.id, 'threshold')} />
                                        )}
                                        {row.id !== CHAT && (
                                            <Input name={`${row.id}.retries`} label={t.modelsRetries} type="number" min={0} max={10} step={1} placeholder={String(resolved.values.retries)} feedback={from('retries')} onChange={set(row.id, 'retries')} />
                                        )}
                                        {row.id !== CHAT && (
                                            <Input name={`${row.id}.fallbacksPerDay`} label={t.modelsFallbacksPerDay} type="number" min={0} step={1} placeholder={t.modelsNoCap} feedback={t.modelsFallbacksPerDayHelp} onChange={set(row.id, 'fallbacksPerDay')} />
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                        {cards && cards.length === 0 && <p className="text-sm text-muted-foreground">{t.modelsNoAgents}</p>}
                    </div>
                    )}
                </Form>
            )}
        </Modal>
    );
}

/** A row of the draft as a choice, ignoring what does not parse yet (the user is typing). */
function fromDraftSafe(row: Record<string, string>): AgentModelChoice {
    const out: Record<string, unknown> = {};
    for (const [field, text] of Object.entries(row)) {
        const value = text.trim();
        if (!value) continue;
        if (['threshold', 'retries', 'fallbacksPerDay'].includes(field)) {
            const number = Number(value.replace(',', '.'));
            if (Number.isFinite(number)) out[field] = number;
        } else out[field] = value;
    }
    return out as AgentModelChoice;
}
