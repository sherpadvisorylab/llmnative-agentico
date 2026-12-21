// CR-025: reference adapters of the ports. In memory (tests, a try) and in JSON files of a folder, 0600 (a Node server
// that keeps its data on its disk, like the studio of Playbook). A host with a database writes its own two adapters.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AgenticoRecords, AgenticoRecordsQuery, AgenticoSecrets } from './ports';

/** The value at a dotted path of a document. */
function valueAt(record: unknown, path: string): unknown {
    let value = record;
    for (const part of path.split('.')) value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined;
    return value;
}

/** CR-036: a query applied to documents in memory (the reference adapters, and hosts without `query`). */
export function applyRecordsQuery<T extends { id: string }>(items: readonly T[], query: AgenticoRecordsQuery): T[] {
    let out = items.filter((item) => Object.entries(query.where ?? {}).every(([path, value]) => valueAt(item, path) === value));
    if (query.since) {
        const { field, value } = query.since;
        out = out.filter((item) => {
            const current = valueAt(item, field);
            return (typeof current === 'string' || typeof current === 'number') && current >= value;
        });
    }
    if (query.order) {
        const { field, direction } = query.order;
        const sign = direction === 'desc' ? -1 : 1;
        out = [...out].sort((a, b) => {
            const left = valueAt(a, field) as string | number | undefined;
            const right = valueAt(b, field) as string | number | undefined;
            if (left === right) return 0;
            if (left === undefined) return 1;
            if (right === undefined) return -1;
            return (left < right ? -1 : 1) * sign;
        });
    }
    return query.limit !== undefined ? out.slice(0, Math.max(0, query.limit)) : out;
}

/** CR-036: the documents of a collection that match, with the query of the host when it has one. */
export async function queryRecords<T extends { id: string }>(records: AgenticoRecords, collection: string, query: AgenticoRecordsQuery = {}): Promise<T[]> {
    if (records.query) return records.query<T>(collection, query);
    return applyRecordsQuery(await records.list<T>(collection), query);
}

type Tables = Record<string, Record<string, { id: string }>>;

function recordsOn(read: () => Tables, write: (tables: Tables) => void): AgenticoRecords {
    return {
        async get<T extends { id: string }>(collection: string, id: string) {
            return (read()[collection]?.[id] as T | undefined) ?? null;
        },
        async list<T extends { id: string }>(collection: string) {
            return Object.values(read()[collection] ?? {}) as T[];
        },
        async put<T extends { id: string }>(collection: string, record: T) {
            const tables = read();
            tables[collection] = { ...(tables[collection] ?? {}), [record.id]: structuredClone(record) };
            write(tables);
        },
        async delete(collection: string, id: string) {
            const tables = read();
            if (!tables[collection]?.[id]) return;
            delete tables[collection][id];
            write(tables);
        },
        async query<T extends { id: string }>(collection: string, query: AgenticoRecordsQuery) {
            return applyRecordsQuery(Object.values(read()[collection] ?? {}) as T[], query);
        },
    };
}

function secretsOn(read: () => Record<string, string>, write: (values: Record<string, string>) => void): AgenticoSecrets {
    return {
        async get(name) {
            return read()[name] ?? null;
        },
        async set(name, value) {
            write({ ...read(), [name]: value });
        },
        async delete(name) {
            const values = read();
            delete values[name];
            write(values);
        },
    };
}

/** Documents and secrets kept in memory: lost when the process ends. */
export function memoryStores(): { records: AgenticoRecords; secrets: AgenticoSecrets } {
    let tables: Tables = {};
    let values: Record<string, string> = {};
    return {
        records: recordsOn(() => structuredClone(tables), (next) => { tables = next; }),
        secrets: secretsOn(() => ({ ...values }), (next) => { values = next; }),
    };
}

function readJson<T>(file: string, empty: T): T {
    try {
        return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as T : empty;
    } catch {
        return empty;
    }
}

/** CR-081: on Windows another program (an antivirus, an indexer) may hold the file a moment: the rename is tried again. */
const BUSY = new Set(['EPERM', 'EACCES', 'EBUSY']);
const RENAME_TRIES = 8;

function writeJson(file: string, value: unknown) {
    const temporary = `${file}.tmp`;
    writeFileSync(temporary, JSON.stringify(value, null, 2), { mode: 0o600 });
    for (let attempt = 1; ; attempt += 1) {
        try {
            renameSync(temporary, file);
            return;
        } catch (failure) {
            if (attempt >= RENAME_TRIES || !BUSY.has((failure as NodeJS.ErrnoException).code ?? '')) throw failure;
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 15 * attempt);
        }
    }
}

/** Documents in `records.json` and secrets in `secrets.json` of a folder, both 0600: the folder stays out of git. */
export function fileStores(folder: string): { records: AgenticoRecords; secrets: AgenticoSecrets } {
    mkdirSync(folder, { recursive: true, mode: 0o700 });
    const recordsFile = join(folder, 'records.json');
    const secretsFile = join(folder, 'secrets.json');
    return {
        records: recordsOn(() => readJson<Tables>(recordsFile, {}), (tables) => writeJson(recordsFile, tables)),
        secrets: secretsOn(() => readJson<Record<string, string>>(secretsFile, {}), (values) => writeJson(secretsFile, values)),
    };
}
