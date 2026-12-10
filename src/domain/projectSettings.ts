// CR-047: where a project works — the runner its chat goes to (or the Cloud), the memory it reads and writes, and the
// memories it only reads. Kept by Agentico under the key of the project (`organization/project`, as its budget and
// its models). What a project does not say comes from its organization: its runner, its memory and its namespace.

/** A part of a memory: the memory connected to Agentico and a namespace in it. */
export interface MemoryPlace {
    memoryId: string;
    namespace: string;
}

/** The settings of a project; every field is optional (absent: the organization decides). */
export interface ProjectSettings {
    /** The runner the chat of the project goes to, or `cloud` (no runner of its own: the one of the organization). */
    where?: string;
    /** The namespace the project reads and writes. */
    memory?: MemoryPlace;
    /** The namespaces the project only reads (searched with its own). */
    reads?: MemoryPlace[];
}

export const CLOUD_PLACE = 'cloud';
/** A namespace as supermemory keeps it: letters, digits, `_`, `:` and `-`. */
export const MEMORY_NAMESPACE = /^[A-Za-z0-9_:-]{1,100}$/;
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

const placeOf = (value: unknown, where: string): MemoryPlace => {
    if (!isRecord(value) || typeof value.memoryId !== 'string' || !ID.test(value.memoryId)) throw new Error(`${where}.memoryId: the id of a memory`);
    if (typeof value.namespace !== 'string' || !MEMORY_NAMESPACE.test(value.namespace)) throw new Error(`${where}.namespace: letters, digits, _, : and -`);
    return { memoryId: value.memoryId, namespace: value.namespace };
};

/** The settings checked and cleaned (empty values dropped, the read namespaces once each and not the written one); throws the first problem. */
export function cleanProjectSettings(value: unknown): ProjectSettings {
    if (!isRecord(value)) throw new Error('settings: an object');
    const out: ProjectSettings = {};
    if (value.where !== undefined && value.where !== null && value.where !== '') {
        if (typeof value.where !== 'string' || !(value.where === CLOUD_PLACE || ID.test(value.where))) throw new Error('where: the id of a runner, or cloud');
        out.where = value.where;
    }
    if (value.memory !== undefined && value.memory !== null) out.memory = placeOf(value.memory, 'memory');
    if (value.reads !== undefined && value.reads !== null) {
        if (!Array.isArray(value.reads) || value.reads.length > 50) throw new Error('reads: a list of at most 50 namespaces');
        const seen = new Set<string>();
        const reads: MemoryPlace[] = [];
        value.reads.forEach((item, index) => {
            const place = placeOf(item, `reads[${index}]`);
            const key = `${place.memoryId} ${place.namespace}`;
            if (seen.has(key) || (out.memory && out.memory.memoryId === place.memoryId && out.memory.namespace === place.namespace)) return;
            seen.add(key);
            reads.push(place);
        });
        if (reads.length) out.reads = reads;
    }
    return out;
}
