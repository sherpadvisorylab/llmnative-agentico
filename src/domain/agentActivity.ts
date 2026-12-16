// CR-036: what Agentico keeps of the runs of its agents — one row per run (the activity log), what they cost, the
// budgets and their alerts, the queue a person reviews, the corrections that become examples, the guidelines and the
// proposals of the Reviewer. Pure TypeScript: the server keeps them in its records, the pages read them.
import type { AgentCaller, AgentPaidBy, AgentRun, AgentRunContext } from './agentRun';

/** One row of the activity log: a run as it went, with who asked and where. */
export interface AgentActivity extends Omit<AgentRun, 'preview' | 'replayed'> {
    id: string;
    caller: AgentCaller;
    context: AgentRunContext;
    /** The input as the model got it (only the fields of the schema of the command). */
    input: Record<string, unknown>;
    /** The cost in USD: from the model port, or from the price list. Absent: not known. */
    cost?: number;
    /** A model with no price (and no cost from the port): counted apart. */
    unpriced?: boolean;
    /**
     * CR-069: what the attempts paid by a subscription would cost at use (the runner's cost, else the price list), in
     * USD: not a real cost (the subscription is a fixed one), never in `cost`, the spend, the budgets or the alerts.
     */
    subscriptionCost?: number;
    /** A trial (a reviewer trying guidelines): out of the totals, the alerts and the queue. */
    trial?: boolean;
    /** The review this run waits for, when it entered the queue. */
    reviewId?: string;
}

/** The price of a model, per million tokens, in USD. */
export interface AgentModelPrice {
    input: number;
    output: number;
}

/** How the app prices its runs (D1): its price list, in USD like the costs the model ports give. */
export interface AgentPricing {
    /** By model reference, or by the model without its `provider/` prefix. */
    models?: Record<string, AgentModelPrice>;
}

/** The monthly limits of the app, in USD. */
export interface AgentBudgets {
    /** Per key that pays: `provider` or `provider:account` (as `paidByKey` writes it). */
    keys?: Record<string, number>;
    /** Per project (its key: `organization/project`, or the project of an app without organizations). */
    projects?: Record<string, number>;
    /**
     * CR-047: per project (its key), the percentages its alerts are written at; 100 always alerts. A project without its
     * own and the keys alert at the `thresholds` of the server's options, else 80 (CR-048: no thresholds of the
     * organization any more).
     */
    projectThresholds?: Record<string, number[]>;
    /** Per agent: the share of runs on the fallback model, the day before, above which an alert is written (default 0.2). */
    fallbackRates?: Record<string, number>;
    /**
     * CR-037: the currency the panel shows the amounts in for the organization, and its rate from USD (`perUsd`: how
     * much of it a dollar is). Only to show and write them: amounts stay in USD (D1 of CR-036).
     */
    currency?: { code: string; perUsd: number };
}

export type AgentAlertKind = 'spend' | 'fallbacks';

export interface AgentAlert {
    /** Stable for what it warns about (`spend:<month>:<target>:<pct>`, `fallbacks:<day>:<agent>`): written once. */
    id: string;
    kind: AgentAlertKind;
    /** What it is about: `key:<paidByKey>`, `project:<key>`, or the agent. */
    target: string;
    organization?: string;
    project?: string;
    /** spend: the percentage reached, the spend and the limit; fallbacks: the rate and the threshold. */
    value: number;
    limit: number;
    /** spend: the threshold crossed (50, 90, 100). */
    threshold?: number;
    /**
     * CR-038, spend: the spend and the limit in the currency of the organization (`value` and `limit` stay in USD),
     * to the cent, with the rate used. Absent when the organization shows USD.
     */
    display?: { code: string; perUsd: number; value: number; limit: number };
    at: string;
    /** Told to the app (`onAlert`) without failing. */
    notifiedAt?: string;
    closedAt?: string;
    closedBy?: string;
}

export type AgentReviewStatus = 'open' | 'approved' | 'corrected' | 'discarded';

/** A run a person reviews: a trigger's `below-threshold` or `needs-approval`. */
export interface AgentReview {
    id: string;
    activityId: string;
    agent: string;
    command: string;
    reason: 'below-threshold' | 'needs-approval';
    organization?: string;
    project?: string;
    refs?: Record<string, string>;
    status: AgentReviewStatus;
    at: string;
    decidedBy?: string;
    decidedAt?: string;
    /** The writes run on approval, with how each went. */
    applied?: Array<{ tool: string; ok: boolean; output?: unknown; error?: string }>;
    correctionId?: string;
}

/** A correction of a person: the answer the agent should have given. Only added, never changed. */
export interface AgentCorrection {
    id: string;
    agent: string;
    command: string;
    organization?: string;
    project?: string;
    activityId?: string;
    input: Record<string, unknown>;
    /** What the agent answered (absent: nobody asked it). */
    original?: unknown;
    corrected: unknown;
    by: string;
    at: string;
    refs?: Record<string, string>;
}

/** The guidelines in force for an agent where it runs: lines of text added to its prompt. */
export interface AgentGuidelines {
    /** `<agent>@<scope key>`. */
    id: string;
    agent: string;
    scope: string;
    lines: string[];
    previous?: string[];
    proposalId?: string;
    approvedBy: string;
    approvedAt: string;
}

export type AgentProposalStatus = 'open' | 'approved' | 'rejected' | 'superseded';

/** Guidelines proposed for an agent, by a person or by the Reviewer, until an admin decides. */
export interface AgentProposal {
    id: string;
    agent: string;
    scope: string;
    current: string[];
    proposed: string[];
    reason: string;
    /** The Reviewer, or the person who proposed them. */
    by: string;
    /** The errors it learned from (corrections whose answer differs from the agent's). */
    errors?: number;
    /** The trial on the cases already decided: how many the current and the proposed guidelines answer as decided. */
    trial?: { cases: number; before: number; after: number };
    status: AgentProposalStatus;
    at: string;
    decidedBy?: string;
    decidedAt?: string;
}

/** The scope examples and guidelines belong to (D5): the project, else the organization, else the app. */
export function learningScope(context: AgentRunContext | undefined): string {
    if (context?.project) return context.organization ? `${context.organization}/${context.project}` : context.project;
    return context?.organization ?? '-';
}

/** The key of a project in the budgets: `organization/project`, or the project. */
export function projectBudgetKey(context: AgentRunContext | undefined): string | undefined {
    if (!context?.project) return undefined;
    return context.organization ? `${context.organization}/${context.project}` : context.project;
}

/** The key of who paid, in the budgets: `provider` or `provider:account`. */
export function paidByKey(paidBy: AgentPaidBy): string {
    return paidBy.account ? `${paidBy.provider}:${paidBy.account}` : paidBy.provider;
}

/** `YYYY-MM` of an ISO time (UTC). */
export function monthOf(iso: string): string {
    return iso.slice(0, 7);
}

/** `YYYY-MM-DD` of an ISO time (UTC). */
export function dayOf(iso: string): string {
    return iso.slice(0, 10);
}

/** The price of a model: by its full reference, else without its `provider/` (or `provider:`) prefix. */
export function priceOf(pricing: AgentPricing | undefined, model: string | undefined): AgentModelPrice | undefined {
    if (!model || !pricing?.models) return undefined;
    return pricing.models[model] ?? pricing.models[model.replace(/^[^/]+\//, '')];
}

/**
 * The cost of a run in USD. A subscription has a fixed cost: 0 here, out of the spend. The cost the model port
 * gave comes first; else each attempt priced from the list. `unpriced`: some attempt had neither. CR-069:
 * `subscriptionCost`, what its attempts paid by a subscription would cost at use, the same way: a cost not real.
 */
export function runCost(run: Pick<AgentRun, 'attempts' | 'usage'>, pricing?: AgentPricing): { cost?: number; unpriced?: boolean; subscriptionCost?: number } {
    const attempts = run.attempts.length
        ? run.attempts
        : run.usage.inputTokens || run.usage.outputTokens || run.usage.costUsd !== undefined
            ? [{ model: run.usage.model ?? '', inputTokens: run.usage.inputTokens, outputTokens: run.usage.outputTokens, paidBy: run.usage.paidBy, costUsd: run.usage.costUsd }]
            : [];
    let cost = 0;
    let known = false;
    let unpriced = false;
    let subscription = 0;
    let subscriptionKnown = false;
    for (const attempt of attempts) {
        if (attempt.paidBy?.kind === 'subscription') {
            known = true;
            const price = typeof attempt.costUsd === 'number' ? undefined : priceOf(pricing, attempt.model);
            if (typeof attempt.costUsd === 'number') subscription += attempt.costUsd;
            else if (price && (attempt.inputTokens || attempt.outputTokens)) subscription += (attempt.inputTokens * price.input + attempt.outputTokens * price.output) / 1_000_000;
            else continue;
            subscriptionKnown = true;
            continue;
        }
        if (typeof attempt.costUsd === 'number') {
            cost += attempt.costUsd;
            known = true;
            continue;
        }
        if (!attempt.inputTokens && !attempt.outputTokens) continue;
        const price = priceOf(pricing, attempt.model);
        if (!price) {
            unpriced = true;
            continue;
        }
        cost += (attempt.inputTokens * price.input + attempt.outputTokens * price.output) / 1_000_000;
        known = true;
    }
    return {
        ...(known ? { cost: Math.round(cost * 1e6) / 1e6 } : {}),
        ...(unpriced ? { unpriced: true } : {}),
        ...(subscriptionKnown ? { subscriptionCost: Math.round(subscription * 1e6) / 1e6 } : {}),
    };
}

/** CR-069: a row written before its `subscriptionCost` was kept, with it (from its attempts); else as it is. */
export function withSubscriptionCost(row: AgentActivity, pricing?: AgentPricing): AgentActivity {
    if (row.subscriptionCost !== undefined || !(row.usage?.paidBy?.kind === 'subscription' || (row.attempts ?? []).some((attempt) => attempt.paidBy?.kind === 'subscription'))) return row;
    const { subscriptionCost } = runCost(row, pricing);
    return subscriptionCost === undefined ? row : { ...row, subscriptionCost };
}

/** Whether a row counts in the totals: not a trial, and paid by a key (a subscription is a fixed cost). */
const spends = (row: AgentActivity) => !row.trial && typeof row.cost === 'number' && row.cost > 0;

/** CR-069: the costs not real of a month (the runs on a subscription at their cost of use), per subscription and project. */
export type SubscriptionSpend = { total: number; keys: Record<string, number>; projects: Record<string, number> };

/**
 * The spend of a month, per key that paid and per project: the real one, the budgets and the alerts count only it.
 * CR-069: `subscription`, the costs not real of the runs on a subscription, apart.
 */
export function monthlySpend(rows: readonly AgentActivity[], month: string): { total: number; keys: Record<string, number>; projects: Record<string, number>; unpriced: number; subscription: SubscriptionSpend } {
    const keys: Record<string, number> = {};
    const projects: Record<string, number> = {};
    let total = 0;
    let unpriced = 0;
    const subscription: SubscriptionSpend = { total: 0, keys: {}, projects: {} };
    for (const row of rows) {
        if (row.trial || monthOf(row.at) !== month) continue;
        if (row.unpriced) unpriced += 1;
        if (row.subscriptionCost) {
            subscription.total += row.subscriptionCost;
            const paid = row.usage.paidBy?.kind === 'subscription' ? row.usage.paidBy : [...row.attempts].reverse().find((item) => item.paidBy?.kind === 'subscription')?.paidBy;
            if (paid) subscription.keys[paidByKey(paid)] = (subscription.keys[paidByKey(paid)] ?? 0) + row.subscriptionCost;
            const project = projectBudgetKey(row.context);
            if (project) subscription.projects[project] = (subscription.projects[project] ?? 0) + row.subscriptionCost;
        }
        if (!spends(row)) continue;
        const cost = row.cost!;
        total += cost;
        // Each attempt is paid by its own key: the cost goes to the key of the answer kept (else the last one).
        const paid = row.usage.paidBy ?? [...row.attempts].reverse().find((item) => item.paidBy)?.paidBy;
        if (paid && paid.kind === 'key') keys[paidByKey(paid)] = (keys[paidByKey(paid)] ?? 0) + cost;
        const project = projectBudgetKey(row.context);
        if (project) projects[project] = (projects[project] ?? 0) + cost;
    }
    const round = (value: number) => Math.round(value * 1e6) / 1e6;
    return {
        total: round(total),
        keys: Object.fromEntries(Object.entries(keys).map(([key, value]) => [key, round(value)])),
        projects: Object.fromEntries(Object.entries(projects).map(([key, value]) => [key, round(value)])),
        unpriced,
        subscription: {
            total: round(subscription.total),
            keys: Object.fromEntries(Object.entries(subscription.keys).map(([key, value]) => [key, round(value)])),
            projects: Object.fromEntries(Object.entries(subscription.projects).map(([key, value]) => [key, round(value)])),
        },
    };
}

/** Per agent, of the first calls of the runs of a day: how many went to the fallback model. */
export function fallbackRates(rows: readonly AgentActivity[], day: string): Record<string, { runs: number; fallbacks: number; rate: number }> {
    const out: Record<string, { runs: number; fallbacks: number; rate: number }> = {};
    for (const row of rows) {
        if (row.trial || dayOf(row.at) !== day || !row.attempts.length) continue;
        const entry = (out[row.agent] ??= { runs: 0, fallbacks: 0, rate: 0 });
        entry.runs += 1;
        if (row.attempts.some((attempt) => attempt.fallback)) entry.fallbacks += 1;
    }
    for (const entry of Object.values(out)) entry.rate = entry.runs ? entry.fallbacks / entry.runs : 0;
    return out;
}

/** The words of the text values of an input, lowercased, of 3 letters or more. */
function wordsOf(value: unknown, into: Set<string> = new Set()): Set<string> {
    if (typeof value === 'string') {
        for (const word of value.toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (word.length >= 3) into.add(word);
    } else if (Array.isArray(value)) value.forEach((item) => wordsOf(item, into));
    else if (value && typeof value === 'object') Object.values(value).forEach((item) => wordsOf(item, into));
    return into;
}

/** How alike two inputs are, 0–1: the overlap of their words (Jaccard). The default of `similarity`. */
export function inputSimilarity(a: Record<string, unknown>, b: Record<string, unknown>): number {
    const left = wordsOf(a);
    const right = wordsOf(b);
    if (!left.size || !right.size) return 0;
    let shared = 0;
    for (const word of left) if (right.has(word)) shared += 1;
    return shared / (left.size + right.size - shared);
}

/**
 * The examples for a run: of the latest corrections (newest first), the most alike its input, at most `max`, the most
 * recent winning a tie.
 */
export function pickExamples(
    input: Record<string, unknown>,
    corrections: readonly AgentCorrection[],
    options: { max?: number; latest?: number; similarity?: (input: Record<string, unknown>, other: Record<string, unknown>) => number } = {},
): AgentCorrection[] {
    const latest = [...corrections].sort((a, b) => b.at.localeCompare(a.at)).slice(0, options.latest ?? 60);
    const similarity = options.similarity ?? inputSimilarity;
    return latest
        .map((correction, index) => ({ correction, index, score: similarity(input, correction.input) }))
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, options.max ?? 5)
        .map((item) => item.correction);
}

/** The guidelines and the examples as the system prompt gets them, after the instruction. */
export function learningSections(guidelines: readonly string[], examples: readonly AgentCorrection[], labels: { guidelines: string; examples: string }): string[] {
    const out: string[] = [];
    if (guidelines.length) out.push(`\n\n${labels.guidelines}\n${guidelines.map((line) => `- ${line}`).join('\n')}`);
    if (examples.length) out.push(`\n\n${labels.examples}\n${examples.map((example) => JSON.stringify({ input: example.input, result: example.corrected })).join('\n')}`);
    return out;
}
