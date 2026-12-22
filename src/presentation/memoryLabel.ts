// CR-087: one way to name a memory of a project, everywhere in Agentico. A connected memory is named as the Memory tab
// names it, by the short name of its address; a memory of a project is shown by its namespace (it already carries the
// organization), with the short name of its server only when the same namespace is on another connected memory.
import type { AgenticoMemory } from '../backend/agenticoBackend';
import { nameOfHost } from './hostName';

/** A namespace of a memory: where a project writes or reads. */
export type MemoryPlaceRef = { memoryId?: string; namespace: string };

/** The name of a connected memory: the short name of its address (`https://memory.sherpalab.net` → `sherpalab`). */
export const memoryServerName = (memory: Pick<AgenticoMemory, 'apiUrl'>): string => nameOfHost(memory.apiUrl);

/**
 * How a memory of a project is shown as a value: its namespace (`sherpalab:testt`); `sherpalab:testt (acme)` only when
 * the same namespace is on another memory among `known` (the namespaces the view knows).
 */
export function memoryPlaceLabel(place: MemoryPlaceRef, known: MemoryPlaceRef[], memories: Array<Pick<AgenticoMemory, 'id' | 'apiUrl'>>): string {
    const on = new Set([place, ...known].filter((item) => item.namespace === place.namespace).map((item) => item.memoryId ?? ''));
    if (on.size < 2) return place.namespace;
    const memory = memories.find((item) => item.id === place.memoryId);
    return memory ? `${place.namespace} (${memoryServerName(memory)})` : place.namespace;
}
