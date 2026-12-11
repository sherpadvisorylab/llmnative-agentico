// CR-054: the packages of an app on the runner (runner 2.7, phase A1 of the runner by packages). An app declares its
// agents and tools with the interfaces of Agentico; Agentico makes of each a package (`agentico.json` and its files)
// and brings it to the runner, where every organization switches on those it wants. A package knows nothing of the
// data of an app: it gets them in its input, and its output is what the app applies.
//
// TypeScript only: the archive and its digest are made on the server (server/packing.ts).
import type { AgentSpec, AgentSpecCommand } from './agentSpec';
import { DEFAULT_ENVELOPE } from './agentSpec';
import type { AgentSchema } from './agentSchema';

export type PackageKind = 'agent' | 'tool';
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
    /** `[a-z][a-z0-9_-]*`: the runner names it `<app>/<name>`. */
    name: string;
    version: string;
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
    /** Its files besides the manifest (the bundle the build of the app made), by path. */
    files: Record<string, string | Uint8Array>;
}

/**
 * An agent as a package: the part that reasons (instructions, input and output). `model` (default): one answer of the
 * model of the organization. CR-056 (runner 2.8): `harness`, it works with its tools (and skills) in Claude Code or
 * opencode on the runner.
 */
export interface AgentPackage {
    kind: 'agent';
    name: string;
    version: string;
    label: string;
    description: string;
    defaults?: { effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max'; threshold?: number };
    commands: Array<{ name: string; summary: string; instruction: string; inputSchema: AgentSchema; outputSchema: AgentSchema }>;
    /** CR-056: default `model`; `harness` for an agent with tools. */
    execution?: 'model' | 'harness';
    /** CR-056: the tool packages it uses: `<name>` of the app, or `<app>/<name>` of another (20 at most). */
    tools?: string[];
    /** CR-056: its skills, by name: the text of `skills/<name>/SKILL.md`. */
    skills?: Record<string, string>;
}

/** CR-056: the tools an agent of the runner may use at most. */
export const MAX_AGENT_TOOLS = 20;

export type AppPackage = ToolPackage | AgentPackage;

const NAME = /^[a-z][a-z0-9_-]{0,62}$/;
const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

/** Declares a tool of the app as a package (checked when Agentico starts, as the tools of CR-049). */
export function defineToolPackage(tool: Omit<ToolPackage, 'kind'>): ToolPackage {
    return { kind: 'tool', ...tool };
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
                outputSchema: envelopeOf(command),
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
    const commands = pkg.commands.map(({ instruction, ...command }) => ({ ...command, instruction: `prompts/${command.name}.md` }));
    const manifest = { kind: 'agent', name: pkg.name, version: pkg.version, label: pkg.label, description: pkg.description, execution: pkg.execution ?? 'model', defaults: pkg.defaults ?? {}, commands, tools: pkg.tools ?? [] };
    return [
        { path: 'agentico.json', data: JSON.stringify(manifest, null, 2) },
        ...pkg.commands.map((command) => ({ path: `prompts/${command.name}.md`, data: command.instruction })),
        ...Object.entries(pkg.skills ?? {}).map(([skill, text]) => ({ path: `skills/${skill}/SKILL.md`, data: text })),
    ];
}

/** What is wrong with a package of the app before it goes (the runner says the rest). */
export function checkPackage(pkg: AppPackage): string[] {
    const problems: string[] = [];
    if (!NAME.test(pkg.name)) problems.push(`${pkg.name}: name a-z, 0-9, _ and -, starting with a letter`);
    if (!SEMVER.test(pkg.version)) problems.push(`${pkg.name}: version 1.2.3`);
    if (pkg.kind === 'tool') {
        if (!pkg.command.length) problems.push(`${pkg.name}: command`);
        if (!['node24', 'python3'].includes(pkg.runtime)) problems.push(`${pkg.name}: runtime node24 or python3`);
    } else {
        if (!pkg.commands.length) problems.push(`${pkg.name}: at least one command`);
        const tools = pkg.tools ?? [];
        // CR-056: as the runner says it — tools for an agent `harness` only, 20 at most.
        if (tools.length && pkg.execution !== 'harness') problems.push(`${pkg.name}: an agent with tools is execution "harness"`);
        if (tools.length > MAX_AGENT_TOOLS) problems.push(`${pkg.name}: ${MAX_AGENT_TOOLS} tools at most`);
        for (const tool of tools) if (!/^([a-z0-9][a-z0-9-]{0,62}\/)?[a-z][a-z0-9_-]{0,62}$/.test(tool)) problems.push(`${pkg.name}: tool ${tool}: <name> or <app>/<name>`);
        for (const skill of Object.keys(pkg.skills ?? {})) if (!NAME.test(skill)) problems.push(`${pkg.name}: skill ${skill}: a-z, 0-9, _ and -`);
    }
    return problems;
}

// ── The catalog of the pages ────────────────────────────────────────────────────────────────────────────────

/** A package as the pages Sub agents and Tools show it. */
export interface PackageView {
    kind: PackageKind;
    /** `<owner>/<name>`. */
    name: string;
    owner: string;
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
    /** CR-056: the tools of an agent, `<owner>/<name>`. */
    tools?: string[];
    runtime?: ToolRuntime;
    commands?: Array<{ name: string; summary: string; inputSchema: AgentSchema; outputSchema: AgentSchema }>;
    inputSchema?: AgentSchema;
    outputSchema?: AgentSchema;
    config?: Array<ToolConfigField & { given?: boolean }>;
    /** A tool in Python of an app without a runner cannot run. */
    needsRunner?: boolean;
}

export interface PackagesState {
    packages: PackageView[];
    /** The runner of the organization (none: the app works without one). */
    runner: { id: string; name: string } | null;
    /** The admin of the organization switches packages on and off. */
    editable: boolean;
    /** The last time the packages of the app went to the runners. */
    sync?: PackageSyncReport;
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
    error?: string;
}

/** The key of a package in the choices of an organization. */
export const activationKey = (kind: PackageKind, name: string) => `${kind}:${name}`;

/**
 * Whether a package is active for an organization: its choice when it made one, else on for the packages of the app
 * and off for those of the others.
 */
export function isActive(kind: PackageKind, name: string, app: string, choices: Record<string, boolean>): boolean {
    const chosen = choices[activationKey(kind, name)];
    return typeof chosen === 'boolean' ? chosen : name.startsWith(`${app}/`);
}
