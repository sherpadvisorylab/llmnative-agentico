// CR-036: what Agentico keeps of the runs of its agents on the server (phase 4 of docs/piano-riordino.md, the port of
// what the first app on the server did for itself): one row per run, its cost, the budgets and their alerts, the queue
// of runs a person reviews, the corrections that come back as examples, the guidelines in force, and the Reviewer that
// proposes new ones from the corrections. What stays of the app comes in through options: its price list, how alike
// two cases are, what makes two answers the same choice, what it does with an alert or a decision.
import { canonicalJson, type AgentSpec, type AgentSpecCommand } from '../domain/agentSpec';
import { agentSchemaError } from '../domain/agentSchema';
import { isRunSettled, isWorkflowWait, type AgentPaidBy, type AgentRun, type AgentRunContext, type AgentRunRequest } from '../domain/agentRun';
import {
    dayOf, fallbackRates, learningScope, learningSections, monthOf, monthlySpend, paidByKey, pickExamples, projectBudgetKey, runCost, withSubscriptionCost,
    type AgentActivity, type AgentAlert, type AgentBudgets, type AgentCorrection, type AgentGuidelines, type AgentPricing, type AgentProposal, type AgentReview,
} from '../domain/agentActivity';
import { agenticoLearningPromptsEn, type AgenticoLearningPrompts } from '../domain/prompts';
import { cleanProjectModels, type AgentModelChoice, type AgentProjectModels } from '../domain/projectModels';
import type { AgenticoRecords } from './ports';
import { queryRecords } from './stores';
import type { AgentServerTool } from './agents';

export const ACTIVITY = 'agentico_activity';
/** CR-081: the outcomes a row keeps (a write held, `needs-approval`, can still run on). */
const ENDED = new Set<string>(['ok', 'below-threshold', 'error', 'cancelled']);
export const REVIEWS = 'agentico_reviews';
export const CORRECTIONS = 'agentico_corrections';
export const GUIDELINES = 'agentico_guidelines';
export const PROPOSALS = 'agentico_proposals';
export const ALERTS = 'agentico_alerts';
export const BUDGETS = 'agentico_budgets';
/** CR-038: the models of a project (its key: `organization/project`, as the budgets). */
export const MODELS = 'agentico_models';

/** The agent of Agentico that proposes guidelines from the corrections (the Reviewer). */
export const REVIEWER_AGENT = 'agenticoReviewer';

/** CR-047: where a budget alerts before its cap when nobody says otherwise (the server's options may change it). */
export const DEFAULT_THRESHOLDS = [80];
/** At the cap the triggers stop: that alert is always written. */
const CAP = 100;
const withCap = (thresholds: readonly number[]) => [...new Set([...thresholds.filter((value) => value < CAP), CAP])].sort((a, b) => a - b);
const DEFAULT_FALLBACK_RATE = 0.2;
const DAY = 86_400_000;

/** Who reads: the platform sees the app, an admin its organization, a member only the runs they started. */
export interface AgentActivityViewer {
    organization?: string;
    /** Absent: all of the organization (or of the app). */
    user?: string;
    platform?: boolean;
}

export interface AgentActivityFilter {
    agent?: string;
    callerKind?: 'trigger' | 'chat' | 'user';
    status?: AgentRun['status'];
    project?: string;
    /** CR-064: the role a generic agent worked as (`context.role`). */
    role?: string;
    /** CR-067: the record a workflow works on (`context.refs.object`, e.g. `owner/repo#9`). */
    object?: string;
    /** ISO times, inclusive. */
    from?: string;
    to?: string;
    /** Trials too (default: not). */
    trials?: boolean;
    limit?: number;
}

/** The budgets of an organization as kept (`-`: an app without organizations). */
type BudgetsRecord = AgentBudgets & { id: string; updatedAt?: string; updatedBy?: string };

export type AgentActivityOptions = {
    records: AgenticoRecords;
    /** The card of an agent where the request is: to check a correction against its schema, and for the Reviewer. */
    card?: (id: string, request: AgentRunRequest) => AgentSpec | undefined | Promise<AgentSpec | undefined>;
    /** The tools of the app on the server: approving a `needs-approval` runs the writes held back with them. */
    tools?: readonly AgentServerTool[];
    pricing?: AgentPricing;
    /**
     * Whether a trigger's run below the threshold or with writes held back enters the review queue (default true).
     * Off for an app that keeps its own queue of those cases: the row is written all the same, without `reviewId`.
     */
    queue?: boolean;
    /**
     * What the budget of a project does once spent (default `'stop'`): `'stop'` stops a trigger's runs (a person goes on
     * having confirmed); `'alert'` only raises the alerts, the runs go on (an app whose agents must not stop).
     */
    budgets?: 'stop' | 'alert';
    /**
     * CR-047: the percentages of a budget an alert is written at before its cap, for the projects that do not set
     * their own and for the keys (default 80). The cap (100) always alerts.
     */
    thresholds?: number[];
    /** Days a row is kept (default 90). */
    retentionDays?: number;
    /** The examples in the prompt: at most `max` (default 5) of the `latest` corrections (default 60); 0 turns them off. */
    examples?: { max?: number; latest?: number };
    /** How alike two inputs are, 0–1 (default: the overlap of their words). */
    similarity?: (input: Record<string, unknown>, other: Record<string, unknown>) => number;
    /** What makes two answers the same choice, for the Reviewer and its trial (default: the same JSON). */
    choiceOf?: (agent: string, result: unknown) => unknown;
    /** The Reviewer: errors it needs (3), lines it proposes (10, of 300 characters), cases of its trial (20), its model. */
    reviewer?: { minErrors?: number; maxLines?: number; maxChars?: number; trialCases?: number; model?: string };
    learningPrompts?: AgenticoLearningPrompts;
    /** An alert to tell people about (a mail): it is kept as told only when this does not fail. */
    onAlert?: (alert: AgentAlert) => Promise<void>;
    /** A decision on a review, for the app to update its records. */
    onReview?: (review: AgentReview, row: AgentActivity) => Promise<void>;
    now?: () => Date;
    log?: (event: string, details: Record<string, unknown>) => void;
};

export class AgentActivityError extends Error {
    constructor(readonly code: 'not-found' | 'invalid' | 'conflict', message: string) {
        super(message);
    }
}

const organizationKey = (organization: string | undefined) => organization ?? '-';
/** An amount in USD and its limit in a currency, to the cent. */
const displayAmounts = (currency: { code: string; perUsd: number }, value: number, limit: number) => ({
    code: currency.code,
    perUsd: currency.perUsd,
    value: Math.round(value * currency.perUsd * 100) / 100,
    limit: Math.round(limit * currency.perUsd * 100) / 100,
});
const json = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const random = () => Math.random().toString(36).slice(2, 10);

/** The card of the Reviewer: a declarative agent, its instruction from the learning prompts. */
export function reviewerCard(prompts: AgenticoLearningPrompts = agenticoLearningPromptsEn, limits: { maxLines?: number; maxChars?: number; model?: string } = {}): AgentSpec {
    const max = limits.maxLines ?? 10;
    const chars = limits.maxChars ?? 300;
    return {
        id: REVIEWER_AGENT,
        label: 'Reviewer',
        description: 'Proposes guidelines for an agent from the corrections of people.',
        version: '1',
        commands: [{
            name: 'propose',
            summary: 'Proposes guidelines from the corrected cases',
            instruction: prompts.reviewerInstruction.replace('{max}', String(max)).replace('{chars}', String(chars)),
            inputSchema: {
                type: 'object',
                required: ['agent', 'instruction', 'cases'],
                properties: {
                    agent: { type: 'string' },
                    instruction: { type: 'string' },
                    guidelines: { type: 'array', items: { type: 'string' } },
                    cases: { type: 'array', items: { type: 'object' } },
                },
            },
            outputSchema: {
                type: 'object',
                required: ['lines'],
                properties: { lines: { type: 'array', items: { type: 'string' } } },
            },
        }],
        defaults: { ...(limits.model ? { model: limits.model } : {}), threshold: 0, retries: 1 },
    };
}

export function createActivity(options: AgentActivityOptions) {
    const { records } = options;
    const now = options.now ?? (() => new Date());
    const log = options.log ?? (() => undefined);
    const prompts = options.learningPrompts ?? agenticoLearningPromptsEn;
    const choiceOf = options.choiceOf ?? ((_agent: string, result: unknown) => canonicalJson(result ?? null));
    const sameChoice = (agent: string, a: unknown, b: unknown) => canonicalJson(choiceOf(agent, a) ?? null) === canonicalJson(choiceOf(agent, b) ?? null);

    // CR-068: who listens to the rows written (the streams of the chats that follow objects).
    const listeners = new Set<(row: AgentActivity) => void>();
    const changed = (row: AgentActivity) => {
        for (const listener of [...listeners]) {
            try { listener(row); } catch { /* a listener that fails does not stop the others */ }
        }
    };

    const visible = (row: { context?: AgentRunContext; organization?: string; caller?: AgentActivity['caller'] }, viewer: AgentActivityViewer) => {
        const organization = row.context ? row.context.organization : row.organization;
        if (!viewer.platform && organization !== viewer.organization) return false;
        // CR-057: the runs of a workflow are of the organization: every member sees them.
        if (viewer.user && row.caller && !(row.caller.kind === 'trigger' && row.caller.id.startsWith('workflow:')) && (row.caller.kind === 'trigger' || row.caller.id !== viewer.user)) return false;
        return true;
    };

    async function budgetsOf(organization: string | undefined): Promise<BudgetsRecord> {
        const record = (await records.get<BudgetsRecord & { thresholds?: number[] }>(BUDGETS, organizationKey(organization))) ?? { id: organizationKey(organization) };
        if (record.thresholds === undefined) return record;
        // CR-048: the thresholds of the organization, kept before, become those of each project with a budget (where
        // they applied), once; the record is written back without them.
        const { thresholds, ...rest } = record;
        const own = { ...(rest.projectThresholds ?? {}) };
        if (Array.isArray(thresholds) && thresholds.length) for (const key of Object.keys(rest.projects ?? {})) own[key] ??= [...thresholds].sort((a, b) => a - b);
        const moved: BudgetsRecord = { ...rest, ...(Object.keys(own).length ? { projectThresholds: own } : {}) };
        await records.put<BudgetsRecord>(BUDGETS, moved);
        return moved;
    }

    /** The rows of an organization since a time (the totals and the alerts). */
    async function rowsSince(organization: string | undefined, since: string, viewerAll = false): Promise<AgentActivity[]> {
        const read = await queryRecords<AgentActivity>(records, ACTIVITY, { ...(viewerAll ? {} : organization ? { where: { 'context.organization': organization } } : {}), since: { field: 'at', value: since } });
        // CR-069: the rows written before their cost not real was kept, with it.
        const rows = read.map((row) => withSubscriptionCost(row, options.pricing));
        return viewerAll || organization ? rows : rows.filter((row) => !row.context?.organization);
    }

    async function spendOf(organization: string | undefined, month = monthOf(now().toISOString())) {
        return monthlySpend(await rowsSince(organization, `${month}-01T00:00:00.000Z`), month);
    }

    // ── The activity log ──

    /**
     * CR-056: whether a run goes into the review queue: a trigger's below the threshold or with writes held back, and
     * every run on the runner whose writes wait for a person (the chat shows it too).
     */
    const queued = (run: AgentRun, caller: AgentRunRequest['caller']) => options.queue !== false
        && ((caller.kind === 'trigger' && (run.status === 'below-threshold' || run.status === 'needs-approval')) || (Boolean(run.runner) && run.status === 'needs-approval'));

    const reviewOf = (id: string, run: AgentRun, context: AgentRunContext): AgentReview => ({
        id: `r-${id}`,
        activityId: id,
        agent: run.agent,
        command: run.command,
        reason: run.status === 'needs-approval' ? 'needs-approval' : 'below-threshold',
        ...(context.organization ? { organization: context.organization } : {}),
        ...(context.project ? { project: context.project } : {}),
        ...(context.refs ? { refs: context.refs } : {}),
        status: 'open',
        at: run.at,
    });

    /** CR-056: who runs the decisions on the writes a runner holds (the packages of the server). */
    let runnerDecision: ((row: AgentActivity, decision: { approved: boolean; by: string; reason?: string }) => Promise<void>) | null = null;

    /** A run, written as one row (and into the queue when a trigger's needs a person). Never throws. */
    async function record(run: AgentRun, request: AgentRunRequest, input: Record<string, unknown>): Promise<AgentActivity | null> {
        try {
            const trial = Boolean(request.options?.trial);
            const { preview: _preview, replayed: _replayed, ...kept } = run;
            const id = `${run.at.replace(/[^0-9]/g, '').slice(0, 14)}-${run.runId ? run.runId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) : random()}`;
            const row: AgentActivity = json({
                ...kept,
                id,
                caller: request.caller,
                context: request.context ?? {},
                input,
                ...runCost(run, options.pricing),
                ...(trial ? { trial: true } : {}),
            });
            if (!trial && queued(run, request.caller)) {
                const review = reviewOf(id, run, request.context ?? {});
                await records.put(REVIEWS, review);
                row.reviewId = review.id;
            }
            await records.put(ACTIVITY, row);
            changed(row);
            return row;
        } catch (failure) {
            log('agent activity not saved', { agent: run.agent, error: String(failure) });
            return null;
        }
    }

    /**
     * CR-056: the outcome of a run on the runner that came later (or changed: queued, running, waiting for a person,
     * ended), written on its row. Waiting for a person puts it in the queue; ended, its review still open is closed
     * (decided in the chat). Never throws.
     */
    async function update(id: string, run: AgentRun, decidedBy?: string): Promise<AgentActivity | null> {
        try {
            const row = await records.get<AgentActivity>(ACTIVITY, id);
            if (!row) return null;
            // CR-081: a row with its outcome never goes back in line (an old copy of the run read late).
            if (ENDED.has(row.status) && !isRunSettled(run.status)) return row;
            const { preview: _preview, replayed: _replayed, activityId: _activityId, reviewId: _reviewId, ...kept } = run;
            const next: AgentActivity = json({ ...row, ...kept, id, at: row.at, caller: row.caller, context: row.context, input: row.input, ...runCost(run, options.pricing) });
            if (!row.trial && !row.reviewId && queued(run, row.caller)) {
                const review = reviewOf(id, run, row.context);
                await records.put(REVIEWS, review);
                next.reviewId = review.id;
            } else if (row.reviewId && run.status !== 'needs-approval' && run.status !== 'queued' && run.status !== 'running') {
                const review = await records.get<AgentReview>(REVIEWS, row.reviewId);
                if (review?.status === 'open' && review.reason === 'needs-approval') {
                    const approved = (run.writes ?? []).some((write) => write.status === 'done' || write.status === 'failed');
                    await records.put(REVIEWS, { ...review, status: approved ? 'approved' : 'discarded', decidedBy: decidedBy ?? 'chat', decidedAt: now().toISOString() });
                }
            }
            await records.put(ACTIVITY, next);
            changed(next);
            return next;
        } catch (failure) {
            log('agent activity not updated', { agent: run.agent, error: String(failure) });
            return null;
        }
    }

    async function list(viewer: AgentActivityViewer, filter: AgentActivityFilter = {}): Promise<AgentActivity[]> {
        const where: Record<string, string> = {};
        if (!viewer.platform && viewer.organization) where['context.organization'] = viewer.organization;
        if (filter.agent) where.agent = filter.agent;
        if (filter.status) where.status = filter.status;
        if (filter.callerKind) where['caller.kind'] = filter.callerKind;
        if (filter.project) where['context.project'] = filter.project;
        if (filter.role) where['context.role'] = filter.role;
        if (filter.object) where['context.refs.object'] = filter.object;
        const rows = await queryRecords<AgentActivity>(records, ACTIVITY, {
            where,
            ...(filter.from ? { since: { field: 'at', value: filter.from } } : {}),
            order: { field: 'at', direction: 'desc' },
        });
        const limit = Math.min(Math.max(filter.limit ?? 100, 1), 500);
        // CR-059: a run of a workflow tried again (under `failuresToError`) is no error of the log.
        return rows.filter((row) => visible(row, viewer) && (filter.trials || !row.trial) && (!filter.to || row.at <= filter.to) && !(filter.status === 'error' && isWorkflowWait(row))).slice(0, limit).map((row) => withSubscriptionCost(row, options.pricing));
    }

    async function get(id: string, viewer: AgentActivityViewer): Promise<AgentActivity | null> {
        const row = await records.get<AgentActivity>(ACTIVITY, id);
        return row && visible(row, viewer) ? withSubscriptionCost(row, options.pricing) : null;
    }

    /** The rows older than the retention, deleted. */
    async function purge(): Promise<number> {
        const cutoff = new Date(now().getTime() - (options.retentionDays ?? 90) * DAY).toISOString();
        const old = (await records.list<AgentActivity>(ACTIVITY)).filter((row) => row.at < cutoff);
        for (const row of old) await records.delete(ACTIVITY, row.id);
        if (old.length) log('agent activity purged', { rows: old.length });
        return old.length;
    }

    /** What has one of these references (a person to anonymize): rows, corrections and reviews, deleted. */
    async function forget(refs: Record<string, string>): Promise<{ activity: number; corrections: number; reviews: number }> {
        const pairs = Object.entries(refs);
        const has = (given?: Record<string, string>) => Boolean(given) && pairs.some(([key, value]) => given![key] === value);
        const counts = { activity: 0, corrections: 0, reviews: 0 };
        for (const row of await records.list<AgentActivity>(ACTIVITY)) if (has(row.context?.refs)) { await records.delete(ACTIVITY, row.id); counts.activity += 1; }
        for (const item of await records.list<AgentCorrection>(CORRECTIONS)) if (has(item.refs)) { await records.delete(CORRECTIONS, item.id); counts.corrections += 1; }
        for (const item of await records.list<AgentReview>(REVIEWS)) if (has(item.refs)) { await records.delete(REVIEWS, item.id); counts.reviews += 1; }
        log('agent activity forgotten', counts);
        return counts;
    }

    // ── Budgets ──

    /** Whether the project of a request is at its monthly budget (a trial never is). */
    async function overBudget(request: AgentRunRequest): Promise<boolean> {
        const project = projectBudgetKey(request.context);
        if (!project || request.options?.trial || options.budgets === 'alert') return false;
        const limit = (await budgetsOf(request.context?.organization)).projects?.[project];
        if (typeof limit !== 'number') return false;
        return ((await spendOf(request.context?.organization)).projects[project] ?? 0) >= limit;
    }

    /** Whether a key may still pay this month (a subscription always may: a fixed cost). */
    async function keyAvailable(paidBy: AgentPaidBy, organization?: string): Promise<boolean> {
        if (paidBy.kind === 'subscription') return true;
        const key = paidByKey(paidBy);
        const limit = (await budgetsOf(organization)).keys?.[key];
        if (typeof limit !== 'number') return true;
        return ((await spendOf(organization)).keys[key] ?? 0) < limit;
    }

    async function getBudgets(organization: string | undefined) {
        const { id: _id, ...budgets } = await budgetsOf(organization);
        // CR-047: the thresholds a project without its own alerts at (the cap aside), for the panel.
        return { budgets, spend: await spendOf(organization), defaultThresholds: (options.thresholds?.length ? options.thresholds : DEFAULT_THRESHOLDS).filter((value) => value < CAP) };
    }

    async function setBudgets(organization: string | undefined, given: AgentBudgets, by: string): Promise<void> {
        const amounts = (value: unknown) => {
            if (value === undefined) return undefined;
            if (!value || typeof value !== 'object') throw new AgentActivityError('invalid', 'a map of amounts');
            const out: Record<string, number> = {};
            for (const [key, amount] of Object.entries(value as Record<string, unknown>)) {
                if (typeof amount !== 'number' || !Number.isFinite(amount) || amount < 0) throw new AgentActivityError('invalid', `${key}: an amount of 0 or more`);
                out[key.slice(0, 200)] = amount;
            }
            return out;
        };
        const percentages = (value: unknown, where: string): number[] | undefined => {
            if (value === undefined || value === null) return undefined;
            if (!Array.isArray(value) || value.length > 10 || value.some((item) => typeof item !== 'number' || !Number.isFinite(item) || item <= 0 || item > 1000)) {
                throw new AgentActivityError('invalid', `${where}: percentages`);
            }
            return [...new Set(value as number[])].sort((a, b) => a - b);
        };
        // CR-048: the thresholds are of each project (projectThresholds); those of the organization are gone, refused.
        if ((given as Record<string, unknown>).thresholds !== undefined) throw new AgentActivityError('invalid', 'thresholds: per project now (projectThresholds)');
        let projectThresholds: Record<string, number[]> | undefined;
        if (given.projectThresholds !== undefined && given.projectThresholds !== null) {
            if (typeof given.projectThresholds !== 'object' || Array.isArray(given.projectThresholds)) throw new AgentActivityError('invalid', 'projectThresholds: a map by project');
            projectThresholds = {};
            for (const [key, value] of Object.entries(given.projectThresholds as Record<string, unknown>)) {
                const list = percentages(value, `projectThresholds.${key}`);
                if (list) projectThresholds[key.slice(0, 200)] = list;
            }
            if (!Object.keys(projectThresholds).length) projectThresholds = undefined;
        }
        const currency = given.currency;
        if (currency !== undefined && (!currency || typeof currency !== 'object' || typeof currency.code !== 'string' || !/^[A-Z]{3}$/.test(currency.code)
            || typeof currency.perUsd !== 'number' || !Number.isFinite(currency.perUsd) || currency.perUsd <= 0 || currency.perUsd > 100000)) {
            throw new AgentActivityError('invalid', 'currency: a code of three letters and a rate from USD above 0');
        }
        const keys = amounts(given.keys);
        const projects = amounts(given.projects);
        const rates = amounts(given.fallbackRates);
        await records.put<BudgetsRecord>(BUDGETS, {
            id: organizationKey(organization),
            ...(keys ? { keys } : {}),
            ...(projects ? { projects } : {}),
            ...(projectThresholds ? { projectThresholds } : {}),
            ...(rates ? { fallbackRates: rates } : {}),
            ...(currency && currency.code !== 'USD' ? { currency: { code: currency.code, perUsd: currency.perUsd } } : {}),
            updatedAt: now().toISOString(),
            updatedBy: by,
        });
    }

    // ── The models of a project (CR-038) ──

    type ModelsRecord = AgentProjectModels & { id: string; updatedAt?: string; updatedBy?: string };

    /** The models of a project (by its key), as saved; empty when none. */
    async function getModels(project: string): Promise<AgentProjectModels> {
        const saved = await records.get<ModelsRecord>(MODELS, project);
        if (!saved) return {};
        const { id: _id, updatedAt: _at, updatedBy: _by, ...models } = saved;
        return models;
    }

    async function setModels(project: string, given: unknown, by: string): Promise<AgentProjectModels> {
        if (!project || project.length > 300) throw new AgentActivityError('invalid', 'project: its key');
        let models: AgentProjectModels;
        try {
            models = cleanProjectModels(given);
        } catch (failure) {
            throw new AgentActivityError('invalid', String((failure as Error).message));
        }
        await records.put<ModelsRecord>(MODELS, { id: project, ...models, updatedAt: now().toISOString(), updatedBy: by });
        return models;
    }

    /** The row of an agent in the models of the project of a request (absent: none). */
    async function modelsFor(agent: string, request: AgentRunRequest): Promise<AgentModelChoice | undefined> {
        const project = projectBudgetKey(request.context);
        if (!project) return undefined;
        return (await getModels(project)).agents?.[agent];
    }

    /** The runs of an agent in the project of a request that went to the fallback model today (UTC). */
    async function fallbacksToday(agent: string, request: AgentRunRequest): Promise<number> {
        const project = projectBudgetKey(request.context);
        const today = dayOf(now().toISOString());
        const rows = await rowsSince(request.context?.organization, `${today}T00:00:00.000Z`);
        return rows.filter((row) => !row.trial && row.agent === agent && projectBudgetKey(row.context) === project && row.attempts.some((attempt) => attempt.fallback)).length;
    }

    // ── Alerts ──

    /** An alert written once: told to the app first, kept only when that did not fail (tried again next time). */
    async function raise(alert: AgentAlert): Promise<boolean> {
        if (await records.get<AgentAlert>(ALERTS, alert.id)) return false;
        if (options.onAlert) {
            try {
                await options.onAlert(alert);
            } catch (failure) {
                log('agent alert not told', { alert: alert.id, error: String(failure) });
                return false;
            }
        }
        await records.put(ALERTS, { ...alert, notifiedAt: now().toISOString() });
        return true;
    }

    /**
     * The alerts due now (the app calls it from its cron, e.g. every hour): the spend of every key and project with a
     * limit past its thresholds this month, and the agents whose share of fallbacks yesterday was above their rate.
     */
    async function checkAlerts(): Promise<AgentAlert[]> {
        const at = now();
        const month = monthOf(at.toISOString());
        const yesterday = dayOf(new Date(at.getTime() - DAY).toISOString());
        const since = [`${month}-01T00:00:00.000Z`, `${yesterday}T00:00:00.000Z`].sort()[0];
        const rows = await rowsSince(undefined, since, true);
        const organizations = new Set<string | undefined>(rows.map((row) => row.context?.organization));
        for (const budget of await records.list<BudgetsRecord>(BUDGETS)) organizations.add(budget.id === '-' ? undefined : budget.id);
        const raised: AgentAlert[] = [];
        for (const organization of organizations) {
            const own = rows.filter((row) => row.context?.organization === organization);
            const budgets = await budgetsOf(organization);
            const spend = monthlySpend(own, month);
            // CR-047: the thresholds of the server (else 80) for the keys and the projects without their own; the cap always.
            const fallback = withCap(options.thresholds?.length ? options.thresholds : DEFAULT_THRESHOLDS);
            type Target = [string, number, number, string | undefined, number[]];
            const targets: Target[] = [
                ...Object.entries(budgets.keys ?? {}).map(([key, limit]): Target => [`key:${key}`, spend.keys[key] ?? 0, limit, undefined, fallback]),
                ...Object.entries(budgets.projects ?? {}).map(([key, limit]): Target => [`project:${key}`, spend.projects[key] ?? 0, limit, key.includes('/') ? key.split('/')[1] : key, budgets.projectThresholds?.[key]?.length ? withCap(budgets.projectThresholds[key]) : fallback]),
            ];
            for (const [target, spent, limit, project, thresholds] of targets) {
                if (!(limit > 0)) continue;
                const percent = (spent / limit) * 100;
                // Only the highest threshold crossed: three mails at once say nothing more than one.
                const crossed = thresholds.filter((threshold) => percent >= threshold).at(-1);
                if (crossed === undefined) continue;
                const alert: AgentAlert = {
                    id: `spend:${month}:${organizationKey(organization)}:${target}:${crossed}`,
                    kind: 'spend',
                    target,
                    ...(organization ? { organization } : {}),
                    ...(project ? { project } : {}),
                    // To the millionth of a dollar: a small budget spends less than a cent.
                    value: Math.round(spent * 1_000_000) / 1_000_000,
                    limit,
                    threshold: crossed,
                    // CR-038: the amounts in the currency of the organization too, for the mails of the app.
                    ...(budgets.currency ? { display: displayAmounts(budgets.currency, spent, limit) } : {}),
                    at: at.toISOString(),
                };
                if (await raise(alert)) raised.push(alert);
            }
            for (const [agent, day] of Object.entries(fallbackRates(own, yesterday))) {
                const rate = budgets.fallbackRates?.[agent] ?? DEFAULT_FALLBACK_RATE;
                if (day.rate <= rate) continue;
                const alert: AgentAlert = {
                    id: `fallbacks:${yesterday}:${organizationKey(organization)}:${agent}`,
                    kind: 'fallbacks',
                    target: agent,
                    ...(organization ? { organization } : {}),
                    value: Math.round(day.rate * 1000) / 1000,
                    limit: rate,
                    at: at.toISOString(),
                };
                if (await raise(alert)) raised.push(alert);
            }
        }
        return raised;
    }

    async function alerts(viewer: AgentActivityViewer, open = true): Promise<AgentAlert[]> {
        return (await records.list<AgentAlert>(ALERTS))
            .filter((alert) => (viewer.platform || alert.organization === viewer.organization) && (!open || !alert.closedAt))
            .sort((a, b) => b.at.localeCompare(a.at));
    }

    async function closeAlert(id: string, viewer: AgentActivityViewer, by: string): Promise<void> {
        const alert = await records.get<AgentAlert>(ALERTS, id);
        if (!alert || !(viewer.platform || alert.organization === viewer.organization)) throw new AgentActivityError('not-found', 'alert not found');
        await records.put(ALERTS, { ...alert, closedAt: now().toISOString(), closedBy: by });
    }

    // ── Corrections, guidelines and the examples in the prompt ──

    async function commandOf(agent: string, command: string, context: AgentRunContext): Promise<AgentSpecCommand | undefined> {
        const card = options.card ? await options.card(agent, { agent, command, input: {}, context, caller: { kind: 'user', id: '-' } }) : undefined;
        return card?.commands.find((item) => item.name === command);
    }

    /** A correction kept (only added): the answer of the agent checked against the schema of its command, when known. */
    async function saveCorrection(given: Omit<AgentCorrection, 'id' | 'at'> & { at?: string }): Promise<AgentCorrection> {
        if (!given.agent || !given.command || !given.by) throw new AgentActivityError('invalid', 'agent, command and by');
        const command = await commandOf(given.agent, given.command, { ...(given.organization ? { organization: given.organization } : {}), ...(given.project ? { project: given.project } : {}) });
        if (command?.outputSchema) {
            const wrong = agentSchemaError(command.outputSchema, given.corrected, 'corrected');
            if (wrong) throw new AgentActivityError('invalid', wrong);
        }
        const correction: AgentCorrection = json({ ...given, id: `c-${Date.now().toString(36)}-${random()}`, at: given.at ?? now().toISOString() });
        await records.put(CORRECTIONS, correction);
        return correction;
    }

    async function correctionsOf(agent: string, command: string | undefined, scope: string): Promise<AgentCorrection[]> {
        return (await queryRecords<AgentCorrection>(records, CORRECTIONS, { where: { agent }, order: { field: 'at', direction: 'desc' } }))
            .filter((item) => (!command || item.command === command) && learningScope(item) === scope);
    }

    const guidelinesId = (agent: string, scope: string) => `${agent}@${scope}`;

    async function guidelines(agent: string, context: AgentRunContext | undefined): Promise<AgentGuidelines | null> {
        return records.get<AgentGuidelines>(GUIDELINES, guidelinesId(agent, learningScope(context)));
    }

    async function clearGuidelines(agent: string, context: AgentRunContext | undefined): Promise<void> {
        await records.delete(GUIDELINES, guidelinesId(agent, learningScope(context)));
    }

    /** What the prompt of a run gets from people: the guidelines in force (or those on trial) and the examples. */
    async function sections(input: { card: AgentSpec; command: AgentSpecCommand; request: AgentRunRequest; bounded: Record<string, unknown>; trial: boolean }): Promise<string[]> {
        if (input.card.id === REVIEWER_AGENT) return [];
        const lines = input.request.options?.guidelines ?? (await guidelines(input.card.id, input.request.context))?.lines ?? [];
        const max = options.examples?.max ?? 5;
        // A trial does not get examples: it measures the guidelines alone.
        const examples = input.trial || max <= 0
            ? []
            : pickExamples(input.bounded, await correctionsOf(input.card.id, input.command.name, learningScope(input.request.context)), {
                max,
                latest: options.examples?.latest ?? 60,
                ...(options.similarity ? { similarity: options.similarity } : {}),
            });
        return learningSections(lines, examples, { guidelines: prompts.guidelinesHeading, examples: prompts.examplesHeading });
    }

    // ── The review queue ──

    async function reviews(viewer: AgentActivityViewer, filter: { status?: AgentReview['status']; project?: string } = { status: 'open' }): Promise<AgentReview[]> {
        const where: Record<string, string> = {};
        if (!viewer.platform && viewer.organization) where.organization = viewer.organization;
        if (filter.status) where.status = filter.status;
        if (filter.project) where.project = filter.project;
        return (await queryRecords<AgentReview>(records, REVIEWS, { where, order: { field: 'at', direction: 'desc' } }))
            .filter((item) => viewer.platform || item.organization === viewer.organization);
    }

    async function openReview(id: string, viewer: AgentActivityViewer): Promise<{ review: AgentReview; row: AgentActivity }> {
        const review = await records.get<AgentReview>(REVIEWS, id);
        if (!review || !(viewer.platform || review.organization === viewer.organization)) throw new AgentActivityError('not-found', 'review not found');
        if (review.status !== 'open') throw new AgentActivityError('conflict', `already ${review.status}`);
        const row = await records.get<AgentActivity>(ACTIVITY, review.activityId);
        if (!row) throw new AgentActivityError('not-found', 'the run of the review is no longer kept');
        return { review, row };
    }

    async function decided(review: AgentReview, row: AgentActivity): Promise<AgentReview> {
        await records.put(REVIEWS, review);
        if (options.onReview) {
            try {
                await options.onReview(review, row);
            } catch (failure) {
                log('agent review not told', { review: review.id, error: String(failure) });
            }
        }
        return review;
    }

    /** Approve: a result below the threshold stands; the writes held back run, as the person who approved them. */
    async function approve(id: string, viewer: AgentActivityViewer, by: string): Promise<AgentReview> {
        const { review, row } = await openReview(id, viewer);
        const applied: NonNullable<AgentReview['applied']> = [];
        // CR-056: writes a runner holds run there; the agent answers again and its outcome comes on the row.
        if (review.reason === 'needs-approval' && row.runner) {
            if (!runnerDecision) throw new AgentActivityError('conflict', 'no runner to decide');
            await runnerDecision(row, { approved: true, by });
        } else if (review.reason === 'needs-approval') {
            const request: AgentRunRequest = { agent: row.agent, command: row.command, input: row.input, context: row.context, caller: { kind: 'user', id: by } };
            for (const write of row.writes ?? []) {
                const tool = options.tools?.find((item) => item.name === write.tool);
                if (!tool) {
                    applied.push({ tool: write.tool, ok: false, error: 'unknown tool' });
                    continue;
                }
                try {
                    const output = await tool.execute(write.input, { request });
                    // CR-049: an answer out of the contract of the tool is not applied as done.
                    const out = agentSchemaError(tool.outputSchema, output, `${write.tool} output`);
                    if (out) throw new Error(out);
                    applied.push({ tool: write.tool, ok: true, ...(output !== undefined ? { output: json(output) } : {}) });
                } catch (failure) {
                    applied.push({ tool: write.tool, ok: false, error: String((failure as Error)?.message ?? failure).slice(0, 300) });
                }
            }
        }
        return decided({ ...review, status: 'approved', decidedBy: by, decidedAt: now().toISOString(), ...(applied.length ? { applied } : {}) }, row);
    }

    /** Correct: the answer it should have given, checked against the schema, kept as a correction. */
    async function correct(id: string, viewer: AgentActivityViewer, by: string, corrected: unknown): Promise<AgentReview> {
        const { review, row } = await openReview(id, viewer);
        const correction = await correctionFor(row, corrected, by);
        return decided({ ...review, status: 'corrected', decidedBy: by, decidedAt: now().toISOString(), correctionId: correction.id }, row);
    }

    async function discard(id: string, viewer: AgentActivityViewer, by: string, reason?: string): Promise<AgentReview> {
        const { review, row } = await openReview(id, viewer);
        // CR-056: the writes a runner holds are skipped there, with why.
        if (review.reason === 'needs-approval' && row.runner) {
            if (!runnerDecision) throw new AgentActivityError('conflict', 'no runner to decide');
            await runnerDecision(row, { approved: false, by, ...(reason ? { reason } : {}) });
        }
        return decided({ ...review, status: 'discarded', decidedBy: by, decidedAt: now().toISOString() }, row);
    }

    /** A correction of a run of the log (from the queue or from its detail). */
    async function correctionFor(row: AgentActivity, corrected: unknown, by: string): Promise<AgentCorrection> {
        return saveCorrection({
            agent: row.agent,
            command: row.command,
            ...(row.context.organization ? { organization: row.context.organization } : {}),
            ...(row.context.project ? { project: row.context.project } : {}),
            activityId: row.id,
            input: row.input,
            ...(row.result !== undefined ? { original: row.result } : {}),
            corrected,
            by,
            ...(row.context.refs ? { refs: row.context.refs } : {}),
        });
    }

    // ── Proposals and the Reviewer ──

    async function proposals(agent: string, context: AgentRunContext | undefined, open = false): Promise<AgentProposal[]> {
        const scope = learningScope(context);
        return (await queryRecords<AgentProposal>(records, PROPOSALS, { where: { agent }, order: { field: 'at', direction: 'desc' } }))
            .filter((item) => item.scope === scope && (!open || item.status === 'open'));
    }

    async function propose(given: { agent: string; context?: AgentRunContext; proposed: string[]; reason: string; by: string; errors?: number; trial?: AgentProposal['trial'] }): Promise<AgentProposal> {
        const maxLines = options.reviewer?.maxLines ?? 10;
        const maxChars = options.reviewer?.maxChars ?? 300;
        const lines = given.proposed.map((line) => String(line).trim()).filter(Boolean);
        if (!lines.length) throw new AgentActivityError('invalid', 'no guidelines');
        if (lines.length > maxLines || lines.some((line) => line.length > maxChars)) throw new AgentActivityError('invalid', `at most ${maxLines} lines of ${maxChars} characters`);
        const proposal: AgentProposal = {
            id: `p-${Date.now().toString(36)}-${random()}`,
            agent: given.agent,
            scope: learningScope(given.context),
            current: (await guidelines(given.agent, given.context))?.lines ?? [],
            proposed: lines,
            reason: String(given.reason ?? '').slice(0, 1000),
            by: given.by,
            ...(given.errors !== undefined ? { errors: given.errors } : {}),
            ...(given.trial ? { trial: given.trial } : {}),
            status: 'open',
            at: now().toISOString(),
        };
        await records.put(PROPOSALS, proposal);
        return proposal;
    }

    async function decideProposal(id: string, context: AgentRunContext | undefined, approved: boolean, by: string): Promise<AgentProposal> {
        const proposal = await records.get<AgentProposal>(PROPOSALS, id);
        if (!proposal || proposal.scope !== learningScope(context)) throw new AgentActivityError('not-found', 'proposal not found');
        if (proposal.status !== 'open') throw new AgentActivityError('conflict', `already ${proposal.status}`);
        const at = now().toISOString();
        if (!approved) {
            const rejected: AgentProposal = { ...proposal, status: 'rejected', decidedBy: by, decidedAt: at };
            await records.put(PROPOSALS, rejected);
            return rejected;
        }
        const current = await guidelines(proposal.agent, context);
        await records.put<AgentGuidelines>(GUIDELINES, {
            id: guidelinesId(proposal.agent, proposal.scope),
            agent: proposal.agent,
            scope: proposal.scope,
            lines: proposal.proposed,
            ...(current ? { previous: current.lines } : {}),
            proposalId: proposal.id,
            approvedBy: by,
            approvedAt: at,
        });
        // The other open proposals were written against guidelines no longer in force.
        for (const other of await proposals(proposal.agent, context, true)) {
            if (other.id !== proposal.id) await records.put(PROPOSALS, { ...other, status: 'superseded', decidedBy: by, decidedAt: at });
        }
        const done: AgentProposal = { ...proposal, status: 'approved', decidedBy: by, decidedAt: at };
        await records.put(PROPOSALS, done);
        return done;
    }

    /**
     * The Reviewer on an agent where it runs: from the corrections since its last proposal, the errors (an answer a
     * person changed); with enough of them it asks for guidelines, tries the current and the proposed ones on the
     * cases already decided, and writes the proposal. `run` is the one contract (trials, its own agent).
     */
    async function reviewAgent(input: { agent: string; context?: AgentRunContext; by: string; run: (request: AgentRunRequest) => Promise<AgentRun> }): Promise<{ proposal?: AgentProposal; errors: number; skipped?: string }> {
        const context = input.context ?? {};
        const card = options.card ? await options.card(input.agent, { agent: input.agent, input: {}, context, caller: { kind: 'user', id: input.by } }) : undefined;
        const command = card?.commands.find((item) => typeof item.instruction === 'string');
        if (!card || !command) return { errors: 0, skipped: 'not a declarative agent' };
        const scope = learningScope(context);
        const last = (await proposals(input.agent, context)).find((item) => item.by === REVIEWER_AGENT);
        const all = await correctionsOf(input.agent, command.name, scope);
        const fresh = all.filter((item) => !last || item.at > last.at);
        const errors = fresh.filter((item) => item.original !== undefined && !sameChoice(input.agent, item.original, item.corrected));
        if (errors.length < (options.reviewer?.minErrors ?? 3)) return { errors: errors.length, skipped: 'not enough errors' };
        const current = (await guidelines(input.agent, context))?.lines ?? [];
        const caller = { kind: 'trigger' as const, id: REVIEWER_AGENT };
        const reviewerModel = options.reviewer?.model ?? card.defaults?.fallbackModel ?? card.defaults?.model;
        const asked = await input.run({
            agent: REVIEWER_AGENT,
            command: 'propose',
            input: {
                agent: input.agent,
                instruction: command.instruction!,
                guidelines: current,
                cases: errors.slice(0, 30).map((item) => ({ input: item.input, answer: item.original, decided: item.corrected })),
            },
            context,
            caller,
            // Its model: the one the app gives it, else the stronger model of the agent it reviews (its fallback).
            ...(reviewerModel ? { options: { model: reviewerModel } } : {}),
        });
        const lines = asked.status === 'ok' && asked.result && Array.isArray((asked.result as { lines?: unknown }).lines)
            ? ((asked.result as { lines: unknown[] }).lines.filter((line): line is string => typeof line === 'string'))
            : [];
        const maxLines = options.reviewer?.maxLines ?? 10;
        const maxChars = options.reviewer?.maxChars ?? 300;
        const proposed = lines.map((line) => line.trim()).filter(Boolean).slice(0, maxLines).map((line) => line.slice(0, maxChars));
        if (!proposed.length) return { errors: errors.length, skipped: asked.status === 'ok' ? 'no guidelines proposed' : `the reviewer gave ${asked.error ?? asked.status}` };

        // The trial: the cases already decided, answered with the current and with the proposed guidelines.
        const cases = all.slice(0, options.reviewer?.trialCases ?? 20);
        let before = 0;
        let after = 0;
        for (const item of cases) {
            for (const [lines, add] of [[current, () => { before += 1; }], [proposed, () => { after += 1; }]] as const) {
                const tried = await input.run({ agent: input.agent, command: command.name, input: item.input, context, caller, options: { trial: true, guidelines: [...lines] } });
                if (tried.status !== 'error' && sameChoice(input.agent, tried.result, item.corrected)) add();
            }
        }
        const proposal = await propose({ agent: input.agent, context, proposed, reason: asked.reason ?? '', by: REVIEWER_AGENT, errors: errors.length, trial: { cases: cases.length, before, after } });
        log('agent guidelines proposed', { agent: input.agent, scope, errors: errors.length, cases: cases.length, before, after });
        return { proposal, errors: errors.length };
    }

    // ── The overview ──

    /** The three totals of the overview (activity of 30 days, to review, spend and budget) and what is to do. */
    async function overview(viewer: AgentActivityViewer) {
        const at = now();
        const since = new Date(at.getTime() - 30 * DAY).toISOString();
        const rows = (await rowsSince(viewer.organization, since, Boolean(viewer.platform))).filter((row) => !row.trial && visible(row, viewer));
        const byStatus: Record<string, number> = {};
        // CR-039: the runs of each project (the table of the overview); '-' when a run has no project.
        const runsByProject: Record<string, number> = {};
        for (const row of rows) {
            byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
            runsByProject[row.context?.project ?? '-'] = (runsByProject[row.context?.project ?? '-'] ?? 0) + 1;
        }
        const open = viewer.user ? [] : await reviews(viewer, { status: 'open' });
        const byProject: Record<string, number> = {};
        for (const item of open) byProject[item.project ?? '-'] = (byProject[item.project ?? '-'] ?? 0) + 1;
        const budgets = viewer.user ? null : await getBudgets(viewer.organization);
        // CR-037: the currency of the organization, for every viewer (a member sees the cost of its runs in it).
        const currency = budgets ? budgets.budgets.currency : (await budgetsOf(viewer.organization)).currency;
        const openAlerts = viewer.user ? [] : await alerts(viewer, true);
        const openProposals = viewer.user ? [] : (await records.list<AgentProposal>(PROPOSALS)).filter((item) => item.status === 'open' && (viewer.platform || !viewer.organization || item.scope === viewer.organization || item.scope.startsWith(`${viewer.organization}/`)));
        return {
            activity: {
                runs: rows.length, byStatus, byProject: runsByProject,
                cost: Math.round(rows.reduce((sum, row) => sum + (row.cost ?? 0), 0) * 1e6) / 1e6,
                // CR-069: the runs on a subscription at their cost of use, apart (not real, out of the spend).
                subscriptionCost: Math.round(rows.reduce((sum, row) => sum + (row.subscriptionCost ?? 0), 0) * 1e6) / 1e6,
            },
            review: { open: open.length, byProject },
            ...(budgets ? { spend: budgets } : {}),
            ...(currency ? { currency } : {}),
            todo: [
                ...Object.entries(byProject).map(([project, count]) => ({ kind: 'review' as const, project, count })),
                ...openAlerts.map((alert) => ({ kind: 'alert' as const, id: alert.id, alert })),
                ...openProposals.map((proposal) => ({ kind: 'proposal' as const, id: proposal.id, agent: proposal.agent, scope: proposal.scope })),
            ],
        };
    }

    return {
        record,
        update,
        /** CR-068: called with every row written (a run that starts, changes or ends); returns the unsubscribe. */
        onChange(listener: (row: AgentActivity) => void): () => void {
            listeners.add(listener);
            return () => { listeners.delete(listener); };
        },
        /** CR-068: whether `viewer` sees `row` (as `list` would give it). */
        sees: (row: AgentActivity, viewer: AgentActivityViewer) => !row.trial && visible(row, viewer),
        /** CR-056: who runs the decisions on the writes a runner holds. */
        setRunnerDecision: (decide: typeof runnerDecision) => { runnerDecision = decide; },
        list,
        get,
        purge,
        forget,
        overBudget,
        keyAvailable,
        budgets: { get: getBudgets, set: setBudgets, spend: spendOf },
        models: { get: getModels, set: setModels, of: modelsFor, fallbacksToday },
        checkAlerts,
        alerts,
        closeAlert,
        corrections: { save: saveCorrection, forRun: correctionFor, list: correctionsOf },
        guidelines,
        clearGuidelines,
        sections,
        reviews,
        approve,
        correct,
        discard,
        proposals,
        propose,
        decideProposal,
        reviewAgent,
        overview,
        reviewerCard: () => reviewerCard(prompts, options.reviewer ?? {}),
    };
}

export type AgentActivityLog = ReturnType<typeof createActivity>;
