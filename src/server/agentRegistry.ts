// CR-035: the registry of the agents on the server. The agents written in code by the app are given when the server is
// made, the same for all its organizations. An app that makes agents from its own data (D3 of the plan) registers,
// updates and withdraws them, each for a scope — the app, an organization, or a project of one — and only that scope
// sees it; the most specific wins. A registered agent never takes the id of one in code.
import { agentFingerprint, checkAgentSpec, type AgentSpec } from '../domain/agentSpec';
import type { AgentCodeExecutor } from './agents';
import type { AgenticoRecords } from './ports';

export const AGENTS = 'agentico_agents';

/** Who an agent is registered for. */
export type AgentScope = { kind: 'app' } | { kind: 'organization'; organization: string } | { kind: 'project'; organization?: string; project: string };

/** Where the request is: what an agent must be registered for to be seen there. */
export type AgentViewer = { organization?: string; project?: string };

/** An agent of the app written in code: its card, and its code when its commands have no instruction. */
export interface AgentCode {
    spec: AgentSpec;
    execute?: AgentCodeExecutor;
}

export interface AgentEntry {
    spec: AgentSpec;
    fingerprint: string;
    origin: 'code' | 'registered';
    scope: AgentScope;
    registeredAt?: string;
    by?: string;
}

interface AgentRecord {
    id: string;
    spec: AgentSpec;
    fingerprint: string;
    scope: AgentScope;
    registeredAt: string;
    updatedAt: string;
    by: string;
}

export class AgentRegistryError extends Error {
    readonly code: 'invalid' | 'conflict' | 'not-found';
    readonly problems: string[];

    constructor(code: 'invalid' | 'conflict' | 'not-found', message: string, problems: string[] = []) {
        super(message);
        this.name = 'AgentRegistryError';
        this.code = code;
        this.problems = problems;
    }
}

/** The key of a registration: its scope and its id (no `/`, which a store of documents does not take). */
const keyOf = (scope: AgentScope, id: string) => {
    const part = (value: string | undefined) => (value ?? '-').replace(/[^A-Za-z0-9_.:-]/g, (char) => `_${char.charCodeAt(0).toString(16)}_`);
    const organization = scope.kind === 'app' ? undefined : scope.organization;
    const project = scope.kind === 'project' ? scope.project : undefined;
    return `${scope.kind}~${part(organization)}~${part(project)}~${id}`;
};

/** How specific a scope is where the viewer is (-1: not seen there). */
function rank(scope: AgentScope, viewer: AgentViewer): number {
    if (scope.kind === 'app') return 0;
    if (scope.kind === 'organization') return scope.organization === viewer.organization ? 1 : -1;
    return scope.project === viewer.project && (scope.organization ?? undefined) === (viewer.organization ?? undefined) ? 2 : -1;
}

export function createAgentRegistry(deps: {
    records: AgenticoRecords;
    code?: readonly AgentCode[];
    now?: () => Date;
    log?: (event: string, details: Record<string, unknown>) => void;
}) {
    const now = deps.now ?? (() => new Date());
    const log = deps.log ?? (() => undefined);
    const code = new Map<string, AgentCode>();
    for (const item of deps.code ?? []) {
        const problems = checkAgentSpec(item.spec);
        if (problems.length) throw new AgentRegistryError('invalid', `the card of ${String(item.spec?.id)} is not valid`, problems);
        if (code.has(item.spec.id)) throw new AgentRegistryError('conflict', `the agent ${item.spec.id} is given twice`);
        code.set(item.spec.id, item);
    }
    const codeFingerprints = new Map<string, Promise<string>>();
    const codeEntry = async (item: AgentCode): Promise<AgentEntry> => {
        let fingerprint = codeFingerprints.get(item.spec.id);
        if (!fingerprint) codeFingerprints.set(item.spec.id, (fingerprint = agentFingerprint(item.spec)));
        return { spec: item.spec, fingerprint: await fingerprint, origin: 'code', scope: { kind: 'app' } };
    };
    const entryOf = (record: AgentRecord): AgentEntry => ({ spec: record.spec, fingerprint: record.fingerprint, origin: 'registered', scope: record.scope, registeredAt: record.registeredAt, by: record.by });

    const registry = {
        /** The code of an agent written in code. */
        code(id: string): AgentCodeExecutor | undefined {
            return code.get(id)?.execute;
        },

        /** The agents seen where the viewer is: those in code, then those registered, the most specific of each id. */
        async list(viewer: AgentViewer): Promise<AgentEntry[]> {
            const best = new Map<string, { rank: number; record: AgentRecord }>();
            for (const record of await deps.records.list<AgentRecord>(AGENTS)) {
                const seen = rank(record.scope, viewer);
                if (seen < 0 || code.has(record.spec.id)) continue;
                const current = best.get(record.spec.id);
                if (!current || current.rank < seen) best.set(record.spec.id, { rank: seen, record });
            }
            const fromCode = await Promise.all([...code.values()].map(codeEntry));
            return [...fromCode, ...[...best.values()].map((item) => entryOf(item.record))].sort((a, b) => a.spec.id.localeCompare(b.spec.id));
        },

        /** One agent where the viewer is. */
        async get(id: string, viewer: AgentViewer): Promise<AgentEntry | undefined> {
            const inCode = code.get(id);
            if (inCode) return codeEntry(inCode);
            return (await registry.list(viewer)).find((entry) => entry.spec.id === id);
        },

        /**
         * Registers an agent made from data for a scope, or updates it. D2: the same `id@version` with another content
         * is taken (the hash names the version that runs) and logged.
         */
        async register(spec: AgentSpec, scope: AgentScope, by: string): Promise<AgentEntry> {
            const problems = checkAgentSpec(spec);
            if (problems.length) throw new AgentRegistryError('invalid', 'INVALID_AGENT', problems);
            if (code.has(spec.id)) throw new AgentRegistryError('conflict', 'AGENT_IN_CODE');
            const id = keyOf(scope, spec.id);
            const before = await deps.records.get<AgentRecord>(AGENTS, id);
            const fingerprint = await agentFingerprint(spec);
            if (before && before.spec.version === spec.version && before.fingerprint !== fingerprint) {
                log('agent version reused', { agent: spec.id, version: spec.version, before: before.fingerprint, now: fingerprint });
            }
            const at = now().toISOString();
            const record: AgentRecord = { id, spec: JSON.parse(JSON.stringify(spec)), fingerprint, scope, registeredAt: before?.registeredAt ?? at, updatedAt: at, by };
            await deps.records.put(AGENTS, record);
            return entryOf(record);
        },

        /** Withdraws a registered agent from its scope. */
        async withdraw(id: string, scope: AgentScope): Promise<void> {
            if (code.has(id)) throw new AgentRegistryError('conflict', 'AGENT_IN_CODE');
            const key = keyOf(scope, id);
            if (!(await deps.records.get<AgentRecord>(AGENTS, key))) throw new AgentRegistryError('not-found', 'AGENT_NOT_FOUND');
            await deps.records.delete(AGENTS, key);
        },
    };
    return registry;
}

export type AgentRegistry = ReturnType<typeof createAgentRegistry>;
