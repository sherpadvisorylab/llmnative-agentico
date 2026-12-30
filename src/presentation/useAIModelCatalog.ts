// Estratto da useAgent.ts — la sola parte "catalogo modelli disponibili per il tenant",
// riusabile anche da chi non ha (ancora) una sessione useAgent attiva, es.
// AgenticoStarterComposer (Agentico.tsx): l'utente deve poter scegliere il modello ANCHE
// prima che l'orchestratore parta, non solo nei turni di follow-up.
import { useEffect, useRef, useState } from 'react';
import { noteCatalog, onCatalogFreshened } from './modelFreshness';
import { readStoredModel, writeStoredModel } from './modelMemory';
import { useAgenticoHarness, useCloudChat } from './harnessContext';
import { getAIModelCatalog, useAIProviderRegistry } from '@llmnative/react';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import type { AIModelDescriptor, AIProviderAdapter } from '@llmnative/react';

export interface UseAIModelCatalogResult {
    hasProviders:     boolean;
    modelsByProvider: Record<string, AIModelDescriptor[]>;
    modelsLoading:    boolean;
    selectedModel:    string;
    setSelectedModel: (id: string) => void;
}

// Un solo modello selezionato per l'intera app (non per subagent/tab) — tutti gli usi
// dell'hook (starter composer, sessione useAgent attiva, ...) devono vedere la stessa scelta,
// quindi una chiave globale condivisa, non una per istanza.
/**
 * The AI catalog of the chats: the providers the settings allow (CR-022), and the model picked — else the one
 * the settings start with. `unfiltered`: every connected provider (the settings modal).
 */
export function useAIModelCatalog({ unfiltered = false }: { unfiltered?: boolean } = {}): UseAIModelCatalogResult {
    const allRegistry: Record<string, AIProviderAdapter> = useAIProviderRegistry()?.registry ?? {};
    const { settings } = useAgenticoSettings();
    const allowedProviders = unfiltered ? undefined : settings.providers;
    const registry = allowedProviders
        ? Object.fromEntries(Object.entries(allRegistry).filter(([id]) => allowedProviders.includes(id)))
        : allRegistry;
    const hasProviders = Object.keys(registry).length > 0;
    const [modelsByProvider, setModelsByProvider] = useState<Record<string, AIModelDescriptor[]>>({});
    const [modelsLoading, setModelsLoading] = useState(false);
    const [selectedModel, setSelectedModelState] = useState(readStoredModel);
    // CR-103: the providers read fresh (the menu of the models opened): what that read gave, as it is (a provider not
    // read: no models and its error row, never the copy of before).
    const registryNow = useRef(registry);
    registryNow.current = registry;
    useEffect(() => onCatalogFreshened((catalog) => {
        const ids = Object.keys(registryNow.current).filter((id) => id in catalog.modelsByProvider);
        if (!ids.length) return;
        setModelsByProvider((prev) => ({ ...prev, ...Object.fromEntries(ids.map((id) => [id, catalog.modelsByProvider[id]])) }));
    }), []);
    // CR-024: the models of the harness (a runner) are not in the catalog: one picked last is kept, never thrown away.
    const harness = useAgenticoHarness();
    // What a chat starts with: the person's choice, else (CR-074) the organization's, when its chats are on the Cloud.
    const cloudChat = useCloudChat();
    const start = settings.defaultModel || cloudChat?.model;
    const harnessModels = harness?.models() ?? [];
    const harnessOffers = (id: string) => !!id && harnessModels.some((model) => model.value === id);

    const setSelectedModel = (id: string) => {
        writeStoredModel(id);
        setSelectedModelState(id);
    };

    useEffect(() => {
        if (!hasProviders) { setModelsByProvider({}); return; }
        let cancelled = false;
        setModelsLoading(true);
        getAIModelCatalog(registry).then((catalog) => {
            if (cancelled) return;
            noteCatalog(registry, catalog);
            setModelsByProvider(catalog.modelsByProvider);
            const flat = Object.values(catalog.modelsByProvider).flat();
            // BUG FISSATO: prima, se la selezione corrente non era più nel catalogo, si
            // ripiegava sul `defaultModel` hardcoded del primo provider (o sul primo modello
            // qualunque) — un default scritto a mano nel file del provider framework, che
            // diventa obsoleto ogni volta che il catalogo dei modelli disponibili cambia
            // upstream (i modelli AI cambiano molto più spesso di quanto venga aggiornato il
            // codice). Nessun auto-fallback: se la selezione non è più valida, resta vuota —
            // l'utente è costretto a sceglierne uno esplicitamente dal menu (stesso principio
            // già in uso per il caso "nessuna selezione ancora fatta", vedi readyToStart in
            // OrchestratorRunner.tsx/SubagentRunner.tsx, che già gestiva selectedModel === '').
            // Stesso trattamento per il valore riletto da localStorage all'avvio: se il modello
            // salvato non esiste più nel catalogo (rimosso/rinominato upstream), si scarta e si
            // ripulisce anche lo storage — mai un ID stantio che farebbe fallire ogni richiesta
            // in silenzio finché l'utente non lo cambia a mano.
            setSelectedModelState((prev) => {
                if (flat.some((m) => m.id === prev)) return prev;
                // A model of the harness: kept; while the harness has not answered yet, remembered for when it does.
                if (harnessOffers(prev)) return prev;
                if (prev && !harness) return start && flat.some((m) => m.id === start) ? start : '';
                if (prev) writeStoredModel('');
                // CR-022: the model the settings start with, when it is in the catalog.
                return start && flat.some((m) => m.id === start) ? start : '';
            });
        }).catch((error) => {
            // BUG FISSATO: questo catch azzerava modelsByProvider SENZA loggare nulla — un
            // fallimento qui (getAIModelCatalog rigettato) sembrava dal lato utente "nessun
            // errore in console, tendina modello sparita" senza alcuna pista per diagnosticarlo.
            // getAIModelCatalog ora isola i fallimenti per singolo provider (framework,
            // shared.ts), quindi questo ramo dovrebbe restare eccezionale — ma se scatta
            // comunque, deve almeno essere visibile.
            console.error('useAIModelCatalog: getAIModelCatalog failed', error);
            if (!cancelled) setModelsByProvider({});
        })
            .finally(() => { if (!cancelled) setModelsLoading(false); });
        return () => { cancelled = true; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hasProviders, JSON.stringify(Object.keys(registry).sort()), start]);

    // The harness answered: the model picked last comes back if it offers it and nothing else was picked meanwhile.
    const harnessKey = harnessModels.map((model) => model.value).join('|');
    useEffect(() => {
        const remembered = readStoredModel();
        if (harnessOffers(remembered)) setSelectedModelState((prev) => (prev === remembered || !prev || prev === start ? remembered : prev));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [harnessKey]);

    return { hasProviders, modelsByProvider, modelsLoading, selectedModel, setSelectedModel };
}
