// CR-036: what the views of the activity share — the cost in USD (D1), the reason of a failure, the text of an alert.
import { interpolate } from '@llmnative/react';
import type { AgentAlert } from '../domain/agentActivity';
import type { AgenticoDict } from '../i18n';

export const reasonOf = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));

/** Costs and budgets are in USD (D1 of CR-036). */
export function money(value: number | undefined, locale?: string): string {
    if (typeof value !== 'number') return '—';
    return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2 }).format(value);
}

/** What an alert says: the spend of a budget or limit past a threshold, or the fallbacks of an agent. */
export function alertText(t: AgenticoDict, alert: AgentAlert, locale?: string): string {
    return alert.kind === 'spend'
        ? interpolate(t.overviewTodoSpend, { target: alert.target, threshold: String(alert.threshold ?? ''), value: money(alert.value, locale), limit: money(alert.limit, locale) })
        : interpolate(t.overviewTodoFallbacks, { target: alert.target, value: String(alert.value), limit: String(alert.limit) });
}
