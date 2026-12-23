// CR-025: the server of Agentico, one `handle(Request)` the host mounts under a path of its own (a route of Hono, a
// Cloud Function). Who asks comes from the host (`identity`): the app, the organization and the project (CR-031). The
// records of the server and the tenant on the runner are of the organization; the memory is of the project
// (`<organization>:<project>`). With `naming: 'legacy'` (until the host migrates its data) the names stay those before
// CR-031: `<app>[-<tenant>]` for all of them. No answer and no log carries a key, a prompt or a reply.
import { RunnerError, type RunnerStatus } from '@llmnative/runner/client';
import { createConnections, type AdapterFactory } from './connections';
import { createMemories, MemoryError, type MemoryEntry, type MemoryViewer } from './memories';
import { APP_ID, inProject, memoryNamespace, namespaceOf, NamespaceError, ORGANIZATION_ID, organizationId, PROJECT_REF, tenantOf } from './namespace';
import type { AgenticoIdentity, AgenticoKnownProject, AgenticoKnownTenant, AgenticoRecords, AgenticoRole, AgenticoSecrets } from './ports';
import { createAgentRunner, type AgentModelPort, type AgentRunHooks, type AgentServerTool } from './agents';
import { createConnectionsModelPort } from './modelPort';
import { PersonalError, createPersonal } from './personal';
import { createMcpAccess } from './mcpAccess';
import { McpAccessError, cleanMcpPublic, publicReaders } from '../domain/mcpAccess';
import { createMcpEndpoint } from './mcpEndpoint';
import { importFromHost, type AgenticoHostImport } from './importFromHost';
import { AgentRegistryError, createAgentRegistry, type AgentCode, type AgentEntry, type AgentScope } from './agentRegistry';
import type { AgentRunRequest } from '../domain/agentRun';
import type { AgentSpec } from '../domain/agentSpec';
import { checkAgentSchema } from '../domain/agentSchema';
import { liveResync, MAX_OBJECTS, objectRunsStream } from './objectRuns';
import { workersStream } from './workersStream';
import type { WorkersRunner } from '../domain/workerTurns';
import { AgentActivityError, createActivity, MODELS, REVIEWER_AGENT, type AgentActivityFilter, type AgentActivityOptions, type AgentActivityViewer } from './activity';
import { createFleet, FleetError, NAMESPACES, type NamespaceRecord, type RunnerConnection, type RunnerDefault, type RunnerEntry, type RunnerViewer } from './runners';
import { CLOUD_PLACE, cleanProjectSettings, type MemoryPlace, type ProjectSettings } from '../domain/projectSettings';
import { planPlaces, type OrganizationPlace, type PlaceDefault } from '../domain/organizationPlace';
import { resolveAgentModel, runnerDefaultModel, type AgentEffort, type AgentProjectModels } from '../domain/projectModels';
import { agentPackageOf, GITHUB_ISSUES, GITHUB_ISSUES_WEBHOOK, packageName, type AppPackage, type PackageKind, type PackagesState, type WebhookFollowed } from '../domain/runnerPackages';
import type { AppWorkflows } from '../domain/appWorkflows';
import { agentChatRoute, createAgentChatTurns, type AgentChatsHooks } from './agentChatRoute';
import { createPackages, PACKAGE_RUNS, PackagesError, type AgentChatClient, type AgentChatsMoved, type AgenticoPackages, type PackageLaunch, type PackageRunStreamItem } from './packages';
import { latestImageRelease } from './imageReleases';

/** CR-047: where each project works (its key `organization/project`, as its budget and its models). */
export const PROJECT_SETTINGS = 'agentico_project_settings';
type ProjectSettingsRecord = ProjectSettings & { id: string; updatedAt?: string; updatedBy?: string };

export type AgenticoServerOptions = {
    /** Who asks, from the sign-in of the host; null: not signed in (401). */
    identity: (request: Request) => Promise<AgenticoIdentity | null>;
    records: AgenticoRecords;
    secrets: AgenticoSecrets;
    /** How the platform is named on the runners it connects (their console shows it), e.g. "Consuletica CRM". */
    platformName: string;
    /** The organizations the app knows (tenants before CR-031), listed even before they have a runner or a memory. */
    tenants?: (identity: AgenticoIdentity) => Promise<AgenticoKnownTenant[]>;
    /** CR-031: the projects of the organization of the person, as the app knows them (its sites, its repositories). */
    projects?: (identity: AgenticoIdentity) => Promise<AgenticoKnownProject[]>;
    /**
     * CR-031: the names of the records, of the tenant on the runner and of the memory. `legacy` (the default until the
     * host migrates, `migrateAgenticoNamespaces`): `<app>[-<tenant>]` for all of them, as before. `organization`: the
     * organization for records and runner, `<organization>:<project>` for the memory of a project.
     */
    naming?: 'legacy' | 'organization';
    /**
     * The headers that carry the session of the host (e.g. `x-session`): never forwarded by the proxy of the AI
     * requests. The session must not be in `authorization` there, which is the provider's.
     */
    sessionHeaders?: string[];
    /**
     * Whether the admin of a namespace connects and administers runners and memories of its own (CR-027, CR-028), as
     * in Playbook where every organization keeps its own. Absent: they are the platform's (the CMS, where assigning the
     * infrastructure to a tenant is a platform action), and an admin only uses them.
     */
    tenantOwned?: { runners?: boolean; memories?: boolean };
    /**
     * CR-062: whoever administers a memory may copy its key (`POST /memories/:id/key`, never cached, never logged), to
     * use the memory from another tool. Absent: a key never leaves the server.
     */
    memoryKeyCopy?: boolean;
    /** The path the handler is mounted on (e.g. `/api/agentico`): stripped from every request. */
    basePath?: string;
    /**
     * CR-052: the address of the MCP server of the app, as its callers reach it (behind a proxy the address of a request
     * may not be it). Absent: `<origin of the request><basePath>/mcp`.
     */
    mcpUrl?: string;
    /**
     * CR-053: the app whose MCP endpoint this server answers at `<basePath>/mcp` (its agents and tools, the keys and the
     * public access of its page MCP). Absent: no endpoint.
     */
    mcpApp?: string;
    /**
     * CR-057: the address of this handler (its `basePath` included) as the runners reach it, e.g.
     * `https://app.example.com/api/agentico`. A runner tells the runs of the workflows at
     * `<publicUrl>/runner-events/<app>/<runner>` (signed); absent, they are only read again from the runner.
     */
    publicUrl?: string;
    adapter?: AdapterFactory;
    fetch?: typeof fetch;
    connectRunner?: (url: string, key?: string) => RunnerConnection;
    /** CR-084: the chats of a runner for an agent chat (its key, its labels); by default its `RunnerClient`. */
    connectAgentChats?: (target: { url: string; key: string; headers: Record<string, string> }) => AgentChatClient;
    install?: Parameters<typeof createFleet>[0]['install'];
    log?: (event: string, details?: Record<string, unknown>) => void;
    now?: () => number;
    /** CR-078: how long the move of an organization waits for the runs of the engine of before, and how often it looks (ms). */
    migrationWait?: { maxMs: number; pollMs: number };
    /**
     * CR-035: the agents of the app on the server, through the one contract (`agents` routes). `code`: those written
     * in code (their cards, and their code when they have no instruction); `model`: the model port of the app for the
     * declarative ones (D3: its own connections until phase 5); `tools`: its tools with their effect; `hooks`: what
     * the app adds to a run. Absent: no agents here (the routes answer 404).
     */
    /**
     * CR-038: who sees the chats kept on the server — `organization` (default): the people of the organization of a
     * scope; `person`: only who wrote them (an app whose chats are private, as the CMS).
     */
    chats?: 'organization' | 'person';
    agents?: {
        code?: AgentCode[];
        /**
         * CR-038: absent, the agents answer with the Cloud keys kept in Agentico (`createConnectionsModelPort`): those
         * of the organization of the run, else of `namespace`. A port of the app still wins (until it migrates).
         */
        model?: AgentModelPort;
        /** CR-038: the connections that pay for a run without an organization (an app without organizations: the app). */
        namespace?: string;
        tools?: AgentServerTool[];
        /**
         * CR-054: the packages of the app for its runners (runner 2.7): tools as programs (`defineToolPackage`) and agents
         * written as packages (`defineAgentPackage`). The declarative agents of `code` registered for the app become
         * packages too, when they can (no tools, no memory). They go to every runner of the app when it connects and
         * once per start of the server.
         */
        packages?: AppPackage[];
        /**
         * CR-073: after a new address of a webhook of a workflow, the app moves its source there (e.g. the webhook of a
         * GitHub App): `{ ok: true }`, or `{ ok: false, detail }` when it could not. Absent: the source is the person's.
         */
        onWebhookRotated?: (input: { namespace: string; workflow: string; trigger: string; url: string; by?: string }) => Promise<WebhookFollowed | undefined>;
        /**
         * CR-084: the agent chats of an organization left on the runner of its background work of before, once it moved
         * to another: the app closes them (`packages(app).agentChats.close`), with their work when there is some.
         */
        onAgentChatsMoved?: (moved: AgentChatsMoved) => Promise<void>;
        /**
         * CR-091: the agent chats of the app as chats of Agentico (`agents/-/agent-chats/:id…`): who may open, write to,
         * read and close one (`authorize`, required), what one starts with (`prepare`) and each turn once over (`onTurn`).
         * Absent: the routes answer 403.
         */
        agentChats?: AgentChatsHooks;
        // CR-078: for the one address of the GitHub App of an organization (its workflows on GitHub issues), `workflow` is
        // `github-issues` and `trigger` is `github`.
        /**
         * CR-076: the workflows an organization has, when a workflow package of the app runs many (its engine): each with its
         * own switch in the page Workflows. The engine must have `offField` in its configuration and skip those in it.
         */
        workflows?: AppWorkflows;
        hooks?: AgentRunHooks;
        /**
         * CR-036: the activity log of the agents (on by default, in the records of Agentico): the price list of the app,
         * the retention, the examples, the Reviewer, and what the app does with an alert or a decision. `false`: none.
         */
        activity?: false | Omit<AgentActivityOptions, 'records' | 'card' | 'tools' | 'now' | 'log'>;
    };
};

class HttpError extends Error {
    readonly status: number;
    readonly details: Record<string, unknown>;

    constructor(status: number, message: string, details: Record<string, unknown> = {}) {
        super(message);
        this.status = status;
        this.details = details;
    }
}

const RANK: Record<AgenticoRole, number> = { member: 0, admin: 1, platform: 2 };

/**
 * Where a person is (CR-031): the app, the organization (`key` names its records and its tenant on the runner), the
 * project, and the memory they read and write.
 */
export type AgenticoScope = { app: string; organization?: string; project?: string; key: string; memory: string; legacy: boolean };

/** The scope of an identity, with the names of `naming`. */
export function scopeOf(identity: AgenticoIdentity, naming: 'legacy' | 'organization' = 'legacy'): AgenticoScope {
    const current = identity.app !== undefined;
    const app = current ? identity.app! : (identity as { project: string }).project;
    const organization = current ? (identity as { organization?: string }).organization || undefined : (identity as { tenant?: string }).tenant || undefined;
    const project = current ? (identity as { project?: string }).project || undefined : undefined;
    if (!APP_ID.test(app)) throw new NamespaceError(`invalid app "${app}"`);
    if (project !== undefined && !PROJECT_REF.test(project)) throw new NamespaceError(`invalid project "${project}"`);
    if (naming === 'legacy') {
        const key = namespaceOf(app, organization);
        return { app, ...(organization ? { organization } : {}), ...(project ? { project } : {}), key, memory: key, legacy: true };
    }
    if (organization) organizationId(organization);
    // An app without organizations names its own tenant and records.
    const key = organization ?? app;
    const memory = organization || project ? memoryNamespace(organization, project) : app;
    return { app, ...(organization ? { organization } : {}), ...(project ? { project } : {}), key, memory, legacy: false };
}
/** CR-053: the version the MCP endpoint gives of itself. */
const MCP_SERVER_VERSION = '1.0.0';
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/** The routes of a person on the runner (as forwardToRunner of the runner allows them). */
/** CR-034: a default of Agentico (`reasoning`) as the runner keeps it (`effort`, 2.4), and back. */
const toRunnerDefault = (value: RunnerDefault) => ({ ...(value.model ? { model: value.model } : {}), ...(value.reasoning ? { effort: value.reasoning } : {}) });
const fromRunnerDefault = (value: { model?: string; effort?: string }): RunnerDefault => {
    const effort = value.effort === 'xhigh' ? 'high' : value.effort;
    return { ...(value.model ? { model: value.model } : {}), ...(effort && ['low', 'medium', 'high', 'max'].includes(effort) ? { reasoning: effort as RunnerDefault['reasoning'] } : {}) };
};

/** CR-034: the latest release of the runner, as npm has it, read at most once an hour (CR-042: a failed read is not kept). */
let latestRelease: { version: string | null; at: number } | null = null;
async function latestRunnerRelease(fetchImpl: typeof fetch): Promise<string | null> {
    if (latestRelease && Date.now() - latestRelease.at < 60 * 60_000) return latestRelease.version;
    const read = await fetchImpl('https://registry.npmjs.org/@llmnative%2frunner/latest', { headers: { accept: 'application/json' } })
        .then((answer) => (answer.ok ? answer.json() as Promise<{ version?: unknown }> : null))
        .catch(() => null);
    const version = typeof read?.version === 'string' && /^\d+\.\d+\.\d+$/.test(read.version) ? read.version : null;
    if (version) latestRelease = { version, at: Date.now() };
    return version;
}

const PERSON_ROUTE = /^\/v1\/(info|models|complete|defaults(\/.*)?|accounts(\/.*)?|chats(\/.*)?)$/;
/** #45: the choices of the projects on the runner (2.16): the namespace only. */
const CHOICES_ROUTE = '/v1/choices';
/** #45: an agent as the runner names it in the choices of a project. */
const RUNNER_AGENT = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/;

/**
 * #45: the choices of a project as the runner keeps them (2.16): its agents with a model of a provider of the runner
 * (`<provider>::<model>`), with their effort; a model of the Cloud or none is not one.
 */
export function runnerChoicesOf(models: AgentProjectModels | null | undefined): Record<string, { provider: string; model: string; effort?: AgentEffort }> {
    const out: Record<string, { provider: string; model: string; effort?: AgentEffort }> = {};
    for (const [agent, choice] of Object.entries(models?.agents ?? {})) {
        const [provider, model] = choice?.model?.includes('::') ? choice.model.split('::') : [];
        if (!provider || !model || !RUNNER_AGENT.test(agent) || !/^[a-z][a-z0-9-]{0,39}$/.test(provider)) continue;
        out[agent] = { provider, model, ...(choice!.effort ? { effort: choice!.effort } : {}) };
    }
    return out;
}
const CHAT_ROUTE = /^\/v1\/chats\/([a-f0-9]{8})(\/.*)?$/;
/** Where the proxy of the browser may not go, whatever the placeholder says. */
const PROXY_HEADERS_DROPPED = new Set(['host', 'cookie', 'content-length', 'connection', 'origin', 'referer', 'x-llmnative-proxy']);

export function createAgenticoServer(options: AgenticoServerOptions) {
    const { records, secrets } = options;
    const log = options.log ?? (() => undefined);
    // CR-092: the turns of the agent chats running now.
    const agentChatTurns = createAgentChatTurns();
    const fetchImpl = options.fetch ?? fetch;
    // CR-038: the settings of the chats of each person and the chats, kept here.
    const personal = createPersonal({ records, ...(options.now ? { now: () => new Date(options.now!()) } : {}) });
    // CR-052: who reaches the MCP server of the app (the public access and the keys).
    const mcpAccess = createMcpAccess({ records, ...(options.now ? { now: () => new Date(options.now!()) } : {}) });
    const connections = createConnections({ records, secrets, ...(options.adapter ? { adapter: options.adapter } : {}) });
    const memories = createMemories({ records, secrets, fetch: fetchImpl, ...(options.now ? { now: options.now } : {}) });
    const fleets = new Map<string, ReturnType<typeof createFleet>>();
    const naming = options.naming ?? 'legacy';
    // CR-054: the packages of the app on its runners, one service per app (as its fleet).
    const packageServices = new Map<string, AgenticoPackages>();
    const declaredPackages = () => {
        const skipped: Array<{ name: string; reason: string }> = [];
        const fromCode: AppPackage[] = [];
        const toolPackages = (options.agents?.packages ?? []).filter((pkg) => pkg.kind === 'tool').map((pkg) => pkg.name);
        for (const code of options.agents?.code ?? []) {
            const made = agentPackageOf(code.spec, toolPackages);
            if ('package' in made) fromCode.push(made.package);
            else skipped.push({ name: code.spec.id, reason: made.skipped });
        }
        const written = options.agents?.packages ?? [];
        return { packages: [...written, ...fromCode.filter((pkg) => !written.some((item) => item.kind === pkg.kind && item.name === pkg.name))], skipped };
    };
    /** The key of the records (and the tenant on the runner) of an organization of an app. */
    const organizationKey = (app: string, organization: string) => (naming === 'legacy' ? namespaceOf(app, organization) : organizationId(organization));
    // CR-068: while a chat follows objects, the runs of its organization read again every few seconds.
    const live = liveResync(async (held) => {
        const [app, key] = held.split('\n');
        await packagesOf(app).resync(key, true);
    });
    const packagesOf = (app: string): AgenticoPackages => {
        let service = packageServices.get(app);
        if (!service) {
            const publicUrl = options.publicUrl?.replace(/\/+$/, '');
            service = createPackages({
                app, declared: declaredPackages, fleet: fleetOf(app), records, activity, secrets,
                ...(publicUrl ? { notifyUrl: (runnerId: string) => `${publicUrl}/runner-events/${encodeURIComponent(app)}/${encodeURIComponent(runnerId)}` } : {}),
                organizationOf: (key: string) => {
                    try {
                        return naming === 'legacy' ? tenantOf(app, key) : key === app ? undefined : key;
                    } catch {
                        return undefined;
                    }
                },
                ...(options.agents?.workflows ? { workflows: options.agents.workflows } : {}),
                ...(options.agents?.onWebhookRotated ? { followWebhook: options.agents.onWebhookRotated } : {}),
                ...(options.agents?.onAgentChatsMoved ? { agentChatsMoved: options.agents.onAgentChatsMoved } : {}),
                ...(options.connectAgentChats ? { agentChatClient: options.connectAgentChats } : {}),
                ...(options.migrationWait ? { migrationWait: options.migrationWait } : {}),
                ...(options.now ? { now: () => new Date(options.now!()) } : {}), log,
            });
            packageServices.set(app, service);
        }
        return service;
    };
    const fleetOf = (project: string) => {
        let fleet = fleets.get(project);
        if (!fleet) {
            fleet = createFleet({
                project,
                naming,
                platformName: options.platformName,
                records,
                secrets,
                onConnected: (runnerId) => packagesOf(project).connected(runnerId),
                onRemoving: (runnerId, runner) => packagesOf(project).removing(runnerId, runner),
                ...(options.connectRunner ? { connect: options.connectRunner } : {}),
                ...(options.install ? { install: options.install } : {}),
                ...(options.now ? { now: options.now } : {}),
                coolifyFetch: fetchImpl,
            });
            fleets.set(project, fleet);
        }
        return fleet;
    };

    // CR-035: the registry of the agents and their executor.
    // CR-049: a tool of the app keeps the contract of a CLI — input and output schemas, its effect — checked at the
    // start (an app in JavaScript has no compiler to tell it).
    for (const tool of options.agents?.tools ?? []) {
        const problems = [
            ...(tool.effect === 'read' || tool.effect === 'write' ? [] : [`${tool.name}.effect: read or write`]),
            ...checkAgentSchema(tool.inputSchema, `${tool.name}.inputSchema`),
            ...checkAgentSchema(tool.outputSchema, `${tool.name}.outputSchema`),
        ];
        if (problems.length) throw new Error(`Agentico: the tool ${tool.name} breaks its contract — ${problems.join('; ')}`);
    }
    const agentRegistry = options.agents ? createAgentRegistry({ records, code: options.agents.code ?? [], ...(options.now ? { now: () => new Date(options.now!()) } : {}), log }) : null;
    // CR-036: the card of an agent where the request is, and the Reviewer of Agentico (never one of the registry).
    const cardOf = async (id: string, request: AgentRunRequest): Promise<AgentSpec | undefined> => {
        if (id === REVIEWER_AGENT) return activity?.reviewerCard();
        return agentRegistry ? (await agentRegistry.get(id, { organization: request.context?.organization, project: request.context?.project }))?.spec : undefined;
    };
    const activity = agentRegistry && options.agents!.activity !== false
        ? createActivity({
            ...(options.agents!.activity || {}),
            records,
            card: cardOf,
            ...(options.agents!.tools ? { tools: options.agents!.tools } : {}),
            ...(options.now ? { now: () => new Date(options.now!()) } : {}),
            log,
        })
        : null;
    // CR-056: the writes a runner holds, decided from the review queue, go to the runner of the run.
    activity?.setRunnerDecision(async (row, decision) => {
        const launch = row.runner ? await records.get<PackageLaunch>(PACKAGE_RUNS, row.runner.runId) : null;
        if (!launch) throw new PackagesError('not-found', 'run not found');
        await packagesOf(launch.app).decideRun(launch.namespace, launch.id, { admin: true }, { approved: decision.approved, by: decision.by, ...(decision.reason ? { reason: decision.reason } : {}) });
    });
    const agentRunner = agentRegistry
        ? createAgentRunner({
            card: cardOf,
            ...(activity ? { activity } : {}),
            code: (id) => agentRegistry.code(id),
            records,
            log,
            model: options.agents!.model ?? createConnectionsModelPort({
                connections,
                namespace: (context) => context?.organization ?? options.agents!.namespace,
                ...(activity ? { keyAvailable: activity.keyAvailable } : {}),
                log,
            }),
            ...(options.agents!.tools ? { tools: options.agents!.tools } : {}),
            ...(options.agents!.hooks ? { hooks: options.agents!.hooks } : {}),
            ...(options.now ? { now: () => new Date(options.now!()) } : {}),
        })
        : null;
    // CR-053: the MCP endpoint of the app, and what it exposes (the page MCP lists it).
    const mcpEndpoint = createMcpEndpoint({
        app: options.mcpApp ?? '',
        version: MCP_SERVER_VERSION,
        access: mcpAccess,
        registry: agentRegistry,
        runner: agentRunner,
        activity,
        tools: options.agents?.tools ?? [],
        // CR-054: the packages of other apps on the runners of the app (a key of an organization reaches those it has on).
        ...(options.mcpApp ? {
            remote: {
                catalog: async (organization?: string) => {
                    const service = packagesOf(options.mcpApp!);
                    await service.ensureSynced();
                    return organization ? (await service.state(organizationKey(options.mcpApp!, organization), false)).packages : service.everywhere();
                },
                run: (organization: string, kind: PackageKind, name: string, request: AgentRunRequest) => packagesOf(options.mcpApp!).run(organizationKey(options.mcpApp!, organization), { kind, name, request }),
            },
        } : {}),
        now: () => (options.now ? new Date(options.now()) : new Date()),
        log,
    });
    /** What a page sees of an agent: its card without its instructions (the app's prompt), unless it administers. */
    const agentView = (entry: AgentEntry, full: boolean) => ({
        id: entry.spec.id,
        label: entry.spec.label,
        ...(entry.spec.icon ? { icon: entry.spec.icon } : {}),
        ...(entry.spec.description ? { description: entry.spec.description } : {}),
        version: entry.spec.version,
        fingerprint: entry.fingerprint,
        origin: entry.origin,
        scope: entry.scope,
        commands: entry.spec.commands.map(({ instruction, ...command }) => ({ ...command, ...(full && instruction !== undefined ? { instruction } : {}), declarative: instruction !== undefined })),
        tools: entry.spec.tools ?? [],
        memory: entry.spec.memory ?? 'none',
        ...(entry.spec.defaults ? { defaults: entry.spec.defaults } : {}),
        ...(entry.spec.triggers ? { triggers: entry.spec.triggers } : {}),
        ...(entry.spec.pages ? { pages: entry.spec.pages } : {}),
    });

    /** CR-053: the organization of a key is one the app knows (when it lists them). */
    const knownOrganization = async (identity: AgenticoIdentity, given: unknown) => {
        const organization = (given as { organization?: unknown } | undefined)?.organization;
        if (typeof organization === 'string' && organization) {
            organizationId(organization);
            if (options.tenants && !(await options.tenants(identity)).some((tenant) => tenant.id === organization)) throw new McpAccessError('organization: unknown');
        }
        return given;
    };
    /** Who may administer runners (or memories): the platform, and the admins of a namespace when the host lets them. */
    const administrator = (kind: 'runners' | 'memories'): AgenticoRole => (options.tenantOwned?.[kind] ? 'admin' : 'platform');
    const need = (identity: AgenticoIdentity, role: AgenticoRole) => {
        if (RANK[identity.role] < RANK[role]) throw new HttpError(403, 'forbidden');
    };
    const kindOf = (value: unknown): PackageKind => {
        if (value !== 'agent' && value !== 'tool' && value !== 'workflow') throw new HttpError(400, 'kind: agent, tool or workflow');
        return value;
    };
    const nameOf = (value: unknown) => {
        if (typeof value !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}\/[a-z][a-z0-9_-]{0,62}$/.test(value)) throw new HttpError(400, 'name: <owner>/<name>');
        return value;
    };
    /** CR-075: the runners a person administers (their sheet, what is installed on them). */
    const managedRunners = async (identity: AgenticoIdentity, app: string, namespace: string): Promise<Set<string>> => {
        if (RANK[identity.role] < RANK[administrator('runners')]) return new Set();
        return new Set((await fleetOf(app).list(identity.role === 'platform' ? { platform: true } : { platform: false, namespace })).map((runner) => runner.id));
    };
    const body = async (request: Request): Promise<Record<string, unknown>> => {
        try {
            const value = await request.json();
            return value && typeof value === 'object' ? value as Record<string, unknown> : {};
        } catch {
            return {};
        }
    };
    /** Whether a key of the records is of the app: `<app>[-<tenant>]` (legacy), or an organization (or the app itself). */
    const ofApp = (scope: AgenticoScope, key: string) => {
        if (scope.legacy) {
            if (!inProject(scope.app, key)) return false;
            try {
                namespaceOf(scope.app, tenantOf(scope.app, key));
                return true;
            } catch {
                return false;
            }
        }
        return key === scope.app || ORGANIZATION_ID.test(key);
    };
    /** The key of the records of an organization the app knows. */
    const keyOfTenant = (scope: AgenticoScope, tenant: string) => (scope.legacy ? namespaceOf(scope.app, tenant) : organizationId(tenant));
    /** The organization of a key of the records, or undefined for the app itself. */
    const tenantOfKey = (scope: AgenticoScope, key: string) => (scope.legacy ? tenantOf(scope.app, key) : key === scope.app ? undefined : key);

    /** The namespace a request is about: the person's own, or (for the platform) another of the app. */
    const namespaceFor = (identity: AgenticoIdentity, url: URL): string => {
        const scope = scopeOf(identity, naming);
        const asked = url.searchParams.get('namespace');
        if (!asked || asked === scope.key) return scope.key;
        need(identity, 'platform');
        if (!ofApp(scope, asked)) throw new HttpError(404, 'not found');
        return asked;
    };
    const namespaces = async (scope: AgenticoScope) => (await records.list<NamespaceRecord>(NAMESPACES)).filter((item) => ofApp(scope, item.id));
    const namespaceRecord = async (namespace: string) => (await records.get<NamespaceRecord>(NAMESPACES, namespace)) ?? { id: namespace };
    /** CR-047: the key of a project of an organization (`organization/project`; the project alone without one). */
    const projectKeyOf = (organization: string | undefined, projectId: string) => (organization ? `${organization}/${projectId}` : projectId);
    /** The namespace of the memory a project of the scope writes when it says none. */
    const defaultNamespaceOf = (scope: AgenticoScope, projectId: string) => (scope.legacy ? scope.key : memoryNamespace(scope.organization, projectId));
    /**
     * CR-047: the runners and memories an organization may put its projects on: its own and those the platform gave
     * it (CR-027, CR-028: the others are the platform's to give); the platform, all of them.
     */
    const usableBy = async (app: string, namespace: string, platform = false) => {
        const record = await namespaceRecord(namespace);
        const usable = (owners: string[] | undefined, given: boolean) => platform || given || !!owners?.includes(namespace);
        const runnerList = (await fleetOf(app).list()).filter((runner) => usable(runner.owners, runner.id === record.runnerId));
        const memoryList = (await memories.list()).filter((memory) => usable(memory.owners, memory.id === record.memoryId));
        return {
            runners: runnerList.map((runner) => ({ id: runner.id, name: runner.name, url: runner.url })),
            memories: memoryList.map((memory) => ({ id: memory.id, name: memory.name, apiUrl: memory.apiUrl })),
        };
    };
    /** CR-047: with no memory given to the organization, a project writes in the first one of its own. */
    const firstMemoryOf = async (namespace: string) => (await memories.list()).find((memory) => !!memory.owners?.includes(namespace))?.id;
    const settingsOf = async (key: string): Promise<ProjectSettings> => {
        const { id: _id, updatedAt: _at, updatedBy: _by, ...settings } = (await records.get<ProjectSettingsRecord>(PROJECT_SETTINGS, key)) ?? { id: key };
        return settings;
    };
    /**
     * CR-047: where a scope works — the memory it writes and those it only reads; CR-074: the runner of its chats when it
     * is not the one of the background work (a place its project chose before counts until an admin opens the settings).
     */
    const placeOf = async (scope: AgenticoScope): Promise<{ runnerId?: string; write: { memoryId?: string; namespace: string }; reads: MemoryPlace[] }> => {
        const settings = scope.project ? await settingsOf(projectKeyOf(scope.organization, scope.project)) : {};
        const record = await namespaceRecord(scope.key);
        const organizationMemory = record.memoryId ?? await firstMemoryOf(scope.key);
        const chats = settings.where ?? record.chatWhere;
        return {
            ...(chats && chats !== CLOUD_PLACE ? { runnerId: chats } : {}),
            write: settings.memory ?? { ...(organizationMemory ? { memoryId: organizationMemory } : {}), namespace: scope.memory },
            reads: settings.reads ?? [],
        };
    };

    /** A request to the runner of the namespace, as a person (or as the namespace, for its own accounts). */
    async function toRunner(request: Request, identity: AgenticoIdentity, path: string, asNamespace: boolean, runnerId?: string): Promise<Response> {
        const choices = asNamespace && path === CHOICES_ROUTE;
        if (!choices && (!PERSON_ROUTE.test(path) || (asNamespace && !path.startsWith('/v1/accounts') && !path.startsWith('/v1/defaults')))) return json(404, { error: 'not found' });
        if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return json(404, { error: 'not found' });
        const scope = scopeOf(identity, naming);
        const namespace = scope.key;
        const fleet = fleetOf(scope.app);
        const chat = CHAT_ROUTE.exec(path)?.[1];
        const place = await placeOf(scope);
        const starting = path === '/v1/chats' && request.method === 'POST';
        let raw = request.method === 'GET' || request.method === 'DELETE' ? undefined : await request.arrayBuffer();
        // CR-034: the context of a launch (a message of a chat, an answer) said by the server, which knows where the work
        // is: the app, the organization, the project, its memory (runner 2.3; a runner before ignores it). What the
        // client gave of its own (a runId) stays; what names the place is always the server's.
        const launching = request.method === 'POST' && (path === '/v1/complete' || /^\/v1\/chats\/[a-f0-9]{8}\/messages$/.test(path));
        if (launching && raw && raw.byteLength) {
            try {
                const given = JSON.parse(new TextDecoder().decode(raw)) as Record<string, unknown>;
                const asked = given.context && typeof given.context === 'object' && !Array.isArray(given.context) ? given.context as Record<string, unknown> : {};
                // Of the client only what names its run, short (the runner refuses a context with long or nested fields).
                const own = Object.fromEntries(['runId', 'agent'].flatMap((key) => (typeof asked[key] === 'string' && (asked[key] as string).length <= 120 ? [[key, asked[key]]] : [])));
                const context = {
                    ...own,
                    app: scope.app,
                    ...(scope.organization ? { organization: scope.organization } : {}),
                    ...(scope.project ? { project: scope.project } : {}),
                    ...(place.write.namespace ? { memory: place.write.namespace } : {}),
                };
                raw = new TextEncoder().encode(JSON.stringify({ ...given, context })).buffer as ArrayBuffer;
            } catch {
                // Not JSON: forwarded as it is, the runner answers it.
            }
        }
        const newChat = starting && raw ? (() => {
            try {
                const parsed = JSON.parse(new TextDecoder().decode(raw)) as { id?: unknown };
                return typeof parsed.id === 'string' ? parsed.id : undefined;
            } catch {
                return undefined;
            }
        })() : undefined;
        let grant = false;
        // CR-074: a person is on the runner of the chats; the organization itself on the one of the background work.
        const chosen = runnerId ?? (asNamespace ? undefined : place.runnerId);
        const target = await fleet.route(namespace, { newChat: starting, ...(chat ? { chat, user: identity.user.id } : {}), ...(chosen ? { runnerId: chosen } : {}) }).catch((error: unknown) => {
            grant = error instanceof FleetError && error.message === 'NEEDS_GRANT';
            return null;
        });
        // The organization is on the runner, made by another app: its admin grants it to this one in the console.
        if (!target) return json(409, { error: grant ? 'needs-grant' : 'no-runner' });
        const headers: Record<string, string> = { authorization: `Bearer ${target.key}` };
        if (!asNamespace) headers['x-runner-user'] = identity.user.id;
        // CR-031: the app and the project label the work in the log of the runner (2.0); a runner before ignores them.
        headers['x-runner-app'] = scope.app;
        if (scope.project) headers['x-runner-project'] = scope.project;
        const type = request.headers.get('content-type');
        if (type) headers['content-type'] = type;
        let answer: Response;
        try {
            answer = await fetchImpl(`${target.url}${path}${new URL(request.url).search}`, { method: request.method, headers, ...(raw ? { body: raw } : {}), signal: request.signal });
        } catch {
            return json(502, { error: 'unreachable' });
        }
        if (newChat && answer.ok) await fleet.chatStarted(namespace, identity.user.id, newChat, target.runnerId);
        if (chat && request.method === 'DELETE' && path === `/v1/chats/${chat}`) await fleet.chatClosed(namespace, identity.user.id, chat).catch(() => undefined);
        log('runner request', { namespace, user: identity.user.id, path: path.replace(/[a-f0-9]{8}/, ':chat'), status: answer.status });
        return new Response(answer.body, { status: answer.status, headers: { 'content-type': answer.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
    }

    /** CR-074: the runner of the background work of an organization, where the choices of its projects are kept (#45). */
    const backgroundOf = async (namespace: string): Promise<string | undefined> => (await namespaceRecord(namespace)).runnerId;

    /**
     * #45: the choices of a project written on a runner (2.16), so that a workflow resolves its model when a run starts;
     * `clear`: taken away (the project left it). A runner before 2.16 does not know them: said, nothing else.
     */
    async function pushChoices(request: Request, identity: AgenticoIdentity, key: string, runnerId: string, clear = false): Promise<'ok' | 'unsupported' | 'failed'> {
        // Read where the activity log keeps them (CR-038).
        const agents = clear ? {} : runnerChoicesOf(await records.get<AgentProjectModels & { id: string }>(MODELS, key).catch(() => null));
        const answer = await toRunner(new Request(request.url, { method: 'PUT', body: JSON.stringify({ project: key, agents }), headers: { 'content-type': 'application/json' } }), identity, CHOICES_ROUTE, true, runnerId).catch(() => null);
        const outcome = answer?.ok ? 'ok' : answer?.status === 404 ? 'unsupported' : 'failed';
        log('project choices to the runner', { project: key, runner: runnerId, agents: Object.keys(agents).length, outcome });
        return outcome;
    }

    /** CR-074: the defaults of the organization on a runner, per subscription; null when it does not answer. */
    async function defaultsOn(request: Request, identity: AgenticoIdentity, runnerId: string): Promise<Record<string, RunnerDefault> | null> {
        const answer = await toRunner(new Request(request.url, { method: 'GET' }), identity, '/v1/defaults', true, runnerId).catch(() => null);
        const read = answer?.ok ? await answer.json().catch(() => null) as { defaults?: Record<string, { model?: string; effort?: string }> } | null : null;
        return read?.defaults ? Object.fromEntries(Object.entries(read.defaults).map(([provider, value]) => [provider, fromRunnerDefault(value)])) : null;
    }
    /** The default of the organization on a runner, as it answers (the copy kept here when it does not). */
    async function placeDefaultOn(request: Request, identity: AgenticoIdentity, record: NamespaceRecord, runnerId: string): Promise<PlaceDefault | null> {
        const found = runnerDefaultModel(await defaultsOn(request, identity, runnerId) ?? (runnerId === record.runnerId ? record.defaults : undefined));
        return found ? { model: found.model!, ...(found.effort ? { effort: found.effort } : {}) } : null;
    }
    const effortAndModel = (value: RunnerDefault | undefined): PlaceDefault | null => (value?.model || value?.reasoning ? { ...(value.model ? { model: value.model } : {}), ...(value.reasoning ? { effort: value.reasoning } : {}) } : null);

    /**
     * CR-074: the default of the background work, written where a workflow reads it: the defaults of the organization
     * on its runner, of which a run takes the first with a model — so one only has it.
     */
    async function setBackgroundDefault(request: Request, identity: AgenticoIdentity, namespace: string, runnerId: string, value: PlaceDefault | null): Promise<void> {
        const now = await defaultsOn(request, identity, runnerId);
        if (!now) throw new HttpError(502, 'unreachable');
        const put = async (provider: string, next: RunnerDefault) => {
            const answer = await toRunner(new Request(request.url, { method: 'PUT', body: JSON.stringify(toRunnerDefault(next)), headers: { 'content-type': 'application/json' } }), identity, `/v1/defaults/${encodeURIComponent(provider)}`, true, runnerId);
            if (!answer.ok) throw new HttpError(502, 'default-refused');
        };
        const [provider, model] = value?.model ? value.model.split('::') : [undefined, undefined];
        // The new one first: the organization is never left without a default half way.
        if (provider && model) await put(provider, { model, ...(value?.effort ? { reasoning: value.effort } : {}) });
        for (const [other, kept] of Object.entries(now)) if (other !== provider && kept.model) await put(other, kept.reasoning ? { reasoning: kept.reasoning } : {});
        const after = await defaultsOn(request, identity, runnerId);
        if (after) await records.put<NamespaceRecord>(NAMESPACES, { ...(await namespaceRecord(namespace)), defaults: after });
    }

    /** The keys of the projects of a scope among records kept by project. */
    const ofOrganization = (scope: AgenticoScope, key: string) => (scope.organization ? key.startsWith(`${scope.organization}/`) : !key.includes('/'));

    /** CR-074: an organization does not leave its runner with a workflow on. */
    async function refuseWithWorkflows(app: string, namespace: string, before: string | undefined): Promise<void> {
        const workflows = before ? await packagesOf(app).activeWorkflows(namespace) : [];
        if (workflows.length) throw new HttpError(409, 'workflows-active', { workflows });
    }

    /**
     * CR-074: puts an organization on another runner for its background work. Refused with a workflow on: its settings
     * (keys too) and its address are on the runner it would leave, where nothing could switch it off any more. The key
     * there stays, for the chats started on it; the choices of the projects (#45) follow. `given` false: the caller
     * gives the packages itself, once the place of the chats is kept too.
     */
    async function moveBackground(request: Request, identity: AgenticoIdentity, scope: AgenticoScope, namespace: string, runnerId: string, given = true): Promise<void> {
        const before = await backgroundOf(namespace);
        if (before !== runnerId) await refuseWithWorkflows(scope.app, namespace, before);
        await fleetOf(scope.app).assign(namespace, runnerId, { keepBefore: true });
        if (before === runnerId) return;
        // The copy of the defaults was of the runner before: read on the new one (by who is in the organization).
        const there = namespace === scope.key ? await defaultsOn(request, identity, runnerId) : null;
        const { defaults: _before, ...moved } = await namespaceRecord(namespace);
        await records.put<NamespaceRecord>(NAMESPACES, { ...moved, ...(there ? { defaults: there } : {}) });
        if (given) await packagesOf(scope.app).moved(namespace);
        // Only for who is in the organization: the runner is reached as it.
        if (namespace !== scope.key) return;
        for (const item of await records.list<AgentProjectModels & { id: string }>(MODELS)) {
            if (!ofOrganization(scope, item.id) || !Object.keys(runnerChoicesOf(item)).length) continue;
            if (before) await pushChoices(request, identity, item.id, before, true);
            await pushChoices(request, identity, item.id, runnerId);
        }
    }

    /**
     * CR-074: the places the projects chose before (CR-047) become the organization's (`planPlaces`), once: after it no
     * project has one. Asked by an admin, who sees every project; what cannot be decided is left for them to read.
     */
    const placing = new Map<string, Promise<void>>();
    function settlePlaces(request: Request, identity: AgenticoIdentity, scope: AgenticoScope): Promise<void> {
        if (RANK[identity.role] < RANK.admin) return Promise.resolve();
        const namespace = scope.key;
        const running = placing.get(namespace);
        if (running) return running;
        const work = (async () => {
            const rows = (await records.list<ProjectSettingsRecord>(PROJECT_SETTINGS)).filter((row) => row.where && ofOrganization(scope, row.id));
            if (!rows.length) return;
            const before = await namespaceRecord(namespace);
            const runners = await fleetOf(scope.app).list();
            const usable = (id: string) => runners.some((runner) => runner.id === id && (!runner.owners?.length || runner.owners.includes(namespace)));
            const known = options.projects ? await options.projects(identity).catch(() => undefined) : undefined;
            const followers = !known || known.some((item) => !rows.some((row) => row.id === projectKeyOf(scope.organization, item.id)));
            const plan = planPlaces({
                ...(before.runnerId ? { runnerId: before.runnerId } : {}), ...(before.chatWhere ? { chatWhere: before.chatWhere } : {}),
                choices: rows.map((row) => ({ project: row.id, where: row.where! })), usable, followers,
            });
            if (plan.background) await fleetOf(scope.app).assign(namespace, plan.background);
            if (plan.chat || plan.left.length) await records.put<NamespaceRecord>(NAMESPACES, { ...(await namespaceRecord(namespace)), ...(plan.chat ? { chatWhere: plan.chat } : {}), ...(plan.left.length ? { placesLeft: plan.left } : {}) });
            if (plan.background || plan.chat) await packagesOf(scope.app).moved(namespace);
            const background = await backgroundOf(namespace);
            for (const row of rows) {
                // The models it chose go where its workflows run.
                if (row.where !== background) {
                    if (row.where !== CLOUD_PLACE && usable(row.where!)) await pushChoices(request, identity, row.id, row.where!, true);
                    if (background) await pushChoices(request, identity, row.id, background);
                }
                const { where: _where, ...kept } = row;
                if (kept.memory || kept.reads?.length) await records.put<ProjectSettingsRecord>(PROJECT_SETTINGS, kept);
                else await records.delete(PROJECT_SETTINGS, row.id);
            }
            log('places of the projects to the organization', { namespace, projects: rows.length, background: plan.background, chat: plan.chat, left: plan.left.length });
        })().catch((failure: unknown) => {
            // Asked again at the next request: what is done stays done.
            placing.delete(namespace);
            log('places of the projects not settled', { namespace, error: String(failure) });
        });
        placing.set(namespace, work);
        return work;
    }

    /** CR-074: where an organization works, with the default of each place as its runners answer. */
    async function organizationPlace(request: Request, identity: AgenticoIdentity, scope: AgenticoScope): Promise<OrganizationPlace> {
        const record = await namespaceRecord(scope.key);
        const background = record.runnerId ? await placeDefaultOn(request, identity, record, record.runnerId) : null;
        const where = record.chatWhere ?? record.runnerId;
        const own = effortAndModel(record.chatDefault);
        const there = where === CLOUD_PLACE ? effortAndModel(record.cloudDefault) : where === record.runnerId ? background : where ? await placeDefaultOn(request, identity, record, where) : null;
        return {
            ...(scope.organization ? { organization: scope.organization } : {}),
            background: { ...(record.runnerId ? { runnerId: record.runnerId } : {}), default: background },
            chat: { ...(where ? { where } : {}), chosen: !!record.chatWhere, default: own ?? there, ownDefault: !!own },
            ...(record.placesLeft?.length && RANK[identity.role] >= RANK.admin ? { left: record.placesLeft } : {}),
        };
    }

    /** CR-036: the activity log, the queue, the budgets and alerts, the guidelines and the Reviewer (`agents/-/…`). */
    async function activityRoute(request: Request, identity: AgenticoIdentity, scope: AgenticoScope, rest: string[], url: URL): Promise<Response> {
        if (!activity || !agentRunner) return json(404, { error: 'not found' });
        const method = request.method;
        const [sub, subId, action, decision] = rest;
        const admin = RANK[identity.role] >= RANK.admin;
        const platform = identity.role === 'platform';
        // CR-037: the platform keeps the organization it works in (the totals, budgets and currency of the overview are of it).
        const inOrganization = scope.organization ? { organization: scope.organization } : {};
        const viewer: AgentActivityViewer = platform ? { platform: true, ...inOrganization } : { ...inOrganization, ...(admin ? {} : { user: identity.user.id }) };
        // A member decides the reviews of its organization too (the people who do the work check it): not only its own runs.
        const orgViewer: AgentActivityViewer = platform ? { platform: true, ...inOrganization } : { ...inOrganization };
        const where = { ...(scope.organization ? { organization: scope.organization } : {}), ...(scope.project ? { project: scope.project } : {}) };
        const by = identity.user.id;
        const query = (name: string) => url.searchParams.get(name) ?? undefined;

        // CR-080: the workers of the organization in real time: its runners and their workers, then every turn of its
        // workflows that starts, changes or ends. Every member sees them (the turns of the organization, never of
        // another on the same runner); the runs are read again from the runner only while a stream is open.
        if (sub === 'workers' && subId === 'stream' && !action && method === 'GET') {
            const release = live.hold(`${scope.app}\n${scope.key}`);
            void packagesOf(scope.app).resync(scope.key, true).catch(() => undefined);
            const runners = async (): Promise<WorkersRunner[]> => {
                const fleet = fleetOf(scope.app);
                const record = await namespaceRecord(scope.key);
                const ids = [...new Set([record.runnerId, ...Object.keys(record.keys ?? {})].filter((id): id is string => !!id))];
                const known = await fleet.list();
                return Promise.all(ids.map(async (id) => ({
                    id,
                    name: known.find((runner) => runner.id === id)?.name ?? id,
                    // How many turns the machine runs at once (its workers); not known on a runner before 2.14.
                    slots: await fleet.limits(id).then((limits) => limits.maxRuns ?? null, () => null),
                })));
            };
            return workersStream(activity, orgViewer, runners, { signal: request.signal, onClose: release });
        }

        if (sub === 'activity') {
            // CR-068: the runs on the objects a chat follows, as they start, change and end.
            if (subId === 'stream' && !action && method === 'GET') {
                const objects = [...new Set(url.searchParams.getAll('object').map((item) => item.trim()).filter(Boolean))].slice(0, MAX_OBJECTS);
                if (!objects.length) return json(400, { error: 'no-object' });
                const release = live.hold(`${scope.app}\n${scope.key}`);
                void packagesOf(scope.app).resync(scope.key, true).catch(() => undefined);
                return objectRunsStream(activity, viewer, objects, { signal: request.signal, onClose: release });
            }
            if (!subId && method === 'GET') {
                const kind = query('caller');
                const status = query('status');
                const filter: AgentActivityFilter = {
                    ...(query('agent') ? { agent: query('agent') } : {}),
                    ...(kind === 'trigger' || kind === 'chat' || kind === 'user' ? { callerKind: kind } : {}),
                    ...(status === 'ok' || status === 'below-threshold' || status === 'needs-approval' || status === 'error' ? { status } : {}),
                    ...(query('project') ? { project: query('project') } : {}),
                    ...(query('role') ? { role: query('role') } : {}),
                    ...(query('object') ? { object: query('object') } : {}),
                    ...(query('from') ? { from: query('from') } : {}),
                    ...(query('to') ? { to: query('to') } : {}),
                    ...(query('trials') === 'true' ? { trials: true } : {}),
                    ...(query('limit') ? { limit: Number(query('limit')) || 100 } : {}),
                };
                // CR-057: the runs the workflows made by themselves since the last read (nobody may have been told).
                await Promise.race([packagesOf(scope.app).resync(scope.key), new Promise((done) => setTimeout(done, 3000))]);
                return json(200, { activity: await activity.list(viewer, filter) });
            }
            const row = subId ? await activity.get(subId, viewer) : null;
            if (!row) return json(404, { error: 'not found' });
            if (!action && method === 'GET') return json(200, { activity: row });
            if (action === 'rerun' && method === 'POST') {
                const given = await body(request);
                const run = await agentRunner.run({
                    agent: row.agent,
                    command: row.command,
                    input: row.input,
                    context: row.context,
                    caller: { kind: 'user', id: by },
                    options: { ...(admin && typeof given.model === 'string' ? { model: given.model } : {}), ...(given.confirmOverBudget === true ? { confirmOverBudget: true } : {}) },
                });
                log('agent rerun', { agent: row.agent, from: row.id, status: run.status, by });
                return json(200, { run });
            }
            if (action === 'correct' && method === 'POST') {
                const given = await body(request);
                return json(200, { correction: await activity.corrections.forRun(row, given.corrected, by) });
            }
            return json(404, { error: 'not found' });
        }
        if (sub === 'reviews') {
            if (!subId && method === 'GET') {
                const status = query('status') ?? 'open';
                return json(200, { reviews: await activity.reviews(orgViewer, { ...(['open', 'approved', 'corrected', 'discarded'].includes(status) ? { status: status as 'open' } : {}), ...(query('project') ? { project: query('project') } : {}) }) });
            }
            if (subId && method === 'POST') {
                if (action === 'approve') return json(200, { review: await activity.approve(subId, orgViewer, by) });
                if (action === 'discard') {
                    // CR-056: why, for the writes a runner holds (skipped there with it).
                    const reason = (await body(request).catch(() => ({} as Record<string, unknown>))).reason;
                    return json(200, { review: await activity.discard(subId, orgViewer, by, typeof reason === 'string' && reason ? reason.slice(0, 500) : undefined) });
                }
                if (action === 'correct') return json(200, { review: await activity.correct(subId, orgViewer, by, (await body(request)).corrected) });
            }
            return json(404, { error: 'not found' });
        }
        if (sub === 'budgets' && !subId) {
            need(identity, 'admin');
            const organization = platform ? query('organization') ?? scope.organization : scope.organization;
            if (method === 'GET') return json(200, await activity.budgets.get(organization));
            if (method === 'PUT') {
                await activity.budgets.set(organization, await body(request), by);
                log('agent budgets set', { organization: organization ?? '-', by });
                return json(200, await activity.budgets.get(organization));
            }
        }
        // CR-038: the currency of the organization (to show and write amounts; they stay in USD): read by everyone in
        // it, set by its admins.
        if (sub === 'currency' && !subId) {
            const organization = platform ? query('organization') ?? scope.organization : scope.organization;
            if (method === 'GET') return json(200, { currency: (await activity.budgets.get(organization)).budgets.currency ?? null });
            if (method === 'PUT') {
                need(identity, 'admin');
                const given = (await body(request)).currency as { code?: unknown; perUsd?: unknown } | null | undefined;
                const { currency: _before, ...rest } = (await activity.budgets.get(organization)).budgets;
                await activity.budgets.set(organization, { ...rest, ...(given ? { currency: given as never } : {}) }, by);
                log('agent currency set', { organization: organization ?? '-', by });
                return json(200, { currency: (await activity.budgets.get(organization)).budgets.currency ?? null });
            }
        }
        // CR-038: the models of a project (its key `organization/project`), for the admins of its organization.
        if (sub === 'models' && !subId) {
            need(identity, 'admin');
            const given = method === 'PUT' ? await body(request) : {};
            const project = String((method === 'PUT' ? given.project : query('project')) ?? '');
            const organization = platform ? undefined : scope.organization;
            const ours = platform || (organization ? project.startsWith(`${organization}/`) : !project.includes('/'));
            if (!project || !ours) throw new HttpError(400, 'project: the key of a project of the organization');
            if (method === 'GET') return json(200, { project, models: await activity.models.get(project) });
            if (method === 'PUT') {
                const models = await activity.models.set(project, given.models, by);
                log('agent models set', { project, by });
                // #45: the runner of the project gets them, for the workflows (2.16).
                const runnerId = platform ? undefined : await backgroundOf(scope.key);
                const runner = runnerId ? await pushChoices(request, identity, project, runnerId) : undefined;
                return json(200, { project, models, ...(runner ? { runner } : {}) });
            }
        }
        if (sub === 'alerts') {
            need(identity, 'admin');
            if (!subId && method === 'GET') return json(200, { alerts: await activity.alerts(orgViewer, query('all') !== 'true') });
            if (subId === 'check' && !action && method === 'POST') {
                need(identity, 'platform');
                return json(200, { raised: await activity.checkAlerts() });
            }
            if (subId && action === 'close' && method === 'POST') {
                await activity.closeAlert(subId, orgViewer, by);
                return json(200, { ok: true });
            }
        }
        if (sub === 'overview' && !subId && method === 'GET') return json(200, await activity.overview(viewer));
        // Retention and anonymization, for an app that calls them over HTTP from its cron.
        if (sub === 'purge' && !subId && method === 'POST') {
            need(identity, 'platform');
            return json(200, { deleted: await activity.purge() });
        }
        if (sub === 'forget' && !subId && method === 'POST') {
            need(identity, 'platform');
            const refs = (await body(request)).refs;
            if (!refs || typeof refs !== 'object' || !Object.keys(refs).length) throw new HttpError(400, 'refs required');
            return json(200, await activity.forget(Object.fromEntries(Object.entries(refs as Record<string, unknown>).map(([key, value]) => [key, String(value)]))));
        }
        // Guidelines, proposals and the Reviewer of an agent, where the person is (its project, else its organization).
        if (sub === 'guidelines' && subId) {
            if (!action && method === 'GET') return json(200, { guidelines: await activity.guidelines(subId, where), proposals: await activity.proposals(subId, where) });
            if (!action && method === 'DELETE') {
                need(identity, 'admin');
                await activity.clearGuidelines(subId, where);
                log('agent guidelines removed', { agent: subId, by });
                return json(200, { ok: true });
            }
        }
        if (sub === 'proposals' && subId && method === 'POST') {
            if (!action) {
                const given = await body(request);
                const proposed = Array.isArray(given.proposed) ? given.proposed.filter((line): line is string => typeof line === 'string') : [];
                return json(200, { proposal: await activity.propose({ agent: subId, context: where, proposed, reason: String(given.reason ?? ''), by }) });
            }
            if (action && (decision === 'approve' || decision === 'reject')) {
                need(identity, 'admin');
                const proposal = await activity.decideProposal(action, where, decision === 'approve', by);
                log('agent proposal decided', { agent: subId, proposal: action, status: proposal.status, by });
                return json(200, { proposal });
            }
        }
        if (sub === 'review' && subId && !action && method === 'POST') {
            need(identity, 'admin');
            return json(200, await activity.reviewAgent({ agent: subId, context: where, by, run: (runRequest) => agentRunner.run(runRequest) }));
        }
        return json(404, { error: 'not found' });
    }

    async function route(request: Request, identity: AgenticoIdentity, path: string, url: URL): Promise<Response> {
        const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
        const [area, id, sub, subId] = parts;
        const method = request.method;
        const scope = scopeOf(identity, naming);
        const project = scope.app;
        const own = scope.key;

        // CR-038: the settings of the chats of the person (in this app), and the chats of a scope of the organization.
        if (area === 'me' && id === 'settings' && !sub) {
            if (method === 'GET') return json(200, { settings: await personal.settings.get(scope.app, identity.user.id) });
            if (method === 'PUT') return json(200, { settings: await personal.settings.set(scope.app, identity.user.id, (await body(request)).settings) });
        }
        // CR-038 (§6.6.1): the Pages of the app, the same for all its organizations; the platform changes them.
        if (area === 'routing' && !id) {
            const editable = identity.role === 'platform';
            if (method === 'GET') return json(200, { changes: await personal.routing.get(scope.app), editable });
            if (method === 'PUT') {
                need(identity, 'platform');
                const changes = await personal.routing.set(scope.app, (await body(request)).changes, identity.user.id);
                log('routing set', { app: scope.app, by: identity.user.id });
                return json(200, { changes, editable });
            }
        }
        // CR-052: the MCP page of the app (§6.6.2): everyone reads it, the platform (the admin of Agentico) changes it.
        if (area === 'mcp-access') {
            const editable = identity.role === 'platform';
            if (!id && method === 'GET') {
                const mcpUrl = options.mcpUrl ?? `${url.origin}${(options.basePath ?? '').replace(/\/+$/, '')}/mcp`;
                const { specs: _specs, remote: _remote, ...catalog } = await mcpEndpoint.catalog({});
                const organizations = options.tenants && editable ? (await options.tenants(identity)).map((tenant) => ({ id: tenant.id, name: tenant.name ?? tenant.id })) : [];
                return json(200, { ...(await mcpAccess.get(scope.app)), url: mcpUrl, catalog, organizations, editable });
            }
            if (id === 'public' && !sub && method === 'PUT') {
                need(identity, 'platform');
                // Who writes cannot be public: those the server knows are taken out.
                const { subagents, tools: toolList } = await mcpEndpoint.catalog({});
                const given = cleanMcpPublic((await body(request)).public);
                const value = await mcpAccess.setPublic(scope.app, publicReaders(given, { subagents: subagents.filter((item) => item.writes).map((item) => item.id), tools: toolList.filter((item) => item.writes).map((item) => item.id) }), identity.user.id);
                log('mcp public set', { app: scope.app, enabled: value.enabled, by: identity.user.id });
                return json(200, { public: value });
            }
            if (id === 'keys' && !sub && method === 'POST') {
                need(identity, 'platform');
                const made = await mcpAccess.createKey(scope.app, await knownOrganization(identity, (await body(request)).key), identity.user.id);
                // The key is given here only, never kept nor logged.
                log('mcp key created', { app: scope.app, key: made.key.id, by: identity.user.id });
                return new Response(JSON.stringify(made), { status: 201, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
            }
            if (id === 'keys' && sub && !subId && method === 'PUT') {
                need(identity, 'platform');
                const key = await mcpAccess.updateKey(scope.app, sub, await knownOrganization(identity, (await body(request)).key), identity.user.id);
                log('mcp key set', { app: scope.app, key: sub, by: identity.user.id });
                return json(200, { key });
            }
            if (id === 'keys' && sub && !subId && method === 'DELETE') {
                need(identity, 'platform');
                await mcpAccess.revokeKey(scope.app, sub, identity.user.id);
                log('mcp key revoked', { app: scope.app, key: sub, by: identity.user.id });
                return json(200, { ok: true });
            }
            return json(404, { error: 'not found' });
        }
        if (area === 'chats' && !id) {
            const scopeId = url.searchParams.get('scope') ?? '';
            // The owner of the chats: the organization, or the person in it.
            const chatsOwner = options.chats === 'person' ? `${own}|${identity.user.id}` : own;
            if (method === 'GET') {
                if (!scopeId) throw new HttpError(400, 'scope required');
                return json(200, { chats: await personal.chats.list(chatsOwner, scopeId) });
            }
            if (method === 'PUT') {
                await personal.chats.save(chatsOwner, (await body(request)).chat);
                return json(200, { ok: true });
            }
            if (method === 'DELETE') {
                const subagent = url.searchParams.get('subagent') ?? '';
                const entity = url.searchParams.get('entity') ?? '';
                if (!scopeId || !subagent || !entity) throw new HttpError(400, 'scope, subagent and entity required');
                await personal.chats.remove(chatsOwner, scopeId, subagent, entity);
                return json(200, { ok: true });
            }
        }

        if (area === 'me' && method === 'GET') {
            await settlePlaces(request, identity, scope);
            // CR-074: the chats of the organization on the Cloud: the runner is not offered there.
            const { chatWhere, chatDefault, cloudDefault } = await namespaceRecord(own);
            const cloudChat = chatWhere === CLOUD_PLACE ? { where: CLOUD_PLACE, default: effortAndModel(chatDefault ?? cloudDefault) } : undefined;
            // Whether the namespace has a runner (the one it is put on, or its own): without, chat and agents answer `no-runner`.
            const place = await placeOf(scope);
            const hasRunner = await fleetOf(project).hasRunnerFor(own, place.runnerId);
            // CR-047: the models the project chose for its chat and its agents (applied by the harness in the browser).
            const projectModels = activity && scope.project ? await activity.models.get(projectKeyOf(scope.organization, scope.project)).catch(() => null) : null;
            const may = (kind: 'runners' | 'memories') => RANK[identity.role] >= RANK[administrator(kind)];
            const projects = options.projects ? await options.projects(identity).catch(() => [] as AgenticoKnownProject[]) : undefined;
            return json(200, {
                user: identity.user,
                role: identity.role,
                app: scope.app,
                ...(scope.organization ? { organization: scope.organization, tenant: scope.organization } : {}),
                ...(scope.project ? { project: scope.project } : {}),
                ...(projects ? { projects } : {}),
                namespace: own,
                memoryNamespace: place.write.namespace,
                hasRunner,
                ...(cloudChat ? { chat: cloudChat } : {}),
                ...(projectModels && Object.keys(projectModels).length ? { models: projectModels } : {}),
                administers: { runners: may('runners'), memories: may('memories') },
                ...(options.memoryKeyCopy && may('memories') ? { memoryKeyCopy: true } : {}),
            });
        }

        // ── Cloud connections of the namespace ──────────────────────────────────────────────────────────────
        if (area === 'connections') {
            const namespace = namespaceFor(identity, url);
            if (!id && method === 'GET') return json(200, await connections.snapshot(namespace));
            if (id === 'order' && !sub && method === 'PUT') {
                need(identity, 'admin');
                const given = (await body(request)).order;
                await connections.setOrder(namespace, Array.isArray(given) ? given.map(String) : null);
                return json(200, { ok: true });
            }
            if (id && !sub && method === 'GET') return json(404, { error: 'not found' });
            if (id && sub === 'models' && method === 'GET') return json(200, { models: await connections.models(namespace, id) });
            need(identity, 'admin');
            const fields = async () => {
                const given = (await body(request)).fields;
                return Object.fromEntries(Object.entries(given && typeof given === 'object' ? given as Record<string, unknown> : {}).map(([key, value]) => [key, String(value ?? '')]));
            };
            if (id && !sub && method === 'POST') {
                const result = await connections.connect(namespace, id, await fields());
                log('connection', { namespace, provider: id, ok: result.ok, by: identity.user.id });
                return json(result.ok ? 200 : 422, result);
            }
            if (id && !sub && method === 'DELETE') {
                await connections.disconnect(namespace, id);
                return json(200, { ok: true });
            }
            if (id && sub === 'accounts' && !subId && method === 'POST') {
                const result = await connections.addAccount(namespace, id, await fields());
                return json(result.ok ? 200 : 422, result);
            }
            if (id && sub === 'accounts' && subId === 'order' && method === 'PUT') {
                const ids = (await body(request)).ids;
                await connections.orderAccounts(namespace, id, Array.isArray(ids) ? ids.map(String) : []);
                return json(200, { ok: true });
            }
            if (id && sub === 'accounts' && subId && method === 'DELETE') {
                await connections.removeAccount(namespace, id, subId);
                return json(200, { ok: true });
            }
            if (id && sub === 'accounts' && subId && subId !== 'order' && method === 'PATCH') {
                await connections.renameAccount(namespace, id, subId, String((await body(request)).label ?? ''));
                return json(200, { ok: true });
            }
        }

        // ── AI with the keys of the namespace ───────────────────────────────────────────────────────────────
        if (area === 'ai' && id === 'complete' && method === 'POST') {
            const given = await body(request);
            const provider = String(given.provider ?? '');
            const answer = await connections.complete(own, provider, given.request as never).catch((error: unknown) => {
                throw new HttpError(error instanceof Error && error.message === 'no-provider' ? 409 : 502, error instanceof Error && error.message === 'no-provider' ? 'no-provider' : 'failed');
            });
            log('ai complete', { namespace: own, provider, user: identity.user.id, ...(scope.project ? { project: scope.project } : {}) });
            return json(200, { result: answer });
        }
        // The proxy of the framework (CR-102, `providers.proxy.route`): `?url=<target>`, the method, headers and body of
        // the request of the adapter; its placeholders become the keys of the namespace, only towards their provider.
        if (area === 'ai' && id === 'proxy') {
            const target = url.searchParams.get('url') ?? '';
            const dropped = new Set([...PROXY_HEADERS_DROPPED, ...(options.sessionHeaders ?? []).map((name) => name.toLowerCase())]);
            const headers: Record<string, string> = {};
            request.headers.forEach((value, name) => {
                if (!dropped.has(name.toLowerCase())) headers[name] = value;
            });
            const resolved = await connections.resolve(own, { url: target, headers });
            if (!resolved.ok) return json(resolved.status, { error: resolved.error });
            if (new URL(resolved.url).protocol !== 'https:') return json(403, { error: 'forbidden-target' });
            const raw = method === 'GET' || method === 'HEAD' ? undefined : await request.arrayBuffer();
            const answer = await fetchImpl(resolved.url, { method, headers: resolved.headers, ...(raw && raw.byteLength ? { body: raw } : {}), signal: request.signal }).catch(() => null);
            if (!answer) return json(502, { error: 'unreachable' });
            return new Response(answer.body, { status: answer.status, headers: { 'content-type': answer.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store' } });
        }

        // ── The runner of the namespace, for the person ─────────────────────────────────────────────────────
        if (area === 'runner') return toRunner(request, identity, `/${parts.slice(1).map(encodeURIComponent).join('/')}`, false);
        // CR-034: the names of the accounts of the namespace on the runner, for its people: the reply of a turn names
        // the account that paid by its id (D2), the chat shows its name. Only provider, id and name: nothing else.
        if (area === 'runner-account-names' && !id && method === 'GET') {
            const answer = await toRunner(new Request(request.url, { method: 'GET' }), identity, '/v1/accounts', true, (await placeOf(scope)).runnerId);
            if (!answer.ok) return json(answer.status, { error: 'unreachable' });
            const read = await answer.json().catch(() => ({})) as { accounts?: Array<{ provider?: unknown; id?: unknown; label?: unknown }> };
            const accounts = (read.accounts ?? [])
                .filter((account) => typeof account?.id === 'string' && typeof account.provider === 'string')
                .map((account) => ({ provider: String(account.provider), id: String(account.id), ...(typeof account.label === 'string' && account.label ? { label: account.label.slice(0, 80) } : {}) }));
            return json(200, { accounts });
        }
        if (area === 'runner-namespace') {
            need(identity, 'admin');
            return toRunner(request, identity, `/${parts.slice(1).map(encodeURIComponent).join('/')}`, true);
        }

        // ── The defaults of the subscriptions of the namespace (CR-030): read by its people, set by its admin ──────
        // CR-034: kept on the runner (2.4), so that every app of the organization reads the same; the record of the namespace
        // stays as the copy for a runner before 2.4 (or none), and its defaults go to the runner the first time it has none.
        if (area === 'runner-defaults' && !id) {
            const namespace = own;
            const onRunner = async (verb: 'GET' | 'PUT', path: string, payload?: unknown): Promise<Record<string, RunnerDefault> | null> => {
                const answer = await toRunner(new Request(request.url, { method: verb, ...(payload ? { body: JSON.stringify(payload), headers: { 'content-type': 'application/json' } } : {}) }), identity, path, true);
                if (!answer.ok) return null;
                const read = await answer.json().catch(() => ({})) as { defaults?: Record<string, { model?: string; effort?: string }> };
                return Object.fromEntries(Object.entries(read.defaults ?? {}).map(([provider, value]) => [provider, fromRunnerDefault(value)]));
            };
            // CR-074: what a chat starts with: the default the organization gave its chats, else those of their runner.
            if (method === 'GET' && url.searchParams.get('for') === 'chat') {
                const record = await namespaceRecord(namespace);
                const at = (await placeOf(scope)).runnerId ?? record.runnerId;
                const there = (at ? await defaultsOn(request, identity, at) : null) ?? (at === record.runnerId ? record.defaults ?? {} : {});
                // On the Cloud it names a model of the Cloud: only the subagents of a project ask here, on the background.
                const chosen = record.chatWhere === CLOUD_PLACE ? undefined : record.chatDefault;
                if (!chosen) return json(200, { defaults: there });
                const [provider, model] = chosen.model?.includes('::') ? chosen.model.split('::') : [undefined, undefined];
                if (!provider || !model) return json(200, { defaults: Object.fromEntries(Object.entries(there).map(([id, value]) => [id, { ...value, ...(chosen.reasoning ? { reasoning: chosen.reasoning } : {}) }])) });
                // A chat starts on the subscription that has a model: the chosen one only.
                const others = Object.fromEntries(Object.entries(there).filter(([id]) => id !== provider).flatMap(([id, value]) => (value.reasoning ? [[id, { reasoning: value.reasoning }]] : [])));
                return json(200, { defaults: { ...others, [provider]: { model, ...(chosen.reasoning ? { reasoning: chosen.reasoning } : {}) } } });
            }
            if (method === 'GET') {
                const record = await namespaceRecord(namespace);
                const kept = record.defaults ?? {};
                const runner = await onRunner('GET', '/v1/defaults');
                if (!runner) return json(200, { defaults: kept });
                // The first time: the defaults set before 2.4 go to the runner.
                if (!Object.keys(runner).length && Object.keys(kept).length) {
                    // A copy that did not reach the runner leaves the defaults of the record, never none.
                    let moved: Record<string, RunnerDefault> | null = null;
                    for (const [provider, value] of Object.entries(kept)) moved = await onRunner('PUT', `/v1/defaults/${encodeURIComponent(provider)}`, toRunnerDefault(value)) ?? moved;
                    log('runner defaults moved to the runner', { namespace, providers: Object.keys(kept).length });
                    return json(200, { defaults: moved ?? kept });
                }
                return json(200, { defaults: runner });
            }
            if (method === 'PUT') {
                need(identity, 'admin');
                const given = await body(request);
                const provider = String(given.provider ?? '');
                if (!/^[a-z][a-z0-9-]{0,31}$/.test(provider)) throw new HttpError(400, 'invalid');
                const model = typeof given.model === 'string' ? given.model.trim().slice(0, 120) : '';
                const reasoning = typeof given.reasoning === 'string' && ['low', 'medium', 'high', 'max'].includes(given.reasoning) ? given.reasoning as RunnerDefault['reasoning'] : undefined;
                const record = await namespaceRecord(namespace);
                const defaults = { ...(record.defaults ?? {}) };
                const value: RunnerDefault = { ...(model ? { model } : {}), ...(reasoning ? { reasoning } : {}) };
                if (Object.keys(value).length) defaults[provider] = value;
                else delete defaults[provider];
                await records.put(NAMESPACES, { ...record, defaults });
                const runner = await onRunner('PUT', `/v1/defaults/${encodeURIComponent(provider)}`, toRunnerDefault(value));
                log('runner defaults set', { namespace, provider, by: identity.user.id, ...(runner ? { onRunner: true } : {}) });
                return json(200, { defaults: runner ?? defaults });
            }
        }

        // ── The subagents the chat of the organization does not offer (prototype "Sotto agenti in chat"): read by its
        // people, set by its admin ──
        if (area === 'chat-agents' && !id) {
            if (method === 'GET') return json(200, { off: (await namespaceRecord(own)).chatAgentsOff ?? [] });
            if (method === 'PUT') {
                need(identity, 'admin');
                const given = (await body(request)).off;
                if (!Array.isArray(given) || given.length > 200 || given.some((item) => typeof item !== 'string' || !/^[A-Za-z0-9_.-]{1,100}$/.test(item))) throw new HttpError(400, 'off: the ids of subagents');
                const off = [...new Set(given as string[])].sort();
                const { chatAgentsOff: _before, ...rest } = await namespaceRecord(own);
                await records.put(NAMESPACES, { ...rest, ...(off.length ? { chatAgentsOff: off } : {}) });
                log('chat agents set', { namespace: own, off: off.length, by: identity.user.id });
                return json(200, { off });
            }
        }
        // ── CR-042: the default model and effort of the Cloud of the organization: read by its people, set by its admin ──
        if (area === 'cloud-default' && !id) {
            if (method === 'GET') return json(200, { default: (await namespaceRecord(own)).cloudDefault ?? null });
            if (method === 'PUT') {
                need(identity, 'admin');
                const given = await body(request);
                const model = typeof given.model === 'string' ? given.model.trim().slice(0, 160) : '';
                const reasoning = typeof given.reasoning === 'string' && ['low', 'medium', 'high', 'max'].includes(given.reasoning) ? given.reasoning as RunnerDefault['reasoning'] : undefined;
                const record = await namespaceRecord(own);
                const { cloudDefault: _before, ...rest } = record;
                const value: RunnerDefault = { ...(model ? { model } : {}), ...(reasoning ? { reasoning } : {}) };
                await records.put(NAMESPACES, { ...rest, ...(value.model ? { cloudDefault: value } : {}) });
                log('cloud default set', { namespace: own, by: identity.user.id });
                return json(200, { default: value.model ? value : null });
            }
        }

        // ── Runners: the platform administers them all, the admin of a namespace its own (CR-028) ────────────
        if (area === 'runners') {
            need(identity, administrator('runners'));
            const fleet = fleetOf(project);
            const viewer: RunnerViewer = identity.role === 'platform' ? { platform: true } : { platform: false, namespace: own };
            const owner = viewer.platform ? undefined : viewer.namespace;
            if (!id && method === 'GET') return json(200, { runners: await fleet.list(viewer) });
            if (!id && method === 'POST') {
                const given = await body(request);
                const runner = await fleet.add({ url: String(given.url ?? ''), ...(typeof given.name === 'string' ? { name: given.name } : {}), ...(typeof given.code === 'string' ? { code: given.code } : {}), ...(typeof given.key === 'string' ? { key: given.key } : {}) }, {}, owner);
                log('runner connected', { project, runner: runner.id, by: identity.user.id });
                return json(201, { runner });
            }
            if (id === 'pairings' && !sub && method === 'POST') {
                const given = await body(request);
                return json(201, await fleet.startPairing({ url: String(given.url ?? ''), ...(typeof given.name === 'string' ? { name: given.name } : {}) }, identity.user.id, owner));
            }
            if (id === 'pairings' && sub && method === 'GET') return json(200, await fleet.pairingStatus(sub, identity.user.id));
            if (id === 'installs' && !sub && method === 'POST') {
                const given = await body(request);
                const started = await fleet.install({
                    domain: String(given.domain ?? ''),
                    access: (given.access ?? {}) as never,
                    ...(typeof given.name === 'string' ? { name: given.name } : {}),
                    ...(typeof given.version === 'string' ? { version: given.version } : {}),
                }, identity.user.id, undefined, owner);
                log('runner install', { project, install: started.installId, by: identity.user.id });
                return json(202, { installId: started.installId });
            }
            if (id === 'installs' && sub && method === 'GET') {
                const state = await fleet.installState(sub, identity.user.id, Number(url.searchParams.get('from')) || 0);
                return state ? json(200, state) : json(404, { error: 'not found' });
            }
            if (id && sub === 'check-url' && method === 'POST') return json(200, await fleet.checkUrl(id, String((await body(request)).url ?? ''), viewer));
            if (id && !sub && method === 'PATCH') {
                const given = await body(request);
                await fleet.update(id, {
                    ...(typeof given.name === 'string' ? { name: given.name } : {}),
                    ...(typeof given.url === 'string' ? { url: given.url } : {}),
                }, viewer);
                return json(200, { ok: true });
            }
            if (id && !sub && method === 'DELETE') {
                await fleet.remove(id, viewer);
                return json(200, { ok: true });
            }
            if (id && sub === 'status' && method === 'GET') return json(200, await fleet.status(id, viewer));
            // CR-034: the latest release of the runner (npm), and the update of a runner by itself (runner 2.5).
            if (id === 'latest' && !sub && method === 'GET') return json(200, { version: await latestRunnerRelease(fetchImpl) });
            // #50 (runner 2.18): the latest release for this runner: of its image when it is built FROM llmnative-runner
            // (the tags of its repository), else of llmnative-runner. The image comes from the runner, never the request.
            if (id && sub === 'latest' && method === 'GET') {
                const { image } = await fleet.status(id, viewer);
                if (!image) return json(200, { version: await latestRunnerRelease(fetchImpl) });
                return json(200, { version: await latestImageRelease(image.repository, fetchImpl), image: image.repository });
            }
            if (id && sub === 'update' && method === 'POST') {
                const given = await body(request);
                const version = String(given.version ?? '');
                try {
                    const update = await fleet.selfUpdate(id, version, viewer);
                    log('runner update', { runner: id, to: version, by: identity.user.id });
                    return json(202, { update });
                } catch (failure) {
                    // The runner refused it (busy, running, same, not-compose…): its reason, as it gave it.
                    const code = (failure as { code?: string }).code;
                    if (failure instanceof FleetError) throw failure;
                    return json(409, { error: typeof code === 'string' ? code : 'refused' });
                }
            }
            if (id && sub === 'update' && method === 'GET') return json(200, { update: await fleet.selfUpdateState(id, viewer) });
            // #44 (runner 2.14): the workers of the machine — whoever administers the runner (as its update).
            if (id && sub === 'limits' && (method === 'GET' || method === 'PUT')) {
                if (method === 'GET') return json(200, { limits: await fleet.limits(id, viewer) });
                const given = await body(request);
                const patch: Record<string, unknown> = {};
                for (const field of ['maxRuns', 'agentMemory', 'agentCpus'] as const) if (field in given) patch[field] = given[field];
                try {
                    const limits = await fleet.setLimits(id, patch as never, viewer);
                    log('runner limits', { runner: id, by: identity.user.id, maxRuns: limits.maxRuns, agentMemory: limits.agentMemory, agentCpus: limits.agentCpus });
                    return json(200, { limits });
                } catch (failure) {
                    if (failure instanceof RunnerError && failure.status === 400) return json(400, { error: 'invalid', ...(failure.problems ? { problems: failure.problems } : {}) });
                    throw failure;
                }
            }
            // CR-075: what is installed on the runner; the packages of this app installed and uninstalled there.
            if (id && sub === 'packages' && (method === 'GET' || method === 'POST')) {
                if (!(await fleet.list(viewer)).some((runner) => runner.id === id)) throw new FleetError('not-found', 'RUNNER_NOT_FOUND');
                const service = packagesOf(project);
                await service.ensureSynced();
                if (method === 'POST') {
                    const given = await body(request);
                    const target = { kind: kindOf(given.kind), name: nameOf(given.name) };
                    const how = { confirm: given.confirm === true, by: identity.user.id };
                    if (given.action === 'install') await service.install(id, target, how);
                    else if (given.action === 'uninstall') await service.uninstall(id, target, viewer, how);
                    else throw new HttpError(400, 'action: install or uninstall');
                }
                return json(200, await service.runnerState(id, viewer));
            }
            // CR-034 (runner 2.6): the resource of Coolify of a runner, to update it through Coolify. The token stays here.
            if (id && sub === 'coolify' && method === 'PUT') {
                const given = await body(request);
                const runner = await fleet.linkCoolify(id, {
                    url: String(given.url ?? ''),
                    serviceUuid: String(given.serviceUuid ?? ''),
                    ...(typeof given.token === 'string' ? { token: given.token } : {}),
                }, viewer);
                log('runner coolify linked', { runner: id, by: identity.user.id });
                return json(200, { runner });
            }
            if (id && sub === 'coolify' && method === 'DELETE') {
                await fleet.unlinkCoolify(id, viewer);
                log('runner coolify unlinked', { runner: id, by: identity.user.id });
                return json(200, { ok: true });
            }
        }

        // ── Memories: the platform administers them all, the admin of a namespace its own (CR-027) ───────────
        if (area === 'memories') {
            need(identity, administrator('memories'));
            const viewer: MemoryViewer = identity.role === 'platform' ? { platform: true } : { platform: false, namespace: own };
            if (!id && method === 'GET') return json(200, { memories: await memories.list(viewer) });
            if (id === 'check' && method === 'POST') {
                const given = await body(request);
                return json(200, await memories.check({ apiUrl: String(given.apiUrl ?? ''), key: String(given.key ?? '') }));
            }
            if (!id && method === 'POST') {
                const given = await body(request);
                const memory = await memories.add({ apiUrl: String(given.apiUrl ?? ''), key: String(given.key ?? ''), ...(typeof given.name === 'string' ? { name: given.name } : {}), ...(typeof given.mcpUrl === 'string' ? { mcpUrl: given.mcpUrl } : {}) }, viewer.platform ? undefined : viewer.namespace);
                log('memory connected', { project, memory: memory.id, by: identity.user.id });
                return json(201, { memory });
            }
            // The namespaces the memory keeps (its containers), with how much each holds.
            if (id && sub === 'namespaces' && method === 'GET') return json(200, { namespaces: await memories.namespaces(id, viewer) });
            // CR-062: its key, to copy, only where the host lets it and for whoever administers the memory.
            if (id && sub === 'key' && method === 'POST') {
                if (!options.memoryKeyCopy) throw new HttpError(404, 'not found');
                await memories.of(id, viewer);
                const key = await memories.keyOf(id);
                if (!key) throw new HttpError(404, 'no key');
                log('memory key copied', { project, memory: id, by: identity.user.id });
                return json(200, { key });
            }
            if (id && method === 'PATCH') {
                const given = await body(request);
                return json(200, { memory: await memories.update(id, {
                    ...(typeof given.name === 'string' ? { name: given.name } : {}),
                    ...(typeof given.apiUrl === 'string' ? { apiUrl: given.apiUrl } : {}),
                    ...(given.mcpUrl === null || typeof given.mcpUrl === 'string' ? { mcpUrl: given.mcpUrl as string | null } : {}),
                    ...(typeof given.key === 'string' ? { key: given.key } : {}),
                }, viewer) });
            }
            if (id && method === 'DELETE') {
                const record = await memories.of(id, viewer);
                const users = (await records.list<NamespaceRecord>(NAMESPACES)).filter((item) => item.memoryId === id);
                if (!viewer.platform && (record.owners?.length ?? 0) > 1) {
                    // One owner of a shared memory leaves it to the others; its own namespace stops using it.
                    await memories.remove(id, false, viewer);
                    for (const item of users.filter((user) => user.id === viewer.namespace)) {
                        const { memoryId: _gone, ...rest } = item;
                        await records.put(NAMESPACES, rest);
                    }
                } else {
                    await memories.remove(id, users.length > 0, viewer);
                }
                return json(200, { ok: true });
            }
        }
        if (area === 'memory') {
            // The memory server is of the organization; what the person reads and writes is the memory of their project.
            // CR-047: the project may write another namespace (of another memory), and read others too.
            const place = await placeOf(scope);
            const namespace = place.write.namespace;
            const memoryId = place.write.memoryId;
            if (!id && method === 'GET') return json(200, memoryId ? { configured: true, ...(await memories.coordinates(memoryId, namespace)) } : { configured: false });
            if (!memoryId) return json(409, { error: 'no-memory' });
            const given = await body(request);
            if (id === 'search' && method === 'POST') {
                const query = String(given.query ?? '');
                const limit = Number(given.limit) || 10;
                const own = await memories.search(memoryId, namespace, query, limit);
                if (!place.reads.length) return json(200, { results: own });
                // What it only reads, searched too: a memory that does not answer leaves its part out.
                const read = await Promise.all(place.reads.map((item) => memories.search(item.memoryId, item.namespace, query, limit).then(
                    (hits) => hits.map((hit) => ({ ...hit, metadata: { ...(hit.metadata ?? {}), namespace: item.namespace } })),
                    () => [],
                )));
                const all = [...own, ...read.flat()].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, Math.min(Math.max(Math.trunc(limit) || 10, 1), 50));
                return json(200, { results: all });
            }
            if (id === 'write' && method === 'POST') {
                const written = await memories.write(memoryId, namespace, { title: String(given.title ?? ''), content: String(given.content ?? ''), ...(typeof given.documentId === 'string' ? { documentId: given.documentId } : {}) });
                log('memory write', { namespace, user: identity.user.id });
                return json(200, written);
            }
        }

        // ── CR-074: where the organization works: read by its people, set by its admins ─────────────────────────
        // CR-075: what it uses that a runner it may choose does not have.
        if (area === 'organization' && id === 'missing' && !sub && method === 'GET') {
            need(identity, 'admin');
            const runnerId = url.searchParams.get('runner') ?? '';
            const { runners } = await usableBy(project, own, identity.role === 'platform');
            if (!runners.some((runner) => runner.id === runnerId)) throw new HttpError(404, 'runner not found');
            await packagesOf(project).ensureSynced();
            const missing = await packagesOf(project).missingOn(own, runnerId, url.searchParams.get('use') === 'chat' ? 'chat' : 'background');
            return json(200, { missing, canInstall: (await managedRunners(identity, project, own)).has(runnerId) });
        }
        if (area === 'organization' && !id) {
            await settlePlaces(request, identity, scope);
            if (method === 'GET') return json(200, { place: await organizationPlace(request, identity, scope) });
            if (method === 'PUT') {
                need(identity, 'admin');
                const given = await body(request);
                const part = (value: unknown) => (value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {});
                const background = part(given.background);
                const chat = part(given.chat);
                const record = await namespaceRecord(own);
                const { runners } = await usableBy(project, own, identity.role === 'platform');
                const usable = (runnerId: string) => runners.some((runner) => runner.id === runnerId);
                // Everything checked before anything changes.
                const defaultOf = (value: unknown, name: string, onRunner: boolean): PlaceDefault | null | undefined => {
                    if (value === undefined) return undefined;
                    const asked = part(value);
                    const model = typeof asked.model === 'string' ? asked.model.trim() : '';
                    const effort = ['low', 'medium', 'high', 'max'].includes(String(asked.effort)) ? asked.effort as AgentEffort : undefined;
                    if (model && (onRunner ? !/^[a-z][a-z0-9-]{0,31}::[A-Za-z0-9][A-Za-z0-9.:/_-]{0,119}$/.test(model) : model.length > 160 || model.includes('::'))) throw new HttpError(400, `${name}.default.model: a model of where it runs`);
                    return model || effort ? { ...(model ? { model } : {}), ...(effort ? { effort } : {}) } : null;
                };
                const runnerId = typeof background.runnerId === 'string' && background.runnerId ? background.runnerId : record.runnerId;
                if (runnerId && runnerId !== record.runnerId && !usable(runnerId)) throw new HttpError(404, 'runner not found');
                const backgroundDefault = defaultOf(background.default, 'background', true);
                if (backgroundDefault?.effort && !backgroundDefault.model) throw new HttpError(400, 'background.default.model: required with an effort');
                if (backgroundDefault !== undefined && !runnerId) throw new HttpError(400, 'background.runnerId: required for its default');
                const chatWhere = chat.where === undefined ? record.chatWhere : chat.where === null || chat.where === '' ? undefined : String(chat.where);
                if (chatWhere && chatWhere !== CLOUD_PLACE && chatWhere !== record.chatWhere && !usable(chatWhere)) throw new HttpError(404, 'runner not found');
                const target = chatWhere ?? runnerId;
                const chatDefault = defaultOf(chat.default, 'chat', target !== CLOUD_PLACE);

                // CR-075: what is missing where it goes, installed first: one that fails leaves the organization where it was.
                if (given.install === true) {
                    const places = [
                        ...(runnerId && runnerId !== record.runnerId ? [{ id: runnerId, use: 'background' as const }] : []),
                        ...(target && target !== CLOUD_PLACE && target !== (record.chatWhere ?? record.runnerId) ? [{ id: target, use: 'chat' as const }] : []),
                    ];
                    const service = packagesOf(project);
                    await service.ensureSynced();
                    const managed = await managedRunners(identity, project, own);
                    for (const place of places) {
                        if (!managed.has(place.id) && (await service.missingOn(own, place.id, place.use)).some((item) => item.own)) throw new HttpError(403, 'forbidden');
                    }
                    if (runnerId !== record.runnerId) await refuseWithWorkflows(project, own, record.runnerId);
                    for (const place of places) if (managed.has(place.id)) await service.installMissing(own, place.id, place.use, identity.user.id);
                }
                if (runnerId && runnerId !== record.runnerId) await moveBackground(request, identity, scope, own, runnerId, false);
                if (runnerId && backgroundDefault !== undefined) await setBackgroundDefault(request, identity, own, runnerId, backgroundDefault);
                const { chatWhere: _where, chatDefault: before, placesLeft: _left, ...rest } = await namespaceRecord(own);
                // A model is of where the chats go: moved, the one before goes unless another is given.
                const kept = target === (record.chatWhere ?? record.runnerId) ? before : undefined;
                const next: RunnerDefault | undefined = chatDefault === undefined ? kept : chatDefault ? { ...(chatDefault.model ? { model: chatDefault.model } : {}), ...(chatDefault.effort ? { reasoning: chatDefault.effort } : {}) } : undefined;
                await records.put<NamespaceRecord>(NAMESPACES, { ...rest, ...(chatWhere ? { chatWhere } : {}), ...(next ? { chatDefault: next } : {}) });
                if (runnerId !== record.runnerId || chatWhere !== record.chatWhere) await packagesOf(project).moved(own);
                log('organization place set', { namespace: own, by: identity.user.id, ...(runnerId ? { runner: runnerId } : {}), ...(target ? { chat: target } : {}) });
                return json(200, { place: await organizationPlace(request, identity, scope) });
            }
        }

        // ── Projects: each namespace of the project, its runner and its memory ──────────────────────────────
        if (area === 'projects') await settlePlaces(request, identity, scope);
        if (area === 'projects' && !id && method === 'GET') {
            need(identity, 'admin');
            const [runnerList, memoryList, saved, known] = await Promise.all([
                RANK[identity.role] >= RANK[administrator('runners')] ? fleetOf(project).list(identity.role === 'platform' ? { platform: true } : { platform: false, namespace: own }) : Promise.resolve([] as RunnerEntry[]),
                RANK[identity.role] >= RANK[administrator('memories')] ? memories.list(identity.role === 'platform' ? { platform: true } : { platform: false, namespace: own }) : Promise.resolve([] as MemoryEntry[]),
                namespaces(scope),
                options.tenants && identity.role === 'platform' ? options.tenants(identity) : Promise.resolve([] as AgenticoKnownTenant[]),
            ]);
            const names = new Map<string, string | undefined>();
            names.set(own, undefined);
            if (identity.role === 'platform') {
                for (const item of saved) names.set(item.id, undefined);
                for (const tenant of known) {
                    try {
                        names.set(keyOfTenant(scope, tenant.id), tenant.name);
                    } catch {
                        // a tenant whose id is no namespace: not listed
                    }
                }
            }
            const rows = [...names.entries()].map(([namespace, name]) => {
                const record = saved.find((item) => item.id === namespace);
                const runner = runnerList.find((item) => item.id === record?.runnerId);
                const memory = memoryList.find((item) => item.id === record?.memoryId);
                const tenant = tenantOfKey(scope, namespace);
                return {
                    namespace,
                    ...(tenant ? { tenant } : {}),
                    ...(name ? { name } : {}),
                    ...(record?.runnerId ? { runner: { id: record.runnerId, ...(runner ? { name: runner.name } : {}) } } : {}),
                    ...(record?.memoryId ? { memory: { id: record.memoryId, ...(memory ? { name: memory.name } : {}) } } : {}),
                };
            }).sort((a, b) => a.namespace.localeCompare(b.namespace));
            const projects = options.projects ? await options.projects(identity).catch(() => [] as AgenticoKnownProject[]) : undefined;
            // CR-047: where each project works, as saved, and the memory it writes when it says none.
            const organizationMemory = saved.find((item) => item.id === own)?.memoryId ?? await firstMemoryOf(own);
            const places = projects ? await Promise.all(projects.map(async (item) => {
                const key = projectKeyOf(scope.organization, item.id);
                return { project: item.id, key, settings: await settingsOf(key), memory: { ...(organizationMemory ? { memoryId: organizationMemory } : {}), namespace: defaultNamespaceOf(scope, item.id) } };
            })) : undefined;
            const usable = places ? await usableBy(project, own, identity.role === 'platform') : undefined;
            return json(200, { app: project, project, ...(scope.organization ? { organization: scope.organization } : {}), ...(projects ? { projects } : {}), ...(places ? { places } : {}), ...(usable ? { usable } : {}), namespaces: rows });
        }
        // #45: the choices of every project of the organization written again on its runner (2.16): those saved before
        // the runner kept them, or a runner that was away. Its admins.
        if (area === 'projects' && id === 'choices' && sub === 'sync' && !subId && method === 'POST') {
            need(identity, 'admin');
            if (identity.role === 'platform') throw new HttpError(400, 'the admin of an organization');
            const projects = options.projects ? await options.projects(identity).catch(() => [] as AgenticoKnownProject[]) : [];
            const results: Record<string, 'ok' | 'unsupported' | 'failed' | 'cloud'> = {};
            for (const item of projects) {
                const key = projectKeyOf(scope.organization, item.id);
                const runnerId = await backgroundOf(own);
                results[key] = runnerId ? await pushChoices(request, identity, key, runnerId) : 'cloud';
            }
            return json(200, { projects: results });
        }
        // CR-047: what the organization has on a runner it may put a project on: its models and its defaults there.
        if (area === 'projects' && id === 'runners' && sub && !subId && method === 'GET') {
            need(identity, 'admin');
            if (!(await usableBy(project, own, identity.role === 'platform')).runners.some((runner) => runner.id === sub)) throw new HttpError(404, 'runner not found');
            const read = async (path: string, asNamespace: boolean) => {
                const answer = await toRunner(new Request(request.url, { method: 'GET' }), identity, path, asNamespace, sub);
                return answer.ok ? await answer.json().catch(() => null) as Record<string, unknown> | null : null;
            };
            const [models, defaults] = await Promise.all([read('/v1/models', false), read('/v1/defaults', true)]);
            const kept = (defaults?.defaults ?? {}) as Record<string, { model?: string; effort?: string }>;
            return json(200, { models, defaults: Object.fromEntries(Object.entries(kept).map(([provider, value]) => [provider, fromRunnerDefault(value)])) });
        }
        // #45: the model and effort each agent of a project will use, and where each comes from — the choice of the
        // project, the default of the agent (as the app gives it), the default of the organization where they run
        // (CR-074). The apps show it instead of keeping their own copy. Read by the people of the organization.
        if (area === 'projects' && id === 'resolve' && !sub && method === 'POST') {
            const given = await body(request);
            const projectId = String(given.project ?? '');
            if (!projectId || projectId.length > 200 || projectId.includes('/')) throw new HttpError(400, 'project: the id of a project of the organization');
            const asked = Array.isArray(given.agents) ? given.agents.slice(0, 100) : [];
            const agents = asked.flatMap((item): Array<{ id: string; model?: string; effort?: AgentEffort }> => {
                const row = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
                const agentId = String(row.id ?? '');
                if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(agentId)) return [];
                const effort = ['low', 'medium', 'high', 'max'].includes(String(row.effort)) ? row.effort as AgentEffort : undefined;
                return [{ id: agentId, ...(typeof row.model === 'string' && row.model ? { model: row.model.slice(0, 200) } : {}), ...(effort ? { effort } : {}) }];
            });
            const key = projectKeyOf(scope.organization, projectId);
            const record = await namespaceRecord(own);
            // CR-074: the agents run where the organization does its background work, the chat where its chats go.
            const where = record.runnerId;
            const at = await organizationPlace(request, identity, scope);
            const place = at.background.default;
            const chosen = activity ? await activity.models.get(key).catch(() => null) : null;
            const resolved = Object.fromEntries(agents.map((agent) => [agent.id, resolveAgentModel({ project: chosen?.agents?.[agent.id] ?? null, agent, place })]));
            return json(200, {
                project: key,
                ...(where ? { where } : {}),
                placeDefault: place,
                ...(at.chat.where ? { chatWhere: at.chat.where } : {}),
                chat: resolveAgentModel({ project: chosen?.chat ?? null, ...(at.chat.ownDefault ? { organization: at.chat.default } : { place: at.chat.default }) }),
                agents: resolved,
            });
        }
        // CR-047: the settings of a project of the organization (its memories), set by its admins.
        if (area === 'projects' && id === 'settings' && !sub && method === 'PUT') {
            need(identity, 'admin');
            const given = await body(request);
            const key = String(given.project ?? '');
            const platform = identity.role === 'platform';
            const ours = platform || (scope.organization ? key.startsWith(`${scope.organization}/`) : !key.includes('/'));
            if (!key || !ours || key.length > 200) throw new HttpError(400, 'project: the key of a project of the organization');
            let settings: ProjectSettings;
            try {
                settings = cleanProjectSettings(given.settings ?? {});
            } catch (failure) {
                throw new HttpError(400, failure instanceof Error ? failure.message : String(failure));
            }
            const usable = await usableBy(project, own, identity.role === 'platform');
            const used = [...(settings.memory ? [settings.memory] : []), ...(settings.reads ?? [])];
            if (used.some((item) => !usable.memories.some((memory) => memory.id === item.memoryId))) throw new HttpError(404, 'memory not found');
            if (Object.keys(settings).length) await records.put<ProjectSettingsRecord>(PROJECT_SETTINGS, { id: key, ...settings, updatedAt: new Date(options.now ? options.now() : Date.now()).toISOString(), updatedBy: identity.user.id });
            else await records.delete(PROJECT_SETTINGS, key);
            log('project settings set', { project: key, by: identity.user.id });
            return json(200, { project: key, settings });
        }
        if (area === 'namespaces' && id && !sub && method === 'PUT') {
            need(identity, 'admin');
            if (!ofApp(scope, id)) throw new HttpError(404, 'not found');
            // The admin of a namespace chooses its memory among its own (CR-027); the runner stays the platform's.
            const platform = identity.role === 'platform';
            if (!platform && id !== own) throw new HttpError(403, 'forbidden');
            const given = await body(request);
            if (typeof given.runnerId === 'string' && given.runnerId) {
                need(identity, administrator('runners'));
                // The admin of a namespace puts it on a runner it owns (CR-028); the platform on any of the project.
                if (!platform && !(await fleetOf(project).list({ platform: false, namespace: id })).some((runner) => runner.id === given.runnerId)) throw new HttpError(404, 'runner not found');
                await moveBackground(request, identity, scope, id, given.runnerId);
            }
            if (given.memoryId !== undefined) {
                need(identity, administrator('memories'));
                const record = await namespaceRecord(id);
                if (given.memoryId === null || given.memoryId === '') delete record.memoryId;
                else {
                    const viewer: MemoryViewer = platform ? { platform: true } : { platform: false, namespace: id };
                    if (!(await memories.list(viewer)).some((memory) => memory.id === given.memoryId)) throw new HttpError(404, 'memory not found');
                    record.memoryId = String(given.memoryId);
                }
                await records.put(NAMESPACES, record);
            }
            log('namespace set', { namespace: id, by: identity.user.id });
            return json(200, { ok: true });
        }

        // ── Agents (CR-035): the cards where the person is, the one contract, the registrations of agents made from data ──
        // CR-054: the packages of the app and of its runner for the organization, what it switched on, and their runs.
        if (area === 'packages') {
            const service = packagesOf(scope.app);
            if (id !== 'sync') await service.ensureSynced();
            // CR-056: the runs whose outcome came while nobody looked, on the activity log (once per start).
            void service.ensureSettled();
            const admin = RANK[identity.role] >= RANK.admin;
            // CR-076: of the workflows of the app, only the projects who asks may see.
            const seen = async (state: PackagesState): Promise<PackagesState> => {
                if (!state.workflows || !options.projects) return state;
                const known = new Set((await options.projects(identity).catch(() => [] as AgenticoKnownProject[])).map((item) => item.id));
                return { ...state, workflows: state.workflows.map((item) => ({ ...item, projects: item.projects.filter((entry) => known.has(entry.id)) })) };
            };
            if (!id && method === 'GET') return json(200, await seen(await service.state(own, admin)));
            if (id === 'declared' && sub && !subId && method === 'PUT') {
                need(identity, 'admin');
                const given = await body(request);
                if (typeof given.active !== 'boolean') throw new HttpError(400, 'active: true or false');
                return json(200, await seen(await service.setWorkflow(own, sub, given.active, { confirm: given.confirm === true, by: identity.user.id })));
            }
            if (id === 'declared' && sub && subId === 'check' && method === 'POST') {
                need(identity, 'admin');
                return json(200, await service.checkWorkflow(own, sub, { by: identity.user.id }));
            }
            // CR-075: on which runners each is installed, among those who asks may use; their sheet for who administers them.
            if (id === 'installed' && !sub && method === 'GET') {
                const { runners } = await usableBy(project, own, identity.role === 'platform');
                const managed = await managedRunners(identity, project, own);
                return json(200, await service.installedOn(runners.map((runner) => ({ id: runner.id, name: runner.name, manage: managed.has(runner.id) })), own));
            }
            // CR-078: the workflows on GitHub issues of the organization, for its admin: the connections of its runner (which
            // fields are given), the one address of its GitHub App, the events nobody took, the move from the engine of before.
            if (id === 'github-issues') {
                need(identity, 'admin');
                if (!sub && method === 'GET') return json(200, await service.githubIssues(own));
                if (sub === 'webhook' && subId === 'rotate' && !parts[4] && method === 'POST') {
                    const address = await service.rotateConnectionWebhook(own, identity.user.id);
                    // The GitHub App follows the new address, when the app moves it (as CR-073).
                    const follow = options.agents?.onWebhookRotated;
                    const followed = follow && address?.url
                        ? await follow({ namespace: own, workflow: GITHUB_ISSUES, trigger: GITHUB_ISSUES_WEBHOOK, url: address.url, by: identity.user.id }).catch((failure: unknown): WebhookFollowed => ({ ok: false, detail: failure instanceof Error ? failure.message : String(failure) }))
                        : undefined;
                    return json(200, { state: await service.githubIssues(own), ...(followed ? { followed } : {}) });
                }
                if (sub === 'migrate' && !subId && method === 'POST') return json(202, { migration: await service.migrate(own, { by: identity.user.id }) });
                // CR-083: the events nobody took, seen by the organization.
                if (sub === 'events' && subId === 'seen' && !parts[4] && method === 'POST') return json(200, await service.seeGitHubIssuesEvents(own, identity.user.id));
            }
            if (id === 'sync' && !sub && method === 'POST') {
                need(identity, 'platform');
                return json(200, { reports: await service.syncAll() });
            }
            if (id === 'active' && !sub && method === 'PUT') {
                need(identity, 'admin');
                const given = await body(request);
                if (typeof given.active !== 'boolean') throw new HttpError(400, 'active: true or false');
                return json(200, await seen(await service.setActive(own, kindOf(given.kind), nameOf(given.name), given.active, { confirm: given.confirm === true, by: identity.user.id })));
            }
            if (id === 'config' && sub && subId && !parts[4]) {
                need(identity, 'admin');
                const name = nameOf(`${sub}/${subId}`);
                // CR-057: the values of a workflow (`?kind=workflow`), as those of a tool.
                const configKind = url.searchParams.get('kind') === 'workflow' ? 'workflow' as const : 'tool' as const;
                if (method === 'GET') return json(200, await service.toolConfig(own, name, configKind));
                if (method === 'PUT') {
                    const given = (await body(request)).values;
                    if (!given || typeof given !== 'object' || Array.isArray(given)) throw new HttpError(400, 'values');
                    const values = Object.fromEntries(Object.entries(given as Record<string, unknown>).filter(([, value]) => value === null || typeof value === 'string')) as Record<string, string | null>;
                    return json(200, await service.setToolConfig(own, name, values, configKind));
                }
            }
            // CR-057: a workflow: every member sees it (its triggers, its last runs); its admin changes its times, makes a
            // new address for a webhook, starts it by hand.
            if (id === 'workflows' && sub && subId) {
                const name = nameOf(`${sub}/${subId}`);
                const [, , , , what, trigger, action] = parts;
                if (!what && method === 'GET') return json(200, { workflow: await service.workflow(own, name, admin, url.searchParams.get('declared') ?? undefined) });
                if (what === 'schedules' && !trigger && method === 'PUT') {
                    need(identity, 'admin');
                    const given = await body(request);
                    const set: { timezone?: string | null; schedules?: Record<string, string | false | null> } = {};
                    if (given.timezone === null || typeof given.timezone === 'string') set.timezone = given.timezone as string | null;
                    if (given.schedules && typeof given.schedules === 'object' && !Array.isArray(given.schedules)) {
                        set.schedules = Object.fromEntries(Object.entries(given.schedules as Record<string, unknown>).filter(([, value]) => value === null || value === false || typeof value === 'string')) as Record<string, string | false | null>;
                    }
                    return json(200, { workflow: await service.setSchedules(own, name, set, identity.user.id) });
                }
                // #44 (runner 2.15): the rules of the workflow for the organization (its admin).
                if (what === 'rules' && !trigger && method === 'PUT') {
                    need(identity, 'admin');
                    const given = await body(request);
                    const patch: Record<string, number | null> = {};
                    for (const rule of ['runMinutes', 'failuresToError', 'maxPerGroup'] as const) {
                        if (given[rule] === null || typeof given[rule] === 'number') patch[rule] = given[rule] as number | null;
                    }
                    return json(200, { workflow: await service.setRules(own, name, patch, identity.user.id) });
                }
                if (what === 'webhooks' && trigger && action === 'rotate' && !parts[7] && method === 'POST') {
                    need(identity, 'admin');
                    const workflow = await service.rotateWebhook(own, name, trigger, identity.user.id);
                    // CR-073: the source of the events follows the new address, when the app moves it.
                    const url = workflow.triggers.find((item) => item.id === trigger)?.url;
                    const follow = options.agents?.onWebhookRotated;
                    const followed = follow && url
                        ? await follow({ namespace: own, workflow: name, trigger, url, by: identity.user.id }).catch((failure: unknown): WebhookFollowed => ({ ok: false, detail: failure instanceof Error ? failure.message : String(failure) }))
                        : undefined;
                    return json(200, { workflow, ...(followed ? { followed } : {}) });
                }
                if (what === 'launch' && !trigger && method === 'POST') {
                    need(identity, 'admin');
                    const given = await body(request);
                    const event = given.event && typeof given.event === 'object' && !Array.isArray(given.event) ? given.event as Record<string, unknown> : {};
                    return json(202, await service.launchWorkflow(own, name, event, { ...(typeof given.trigger === 'string' ? { trigger: given.trigger } : {}), by: identity.user.id }));
                }
            }
            if (id === 'run' && !sub && method === 'POST') {
                const given = await body(request);
                const kind = kindOf(given.kind);
                const name = nameOf(given.name);
                const contextGiven = (given.context ?? {}) as { page?: unknown };
                const runRequest: AgentRunRequest = {
                    agent: name,
                    ...(typeof given.command === 'string' ? { command: given.command } : {}),
                    input: given.input && typeof given.input === 'object' && !Array.isArray(given.input) ? given.input as Record<string, unknown> : {},
                    context: { ...(scope.organization ? { organization: scope.organization } : {}), ...(scope.project ? { project: scope.project } : {}), ...(typeof contextGiven.page === 'string' ? { page: contextGiven.page.slice(0, 300) } : {}) },
                    caller: { kind: 'user', id: identity.user.id },
                    ...(typeof given.runId === 'string' ? { runId: given.runId } : {}),
                };
                const run = await service.run(own, { kind, name, request: runRequest });
                log('package run', { package: name, kind, status: run.status, ...(run.error ? { error: run.error } : {}) });
                return json(200, { run });
            }
            // CR-056: runs launched without waiting, followed by their stream; the writes they hold; the work areas.
            const viewer = { user: identity.user.id, admin };
            if (id === 'runs' && !sub && method === 'POST') {
                const given = await body(request);
                const kind = kindOf(given.kind);
                const name = nameOf(given.name);
                const contextGiven = (given.context ?? {}) as { page?: unknown };
                const runRequest: AgentRunRequest = {
                    agent: name,
                    ...(typeof given.command === 'string' ? { command: given.command } : {}),
                    input: given.input && typeof given.input === 'object' && !Array.isArray(given.input) ? given.input as Record<string, unknown> : {},
                    context: { ...(scope.organization ? { organization: scope.organization } : {}), ...(scope.project ? { project: scope.project } : {}), ...(typeof contextGiven.page === 'string' ? { page: contextGiven.page.slice(0, 300) } : {}) },
                    caller: { kind: 'chat', id: identity.user.id },
                    ...(typeof given.runId === 'string' ? { runId: given.runId.slice(0, 120) } : {}),
                };
                const run = await service.launch(own, {
                    kind, name, request: runRequest, user: identity.user.id,
                    ...(typeof given.chat === 'string' && given.chat ? { chat: given.chat } : {}),
                    ...(given.background === true ? { background: true } : {}),
                    ...(typeof given.resume === 'string' && given.resume ? { resume: given.resume } : {}),
                });
                return json(200, { run });
            }
            if (id === 'runs' && sub && !subId && method === 'GET') return json(200, { run: await service.getRun(own, sub, viewer) });
            if (id === 'runs' && sub && subId === 'events' && !parts[4] && method === 'GET') {
                const afterGiven = url.searchParams.get('after') ?? request.headers.get('last-event-id');
                const after = afterGiven !== null && /^\d+$/.test(afterGiven) ? Number(afterGiven) : undefined;
                const stream = service.events(own, sub, viewer, after, request.signal);
                // The first item read here: a run not found or a runner too old is an error, not an empty stream.
                const first = await stream.next();
                const encoder = new TextEncoder();
                const line = (item: PackageRunStreamItem) => (item.type === 'event'
                    ? `id: ${item.event.seq}\nevent: ${item.event.type}\ndata: ${JSON.stringify(item.event)}\n\n`
                    : `event: run\ndata: ${JSON.stringify(item.run)}\n\n`);
                let alive: ReturnType<typeof setInterval> | undefined;
                const body = new ReadableStream<Uint8Array>({
                    async start(controller) {
                        alive = setInterval(() => controller.enqueue(encoder.encode(': ping\n\n')), 15_000);
                        try {
                            if (!first.done) controller.enqueue(encoder.encode(line(first.value)));
                            for (let next = await stream.next(); !next.done; next = await stream.next()) controller.enqueue(encoder.encode(line(next.value)));
                        } catch {
                            // The runner went away: the browser asks again from the last event.
                        } finally {
                            clearInterval(alive);
                            controller.close();
                        }
                    },
                    cancel() {
                        clearInterval(alive);
                        void stream.return(undefined);
                    },
                });
                return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
            }
            if (id === 'runs' && sub && (subId === 'cancel' || subId === 'approve' || subId === 'reject') && !parts[4] && method === 'POST') {
                if (subId === 'cancel') return json(200, { run: await service.cancelRun(own, sub, viewer) });
                const given = await body(request);
                const ids = Array.isArray(given.ids) ? given.ids.filter((item): item is string => typeof item === 'string') : undefined;
                const reason = typeof given.reason === 'string' ? given.reason.slice(0, 500) : undefined;
                return json(200, { run: await service.decideRun(own, sub, viewer, { approved: subId === 'approve', by: identity.user.id, ...(ids ? { ids } : {}), ...(reason ? { reason } : {}) }) });
            }
            if (id === 'forget-chat' && !sub && method === 'POST') {
                const chat = (await body(request)).chat;
                if (typeof chat !== 'string' || !chat) throw new HttpError(400, 'chat');
                return json(200, { sessions: await service.forgetChat(own, chat) });
            }
            return json(404, { error: 'not found' });
        }
        if (area === 'agents') {
            // CR-091: the agent chats of a package, under the session of the person; the app says who may.
            if (id === '-' && sub === 'agent-chats' && options.agents) {
                const own = options.agents.packages ?? [];
                return agentChatRoute(request, {
                    app: scope.app,
                    service: packagesOf(scope.app),
                    hooks: options.agents.agentChats,
                    turns: agentChatTurns,
                    startSkillOf: (agent) => own.find((pkg): pkg is Extract<AppPackage, { kind: 'agent' }> => pkg.kind === 'agent' && pkg.name === agent)?.commands[0]?.name,
                    info: { namespace: scope.key, ...(scope.organization ? { organization: scope.organization } : {}), ...(scope.project ? { project: scope.project } : {}), user: identity.user, role: identity.role },
                    log,
                    now: () => (options.now ?? Date.now)(),
                }, parts.slice(3));
            }
            if (!agentRegistry || !agentRunner) return json(404, { error: 'not found' });
            const viewer = { organization: scope.organization, project: scope.project };
            const admin = RANK[identity.role] >= RANK.admin;
            if (!id && method === 'GET') return json(200, { agents: (await agentRegistry.list(viewer)).map((entry) => agentView(entry, false)) });
            // CR-036: what Agentico keeps of the runs, under `-` (never the id of an agent).
            if (id === '-') return activityRoute(request, identity, scope, parts.slice(2), url);
            if (id && !sub && method === 'GET') {
                const entry = await agentRegistry.get(id, viewer);
                return entry ? json(200, { agent: agentView(entry, admin) }) : json(404, { error: 'not found' });
            }
            if (id && sub && !subId && method === 'POST') {
                const given = await body(request);
                const asked = (given.options ?? {}) as Record<string, unknown>;
                const platform = identity.role === 'platform';
                const callerGiven = given.caller as { kind?: unknown; id?: unknown } | undefined;
                // Only the app itself (its platform identity) says it is a trigger; a person is always themselves.
                const caller = platform && callerGiven && ['trigger', 'chat', 'user'].includes(String(callerGiven.kind)) && typeof callerGiven.id === 'string'
                    ? { kind: callerGiven.kind as 'trigger' | 'chat' | 'user', id: callerGiven.id }
                    : { kind: 'user' as const, id: identity.user.id };
                const contextGiven = (given.context ?? {}) as { page?: unknown; refs?: unknown };
                const refs = contextGiven.refs && typeof contextGiven.refs === 'object' ? Object.fromEntries(Object.entries(contextGiven.refs as Record<string, unknown>).filter(([, value]) => typeof value === 'string').slice(0, 20)) as Record<string, string> : undefined;
                const runRequest: AgentRunRequest = {
                    agent: id,
                    command: sub,
                    input: given.input && typeof given.input === 'object' ? given.input as Record<string, unknown> : {},
                    // Where the run happens is where the person is: never from the body.
                    context: { ...(scope.organization ? { organization: scope.organization } : {}), ...(scope.project ? { project: scope.project } : {}), ...(typeof contextGiven.page === 'string' ? { page: contextGiven.page.slice(0, 300) } : {}), ...(refs ? { refs } : {}) },
                    caller,
                    options: {
                        // The model and effort are chosen by who administers; a trial is the app's.
                        ...(admin && typeof asked.model === 'string' ? { model: asked.model } : {}),
                        ...(admin && ['low', 'medium', 'high', 'max'].includes(String(asked.effort)) ? { effort: asked.effort as 'low' } : {}),
                        ...(asked.dryRun === true ? { dryRun: true } : {}),
                        // CR-036: a person who confirmed running over the budget of the project (a trigger never may).
                        ...(asked.confirmOverBudget === true ? { confirmOverBudget: true } : {}),
                        ...(platform && asked.trial === true ? { trial: true } : {}),
                        ...(platform && Array.isArray(asked.guidelines) ? { guidelines: (asked.guidelines as unknown[]).filter((line): line is string => typeof line === 'string') } : {}),
                        ...(typeof asked.where === 'string' && asked.where ? { where: asked.where.slice(0, 64) } : {}),
                    },
                    ...(typeof given.runId === 'string' ? { runId: given.runId } : {}),
                };
                // CR-054: this run on a runner (a long job, one to finish in the background): the agent as a package of the app.
                const where = runRequest.options?.where;
                if (where) await packagesOf(scope.app).ensureSynced();
                const run = where
                    ? await packagesOf(scope.app).run(own, { kind: 'agent', name: `${scope.app}/${packageName(id)}`, request: runRequest, ...(where !== 'runner' ? { runnerId: where } : {}) })
                    : await agentRunner.run(runRequest);
                log('agent run', { agent: id, command: sub, caller: caller.kind, status: run.status, ...(run.error ? { error: run.error } : {}), ...(run.replayed ? { replayed: true } : {}) });
                return json(run.error === 'unknown-agent' || run.error === 'unknown-command' ? 404 : 200, { run });
            }
            if (id && !sub && (method === 'PUT' || method === 'DELETE')) {
                const given = method === 'PUT' ? await body(request) : Object.fromEntries(url.searchParams);
                const kind = String(given.scope ?? 'project');
                const platform = identity.role === 'platform';
                need(identity, kind === 'app' ? 'platform' : 'admin');
                // The platform names the organization and project; an admin registers for its own.
                const organization = platform && typeof given.organization === 'string' ? given.organization : scope.organization;
                const projectRef = platform && typeof given.project === 'string' ? given.project : scope.project;
                let agentScope: AgentScope;
                if (kind === 'app') agentScope = { kind: 'app' };
                else if (kind === 'organization') {
                    if (!organization) throw new HttpError(400, 'organization required');
                    agentScope = { kind: 'organization', organization };
                } else if (kind === 'project') {
                    if (!projectRef) throw new HttpError(400, 'project required');
                    agentScope = { kind: 'project', ...(organization ? { organization } : {}), project: projectRef };
                } else throw new HttpError(400, 'scope: app, organization or project');
                if (method === 'DELETE') {
                    await agentRegistry.withdraw(id, agentScope);
                    log('agent withdrawn', { agent: id, scope: agentScope.kind, by: identity.user.id });
                    return json(200, { ok: true });
                }
                const spec = given.spec as { id?: unknown } | undefined;
                if (!spec || spec.id !== id) throw new HttpError(400, 'spec.id must be the id of the route');
                const entry = await agentRegistry.register(spec as never, agentScope, identity.user.id);
                log('agent registered', { agent: id, scope: agentScope.kind, fingerprint: entry.fingerprint, by: identity.user.id });
                return json(200, { agent: agentView(entry, true) });
            }
        }
        return json(404, { error: 'not found' });
    }

    return {
        connections,
        memories,
        fleet: fleetOf,
        /** CR-036: the activity log of the agents, for the cron of the app (`checkAlerts`, `purge`, `reviewAgent`) and `forget`. */
        activity,
        /** CR-035: the one contract, for the triggers of the app on the same server. */
        agents: agentRunner,
        /**
         * CR-054: the packages of an app on its runners — `syncAll()` after a deploy (the server does it once per start
         * by itself, at its first request), `run(namespace, …)` for a job of the app in the background.
         */
        packages: (app: string) => packagesOf(app),
        /**
         * CR-038: what the app had in its own stores (keys, models of its projects, settings of the chats, Pages,
         * currency), moved here; it may run at every start: a value already here is never overwritten.
         */
        /**
         * CR-052: the key a caller of the MCP server of `app` gives: what it opens, or null (unknown, revoked, expired).
         * For the MCP endpoint; its last use is noted.
         */
        verifyMcpKey: (app: string, secret: string) => mcpAccess.verify(app, secret),
        importFromHost: (given: AgenticoHostImport) => importFromHost({ connections, personal, activity }, given),
        async handle(request: Request): Promise<Response> {
            const url = new URL(request.url);
            const base = (options.basePath ?? '').replace(/\/+$/, '');
            if (base && url.pathname !== base && !url.pathname.startsWith(`${base}/`)) return json(404, { error: 'not found' });
            const path = url.pathname.slice(base.length) || '/';
            // CR-053: the MCP endpoint: its callers are no people of the app, a key (or nothing) says who they are.
            if (path === '/mcp' && options.mcpApp) {
                try {
                    return await mcpEndpoint.handle(request);
                } catch (error) {
                    log('agentico mcp error', { error: error instanceof Error ? error.name : 'error' });
                    return json(500, { jsonrpc: '2.0', id: null, error: { code: -32603, message: 'failed' } });
                }
            }
            // CR-057: a runner tells the runs of the workflows of an app: its signature says who it is, no person.
            const told = /^\/runner-events\/([a-z0-9][a-z0-9-]{0,62})\/([^/]{1,120})$/.exec(path);
            if (told && request.method === 'POST') {
                try {
                    const raw = await request.text();
                    if (raw.length > 1_000_000) return json(413, { error: 'too large' });
                    await packagesOf(told[1]).notified(decodeURIComponent(told[2]), raw, { timestamp: request.headers.get('x-runner-timestamp'), signature: request.headers.get('x-runner-signature') });
                    return new Response(null, { status: 204 });
                } catch (error) {
                    if (error instanceof PackagesError) return json(error.code === 'invalid' ? 400 : error.code === 'not-found' ? 404 : 409, { error: error.message });
                    log('runner event failed', { error: error instanceof Error ? error.message : 'error' });
                    return json(502, { error: 'failed' });
                }
            }
            try {
                const identity = await options.identity(request);
                if (!identity) return json(401, { error: 'unauthenticated' });
                return await route(request, identity, path, url);
            } catch (error) {
                if (error instanceof HttpError) return json(error.status, { error: error.message, ...error.details });
                if (error instanceof NamespaceError) return json(400, { error: 'invalid namespace' });
                if (error instanceof FleetError) return json(error.code === 'invalid' ? 400 : error.code === 'not-found' ? 404 : 409, { error: error.message === 'NEEDS_GRANT' ? 'needs-grant' : error.message });
                if (error instanceof MemoryError) {
                    const status = { invalid: 400, 'not-found': 404, conflict: 409, unreachable: 502, rejected: 422 }[error.code];
                    return json(status, { error: error.message });
                }
                if (error instanceof RunnerError) return json(502, { error: error.code });
                if (error instanceof PersonalError) return json(400, { error: error.message });
                if (error instanceof McpAccessError) return json(error.message === 'key not found' ? 404 : 400, { error: error.message });
                if (error instanceof PackagesError) return json(error.code === 'invalid' ? 400 : error.code === 'not-found' ? 404 : 409, { error: error.message, ...error.extra });
                if (error instanceof AgentActivityError) return json(error.code === 'invalid' ? 400 : error.code === 'not-found' ? 404 : 409, { error: error.message });
                if (error instanceof AgentRegistryError) return json(error.code === 'invalid' ? 400 : error.code === 'not-found' ? 404 : 409, { error: error.message, ...(error.problems.length ? { problems: error.problems } : {}) });
                log('agentico server error', { path, error: error instanceof Error ? error.name : 'error' });
                return json(500, { error: 'failed' });
            }
        },
    };
}

export type AgenticoServer = ReturnType<typeof createAgenticoServer>;
export type { RunnerStatus };
