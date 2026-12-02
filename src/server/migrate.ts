// CR-031: the data of a host from the names before CR-031 (`<app>[-<tenant>]`) to those of the organization. The
// records of a namespace become those of its organization (`cms-acme` → `acme`; the app itself stays the app), with
// their secrets; the memory a namespace used is copied under its new name (the organization, or a project of it that
// the host names in `memory`). A dry run (the default) only says what it would do. The old containers of the memory
// are not removed here: `memories.removeMoved` does it once the copy is checked. On the runner the tenants move with
// its own migration (`migrate-tenants`, runner 2.0), which keeps their keys: the keys kept here stay good.
import { CONNECTIONS } from './connections';
import { createMemories, MEMORIES, type MemoryRecord } from './memories';
import { inProject, namespaceOf, organizationId, tenantOf } from './namespace';
import type { AgenticoRecords, AgenticoSecrets } from './ports';
import { NAMESPACES, RUNNER_CHATS, RUNNERS, type NamespaceRecord, type RunnerRecord } from './runners';

type ConnectionsRecord = { id: string; providers: Array<{ id: string; accounts: Array<{ id: string }> } & Record<string, unknown>>; order?: string[] | null } & Record<string, unknown>;

export type NamespaceMove = { from: string; to: string; merge: boolean };
export type MemoryMove = { memoryId: string; from: string; to: string; documents?: number };
export type AgenticoMigration = {
    applied: boolean;
    moves: NamespaceMove[];
    memory: MemoryMove[];
    /** Keys left as they are: not of the app, or invalid as an organization. */
    skipped: Array<{ namespace: string; reason: 'other-app' | 'invalid' }>;
};

export type AgenticoMigrationOptions = {
    records: AgenticoRecords;
    secrets: AgenticoSecrets;
    /** The app whose namespaces move (`cms`). */
    app: string;
    /** Other names than `<app>-<org>` → `<org>` (e.g. `{ crm: 'consuletica' }`). */
    map?: Record<string, string>;
    /** Where the memory of an old namespace goes (default: its organization), e.g. `{ 'cms-acme': 'acme:example-com' }`. */
    memory?: Record<string, string>;
    apply?: boolean;
    fetch?: typeof fetch;
};

const secretName = (namespace: string, provider: string, account: string) => `ai/${namespace}/${provider}/${account}`;
const runnerSecret = (namespace: string, runnerId: string) => `namespace/${namespace}/runner/${runnerId}`;

async function moveSecret(secrets: AgenticoSecrets, from: string, to: string) {
    const value = await secrets.get(from);
    if (value === null) return;
    if ((await secrets.get(to)) === null) await secrets.set(to, value);
    await secrets.delete(from);
}

export async function migrateAgenticoNamespaces(options: AgenticoMigrationOptions): Promise<AgenticoMigration> {
    const { records, secrets, app } = options;
    const map = options.map ?? {};
    const [namespaces, connections] = await Promise.all([records.list<NamespaceRecord>(NAMESPACES), records.list<ConnectionsRecord>(CONNECTIONS)]);
    const keys = [...new Set([...namespaces.map((item) => item.id), ...connections.map((item) => item.id)])].sort();
    const moves: NamespaceMove[] = [];
    const skipped: AgenticoMigration['skipped'] = [];
    for (const key of keys) {
        if (!inProject(app, key)) {
            skipped.push({ namespace: key, reason: 'other-app' });
            continue;
        }
        const to = map[key] ?? (key === app ? app : tenantOf(app, key)!);
        if (to === key) continue;
        try {
            if (to !== app) organizationId(to);
            namespaceOf(app, tenantOf(app, key));
        } catch {
            skipped.push({ namespace: key, reason: 'invalid' });
            continue;
        }
        moves.push({ from: key, to, merge: keys.includes(to) || moves.some((move) => move.to === to) });
    }
    // The memory each namespace used, to its new name.
    const memory: MemoryMove[] = namespaces
        .filter((item) => item.memoryId && inProject(app, item.id))
        .map((item) => ({ memoryId: item.memoryId!, from: item.id, to: options.memory?.[item.id] ?? moves.find((move) => move.from === item.id)?.to ?? item.id }))
        .filter((item) => item.from !== item.to);
    const plan: AgenticoMigration = { applied: false, moves, memory, skipped };
    if (!options.apply) return plan;

    const renamed = (owner: string) => moves.find((move) => move.from === owner)?.to ?? owner;
    for (const move of moves) {
        // Which runner and memory: the record of the organization, filled with what it did not have.
        const source = namespaces.find((item) => item.id === move.from);
        if (source) {
            const target = (await records.get<NamespaceRecord>(NAMESPACES, move.to)) ?? { id: move.to };
            await records.put<NamespaceRecord>(NAMESPACES, { ...source, ...target, id: move.to, defaults: { ...(source.defaults ?? {}), ...(target.defaults ?? {}) } });
            if (source.runnerId) await moveSecret(secrets, runnerSecret(move.from, source.runnerId), runnerSecret(move.to, source.runnerId));
            await records.delete(NAMESPACES, move.from);
        }
        // Cloud connections, with their secrets: the providers the organization has not got yet.
        const cloud = connections.find((item) => item.id === move.from);
        if (cloud) {
            const target = (await records.get<ConnectionsRecord>(CONNECTIONS, move.to)) ?? { id: move.to, providers: [] };
            const providers = [...target.providers];
            for (const provider of cloud.providers) {
                if (providers.some((item) => item.id === provider.id)) continue;
                providers.push(provider);
                for (const account of provider.accounts ?? []) await moveSecret(secrets, secretName(move.from, provider.id, account.id), secretName(move.to, provider.id, account.id));
            }
            await records.put<ConnectionsRecord>(CONNECTIONS, { ...cloud, ...target, id: move.to, providers });
            await records.delete(CONNECTIONS, move.from);
        }
    }
    // Owners of runners and memories, chats going on a runner.
    for (const runner of await records.list<RunnerRecord>(RUNNERS)) {
        if (!runner.owners?.some((owner) => renamed(owner) !== owner)) continue;
        await records.put<RunnerRecord>(RUNNERS, { ...runner, owners: [...new Set(runner.owners.map(renamed))] });
    }
    for (const item of await records.list<MemoryRecord>(MEMORIES)) {
        if (!item.owners?.some((owner) => renamed(owner) !== owner)) continue;
        await records.put<MemoryRecord>(MEMORIES, { ...item, owners: [...new Set(item.owners.map(renamed))] });
    }
    for (const chat of await records.list<{ id: string; runnerId: string }>(RUNNER_CHATS)) {
        const move = moves.find((item) => chat.id.startsWith(`${item.from}_`));
        if (!move) continue;
        await records.put(RUNNER_CHATS, { ...chat, id: `${move.to}${chat.id.slice(move.from.length)}` });
        await records.delete(RUNNER_CHATS, chat.id);
    }
    // The memory: copied under its new name; the old container stays until removed by hand.
    const memories = createMemories({ records, secrets, ...(options.fetch ? { fetch: options.fetch } : {}) });
    for (const item of memory) item.documents = (await memories.copyNamespace(item.memoryId, item.from, item.to)).copied;
    return { ...plan, applied: true };
}
