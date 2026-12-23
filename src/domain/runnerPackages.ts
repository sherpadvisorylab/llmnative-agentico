// CR-054: the packages of an app on the runner (runner 2.7, phase A1 of the runner by packages). An app declares its
// agents and tools with the interfaces of Agentico; Agentico makes of each a package (`agentico.json` and its files)
// and brings it to the runner, where every organization switches on those it wants. A package knows nothing of the
// data of an app: it gets them in its input, and its output is what the app applies.
//
// TypeScript only: the archive and its digest are made on the server (server/packing.ts).
import type { AppWorkflowView } from './appWorkflows';
import type { AgentSpec, AgentSpecCommand } from './agentSpec';
import { DEFAULT_ENVELOPE } from './agentSpec';
import type { AgentSchema } from './agentSchema';

export type PackageKind = 'agent' | 'tool' | 'workflow';
export type ToolRuntime = 'node24' | 'python3';

/** A field of the configuration a tool asks each organization for (an address, a password). */
export interface ToolConfigField {
    name: string;
    label?: string;
    secret?: boolean;
    /** Default true. */
    required?: boolean;
}

/** A tool as a package: a program the runner runs in a container of its own, the input on stdin, JSON on stdout. */
export interface ToolPackage {
    kind: 'tool';
    /** `[a-z][a-z0-9_-]*`: the runner names it `<app>/<name>`, or `<group>/<name>` (CR-093). */
    name: string;
    /**
     * CR-093 (runner 2.23): the group of its identity, its own (the workflow it belongs to, `designers`): the runner
     * names it `<group>/<name>`. Absent: `<app>/<name>`, as before.
     */
    group?: string;
    /** CR-093: the names it had before (`<app>/<name>`): the choices, exclusions and agent chats follow it to the new one. */
    formerly?: string[];
    version: string;
    /** CR-076: its name for people (`Read the sitemap`); absent, made from `name`. */
    label?: string;
    description: string;
    runtime: ToolRuntime;
    /** What runs, in the folder of the package (e.g. `['node', 'bin/tool.mjs']`). */
    command: string[];
    inputSchema: AgentSchema;
    outputSchema: AgentSchema;
    effect: 'read' | 'write';
    /** The hosts it reaches; none: no network. */
    network?: string[];
    config?: ToolConfigField[];
    timeoutSeconds?: number;
    /**
     * CR-095 (runner 2.24): a tool that writes waits for the person in an agent chat (the approval of CR-094) before it
     * runs. Only with `effect: 'write'`.
     */
    approval?: 'person';
    /**
     * CR-095 (runner 2.24): what of the tenant it gets in `RUNNER_TOOL_CONNECTIONS`: `github` a token of the installation of
     * its GitHub App for the repository of the project (with `github`, its permissions), `memory` the address and key of
     * its memory. Needs `network`.
     */
    connections?: ToolConnection[];
    /** CR-095 (runner 2.24): the permissions of its GitHub token (`issues: 'write'`), with the connection `github` only. */
    github?: Record<string, 'read' | 'write'>;
    /** CR-095 (runner 2.24): it gets the configuration of the project of its chat or run (`RUNNER_PROJECT`, `projects.set`). */
    project?: true;
    /** CR-095 (runner 2.24): its output goes to the chat as an event `tool-result` (a card of the app, CR-094). */
    display?: 'card';
    /** Its files besides the manifest (the bundle the build of the app made), by path. */
    files: Record<string, string | Uint8Array>;
}

/** CR-095: what of its tenant a tool may get (runner 2.24). */
export const TOOL_CONNECTIONS = ['github', 'memory'] as const;
export type ToolConnection = (typeof TOOL_CONNECTIONS)[number];
/** CR-095: the first release of the runner that reads `approval`, `connections`, `github`, `project`, `display`. */
export const TOOL_FIELDS_RUNNER = '2.24.0';

/** CR-095: whether a package needs a runner 2.24 (a tool with one of its fields): one before would run it without them. */
export function needsToolFields(pkg: { kind: string } & Partial<Pick<ToolPackage, 'approval' | 'connections' | 'github' | 'project' | 'display'>>): boolean {
    return pkg.kind === 'tool' && (pkg.approval !== undefined || pkg.connections !== undefined || pkg.github !== undefined || pkg.project !== undefined || pkg.display !== undefined);
}

/** CR-095: whether a release (`2.24.0`, `2.24.0-rc.1`) is at least another, by its numbers. */
export function versionAtLeast(version: string, least: string): boolean {
    const parts = (given: string) => (given.match(/^(\d+)\.(\d+)\.(\d+)/) ?? []).slice(1).map(Number);
    const [a, b] = [parts(version), parts(least)];
    if (a.length !== 3 || b.length !== 3) return false;
    for (let index = 0; index < 3; index += 1) if (a[index] !== b[index]) return a[index]! > b[index]!;
    return true;
}

/**
 * An agent as a package: the part that reasons (instructions, input and output). `model` (default): one answer of the
 * model of the organization. CR-056 (runner 2.8): `harness`, it works with its tools (and skills) in Claude Code or
 * opencode on the runner.
 */
export interface AgentPackage {
    kind: 'agent';
    name: string;
    /**
     * CR-093 (runner 2.23): the group of its identity, its own (the workflow it belongs to, `designers`): the runner
     * names it `<group>/<name>`. Absent: `<app>/<name>`, as before.
     */
    group?: string;
    /** CR-093: the names it had before (`<app>/<name>`): the choices, exclusions and agent chats follow it to the new one. */
    formerly?: string[];
    version: string;
    label: string;
    description: string;
    defaults?: { effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'; threshold?: number };
    commands: Array<{ name: string; summary: string; instruction: string; inputSchema: AgentSchema; outputSchema: AgentSchema }>;
    /** CR-056: default `model`; `harness` for an agent with tools. */
    execution?: 'model' | 'harness';
    /** CR-056: the tool packages it uses: `<name>` of its group, or `<group>/<name>` (20 at most). */
    tools?: string[];
    /**
     * CR-056: its skills, by name: the text of `skills/<name>/SKILL.md`. CR-084: or the files of the folder of the skill,
     * by their path in it (`SKILL.md` among them; scripts, templates, binary files too).
     */
    skills?: Record<string, string | AgentSkillFiles>;
    /** CR-084: files of the folder of the skills besides the skills (`LICENSE`, `SOURCE`), by their path in it. */
    skillsFiles?: AgentSkillFiles;
    /** CR-060 (runner 2.12): `false` = an agent of a workflow only (it works in the container its workflow prepares):
     * no chat offers it. Absent = offered. */
    chat?: false;
    /**
     * CR-084: an agent of the sessions of the app: an agent chat of the runner the app opens for its work (a design
     * session of Playbook, with its repository), never a sub agent of the chat of Agentico nor an agent of a workflow.
     * `chat: false` in its manifest (runner 2.21.1 opens it in an agent chat). An agent `harness`.
     */
    session?: true;
}

/** CR-084: the files of a skill (or of the folder of the skills), by their path in it. */
export type AgentSkillFiles = Record<string, string | Uint8Array>;

/** CR-084: the limits of a package on the runner (2.7): files, and the archive (gzip). */
export const PACKAGE_MAX_FILES = 2000;
export const PACKAGE_MAX_BYTES = 20 * 1024 * 1024;
/** CR-084: a path in a skill: relative, its parts plain. */
const SKILL_PATH_PART = /^[A-Za-z0-9._@+-]{1,100}$/;
const skillPathOk = (path: string) => path.length <= 200 && path.split('/').every((part) => SKILL_PATH_PART.test(part) && part !== '.' && part !== '..');

/** CR-056: the tools an agent of the runner may use at most. */
export const MAX_AGENT_TOOLS = 20;

/** CR-057: what starts a workflow (runner 2.9). */
export type WorkflowTrigger =
    | { id: string; type: 'webhook'; description?: string }
    | { id: string; type: 'schedule'; cron: string; timezone?: string; description?: string }
    | { id: string; type: 'run'; description?: string };

/**
 * CR-057: a workflow as a package (runner 2.9): work in the background that starts by itself — from a webhook of its
 * source, a time of the organization or a run asked. Its hooks are the only code that reads and writes the source,
 * each in a container on the runner: `verify` (the signature of a webhook), `select` (the objects of an event, each
 * with its key, state, input and — when the source says it — its route) and `apply` (the writes on the source from the
 * output of the agent). The engine of the runner routes, claims, launches and applies: no model decides a step.
 */
export interface WorkflowPackage {
    kind: 'workflow';
    /** CR-078: a workflow with hooks of its own has no type (see `GitHubIssuesPackage`). */
    type?: never;
    name: string;
    /** CR-093: the group of its identity (`<group>/<name>` on the runner); absent: `<app>/<name>`. */
    group?: string;
    /** CR-093: the names it had before: the choices, exclusions and agent chats follow it to the new one. */
    formerly?: string[];
    version: string;
    label: string;
    description: string;
    runtime: ToolRuntime;
    /**
     * The commands of the hooks, in the folder of the package (e.g. `['node', 'hooks/select.mjs']`). CR-059: `prepare`
     * (runner 2.10) gives the container of the agent a repository and variables just before its run — a declared
     * exception: the agent gets a token, with the permissions the hook gives it; its secrets are masked.
     */
    hooks: { verify?: string[]; select: string[]; apply?: string[]; prepare?: string[] };
    triggers: WorkflowTrigger[];
    /** From the state of an object to the agent and command (the first whose state the object has). */
    routing?: Array<{ state: string; agent: string; command?: string }>;
    /** The fields of the output of an agent that say the next agent and the state of the object. */
    handoff?: { to: string; status?: string };
    rules?: {
        claimMinutes?: number;
        maxObjects?: number;
        onError?: string;
        chain?: boolean;
        maxSteps?: number;
        /** The writes of the tools of its agents wait for a person: all (`true`) or those of the tools named. */
        holdWrites?: boolean | string[];
        /** `apply` waits for a person. */
        approveApply?: boolean;
        /** CR-059: runs at once on the objects of one `group` of `select` (1 to 100; none: no limit). */
        maxPerGroup?: number;
        /** CR-059: failed runs in a row on an object before `apply` gets `onError` (1 to 20; 1 by default). */
        failuresToError?: number;
        /** CR-059: how long a run may last, minutes (1 to 1440, not over `claimMinutes`); none: no limit. */
        runMinutes?: number;
    };
    /** The agent packages it launches: `<name>` of the app or `<app>/<name>` of another (1 to 20). */
    agents: string[];
    /** The tool packages it needs besides those of its agents. */
    tools?: string[];
    /** The hosts its hooks reach. */
    network?: string[];
    /** What each organization gives it (the secret of its webhook, the access to its source). */
    config?: ToolConfigField[];
    timeoutSeconds?: number;
    /** The files of its hooks (the bundle the build of the app made), by path. */
    files: Record<string, string | Uint8Array>;
}

/** CR-078 (runner 2.19): the type of workflow whose code is the runner's: the workflow on GitHub issues. */
export const GITHUB_ISSUES = 'github-issues';
/** CR-078: the agent of the runner that works the turns of a workflow `github-issues` (in no catalog). */
export const GITHUB_ISSUES_AGENT = 'runner/github-issues-agent';
/** CR-078: the trigger of a workflow `github-issues` that the GitHub App of the organization calls (one address for all). */
export const GITHUB_ISSUES_WEBHOOK = 'github';
/** CR-078: the triggers the runner gives a workflow `github-issues` that names none (besides its webhook). */
export const GITHUB_ISSUES_TRIGGERS: WorkflowTrigger[] = [{ id: 'reconcile', type: 'schedule', cron: '*/10 * * * *' }, { id: 'manual', type: 'run' }];
/** CR-078: the rules of a workflow `github-issues` and their bounds, as the runner 2.19 takes them. */
export const GITHUB_ISSUES_RULES: Record<string, [number, number]> = {
    claimMinutes: [1, 1440], runMinutes: [1, 1440], maxObjects: [1, 100], failuresToError: [1, 20],
    maxSteps: [1, 50], maxPerGroup: [1, 100], maxChanges: [1, 10], failuresToBlock: [1, 10],
};

/**
 * CR-078 (runner 2.19): a workflow of one organization on GitHub issues. It carries no code: the runner has the engine
 * (its hooks) and the agent that works the turns, and it routes the events of the GitHub App of the organization to the
 * workflow whose `workflowId` the repository names. The app gives these per organization
 * (`AppWorkflows.packages`); Agentico sets `tenant` and brings them to the runner of its background work only.
 */
export interface GitHubIssuesPackage {
    kind: 'workflow';
    type: typeof GITHUB_ISSUES;
    /** `[a-z][a-z0-9_-]*`, unique in the app: the organization in it (`acme--software_delivery`). */
    name: string;
    /** CR-093: the group of its identity (`<group>/<name>` on the runner); absent: `<app>/<name>`. */
    group?: string;
    /** CR-093: the names it had before: the choices, exclusions and agent chats follow it to the new one. */
    formerly?: string[];
    version: string;
    label: string;
    description: string;
    /** The id of the workflow in `.playbook/dispatch.json` of its repositories. */
    workflowId: string;
    /** Its agents, by the id of their file in the repository and their name (1 to 30). */
    agents: Array<{ id: string; name: string }>;
    /** Its times and runs by hand; none: every 10 minutes and `manual`. Its webhook is the runner's. */
    triggers?: Array<Extract<WorkflowTrigger, { type: 'schedule' | 'run' }>>;
    /** Within `GITHUB_ISSUES_RULES`; the others are the runner's. */
    rules?: Partial<Record<keyof typeof GITHUB_ISSUES_RULES, number>>;
    /** Set by Agentico: the organization it is of. */
    tenant?: string;
}

export type AppPackage = ToolPackage | AgentPackage | WorkflowPackage | GitHubIssuesPackage;

/** CR-078: whether a package is a workflow on GitHub issues. */
export const isGitHubIssues = (pkg: AppPackage): pkg is GitHubIssuesPackage => pkg.kind === 'workflow' && pkg.type === GITHUB_ISSUES;

/** CR-078: declares a workflow on GitHub issues of an organization. */
export function defineGitHubIssuesPackage(workflow: Omit<GitHubIssuesPackage, 'kind' | 'type' | 'tenant'>): GitHubIssuesPackage {
    return { kind: 'workflow', type: GITHUB_ISSUES, ...workflow };
}

/** CR-073: whether the source of the events of a webhook (e.g. a GitHub App) follows its new address. */
export type WebhookFollowed = { ok: true } | { ok: false; detail?: string };

const NAME = /^[a-z][a-z0-9_-]{0,62}$/;
/** CR-093: the group of an identity, as the runner checks it. */
const GROUP = /^[a-z0-9][a-z0-9-]{0,62}$/;
const FULL_NAME = /^[a-z0-9][a-z0-9-]{0,62}\/[a-z][a-z0-9_-]{0,62}$/;
const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

/** Declares a tool of the app as a package (checked when Agentico starts, as the tools of CR-049). */
export function defineToolPackage(tool: Omit<ToolPackage, 'kind'>): ToolPackage {
    return { kind: 'tool', ...tool };
}

/** CR-057: declares a workflow of the app as a package (runner 2.9). */
export function defineWorkflowPackage(workflow: Omit<WorkflowPackage, 'kind'>): WorkflowPackage {
    return { kind: 'workflow', ...workflow };
}

/** Declares an agent of the app as a package, written for it. */
export function defineAgentPackage(agent: Omit<AgentPackage, 'kind'>): AgentPackage {
    return { kind: 'agent', ...agent };
}

/** A version the runner takes (`1.2.3`): `4` → `4.0.0`, `1.2` → `1.2.0`, anything else → `0.0.0-<it>`. */
export function packageVersion(version: string): string {
    const given = version.trim();
    if (SEMVER.test(given)) return given;
    if (/^\d+$/.test(given)) return `${given}.0.0`;
    if (/^\d+\.\d+$/.test(given)) return `${given}.0`;
    return `0.0.0-${given.replace(/[^0-9A-Za-z.-]+/g, '-').replace(/^-+|-+$/g, '') || 'x'}`;
}

/** The name of an agent of the registry as a package: lower case, `_` and `-` kept. */
export const packageName = (id: string) => id.toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[^a-z]+/, '').slice(0, 63);

/** The answer of a declarative command as the runner checks it: its confidence, its reason, the result inside. */
export function envelopeOf(command: Pick<AgentSpecCommand, 'outputSchema' | 'envelope'>): AgentSchema {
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

/**
 * An agent of the registry as a package, when it can be one: every command declarative, no memory (Agentico gives it,
 * not the runner). CR-056: one with tools is an agent `harness` when each of its tools is a tool package (`toolPackages`:
 * the names of those of the app; `<app>/<name>` is another app's). Else why not.
 */
export function agentPackageOf(spec: AgentSpec, toolPackages: readonly string[] = []): { package: AgentPackage } | { skipped: string } {
    const name = packageName(spec.id);
    if (!NAME.test(name)) return { skipped: 'a name the runner does not take' };
    if (spec.commands.some((command) => typeof command.instruction !== 'string')) return { skipped: 'written in code' };
    const tools = spec.tools ?? [];
    const notPackages = tools.filter((tool) => !tool.includes('/') && !toolPackages.includes(tool));
    if (notPackages.length) return { skipped: `uses tools that are not packages: ${notPackages.join(', ')}` };
    if (tools.length > MAX_AGENT_TOOLS) return { skipped: `uses more than ${MAX_AGENT_TOOLS} tools` };
    if (spec.memory && spec.memory !== 'none') return { skipped: 'uses the memory' };
    const effort = spec.defaults?.effort;
    return {
        package: defineAgentPackage({
            name,
            version: packageVersion(spec.version),
            label: spec.label,
            description: spec.description?.trim() || spec.label,
            defaults: {
                ...(effort ? { effort } : {}),
                ...(typeof spec.defaults?.threshold === 'number' ? { threshold: spec.defaults.threshold } : {}),
            },
            commands: spec.commands.map((command) => ({
                name: command.name.toLowerCase().replace(/[^a-z0-9_-]+/g, '_'),
                summary: command.summary || command.name,
                instruction: command.instruction!,
                inputSchema: command.inputSchema,
                // The runner reads its own envelope (`confidence` for the threshold, `result` for the answer): an envelope
                // of the app with other names stays of its registry, the package answers in the one of the runner.
                outputSchema: envelopeOf({ outputSchema: command.outputSchema }),
            })),
            ...(tools.length ? { execution: 'harness' as const, tools: [...tools] } : {}),
        }),
    };
}

/** The files of a package: `agentico.json` (as the runner reads it) and the rest. */
export function packageFiles(pkg: AppPackage): Array<{ path: string; data: string | Uint8Array }> {
    if (pkg.kind === 'tool') {
        const { files, kind, ...rest } = pkg;
        const manifest = { kind, ...rest, network: rest.network ?? [], config: rest.config ?? [], timeoutSeconds: rest.timeoutSeconds ?? 60 };
        return [{ path: 'agentico.json', data: JSON.stringify(manifest, null, 2) }, ...Object.entries(files).map(([path, data]) => ({ path, data }))];
    }
    // CR-078: the manifest alone: the code is the runner's.
    if (isGitHubIssues(pkg)) {
        const { kind, type, name, version, label, description, workflowId, agents, triggers, rules, tenant } = pkg;
        const manifest = { kind, type, name, version, label, description, ...(tenant ? { tenant } : {}), workflowId, agents, ...(triggers ? { triggers: triggers.map(({ description: _description, ...trigger }) => trigger) } : {}), ...(rules ? { rules } : {}) };
        return [{ path: 'agentico.json', data: JSON.stringify(manifest, null, 2) }];
    }
    if (pkg.kind === 'workflow') {
        const { files, kind, ...rest } = pkg;
        const manifest = {
            kind, ...rest, routing: rest.routing ?? [], rules: rest.rules ?? {}, tools: rest.tools ?? [],
            network: rest.network ?? [], config: rest.config ?? [], timeoutSeconds: rest.timeoutSeconds ?? 60,
            triggers: rest.triggers.map(({ description: _description, ...trigger }) => trigger),
        };
        return [{ path: 'agentico.json', data: JSON.stringify(manifest, null, 2) }, ...Object.entries(files).map(([path, data]) => ({ path, data }))];
    }
    const commands = pkg.commands.map(({ instruction, ...command }) => ({ ...command, instruction: `prompts/${command.name}.md` }));
    // CR-084: an agent of the sessions is no agent of the chats either.
    const manifest = { kind: 'agent', name: pkg.name, version: pkg.version, label: pkg.label, description: pkg.description, execution: pkg.execution ?? 'model', defaults: pkg.defaults ?? {}, commands, tools: pkg.tools ?? [], ...(pkg.chat === false || pkg.session ? { chat: false } : {}) };
    return [
        { path: 'agentico.json', data: JSON.stringify(manifest, null, 2) },
        ...pkg.commands.map((command) => ({ path: `prompts/${command.name}.md`, data: command.instruction })),
        ...Object.entries(pkg.skills ?? {}).flatMap(([skill, given]) => (typeof given === 'string'
            ? [{ path: `skills/${skill}/SKILL.md`, data: given }]
            : Object.entries(given).map(([path, data]) => ({ path: `skills/${skill}/${path}`, data })))),
        ...Object.entries(pkg.skillsFiles ?? {}).map(([path, data]) => ({ path: `skills/${path}`, data })),
    ];
}

/** What is wrong with a package of the app before it goes (the runner says the rest). */
export function checkPackage(pkg: AppPackage): string[] {
    const problems: string[] = [];
    if (!NAME.test(pkg.name)) problems.push(`${pkg.name}: name a-z, 0-9, _ and -, starting with a letter`);
    if (!SEMVER.test(pkg.version)) problems.push(`${pkg.name}: version 1.2.3`);
    // CR-093: the group of its identity; `runner` is the runner's own.
    if (pkg.group !== undefined && (!GROUP.test(pkg.group) || pkg.group === 'runner')) problems.push(`${pkg.name}: group a-z, 0-9 and -, not runner`);
    for (const before of pkg.formerly ?? []) if (!FULL_NAME.test(before)) problems.push(`${pkg.name}: formerly ${before}: <group>/<name>`);
    if (pkg.kind === 'tool') {
        if (!pkg.command.length) problems.push(`${pkg.name}: command`);
        if (!['node24', 'python3'].includes(pkg.runtime)) problems.push(`${pkg.name}: runtime node24 or python3`);
        problems.push(...checkToolFields(pkg).map((problem) => `${pkg.name}: ${problem}`));
    } else if (isGitHubIssues(pkg)) {
        problems.push(...checkGitHubIssues(pkg));
    } else if (pkg.kind === 'workflow') {
        problems.push(...checkWorkflow(pkg));
    } else {
        if (!pkg.commands.length) problems.push(`${pkg.name}: at least one command`);
        const tools = pkg.tools ?? [];
        // CR-056: as the runner says it — tools for an agent `harness` only, 20 at most.
        if (tools.length && pkg.execution !== 'harness') problems.push(`${pkg.name}: an agent with tools is execution "harness"`);
        if (tools.length > MAX_AGENT_TOOLS) problems.push(`${pkg.name}: ${MAX_AGENT_TOOLS} tools at most`);
        for (const tool of tools) if (!/^([a-z0-9][a-z0-9-]{0,62}\/)?[a-z][a-z0-9_-]{0,62}$/.test(tool)) problems.push(`${pkg.name}: tool ${tool}: <name> or <app>/<name>`);
        for (const [skill, given] of Object.entries(pkg.skills ?? {})) {
            if (!NAME.test(skill)) problems.push(`${pkg.name}: skill ${skill}: a-z, 0-9, _ and -`);
            // CR-084: the folder of a skill: SKILL.md in it, its paths plain.
            if (typeof given !== 'string') {
                if (!('SKILL.md' in given)) problems.push(`${pkg.name}: skill ${skill}: SKILL.md`);
                for (const path of Object.keys(given)) if (!skillPathOk(path)) problems.push(`${pkg.name}: skill ${skill}: ${path.slice(0, 120)}: a relative path, its parts A-Z a-z 0-9 . _ @ + -`);
            }
        }
        for (const path of Object.keys(pkg.skillsFiles ?? {})) {
            const top = path.split('/')[0]!;
            if (!skillPathOk(path)) problems.push(`${pkg.name}: skills file ${path.slice(0, 120)}: a relative path, its parts A-Z a-z 0-9 . _ @ + -`);
            else if (pkg.skills && top in pkg.skills) problems.push(`${pkg.name}: skills file ${path}: inside the skill ${top}`);
        }
        // CR-084: an agent of the sessions works in a chat of the runner, with its tools and skills.
        if (pkg.session) {
            if (pkg.execution !== 'harness') problems.push(`${pkg.name}: an agent of the sessions is execution "harness"`);
            if (pkg.chat === false) problems.push(`${pkg.name}: session or chat: false, not both`);
        }
        const files = packageFiles(pkg);
        if (files.length > PACKAGE_MAX_FILES) problems.push(`${pkg.name}: ${PACKAGE_MAX_FILES} files at most (${files.length})`);
    }
    return problems;
}

/** CR-095: the permissions of a GitHub token, as the runner reads them. */
const GITHUB_PERMISSION = /^[a-z][a-z_]{0,49}$/;

/** CR-095: the fields of runner 2.24 of a tool, checked as the runner does, with its words. */
function checkToolFields(pkg: ToolPackage): string[] {
    const problems: string[] = [];
    if (pkg.approval !== undefined) {
        if (pkg.approval !== 'person') problems.push('approval must be "person"');
        else if (pkg.effect !== 'write') problems.push('approval is for a tool that writes (effect "write")');
    }
    const connections = pkg.connections;
    if (connections !== undefined) {
        if (!Array.isArray(connections) || !connections.length || !connections.every((item) => (TOOL_CONNECTIONS as readonly string[]).includes(item)) || new Set(connections).size !== connections.length) {
            problems.push(`connections must be a list of ${TOOL_CONNECTIONS.join(', ')}`);
        } else if (!pkg.network?.length) problems.push('a tool with connections needs network (the hosts it reaches)');
    }
    const github = pkg.github;
    if (github !== undefined) {
        const entries = github && typeof github === 'object' && !Array.isArray(github) ? Object.entries(github) : [];
        if (!entries.length || entries.length > 30 || !entries.every(([name, level]) => GITHUB_PERMISSION.test(name) && (level === 'read' || level === 'write'))) problems.push('github must name its permissions, each "read" or "write"');
    }
    const withGitHub = Array.isArray(connections) && connections.includes('github');
    if (withGitHub && github === undefined) problems.push('a tool with the connection github needs github (the permissions of its token)');
    if (github !== undefined && !withGitHub) problems.push('github is for a tool with the connection github');
    if (pkg.project !== undefined && pkg.project !== true) problems.push('project must be true');
    if (pkg.display !== undefined && pkg.display !== 'card') problems.push('display must be "card"');
    return problems;
}

const PACKAGE_REF = /^([a-z0-9][a-z0-9-]{0,62}\/)?[a-z][a-z0-9_-]{0,62}$/;
const CRON_FIELD = /^(\*|\d{1,2}(-\d{1,2})?)(\/\d{1,2})?(,(\*|\d{1,2}(-\d{1,2})?)(\/\d{1,2})?)*$/;

/** The values of each field of a cron: minute, hour, day of the month, month, day of the week (0 and 7 are Sunday). */
const CRON_RANGES: Array<[number, number]> = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];

/** CR-057: a cron of five fields, each value within its range (as the runner takes it). */
export const isCron = (value: string) => {
    const parts = value.trim().split(/\s+/);
    return parts.length === 5 && parts.every((part, index) => {
        if (!CRON_FIELD.test(part)) return false;
        const [low, high] = CRON_RANGES[index];
        return part.split(',').every((item) => {
            const [range, step] = item.split('/');
            if (step !== undefined && Number(step) < 1) return false;
            return range === '*' || range.split('-').every((bound) => Number(bound) >= low && Number(bound) <= high);
        });
    });
};

/** CR-078: what is wrong with a workflow on GitHub issues, as the runner 2.19 would say it. */
function checkGitHubIssues(pkg: GitHubIssuesPackage): string[] {
    const problems: string[] = [];
    const at = (text: string) => problems.push(`${pkg.name}: ${text}`);
    if (!pkg.label?.trim()) at('label');
    if (typeof pkg.workflowId !== 'string' || !NAME.test(pkg.workflowId)) at('workflowId: a-z, 0-9, _ and -, starting with a letter');
    if (!Array.isArray(pkg.agents) || !pkg.agents.length || pkg.agents.length > 30) at('agents: 1 to 30');
    const agents = new Set<string>();
    for (const agent of pkg.agents ?? []) {
        if (!/^[a-z0-9][a-z0-9_.-]{0,62}$/.test(agent.id ?? '') || !agent.name?.trim() || agent.name.length > 120 || agents.has(agent.id)) at(`agent ${agent.id}: { id, name }, once`);
        agents.add(agent.id);
    }
    if ((pkg.triggers?.length ?? 0) > 10) at('triggers: 10 at most');
    const ids = new Set<string>([GITHUB_ISSUES_WEBHOOK]);
    for (const trigger of pkg.triggers ?? []) {
        if (!/^[a-z][a-z0-9_-]{0,39}$/.test(trigger.id) || ids.has(trigger.id)) at(`trigger ${trigger.id}: a name, once (${GITHUB_ISSUES_WEBHOOK} is the runner's)`);
        ids.add(trigger.id);
        if (trigger.type !== 'schedule' && trigger.type !== 'run') at(`trigger ${(trigger as { id: string }).id}: schedule or run`);
        if (trigger.type === 'schedule' && !isCron(trigger.cron)) at(`trigger ${trigger.id}: cron of 5 fields`);
    }
    for (const [rule, value] of Object.entries(pkg.rules ?? {})) {
        const bounds = GITHUB_ISSUES_RULES[rule];
        if (!bounds) at(`rules.${rule}: not a rule of a workflow ${GITHUB_ISSUES}`);
        else if (typeof value !== 'number' || !Number.isInteger(value) || value < bounds[0] || value > bounds[1]) at(`rules.${rule}: ${bounds[0]} to ${bounds[1]}`);
    }
    if ((pkg.rules?.runMinutes ?? 60) > (pkg.rules?.claimMinutes ?? 90)) at('rules.runMinutes must not be over rules.claimMinutes');
    return problems;
}

/** CR-057: what is wrong with a workflow, as the runner would say it. */
function checkWorkflow(pkg: WorkflowPackage): string[] {
    const problems: string[] = [];
    const at = (text: string) => problems.push(`${pkg.name}: ${text}`);
    if (!['node24', 'python3'].includes(pkg.runtime)) at('runtime node24 or python3');
    if (!pkg.label?.trim()) at('label');
    if (!pkg.hooks?.select?.length) at('hooks.select');
    if (!pkg.agents?.length || pkg.agents.length > 20) at('agents: 1 to 20');
    for (const ref of [...(pkg.agents ?? []), ...(pkg.tools ?? [])]) if (!PACKAGE_REF.test(ref)) at(`${ref}: <name> or <app>/<name>`);
    if (!pkg.triggers?.length || pkg.triggers.length > 10) at('triggers: 1 to 10');
    const ids = new Set<string>();
    for (const trigger of pkg.triggers ?? []) {
        if (!/^[a-z][a-z0-9_-]{0,39}$/.test(trigger.id) || ids.has(trigger.id)) at(`trigger ${trigger.id}: a name, once`);
        ids.add(trigger.id);
        if (trigger.type === 'webhook' && !pkg.hooks?.verify?.length) at(`trigger ${trigger.id}: a webhook needs hooks.verify`);
        if (trigger.type === 'schedule' && !isCron(trigger.cron)) at(`trigger ${trigger.id}: cron of 5 fields`);
    }
    const knows = (agent: string) => pkg.agents.some((item) => item === agent || item.endsWith(`/${agent}`) || agent.endsWith(`/${item}`));
    for (const route of pkg.routing ?? []) if (!knows(route.agent)) at(`routing ${route.state}: ${route.agent} is not one of agents`);
    if (pkg.rules?.chain && !pkg.handoff) at('rules.chain needs handoff');
    // CR-059: as the runner 2.10 says it.
    if (pkg.hooks?.prepare !== undefined && (!pkg.hooks.prepare.length || pkg.hooks.prepare.length > 20 || pkg.hooks.prepare.some((part) => !part.trim()))) at('hooks.prepare: a command of 1 to 20 words');
    const whole = (value: number | undefined, min: number, max: number, where: string) => {
        if (value !== undefined && (!Number.isInteger(value) || value < min || value > max)) at(`rules.${where}: ${min} to ${max}`);
    };
    whole(pkg.rules?.maxPerGroup, 1, 100, 'maxPerGroup');
    whole(pkg.rules?.failuresToError, 1, 20, 'failuresToError');
    whole(pkg.rules?.runMinutes, 1, 1440, 'runMinutes');
    if (pkg.rules?.runMinutes !== undefined && pkg.rules.runMinutes > (pkg.rules.claimMinutes ?? 60)) at('rules.runMinutes must not be over rules.claimMinutes');
    return problems;
}

// ── The catalog of the pages ────────────────────────────────────────────────────────────────────────────────

/** A package as the pages Sub agents and Tools show it. */
export interface PackageView {
    kind: PackageKind;
    /** `<group>/<name>` (CR-093: its identity; before, `<app>/<name>`). */
    name: string;
    /** The app it is of for who looks (the runner says it: this app when it uses it). */
    owner: string;
    /** CR-093 (runner 2.23): the apps that installed it on the runner, each with its version. */
    installedBy?: Array<{ app: string; version: string }>;
    /** Of this app. */
    own: boolean;
    version: string;
    label: string;
    description: string;
    status: 'ready' | 'broken' | 'not-registered';
    problem?: string;
    /** For the organization of who looks. */
    active: boolean;
    /** Tool: what it does outside; agent: false (its output is applied by the app). */
    writes: boolean;
    /** CR-056: an agent `harness` (it works with its tools on the runner). */
    execution?: 'model' | 'harness';
    /** CR-060: an agent of a workflow only: no chat offers it. */
    chat?: false;
    /** CR-084: an agent of the sessions of the app (an agent chat of the runner); `chat` is false too. */
    session?: true;
    /** CR-076: what an agent recommends. */
    defaults?: { effort?: string; threshold?: number };
    /** CR-056: the tools of an agent, `<owner>/<name>`. CR-057: those a workflow needs besides its agents'. */
    tools?: string[];
    /** CR-057: the agents of a workflow, `<owner>/<name>`. */
    agents?: string[];
    /** CR-057: the triggers of a workflow, as its manifest says them. */
    triggers?: WorkflowTrigger[];
    /** CR-059: the workflow prepares the container of its agents (`hooks.prepare`): a repository, variables. */
    prepares?: boolean;
    /**
     * CR-059: its rules of groups, failures and time, when it has them. CR-079: of a workflow on GitHub issues also its
     * rules of process: the changes open at once per repository, the failed turns before an issue goes to a person.
     */
    workflowRules?: { maxPerGroup?: number; failuresToError?: number; runMinutes?: number; maxChanges?: number; failuresToBlock?: number };
    runtime?: ToolRuntime;
    commands?: Array<{ name: string; summary: string; inputSchema: AgentSchema; outputSchema: AgentSchema }>;
    inputSchema?: AgentSchema;
    outputSchema?: AgentSchema;
    config?: Array<ToolConfigField & { given?: boolean }>;
    /** A tool in Python of an app without a runner cannot run. */
    needsRunner?: boolean;
    /** CR-077: the version the app has of one of its own, when the runner has another (its archive differs). */
    latest?: string;
    /** CR-075: somebody took it off the runner of the organization (`not-registered` there until it is installed again). */
    uninstalled?: boolean;
    /** CR-078: a workflow whose code is the runner's (`github-issues`). */
    type?: typeof GITHUB_ISSUES;
}

/** CR-057: a workflow switched on, for its organization: its triggers there, its applies waiting, its last runs. */
export interface WorkflowState {
    name: string;
    active: boolean;
    /** The admin of the organization changes it (its times, its addresses, a run by hand). */
    editable: boolean;
    triggers: Array<{ id: string; type: WorkflowTrigger['type']; enabled: boolean; url?: string; path?: string; cron?: string; default?: string; timezone?: string }>;
    pendingApplies: Array<{ runId: string; key: string; agent: string }>;
    /** CR-059: `failures` of a run that failed: its object's failures in a row, and how many before `onError`. */
    runs: Array<{ runId: string; status: string; agent: string; trigger?: string; object?: string; step?: number; at: string; endedAt?: string; failures?: { count: number; of: number } }>;
    runner: { id: string; name: string } | null;
    /** The runner runs workflows (2.9). */
    capable: boolean;
    /** #44 (runner 2.15): the rules the organization may change, as they hold for it; absent before 2.15. */
    rules?: WorkflowRulesState;
    /**
     * CR-078 (runner 2.19): a workflow on GitHub issues: its repositories that name a version of the contract the runner
     * does not know (they wait for an update of their package), and the versions it knows.
     */
    githubIssues?: { repositoriesToUpdate: string[]; contracts: number[] };
}

/** CR-078: a connection of the organization on its runner, as Agentico shows it: which fields are given, never the values. */
export interface GitHubIssuesConnection {
    name: 'github' | 'memory';
    fields: Array<{ name: string; label?: string; secret: boolean; required: boolean; given: boolean }>;
    missing: string[];
    complete: boolean;
}

/** CR-078: the steps of the move of an organization from the engine of before to its workflows on GitHub issues. */
export const MIGRATION_STEPS = ['prepare', 'stop', 'webhook', 'start', 'reconcile', 'remove'] as const;
export type MigrationStep = typeof MIGRATION_STEPS[number];

/** CR-078: the move of an organization, as it went (the page reads it again while it runs). */
export interface GitHubIssuesMigration {
    status: 'running' | 'done' | 'failed';
    steps: Array<{ step: MigrationStep; status: 'pending' | 'running' | 'done' | 'failed' | 'skipped'; detail?: string; at?: string }>;
    startedAt: string;
    endedAt?: string;
    by?: string;
}

/**
 * CR-078: the workflows on GitHub issues of an organization, for its admin: the connections of its runner (GitHub App,
 * memory), the one address its GitHub App calls, the events no workflow on took, and the move from the engine of before.
 */
export interface GitHubIssuesState {
    /** `no-runner`: no runner for the background work; `too-old`: a runner before 2.19. */
    reach: 'ok' | 'no-runner' | 'too-old' | 'unreachable';
    runner?: { id: string; name: string };
    connections?: { github: GitHubIssuesConnection; memory: GitHubIssuesConnection };
    /** The address of the webhook of its GitHub App (none until made). */
    webhook?: { path: string; url?: string } | null;
    /** The events that came there and no workflow on took: its repository's workflow off or not installed, or a contract not known. */
    events?: { unrouted: number; contract: number; last?: { repository: string; reason: 'unrouted' | 'contract'; at: string } };
    /**
     * CR-079: its repositories that name a version of the contract the runner does not know now (its last round): the
     * warning of the contract names them, and goes once they are put right. Absent when the runner could not say.
     */
    repositoriesToUpdate?: string[];
    /**
     * CR-083: the count of the events nobody took that the organization has seen, and when: the warning shows only those
     * beyond it (all of them, once the runner counts from zero again).
     */
    eventsSeen?: { unrouted: number; at: string };
    /** Its workflows still run by the engine of before: the move takes them to their own packages. */
    toMove: Array<{ id: string; name: string }>;
    /** Whether it has workflows on GitHub issues that run in their own packages already. */
    moved: boolean;
    migration?: GitHubIssuesMigration;
}

/** #44: a rule of a workflow the organization may change (instead of the manifest's). */
export type WorkflowRuleName = 'runMinutes' | 'failuresToError' | 'maxPerGroup';

/**
 * #44 (runner 2.15): the rules of a workflow for the organization: how long a run may last (minutes; null: no limit), the
 * failed runs in a row before the error, the runs at once in a group (null: no limit); where each comes from; the
 * manifest's; `claimMinutes`, the most `runMinutes` may be.
 */
export interface WorkflowRulesState {
    runMinutes: number | null;
    failuresToError: number;
    maxPerGroup: number | null;
    source: Record<WorkflowRuleName, 'tenant' | 'manifest'>;
    manifest: { runMinutes: number | null; failuresToError: number; maxPerGroup: number | null };
    claimMinutes: number;
}

/** #44: what changes: a whole number of the organization, null the manifest's again, a rule left out stays. */
export type WorkflowRulesPatch = Partial<Record<WorkflowRuleName, number | null>>;

export interface PackagesState {
    packages: PackageView[];
    /** The runner of the organization (none: the app works without one). */
    runner: { id: string; name: string } | null;
    /** The admin of the organization switches packages on and off. */
    editable: boolean;
    /** The last time the packages of the app went to the runners. */
    sync?: PackageSyncReport;
    /** CR-076: the workflows the app makes its engines run for the organization (absent: the app declares none). */
    workflows?: AppWorkflowView[];
}

export interface PackageSyncReport {
    at: string;
    runner: string;
    created: string[];
    replaced: string[];
    unchanged: string[];
    removed: string[];
    refused: Array<{ name: string; problems: string[] }>;
    skipped: Array<{ name: string; reason: string }>;
    /** CR-075: left out of the runner, as whoever administers it chose. */
    uninstalled?: string[];
    /** CR-093 (runner 2.23): kept as they are, another app installed a newer version (`problems`: which, by whom). */
    newer?: Array<{ name: string; problems: string[] }>;
    error?: string;
}

/** The name of a tool made readable: `read_sitemap` → "Read sitemap" (its app, `cms/…`, left out). */
export function toolLabel(name: string): string {
    const words = name.slice(name.lastIndexOf('/') + 1).replace(/[_-]+/g, ' ').trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
}

/** CR-093: the group of a name `<group>/<name>`. */
export const groupOf = (name: string) => name.slice(0, Math.max(0, name.indexOf('/')));
/** CR-093: a name as the runner has it: one with a group as it is, one alone of the app (`<app>/<name>`). */
export const nameIn = (app: string, name: string) => (name.includes('/') ? name : `${app}/${name}`);
/** CR-093: the identity of a package of the app on the runner: `<group>/<name>`, or `<app>/<name>` without a group. */
export const identityOf = (app: string, pkg: Pick<AppPackage, 'name' | 'group'>) => `${pkg.group ?? app}/${pkg.name}`;

/** The key of a package in the choices of an organization. */
export const activationKey = (kind: PackageKind, name: string) => `${kind}:${name}`;

/**
 * Whether a package is active for an organization: its choice when it made one, else on for the agents and tools of
 * the app and off for those of the others. A workflow starts by itself: it is on only once switched on (a workflow of
 * the app on by default would be given to the runner before its configuration, and the runner refuses the whole list).
 */
export function isActive(kind: PackageKind, name: string, app: string | ((name: string) => boolean), choices: Record<string, boolean>): boolean {
    const chosen = choices[activationKey(kind, name)];
    if (typeof chosen === 'boolean') return chosen;
    // CR-093: whether it is of the app, as the app says it (its identities have a group of their own).
    const own = typeof app === 'string' ? name.startsWith(`${app}/`) : app(name);
    return kind !== 'workflow' && own;
}

/**
 * CR-079: what switching a workflow on brings with it, as the server confirms it (`needs-confirmation` of `setActive`):
 * the container of its agents it prepares (a declared exception), and its agents and tools that are off (by name; one
 * not in the catalog counts as off, as there). The agent of the runner is always there. Nothing for a workflow already
 * on, nor for another kind: an agent or a tool is switched on without a confirmation.
 */
export function switchOnEffects(pkg: PackageView, packages: readonly PackageView[]): { prepares: boolean; switchOn: string[] } {
    const current = packages.find((item) => item.kind === pkg.kind && item.name === pkg.name) ?? pkg;
    if (pkg.kind !== 'workflow' || current.active) return { prepares: false, switchOn: [] };
    const find = (kind: PackageKind, name: string) => packages.find((item) => item.kind === kind && item.name === name);
    const agents = (current.agents ?? []).filter((agent) => !agent.startsWith('runner/'));
    const tools = [...new Set([...(current.tools ?? []), ...agents.flatMap((agent) => find('agent', agent)?.tools ?? [])])];
    const off = [
        ...agents.filter((agent) => !find('agent', agent)?.active).map((agent) => find('agent', agent)?.label ?? agent),
        ...tools.filter((tool) => !find('tool', tool)?.active).map((tool) => find('tool', tool)?.label ?? toolLabel(tool)),
    ];
    return { prepares: Boolean(current.prepares), switchOn: off };
}
