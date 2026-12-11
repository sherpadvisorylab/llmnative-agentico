// CR-052: the accesses of the MCP server of an app (one document per app, for all its organizations): the public access
// and the keys. A key is made here and given once; the document keeps only its fingerprint (sha256), never the key.
import {
    McpAccessError,
    cleanMcpKeyInput,
    cleanMcpPublic,
    mcpKeyExpired,
    type McpKeyView,
    type McpPublicAccess,
} from '../domain/mcpAccess';
import type { AgenticoRecords } from './ports';

export const MCP_ACCESS = 'agentico_mcp_access';

/** The prefix of a key of the MCP server of Agentico. */
export const MCP_KEY_PREFIX = 'agx_';

type KeyRecord = McpKeyView & { hash: string };
type AccessRecord = { id: string; public: McpPublicAccess; keys: KeyRecord[]; updatedAt: string; updatedBy?: string };

const part = (value: string) => encodeURIComponent(value).replace(/\./g, '%2E');
const OFF: McpPublicAccess = { enabled: false, subagents: [], tools: [] };
/** How often the last use of a key is written (a key used every second writes once a minute). */
const LAST_USE_EVERY_MS = 60_000;

const toBase64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** The fingerprint of a key (sha256, hex). */
export async function mcpKeyHash(secret: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

const view = ({ hash: _hash, ...key }: KeyRecord): McpKeyView => key;

export function createMcpAccess(deps: {
    records: AgenticoRecords;
    now?: () => Date;
    newId?: () => string;
    newSecret?: () => string;
}) {
    const { records } = deps;
    const now = deps.now ?? (() => new Date());
    const newId = deps.newId ?? (() => crypto.randomUUID().replace(/-/g, '').slice(0, 12));
    const newSecret = deps.newSecret ?? (() => `${MCP_KEY_PREFIX}${toBase64Url(crypto.getRandomValues(new Uint8Array(32)))}`);

    const load = async (app: string): Promise<AccessRecord> =>
        (await records.get<AccessRecord>(MCP_ACCESS, part(app))) ?? { id: part(app), public: OFF, keys: [], updatedAt: now().toISOString() };
    const store = (record: AccessRecord, by?: string) => records.put<AccessRecord>(MCP_ACCESS, { ...record, updatedAt: now().toISOString(), ...(by ? { updatedBy: by } : {}) });
    const keyOf = (record: AccessRecord, id: string) => {
        const key = record.keys.find((item) => item.id === id);
        if (!key) throw new McpAccessError('key not found');
        return key;
    };

    return {
        /** The public access and the keys (without their fingerprint). */
        async get(app: string): Promise<{ public: McpPublicAccess; keys: McpKeyView[] }> {
            const record = await load(app);
            return { public: record.public, keys: record.keys.map(view) };
        },
        async setPublic(app: string, given: unknown, by: string): Promise<McpPublicAccess> {
            const record = await load(app);
            record.public = cleanMcpPublic(given);
            await store(record, by);
            return record.public;
        },
        /** A new key: its view, and the key itself, given only here. */
        async createKey(app: string, given: unknown, by: string): Promise<{ key: McpKeyView; secret: string }> {
            const input = cleanMcpKeyInput(given, now());
            const record = await load(app);
            const secret = newSecret();
            const key: KeyRecord = { id: newId(), ...input, createdAt: now().toISOString(), createdBy: by, hash: await mcpKeyHash(secret) };
            record.keys = [...record.keys, key];
            await store(record, by);
            return { key: view(key), secret };
        },
        /** Name, kind, items and expiry of a key; the key itself does not change. */
        async updateKey(app: string, id: string, given: unknown, by: string): Promise<McpKeyView> {
            const record = await load(app);
            const key = keyOf(record, id);
            // An expiry kept as it was may already be past: it is not asked to be ahead again.
            const before = key.expiresAt;
            const kept = !!given && typeof given === 'object' && (given as { expiresAt?: unknown }).expiresAt === before;
            const input = cleanMcpKeyInput(kept ? { ...(given as object), expiresAt: null } : given, now());
            delete key.organization;
            Object.assign(key, input, { expiresAt: kept ? before : input.expiresAt });
            await store(record, by);
            return view(key);
        },
        /** The key stops working at once: its record (and its fingerprint) is gone. */
        async revokeKey(app: string, id: string, by: string): Promise<void> {
            const record = await load(app);
            keyOf(record, id);
            record.keys = record.keys.filter((item) => item.id !== id);
            await store(record, by);
        },
        /**
         * The key a caller of the MCP server gives: its view when it is one of the app's and not expired (its last use
         * noted), else null. For the MCP endpoint of the app.
         */
        async verify(app: string, secret: string): Promise<McpKeyView | null> {
            if (typeof secret !== 'string' || !secret.startsWith(MCP_KEY_PREFIX)) return null;
            const record = await load(app);
            const hash = await mcpKeyHash(secret);
            const key = record.keys.find((item) => item.hash === hash);
            if (!key || mcpKeyExpired(key, now())) return null;
            const at = now();
            if (!key.lastUsedAt || at.getTime() - new Date(key.lastUsedAt).getTime() >= LAST_USE_EVERY_MS) {
                key.lastUsedAt = at.toISOString();
                await records.put<AccessRecord>(MCP_ACCESS, record);
            }
            return view(key);
        },
    };
}

export type McpAccess = ReturnType<typeof createMcpAccess>;
