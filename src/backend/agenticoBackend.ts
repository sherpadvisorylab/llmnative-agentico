// CR-025: the browser side of the server of Agentico. Over HTTP it gives what the screens want: the
// `AIConnectionStore` of the framework (Cloud), the `RunnerFleet` of @llmnative/runner/ui (the runners of the project),
// a client of the runner of the namespace (the person's chats and subscriptions), the memories and the projects.
// No key ever comes here: the server keeps them.
import type { ObjectRun } from '../domain/objectRuns';
import type { WorkersState, WorkersStreamItem, WorkerTurn } from '../domain/workerTurns';
import type { AIConnectionResult, AIConnectionsSnapshot, AIConnectionStore, AIModelDescriptor } from '@llmnative/react';
import { RunnerClient, type RunnerAgentChatFile, type RunnerAgentChatFiles, type RunnerChatEvent, type RunnerModels, type RunnerStatus } from '@llmnative/runner/client';
import type { AgentChatSendBody } from '../domain/agentChat';
import type { RunnerEntry, RunnerFleet, RunnerPairingStart, RunnerPairingState, RunnerSshAccess } from '@llmnative/runner/ui';
import type { AgentActivity, AgentAlert, AgentBudgets, AgentCorrection, AgentGuidelines, AgentProposal, AgentReview } from '../domain/agentActivity';
import type { AgentRun } from '../domain/agentRun';
import type { AgentEffort, AgentProjectModels, ChatModelSource, ResolvedAgentModel } from '../domain/projectModels';
import type { OrganizationPlace, OrganizationPlacePatch, PlaceDefault } from '../domain/organizationPlace';
import type { ProjectSettings } from '../domain/projectSettings';
import type { AgenticoSettings, AgenticoSettingsStore } from '../domain/settings';
import type { EntityChatBackend, EntityChatSnapshot } from '../domain/entityChatStore';
import type { AgenticoRoutingChanges, AgenticoRoutingStore } from '../domain/routing';
import type { McpAccessView, McpKeyInput, McpKeyView, McpPublicAccess } from '../domain/mcpAccess';
import type { AgentDefaults } from '../domain/agentSpec';
import type { GitHubIssuesMigration, GitHubIssuesState, PackageKind, PackagesState, PackageSyncReport, WorkflowRulesPatch, WebhookFollowed, WorkflowState } from '../domain/runnerPackages';
import type { MissingPackages, PackageRef, PackagesInstalled, RunnerPackagesState } from '../domain/runnerInstalled';

export type AgenticoRole = 'platform' | 'admin' | 'member';
/**
 * Who the person is for the server (CR-031): the app, their organization and the project they work in (given by the
 * app), the namespace of the records of the organization and the memory of the project.
 */
export type AgenticoMe = {
    user: { id: string; name?: string };
    role: AgenticoRole;
    app: string;
    organization?: string;
    /** The project the person works in, as the app names it. */
    project?: string;
    /** The projects of the organization, as the app gives them. */
    projects?: AgenticoProject[];
    /** The records of the organization (before CR-031: `<app>[-<tenant>]`). */
    namespace: string;
    /** The memory the person reads and writes: `<organization>:<project>` (before CR-031: the namespace). */
    memoryNamespace?: string;
    /** Before CR-031: the organization. */
    tenant?: string;
    /** The namespace has a runner to work on. */
    hasRunner?: boolean;
    /** CR-074: the chats of the organization are on the Cloud, with the model and effort they start with (absent: on its runner). */
    chat?: { where: 'cloud'; default: PlaceDefault | null };
    /** What this person administers (CR-027, CR-028). */
    administers?: { runners: boolean; memories: boolean };
    /** CR-062: the host lets whoever administers a memory copy its key. */
    memoryKeyCopy?: boolean;
    /** CR-047: the models the project chose for its chat (`chat`) and its agents (by id); absent: none chosen. */
    models?: AgentProjectModels;
};
/** A project of an organization, as the app gives it (CR-031). */
export type AgenticoProject = { id: string; name?: string };
/** CR-047: where a project works, as saved, and the memory it writes when it says none (that of its organization). */
/** CR-047: the runners and memories an organization may put its projects on. */
export type AgenticoUsable = { runners: Array<{ id: string; name: string; url: string }>; memories: AgenticoMemory[] };
/** #45: the model and effort each agent of a project will use, and where each comes from. */
export type AgenticoResolvedModels = {
    /** The key of the project (`organization/project`). */
    project: string;
    /** The runner of the background work of its organization (CR-074); absent when nowhere. */
    where?: string;
    /** CR-074: where its chats go (a runner's id, or the Cloud). */
    chatWhere?: string;
    /** The default of where it runs (null: none, the agents without a model of their own have none). */
    placeDefault: { model?: string; effort?: AgentEffort } | null;
    chat: ResolvedAgentModel<ChatModelSource>;
    agents: Record<string, ResolvedAgentModel>;
};

export type AgenticoProjectPlace = { project: string; key: string; settings: ProjectSettings; memory: { memoryId?: string; namespace: string } };
export type AgenticoMemory = { id: string; name: string; apiUrl: string; mcpUrl?: string };
/** A namespace a memory keeps: its documents and the memories drawn from them. */
export type AgenticoMemoryNamespace = { namespace: string; documents: number; memories: number; createdAt?: string };
export type AgenticoMemoryCheck = { ok: true } | { ok: false; error: 'rejected' | 'unreachable' | 'invalid'; status?: number };
export type AgenticoNamespaceRow = { namespace: string; tenant?: string; name?: string; runner?: { id: string; name?: string }; memory?: { id: string; name?: string } };
/** CR-030: how the chats of the namespace use a subscription of its runner: the model they start with, how much it reasons. */
export type AgenticoRunnerDefault = { model?: string; reasoning?: 'low' | 'medium' | 'high' | 'max' };
/** CR-034: an update of a runner by itself (runner 2.5). */
/**
 * #44 (runner 2.14): the limits of the machine of a runner: the workers (the agents of the runs at once), the memory
 * (`512m`, `3g`) and the cores (in halves) of each; null: no limit; `source`: saved from here, the environment, none.
 */
export type AgenticoRunnerLimits = {
    maxRuns: number | null;
    agentMemory: string | null;
    agentCpus: number | null;
    source: Record<'maxRuns' | 'agentMemory' | 'agentCpus', 'saved' | 'environment' | 'none'>;
    environment: { maxRuns?: number; agentMemory?: string; agentCpus?: number };
};
/** What changes: a value saves it, null goes back to the environment of the runner, a field left out stays. */
export type AgenticoRunnerLimitsPatch = { maxRuns?: number | null; agentMemory?: string | null; agentCpus?: number | null };
export type AgenticoRunnerUpdate = { status: 'running' | 'done' | 'failed'; from: string; to: string; at: string; error?: 'pull' | 'unhealthy' | 'start' | 'timeout' };
/** CR-034 (runner 2.6): the resource of Coolify of a runner, as the pages see it (never its token). */
export type AgenticoRunnerCoolify = { url: string; serviceUuid: string; name?: string };
export type AgenticoMemoryHit = { id?: string; title?: string; content: string; score?: number };

export class AgenticoBackendError extends Error {
    readonly status: number;
    readonly code: string;
    /** The rest of the answer (e.g. the fields a package asks for: CR-054). */
    readonly details: Record<string, unknown>;

    constructor(status: number, code: string, details: Record<string, unknown> = {}) {
        super(code);
        this.name = 'AgenticoBackendError';
        this.status = status;
        this.code = code;
        this.details = details;
    }
}

export type AgenticoBackendOptions = {
    /** Where the host mounted the server (e.g. `/api/agentico`). */
    baseUrl: string;
    /** The session of the host for each request (e.g. a bearer token). */
    headers?: () => Record<string, string> | Promise<Record<string, string>>;
    fetch?: typeof fetch;
    /** How often an installation reads its log. */
    pollMs?: number;
    /**
     * What tells this backend apart in the browser (e.g. the tenant): the models of the runner last read are shown
     * at once next time, then read again. None: they are read each time before they are shown.
     */
    id?: string;
};

/** CR-052: the accesses of the MCP server of the app, on the server of Agentico. */
export interface AgenticoMcpAccessClient {
    get(): Promise<McpAccessView>;
    setPublic(access: McpPublicAccess): Promise<McpPublicAccess>;
    /** A new key: the key itself is in `secret`, given only here (shown once). */
    createKey(key: McpKeyInput): Promise<{ key: McpKeyView; secret: string }>;
    updateKey(id: string, key: McpKeyInput): Promise<McpKeyView>;
    revokeKey(id: string): Promise<void>;
}

/** CR-054: the packages of the app and of the runner for the organization (the pages Sub agents and Tools). */
export interface AgenticoPackagesClient {
    get(): Promise<PackagesState>;
    /**
     * Refused with `needs-config` (`details.fields`), `needs-confirmation` (`details.agents`, `details.workflows` going
     * off with it, or `details.switchOn` going on with a workflow: confirm to go on) or `workflow-incomplete` (`details.problems`).
     */
    setActive(kind: PackageKind, name: string, active: boolean, confirm?: boolean): Promise<PackagesState>;
    /** Which fields of a tool (CR-057: or of a workflow) are given (never their values). */
    toolConfig(name: string, kind?: 'tool' | 'workflow'): Promise<AgenticoToolConfig>;
    /** A value per field; null removes it, a missing field is kept. */
    setToolConfig(name: string, values: Record<string, string | null>, kind?: 'tool' | 'workflow'): Promise<AgenticoToolConfig>;
    /** CR-057: a workflow for the organization: its triggers (their addresses for its admin), its last runs. */
    workflow?(name: string, declared?: string): Promise<WorkflowState>;
    /**
     * CR-076: switches on or off a workflow the app declares (`PackagesState.workflows`), refused as `setActive`, or with
     * `engine-too-old` (the engine on the runner does not know of them) and `runner-unreachable`.
     */
    setWorkflow?(id: string, active: boolean, confirm?: boolean): Promise<PackagesState>;
    /** CR-076: "Check now" on the projects of a workflow the app declares. */
    checkWorkflow?(id: string): Promise<{ launched: Array<{ key: string; runId: string; agent: string }>; skipped: Array<{ key: string; reason: string }> }>;
    /** CR-057: its times: an expression of its own, off (`false`), the manifest's (`null`); its zone (`null`: the organization's). */
    setWorkflowSchedules?(name: string, set: { timezone?: string | null; schedules?: Record<string, string | false | null> }): Promise<WorkflowState>;
    /** #44 (runner 2.15): the rules of the workflow for the organization; null puts the manifest's back. */
    /** CR-077: the rules are the workflow's: only `null` (the package's back); a value is refused with `rules-of-the-package`. */
    setWorkflowRules?(name: string, patch: WorkflowRulesPatch): Promise<WorkflowState>;
    /** CR-057: a new address for a webhook (the old one no longer answers). */
    /** CR-073: `followed`, whether the source of its events follows the new address (when the app moves it). */
    rotateWebhook?(name: string, trigger: string): Promise<WorkflowState & { followed?: WebhookFollowed }>;
    /** CR-057: starts it by hand with an event (its trigger `run`). */
    launchWorkflow?(name: string, event: Record<string, unknown>, trigger?: string): Promise<{ launched: Array<{ key: string; runId: string; agent: string }>; skipped: Array<{ key: string; reason: string }> }>;
    run(kind: PackageKind, name: string, input: Record<string, unknown>, command?: string): Promise<AgentRun>;
    /** The platform sends the packages of the app to its runners again. */
    sync(): Promise<PackageSyncReport[]>;
    /** CR-075: on which runners each package is installed (those the person may see). */
    installed?(): Promise<PackagesInstalled>;
    /**
     * CR-078 (runner 2.19): the workflows on GitHub issues of the organization, for its admin: the connections of its
     * runner (which fields are given), the address of its GitHub App, the events nobody took, the move.
     */
    githubIssues?(): Promise<GitHubIssuesState>;
    /** CR-078: a new address for the GitHub App of the organization; `followed`: whether the app moved the GitHub App there. */
    rotateGitHubIssuesWebhook?(): Promise<{ state: GitHubIssuesState; followed?: WebhookFollowed }>;
    /** CR-078: starts the move from the engine of before (`migration-running`, `already-moved`, `nothing-to-move`). */
    migrateGitHubIssues?(): Promise<GitHubIssuesMigration>;
    /** CR-083: the events nobody took, seen for the organization: the warning comes back with new ones. */
    seeGitHubIssuesEvents?(): Promise<GitHubIssuesState>;
    /**
     * CR-056: launches a package on the runner without waiting (`queued`/`running`, or its outcome from a runner before
     * 2.8). `chat`: the chat it is launched from (the work area of an agent); `background`: a work area of its own;
     * `resume`: the runId of an earlier run whose work area it goes on with.
     */
    launch?(request: AgenticoPackageLaunch): Promise<AgentRun>;
    /** CR-056: a launched run as it is now. */
    getRun?(runId: string): Promise<AgentRun>;
    /** CR-056: the events of a launched run as they come (from `after` on), then its outcome. */
    runEvents?(runId: string, after?: number, signal?: AbortSignal): AsyncIterable<AgenticoRunStreamItem>;
    cancelRun?(runId: string): Promise<AgentRun>;
    /** CR-056: runs the writes the run holds (all, or those named). */
    approveRun?(runId: string, ids?: string[]): Promise<AgentRun>;
    /** CR-056: skips the writes the run holds, with why. */
    rejectRun?(runId: string, reason?: string, ids?: string[]): Promise<AgentRun>;
    /** CR-056: the work areas of the runs of a chat go (it was archived). */
    forgetChat?(chat: string): Promise<void>;
}

/** CR-056: a package launched on the runner. */
export interface AgenticoPackageLaunch {
    kind: PackageKind;
    name: string;
    input: Record<string, unknown>;
    command?: string;
    chat?: string;
    background?: boolean;
    resume?: string;
}

/** CR-056: an event of a run on the runner, as the runner says it. */
export type AgenticoRunEvent = { seq: number; at: string; type: string; status?: string; [key: string]: unknown };
/** CR-056: what the stream of a run gives: its events, then its outcome. */
export type AgenticoRunStreamItem = { type: 'event'; event: AgenticoRunEvent } | { type: 'run'; run: AgentRun };

export type AgenticoToolConfig = { fields: Array<{ name: string; label?: string; secret: boolean; required: boolean; given: boolean }>; missing: string[] };

export interface AgenticoBackend {
    /** What tells this backend apart in the browser (`AgenticoBackendOptions.id`). */
    id?: string;
    /**
     * CR-091: the agent chats of a package (`agents/-/agent-chats/:id…`), as the app lets the person use them: a message
     * (the chat started or resumed when it carries `start`) and its events as the runner gives them, the stop, the files,
     * the closing. Absent on a backend made before.
     */
    agentChats?: {
        send(id: string, body: AgentChatSendBody, signal?: AbortSignal): AsyncIterable<RunnerChatEvent>;
        stop(id: string): Promise<boolean>;
        /** CR-092: whether a turn of the chat runs now (sent from another page, before a reload). */
        busy?(id: string): Promise<boolean>;
        /** CR-092: the turn running now: its events so far, then the next ones until it ends; none when none runs. */
        follow?(id: string, signal?: AbortSignal): AsyncIterable<RunnerChatEvent>;
        files(id: string): Promise<RunnerAgentChatFiles>;
        file(id: string, path: string): Promise<RunnerAgentChatFile>;
        close(id: string, options?: { forget?: boolean }): Promise<boolean>;
        /** CR-094: a call of a tool waiting for the person, decided (who decided: the session, on the server). */
        approve?(id: string, callId: string, decision: { approved: boolean; reason?: string; input?: Record<string, unknown> }): Promise<boolean>;
    };
    me(): Promise<AgenticoMe>;
    /** CR-034: the names of the accounts of the namespace on the runner, for the replies of the chat. */
    runnerAccountNames(): Promise<Array<{ provider: string; id: string; label?: string }>>;
    /** CR-034: the latest release of the runner, and the update of a runner by itself (runner 2.5). */
    runnerUpdates: {
        /** #50: with a runner, the latest release for it: of its image when it is built FROM llmnative-runner. */
        latest(runnerId?: string): Promise<string | null>;
        start(runnerId: string, version: string): Promise<AgenticoRunnerUpdate>;
        state(runnerId: string): Promise<AgenticoRunnerUpdate | null>;
        /** Links a runner to its resource of Coolify (checked there); without a token, the one linked before is kept. */
        linkCoolify(runnerId: string, link: { url: string; serviceUuid: string; token?: string }): Promise<AgenticoRunnerCoolify | undefined>;
        unlinkCoolify(runnerId: string): Promise<void>;
    };
    /** #44 (runner 2.14): the workers of the machine of a runner, for whoever administers it (RUNNER_TOO_OLD before 2.14). */
    runnerLimits: {
        get(runnerId: string): Promise<AgenticoRunnerLimits>;
        set(runnerId: string, patch: AgenticoRunnerLimitsPatch): Promise<AgenticoRunnerLimits>;
    };
    /** Cloud: the providers of the framework with the keys of the namespace (or of another, for the platform). */
    connections(namespace?: string): AIConnectionStore;
    /** CR-038: the settings of the chats of the person, kept on the server (they follow them to another browser). */
    settingsStore?(): AgenticoSettingsStore;
    /** CR-038: the Pages of the app on the server (the same for all its organizations; the platform changes them). */
    routingStore?(): AgenticoRoutingStore;
    /** CR-038: the chats of the scopes of the organization, kept on the server (`configureEntityChatStore`). */
    chats?(): EntityChatBackend;
    /** CR-052: who reaches the MCP server of the app (the page MCP); the platform changes it. */
    mcpAccess?: AgenticoMcpAccessClient;
    /** CR-054: the packages on the runner (runner 2.7). */
    packages?: AgenticoPackagesClient;
    /**
     * CR-075: what is installed on a runner, for whoever administers it. `change` installs or uninstalls a package of the
     * app; refused with `needs-confirmation` (`details.install`, or `details.uninstall` with `organizations` and `others`
     * that have something of it on), `needed-by` (`details.packages`), `workflow-active` (`organizations`, `others`),
     * `needs-other-app` (`details.packages`), `refused` (`details.problems`), `runner-unreachable`, `runner-too-old`.
     */
    runnerPackages?: {
        get(runnerId: string): Promise<RunnerPackagesState>;
        change(runnerId: string, action: 'install' | 'uninstall', target: PackageRef, confirm?: boolean): Promise<RunnerPackagesState>;
    };
    /** The runners of the project: the store of the screens of @llmnative/runner/ui. */
    fleet: RunnerFleet;
    /** CR-040: a new address of a runner (refused when no runner answers there with its key: RUNNER_UNREACHABLE). */
    setRunnerUrl(id: string, url: string): Promise<void>;
    /** CR-042: whether this same runner answers at a new address, without saving it (RUNNER_UNREACHABLE, INVALID_URL…). */
    checkRunnerUrl(id: string, url: string): Promise<{ url: string; version?: string }>;
    /** The runner of the namespace, as the person (their chats, models, subscriptions). */
    runner(): RunnerClient;
    /** The runner of the namespace, as the namespace itself: its own accounts (admins). */
    runnerOfNamespace(): RunnerClient;
    /** CR-030: per subscription of the runner of the namespace (claude-code, opencode-go…), its defaults; set by its admin. */
    runnerDefaults: {
        /** CR-074: `chat`, those a chat starts with (the default the organization gave its chats, on their runner). */
        get(use?: 'chat'): Promise<Record<string, AgenticoRunnerDefault>>;
        set(provider: string, value: AgenticoRunnerDefault): Promise<Record<string, AgenticoRunnerDefault>>;
    };
    /** The subagents the chat of the organization does not offer: read by everyone in it, set by its admin. */
    chatAgents?: {
        get(): Promise<string[]>;
        set(off: string[]): Promise<string[]>;
    };
    /**
     * CR-074: where the organization works — the runner of its background work, where its chats go, the default model
     * and effort of each. Refused with `workflows-active` (`details.workflows`) when the runner would change with a
     * workflow on. Absent in a backend written before.
     */
    organization?: {
        get(): Promise<OrganizationPlace>;
        set(patch: OrganizationPlacePatch): Promise<OrganizationPlace>;
        /** CR-075: what it uses that a runner does not have; `set` with `install` brings it there first. */
        missing?(runnerId: string, use: 'background' | 'chat'): Promise<MissingPackages>;
    };
    /** CR-042: the default model and effort of the Cloud of the organization (none: null); set by its admin. */
    cloudDefault: {
        get(): Promise<AgenticoRunnerDefault | null>;
        set(value: AgenticoRunnerDefault): Promise<AgenticoRunnerDefault | null>;
    };
    memories: {
        list(): Promise<AgenticoMemory[]>;
        check(input: { apiUrl: string; key: string }): Promise<AgenticoMemoryCheck>;
        add(input: { name?: string; apiUrl: string; mcpUrl?: string; key: string }): Promise<AgenticoMemory>;
        update(id: string, patch: { name?: string; apiUrl?: string; mcpUrl?: string | null; key?: string }): Promise<AgenticoMemory>;
        remove(id: string): Promise<void>;
        /** The namespaces the memory keeps, with how much each holds. */
        namespaces(id: string): Promise<AgenticoMemoryNamespace[]>;
        /** CR-062: its key, to copy (only where the host lets it: `memoryKeyCopy` of the person). */
        key(id: string): Promise<string>;
    };
    /** The memory of the namespace of the person. */
    memory: {
        get(): Promise<{ configured: false } | { configured: true; apiUrl: string; mcpUrl?: string; namespace: string }>;
        search(query: string, limit?: number): Promise<AgenticoMemoryHit[]>;
        write(input: { title: string; content: string; documentId?: string }): Promise<{ id?: string }>;
    };
    projects: {
        list(): Promise<{ app?: string; project: string; organization?: string; projects?: AgenticoProject[]; places?: AgenticoProjectPlace[]; usable?: AgenticoUsable; namespaces: AgenticoNamespaceRow[] }>;
        set(namespace: string, patch: { runnerId?: string; memoryId?: string | null }): Promise<void>;
        /** CR-047: where a project works (its key `organization/project`); empty settings go back to the organization's. */
        settings?(project: string, settings: ProjectSettings): Promise<ProjectSettings>;
        /** CR-047: what the organization has on a runner it may put a project on (null: the runner does not answer). */
        runner?(runnerId: string): Promise<{ models: RunnerModels | null; defaults: Record<string, AgenticoRunnerDefault> }>;
        /** #45: what each agent of a project will use (the agents as the app has them, with their own defaults). */
        resolve?(project: string, agents: Array<{ id: string; model?: string; effort?: AgentEffort }>): Promise<AgenticoResolvedModels>;
        /** #45: the choices of every project written again on its runner (2.16); what happened to each. */
        syncChoices?(): Promise<Record<string, 'ok' | 'unsupported' | 'failed' | 'cloud'>>;
    };
    /** CR-036: the activity log, the review queue, budgets, alerts and guidelines (absent in a backend written before). */
    activity?: AgenticoActivityClient;
}

/** CR-036: the filters of the activity log. */
export type AgenticoActivityFilter = { agent?: string; role?: string; object?: string; caller?: 'trigger' | 'chat' | 'user'; status?: AgentRun['status']; project?: string; from?: string; to?: string; trials?: boolean; limit?: number };

/** CR-036: the totals of the overview, as the server gives them. */
export type AgenticoActivityOverview = {
    /** CR-039: `byProject`, the runs of each project ('-': without a project). */
    /** `cost`: the real one; CR-069: `subscriptionCost`, the runs on a subscription at their cost of use (not real). */
    activity: { runs: number; byStatus: Record<string, number>; byProject?: Record<string, number>; cost: number; subscriptionCost?: number };
    review: { open: number; byProject: Record<string, number> };
    spend?: AgenticoBudgetsView;
    /** CR-037: the currency of the organization (absent: USD). */
    currency?: { code: string; perUsd: number };
    todo: Array<
        | { kind: 'review'; project: string; count: number }
        | { kind: 'alert'; id: string; alert: AgentAlert }
        | { kind: 'proposal'; id: string; agent: string; scope: string }
    >;
};

/** CR-038: an agent on the server as the panel lists it. */
export type AgenticoAgentCard = { id: string; label: string; description?: string; defaults?: AgentDefaults };

/** CR-036: the budgets of the organization with the spend of the month. */
export type AgenticoBudgetsView = {
    budgets: AgentBudgets;
    /** In USD (D1). */
    /** CR-069: `subscription`, the costs not real of the month (runs on a subscription at their cost of use), apart. */
    spend: { total: number; keys: Record<string, number>; projects: Record<string, number>; unpriced: number; subscription?: { total: number; keys: Record<string, number>; projects: Record<string, number> } };
    /** CR-047: the percentages a project without its own alerts at before its cap (the server's, else 80). */
    defaultThresholds?: number[];
};

/** CR-036: what Agentico keeps of the runs of the agents on the server (`agents/-/…`). */
export interface AgenticoActivityClient {
    list(filter?: AgenticoActivityFilter): Promise<{ activity: AgentActivity[] }>;
    /**
     * CR-068: the runs on `objects` (at most 20) as they start, change and end: those of the log first, then each one
     * written. Ends when `signal` aborts or the connection drops (ask again).
     */
    stream?(objects: readonly string[], signal?: AbortSignal): AsyncIterable<ObjectRun>;
    /**
     * CR-080: the workers of the organization in real time: the state first (its runners, their workers, the turns at
     * work), then each turn that starts, changes or ends. Ends when `signal` aborts or the connection drops (ask again).
     */
    workers?(signal?: AbortSignal): AsyncIterable<WorkersStreamItem>;
    get(id: string): Promise<AgentActivity>;
    rerun(id: string, options?: { model?: string; confirmOverBudget?: boolean }): Promise<AgentRun>;
    correct(id: string, corrected: unknown): Promise<AgentCorrection>;
    reviews(filter?: { status?: AgentReview['status']; project?: string }): Promise<AgentReview[]>;
    approve(reviewId: string): Promise<AgentReview>;
    correctReview(reviewId: string, corrected: unknown): Promise<AgentReview>;
    discard(reviewId: string): Promise<AgentReview>;
    budgets: { get(): Promise<AgenticoBudgetsView>; set(budgets: AgentBudgets): Promise<AgenticoBudgetsView> };
    /** CR-038: the currency of the organization (null: USD); set by an admin. */
    currency?: { get(): Promise<{ code: string; perUsd: number } | null>; set(currency: { code: string; perUsd: number } | null): Promise<{ code: string; perUsd: number } | null> };
    /** CR-038: the agents on the server where the person is (their card's defaults), for the models of a project. */
    cards?(): Promise<AgenticoAgentCard[]>;
    /** CR-038: the models of a project (its key `organization/project`); absent on a server before. */
    models?: { get(project: string): Promise<AgentProjectModels>; set(project: string, models: AgentProjectModels): Promise<AgentProjectModels> };
    alerts(all?: boolean): Promise<AgentAlert[]>;
    closeAlert(id: string): Promise<void>;
    overview(): Promise<AgenticoActivityOverview>;
    guidelines(agent: string): Promise<{ guidelines: AgentGuidelines | null; proposals: AgentProposal[] }>;
    clearGuidelines(agent: string): Promise<void>;
    propose(agent: string, proposed: string[], reason: string): Promise<AgentProposal>;
    decide(agent: string, proposalId: string, approve: boolean): Promise<AgentProposal>;
    review(agent: string): Promise<{ proposal?: AgentProposal; errors: number; skipped?: string }>;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** The path of a package (`<owner>/<name>`) in an address. */
const packagePath = (name: string) => name.split('/').map(encodeURIComponent).join('/');

export function createAgenticoBackend(options: AgenticoBackendOptions): AgenticoBackend {
    const base = options.baseUrl.replace(/\/+$/, '');
    const fetchImpl = (...args: Parameters<typeof fetch>) => (options.fetch ?? fetch)(...args);
    const pollMs = options.pollMs ?? 1500;

    async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
        const response = await fetchImpl(`${base}${path}`, {
            method,
            headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...(await options.headers?.()) },
            ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        });
        const text = await response.text();
        let parsed: unknown = {};
        try {
            parsed = text ? JSON.parse(text) : {};
        } catch {
            parsed = {};
        }
        if (!response.ok) {
            const code = parsed && typeof parsed === 'object' && 'error' in parsed ? String((parsed as { error: unknown }).error) : `http-${response.status}`;
            // A refused key is an outcome, not a failure: the caller reads it.
            if (response.status === 422 && parsed && typeof parsed === 'object' && 'ok' in parsed) return parsed as T;
            const { error: _error, ...details } = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
            throw new AgenticoBackendError(response.status, code, details);
        }
        return parsed as T;
    }

    /** CR-056: the server-sent events of a run, read as they come; nothing kept but the line being read. */
    async function* runEvents(runId: string, after?: number, signal?: AbortSignal): AsyncGenerator<AgenticoRunStreamItem> {
        const query = after !== undefined ? `?after=${after}` : '';
        for await (const { name, data } of serverEvents(`/packages/runs/${encodeURIComponent(runId)}/events${query}`, signal)) {
            yield name === 'run' ? { type: 'run', run: data as AgentRun } : { type: 'event', event: data as AgenticoRunEvent };
        }
    }

    /** CR-068: the runs on objects, from `GET agents/-/activity/stream`. */
    async function* objectRunsOf(objects: readonly string[], signal?: AbortSignal): AsyncGenerator<ObjectRun> {
        const query = new URLSearchParams();
        for (const object of objects.slice(0, 20)) query.append('object', object);
        for await (const { name, data } of serverEvents(`/agents/-/activity/stream?${query.toString()}`, signal)) {
            if (name === 'run' && data && typeof data === 'object') yield data as ObjectRun;
        }
    }

    /** CR-080: the workers of the organization, from `GET agents/-/workers/stream`. */
    async function* workersOf(signal?: AbortSignal): AsyncGenerator<WorkersStreamItem> {
        for await (const { name, data } of serverEvents('/agents/-/workers/stream', signal)) {
            if (!data || typeof data !== 'object') continue;
            if (name === 'state') yield { type: 'state', state: data as WorkersState };
            else if (name === 'turn') yield { type: 'turn', turn: data as WorkerTurn };
        }
    }

    /**
     * CR-091: a message to an agent chat, its events as they come (one JSON per line). CR-092: without a body, the turn
     * running now followed (`GET …/events`).
     */
    async function* agentChatEvents(id: string, body: AgentChatSendBody | undefined, signal?: AbortSignal): AsyncGenerator<RunnerChatEvent> {
        const response = await fetchImpl(`${base}/agents/-/agent-chats/${encodeURIComponent(id)}/${body ? 'messages' : 'events'}`, {
            method: body ? 'POST' : 'GET',
            headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(await options.headers?.()) },
            ...(body ? { body: JSON.stringify(body) } : {}),
            ...(signal ? { signal } : {}),
        });
        if (!response.ok || !response.body) {
            let code = `http-${response.status}`;
            let details: Record<string, unknown> = {};
            try {
                const { error, ...rest } = await response.json() as { error?: string } & Record<string, unknown>;
                if (error) code = error;
                details = rest;
            } catch {
                // Said by its status.
            }
            throw new AgenticoBackendError(response.status, code, details);
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
            const { done, value } = await reader.read();
            buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
            const lines = buffer.split('\n');
            buffer = done ? '' : lines.pop() ?? '';
            for (const line of lines) {
                if (!line.trim()) continue;
                let event: { type?: unknown };
                try {
                    event = JSON.parse(line) as { type?: unknown };
                } catch {
                    continue;
                }
                // The runner keeps the line open with pings; `{ busy: false }`: no turn to follow.
                if (typeof event.type === 'string' && event.type !== 'ping') yield event as RunnerChatEvent;
            }
            if (done) return;
        }
    }

    /** The server-sent events of `path`, parsed: each its name and its JSON data. */
    async function* serverEvents(path: string, signal?: AbortSignal): AsyncGenerator<{ name?: string; data: unknown }> {
        const response = await fetchImpl(`${base}${path}`, { headers: { ...(await options.headers?.()) }, ...(signal ? { signal } : {}) });
        if (!response.ok || !response.body) {
            let code = `http-${response.status}`;
            try {
                const parsed = await response.json() as { error?: string };
                if (parsed.error) code = parsed.error;
            } catch {
                // Said by its status.
            }
            throw new AgenticoBackendError(response.status, code, {});
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
            const { done, value } = await reader.read();
            buffer += decoder.decode(value ?? new Uint8Array(), { stream: !done });
            const blocks = buffer.split('\n\n');
            buffer = done ? '' : blocks.pop() ?? '';
            for (const block of blocks) {
                const lines = block.split('\n');
                const name = lines.find((line) => line.startsWith('event:'))?.slice(6).trim();
                const data = lines.filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
                if (!data) continue;
                let parsed: unknown;
                try {
                    parsed = JSON.parse(data) as unknown;
                } catch {
                    continue;
                }
                yield { ...(name ? { name } : {}), data: parsed };
            }
            if (done) return;
        }
    }

    const connections = (namespace?: string): AIConnectionStore => {
        const query = namespace ? `?namespace=${encodeURIComponent(namespace)}` : '';
        const provider = (id: string) => `/connections/${encodeURIComponent(id)}`;
        return {
            load: () => call<AIConnectionsSnapshot>('GET', `/connections${query}`),
            connect: (id, fields) => call<AIConnectionResult>('POST', `${provider(id)}${query}`, { fields }),
            disconnect: async (id) => { await call('DELETE', `${provider(id)}${query}`); },
            addAccount: (id, fields) => call<AIConnectionResult>('POST', `${provider(id)}/accounts${query}`, { fields }),
            removeAccount: async (id, accountId) => { await call('DELETE', `${provider(id)}/accounts/${encodeURIComponent(accountId)}${query}`); },
            orderAccounts: async (id, ids) => { await call('PUT', `${provider(id)}/accounts/order${query}`, { ids }); },
            renameAccount: async (id, accountId, label) => { await call('PATCH', `${provider(id)}/accounts/${encodeURIComponent(accountId)}${query}`, { label }); },
            setOrder: async (order) => { await call('PUT', `/connections/order${query}`, { order }); },
            models: async (id) => (await call<{ models: AIModelDescriptor[] }>('GET', `${provider(id)}/models${query}`)).models,
        };
    };

    let namespaces: AgenticoNamespaceRow[] = [];
    const fleet: RunnerFleet = {
        list: async () => {
            const [runners, projects] = await Promise.all([
                call<{ runners: RunnerEntry[] }>('GET', '/runners'),
                call<{ namespaces: AgenticoNamespaceRow[] }>('GET', '/projects').catch(() => ({ namespaces: [] })),
            ]);
            namespaces = projects.namespaces;
            return runners.runners;
        },
        add: async (input) => (await call<{ runner: RunnerEntry }>('POST', '/runners', input)).runner,
        update: async (id, patch) => { await call('PATCH', `/runners/${encodeURIComponent(id)}`, patch); },
        remove: async (id) => { await call('DELETE', `/runners/${encodeURIComponent(id)}`); },
        status: (id) => call<RunnerStatus>('GET', `/runners/${encodeURIComponent(id)}/status`),
        startPairing: (input) => call<RunnerPairingStart>('POST', '/runners/pairings', input),
        pairingStatus: (id) => call<RunnerPairingState>('GET', `/runners/pairings/${encodeURIComponent(id)}`),
        install: async (input: { name: string; domain: string; access: RunnerSshAccess }, onProgress) => {
            const { installId } = await call<{ installId: string }>('POST', '/runners/installs', input);
            let next = 0;
            for (;;) {
                await wait(pollMs);
                const state = await call<{ status: 'running' | 'done' | 'error'; lines: string[]; next: number; runnerId?: string; error?: string }>('GET', `/runners/installs/${encodeURIComponent(installId)}?from=${next}`);
                for (const line of state.lines) onProgress({ line });
                next = state.next;
                if (state.status === 'error') throw new Error(state.error ?? 'installation failed');
                if (state.status === 'done') {
                    const runners = await fleet.list();
                    const runner = runners.find((item) => item.id === state.runnerId);
                    if (!runner) throw new Error('installation failed');
                    return runner;
                }
            }
        },
        tenants: {
            list: async () => namespaces.map((row) => ({ id: row.namespace, name: row.name ?? row.namespace, ...(row.runner ? { runnerId: row.runner.id } : {}) })),
            assign: async (namespace, runnerId) => { await call('PUT', `/namespaces/${encodeURIComponent(namespace)}`, { runnerId }); },
        },
    };

    const runnerClient = (path: string) => new RunnerClient({ url: `${base}/${path}`, ...(options.fetch ? { fetch: options.fetch } : {}), ...(options.headers ? { headers: options.headers } : {}) });

    return {
        ...(options.id ? { id: options.id } : {}),
        me: () => call<AgenticoMe>('GET', '/me'),
        settingsStore: () => ({
            load: async () => (await call<{ settings: Partial<AgenticoSettings> }>('GET', '/me/settings')).settings,
            save: async (settings) => { await call('PUT', '/me/settings', { settings }); },
        }),
        routingStore: () => {
            let editable: boolean | undefined;
            return {
                load: async () => {
                    const answer = await call<{ changes: AgenticoRoutingChanges; editable: boolean }>('GET', '/routing');
                    editable = answer.editable;
                    return answer.changes;
                },
                save: async (changes) => { await call('PUT', '/routing', { changes }); },
                canSave: async () => editable ?? (await call<{ editable: boolean }>('GET', '/routing')).editable,
            };
        },
        mcpAccess: {
            get: () => call<McpAccessView>('GET', '/mcp-access'),
            setPublic: async (access) => (await call<{ public: McpPublicAccess }>('PUT', '/mcp-access/public', { public: access })).public,
            createKey: (key) => call<{ key: McpKeyView; secret: string }>('POST', '/mcp-access/keys', { key }),
            updateKey: async (id, key) => (await call<{ key: McpKeyView }>('PUT', `/mcp-access/keys/${encodeURIComponent(id)}`, { key })).key,
            revokeKey: async (id) => { await call('DELETE', `/mcp-access/keys/${encodeURIComponent(id)}`); },
        },
        packages: {
            get: () => call<PackagesState>('GET', '/packages'),
            setActive: (kind, name, active, confirm) => call<PackagesState>('PUT', '/packages/active', { kind, name, active, ...(confirm ? { confirm: true } : {}) }),
            toolConfig: (name, kind) => call<AgenticoToolConfig>('GET', `/packages/config/${packagePath(name)}${kind === 'workflow' ? '?kind=workflow' : ''}`),
            setToolConfig: (name, values, kind) => call<AgenticoToolConfig>('PUT', `/packages/config/${packagePath(name)}${kind === 'workflow' ? '?kind=workflow' : ''}`, { values }),
            workflow: async (name, declared) => (await call<{ workflow: WorkflowState }>('GET', `/packages/workflows/${packagePath(name)}${declared ? `?declared=${encodeURIComponent(declared)}` : ''}`)).workflow,
            setWorkflow: (id, active, confirm) => call<PackagesState>('PUT', `/packages/declared/${encodeURIComponent(id)}`, { active, ...(confirm ? { confirm: true } : {}) }),
            checkWorkflow: (id) => call('POST', `/packages/declared/${encodeURIComponent(id)}/check`, {}),
            setWorkflowSchedules: async (name, set) => (await call<{ workflow: WorkflowState }>('PUT', `/packages/workflows/${packagePath(name)}/schedules`, set)).workflow,
            setWorkflowRules: async (name, patch) => (await call<{ workflow: WorkflowState }>('PUT', `/packages/workflows/${packagePath(name)}/rules`, patch)).workflow,
            rotateWebhook: async (name, trigger) => {
                const answer = await call<{ workflow: WorkflowState; followed?: WebhookFollowed }>('POST', `/packages/workflows/${packagePath(name)}/webhooks/${encodeURIComponent(trigger)}/rotate`, {});
                return { ...answer.workflow, ...(answer.followed ? { followed: answer.followed } : {}) };
            },
            launchWorkflow: (name, event, trigger) => call('POST', `/packages/workflows/${packagePath(name)}/launch`, { event, ...(trigger ? { trigger } : {}) }),
            run: async (kind, name, input, command) => (await call<{ run: AgentRun }>('POST', '/packages/run', { kind, name, input, ...(command ? { command } : {}) })).run,
            sync: async () => (await call<{ reports: PackageSyncReport[] }>('POST', '/packages/sync')).reports,
            installed: () => call<PackagesInstalled>('GET', '/packages/installed'),
            githubIssues: () => call<GitHubIssuesState>('GET', '/packages/github-issues'),
            rotateGitHubIssuesWebhook: () => call<{ state: GitHubIssuesState; followed?: WebhookFollowed }>('POST', '/packages/github-issues/webhook/rotate', {}),
            migrateGitHubIssues: async () => (await call<{ migration: GitHubIssuesMigration }>('POST', '/packages/github-issues/migrate', {})).migration,
            seeGitHubIssuesEvents: () => call<GitHubIssuesState>('POST', '/packages/github-issues/events/seen', {}),
            launch: async (request) => (await call<{ run: AgentRun }>('POST', '/packages/runs', request)).run,
            getRun: async (runId) => (await call<{ run: AgentRun }>('GET', `/packages/runs/${encodeURIComponent(runId)}`)).run,
            runEvents: (runId, after, signal) => runEvents(runId, after, signal),
            cancelRun: async (runId) => (await call<{ run: AgentRun }>('POST', `/packages/runs/${encodeURIComponent(runId)}/cancel`, {})).run,
            approveRun: async (runId, ids) => (await call<{ run: AgentRun }>('POST', `/packages/runs/${encodeURIComponent(runId)}/approve`, ids?.length ? { ids } : {})).run,
            rejectRun: async (runId, reason, ids) => (await call<{ run: AgentRun }>('POST', `/packages/runs/${encodeURIComponent(runId)}/reject`, { ...(reason ? { reason } : {}), ...(ids?.length ? { ids } : {}) })).run,
            forgetChat: async (chat) => { await call('POST', '/packages/forget-chat', { chat }); },
        },
        chats: () => ({
            load: async (scopeId) => (await call<{ chats: EntityChatSnapshot[] }>('GET', `/chats?scope=${encodeURIComponent(scopeId)}`)).chats,
            save: async (chat) => { await call('PUT', '/chats', { chat }); },
            remove: async (scopeId, subagentId, entityId) => {
                await call('DELETE', `/chats?${new URLSearchParams({ scope: scopeId, subagent: subagentId, entity: entityId })}`);
            },
        }),
        /** CR-034: the names of the accounts of the namespace on the runner (provider, id, name), for the replies of the chat. */
        runnerUpdates: {
            latest: async (runnerId) => (await call<{ version: string | null }>('GET', runnerId ? `/runners/${encodeURIComponent(runnerId)}/latest` : '/runners/latest')).version,
            start: async (runnerId, version) => (await call<{ update: AgenticoRunnerUpdate }>('POST', `/runners/${encodeURIComponent(runnerId)}/update`, { version })).update,
            state: async (runnerId) => (await call<{ update: AgenticoRunnerUpdate | null }>('GET', `/runners/${encodeURIComponent(runnerId)}/update`)).update,
            linkCoolify: async (runnerId, link) => (await call<{ runner: { coolify?: AgenticoRunnerCoolify } }>('PUT', `/runners/${encodeURIComponent(runnerId)}/coolify`, link)).runner.coolify,
            unlinkCoolify: async (runnerId) => { await call('DELETE', `/runners/${encodeURIComponent(runnerId)}/coolify`); },
        },
        runnerLimits: {
            get: async (runnerId) => (await call<{ limits: AgenticoRunnerLimits }>('GET', `/runners/${encodeURIComponent(runnerId)}/limits`)).limits,
            set: async (runnerId, patch) => (await call<{ limits: AgenticoRunnerLimits }>('PUT', `/runners/${encodeURIComponent(runnerId)}/limits`, patch)).limits,
        },
        runnerAccountNames: async () => (await call<{ accounts: Array<{ provider: string; id: string; label?: string }> }>('GET', '/runner-account-names')).accounts,
        connections,
        fleet,
        setRunnerUrl: async (id, url) => { await call('PATCH', `/runners/${encodeURIComponent(id)}`, { url }); },
        checkRunnerUrl: (id, url) => call('POST', `/runners/${encodeURIComponent(id)}/check-url`, { url }),
        runner: () => runnerClient('runner'),
        runnerOfNamespace: () => runnerClient('runner-namespace'),
        runnerDefaults: {
            get: async (use) => (await call<{ defaults: Record<string, AgenticoRunnerDefault> }>('GET', `/runner-defaults${use === 'chat' ? '?for=chat' : ''}`)).defaults,
            set: async (provider, value) => (await call<{ defaults: Record<string, AgenticoRunnerDefault> }>('PUT', '/runner-defaults', { provider, ...value })).defaults,
        },
        chatAgents: {
            get: async () => (await call<{ off: string[] }>('GET', '/chat-agents')).off,
            set: async (off) => (await call<{ off: string[] }>('PUT', '/chat-agents', { off })).off,
        },
        runnerPackages: {
            get: (runnerId) => call<RunnerPackagesState>('GET', `/runners/${encodeURIComponent(runnerId)}/packages`),
            change: (runnerId, action, { kind, name }, confirm) => call<RunnerPackagesState>('POST', `/runners/${encodeURIComponent(runnerId)}/packages`, { action, kind, name, ...(confirm ? { confirm: true } : {}) }),
        },
        organization: {
            get: async () => (await call<{ place: OrganizationPlace }>('GET', '/organization')).place,
            set: async (patch) => (await call<{ place: OrganizationPlace }>('PUT', '/organization', patch)).place,
            missing: (runnerId, use) => call<MissingPackages>('GET', `/organization/missing?runner=${encodeURIComponent(runnerId)}&use=${use}`),
        },
        cloudDefault: {
            get: async () => (await call<{ default: AgenticoRunnerDefault | null }>('GET', '/cloud-default')).default,
            set: async (value) => (await call<{ default: AgenticoRunnerDefault | null }>('PUT', '/cloud-default', value)).default,
        },
        memories: {
            list: async () => (await call<{ memories: AgenticoMemory[] }>('GET', '/memories')).memories,
            key: async (id) => (await call<{ key: string }>('POST', `/memories/${encodeURIComponent(id)}/key`)).key,
            check: (input) => call<AgenticoMemoryCheck>('POST', '/memories/check', input),
            add: async (input) => (await call<{ memory: AgenticoMemory }>('POST', '/memories', input)).memory,
            update: async (id, patch) => (await call<{ memory: AgenticoMemory }>('PATCH', `/memories/${encodeURIComponent(id)}`, patch)).memory,
            remove: async (id) => { await call('DELETE', `/memories/${encodeURIComponent(id)}`); },
            namespaces: async (id) => (await call<{ namespaces: AgenticoMemoryNamespace[] }>('GET', `/memories/${encodeURIComponent(id)}/namespaces`)).namespaces,
        },
        memory: {
            get: () => call('GET', '/memory'),
            search: async (query, limit) => (await call<{ results: AgenticoMemoryHit[] }>('POST', '/memory/search', { query, ...(limit ? { limit } : {}) })).results,
            write: (input) => call('POST', '/memory/write', input),
        },
        projects: {
            list: () => call('GET', '/projects'),
            set: async (namespace, patch) => { await call('PUT', `/namespaces/${encodeURIComponent(namespace)}`, patch); },
            settings: async (project, settings) => (await call<{ settings: ProjectSettings }>('PUT', '/projects/settings', { project, settings })).settings,
            runner: (runnerId) => call('GET', `/projects/runners/${encodeURIComponent(runnerId)}`),
            resolve: (project, agents) => call('POST', '/projects/resolve', { project, agents }),
            syncChoices: async () => (await call<{ projects: Record<string, 'ok' | 'unsupported' | 'failed' | 'cloud'> }>('POST', '/projects/choices/sync')).projects,
        },
        activity: { ...activityClient(call), stream: objectRunsOf, workers: workersOf },
        agentChats: {
            send: agentChatEvents,
            stop: async (id) => (await call<{ stopped: boolean }>('POST', `/agents/-/agent-chats/${encodeURIComponent(id)}/stop`)).stopped,
            busy: async (id) => (await call<{ busy: boolean }>('GET', `/agents/-/agent-chats/${encodeURIComponent(id)}`)).busy,
            follow: (id, signal) => agentChatEvents(id, undefined, signal),
            files: (id) => call<RunnerAgentChatFiles>('GET', `/agents/-/agent-chats/${encodeURIComponent(id)}/files`),
            file: (id, path) => call<RunnerAgentChatFile>('GET', `/agents/-/agent-chats/${encodeURIComponent(id)}/files/${path.split('/').map(encodeURIComponent).join('/')}`),
            close: async (id, given = {}) => (await call<{ closed: boolean }>('DELETE', `/agents/-/agent-chats/${encodeURIComponent(id)}${given.forget ? '?forget=true' : ''}`)).closed,
            approve: async (id, callId, decision) => (await call<{ answered: boolean }>('POST', `/agents/-/agent-chats/${encodeURIComponent(id)}/approvals/${encodeURIComponent(callId)}`, decision)).answered,
        },
    };
}

/** CR-036: the client of the routes `agents/-/…`. */
function activityClient(call: <T>(method: string, path: string, body?: unknown) => Promise<T>): AgenticoActivityClient {
    const root = '/agents/-';
    const id = (value: string) => encodeURIComponent(value);
    const search = (values: Record<string, string | number | boolean | undefined>) => {
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== '') params.set(key, String(value));
        const text = params.toString();
        return text ? `?${text}` : '';
    };
    return {
        list: (filter = {}) => call('GET', `${root}/activity${search(filter)}`),
        get: async (activityId) => (await call<{ activity: AgentActivity }>('GET', `${root}/activity/${id(activityId)}`)).activity,
        rerun: async (activityId, options = {}) => (await call<{ run: AgentRun }>('POST', `${root}/activity/${id(activityId)}/rerun`, options)).run,
        correct: async (activityId, corrected) => (await call<{ correction: AgentCorrection }>('POST', `${root}/activity/${id(activityId)}/correct`, { corrected })).correction,
        reviews: async (filter = {}) => (await call<{ reviews: AgentReview[] }>('GET', `${root}/reviews${search(filter)}`)).reviews,
        approve: async (reviewId) => (await call<{ review: AgentReview }>('POST', `${root}/reviews/${id(reviewId)}/approve`, {})).review,
        correctReview: async (reviewId, corrected) => (await call<{ review: AgentReview }>('POST', `${root}/reviews/${id(reviewId)}/correct`, { corrected })).review,
        discard: async (reviewId) => (await call<{ review: AgentReview }>('POST', `${root}/reviews/${id(reviewId)}/discard`, {})).review,
        budgets: {
            get: () => call('GET', `${root}/budgets`),
            set: (budgets) => call('PUT', `${root}/budgets`, budgets),
        },
        currency: {
            get: async () => (await call<{ currency: { code: string; perUsd: number } | null }>('GET', `${root}/currency`)).currency,
            set: async (currency) => (await call<{ currency: { code: string; perUsd: number } | null }>('PUT', `${root}/currency`, { currency })).currency,
        },
        cards: async () => (await call<{ agents: AgenticoAgentCard[] }>('GET', '/agents')).agents,
        models: {
            get: async (project) => (await call<{ models: AgentProjectModels }>('GET', `${root}/models?project=${encodeURIComponent(project)}`)).models,
            set: async (project, models) => (await call<{ models: AgentProjectModels }>('PUT', `${root}/models`, { project, models })).models,
        },
        alerts: async (all) => (await call<{ alerts: AgentAlert[] }>('GET', `${root}/alerts${all ? '?all=true' : ''}`)).alerts,
        closeAlert: async (alertId) => { await call('POST', `${root}/alerts/${id(alertId)}/close`, {}); },
        overview: () => call('GET', `${root}/overview`),
        guidelines: (agent) => call('GET', `${root}/guidelines/${id(agent)}`),
        clearGuidelines: async (agent) => { await call('DELETE', `${root}/guidelines/${id(agent)}`); },
        propose: async (agent, proposed, reason) => (await call<{ proposal: AgentProposal }>('POST', `${root}/proposals/${id(agent)}`, { proposed, reason })).proposal,
        decide: async (agent, proposalId, approve) => (await call<{ proposal: AgentProposal }>('POST', `${root}/proposals/${id(agent)}/${id(proposalId)}/${approve ? 'approve' : 'reject'}`, {})).proposal,
        review: (agent) => call('POST', `${root}/review/${id(agent)}`, {}),
    };
}
