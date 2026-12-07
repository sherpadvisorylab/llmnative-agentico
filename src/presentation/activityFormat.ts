// CR-036: what the views of the activity share — the cost in USD (D1), the reason of a failure, the text of an alert.
import { interpolate } from '@llmnative/react';
import type { AgentAlert } from '../domain/agentActivity';
import type { AgenticoDict } from '../i18n';

export const reasonOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/**
 * How the views show the amounts, which are always kept and computed in USD (D1 of CR-036): the currency to show and
 * how many of it one dollar is worth (e.g. `{ code: 'EUR', perUsd: 0.92 }`). The app gives the rate; none, USD.
 */
export type AgenticoCurrency = { code: string; perUsd: number };

const valid = (currency?: AgenticoCurrency) => Boolean(currency?.code && Number.isFinite(currency.perUsd) && currency.perUsd > 0);

/** The code of the currency the views show. */
export const currencyCode = (currency?: AgenticoCurrency) => (valid(currency) ? currency!.code : 'USD');

/** An amount in USD in the currency shown. */
export const fromUsd = (value: number, currency?: AgenticoCurrency) => (valid(currency) ? value * currency!.perUsd : value);

/** An amount in the currency shown back to USD. */
export const toUsd = (value: number, currency?: AgenticoCurrency) => (valid(currency) ? value / currency!.perUsd : value);

/** An amount kept in USD, written in the currency shown. */
export function money(value: number | undefined, locale?: string, currency?: AgenticoCurrency): string {
    if (typeof value !== 'number') return '—';
    const shown = fromUsd(value, currency);
    return new Intl.NumberFormat(locale, { style: 'currency', currency: currencyCode(currency), maximumFractionDigits: shown > 0 && shown < 0.01 ? 4 : 2 }).format(shown);
}

/** What an alert says: the spend of a budget or limit past a threshold, or the fallbacks of an agent. */
export function alertText(t: AgenticoDict, alert: AgentAlert, locale?: string, currency?: AgenticoCurrency): string {
    return alert.kind === 'spend'
        ? interpolate(t.overviewTodoSpend, { target: alert.target, threshold: String(alert.threshold ?? ''), value: money(alert.value, locale, currency), limit: money(alert.limit, locale, currency) })
        : interpolate(t.overviewTodoFallbacks, { target: alert.target, value: String(alert.value), limit: String(alert.limit) });
}
