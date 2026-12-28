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
    /**
     * CR-061: a new chat of the panel starts with this subagent where the person is now, instead of the orchestrator.
     * `null`: not here (the orchestrator, as without the option). The first subagent registered that answers wins;
     * the app calls `newChatChanged()` when its answer may change (the person opened another page).
     */
    newChat?: () => NewChatStart | null;
}

/** CR-061: how a new chat starts with a subagent: its name on the badge, and its params from the first message. */
export interface NewChatStart {
    /** The name on the badge of the new chat; none: the label of the manifest. */
    label?: string;
    /** What it is (e.g. `Orchestrator`): after the name, in brackets, in the band of the composer. */
    role?: string;
    /**
     * CR-086: the project of the app the chat is about, for the model and effort the project chose for the agent (an
     * agent with `executor.modelChoice`). Absent: `definition.modelProject` of the params `start('')` gives.
     */
    project?: string;
    /** CR-097: the name of its line in "/" while it answers (e.g. the orchestrator of the project open); none: `slashLabel`. */
    slashLabel?: string;
    /** CR-097: the heading of its line in "/" while it answers; none: `slashGroup`. */
    slashGroup?: string;
    /** The params of the subagent and its task, from the first message of the person. */
    start: (message: string) => { params: Record<string, unknown>; taskId?: string };
}

let registry: ReadonlyArray<SubagentManifest<any, any, any>> = [];
let appOptions: Readonly<Record<string, SubagentAppOptions>> = {};
/** CR-055: the agents of other apps on the runner, active for the organization, as the chat offers them. */
let packageSubagents: ReadonlyArray<SubagentManifest<any, any, any>> = [];
/** CR-055: the destinations of the app for a package of another app, by its name `<app>/<name>`. */
let packageDestinations: Readonly<Record<string, string[]>> = {};
/** CR-055: the name of the package of each subagent of `packageSubagents`, by its id. */
let packageNames: Readonly<Record<string, string>> = {};
/** CR-058: the ids of `packageSubagents` that are packages of the app itself. */
let ownPackageIds: ReadonlySet<string> = new Set();
const warned = new Set<string>();

/** Chiamata dall'host UNA VOLTA, a livello di modulo (non dentro un componente React) — un
 * secondo giro SOSTITUISCE il registro precedente, non lo somma: niente doppie registrazioni
 * accidentali (es. da un hot-reload) da dover deduplicare a valle. `options`: what the app decides
 * about each subagent, by its id (CR-035). */
export function registerSubagents(manifests: ReadonlyArray<SubagentManifest<any, any, any>>, options: Readonly<Record<string, SubagentAppOptions>> = {}): void {
    registry = manifests;
    appOptions = options;
    newChatChanged();
}

const newChatListeners = new Set<() => void>();

/** CR-061: the app says the subagent a new chat starts with may have changed (another page, another project). */
export function newChatChanged(): void {
    newChatListeners.forEach((listener) => listener());
}

/** CR-061: called when `newChatChanged()` is; gives back the unsubscribe. */
export function onNewChatChange(listener: () => void): () => void {
    newChatListeners.add(listener);
    return () => { newChatListeners.delete(listener); };
}

/**
 * The subagent of a new chat the person left (the X of its band, in the new chat or in the chat with it): a new chat
 * starts with the orchestrator until the app answers with another one (another page, another project).
 */
let leftNewChat: { subagentId: string; label: string } | null = null;

/** The person leaves the subagent a new chat starts with here. */
export function leaveNewChatSubagent(subagentId: string, label: string): void {
    leftNewChat = { subagentId, label };
    newChatChanged();
}

/** Whether the person left this subagent of a new chat; another one forgets it. */
export function newChatSubagentLeft(start: { subagentId: string; label: string } | null): boolean {
    if (!leftNewChat) return false;
    if (start && start.subagentId === leftNewChat.subagentId && start.label === leftNewChat.label) return true;
    if (start) leftNewChat = null;
    return false;
}

/** CR-061: the subagent a new chat starts with here, from the options of the app; `null`: the orchestrator. */
export function newChatSubagent(): (NewChatStart & { subagentId: string; label: string }) | null {
    for (const manifest of registry) {
        const start = appOptions[manifest.id]?.newChat?.();
        if (start) return { ...start, subagentId: manifest.id, label: start.label ?? manifest.label };
    }
    return null;
}

/** CR-086: how the subagent starts a chat of its own from "/" here (its `slashStart`), with its label; `null`: it does not. */
export function slashStartOf(id: string): (NewChatStart & { subagentId: string; label: string }) | null {
    const manifest = findSubagentManifest(id);
    const start = manifest?.slashStart?.() ?? null;
    return manifest && start ? { ...start, subagentId: id, label: start.label ?? manifest.label } : null;
}

/**
 * The options of the app for a subagent: those given to `registerSubagents`, else the fields of the manifest of before
 * (read for a minor, with a warning once per subagent).
 */
export function subagentAppOptions(manifest: SubagentManifest<any, any, any>): SubagentAppOptions {
    const packageName = packageNames[manifest.id];
    if (packageName && packageSubagents.includes(manifest)) return { destinationIds: packageDestinations[packageName] ?? [] };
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
    return registry.find((m) => m.id === id) ?? packageSubagents.find((m) => m.id === id);
}

/**
 * CR-055: the subagents the chat offers: those of the app, then the agents of other apps on the runner that the
 * organization switched on (never one with the id of a subagent of the app).
 */
export function getChatSubagents(): ReadonlyArray<SubagentManifest<any, any, any>> {
    return packageSubagents.length ? [...registry, ...packageSubagents.filter((m) => !registry.some((own) => own.id === m.id))] : registry;
}

/**
 * CR-055: set by Agentico from the packages of the organization (`names`: the package of each, by id). CR-058: `own`,
 * the ids of those that are packages of the app.
 */
export function setPackageSubagents(manifests: ReadonlyArray<SubagentManifest<any, any, any>>, names: Readonly<Record<string, string>>, own: readonly string[] = []): void {
    packageSubagents = manifests;
    packageNames = names;
    ownPackageIds = new Set(own);
}

/** CR-058: whether a subagent is an agent on the runner (a package), not one of the browser. */
/** CR-060: the name of a sub agent in the menu "/": its own, else the one of its package (`cms/redirects`), else its id. */
export function slashNameOf(id: string): string {
    return findSubagentManifest(id)?.slashName || packageNames[id] || id;
}

export const isPackageSubagent = (id: string) => Boolean(packageNames[id]) && packageSubagents.some((manifest) => manifest.id === id);

/**
 * CR-058: the subagent of the browser a package of the app is (`<app>/<name>` ↔ `<name>`, when the app registered a
 * subagent with that name), else none. A package of another app never is one of the app, whatever its name.
 */
export function packageTwinOf(id: string): string | undefined {
    const name = packageNames[id];
    if (!name || !ownPackageIds.has(id)) return undefined;
    const own = name.slice(name.indexOf('/') + 1);
    return registry.some((manifest) => manifest.id === own) ? own : undefined;
}

/** CR-058: the subagent whose components take the result of a subagent: its twin of the browser, else itself. */
export const componentSubagentOf = (id: string) => packageTwinOf(id) ?? id;

/**
 * CR-058: what a destination and a component receive with a result: the parameters of the run, and for an agent on
 * the runner also the fields of its input (`meta.url`, as from the subagent of the browser). `pinnedEntityId`: the
 * entity of the component open, when there is one.
 */
export function resultMetaOf(id: string, params: Record<string, unknown>, pinnedEntityId?: string): Record<string, unknown> {
    const input = isPackageSubagent(id) && params.input && typeof params.input === 'object' && !Array.isArray(params.input) ? params.input as Record<string, unknown> : {};
    const { background: _background, resume: _resume, ...fields } = input;
    return { ...fields, ...params, ...(pinnedEntityId ? { pinnedEntityId } : {}) };
}

/**
 * CR-055: the destinations of the app (`registerDestinations`) that take the output of an agent of another app on the
 * runner, by its name (`crm/classifier`): its card in the chat then offers to apply it. Without: the output stays in the
 * chat. A second call for the same package replaces the first.
 */
export function registerPackageDestination(name: string, destinationIds: string | readonly string[]): void {
    packageDestinations = { ...packageDestinations, [name]: typeof destinationIds === 'string' ? [destinationIds] : [...destinationIds] };
}
