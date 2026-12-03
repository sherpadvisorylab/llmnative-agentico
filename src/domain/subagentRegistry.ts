// Il registro dei subagent — store mutabile popolato UNA VOLTA dall'host all'avvio (vedi
// registerSubagents sotto), MAI un array statico che importa manifest concreti da qui: Agentico
// (questo modulo) non deve conoscere quali subagent esistono in un progetto che lo consuma —
// altrimenti un'estrazione futura in un pacchetto a sé porterebbe con sé una dipendenza diretta
// su theme/redirects/html-to-liquid, specifici di QUESTO CMS. L'host (vedi
// src/application/context/CmsProviders.tsx) importa i propri manifest e li registra qui a
// livello di modulo, prima che qualunque componente sotto AgenticoProvider possa leggerli.
import type { SubagentManifest } from './subagentManifest';

/**
 * CR-035: what the app decides about a subagent in its browser, out of the card: where its index is, where its results
 * may go, and those applied by themselves.
 */
export interface SubagentAppOptions {
    /** The route of the durable index of what it made (the card of a tools page navigates there). */
    indexPath?: string;
    /** The ids of the `ResultDestination`s that take its result ('json-export' is always offered). */
    destinationIds?: string[];
    /** Those of `destinationIds` applied by themselves to every result. */
    autoApplyDestinationIds?: string[];
}

let registry: ReadonlyArray<SubagentManifest<any, any, any>> = [];
let appOptions: Readonly<Record<string, SubagentAppOptions>> = {};
const warned = new Set<string>();

/** Chiamata dall'host UNA VOLTA, a livello di modulo (non dentro un componente React) — un
 * secondo giro SOSTITUISCE il registro precedente, non lo somma: niente doppie registrazioni
 * accidentali (es. da un hot-reload) da dover deduplicare a valle. `options`: what the app decides
 * about each subagent, by its id (CR-035). */
export function registerSubagents(manifests: ReadonlyArray<SubagentManifest<any, any, any>>, options: Readonly<Record<string, SubagentAppOptions>> = {}): void {
    registry = manifests;
    appOptions = options;
}

/**
 * The options of the app for a subagent: those given to `registerSubagents`, else the fields of the manifest of before
 * (read for a minor, with a warning once per subagent).
 */
export function subagentAppOptions(manifest: SubagentManifest<any, any, any>): SubagentAppOptions {
    const given = appOptions[manifest.id] ?? {};
    const old: SubagentAppOptions = {
        ...(manifest.indexPath !== undefined ? { indexPath: manifest.indexPath } : {}),
        ...(manifest.destinationIds !== undefined ? { destinationIds: manifest.destinationIds } : {}),
        ...(manifest.autoApplyDestinationIds !== undefined ? { autoApplyDestinationIds: manifest.autoApplyDestinationIds } : {}),
    };
    const fromManifest = (Object.keys(old) as Array<keyof SubagentAppOptions>).filter((key) => given[key] === undefined);
    if (fromManifest.length && !warned.has(manifest.id) && typeof console !== 'undefined') {
        warned.add(manifest.id);
        console.warn(`[agentico] ${manifest.id}: ${fromManifest.join(', ')} in the manifest is deprecated — give it to registerSubagents(manifests, { '${manifest.id}': { … } })`);
    }
    return { ...old, ...given };
}

/** Letto da codice che ha bisogno dell'INTERO elenco (es. la Grid di ToolsPage, il catalogo CLI
 * dell'orchestratore) — mai per costruzione statica a import-time: se questo ritorna `[]` è
 * quasi sempre perché `registerSubagents` non è ancora stato chiamato (o il modulo che lo chiama
 * non è ancora stato importato) prima di questo punto, non un progetto senza subagent. */
export function getSubagentRegistry(): ReadonlyArray<SubagentManifest<any, any, any>> {
    if (registry.length === 0 && typeof console !== 'undefined') {
        console.warn('[agentico] getSubagentRegistry() letto a registro vuoto — registerSubagents() non è ancora stato chiamato?');
    }
    return registry;
}

export function findSubagentManifest(id: string): SubagentManifest<any, any, any> | undefined {
    return registry.find((m) => m.id === id);
}
