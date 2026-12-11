// CR-052: who reaches the MCP server of an app and what they see and call there. One server per app, for all its
// organizations (§6.6.2): the public access (anyone, without a key, only what reads) and the keys, each opening its own
// set of subagents and tools. A key is shown once, when it is made: Agentico keeps only its fingerprint (sha256).

/** What a key is for: a runner, an IDE or a tool, another app; or a name the admin writes. */
export type McpClientKind = 'runner' | 'ide' | 'app' | (string & {});

/** The subagents (ids) and the tools (names) an access opens. */
export interface McpAccessItems {
    subagents: string[];
    tools: string[];
}

/** Anyone who knows the address, without a key: off, or on for some subagents and tools that only read. */
export interface McpPublicAccess extends McpAccessItems {
    enabled: boolean;
}

/** A key as the page sees it: never the key itself, nor its fingerprint. */
export interface McpKeyView extends McpAccessItems {
    id: string;
    name: string;
    kind: McpClientKind;
    /** CR-053: the organization its runs work in (data, budget, model keys, activity); absent: the app. */
    organization?: string;
    /** ISO date-time; null: it never expires. */
    expiresAt: string | null;
    createdAt: string;
    createdBy: string;
    lastUsedAt?: string;
}

/** CR-053: what the MCP server of the app exposes — the agents and tools on the server — with those that write. */
export interface McpCatalog {
    subagents: Array<{ id: string; label: string; writes: boolean }>;
    tools: Array<{ id: string; label: string; writes: boolean }>;
}

/** The MCP page of an app. */
export interface McpAccessView {
    /** The address of the MCP server of the app. */
    url: string;
    /** CR-053: what the server exposes (absent: the server has no agents). */
    catalog: McpCatalog;
    /** CR-053: the organizations a key may work in. */
    organizations: Array<{ id: string; name: string }>;
    public: McpPublicAccess;
    keys: McpKeyView[];
    /** Whether who reads it may change it (the admin of Agentico: the platform). */
    editable: boolean;
}

/** What is asked to make or change a key. */
export interface McpKeyInput extends McpAccessItems {
    name: string;
    kind: McpClientKind;
    organization?: string;
    expiresAt: string | null;
}

export class McpAccessError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'McpAccessError';
    }
}

const MAX_ITEMS = 500;
const ID = /^[\w.:-]{1,200}$/;

function cleanList(given: unknown, what: string): string[] {
    if (given === undefined || given === null) return [];
    if (!Array.isArray(given) || given.some((item) => typeof item !== 'string' || !ID.test(item))) throw new McpAccessError(`${what}: a list of ids`);
    if (given.length > MAX_ITEMS) throw new McpAccessError(`${what}: at most ${MAX_ITEMS}`);
    return [...new Set(given as string[])];
}

/** The subagents and tools of an access, as lists of ids without repeats. */
export function cleanMcpItems(given: unknown): McpAccessItems {
    const value = (given ?? {}) as Record<string, unknown>;
    if (typeof value !== 'object' || Array.isArray(value)) throw new McpAccessError('items: an object');
    return { subagents: cleanList(value.subagents, 'subagents'), tools: cleanList(value.tools, 'tools') };
}

export function cleanMcpPublic(given: unknown): McpPublicAccess {
    if (!given || typeof given !== 'object' || Array.isArray(given)) throw new McpAccessError('public: an object');
    const value = given as Record<string, unknown>;
    if (typeof value.enabled !== 'boolean') throw new McpAccessError('public.enabled: true or false');
    return { enabled: value.enabled, ...cleanMcpItems(value) };
}

/** Name, kind, items and expiry of a key; `now`: a new expiry must be ahead of it. */
export function cleanMcpKeyInput(given: unknown, now: Date): McpKeyInput {
    if (!given || typeof given !== 'object' || Array.isArray(given)) throw new McpAccessError('key: an object');
    const value = given as Record<string, unknown>;
    const name = typeof value.name === 'string' ? value.name.trim() : '';
    if (!name || name.length > 120) throw new McpAccessError('name: 1 to 120 characters');
    const kind = typeof value.kind === 'string' ? value.kind.trim() : '';
    if (!kind || kind.length > 60) throw new McpAccessError('kind: 1 to 60 characters');
    let expiresAt: string | null = null;
    if (value.expiresAt !== null && value.expiresAt !== undefined) {
        const when = typeof value.expiresAt === 'string' ? new Date(value.expiresAt) : new Date(Number.NaN);
        if (Number.isNaN(when.getTime())) throw new McpAccessError('expiresAt: a date, or null');
        if (when.getTime() <= now.getTime()) throw new McpAccessError('expiresAt: in the future');
        expiresAt = when.toISOString();
    }
    let organization: string | undefined;
    if (value.organization !== undefined && value.organization !== null && value.organization !== '') {
        if (typeof value.organization !== 'string' || !ID.test(value.organization)) throw new McpAccessError('organization: an id');
        organization = value.organization;
    }
    return { name, kind, ...(organization ? { organization } : {}), expiresAt, ...cleanMcpItems(value) };
}

/** The writers cannot be public (§6.6.2): what is left of the public access once they are taken out. */
export function publicReaders(access: McpPublicAccess, writers: { subagents: string[]; tools: string[] }): McpPublicAccess {
    return {
        enabled: access.enabled,
        subagents: access.subagents.filter((id) => !writers.subagents.includes(id)),
        tools: access.tools.filter((name) => !writers.tools.includes(name)),
    };
}

/** Whether a key is past its expiry. */
export function mcpKeyExpired(key: Pick<McpKeyView, 'expiresAt'>, now: Date): boolean {
    return key.expiresAt !== null && new Date(key.expiresAt).getTime() <= now.getTime();
}

/** Who reaches a subagent or a tool through MCP: whether it is public, and the keys that open it. */
export function mcpReach(access: Pick<McpAccessView, 'public' | 'keys'>, what: 'subagents' | 'tools', id: string): { public: boolean; keys: McpKeyView[] } {
    return {
        public: access.public.enabled && access.public[what].includes(id),
        keys: access.keys.filter((key) => key[what].includes(id)),
    };
}
