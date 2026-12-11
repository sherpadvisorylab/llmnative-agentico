// CR-035: the executor of the declarative agents — an agent made of data (an instruction, the schema of its input and
// of its answer, its defaults) runs here, through the one contract (`runAgent`). The flow is the one the first app on
// the server proved: the input bounded to its schema, the prompt in a stable order (the instruction and what the app
// adds in the system prompt, the input in the message), the answer checked against its schema, retries with a growing
// wait, the fallback model when the answer is below the threshold, every call reported. What stays of the app comes
// in through hooks: the model port (D3: its own connections until the cascade of phase 5), the sections of the prompt
// (guidelines, examples), its settings, and each attempt (its own log).
import { agentFingerprint, DEFAULT_ENVELOPE, type AgentSpec, type AgentSpecCommand } from '../domain/agentSpec';
import { agentSchemaError, type AgentSchema } from '../domain/agentSchema';
import type { AgentAttempt, AgentPaidBy, AgentRun, AgentRunError, AgentRunRequest, AgentRunUsage, AgentWrite } from '../domain/agentRun';
import type { AgenticoRecords } from './ports';
import type { AgentActivityLog } from './activity';
import { resolveModelChoice, type AgentModelChoice } from '../domain/projectModels';

/** The outcomes saved for their `runId` (D4): only what idempotency needs; the activity log is `activity` (CR-036). */
export const AGENT_RUNS = 'agentico_runs';

/** A call to a model, as the app makes it. It throws when the call fails. */
export type AgentModelPort = (request: {
    model: string;
    system: string;
    message: string;
    /** The schema of the whole answer (the envelope with the result inside). */
    schema: AgentSchema;
    effort?: 'low' | 'medium' | 'high' | 'max';
    /** CR-038: where the run is (the organization whose keys pay, the project). */
    context?: AgentRunRequest['context'];
}) => Promise<{ output: unknown; inputTokens?: number; outputTokens?: number; paidBy?: AgentPaidBy; costUsd?: number }>;

/** What the app adds to a run. Each hook is optional; a hook that fails is logged and the run goes on without it. */
export interface AgentRunHooks {
    /**
     * The settings of the app for the agent (its admin may change model, fallback, threshold, retries). CR-038: the
     * models of the project in Agentico come first; this is what the app had before them.
     */
    settings?(card: AgentSpec, request: AgentRunRequest): Promise<Partial<Pick<AgentModelChoice, 'model' | 'fallbackModel' | 'threshold' | 'retries' | 'effort' | 'fallbacksPerDay'>>>;
    /**
     * Texts appended to the instruction, as given (each with its own separator): guidelines, examples of past
     * decisions. A trial gets `trial` true (and `request.options.guidelines` when it tries new ones).
     */
    sections?(input: { card: AgentSpec; command: AgentSpecCommand; request: AgentRunRequest; bounded: Record<string, unknown>; trial: boolean }): Promise<string[]>;
    /** After every call: the app may keep its own log of attempts. */
    onAttempt?(attempt: AgentAttempt, run: { card: AgentSpec; request: AgentRunRequest }): Promise<void>;
    /** D4: an outcome the app saved for this `runId` before Agentico kept them (read when Agentico has none). */
    earlierRun?(runId: string, request: AgentRunRequest): Promise<AgentRun | null>;
    /**
     * What a tool that writes does when a trigger launched the agent: `apply` runs it, `queue` does not and gives it
     * back in `writes` (`needs-approval`). The rule of the project; absent: `apply`, as before.
     */
    writeRule?(request: AgentRunRequest): Promise<'apply' | 'queue'> | 'apply' | 'queue';
}

/** A tool of the app on the server, with its effect: a tool that writes asks before (chat) or follows the rule (triggers). */
export interface AgentServerTool {
    name: string;
    description: string;
    inputSchema: AgentSchema;
    /** CR-049: required — the answer of the tool is checked against it. */
    outputSchema: AgentSchema;
    effect: 'read' | 'write';
    execute(input: Record<string, unknown>, run: { request: AgentRunRequest }): Promise<unknown>;
}

/** The tools an agent may call during a run: only those of its card, the writes from triggers as the rule says. */
export interface AgentToolGate {
    call(name: string, input: Record<string, unknown>): Promise<unknown>;
    /** The writes held back (`queue`), in the order asked. */
    readonly writes: AgentWrite[];
}

/** What an agent written in code answers: the same contract, without what Agentico adds (attempts, fingerprint…). */
export interface AgentCodeOutcome {
    status: 'ok' | 'below-threshold' | 'error';
    result?: unknown;
    confidence?: number;
    reason?: string;
    detail?: string;
    usage?: Partial<Omit<AgentRunUsage, 'fingerprint' | 'durationMs'>>;
}

/** An agent of the app that runs its own code (its commands have no instruction). */
export type AgentCodeExecutor = (run: {
    request: AgentRunRequest;
    command: AgentSpecCommand;
    input: Record<string, unknown>;
    tools: AgentToolGate;
}) => Promise<AgentCodeOutcome>;

/** The gate of the tools of one run (exported for the tests and for apps running agents their own way). */
export function createToolGate(input: {
    spec: AgentSpec;
    tools: readonly AgentServerTool[];
    request: AgentRunRequest;
    rule: 'apply' | 'queue';
}): AgentToolGate {
    const writes: AgentWrite[] = [];
    const allowed = new Set(input.spec.tools ?? []);
    return {
        writes,
        async call(name, given) {
            const tool = input.tools.find((item) => item.name === name);
            if (!tool || !allowed.has(name)) throw new Error(`tool "${name}" is not one of ${input.spec.id}`);
            const wrong = agentSchemaError(tool.inputSchema, given, name);
            if (wrong) throw new Error(wrong);
            if (tool.effect === 'write' && input.request.caller.kind === 'trigger' && input.rule === 'queue') {
                writes.push({ tool: name, input: given });
                return { queued: true };
            }
            const output = await tool.execute(given, { request: input.request });
            // CR-049: an answer out of the contract of the tool is an error of the tool.
            const out = agentSchemaError(tool.outputSchema, output, `${name} output`);
            if (out) throw new Error(out);
            return output;
        },
    };
}

export type AgentRunnerDeps = {
    /** The card of an agent where the request is (absent: unknown). */
    card: (id: string, request: AgentRunRequest) => AgentSpec | undefined | Promise<AgentSpec | undefined>;
    /** The model port; absent: only agents written in code run. */
    model?: AgentModelPort;
    /** The code of an agent written in code, by its id. */
    code?: (id: string) => AgentCodeExecutor | undefined;
    /** The tools of the app on the server. */
    tools?: readonly AgentServerTool[];
    /** Where the outcomes for a `runId` are kept; absent: no idempotency. */
    records?: AgenticoRecords;
    hooks?: AgentRunHooks;
    /**
     * CR-036: the activity log — every run written (not a dryRun, a replay or an error of the request), the budget of
     * the project checked before the model, the guidelines and examples of people in the prompt. Absent: as before.
     */
    activity?: AgentActivityLog;
    now?: () => Date;
    wait?: (ms: number) => Promise<void>;
    /** The first wait before a retry; it doubles at each one. */
    retryWaitMs?: number;
    log?: (event: string, details: Record<string, unknown>) => void;
};

const RUN_ID = /^[A-Za-z0-9_.:-]{1,200}$/;
/** Errors of the request itself: not saved for the `runId`, a corrected request may run. */
const NOT_SAVED: ReadonlySet<AgentRunError> = new Set(['unknown-agent', 'unknown-command', 'invalid-input', 'not-declarative', 'over-budget']);
/** Errors of the request itself: no row in the activity log either. */
const NOT_LOGGED: ReadonlySet<AgentRunError> = new Set(['unknown-agent', 'unknown-command', 'invalid-input']);

/** The input as the model gets it: only the fields of its schema (all of it when the schema names none). */
export function boundedInput(schema: AgentSchema, input: Record<string, unknown>): Record<string, unknown> {
    if (!schema.properties) return { ...input };
    const out: Record<string, unknown> = {};
    for (const name of Object.keys(schema.properties)) if (input?.[name] !== undefined) out[name] = input[name];
    return out;
}

/** The schema of the whole answer: its confidence 0–1, its reason, and the result in the shape of the command. */
export function envelopeSchema(command: AgentSpecCommand): AgentSchema {
    const names = command.envelope ?? DEFAULT_ENVELOPE;
    return {
        type: 'object',
        required: [names.confidence, names.reason, names.result],
        properties: {
            [names.confidence]: { type: 'number', minimum: 0, maximum: 1 },
            [names.reason]: { type: 'string', minLength: 1 },
            [names.result]: command.outputSchema ?? {},
        },
    };
}

export function createAgentRunner(deps: AgentRunnerDeps) {
    const now = deps.now ?? (() => new Date());
    const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
    const retryWaitMs = deps.retryWaitMs ?? 1000;
    const log = deps.log ?? (() => undefined);
    const fingerprints = new WeakMap<AgentSpec, Promise<string>>();
    const fingerprintOf = (card: AgentSpec) => {
        let value = fingerprints.get(card);
        if (!value) fingerprints.set(card, (value = agentFingerprint(card)));
        return value;
    };
    const safely = async <T>(what: string, agent: string, work: () => Promise<T>, otherwise: T): Promise<T> => {
        try {
            return await work();
        } catch (failure) {
            log('agent hook failed', { agent, hook: what, error: String(failure) });
            return otherwise;
        }
    };

    /** The outcome kept for its `runId` (not the errors of the request itself, nor a trial). */
    async function keep(agent: string, outcome: AgentRun) {
        if (!outcome.runId || !deps.records || (outcome.error && NOT_SAVED.has(outcome.error))) return;
        await deps.records.put(AGENT_RUNS, { id: outcome.runId, ...JSON.parse(JSON.stringify(outcome)) }).catch((failure: unknown) => {
            log('agent run not saved', { agent, runId: outcome.runId, error: String(failure) });
        });
    }

    /** CR-036: the run in the activity log, its row and review given back on the outcome. */
    async function logged(outcome: AgentRun, request: AgentRunRequest, input: Record<string, unknown>): Promise<AgentRun> {
        if (!deps.activity || (outcome.error && NOT_LOGGED.has(outcome.error))) return outcome;
        const row = await deps.activity.record(outcome, request, input);
        return row ? { ...outcome, activityId: row.id, ...(row.reviewId ? { reviewId: row.reviewId } : {}) } : outcome;
    }

    /** An agent written in code: its answer in the contract, its result checked, the writes held back. */
    async function runCode(card: AgentSpec, command: AgentSpecCommand, input: Record<string, unknown>, execute: AgentCodeExecutor, fingerprint: string, request: AgentRunRequest, started: number): Promise<AgentRun> {
        const rule = request.options?.holdWrites ? 'queue' as const : deps.hooks?.writeRule ? await safely('writeRule', card.id, async () => deps.hooks!.writeRule!(request), 'apply' as const) : 'apply';
        const tools = createToolGate({ spec: card, tools: deps.tools ?? [], request, rule });
        const base = { agent: card.id, command: command.name, fallback: false, attempts: [] as AgentAttempt[], at: now().toISOString(), ...(request.runId && !request.options?.trial ? { runId: request.runId } : {}) };
        const usage = (given?: AgentCodeOutcome['usage']): AgentRunUsage => ({ inputTokens: 0, outputTokens: 0, ...given, durationMs: Date.now() - started, fingerprint });
        let outcome: AgentCodeOutcome;
        try {
            outcome = await execute({ request, command, input, tools });
        } catch (failure) {
            log('agent code failed', { agent: card.id, error: String(failure) });
            return { ...base, status: 'error', error: 'unavailable', detail: String((failure as Error)?.message ?? failure).slice(0, 300), usage: usage() };
        }
        if (outcome.status === 'error') return { ...base, status: 'error', error: 'unavailable', ...(outcome.detail ? { detail: outcome.detail } : {}), usage: usage(outcome.usage) };
        const wrong = command.outputSchema && outcome.result !== undefined ? agentSchemaError(command.outputSchema, outcome.result, 'result') : null;
        if (wrong) return { ...base, status: 'error', error: 'unavailable', detail: `out of the schema: ${wrong}`, usage: usage(outcome.usage) };
        return {
            ...base,
            // A write held back for a person: the run waits for their approval.
            status: tools.writes.length ? 'needs-approval' : outcome.status,
            ...(outcome.result !== undefined ? { result: outcome.result } : {}),
            ...(typeof outcome.confidence === 'number' ? { confidence: outcome.confidence } : {}),
            ...(outcome.reason ? { reason: outcome.reason } : {}),
            ...(tools.writes.length ? { writes: [...tools.writes] } : {}),
            usage: usage(outcome.usage),
        };
    }
    async function run(request: AgentRunRequest): Promise<AgentRun> {
        const started = Date.now();
        const at = now().toISOString();
        const trial = Boolean(request.options?.trial);
        const runId = request.runId && !trial ? request.runId : undefined;
        const base = { agent: request.agent, command: request.command ?? '', fallback: false, attempts: [] as AgentAttempt[], at, ...(runId ? { runId } : {}) };
        const failed = (error: AgentRunError, detail: string | undefined, fingerprint = '', extra: Partial<AgentRun> = {}): AgentRun => ({
            ...base,
            status: 'error',
            error,
            ...(detail ? { detail } : {}),
            usage: { inputTokens: 0, outputTokens: 0, durationMs: Date.now() - started, fingerprint },
            ...extra,
        });

        try {
            if (request.runId && !RUN_ID.test(request.runId)) return failed('invalid-input', 'runId: letters, digits and _ . : -');
            const card = await deps.card(request.agent, request);
            if (!card) return failed('unknown-agent', request.agent);
            const command = request.command ? card.commands.find((item) => item.name === request.command) : card.commands[0];
            if (!command) return failed('unknown-command', request.command);
            const fingerprint = await fingerprintOf(card);
            base.command = command.name;

            // The same runId does not run twice (a trigger repeated): the outcome kept for it.
            if (runId) {
                const saved = deps.records ? await deps.records.get<AgentRun & { id: string }>(AGENT_RUNS, runId) : null;
                const earlier = saved ?? (deps.hooks?.earlierRun ? await safely('earlierRun', card.id, () => deps.hooks!.earlierRun!(runId, request), null) : null);
                if (earlier) {
                    const { id: _id, ...kept } = earlier as AgentRun & { id?: string };
                    return { ...kept, replayed: true };
                }
            }

            const bounded = boundedInput(command.inputSchema, request.input ?? {});
            const invalid = agentSchemaError(command.inputSchema, bounded, 'input');
            if (invalid) return failed('invalid-input', invalid, fingerprint);
            // CR-036: a project at its monthly budget — a trigger stops, a person goes on only having confirmed it.
            if (deps.activity && !request.options?.dryRun && (request.caller.kind === 'trigger' || !request.options?.confirmOverBudget)) {
                const over = await safely('budget', card.id, () => deps.activity!.overBudget(request), false);
                if (over) return logged(failed('over-budget', request.context?.project, fingerprint), request, bounded);
            }
            if (typeof command.instruction !== 'string') {
                const execute = deps.code?.(card.id);
                if (!execute) return failed('not-declarative', `${card.id}.${command.name}`, fingerprint);
                const outcome = await runCode(card, command, bounded, execute, fingerprint, request, started);
                await keep(card.id, outcome);
                return logged(outcome, request, bounded);
            }
            if (!deps.model) return failed('unavailable', 'no model port', fingerprint);
            const callModel = deps.model;

            // CR-038: the request, then the models of the project, then the app, then the card.
            const settings = deps.hooks?.settings ? await safely('settings', card.id, () => deps.hooks!.settings!(card, request), {}) : {};
            const project = deps.activity ? await safely('models', card.id, () => deps.activity!.models.of(card.id, request), undefined) : undefined;
            const chosen = resolveModelChoice({
                request: { ...(request.options?.model ? { model: request.options.model } : {}), ...(request.options?.effort ? { effort: request.options.effort } : {}) },
                project,
                app: settings,
                card: card.defaults,
            }).values;
            const { model, fallbackModel, threshold, retries, effort } = chosen;
            if (!model) return failed('unavailable', 'no model', fingerprint);

            // What people taught it (CR-036) first, then what the app adds.
            const learned = deps.activity ? await safely('learning', card.id, () => deps.activity!.sections({ card, command, request, bounded, trial }), [] as string[]) : [];
            const sections = deps.hooks?.sections
                ? await safely('sections', card.id, () => deps.hooks!.sections!({ card, command, request, bounded, trial }), [] as string[])
                : [];
            const system = `${command.instruction}${learned.join('')}${sections.join('')}`;
            const message = JSON.stringify(bounded);
            if (request.options?.dryRun) {
                return { ...base, status: 'ok', usage: { inputTokens: 0, outputTokens: 0, durationMs: Date.now() - started, fingerprint }, preview: { system, message } };
            }

            const names = command.envelope ?? DEFAULT_ENVELOPE;
            const schema = envelopeSchema(command);
            const attempts: AgentAttempt[] = [];
            type Answer = { confidence: number; reason: string; result: unknown; model: string; paidBy?: AgentPaidBy };

            /** One phase (the model, or its fallback): the calls with their retries, each reported. */
            const phase = async (phaseModel: string, fallback: boolean): Promise<Answer | null> => {
                for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
                    if (attempt > 1) await wait(retryWaitMs * 2 ** (attempt - 2));
                    const entry: AgentAttempt = { model: phaseModel, fallback, attempt, status: 'error', confidence: null, inputTokens: 0, outputTokens: 0, at: now().toISOString() };
                    let answer: Answer | null = null;
                    try {
                        const response = await callModel({ model: phaseModel, system, message, schema, ...(effort ? { effort } : {}), ...(request.context ? { context: request.context } : {}) });
                        entry.inputTokens = Number(response.inputTokens) || 0;
                        entry.outputTokens = Number(response.outputTokens) || 0;
                        if (response.paidBy) entry.paidBy = response.paidBy;
                        if (typeof response.costUsd === 'number') entry.costUsd = response.costUsd;
                        const wrong = agentSchemaError(schema, response.output, 'answer');
                        if (wrong) throw new Error(`out of the schema: ${wrong}`);
                        const output = response.output as Record<string, unknown>;
                        answer = { confidence: output[names.confidence] as number, reason: output[names.reason] as string, result: output[names.result], model: phaseModel, ...(response.paidBy ? { paidBy: response.paidBy } : {}) };
                        entry.confidence = answer.confidence;
                        entry.status = answer.confidence >= threshold ? 'ok' : 'below-threshold';
                    } catch (failure) {
                        entry.error = String((failure as Error)?.message ?? failure).slice(0, 300);
                    }
                    attempts.push(entry);
                    if (deps.hooks?.onAttempt) await safely('onAttempt', card.id, () => deps.hooks!.onAttempt!(entry, { card, request }), undefined);
                    if (answer) return answer;
                }
                log('agent unavailable', { agent: card.id, model: phaseModel, fallback, error: attempts.at(-1)?.error });
                return null;
            };

            const usage = (kept?: Answer) => {
                const paid = kept?.paidBy ?? [...attempts].reverse().find((item) => item.paidBy)?.paidBy;
                const costs = attempts.filter((item) => typeof item.costUsd === 'number');
                return {
                    ...(kept?.model ?? attempts.at(-1)?.model ? { model: kept?.model ?? attempts.at(-1)!.model } : {}),
                    ...(paid ? { paidBy: paid } : {}),
                    inputTokens: attempts.reduce((sum, item) => sum + item.inputTokens, 0),
                    outputTokens: attempts.reduce((sum, item) => sum + item.outputTokens, 0),
                    ...(costs.length ? { costUsd: costs.reduce((sum, item) => sum + (item.costUsd ?? 0), 0) } : {}),
                    durationMs: Date.now() - started,
                    fingerprint,
                };
            };
            const answered = (status: 'ok' | 'below-threshold', answer: Answer, fallback: boolean): AgentRun => ({
                ...base,
                status,
                result: answer.result,
                confidence: answer.confidence,
                reason: answer.reason,
                fallback,
                usage: usage(answer),
                attempts,
            });

            /** CR-038: the daily cap of fallbacks of the project (a run past it keeps the first answer). */
            const fallbackAllowed = async () => {
                const cap = chosen.fallbacksPerDay;
                if (typeof cap !== 'number' || !deps.activity) return true;
                const used = await safely('fallbacks', card.id, () => deps.activity!.models.fallbacksToday(card.id, request), 0);
                if (used < cap) return true;
                log('agent fallback cap reached', { agent: card.id, project: request.context?.project, cap });
                return false;
            };

            let outcome: AgentRun;
            const first = await phase(model, false);
            if (!first) outcome = { ...failed('unavailable', attempts.at(-1)?.error, fingerprint), usage: usage(), attempts };
            else if (trial || first.confidence >= threshold) outcome = answered(first.confidence >= threshold ? 'ok' : 'below-threshold', first, false);
            else if (!fallbackModel || !(await fallbackAllowed())) outcome = answered('below-threshold', first, false);
            else {
                const second = await phase(fallbackModel, true);
                if (!second) outcome = { ...failed('unavailable', attempts.at(-1)?.error, fingerprint), fallback: true, usage: usage(), attempts };
                else outcome = answered(second.confidence >= threshold ? 'ok' : 'below-threshold', second, true);
            }

            await keep(card.id, outcome);
            return logged(outcome, request, bounded);
        } catch (failure) {
            log('agent run failed', { agent: request.agent, error: String(failure) });
            return failed('unavailable', 'the run failed');
        }
    }

    return { run };
}

export type AgentRunner = ReturnType<typeof createAgentRunner>;
