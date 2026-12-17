// CR-038: the models of a project (§6.8, Projects → edit) — one row for the chat and one per agent, each with its
// model, fallback, effort and (decision of 7/12/2026) its threshold, retries and daily cap of fallbacks. What a row
// does not say comes from the app (its `settings` hook, while it still has one), else from the card (`defaults`);
// the origin of every value is kept so the panel shows where it comes from.
import type { AgentDefaults } from './agentSpec';

export type AgentEffort = NonNullable<AgentDefaults['effort']>;

/** One row of the models of a project. Every field is optional: absent, the next source decides. */
export interface AgentModelChoice {
    model?: string;
    fallbackModel?: string;
    effort?: AgentEffort;
    /** 0–1. */
    threshold?: number;
    /** 0–10. */
    retries?: number;
    /** How many runs a day may go to the fallback model; past it the answer stays below the threshold. */
    fallbacksPerDay?: number;
}

/** The models of a project: the chat, and its agents by id. */
export interface AgentProjectModels {
    chat?: AgentModelChoice;
    agents?: Record<string, AgentModelChoice>;
}

export type AgentModelField = keyof AgentModelChoice;
export type AgentModelOrigin = 'request' | 'project' | 'app' | 'card' | 'default';

/** The values a run uses, with where each comes from. */
export interface ResolvedModelChoice {
    values: AgentModelChoice & { threshold: number; retries: number };
    origin: Partial<Record<AgentModelField, AgentModelOrigin>>;
}

export const DEFAULT_RETRIES = 2;
const EFFORTS: readonly AgentEffort[] = ['low', 'medium', 'high', 'max'];
const FIELDS: readonly AgentModelField[] = ['model', 'fallbackModel', 'effort', 'threshold', 'retries', 'fallbacksPerDay'];
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What is wrong with a row (null: fine). Empty strings and nulls count as absent. */
export function checkModelChoice(value: unknown, where = 'row'): string | null {
    if (!isRecord(value)) return `${where}: an object`;
    for (const [field, given] of Object.entries(value)) {
        if (given === undefined || given === null || given === '') continue;
        if (!FIELDS.includes(field as AgentModelField)) return `${where}.${field}: unknown`;
        if ((field === 'model' || field === 'fallbackModel') && (typeof given !== 'string' || given.length > 200)) return `${where}.${field}: a model reference`;
        if (field === 'effort' && !EFFORTS.includes(given as AgentEffort)) return `${where}.effort: ${EFFORTS.join(', ')}`;
        if (field === 'threshold' && (typeof given !== 'number' || !(given >= 0 && given <= 1))) return `${where}.threshold: from 0 to 1`;
        if (field === 'retries' && (typeof given !== 'number' || !Number.isInteger(given) || given < 0 || given > 10)) return `${where}.retries: a whole number from 0 to 10`;
        if (field === 'fallbacksPerDay' && (typeof given !== 'number' || !Number.isInteger(given) || given < 0 || given > 100000)) return `${where}.fallbacksPerDay: a whole number of 0 or more`;
    }
    return null;
}

/** A row without its absent values (null: nothing left). */
export function cleanModelChoice(value: AgentModelChoice | undefined): AgentModelChoice | null {
    if (!value) return null;
    const out: Record<string, unknown> = {};
    for (const field of FIELDS) {
        const given = value[field];
        if (given !== undefined && given !== null && given !== '') out[field] = typeof given === 'string' ? given.trim() : given;
    }
    return Object.keys(out).length ? (out as AgentModelChoice) : null;
}

/** The models of a project checked and cleaned; throws the first problem. */
export function cleanProjectModels(value: unknown): AgentProjectModels {
    if (!isRecord(value)) throw new Error('models: an object');
    const out: AgentProjectModels = {};
    if (value.chat !== undefined && value.chat !== null) {
        const wrong = checkModelChoice(value.chat, 'chat');
        if (wrong) throw new Error(wrong);
        const chat = cleanModelChoice(value.chat as AgentModelChoice);
        if (chat) out.chat = chat;
    }
    if (value.agents !== undefined && value.agents !== null) {
        if (!isRecord(value.agents)) throw new Error('agents: a map by agent id');
        const agents: Record<string, AgentModelChoice> = {};
        for (const [id, row] of Object.entries(value.agents)) {
            if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(id)) throw new Error(`agents.${id}: not an agent id`);
            const wrong = checkModelChoice(row, `agents.${id}`);
            if (wrong) throw new Error(wrong);
            const clean = cleanModelChoice(row as AgentModelChoice);
            if (clean) agents[id] = clean;
        }
        if (Object.keys(agents).length) out.agents = agents;
    }
    return out;
}

/**
 * The values of a run: the request (a model or effort chosen for it), then the project, then the app, then the
 * card; the retries default to 2 and the threshold to 0.
 */
export function resolveModelChoice(sources: { request?: AgentModelChoice; project?: AgentModelChoice; app?: AgentModelChoice; card?: AgentDefaults }): ResolvedModelChoice {
    const order: Array<[AgentModelOrigin, AgentModelChoice | undefined]> = [
        ['request', sources.request],
        ['project', sources.project],
        ['app', sources.app],
        ['card', sources.card],
    ];
    const values: Record<string, unknown> = {};
    const origin: Partial<Record<AgentModelField, AgentModelOrigin>> = {};
    for (const field of FIELDS) {
        for (const [from, source] of order) {
            const given = source?.[field];
            if (given === undefined || given === null || given === '') continue;
            values[field] = given;
            origin[field] = from;
            break;
        }
    }
    if (values.threshold === undefined) {
        values.threshold = 0;
        origin.threshold = 'default';
    }
    if (values.retries === undefined) {
        values.retries = DEFAULT_RETRIES;
        origin.retries = 'default';
    }
    return { values: values as unknown as ResolvedModelChoice['values'], origin };
}


/**
 * CR-070: the effort at the end of the chain — what an agent, a chat or a run use when no level says one (as
 * `DEFAULT_REASONING` of Playbook): shown, and sent to the runner, never the model's own.
 */
export const DEFAULT_EFFORT: AgentEffort = 'medium';

/** #45: where the model (or the effort) of an agent of a project comes from; CR-070: `default`, the effort no level said. */
export type AgentModelSource = 'project' | 'agent' | 'place' | 'default';
/** CR-074: those of a chat: also `organization`, the default the organization gave its chats. */
export type ChatModelSource = AgentModelSource | 'organization';

/** #45: the model and the effort an agent of a project will use, and where each comes from (none: no model at all). */
export interface ResolvedAgentModel<TSource = AgentModelSource> {
    model?: string;
    effort?: AgentEffort;
    from: { model?: TSource; effort?: TSource };
}

type ModelAndEffort = { model?: string; effort?: AgentEffort };

/**
 * #45: the model of an agent in a project — the choice of the project, else the default of the agent, else the default
 * of where the project runs (its runner, or the Cloud). The effort follows the model: the project's when it set one,
 * else the one of the source that gave the model, else the first source that has one, else (CR-070) `DEFAULT_EFFORT`.
 */
export function resolveAgentModel(sources: { project?: ModelAndEffort | null; agent?: ModelAndEffort | null; place?: ModelAndEffort | null }): ResolvedAgentModel;
/** CR-074: a chat has one more, before the place: the default the organization gave its chats. */
export function resolveAgentModel(sources: { project?: ModelAndEffort | null; agent?: ModelAndEffort | null; organization?: ModelAndEffort | null; place?: ModelAndEffort | null }): ResolvedAgentModel<ChatModelSource>;
export function resolveAgentModel(sources: { project?: ModelAndEffort | null; agent?: ModelAndEffort | null; organization?: ModelAndEffort | null; place?: ModelAndEffort | null }): ResolvedAgentModel<ChatModelSource> {
    const order: Array<[ChatModelSource, ModelAndEffort | null | undefined]> = [['project', sources.project], ['agent', sources.agent], ['organization', sources.organization], ['place', sources.place]];
    const withModel = order.find(([, source]) => source?.model);
    const byProject = sources.project?.effort ? (['project', sources.project] as const) : undefined;
    const withEffort = byProject ?? (withModel?.[1]?.effort ? withModel : order.find(([, source]) => source?.effort));
    // CR-070: a model always runs with an effort — the end of the chain when no level says one.
    const effort: [ChatModelSource, AgentEffort] | undefined = withEffort ? [withEffort[0], withEffort[1]!.effort!] : withModel ? ['default', DEFAULT_EFFORT] : undefined;
    return {
        ...(withModel ? { model: withModel[1]!.model } : {}),
        ...(effort ? { effort: effort[1] } : {}),
        from: { ...(withModel ? { model: withModel[0] } : {}), ...(effort ? { effort: effort[0] } : {}) },
    };
}

/**
 * #45: the default of an organization on a runner — the first of its subscriptions that has a model, as
 * `<provider>::<model>` (the way the runner names a model of a provider); null when it has none.
 */
export function runnerDefaultModel(defaults: Record<string, { model?: string; reasoning?: AgentEffort; effort?: AgentEffort }> | null | undefined): (ModelAndEffort & { label: string }) | null {
    const found = Object.entries(defaults ?? {}).find(([, value]) => value?.model);
    if (!found) return null;
    const effort = found[1].reasoning ?? found[1].effort;
    return { model: `${found[0]}::${found[1].model}`, label: found[1].model!, ...(effort ? { effort } : {}) };
}
