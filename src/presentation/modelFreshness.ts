// CR-103: the models read fresh when the person opens the menu to pick one; the copy everywhere else. Every catalog
// of the page (useAIModelCatalog) hears that the copy changed and reads it again.
import { getAIModelCatalog, type AIProviderAdapter } from '@llmnative/react';

const listeners = new Set<() => void>();

/** Called when the providers of the catalog were read fresh: their copy changed. */
export function onCatalogFreshened(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

/** Reads the providers of a registry fresh (framework CR-177: one read of the last minute counts), then says it. */
export async function freshenCatalog(registry: Record<string, AIProviderAdapter>): Promise<void> {
    if (!Object.keys(registry).length) return;
    await getAIModelCatalog(registry, { fresh: true }).catch(() => undefined);
    for (const listener of [...listeners]) listener();
}
