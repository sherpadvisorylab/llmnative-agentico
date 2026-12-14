// CR-022: the settings of Agentico for the panel and its hooks, with the host's rules (shown, fixed, hidden) and
// the connectors of the AI providers shown in the settings modal.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AIConnectionsProps } from '@llmnative/react';
import type { AgenticoBackend } from '../backend/agenticoBackend';
import { adoptEntityChatBackend } from '../domain/entityChatStore';
import type { AgentExecutorModel } from '../domain/agentDefinition';
import {
    browserSettingsStore,
    effectiveSettings,
    shownSettings,
    DEFAULT_AGENTICO_SETTINGS,
    type AgenticoSettingKey,
    type AgenticoSettings,
    type AgenticoSettingsStore,
} from '../domain/settings';

/** What the host says about the settings (`<AgenticoProvider settings>`). */
export interface AgenticoSettingsConfig {
    /** Where the values the person changes are kept; absent: this browser. */
    store?: AgenticoSettingsStore;
    /** Values fixed in code: applied, not shown, not changed. */
    fixed?: Partial<AgenticoSettings>;
    /** Settings not shown: they keep their saved or default value. */
    hidden?: AgenticoSettingKey[];
    /**
     * CR-029: the models the host offers for `defaultModel` when it keeps the AI providers on its server (their keys
     * never reach the browser): `value` is the host's id of the model, `group` its provider. Given, the modal lists
     * these instead of the AI catalog of the browser; the host reads `defaultModel` from its `store`.
     */
    models?: AgentExecutorModel[];
    /** The section Connectors of the modal: the AI providers (and the host's connectors, e.g. a subscription on a runner). */
    connections?: Omit<AIConnectionsProps, 'className'>;
    /** CR-024: tabs of the host after Agentico's (e.g. "My subscriptions" on a runner), drawn by the host. */
    tabs?: AgenticoSettingsTab[];
    /**
     * CR-026: the server of Agentico of the host (`createAgenticoBackend`): the tabs Connections (Cloud, the runners,
     * Add a runner), Memory and Projects. With it, Cloud takes the place of the Connectors section: on `connections`
     * when the host gives it (it keeps its AI keys itself), else on the server of Agentico.
     */
    backend?: AgenticoBackend;
}

/** A tab of the host in the settings modal. */
export interface AgenticoSettingsTab {
    id: string;
    label: string;
    render: () => React.ReactNode;
}

interface AgenticoSettingsContextValue {
    settings: AgenticoSettings;
    /** The settings the modal shows. */
    shown: AgenticoSettingKey[];
    connections?: AgenticoSettingsConfig['connections'];
    models?: AgentExecutorModel[];
    tabs?: AgenticoSettingsTab[];
    backend?: AgenticoBackend;
    save: (values: Partial<AgenticoSettings>) => Promise<void>;
    isOpen: boolean;
    /**
     * Opens the modal; CR-037: on a tab (`overview`, `activity`, `reviews`, `connections`, `memory`, `projects`,
     * `budgets`, `chats`, `subagents`, `tools`, `pages`, `mcp`, or `host-<id>` for a tab of the host).
     */
    open: (tab?: AgenticoPanelTab | React.SyntheticEvent, target?: string) => void;
    /** CR-037: the tab the modal opened on (absent: the first). */
    tab?: AgenticoPanelTab;
    /** #45: what the tab opens on, when the link names it (`#agentico/projects/<id>`: that project). */
    target?: string;
    close: () => void;
}

/** CR-037: a tab of the panel, by id. */
export type AgenticoPanelTab = 'overview' | 'activity' | 'reviews' | 'guidelines' | 'connections' | 'memory' | 'projects' | 'chats' | 'subagents' | 'tools' | 'workflows' | 'pages' | 'mcp' | `host-${string}`;

/** CR-037: the hash of a link that opens the panel, on a tab with `#agentico/<tab>` (#45: on a project with `#agentico/projects/<id>`). */
export const AGENTICO_HASH = '#agentico';

const AgenticoSettingsContext = createContext<AgenticoSettingsContextValue | null>(null);

export function AgenticoSettingsProvider({ config, children }: { config?: AgenticoSettingsConfig; children: React.ReactNode }) {
    // CR-038: the store of the app, else the server of Agentico (the settings follow the person), else this browser.
    const backend = config?.backend;
    const store = useMemo(() => config?.store ?? backend?.settingsStore?.() ?? browserSettingsStore, [config?.store, backend]);
    // The chats too are kept on the server of Agentico, when the app keeps them nowhere else: set while rendering, as
    // the chats of the children sync in their first effects (they run before this provider's).
    useMemo(() => {
        const chats = backend?.chats?.();
        if (chats) adoptEntityChatBackend(chats);
    }, [backend]);
    const [saved, setSaved] = useState<Partial<AgenticoSettings>>({});
    const [isOpen, setIsOpen] = useState(false);
    const [tab, setTab] = useState<AgenticoPanelTab | undefined>(undefined);
    const [target, setTarget] = useState<string | undefined>(undefined);
    // CR-037: a link of the app (`#agentico/<tab>`) opens the panel on that tab, and leaves the address as it was.
    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const follow = () => {
            const hash = window.location.hash;
            if (hash !== AGENTICO_HASH && !hash.startsWith(`${AGENTICO_HASH}/`)) return;
            const [named, ...rest] = hash.slice(AGENTICO_HASH.length + 1).split('/');
            setTab((named || undefined) as AgenticoPanelTab | undefined);
            setTarget(rest.length ? decodeURIComponent(rest.join('/')) || undefined : undefined);
            setIsOpen(true);
            window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search);
        };
        follow();
        window.addEventListener('hashchange', follow);
        return () => window.removeEventListener('hashchange', follow);
    }, []);
    useEffect(() => {
        let live = true;
        store.load().then(async (values) => {
            let loaded = values ?? {};
            // CR-038: what this browser kept before the server did, moved there once.
            if (store !== browserSettingsStore && !Object.keys(loaded).length) {
                const before = await browserSettingsStore.load();
                if (Object.keys(before).length) {
                    await store.save(before).then(() => { loaded = before; }, () => undefined);
                }
            }
            if (live) setSaved(loaded);
        }, () => undefined);
        return () => { live = false; };
    }, [store]);
    const fixedKey = JSON.stringify(config?.fixed ?? {});
    const hiddenKey = (config?.hidden ?? []).join(',');
    const settings = useMemo(() => effectiveSettings(saved, config?.fixed), [saved, fixedKey]); // eslint-disable-line react-hooks/exhaustive-deps
    const shown = useMemo(() => shownSettings(config?.fixed, config?.hidden), [fixedKey, hiddenKey]); // eslint-disable-line react-hooks/exhaustive-deps
    const save = useCallback(async (values: Partial<AgenticoSettings>) => {
        // Only what the person may change is kept.
        const allowed = Object.fromEntries(Object.entries(values).filter(([key]) => shown.includes(key as AgenticoSettingKey)));
        const next = { ...saved, ...allowed };
        await store.save(next);
        setSaved(next);
    }, [saved, shown, store]);
    const value = useMemo<AgenticoSettingsContextValue>(() => ({
        settings,
        shown,
        connections: config?.connections,
        models: config?.models,
        tabs: config?.tabs,
        backend: config?.backend,
        save,
        isOpen,
        tab,
        ...(target ? { target } : {}),
        // A click handler passes its event: only a name is a tab.
        open: (next?: AgenticoPanelTab | React.SyntheticEvent, on?: string) => { setTab(typeof next === 'string' ? next : undefined); setTarget(typeof next === 'string' ? on : undefined); setIsOpen(true); },
        close: () => { setIsOpen(false); setTarget(undefined); },
    }), [settings, shown, config?.connections, config?.models, config?.tabs, config?.backend, save, isOpen, tab, target]);
    return <AgenticoSettingsContext.Provider value={value}>{children}</AgenticoSettingsContext.Provider>;
}

const OUTSIDE: AgenticoSettingsContextValue = {
    settings: DEFAULT_AGENTICO_SETTINGS,
    shown: [],
    save: async () => undefined,
    isOpen: false,
    open: () => undefined,
    close: () => undefined,
};

/** The settings of Agentico; the defaults outside `<AgenticoProvider>`. */
export function useAgenticoSettings(): AgenticoSettingsContextValue {
    return useContext(AgenticoSettingsContext) ?? OUTSIDE;
}
