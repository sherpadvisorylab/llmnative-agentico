// CR-103: the models read fresh when the person opens the menu to pick one; the copy everywhere else. Every catalog
// of the page (useAIModelCatalog) takes the fresh read as it is: its models, or the error of a provider not read,
// never the copy of before in its place.
import { useSyncExternalStore } from 'react';
import { AI_MODELS_FRESH_MS, getAIModelCatalog, type AIModelCatalog, type AIProviderAdapter, type AIProviderCapabilities } from '@llmnative/react';

const listeners = new Set<(catalog: AIModelCatalog) => void>();

/** Called with the catalog read fresh (the menu of the models opened). */
export function onCatalogFreshened(listener: (catalog: AIModelCatalog) => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

// The providers of the Cloud whose models were not read (framework CR-176 `modelsError`), by the group of the menu.
const missing = new Map<string, string>();
let missingGroups: string[] = [];
const missingListeners = new Set<() => void>();

const groupOf = (registry: Record<string, AIProviderAdapter>, id: string) => (registry[id] as { label?: string } | undefined)?.label ?? id;

/** What a read of the catalog says of each provider of the registry: read, or not read (its error row). */
export function noteCatalog(registry: Record<string, AIProviderAdapter>, catalog: AIModelCatalog): void {
    for (const id of Object.keys(registry)) {
        if (catalog.capabilitiesByProvider?.[id]?.modelsError) missing.set(id, groupOf(registry, id));
        else if (id in (catalog.modelsByProvider ?? {})) missing.delete(id);
    }
    const next = [...missing.values()].sort();
    if (next.join('|') === missingGroups.join('|')) return;
    missingGroups = next;
    for (const listener of [...missingListeners]) listener();
}

/** The groups of the providers of the Cloud whose models were not read: a row of error each in the menu. */
export function useCatalogUnavailable(): string[] {
    return useSyncExternalStore(
        (listener) => { missingListeners.add(listener); return () => { missingListeners.delete(listener); }; },
        () => missingGroups,
        () => missingGroups,
    );
}

// The last fresh read of each provider: within a minute it is given again as it was (its error too), never the copy.
const lastFresh = new WeakMap<AIProviderAdapter, { at: number; capabilities: AIProviderCapabilities }>();

/** Reads the providers of a registry fresh (a read of the last minute counts, as it was), then gives it. */
export async function freshenCatalog(registry: Record<string, AIProviderAdapter>): Promise<void> {
    const entries = Object.entries(registry);
    if (!entries.length) return;
    const now = Date.now();
    const due = entries.filter(([, provider]) => { const last = lastFresh.get(provider); return !last || now - last.at >= AI_MODELS_FRESH_MS; });
    if (due.length) {
        const read = await getAIModelCatalog(Object.fromEntries(due), true).catch(() => null);
        if (!read) return;
        for (const [id, provider] of due) {
            const capabilities = read.capabilitiesByProvider[id];
            if (capabilities) lastFresh.set(provider, { at: now, capabilities });
        }
    }
    const capabilitiesByProvider: Record<string, AIProviderCapabilities> = {};
    for (const [id, provider] of entries) {
        const last = lastFresh.get(provider);
        if (last) capabilitiesByProvider[id] = last.capabilities;
    }
    const modelsByProvider = Object.fromEntries(Object.entries(capabilitiesByProvider).map(([id, capabilities]) => [id, capabilities.models]));
    const catalog: AIModelCatalog = { models: Object.values(modelsByProvider).flat(), modelsByProvider, capabilitiesByProvider };
    noteCatalog(registry, catalog);
    for (const listener of [...listeners]) listener(catalog);
}
