import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { interpolate } from '@llmnative/react';
import { useAgenticoI18n } from '../i18n';
import { useAgent, type AgentActivityEntry } from './useAgent';
import { getAgenticoPrompts } from '../domain/prompts';
import { useAgentico, ORCHESTRATOR_TASK_ID, type PendingFollowUp } from './AgenticoContext';
import { createLoadedToolsStore, createOrchestratorAgentDefinition, type OrchestratorAgentParams } from '../domain/orchestrator/agenticoOrchestratorAgent';
import { findSubagentManifest } from '../domain/subagentRegistry';
import { chosenSubagent, slashAvatar, useSlashSubagents } from './slashSubagents';
import type { OrchestratorHandoff } from '../domain/orchestrator/prompt';
import { SubagentRunner } from './SubagentRunner';
import { ORCHESTRATOR_CHAT_ID, chatHasPersonMessage, listEntityChats, newSessionId, saveEntityChat, type EntityChatSnapshot } from '../domain/entityChatStore';
import { chatTranscript } from '../domain/chatTranscript';

/** The chat of the agent a chat with the orchestrator was taken over from (its params `back`). */
type BackTo = { subagentId: string; entityId: string; name: string; role?: string; group?: string };
function backOf(value: unknown): BackTo | undefined {
    const back = value as Partial<BackTo> | undefined;
    return back && typeof back.subagentId === 'string' && typeof back.entityId === 'string' && typeof back.name === 'string'
        ? { subagentId: back.subagentId, entityId: back.entityId, name: back.name, ...(typeof back.role === 'string' ? { role: back.role } : {}), ...(typeof back.group === 'string' ? { group: back.group } : {}) }
        : undefined;
}
import { useChatTitles } from './chatTitles';

/** Monta la conversazione dell'orchestratore Agentico — il "meta-agente" che legge il catalogo
 * CLI dei subagent (deterministico, nessuna chiamata LLM, vedi createOrchestratorAgentDefinition
 * buildContext) e conversa con l'utente finché non ha raccolto abbastanza parametri per invocare
 * un subagent reale. Quando arriva un risultato `{ kind: 'handoff' }` monta un SubagentRunner per
 * quel subagent, gli passa il transcript dell'orchestratore com'era in quel momento
 * (`precedingActivity`) e chiude subito il proprio task — l'utente vede UNA chat continua che
 * scivola dalla raccolta parametri all'esecuzione del subagent, mai due task da switchare a
 * mano (decisione esplicita, vedi piano). */
export function OrchestratorRunner({ userGoal, resume, note }: {
    userGoal: string;
    /** CR-033: a session saved in the history, reopened: its chat goes on, nothing is sent to the model. */
    resume?: EntityChatSnapshot;
    /** With `resume`: told to the model with the next message (the chat of another agent the person left, taken over). */
    note?: string;
}) {
    const t = useAgenticoI18n();
    // Built once per mount with the labels of the current locale (useAgent keeps the first definition).
    // CR-033: the tools the person had loaded in this session, kept across messages and pages (D2).
    const [loaded, setLoaded] = useState<{ subagentIds: string[]; toolNames: string[] }>({ subagentIds: [], toolNames: [] });
    const loadedStore = useMemo(() => createLoadedToolsStore(setLoaded), []);
    const definition = useMemo(() => createOrchestratorAgentDefinition({
        unavailable: t.orchestratorUnavailable,
        continueWithoutAi: t.orchestratorContinueWithoutAi,
        preparing: t.orchestratorPreparing,
        running: t.orchestratorRunning,
        collecting: t.orchestratorCollecting,
        loading: t.orchestratorLoading,
    }, { loaded: loadedStore }),
        // eslint-disable-next-line react-hooks/exhaustive-deps
    []);
    // CR-060: a sub agent chosen with "/" is for the request that names it: loaded for its turn only, not a tool of the
    // session (no chip), unloaded once that turn ends — unless the session had it already.
    const chosenRef = useRef(new Map<string, { at: number }>());
    const choose = (id: string) => {
        if (loadedStore.has?.(id)) return;
        chosenRef.current.set(id, { at: Date.now() });
        loadedStore.add({ subagentIds: [id], toolNames: [] });
    };
    const loadedTools = useMemo(() => [
        ...loaded.subagentIds.filter((id) => !chosenRef.current.has(id)).map((id) => ({ name: id, label: findSubagentManifest(id)?.label ?? id })),
        ...loaded.toolNames.map((name) => ({ name, label: name })),
    ], [loaded]);
    const sidebar = useAgentico();
    // CR-060: "/" in the composer: the sub agents the person may call; the one chosen is loaded for the session.
    const slashAgents = useSlashSubagents(choose);
    // The chat started with "/<id>" (from the composer that starts it): that sub agent is loaded before the first turn.
    const openingChoiceRef = useRef(false);
    if (!openingChoiceRef.current) {
        openingChoiceRef.current = true;
        const chosen = chosenSubagent(userGoal);
        if (chosen) choose(chosen);
    }
    const agent = useAgent(definition, { defaultEnabled: true, agent: 'chat', ...(sidebar.person ? { author: sidebar.person } : {}) });
    const [handoff, setHandoff] = useState<OrchestratorHandoff | null>(null);
    // Bumped when a follow-up changes the scoped subagent, so the task is registered again with it.
    const [scopeRevision, setScopeRevision] = useState(0);
    const startedRef = useRef(false);
    // CR-033: a step is at work: the task of the step takes the panel, which dismisses this one; the session is not
    // over (it comes back when the step ends), so that dismissal is not the person's.
    const stepRef = useRef(false);
    // CR-033: the model of the step a handoff starts: the one of the session when it hands off (AC8).
    const stepModelRef = useRef<string | undefined>(undefined);
    // CR-033: the session in the history (D3: saved as the chats of an entity), the same id when reopened.
    const sessionIdRef = useRef(resume?.entityId ?? newSessionId());
    // A chat taken over from an agent with a thread (the agent the person left): its events go on under its cards.
    const threadRef = useRef(typeof resume?.params?.thread === 'string' ? resume.params.thread : undefined);
    // Some of its replies are by another agent (named on them): the replies of this chat are named too.
    const speakerRef = useRef(resume?.activity.some((entry) => entry.kind === 'thinking' && entry.author) ? { name: 'Agentico' } : undefined);
    // The chat of the agent the person left here (the X of its band): "/" goes back to it, with what was said since.
    const backRef = useRef(backOf(resume?.params?.back));
    const resumedCountRef = useRef(resume?.activity.length ?? 0);
    const goBack = () => {
        const back = backRef.current;
        const scope = sidebar.scope;
        const saved = back && scope ? listEntityChats(scope.id).find((chat) => chat.subagentId === back.subagentId && chat.entityId === back.entityId) : undefined;
        if (!back || !saved || agent.running) return;
        const name = speakerRef.current?.name ?? 'Agentico';
        const activity = agent.activity.map((entry) => (entry.kind === 'thinking' && !entry.author ? { ...entry, author: { name } } : entry));
        const since = activity.slice(resumedCountRef.current);
        const prompts = getAgenticoPrompts();
        const note = since.some((entry) => entry.kind === 'user')
            ? interpolate(prompts.agentBack ?? '[Meanwhile the person talked in this chat with {agent}. What was said:\n\n{transcript}]', { agent: name, transcript: chatTranscript(since, { person: t.transcriptPerson, agent: name }) })
            : undefined;
        sidebar.resumeEntityChat(back.subagentId, back.entityId, { ...saved, activity: activity as EntityChatSnapshot['activity'] }, note ? { note } : undefined);
    };
    // Read when chosen: the chat as it is then, not as it was when "/" was built.
    const goBackRef = useRef(goBack);
    goBackRef.current = goBack;
    const slashCommands = useMemo(() => {
        const back = backRef.current;
        if (!back) return slashAgents;
        const label = back.role ? `${back.name} (${back.role})` : back.name;
        const command = {
            name: back.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'agent',
            label,
            icon: 'undo-2',
            // Its avatar, as in the chat above.
            avatar: slashAvatar({ name: back.name }),
            group: back.group ?? t.slashBack,
            handler: () => { goBackRef.current(); return ''; },
        };
        // The first line of its group (e.g. the orchestrator over the agents of its workflow), else a group on top.
        const at = back.group ? slashAgents.findIndex((item) => item.group === back.group) : -1;
        return at >= 0 ? [...slashAgents.slice(0, at), command, ...slashAgents.slice(at)] : [command, ...slashAgents];
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [slashAgents, t]);
    const resumingRef = useRef(Boolean(resume));
    const titleChat = useChatTitles(sidebar.scope?.id);
    const readyToStart = !agent.hasProviders || agent.selectedModel !== '';

    // Catturate una sola volta al mount (come userGoal, un prop) — non rilette live da
    // sidebar.pendingExtraDestinations più avanti: questo componente resta montato per tutta la
    // conversazione, che può durare più turni fino all'handoff, e nel frattempo un'altra
    // startOrchestrator() altrove potrebbe aver sovrascritto quel valore nel context.
    const extraDestinationsRef = useRef(sidebar.pendingExtraDestinations);
    // Stesso principio per gli allegati del messaggio di apertura (grezzi — la conversione ad
    // AIAttachment avviene in useAgent.ts) — servono solo al primissimo run(), mai riletti dopo.
    const attachmentsRef = useRef(sidebar.pendingAttachments);
    // Stesso principio per il modello scelto nel composer "starter" — passato come override a
    // run() (vedi useAgent.ts) invece di un setSelectedModel() che non farebbe in tempo a
    // committare prima della chiamata nello stesso effect.
    const modelRef = useRef(sidebar.pendingModel);
    // CR-065: the effort chosen in the composer of the new chat.
    const reasoningRef = useRef(sidebar.pendingReasoning);
    // Id del subagent verso cui la pagina/componente che ha avviato questa conversazione era
    // scoped (es. ThemeIndexList ancorato a 'theme', o /tools/redirects col vecchio meccanismo a
    // pageContextCard) — catturato UNA VOLTA al mount, come gli altri ref sopra. Permette a
    // IndexList (redirects) di mostrare "in corso" per quel subagent già durante la raccolta
    // parametri, non solo dopo l'handoff (vedi AgenticoContext.AgenticoTask.scopedSubagentId).
    // Un target esplicito da startOrchestrator(goal, {scopedSubagentId}) vince su quello
    // derivato da un componentAnchor live (vedi AgenticoContext.pendingScopedSubagentId) — un
    // click one-shot (es. "Importa HTML/JSX") non monta alcun anchor, ma sa comunque già a
    // priori quale subagent servirà.
    const scopedSubagentIdRef = useRef(sidebar.pendingScopedSubagentId ?? sidebar.scopedSubagentId ?? undefined);
    // Vedi PendingCarryOver (AgenticoContext.tsx) — catturato una volta al mount come gli altri
    // ref sopra: se startOrchestrator() ha trovato un task esistente per lo stesso subagent,
    // questo giro deve CONTINUARE quella conversazione (stesso id di tab, transcript prepeso)
    // invece di aprirne una scollegata — vedi il return sotto.
    const carryOverRef = useRef(sidebar.pendingCarryOver);
    // true dopo che l'utente ha chiuso la tab di questo task dalla tab bar — impedisce
    // all'effect sotto di ri-registrarlo (sidebar.openTask) al prossimo cambiamento di
    // agent.activity/running (es. l'abort innescato dalla chiusura stessa produce un ultimo
    // aggiornamento "Interrotto dall'utente"): senza questo guard la tab riapparirebbe da sola
    // subito dopo essere stata chiusa (bug osservato in fase di sviluppo di questa feature).
    const dismissedRef = useRef(false);

    // CR-033: where the person is now, read when a message is sent (the session follows the page).
    const liveRef = useRef({ pageContext: sidebar.pageContext, route: sidebar.route, off: sidebar.chatAgentsOff });
    liveRef.current = { pageContext: sidebar.pageContext, route: sidebar.route, off: sidebar.chatAgentsOff };
    const paramsNow = useCallback((): OrchestratorAgentParams => {
        const { pageContext, route, off } = liveRef.current;
        return {
            userGoal,
            pageContext,
            scopedSubagentId: scopedSubagentIdRef.current ?? null,
            // CR-023: what the routing offers on the current path.
            route: route ? { subagentIds: route.subagentIds, toolNames: route.toolNames, toolsOf: route.toolsOf } : null,
            ...(off.length ? { off } : {}),
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // CR-033: the person moved to another page: a line in the chat, once they have written in it.
    const pagePath = sidebar.route?.path ?? null;
    const pageLabel = sidebar.route?.page?.rule.label || pagePath;
    const lastPathRef = useRef(pagePath);
    useEffect(() => {
        if (pagePath === lastPathRef.current) return;
        lastPathRef.current = pagePath;
        // While a step works the chat is its own: the session hears of the page with the next message after it.
        if (dismissedRef.current || handoff || !pageLabel || !agent.activity.some((entry) => entry.kind === 'user')) return;
        agent.note(interpolate(t.pageChanged, { page: pageLabel }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pagePath]);

    const handleResult = (r: unknown) => {
        if (r && typeof r === 'object' && (r as { kind?: string }).kind === 'handoff') {
            stepModelRef.current = agent.selectedModel || modelRef.current || undefined;
            stepRef.current = true;
            setHandoff(r as OrchestratorHandoff);
            // Il lavoro dell'orchestratore è finito qui — libera subito ORCHESTRATOR_TASK_ID
            // (invece di aspettare lo smontaggio, che con questo componente non avviene mai
            // finché pendingGoal resta impostato) cosi un futuro startOrchestrator() vede
            // correttamente "nessuna conversazione in corso" invece di restare bloccato per il
            // resto della sessione su questa, già conclusa (bug osservato, vedi piano). Il
            // SubagentRunner montato sotto non è toccato: ha un id/task proprio, indipendente.
            sidebar.closeTask(ORCHESTRATOR_TASK_ID);
        }
    };

    useEffect(() => {
        if (startedRef.current || !readyToStart) return;
        startedRef.current = true;
        // `model: modelRef.current` overrides `selectedModel` for THIS run() call only (see the
        // comment on modelRef above and useAgent.ts's own doc comment on `opts.model`) — a
        // setSelectedModel() here wouldn't commit in time for run() to read it in the same
        // effect. But that override is scoped to this one call: every later interaction — the
        // "Riprova" button, any follow-up sendMessage(), a later round-trip of a NEW run() — reads
        // `agent.selectedModel` fresh, which without this call still sits at whatever
        // useAIModelCatalog() picked as its own default (a separate instance from the starter
        // composer's, never told about the user's actual choice). Calling it too, alongside the
        // override, costs nothing now and fixes every call after this one — this was the bug: the
        // model the user picked silently reverted to the provider default the moment the
        // conversation needed a second API call (a retry, a tool round-trip, anything past the
        // opening message).
        if (modelRef.current) agent.setSelectedModel(modelRef.current);
        if (reasoningRef.current && !resume) agent.setReasoning(reasoningRef.current);
        // CR-033: a session reopened from the history: its chat goes on from where it was, with where the person is now.
        if (resume) {
            void agent.resume(paramsNow(), { history: resume.history, activity: resume.activity as never, ...(resume.reasoning ? { reasoning: resume.reasoning } : {}), ...(resume.model ? { model: resume.model } : {}) }).then(() => {
                if (note) agent.absorb([], note);
            });
            return;
        }
        // pageContext letto QUI, non prima — "dove si trova l'utente" al momento in cui la
        // conversazione parte davvero, non a mount-time del componente (che potrebbe precedere
        // di un istante la registrazione del contesto da parte della pagina chiamante).
        void agent.run(
            paramsNow(),
            { attachments: attachmentsRef.current, model: modelRef.current, openingMessage: userGoal },
        ).then((r) => { if (r) handleResult(r); });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [readyToStart]);

    // Il pannello Agentico è l'UNICA UI per qualunque subagent — se il gate fosse su
    // canContinue, senza un provider AI configurato (o prima che
    // il catalogo modelli si risolva) il task non comparirebbe MAI — il pannello si aprirebbe
    // vuoto, indistinguibile da "non è successo niente". Il task si registra quindi subito, a
    // ogni cambiamento rilevante di stato, e mostra il fallback deterministico se l'AI non è
    // disponibile invece di sparire.
    useEffect(() => {
        // CR-033: while a step works, the panel shows it; the session comes back when the step ends.
        if (dismissedRef.current || handoff) return;
        sidebar.openTask({
            id: ORCHESTRATOR_TASK_ID, title: 'Agentico', icon: 'bot', agent, onApplied: handleResult, turnParams: paramsNow,
            // CR-033: saved at every turn: "new chat" asks nothing, the history marks it.
            chat: { subagentId: ORCHESTRATOR_CHAT_ID, entityId: sessionIdRef.current }, savedToDisk: true, followsPage: true,
            loadedTools, onUnloadTool: loadedStore.remove,
            ...(threadRef.current ? { thread: threadRef.current } : {}),
            ...(speakerRef.current ? { speaker: speakerRef.current } : {}),
            composerCommands: slashCommands,
            scopedSubagentId: scopedSubagentIdRef.current,
            // Il carry-over (vedi PendingCarryOver in AgenticoContext.tsx) va prepeso GIÀ QUI,
            // non solo sul SubagentRunner post-handoff
            // più sotto — altrimenti il trascritto precedente sparisce per tutta la durata del
            // turno di raccolta parametri dell'orchestratore stesso (il "Sto pensando..." che
            // parte SUBITO dopo l'invio) e riappare solo se/quando arriva un handoff, bug
            // segnalato: "appena premo invio la chat precedente non c'è più".
            precedingActivity: carryOverRef.current?.activity,
            onDismiss: () => {
                if (stepRef.current) return;
                dismissedRef.current = true;
                if (agent.running) agent.stop();
                sidebar.closeTask(ORCHESTRATOR_TASK_ID);
            },
        });
        // BUG FISSATO: `agent.modelsByProvider`/`agent.hasProviders` mancavano da questo array —
        // il catalogo modelli si popola in modo asincrono (useAIModelCatalog dentro useAgent) e
        // quell'aggiornamento non faceva mai ri-registrare l'`agent` fresco in sidebar.openTask,
        // finché non cambiava anche uno degli altri campi osservati. Il task restava agganciato
        // per sempre allo snapshot di `agent` preso all'ultimo re-render "rilevante" precedente —
        // con `modelsByProvider` ancora vuoto se il catalogo non si era risolto in tempo — e la
        // tendina di selezione modello in Agentico spariva per l'intera durata della
        // conversazione, anche dopo che il catalogo (verificato via localStorage `ai.models.*`)
        // aveva correttamente 73 modelli disponibili.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [agent.activity, agent.running, agent.error, agent.canContinue, agent.selectedModel, agent.modelsByProvider, agent.hasProviders, sidebar.openTask, loadedTools, handoff, scopeRevision, slashCommands]);

    // A startOrchestrator() while this chat is open (see AgenticoContext.pendingFollowUp): what the
    // page asked becomes this chat's (its destinations, its subagent) and its goal the person's next
    // message, sent once the chat has started and no turn runs. A request older than this runner
    // (the one current at its mount) is not this chat's.
    const followUpSeenRef = useRef(sidebar.pendingFollowUp?.id);
    const queuedFollowUpRef = useRef<PendingFollowUp | null>(null);
    useEffect(() => {
        const request = sidebar.pendingFollowUp;
        if (!request || request.id === followUpSeenRef.current) return;
        followUpSeenRef.current = request.id;
        if (request.extraDestinations?.length) {
            const added = new Set(request.extraDestinations.map((destination) => destination.id));
            extraDestinationsRef.current = [...(extraDestinationsRef.current ?? []).filter((destination) => !added.has(destination.id)), ...request.extraDestinations];
        }
        if (request.scopedSubagentId && request.scopedSubagentId !== scopedSubagentIdRef.current) {
            scopedSubagentIdRef.current = request.scopedSubagentId;
            setScopeRevision((value) => value + 1);
        }
        queuedFollowUpRef.current = request;
    }, [sidebar.pendingFollowUp]);
    const startedChat = agent.activity.length > 0;
    useEffect(() => {
        const request = queuedFollowUpRef.current;
        if (!request || !startedChat || agent.running || handoff || dismissedRef.current) return;
        queuedFollowUpRef.current = null;
        void agent.sendMessage(request.goal, { attachments: request.attachments, params: paramsNow() }).then((r) => { if (r) handleResult(r); });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sidebar.pendingFollowUp, startedChat, agent.running, handoff]);

    const saveSession = () => {
        if (!sidebar.scope) return;
        const snap = agent.snapshot();
        if (!snap) return;
        const activity = [...(carryOverRef.current?.activity ?? []), ...snap.activity];
        if (!chatHasPersonMessage({ activity })) return;
        saveEntityChat({
            scopeId: sidebar.scope.id, subagentId: ORCHESTRATOR_CHAT_ID, entityId: sessionIdRef.current, params: { ...(threadRef.current ? { thread: threadRef.current } : {}), ...(backRef.current ? { back: backRef.current } : {}) }, title: '',
            history: snap.history, activity,
            // CR-065: the effort chosen for the chat.
            ...(snap.reasoning ? { reasoning: snap.reasoning } : {}),
            // CR-089: and its model.
            ...(snap.model ? { model: snap.model } : {}),
        });
    };

    // CR-033: the session saved at every turn (when the person writes and when the reply is there), titled once
    // the first reply is there; a session where the person never wrote is not kept (CR-011).
    const wasRunningRef = useRef(false);
    const turnStartRef = useRef(0);
    useEffect(() => {
        const started = !wasRunningRef.current && agent.running;
        const ended = wasRunningRef.current && !agent.running;
        wasRunningRef.current = agent.running;
        if (started) turnStartRef.current = Date.now();
        // CR-060: the sub agents chosen with "/" before this turn were for it: unloaded now.
        if (ended) {
            for (const [id, { at }] of chosenRef.current) {
                if (at > turnStartRef.current) continue;
                chosenRef.current.delete(id);
                loadedStore.remove(id);
            }
        }
        if ((!started && !ended) || !sidebar.scope) return;
        if (resumingRef.current) {
            if (ended) resumingRef.current = false;
            return;
        }
        saveSession();
        if (ended) void titleChat(ORCHESTRATOR_CHAT_ID, sessionIdRef.current, agent.selectedModel);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [agent.running]);

    // CR-033: a step ended: its messages join the session, a line says how it went, the model hears of it with the
    // next message, and the chat is the session's again. Saved at once (no turn of the session ran).
    const [stepSaveNonce, setStepSaveNonce] = useState(0);
    const handleStepEnd = (step: { activity: AgentActivityEntry[]; entityId?: string; href?: string }) => {
        const label = (handoff && findSubagentManifest(handoff.subagentId)?.label) || handoff?.subagentId || '';
        const prompts = getAgenticoPrompts();
        const outcomeForModel = step.entityId
            ? interpolate(prompts.stepSaved ?? 'its result was saved as "{id}"', { id: step.entityId })
            : prompts.stepClosed ?? 'the person closed it without saving its result';
        agent.absorb(step.activity, interpolate(prompts.stepEnded ?? '[The step "{label}" ended: {outcome}.]', { label, outcome: outcomeForModel }));
        agent.note(interpolate(t.stepDone, { label, outcome: step.entityId ? interpolate(t.stepSaved, { id: step.entityId }) : t.stepClosed }), step.href);
        stepRef.current = false;
        setHandoff(null);
        setStepSaveNonce((value) => value + 1);
    };
    useEffect(() => {
        if (stepSaveNonce) saveSession();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [stepSaveNonce]);

    // CR-089: the model or the effort chosen for the chat changed: saved at once, not with the next turn.
    const choice = agent.snapshot();
    const choiceKey = `${choice?.model ?? ''}|${choice?.reasoning ?? ''}`;
    const savedChoice = useRef(choiceKey);
    useEffect(() => {
        if (choiceKey === savedChoice.current) return;
        savedChoice.current = choiceKey;
        if (agent.running || resumingRef.current) return;
        saveSession();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [choiceKey]);

    useEffect(() => {
        return () => { sidebar.closeTask(ORCHESTRATOR_TASK_ID); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sidebar.closeTask]);

    // Ricalcolato SOLO quando agent.activity cambia davvero (carryOverRef.current è un ref,
    // stabile per tutta la vita del componente dopo il mount) — uno spread nudo qui creava un
    // array NUOVO a ogni render di questo componente, che SubagentRunner tiene nelle sue
    // dependency dell'effect di registrazione (sidebar.openTask): una reference sempre "diversa"
    // faceva ripartire quell'effect a ogni render, che aggiornando il context ri-renderizzava
    // anche questo componente, ricreando lo spread da capo — loop infinito ("Maximum update
    // depth exceeded", bug segnalato).
    const combinedPrecedingActivity = useMemo(
        () => [...(carryOverRef.current?.activity ?? []), ...agent.activity],
        [agent.activity],
    );

    if (!handoff) return null;
    const manifest = findSubagentManifest(handoff.subagentId);
    if (!manifest) return null;
    return (
        <SubagentRunner
            manifest={manifest} params={handoff.params}
            extraDestinations={extraDestinationsRef.current}
            model={stepModelRef.current}
            onStepEnd={handleStepEnd}
            // Se c'è un carry-over (stesso subagent, tab precedente ancora aperta), riusa il
            // SUO id — il nuovo SubagentRunner aggiorna quella tab in place invece di aprirne
            // una seconda — e prepende la SUA intera conversazione (già comprensiva del suo
            // stesso precedingActivity) prima di quella di questo giro. Senza carry-over,
            // comportamento invariato: id fresco, solo il transcript di QUESTO orchestratore.
            taskId={carryOverRef.current?.taskId}
            precedingActivity={combinedPrecedingActivity}
        />
    );
}
