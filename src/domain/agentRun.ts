// CR-035: the one contract of a run of an agent — the same through every port (a function, HTTP, later MCP). Who calls
// (a trigger, the chat, a person), what with, and how it went, readable by a machine.

export type AgentCaller = { kind: 'trigger' | 'chat' | 'user'; id: string };

/** Where the run happens: the organization and project, the page, the records it is about. Never secrets. */
export interface AgentRunContext {
    organization?: string;
    project?: string;
    /**
     * CR-064: the role the agent works as, when a workflow runs a generic agent for one of its roles (the agent of the
     * project it names, e.g. `architect`): shown beside the agent and filtered on.
     */
    role?: string;
    page?: string;
    /** References to records (e.g. `{ lead: 'L12' }`), and keys the app reads in its hooks. */
    refs?: Record<string, string>;
}

export interface AgentRunRequest {
    agent: string;
    /** Absent: its first command. */
    command?: string;
    input: Record<string, unknown>;
    context?: AgentRunContext;
    caller: AgentCaller;
    options?: {
        /** A model reference, when the caller may choose it. */
        model?: string;
        effort?: 'low' | 'medium' | 'high' | 'max';
        /** Checks the input and builds the prompt, without calling the model: `preview` says what it would send. */
        dryRun?: boolean;
        /**
         * A trial (e.g. a reviewer trying new guidelines on past cases): no fallback model, the answer of the first
         * whatever its confidence, the hooks told it is a trial. Never saved for its `runId`.
         */
        trial?: boolean;
        /** Instead of the guidelines the app keeps (a trial of new ones). */
        guidelines?: string[];
        /** CR-053: the writes of its tools wait for a person, whatever the rule of the project (a call through MCP). Set by the server only. */
        holdWrites?: boolean;
        /** CR-036: run even though the project is over its monthly budget (a person who confirmed it). */
        confirmOverBudget?: boolean;
        /**
         * CR-054: this run on a runner instead of where the project says — `runner` (the one of the organization) or the
         * id of a runner: a long job, or one to finish in the background. The agent runs there as a package of the app.
         */
        where?: string;
    };
    /** The same `runId` does not run twice: the outcome saved for it is given back. */
    runId?: string;
}

/** CR-056: `queued` and `running` (a run on the runner in the background, not ended yet), `cancelled`. */
export type AgentRunStatus = 'ok' | 'below-threshold' | 'needs-approval' | 'error' | 'queued' | 'running' | 'cancelled';

/** CR-056: whether a run has its outcome (anything but `queued` and `running`). */
export const isRunSettled = (status: AgentRunStatus) => status !== 'queued' && status !== 'running';

/** Why a run gave `error`. */
export type AgentRunError = 'unknown-agent' | 'unknown-command' | 'invalid-input' | 'unavailable' | 'not-declarative' | 'over-budget';

/** Who paid for a call: the runner (CR-034) or a key of the app. Never a key or a token. */
export interface AgentPaidBy {
    provider: string;
    account?: string;
    kind: 'subscription' | 'key';
}

/** One call to a model. */
export interface AgentAttempt {
    model: string;
    /** The second phase, on the fallback model. */
    fallback: boolean;
    /** 1, 2…: the retries of the same phase. */
    attempt: number;
    status: 'ok' | 'below-threshold' | 'error';
    confidence: number | null;
    inputTokens: number;
    outputTokens: number;
    paidBy?: AgentPaidBy;
    costUsd?: number;
    /** Why it failed (`error`): e.g. out of the schema. */
    error?: string;
    at: string;
}

export interface AgentRunUsage {
    /** The model of the answer kept (the last one tried otherwise). */
    model?: string;
    /** CR-101: for an alias of Claude Code on the runner, the model it ran as (runner 2.28). */
    resolvedModel?: string;
    paidBy?: AgentPaidBy;
    inputTokens: number;
    outputTokens: number;
    costUsd?: number;
    durationMs: number;
    /** `id@version#hash` of the card that ran. */
    fingerprint: string;
}

/** A write a tool proposes and nobody applied yet (`needs-approval`). */
export interface AgentWrite {
    tool: string;
    input: Record<string, unknown>;
    /** CR-056: a write held by the runner: its id there, and what became of it. */
    id?: string;
    status?: 'pending' | 'done' | 'failed' | 'rejected';
    output?: unknown;
    error?: string;
    reason?: string;
    /** CR-057: it ran by itself (a run in the background with `writes: auto`), kept in the run. */
    approvedBy?: 'auto';
}

/** CR-056: where a run on the runner is: its id there, the runner, the work area it uses (an agent `harness`). */
export interface AgentRunnerRef {
    runId: string;
    runnerId: string;
    session?: string;
    /** Launched in the background: the chat went on without waiting. */
    background?: boolean;
}

export interface AgentRun {
    status: AgentRunStatus;
    agent: string;
    command: string;
    result?: unknown;
    confidence?: number;
    /** The reason the agent gave for its answer. */
    reason?: string;
    /** Why it is `error`, with `detail` saying where (never a secret). */
    error?: AgentRunError;
    detail?: string;
    /** The answer kept came from the fallback model, or the fallback was tried. */
    fallback: boolean;
    writes?: AgentWrite[];
    /** CR-056: a run on the runner (its outcome may come later). */
    runner?: AgentRunnerRef;
    usage: AgentRunUsage;
    attempts: AgentAttempt[];
    /** dryRun: what the model would be sent. */
    preview?: { system: string; message: string };
    runId?: string;
    /** Given back for a `runId` that had already run. */
    replayed?: boolean;
    /** CR-036: its row in the activity log (where the server keeps one). */
    activityId?: string;
    /** CR-036: the review it waits for (a trigger's `below-threshold` or `needs-approval`). */
    reviewId?: string;
    /**
     * CR-059: a run of a workflow that failed, the failures in a row of its object (`count`) and how many the workflow
     * takes before `onError` (`of`). Under it the object is tried again: a retry, not an outcome.
     */
    workflowFailures?: { count: number; of: number };
    /** A run of a workflow out of credit (runner 2.11): no failure, the object waits; `until`, when credit comes back. */
    waitsForCredit?: { until?: string };
    at: string;
}

/** CR-059: a run of a workflow that failed under `rules.failuresToError`: the object is tried again, it is no outcome. */
export const isWorkflowRetry = (run: Pick<AgentRun, 'workflowFailures'>) => Boolean(run.workflowFailures && run.workflowFailures.count < run.workflowFailures.of);

/** A run of a workflow that is no outcome: tried again (CR-059) or waiting for credit (runner 2.11). */
export const isWorkflowWait = (run: Pick<AgentRun, 'workflowFailures' | 'waitsForCredit'>) => isWorkflowRetry(run) || Boolean(run.waitsForCredit);
