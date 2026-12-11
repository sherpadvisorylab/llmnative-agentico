// CR-053: the MCP endpoint of an app (§6.6.2) — one for all its organizations, JSON-RPC over HTTP (the Streamable HTTP
// transport, answering with JSON, no stream). It exposes the agents of the registry (one MCP tool per command,
// `<agent>__<command>`) and the tools of the app on the server, each to who may see it: a key (`Authorization: Bearer
// agx_…`) opens its own set, without a key the public access its readers. The calls reach the code of the app; what
// writes never runs at once: it waits in the queue To review, and runs when a person approves it.
import { agentSchemaError, type AgentSchema } from '../domain/agentSchema';
import type { AgentRun, AgentRunRequest } from '../domain/agentRun';
import type { AgentSpec } from '../domain/agentSpec';
import type { McpAccessItems, McpCatalog, McpKeyView } from '../domain/mcpAccess';
import type { AgentActivityLog } from './activity';
import type { AgentRegistry, AgentViewer } from './agentRegistry';
import type { AgentRunner, AgentServerTool } from './agents';
import type { McpAccess } from './mcpAccess';
import type { PackageView } from '../domain/runnerPackages';

/** The versions of the protocol this endpoint speaks; the newest is offered when the client asks another. */
export const MCP_PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
/** Between the agent and its command in the name of an MCP tool. */
export const MCP_COMMAND_SEPARATOR = '__';

type JsonRpcId = string | number | null;
type JsonRpcRequest = { jsonrpc?: unknown; id?: JsonRpcId; method?: unknown; params?: unknown };

const PARSE_ERROR = -32700;
const INVALID_REQUEST = -32600;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), 'cache-control': 'no-store', ...headers } });
const result = (id: JsonRpcId, value: unknown) => ({ jsonrpc: '2.0', id, result: value });
const failure = (id: JsonRpcId, code: number, message: string) => ({ jsonrpc: '2.0', id, error: { code, message } });

/** Whether an agent writes: on the working memory, or with a tool that writes. */
export function agentWrites(spec: AgentSpec, tools: readonly AgentServerTool[]): boolean {
    return spec.memory === 'write' || (spec.tools ?? []).some((name) => tools.find((tool) => tool.name === name)?.effect === 'write');
}

/** Who calls: a key, or anyone (the public access). */
type Caller = { key: McpKeyView } | { public: true };

/** CR-054: a package of another app on the runner, as MCP names it: `<owner>.<name>` (MCP takes no `/`). */
export const mcpPackageId = (name: string) => name.replace('/', '.');

/**
 * CR-054: the packages of other apps on the runners of the app. `catalog` without an organization: those on any of its
 * runners (the page MCP chooses among them); with one: those active for it. They run on its runner.
 */
export interface McpRemotePackages {
    catalog(organization?: string): Promise<PackageView[]>;
    run(organization: string, kind: 'agent' | 'tool', name: string, request: AgentRunRequest): Promise<AgentRun>;
}

export function createMcpEndpoint(deps: {
    app: string;
    version: string;
    access: McpAccess;
    registry: AgentRegistry | null;
    runner: AgentRunner | null;
    activity: AgentActivityLog | null;
    tools: readonly AgentServerTool[];
    remote?: McpRemotePackages;
    now: () => Date;
    log: (event: string, details?: Record<string, unknown>) => void;
}) {
    const { app, access, registry, runner, activity, tools, now, log } = deps;

    /** CR-054: the packages of other apps the caller may reach (only readers: a tool that writes waits for phase R2). */
    async function remoteOf(organization?: string): Promise<PackageView[]> {
        if (!deps.remote) return [];
        const found = await deps.remote.catalog(organization).catch(() => []);
        return found.filter((item) => !item.own && item.status === 'ready' && !item.writes && (!organization || item.active));
    }

    /** The agents (app ones, and those of the organization of `viewer`) and the tools on the server. */
    async function catalog(viewer: AgentViewer = {}): Promise<McpCatalog & { specs: AgentSpec[]; remote: PackageView[] }> {
        const specs = registry ? (await registry.list(viewer)).map((entry) => entry.spec) : [];
        const remote = await remoteOf(viewer.organization);
        return {
            specs,
            remote,
            subagents: [
                ...specs.map((spec) => ({ id: spec.id, label: spec.label, writes: agentWrites(spec, tools) })),
                ...remote.filter((item) => item.kind === 'agent').map((item) => ({ id: mcpPackageId(item.name), label: `${item.label} · ${item.owner}`, writes: false })),
            ],
            tools: [
                ...tools.map((tool) => ({ id: tool.name, label: tool.name, writes: tool.effect === 'write' })),
                ...remote.filter((item) => item.kind === 'tool').map((item) => ({ id: mcpPackageId(item.name), label: `${item.label} · ${item.owner}`, writes: false })),
            ],
        };
    }

    /** What the caller may see and call; without a key, never one that writes. */
    async function openFor(caller: Caller): Promise<{ items: McpAccessItems; viewer: AgentViewer; specs: AgentSpec[]; remote: PackageView[]; catalog: McpCatalog }> {
        const viewer: AgentViewer = 'key' in caller && caller.key.organization ? { organization: caller.key.organization } : {};
        const found = await catalog(viewer);
        // A package of another app runs on the runner of an organization: a key without one never reaches it.
        const remote = viewer.organization ? found.remote : [];
        if ('key' in caller) return { items: { subagents: caller.key.subagents, tools: caller.key.tools }, viewer, specs: found.specs, remote, catalog: found };
        const { public: open } = await access.get(app);
        const readers = (list: McpCatalog['tools'], ids: string[]) => (open.enabled ? ids.filter((id) => list.some((item) => item.id === id && !item.writes)) : []);
        return { items: { subagents: readers(found.subagents, open.subagents), tools: readers(found.tools, open.tools) }, viewer, specs: found.specs, remote: [], catalog: found };
    }

    async function list(caller: Caller) {
        const { items, specs, remote } = await openFor(caller);
        const listed: Array<Record<string, unknown>> = [];
        for (const spec of specs) {
            if (!items.subagents.includes(spec.id)) continue;
            const writes = agentWrites(spec, tools);
            for (const command of spec.commands) {
                listed.push({
                    name: `${spec.id}${MCP_COMMAND_SEPARATOR}${command.name}`,
                    title: `${spec.label} · ${command.name}`,
                    description: [spec.description, command.summary].filter(Boolean).join(' — '),
                    inputSchema: objectSchema(command.inputSchema),
                    annotations: { readOnlyHint: !writes },
                });
            }
        }
        for (const tool of tools) {
            if (!items.tools.includes(tool.name)) continue;
            listed.push({
                name: tool.name,
                description: tool.description,
                inputSchema: objectSchema(tool.inputSchema),
                outputSchema: objectSchema(tool.outputSchema),
                annotations: { readOnlyHint: tool.effect === 'read', destructiveHint: tool.effect === 'write' },
            });
        }
        for (const item of remote) {
            const id = mcpPackageId(item.name);
            if (item.kind === 'agent' && items.subagents.includes(id)) {
                for (const command of item.commands ?? []) {
                    listed.push({
                        name: `${id}${MCP_COMMAND_SEPARATOR}${command.name}`,
                        title: `${item.label} · ${command.name}`,
                        description: [item.description, command.summary].filter(Boolean).join(' — '),
                        inputSchema: objectSchema(command.inputSchema),
                        annotations: { readOnlyHint: true },
                    });
                }
            }
            if (item.kind === 'tool' && items.tools.includes(id)) {
                listed.push({ name: id, description: item.description, inputSchema: objectSchema(item.inputSchema), outputSchema: objectSchema(item.outputSchema), annotations: { readOnlyHint: true } });
            }
        }
        return { tools: listed };
    }

    /** The result of a call as MCP gives it: the text, and the structured value. */
    const toolResult = (value: unknown, isError = false) => ({
        content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
        ...(value && typeof value === 'object' && !Array.isArray(value) ? { structuredContent: value } : {}),
        ...(isError ? { isError: true } : {}),
    });

    async function call(caller: Caller, params: Record<string, unknown>) {
        const name = typeof params.name === 'string' ? params.name : '';
        const input = params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments) ? params.arguments as Record<string, unknown> : {};
        const { items, viewer, specs, remote } = await openFor(caller);
        const who = 'key' in caller ? `mcp:${caller.key.id}` : 'mcp:public';
        const context = viewer.organization ? { organization: viewer.organization } : {};

        // CR-054: a package of another app, on the runner of the organization of the key.
        if (deps.remote && viewer.organization) {
            const cut = name.lastIndexOf(MCP_COMMAND_SEPARATOR);
            const asTool = remote.find((item) => item.kind === 'tool' && mcpPackageId(item.name) === name && items.tools.includes(name));
            const asAgent = cut > 0 ? remote.find((item) => item.kind === 'agent' && mcpPackageId(item.name) === name.slice(0, cut) && items.subagents.includes(name.slice(0, cut))) : undefined;
            const found = asTool ?? asAgent;
            if (found) {
                const command = asAgent ? name.slice(cut + MCP_COMMAND_SEPARATOR.length) : undefined;
                if (asAgent && !asAgent.commands?.some((item) => item.name === command)) return null;
                const run = await deps.remote.run(viewer.organization, found.kind as 'agent' | 'tool', found.name, { agent: found.name, ...(command ? { command } : {}), input, context, caller: { kind: 'trigger', id: who } });
                log('mcp package run', { app, package: found.name, caller: who, status: run.status });
                const { preview: _preview, attempts: _attempts, ...shown } = run;
                return toolResult(found.kind === 'tool' && run.status === 'ok' ? run.result ?? null : shown, run.status === 'error');
            }
        }

        // A tool of the app.
        const tool = tools.find((item) => item.name === name);
        if (tool && items.tools.includes(name)) {
            const wrong = agentSchemaError(tool.inputSchema, input, name);
            if (wrong) return toolResult(wrong, true);
            const request: AgentRunRequest = { agent: 'mcp', command: name, input, context, caller: { kind: 'trigger', id: who } };
            if (tool.effect === 'write') return toolResult(await holdWrite(request, name, input));
            try {
                const output = await tool.execute(input, { request });
                const out = agentSchemaError(tool.outputSchema, output, `${name} output`);
                if (out) return toolResult(out, true);
                log('mcp tool called', { app, tool: name, caller: who });
                return toolResult(output ?? null);
            } catch (error) {
                log('mcp tool failed', { app, tool: name, caller: who });
                return toolResult(String((error as Error)?.message ?? error).slice(0, 300), true);
            }
        }

        // A command of an agent: its writes are held back for a person (a trigger's rule).
        const cut = name.lastIndexOf(MCP_COMMAND_SEPARATOR);
        const agentId = cut > 0 ? name.slice(0, cut) : '';
        const commandName = cut > 0 ? name.slice(cut + MCP_COMMAND_SEPARATOR.length) : '';
        const spec = specs.find((item) => item.id === agentId);
        if (!runner || !spec || !items.subagents.includes(agentId) || !spec.commands.some((command) => command.name === commandName)) return null;
        const run = await runner.run({ agent: agentId, command: commandName, input, context, caller: { kind: 'trigger', id: who }, options: { holdWrites: true } });
        log('mcp agent run', { app, agent: agentId, command: commandName, caller: who, status: run.status });
        const { preview: _preview, attempts: _attempts, ...shown } = run;
        return toolResult(shown, run.status === 'error');
    }

    /** A write asked through MCP: not run, but kept in the queue To review; approved, it runs (CR-036). */
    async function holdWrite(request: AgentRunRequest, name: string, input: Record<string, unknown>) {
        if (!activity) return { status: 'refused', reason: 'a write needs the queue To review, and this server has none' };
        const run: AgentRun = {
            status: 'needs-approval',
            agent: 'mcp',
            command: name,
            fallback: false,
            writes: [{ tool: name, input }],
            usage: { inputTokens: 0, outputTokens: 0, durationMs: 0, fingerprint: `mcp#${name}` },
            attempts: [],
            at: now().toISOString(),
        };
        const row = await activity.record(run, request, input);
        log('mcp write held', { app, tool: name, caller: request.caller.id, ...(row?.reviewId ? { review: row.reviewId } : {}) });
        return { status: 'needs-approval', ...(row?.reviewId ? { review: row.reviewId } : {}), message: 'The write waits for a person to approve it.' };
    }

    async function answer(caller: Caller, message: JsonRpcRequest): Promise<unknown | undefined> {
        const id = message.id ?? null;
        const method = typeof message.method === 'string' ? message.method : '';
        const params = message.params && typeof message.params === 'object' && !Array.isArray(message.params) ? message.params as Record<string, unknown> : {};
        // A notification (no id) gets no answer.
        if (message.id === undefined) return undefined;
        switch (method) {
            case 'initialize': {
                const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
                return result(id, {
                    protocolVersion: MCP_PROTOCOL_VERSIONS.includes(asked) ? asked : MCP_PROTOCOL_VERSIONS[0],
                    capabilities: { tools: { listChanged: false } },
                    serverInfo: { name: `agentico-${app}`, version: deps.version },
                });
            }
            case 'ping': return result(id, {});
            case 'tools/list': return result(id, await list(caller));
            case 'tools/call': {
                const done = await call(caller, params);
                return done ? result(id, done) : failure(id, INVALID_PARAMS, `unknown tool "${String(params.name ?? '')}"`);
            }
            default: return failure(id, METHOD_NOT_FOUND, `method not found: ${method}`);
        }
    }

    return {
        catalog,
        /** A request to the endpoint (POST of one JSON-RPC message; GET: no stream here). */
        async handle(request: Request): Promise<Response> {
            if (request.method === 'GET' || request.method === 'DELETE') return reply(405, undefined, { allow: 'POST' });
            if (request.method !== 'POST') return reply(405, undefined, { allow: 'POST' });
            const auth = request.headers.get('authorization') ?? '';
            let caller: Caller;
            if (auth) {
                const key = /^Bearer\s+(.+)$/i.exec(auth.trim())?.[1] ?? '';
                const found = key ? await access.verify(app, key) : null;
                if (!found) return reply(401, failure(null, INVALID_REQUEST, 'unknown, expired or revoked key'), { 'www-authenticate': 'Bearer' });
                caller = { key: found };
            } else {
                const { public: open } = await access.get(app);
                if (!open.enabled) return reply(401, failure(null, INVALID_REQUEST, 'a key is needed'), { 'www-authenticate': 'Bearer' });
                caller = { public: true };
            }
            let message: unknown;
            try {
                message = await request.json();
            } catch {
                return reply(400, failure(null, PARSE_ERROR, 'not JSON'));
            }
            if (!message || typeof message !== 'object' || Array.isArray(message) || (message as JsonRpcRequest).jsonrpc !== '2.0') {
                return reply(400, failure(null, INVALID_REQUEST, 'one JSON-RPC 2.0 message'));
            }
            const answered = await answer(caller, message as JsonRpcRequest);
            return answered === undefined ? reply(202, undefined) : reply(200, answered);
        },
    };
}

/** MCP wants an object schema for the arguments. */
function objectSchema(schema: AgentSchema | undefined): AgentSchema {
    if (schema && schema.type === 'object') return schema;
    return { type: 'object', properties: {} } as AgentSchema;
}

export type McpEndpoint = ReturnType<typeof createMcpEndpoint>;
