// CR-038 (architettura §6.8): in the modal of a Cloud provider, the spend of the month of each of its keys and its
// monthly limit, changed by an admin — the same limits as Budgets and alerts, in the currency of the organization.
import React, { useCallback, useEffect, useState } from 'react';
import { ActionButton, Alert, Badge, Form, Input, Percentage, interpolate } from '@llmnative/react';
import type { AIConnectionStore } from '@llmnative/react';
import type { AgenticoActivityClient, AgenticoBudgetsView } from '../backend/agenticoBackend';
import { useAgenticoI18n } from '../i18n';
import { currencyCode, fromUsd, money, reasonOf, toUsd } from './activityFormat';

export function AgenticoKeySpend({ provider, store, client, locale, readOnly }: { provider: string; store: AIConnectionStore; client: AgenticoActivityClient; locale?: string; readOnly?: boolean }) {
    const t = useAgenticoI18n();
    const [view, setView] = useState<AgenticoBudgetsView | null>(null);
    const [accounts, setAccounts] = useState<Array<{ id: string; label?: string }>>([]);
    const [drafts, setDrafts] = useState<Record<string, string>>({});
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            const [budgets, snapshot] = await Promise.all([client.budgets.get(), store.load()]);
            setView(budgets);
            setAccounts(snapshot.providers.find((item) => item.id === provider)?.accounts?.map(({ id, label }) => ({ id, ...(label ? { label } : {}) })) ?? []);
            setError(null);
        } catch (failure) {
            setError(reasonOf(failure));
        }
    }, [client, store, provider]);
    useEffect(() => { void load(); }, [load]);

    if (!view || !accounts.length) return error ? <Alert variant="danger">{interpolate(t.activityLoadError, { error })}</Alert> : null;
    const currency = view.budgets.currency;
    const save = async (key: string) => {
        const text = (drafts[key] ?? '').trim();
        const value = text ? Number(text.replace(',', '.')) : undefined;
        if (value !== undefined && (!Number.isFinite(value) || value < 0)) {
            setError(interpolate(t.budgetsInvalid, { field: t.budgetsKeys }));
            return;
        }
        const { keys: before = {}, ...rest } = view.budgets;
        const { [key]: _old, ...others } = before;
        const keys = value === undefined ? others : { ...others, [key]: toUsd(value, currency) };
        try {
            setView(await client.budgets.set({ ...rest, ...(Object.keys(keys).length ? { keys } : {}) }));
            setDrafts(({ [key]: _done, ...left }) => left);
            setError(null);
        } catch (failure) {
            setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
        }
    };

    return (
        <section className="space-y-2" data-testid="key-spend">
            <h4 className="text-sm font-medium">{t.keysSpendTitle}</h4>
            {error && <Alert variant="danger">{error}</Alert>}
            <Form appearance="empty" showNotice={false}>
            <ul className="space-y-3">
                {accounts.map((account, index) => {
                    const key = `${provider}:${account.id}`;
                    const spent = view.spend.keys[key] ?? 0;
                    const limit = view.budgets.keys?.[key];
                    const pct = limit === undefined ? undefined : limit > 0 ? Math.round((spent / limit) * 100) : spent > 0 ? 100 : 0;
                    const shown = limit === undefined ? '' : String(Math.round(fromUsd(limit, currency) * 100) / 100);
                    const name = account.label ?? interpolate(t.keysSpendAccount, { n: index + 1 });
                    return (
                        <li key={account.id} className="space-y-1" data-account={account.id}>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                <span className="font-medium">{name}</span>
                                <span className="text-muted-foreground">
                                    {limit === undefined
                                        ? interpolate(t.projectsBudgetSpentOnly, { spent: money(spent, locale, currency) })
                                        : interpolate(t.projectsBudgetSpent, { spent: money(spent, locale, currency), limit: money(limit, locale, currency) })}
                                </span>
                            </div>
                            {/* CR-069: an account of a subscription: its runs at their cost of use, not real. */}
                            {view.spend.subscription?.keys[key] ? (
                                <p className="text-xs text-muted-foreground" title={t.activitySubscriptionCost}>{interpolate(t.activityNotReal, { amount: money(view.spend.subscription.keys[key], locale, currency) })}</p>
                            ) : null}
                            {pct !== undefined && (
                                <div className="flex items-center gap-2">
                                    <span className="flex-1"><Percentage value={Math.min(pct, 100)} appearance="bar" showText={false} variant={pct >= 100 ? 'danger' : pct >= 80 ? 'warning' : 'success'} /></span>
                                    {pct >= 100 ? <Badge variant="danger">{t.keysSpendAtLimit}</Badge> : <span className="text-xs text-muted-foreground">{`${pct}%`}</span>}
                                </div>
                            )}
                            {!readOnly && (
                                <div className="flex items-end gap-2">
                                    <Input
                                        name={`limit-${account.id}`}
                                        label={interpolate(t.keysSpendLimit, { code: currencyCode(currency) })}
                                        type="number"
                                        min={0}
                                        step={0.01}
                                        defaultValue={shown}
                                        placeholder={t.projectsBudgetNone}
                                        onChange={({ value }) => setDrafts((before) => ({ ...before, [key]: String(value ?? '') }))}
                                    />
                                    {drafts[key] !== undefined && drafts[key] !== shown && (
                                        <ActionButton variant="primary" label={t.settingsSave} ariaLabel={`${t.settingsSave} · ${name}`} onClick={() => void save(key)} />
                                    )}
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>
            </Form>
            <p className="text-xs text-muted-foreground">{t.keysSpendHelp}</p>
        </section>
    );
}
