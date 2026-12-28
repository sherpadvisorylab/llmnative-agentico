import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActionButton, useProxy } from '@llmnative/react';
import { useAgenticoI18n } from '../i18n';
import type { AIConversationTurn } from '@llmnative/react';
import { useAgent, type AgentActivityEntry } from './useAgent';
import { useAgentico } from './AgenticoContext';
import { speakerOf, type SubagentManifest } from '../domain/subagentManifest';
import { getDestinationRegistry } from '../domain/destinationRegistry';
import { componentSubagentOf, isPackageSubagent, resultMetaOf, subagentAppOptions } from '../domain/subagentRegistry';
import type { ResultDestination } from '../domain/resultDestination';
import { ResultDestinationPicker } from './ResultDestinationPicker';
import { getSubagentReport, type SubagentSelection } from './reports/subagentReportRegistry';
import { GenericResultPreview } from './reports/GenericResultPreview';
import { deriveHistoryTitle } from './deriveHistoryTitle';
import { buildLiveAnchorDestination } from './liveAnchorDestination';
import { getSubagentControls, type UseSubagentControls } from './subagentControls';
import { chatHasPersonMessage, saveEntityChat } from '../domain/entityChatStore';
import { useChatTitles } from './chatTitles';
import { useSubagentDefinition } from './agentChatDefinition';

/** Monta il vero subagent (useAgent(manifest.definition)) e lo esegue una volta al mount con i
 * parametri già raccolti dall'orchestratore Agentico — nessun passo utente aggiuntivo, la
 * conversazione di raccolta parametri è già avvenuta a monte (vedi Agentico.tsx). Si registra
 * nel pannello Agentico con id stabile via useRef + cleanup closeTask allo smontaggio, con il
 * transcript dell'orchestratore (`precedingActivity`) prepeso al proprio log — l'utente vede
 * UNA chat continua, mai due task distinti da switchare (vedi OrchestratorRunner).
 *
 * Con `resumeSeed` valorizzato, il primo giro chiama `agent.resume(...)` invece di
 * `agent.run(...)` — riprende una chat già salvata (vedi entityChatStore/
 * AgenticoContext.resumeEntityChat) invece di avviarne una nuova. Tutto il resto (consegna del
 * risultato ai componentAnchors, ResultDestinationPicker di riserva, registrazione del task) è
 * IDENTICO a un run normale — un follow-up dopo un resume produce un risultato esattamente come
 * un follow-up dopo un run, nessuna duplicazione di logica per il caso "ripreso". */
const noControls: UseSubagentControls = () => ({});

export function SubagentRunner({
    manifest, params, extraDestinations, precedingActivity, taskId: taskIdProp, resumeSeed, model, reasoning, openingMessage, attachments, onStepEnd, note,
}: {
    /**
     * With `resumeSeed`: told to the model with the next message (what was said while another agent answered). CR-097:
     * without, told with the first message (what was said in the chat it continues, `precedingActivity`).
     */
    note?: string;
    manifest: SubagentManifest<any, any, any>;
    params: Record<string, unknown>;
    /** Destinazioni scoped alla pagina che ha avviato questo run (es. "Applica a questo Site
     * aperto") — inoltrate tale e quali a ResultDestinationPicker, vedi quel file. */
    extraDestinations?: ResultDestination[];
    /** Transcript dell'orchestratore all'handoff — vedi AgenticoTask.precedingActivity. Non ha
     * senso insieme a `resumeSeed` (una chat ripresa non ha un orchestratore a monte in questo
     * giro) — semplicemente non passato dal chiamante in quel caso. */
    precedingActivity?: AgentActivityEntry[];
    /** Id di tab da RIUSARE invece di generarne uno fresco — vedi PendingCarryOver
     * (AgenticoContext.tsx)/OrchestratorRunner.tsx: quando presente, questo run "continua" una
     * tab già esistente (stessa posizione, stesso id) invece di aprirne una seconda per lo
     * stesso subagent. Assente = comportamento invariato, id fresco per ogni run. */
    taskId?: string;
    /** Presente = riprendi una chat già salvata invece di avviarne una nuova (vedi
     * AgenticoContext.resumeEntityChat) — `params` deve comunque essere la stessa forma raccolta
     * originariamente (manifest.toParams(params) viene chiamato in entrambi i casi). */
    resumeSeed?: { history: AIConversationTurn[]; activity: AgentActivityEntry[]; applied?: string[]; reasoning?: 'low' | 'medium' | 'high' | 'max'; model?: string };
    /** Modello scelto nel composer "starter" a monte (OrchestratorRunner.tsx's modelRef) — questo
     * componente monta la sua PROPRIA istanza di useAgent/useAIModelCatalog, indipendente da
     * quella dell'orchestratore che ha appena fatto l'handoff, quindi senza propagarlo qui
     * esplicitamente `agent.selectedModel` si auto-inizializzerebbe al default del provider
     * invece di continuare con la scelta dell'utente (stesso bug, stessa causa, di
     * OrchestratorRunner — vedi il commento lì). Non passato per un `resumeSeed` — lì non c'è una
     * scelta "di questo giro" da propagare, si continua semplicemente la chat salvata così com'era. */
    model?: string;
    /** CR-065: the effort chosen in the composer of the new chat. */
    reasoning?: 'low' | 'medium' | 'high' | 'max';
    /** The first message of the person, when a page starts the subagent directly
     * (AgenticoContext.startSubagent, CR-003): shown in the log and given to the first turn. */
    openingMessage?: string;
    /** CR-061: the files of the person with `openingMessage`, given to the first turn. */
    attachments?: File[];
    /**
     * CR-033: the subagent is a step of a session with the orchestrator. The step ends when a destination the person
     * clicks writes an entity (`entityId`), or with "Back to the chat"; its messages go back to the session.
     */
    onStepEnd?: (step: { activity: AgentActivityEntry[]; entityId?: string; href?: string }) => void;
}) {
    const sidebar = useAgentico();
    // CR-091: an agent chat of a package answers on its chat, through the server of Agentico.
    const definition = useSubagentDefinition(manifest);
    const agent = useAgent(definition, { defaultEnabled: true, agent: manifest.id, ...(sidebar.person ? { author: sidebar.person } : {}) });
    // CR-018: the chat this one is a session of, and who answers in it.
    const thread = manifest.thread?.(params) || undefined;
    // CR-096: always someone: its speaker, else its author, else its label.
    const speaker = speakerOf(manifest, params as Record<string, unknown>);
    const scope = sidebar.scope;
    const proxyFetch = useProxy();
    const taskId = useRef(taskIdProp ?? `subagent-${manifest.id}-${crypto.randomUUID()}`).current;
    const [result, setKeptResult] = useState<unknown>(null);
    // A conversational subagent (CR-007) keeps no result: its replies are messages of the chat,
    // with no preview and no destinations under them.
    const setResult = (next: unknown) => { if (!manifest.definition.conversational) setKeptResult(next); };
    // A chat reopened: the destinations its result was already applied to stay done.
    const [appliedIds, setAppliedIds] = useState<string[]>(resumeSeed?.applied ?? []);
    const [autoApplyError, setAutoApplyError] = useState<string | null>(null);
    const reportModule = getSubagentReport(manifest.id);
    const selectionModule = reportModule?.kind === 'selection' ? reportModule : null;
    const [selection, setSelection] = useState<SubagentSelection | null>(null);
    const startedRef = useRef(false);
    // Punto della timeline (precedingActivity + agent.activity, stesso ordine di Agentico.tsx) in
    // cui è arrivato l'ULTIMO risultato NUOVO — passato come panelExtraAnchorIndex a openTask
    // sotto, cosi un follow-up successivo (retry finito in errore, nuovo messaggio) appare
    // SOTTO il pannello risultati invece di scavalcarlo (bug segnalato: il pannello sembrava
    // "risalire" sopra conversazione più recente perché veniva sempre reso in fondo al log,
    // indipendentemente da quando il risultato che mostra fosse realmente arrivato).
    const panelExtraAnchorIndexRef = useRef(0);
    const anchoredResultRef = useRef<unknown>(null);
    if (result && result !== anchoredResultRef.current) {
        anchoredResultRef.current = result;
        panelExtraAnchorIndexRef.current = (precedingActivity?.length ?? 0) + agent.activity.length;
    }
    // Stesso guard di OrchestratorRunner — vedi il commento lì per il perché è necessario
    // (senza, la tab chiusa dall'utente riapparirebbe da sola al prossimo aggiornamento di
    // agent.activity/running, es. l'abort innescato dalla chiusura stessa).
    const dismissedRef = useRef(false);

    // Aspetta che il catalogo modelli sia risolto (async, vedi useAgent.ts) prima di lanciare
    // run() — altrimenti run() partirebbe con selectedModel ancora vuoto e cadrebbe sempre sul
    // fallback deterministico, anche quando un provider è configurato. Se non c'è nessun
    // provider (`!hasProviders`), non arriverà mai un selectedModel: si parte comunque subito,
    // run() userà il fallback come previsto.
    // A remote subagent (CR-003) has no model to wait for.
    const readyToStart = agent.remote || !agent.hasProviders || agent.selectedModel !== '';

    useEffect(() => {
        if (startedRef.current || !readyToStart) return;
        startedRef.current = true;
        if (resumeSeed) {
            // Reopened, not written to: the end of the resume is no turn, the chat is not saved again.
            resumingRef.current = true;
            // Its result comes back from its last reply: the report and the destinations under it, as when it ended.
            void agent.resume(manifest.toParams(params), resumeSeed).then((r) => {
                if (r) setResult(r);
                if (note) agent.absorb([], note);
            });
        } else {
            // Same reasoning as OrchestratorRunner.tsx: `model` overrides `selectedModel` for
            // this run() call only, so setSelectedModel() also needs calling here for every
            // later interaction (a follow-up message, a retry) to keep reading the user's actual
            // choice instead of this instance's own just-resolved default.
            if (model) agent.setSelectedModel(model);
            if (reasoning) agent.setReasoning(reasoning);
            void agent.run(manifest.toParams(params), { model, openingMessage, ...(attachments?.length ? { attachments } : {}), ...(note ? { note } : {}) }).then((r) => { if (r) setResult(r); });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [readyToStart]);

    // Auto-apply — per un subagent come redirects il risultato STESSO è il dato definitivo
    // (docs/30-redirects-system.md), non un export opzionale: ogni volta che `result` cambia
    // (run iniziale o un edit successivo in RedirectMappingReport), le destinazioni elencate in
    // `autoApplyDestinationIds` vengono applicate da sole, senza che l'utente clicchi nulla in
    // ResultDestinationPicker (che resta comunque disponibile per un secondo apply esplicito,
    // es. ri-esportare un CSV). Richiede uno `scope` (AgenticoProvider) — nessun apply silenzioso
    // verso un provider ancora placeholder.
    useEffect(() => {
        if (!result || !scope) return;
        const autoIds = subagentAppOptions(manifest).autoApplyDestinationIds ?? [];
        // Se un componente vivo per QUESTO subagent dichiara un `pinnedEntityId` (es.
        // RedirectsEditor, aperto su un host specifico — vedi ComponentAnchor.pinnedEntityId),
        // lo si inoltra alla destinazione: una destinazione con logica di identità propria (es.
        // redirectsSaveDestination) può rifiutare un salvataggio il cui id risolto non combacia,
        // invece di scrivere silenziosamente sull'entità sbagliata perché il modello ha ignorato
        // il vincolo nel prompt. Nessun anchor pinnato (es. run partito da un contesto senza
        // componente vivo) → `undefined`, nessun controllo aggiuntivo.
        // CR-058: an agent on the runner of the app reaches the components of its twin of the browser.
        const pinnedEntityId = sidebar.componentAnchors.find((a) => a.subagentId === componentSubagentOf(manifest.id) && a.pinnedEntityId)?.pinnedEntityId;
        const registry = getDestinationRegistry();
        autoIds.forEach((id) => {
            const destination = registry[id];
            if (!destination) return;
            setAutoApplyError(null);
            destination.apply(result, {
                scopeId: scope.id,
                dataProvider: scope.dataProvider,
                storageProvider: scope.storageProvider,
                proxyFetch,
            }, resultMetaOf(manifest.id, params, pinnedEntityId))
                // Un auto-apply riuscito CON un id (es. redirects: {id: hostId}) è, per
                // definizione, l'entità che questo giro ha scritto — commitEntityChat generico
                // qui invece che duplicato nel componente di ogni subagent (a differenza di
                // theme, che non ha auto-apply e deve chiamarlo lui stesso dal proprio Save):
                // qualunque futuro subagent con autoApplyDestinationIds ottiene la persistenza
                // chat gratis, senza scriverne una riga in più.
                .then((outcome) => {
                    if (outcome?.id) {
                        sidebar.commitEntityChat(manifest.id, outcome.id, taskId, scope.id, params, deriveHistoryTitle(manifest, params), id);
                    }
                })
                // Un auto-apply fallito (es. hostname non risolvibile) non deve restare
                // invisibile solo perché non l'ha innescato un click esplicito — bug osservato:
                // "Tools > Redirects" restava vuoto dopo un'elaborazione riuscita, senza alcun
                // segnale che il salvataggio non fosse mai avvenuto.
                .catch((err) => setAutoApplyError(err instanceof Error ? err.message : String(err)));
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [result, agent.activity, scope]);

    // Inizializza la selezione (tutti i campi opzionali spuntati) non appena arriva un risultato
    // per un subagent con report registrato — si resetta anche se `result` cambia riferimento
    // (es. un refinement successivo produce un nuovo oggetto), così l'utente rivede sempre uno
    // stato "tutto incluso" di fronte a un risultato nuovo invece di ereditare vecchie esclusioni.
    useEffect(() => {
        if (result && selectionModule) setSelection(selectionModule.defaultSelection(result));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [result, selectionModule]);

    const handleSelectionChange = (key: string, value: boolean | string) => {
        setSelection((prev) => (prev ? { ...prev, [key]: value } : prev));
    };

    // Un report "editabile" (redirects) rimpiazza direttamente `result` — l'effect di auto-apply
    // sopra reagisce a `result` e ripropaga da solo, nessun secondo canale da aggiungere qui.
    const handleResultChange = (next: unknown) => setResult(next);

    // Memoizzato: applySelection ritorna sempre un oggetto NUOVO (spread), quindi senza
    // useMemo ogni render di questo componente produrrebbe un filteredResult diverso — ed
    // essendo nelle dipendenze dell'effect di sidebar.openTask sotto, l'effect non si sarebbe
    // mai stabilizzato: openTask cambia il task nel context → il context re-renderizza i
    // consumer (anche questo componente) → filteredResult ricalcolato con un nuovo riferimento
    // → l'effect riparte da capo. Loop infinito osservato in console ("Maximum update depth
    // exceeded"), corretto memoizzando sulle dipendenze effettive.
    const filteredResult = useMemo(
        () => (result && selectionModule && selection ? selectionModule.applySelection(result, selection) : result),
        [result, selectionModule, selection],
    );

    // Un componentAnchor live (vedi useSubagentComponentContext) per QUESTO subagent è trattato
    // come UNA destinazione qualunque — MAI più una consegna automatica silenziosa appena
    // arriva il risultato (bug segnalato: l'utente non vedeva nessuna anteprima prima che il
    // componente si popolasse da solo). Più anchor possono ascoltare lo STESSO subagentId (es.
    // ThemeEditor per i campi tema + SiteEditorPage per i soli campi di site-branding) — tutti
    // ricevuti insieme da un solo click su "Applica al componente aperto" (vedi
    // liveAnchorDestination.ts). Nessun anchor combacia (es. run partito da un contesto senza
    // componente vivo) → quella destinazione semplicemente non compare tra le altre.
    // Memoizzati per lo stesso motivo di filteredResult sopra — non sono nelle dipendenze
    // dell'effect sotto, ma restano comunque props di ResultDestinationPicker dentro
    // `panelExtra`: un riferimento nuovo a ogni render sarebbe fragile (basterebbe aggiungerli
    // un giorno alle dipendenze per riaprire lo stesso loop).
    // CR-058: an agent on the runner of the app (`cms/theme`) reaches the components of its twin of the browser (`theme`),
    // with the fields of its input in `meta` and the entity of the component open (a destination may refuse another).
    const anchorsSubagentId = componentSubagentOf(manifest.id);
    const matchingAnchors = useMemo(
        () => sidebar.componentAnchors.filter((a) => a.subagentId === anchorsSubagentId && a.onResult),
        [sidebar.componentAnchors, anchorsSubagentId],
    );
    const pinnedForPackage = isPackageSubagent(manifest.id) ? sidebar.componentAnchors.find((a) => a.subagentId === anchorsSubagentId && a.pinnedEntityId)?.pinnedEntityId : undefined;
    const resultMeta = useMemo(() => resultMetaOf(manifest.id, params, pinnedForPackage), [manifest.id, params, pinnedForPackage]);
    const liveAnchorDestination = useMemo(
        () => buildLiveAnchorDestination(matchingAnchors, resultMeta, taskId),
        [matchingAnchors, resultMeta, taskId],
    );
    const pickerExtraDestinations = useMemo(
        () => (liveAnchorDestination ? [liveAnchorDestination, ...(extraDestinations ?? [])] : extraDestinations),
        [liveAnchorDestination, extraDestinations],
    );

    // A subagent whose chats belong to an entity (CR-003) saves the chat after every turn: it is in
    // the history and is resumed on that entity, without the host having to commit it.
    const chatEntityId = manifest.chatEntityId?.(params);
    const titleChat = useChatTitles(scope?.id);
    const wasRunningRef = useRef(false);
    const resumingRef = useRef(false);
    useEffect(() => {
        const started = !wasRunningRef.current && agent.running;
        const ended = wasRunningRef.current && !agent.running;
        wasRunningRef.current = agent.running;
        if ((!started && !ended) || !chatEntityId || !scope) return;
        // A resume (the chat reopened): nothing new to save, its last message stays when it was.
        if (resumingRef.current) {
            if (ended) resumingRef.current = false;
            return;
        }
        const snap = agent.snapshot();
        if (!snap) return;
        const activity = [...(precedingActivity ?? []), ...snap.activity];
        // CR-011: a chat the person never wrote in is not kept.
        if (manifest.autoTitle && manifest.definition.conversational && !chatHasPersonMessage({ activity })) return;
        saveEntityChat({
            scopeId: scope.id, subagentId: manifest.id, entityId: chatEntityId, params, title: deriveHistoryTitle(manifest, params),
            history: snap.history,
            activity,
            // CR-065: the effort chosen for the chat.
            ...(snap.reasoning ? { reasoning: snap.reasoning } : {}),
            // CR-089: and its model.
            ...(snap.model ? { model: snap.model } : {}),
        });
        // Saved as the person writes too (the start of a turn): the chat is in the history (and in the lists of
        // the host) while its reply is being written, however long. Its title, once the reply is there.
        // CR-011: its title, from the whole chat, once it has none (the model of the chat when it is one of the catalog).
        if (ended && manifest.autoTitle) void titleChat(manifest.id, chatEntityId, agent.selectedModel);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [agent.running]);

    // What a card of the chat came to (an action of the host ran: a CR opened, a draft discarded) is saved at once,
    // not with the next turn: reopened, the chat shows it, and its buttons stay off.
    const outcomes = agent.activity.flatMap((entry) => (entry.parts ?? []).flatMap((part) => (part.type === 'card' && part.outcome ? [`${part.id}:${part.outcome.status}`] : []))).join(',');
    const savedOutcomes = useRef(outcomes);
    useEffect(() => {
        if (outcomes === savedOutcomes.current) return;
        savedOutcomes.current = outcomes;
        if (!outcomes || !chatEntityId || !scope || agent.running || resumingRef.current) return;
        const snap = agent.snapshot();
        if (!snap) return;
        const activity = [...(precedingActivity ?? []), ...snap.activity];
        if (manifest.autoTitle && manifest.definition.conversational && !chatHasPersonMessage({ activity })) return;
        saveEntityChat({
            scopeId: scope.id, subagentId: manifest.id, entityId: chatEntityId, params, title: deriveHistoryTitle(manifest, params),
            history: snap.history,
            activity,
            // CR-065: the effort chosen for the chat.
            ...(snap.reasoning ? { reasoning: snap.reasoning } : {}),
            // CR-089: and its model.
            ...(snap.model ? { model: snap.model } : {}),
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [outcomes]);

    // CR-089: the model or the effort chosen for the chat changed: saved at once, not with the next turn (a page
    // reloaded before writing keeps them).
    const choice = agent.snapshot();
    const choiceKey = `${choice?.model ?? ''}|${choice?.reasoning ?? ''}`;
    const savedChoice = useRef(choiceKey);
    useEffect(() => {
        if (choiceKey === savedChoice.current) return;
        savedChoice.current = choiceKey;
        if (!chatEntityId || !scope || agent.running || resumingRef.current) return;
        const snap = agent.snapshot();
        if (!snap) return;
        const activity = [...(precedingActivity ?? []), ...snap.activity];
        if (!chatHasPersonMessage({ activity })) return;
        saveEntityChat({
            scopeId: scope.id, subagentId: manifest.id, entityId: chatEntityId, params, title: deriveHistoryTitle(manifest, params),
            history: snap.history,
            activity,
            ...(snap.reasoning ? { reasoning: snap.reasoning } : {}),
            ...(snap.model ? { model: snap.model } : {}),
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [choiceKey]);

    const dismiss = () => {
        dismissedRef.current = true;
        if (agent.running) agent.stop();
        sidebar.closeTask(taskId);
    };
    // The controls of the host for this subagent: actions of the prompt and what it shows above.
    const useControls = useRef<UseSubagentControls>(getSubagentControls(manifest.id) ?? noControls).current;
    const controls = useControls({ params, taskId, running: agent.running, close: dismiss });

    // CR-033: the end of a step: its messages back to the session (after the chat of the entity is committed).
    const t = useAgenticoI18n();
    const stepEndedRef = useRef(false);
    const endStep = (entityId?: string, href?: string) => {
        if (!onStepEnd || stepEndedRef.current) return;
        stepEndedRef.current = true;
        setTimeout(() => onStepEnd({ activity: agent.snapshot()?.activity ?? agent.activity, ...(entityId ? { entityId } : {}), ...(href ? { href } : {}) }), 0);
    };

    const handleDestinationApplied = (destinationId: string, entityId?: string, href?: string) => {
        setAppliedIds((prev) => (prev.includes(destinationId) ? prev : [...prev, destinationId]));
        // A destination that wrote an entity (saved to the library): the step is done.
        if (entityId) endStep(entityId, href);
    };
    const stepBack = onStepEnd ? (
        <ActionButton label={t.stepBack} icon="arrow-left" variant="secondary" className="text-xs" disabled={agent.running} onClick={() => endStep()} />
    ) : null;

    // Nessun gate su agent.canContinue — Agentico è l'unica UI per qualunque subagent (nessuna
    // modale con una propria UI indipendente esiste più), quindi il task va registrato subito,
    // altrimenti senza provider AI configurato (o prima che il catalogo modelli si risolva) non
    // comparirebbe mai, e il pannello sembrerebbe non aver reagito.
    //
    // `panelExtra` (non il return JSX di questo componente!) è come il ResultDestinationPicker
    // arriva dentro il pannello Agentico — questo componente è montato come sibling PRIMA del
    // pannello visibile (vedi Agentico.tsx, per sopravvivere al toggle di isOpen), quindi il
    // suo return finirebbe renderizzato FUORI dal pannello, come una colonna a sé — bug osservato
    // e corretto passando il picker attraverso lo slot esplicito del task invece che nel JSX.
    // `result`/`appliedIds` sono nelle dipendenze apposta: senza, il task registrato al primo
    // giro non includerebbe mai il picker (o i suoi aggiornamenti) una volta arrivato il risultato.
    useEffect(() => {
        if (dismissedRef.current) return;
        sidebar.openTask({
            // Titolo specifico (es. "consul-etica.it", non "Theme extractor") invece del nome
            // generico del subagent — più utile nell'header di Agentico.
            id: taskId, title: deriveHistoryTitle(manifest, params), icon: manifest.icon, agent, onApplied: (r: unknown) => setResult(r), precedingActivity,
            panelExtraAnchorIndex: panelExtraAnchorIndexRef.current,
            onDismiss: dismiss,
            ...(thread ? { thread } : {}),
            speaker,
            // Saved at every turn: leaving it asks nothing (see Agentico.tsx, "new chat").
            ...(chatEntityId ? { savedToDisk: true } : {}),
            panelActions: stepBack ? <>{controls.content}{stepBack}</> : controls.content,
            // CR-033: a step of the session follows the page as the session does.
            ...(onStepEnd ? { followsPage: true } : {}),
            composerActions: controls.actions,
            composerCommands: controls.commands,
            panelExtra: result ? (
                <>
                    {selectionModule && selection ? (
                        <selectionModule.Report result={result} selection={selection} onChange={handleSelectionChange} />
                    ) : reportModule?.kind === 'editable' ? (
                        <reportModule.Report result={result} onResultChange={handleResultChange} />
                    ) : (
                        // Nessun report registrato per questo subagent (oggi: theme, redirects) —
                        // anteprima generica, mai un apply diretto senza che l'utente veda prima
                        // cosa sta per applicare (vedi GenericResultPreview.tsx).
                        <GenericResultPreview result={filteredResult} />
                    )}
                    {autoApplyError && (
                        <p className="text-xs text-destructive">Salvataggio automatico non riuscito: {autoApplyError}</p>
                    )}
                    <ResultDestinationPicker
                        manifest={manifest} result={filteredResult} meta={resultMeta} taskId={taskId}
                        initiallyApplied={appliedIds} onApplied={handleDestinationApplied}
                        extraDestinations={pickerExtraDestinations}
                    />
                </>
            ) : undefined,
        });
        // BUG FISSATO: stesso problema di OrchestratorRunner.tsx — `agent.modelsByProvider`/
        // `agent.hasProviders` mancavano qui, quindi il catalogo modelli risolto in modo
        // asincrono non faceva mai ri-registrare l'`agent` fresco in sidebar.openTask, e la
        // tendina di selezione modello restava vuota per l'intera durata del task.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [agent.activity, agent.running, agent.error, agent.canContinue, agent.selectedModel, agent.modelsByProvider, agent.hasProviders, agent.remoteModels, sidebar.openTask, sidebar.componentAnchors, taskId, manifest, params, resultMeta, result, filteredResult, selection, appliedIds, extraDestinations, precedingActivity, autoApplyError, controls.content, controls.actions, controls.commands]);

    useEffect(() => {
        return () => { sidebar.closeTask(taskId); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sidebar.closeTask, taskId]);

    return null;
}
