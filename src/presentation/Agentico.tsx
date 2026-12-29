import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActionButton, Badge, Chatbot, Dropdown, DropdownItem, Form, Icon, Identicon, ImageAvatar, Input, Modal, ModalYesNo, describeAIModel, interpolate, useFormController, useI18n } from '@llmnative/react';
import type { AIModelDescriptor, ChatbotModelOption } from '@llmnative/react';
import type { AgentModelGroupBadge } from '../domain/agentDefinition';
import { useAgentico } from './AgenticoContext';
import { AgentActivityLog, QuestionsPart, findDockedQuestions, type AgentActivityLogQuestions, type UserMessageActions } from './AgentActivityLog';
import { AgenticoResizeHandle } from './AgenticoResizeHandle';
import { AGENTICO_WIDTH, usePanelWidth, type AgenticoPanelSize } from './panelWidth';
import { AgenticoToggle } from './AgenticoToggle';
import { OrchestratorRunner } from './OrchestratorRunner';
import { useSlashSubagents, withSlashChoice } from './slashSubagents';
import { leaveNewChatSubagent, newChatSubagent, newChatSubagentLeft, onNewChatChange, slashNameOf, slashStartOf } from '../domain/subagentRegistry';
import { useAgentModelChoice } from './agentStart';
import { SubagentRunner } from './SubagentRunner';
import { ManualEntryRunner } from './ManualEntryRunner';
import { EarlierSessions } from './EarlierSessions';
import { useShowThreadEvents, useThreadEvents } from './ThreadEvents';
import { ObjectEventsContext, useObjectEvents, useObjectRuns } from './ObjectTurns';
import { followedObjects } from '../domain/workflowObjectRuns';
import { ORCHESTRATOR_TASK_ID } from './AgenticoContext';
import type { AgenticoTask } from './AgenticoContext';
import type { AgentActivityEntry } from './useAgent';
import { newSessionId, type ChatAuthor, type EntityChatSnapshot } from '../domain/entityChatStore';
import { chatTranscript, joinedActivity, joinedAgents } from '../domain/chatTranscript';
import { getAgenticoPrompts } from '../domain/prompts';
import { useAgenticoI18n } from '../i18n';
import { useAIModelCatalog } from './useAIModelCatalog';
import type { SubagentUsageCard } from '../domain/subagentUsageCard';
import { findSubagentManifest } from '../domain/subagentRegistry';
import { authorLabel } from '../domain/subagentManifest';
import { forgetChatPackages, setChatPackagesChat } from '../domain/chatPackages';
import { ORCHESTRATOR_CHAT_ID, chatStartedAt, chatTitle, entityChatTaskId, listEntityChats, onEntityChatsChange, removeEntityChat, renameEntityChat } from '../domain/entityChatStore';
import { useChatTitles } from './chatTitles';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { useAgenticoHarness } from './harnessContext';
import { SaveFooter } from './saveState';
import { AgenticoSettingsModal, useHasAgenticoSettings } from './AgenticoSettingsModal';
import { ChatModelPicker } from './ChatModelPicker';
import type { AgenticoEffort } from './ModelEffortPicker';

export { AGENTICO_WIDTH };

/** Props of the panel (CR-005): its width, which the person changes by dragging its inner edge. */
export interface AgenticoProps {
    /** Width when nothing is stored, and after a double click on the edge. Default `AGENTICO_WIDTH` (420 px). */
    defaultWidth?: number;
    /** Narrowest width, in px. Default 320. */
    minWidth?: number;
    /** Widest width: px, or a share of the viewport (`'60vw'`, the default). */
    maxWidth?: AgenticoPanelSize;
    /** The current width, whenever it changes (e.g. for the `rightInset` of a Modal beside the panel). */
    onWidthChange?: (width: number) => void;
}

/** `modelsByProvider` di useAgent è raggruppato per provider — Chatbot vuole una lista
 * piatta `{label, value, pricing, group}`, stesso appiattimento che il framework fa internamente
 * in usePromptCapabilities per il proprio model picker (Prompt.tsx). `group` = nome del provider
 * (header sticky nel picker), quindi `label` è solo il modello (CR-098: il suo nome, con l'id come `detail`). `pricing: null` = prezzo
 * cercato ma non trovato: il picker lo segnala sulla riga invece di tacere. */
/** CR-097: what an agent picked with "/" in a chat with messages hears first (`prompts.agentJoined`). */
const JOINED_NOTE = '[Until now the person talked in this chat with {agents}: you did not take part. What was said:\n\n{transcript}\n\nNow the person turns to you in this chat: go on from there.]';

function flattenModelOptions(modelsByProvider: Record<string, AIModelDescriptor[]>, catalogGroup?: (provider: string, label: string) => { group: string; badge?: AgentModelGroupBadge }): ChatbotModelOption[] {
    return Object.values(modelsByProvider).flat().map((m) => {
        // Next to the models of an executor (CR-009): the group and badge it gives the catalog.
        const named = catalogGroup?.(m.provider, m.providerLabel ?? m.provider);
        const option = {
            // CR-098: the name of models.dev with the id as its detail (framework CR-175); the id without a name.
            ...describeAIModel(m),
            value: m.id,
            pricing: m.pricing ?? null,
            group: named?.group ?? m.providerLabel ?? m.provider,
            ...(named?.badge ? { groupBadge: named.badge } : {}),
        };
        return option;
    });
}

/** Composer del follow-up — monta `Chatbot` (CR-071, `@llmnative/react`): stesso widget di
 * `Prompt` in modalità RUN, ma qui il testo digitato è esattamente quello inviato a ogni
 * turno (nessun template autorato/campo risultato separato — quella semantica resta
 * specifica di Prompt). Chatbot si limita a raccogliere testo/allegati/modello e a
 * restituirli via `onSubmit`; la "politica" di cosa farne — chiamare `agent.sendMessage`,
 * accodare il risultato alla history — resta qui, mai responsabilità di Chatbot. */
function AgenticoComposer({ task, editing, onCancelEdit, onSendEdit, openQuestions }: {
    task: AgenticoTask;
    /** CR-088: the questions of the agent the person left to write in their own words: still open, docked again with
     * "Back to the questions" while nothing is written. Meanwhile a message can be sent though their turn waits. */
    openQuestions?: { onBack: () => void };
    /** CR-016: the message of the person being edited: its text in the composer, sent in its place. */
    editing?: AgentActivityEntry | null;
    onCancelEdit?: () => void;
    onSendEdit?: (entry: AgentActivityEntry, text: string) => void;
}) {
    const t = useAgenticoI18n();
    const [text, setText] = useState('');
    const { agent, onApplied, manualEntry } = task;
    // CR-088: a turn that waits for the answers to its questions takes a message instead (it stops, the message goes).
    const running = agent.running && !openQuestions;
    useEffect(() => {
        if (editing) setText(editing.detail ?? '');
    }, [editing]);
    // CR-021: a text the host put in the field (an action of an event: "explain the questions of Leo").
    const { draft, slashChoice, setSlashChoice, closeTask, resumeEntityChat, scope, startSubagent } = useAgentico();
    // CR-086: "/" in the chat of a sub agent: the agents that start a chat of their own.
    const starts = useSlashSubagents(undefined, { onlyStarts: true });
    const isMain = task.id === ORCHESTRATOR_TASK_ID;
    const chosenStart = slashChoice ? slashStartOf(slashChoice) : null;
    // CR-060: the sub agent chosen with "/" goes with the next message of the main chat (a badge until then). CR-086: one
    // that starts a chat of its own, in any chat: the next message starts it in a new chat.
    const choice = isMain || chosenStart ? slashChoice : null;
    const agentModels = useAgentModelChoice(chosenStart);
    const draftSeen = useRef(draft?.nonce ?? 0);
    useEffect(() => {
        if (!draft || draft.nonce === draftSeen.current) return;
        draftSeen.current = draft.nonce;
        setText(draft.text);
    }, [draft]);

    const handleSubmit = (payload: { text: string; files: File[]; model: string }) => {
        setText('');
        if (editing && onSendEdit) { onSendEdit(editing, payload.text); return; }
        // Percorso "senza AI" (vedi ManualEntryRunner/SubagentManifest.manualEntry) — il testo
        // costruisce i parametri DIRETTAMENTE, mai una chiamata al modello: niente
        // agent.sendMessage qui, `manualEntry.onSubmit` gestisce tutto (run con AI disabilitata,
        // auto-apply, log). Allegati/modello ignorati in questo ramo — non c'è alcuna chiamata
        // AI a cui passarli.
        if (manualEntry) { manualEntry.onSubmit(payload.text); return; }
        if (chosenStart) {
            const { params, taskId } = chosenStart.start(payload.text.trim());
            const model = agentModels ? agentModels.model : undefined;
            const reasoning = agentModels ? agentModels.reasoning : undefined;
            setSlashChoice(null);
            // CR-097: a chat with messages goes on with the agent: they stay above (each under who wrote it), and the
            // agent hears what was said with the first message.
            const before = joinedActivity([...(task.precedingActivity ?? []), ...task.agent.activity], task.speaker);
            const answered = task.speaker ? authorLabel(task.speaker) : 'Agentico';
            const note = before.length > 0 ? interpolate(getAgenticoPrompts().agentJoined ?? JOINED_NOTE, {
                agents: joinedAgents(before).join(', ') || answered,
                transcript: chatTranscript(before, { person: t.transcriptPerson, agent: answered }),
            }) : undefined;
            startSubagent(chosenStart.subagentId, params, {
                ...(note ? { precedingActivity: before, note } : {}),
                openingMessage: payload.text.trim(),
                ...(taskId ? { taskId } : {}),
                ...(payload.files.length > 0 ? { attachments: payload.files } : {}),
                ...(model ? { model } : {}),
                ...(reasoning ? { reasoning } : {}),
            });
            return;
        }
        // CR-033: the session follows the page: the message goes with where the person is now.
        const params = task.turnParams?.();
        const sent = withSlashChoice(payload.text, choice);
        if (choice) setSlashChoice(null);
        void agent.sendMessage(sent, { attachments: payload.files, model: payload.model, ...(params ? { params: params as never } : {}) }).then((result) => {
            if (result) onApplied(result);
        });
    };

    // BUG FISSATO: senza questa condizione, `selectedModel === ''` (nessun default automatico
    // più, vedi useAIModelCatalog.ts) non impediva comunque l'invio — il messaggio partiva con
    // `model: ''`, e `AIProvider.complete()` (framework, shared.ts:242, `request.model ||
    // this.defaultModel`) rimetteva dentro il default hardcoded silenziosamente, vanificando la
    // scelta esplicita richiesta all'utente. Bloccare qui l'invio finché un provider esiste ma
    // nessun modello è ancora selezionato è l'unico modo per far sì che quel fallback non scatti
    // mai più nei flussi Agentico. Nessuna chiamata AI in un task `manualEntry` (vedi handleSubmit
    // sopra): la scelta modello non ha senso qui, non deve mai bloccare l'invio.
    // A remote task (CR-003) answers with its own agent: no attachments, and its models are the
    // ones its executor offers (none = no picker), never required.
    const noModel = Boolean(manualEntry) || (agent.remote && agent.remoteModels.length === 0);
    // Alongside the AI catalog (CR-009): the models of the executor first, then the catalog's.
    const onExecutor = agent.alongside && agent.remoteModels.some((option) => option.value === agent.selectedModel);
    const modelRequired = !noModel && !agent.remote && !onExecutor && agent.hasProviders && !agent.selectedModel;
    const models: ChatbotModelOption[] = noModel ? [] : agent.remote ? agent.remoteModels
        : agent.alongside ? [...agent.remoteModels, ...flattenModelOptions(agent.modelsByProvider, agent.catalogGroup)]
        : flattenModelOptions(agent.modelsByProvider);
    // CR-086: while an agent that starts a new chat is chosen, the picker is for it.
    const pickerModels: ChatbotModelOption[] = agentModels ? agentModels.models : models;
    const pickerModel = agentModels ? agentModels.model : noModel ? '' : agent.selectedModel;
    const changeModel = agentModels ? agentModels.setModel : agent.setSelectedModel;
    const commands = isMain ? task.composerCommands : [...(task.composerCommands ?? []), ...starts];

    // The agent the chat talks to, for the whole chat (not only the new one): its X closes the chat with it, and a new
    // chat starts with the orchestrator. In the main chat, the sub agent chosen with "/".
    // The chat goes on with Agentico: the same messages (those of the agent named), its cards and their events; the
    // model hears what was said with the next message; "/" chooses another agent.
    const leave = () => {
        const speaker = task.speaker;
        // The subagent of a new chat here is this agent: a new chat no longer starts with it.
        const start = newChatSubagent();
        if (start && start.label === speaker?.name) leaveNewChatSubagent(start.subagentId, start.label);
        const activity = [...(task.precedingActivity ?? []), ...task.agent.activity]
            .map((entry) => (entry.kind === 'thinking' && speaker && !entry.author ? { ...entry, author: speaker } : entry));
        if (!scope || !speaker || !activity.some((entry) => entry.kind === 'user')) { closeTask(task.id); return; }
        const entityId = newSessionId();
        const left = listEntityChats(scope.id).find((chat) => entityChatTaskId(chat.subagentId, chat.entityId) === task.id);
        const prompts = getAgenticoPrompts();
        const name = speaker.role ? `${speaker.name} (${speaker.role})` : speaker.name;
        const note = interpolate(prompts.agentLeft ?? '[Until now the person talked in this chat with {agent}. What was said:\n\n{transcript}\n\nFrom now on you answer.]', {
            agent: name,
            transcript: chatTranscript(activity, { person: t.transcriptPerson, agent: name }),
        });
        resumeEntityChat(ORCHESTRATOR_CHAT_ID, entityId, {
            scopeId: scope.id, subagentId: ORCHESTRATOR_CHAT_ID, entityId, title: '', savedAt: Date.now(),
            params: {
                ...(task.thread ? { thread: task.thread } : {}),
                // The chat of the agent left: "/" goes back to it.
                ...(left ? { back: { subagentId: left.subagentId, entityId: left.entityId, name: speaker.name, ...(speaker.role ? { role: speaker.role } : {}), ...(speaker.group ? { group: speaker.group } : {}) } } : {}),
            },
            history: [], activity: activity as EntityChatSnapshot['activity'],
        }, { note });
    };
    const header = choice ? slashBand(choice, () => setSlashChoice(null), chosenStart)
        : task.speaker && task.id !== ORCHESTRATOR_TASK_ID ? <AgentBand author={task.speaker} onLeave={leave} /> : null;

    return (
        <>
        {openQuestions && !editing && !text.trim() && (
            <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                <Icon name="list-checks" size={12} className="shrink-0" />
                <ActionButton label={t.backToQuestions} variant="link" className="p-0 text-xs" onClick={openQuestions.onBack} />
            </div>
        )}
        {editing && (
            <div className="mb-2 flex items-center gap-2 text-xs text-muted-foreground">
                <Icon name="pencil" size={12} className="shrink-0" />
                <span className="flex-1">{t.editingMessage}</span>
                <ActionButton label={t.cancelEdit} variant="link" className="p-0 text-xs" onClick={() => { setText(''); onCancelEdit?.(); }} />
            </div>
        )}
        {task.loadedTools && task.loadedTools.length > 0 && (
            // CR-033: the tools loaded on request, for the rest of the session (D2), each one can be taken away.
            <div className="mb-2 flex flex-wrap items-center gap-1" data-loaded-tools="">
                {task.loadedTools.map((tool) => (
                    <span key={tool.name} className="inline-flex items-center gap-0.5">
                        <Badge variant="light">{tool.label}</Badge>
                        {task.onUnloadTool && (
                            <ActionButton icon="x" variant="link" className="p-0" ariaLabel={interpolate(t.unloadTool, { name: tool.label })} title={interpolate(t.unloadTool, { name: tool.label })} onClick={() => task.onUnloadTool?.(tool.name)} />
                        )}
                    </span>
                ))}
            </div>
        )}
        <Chatbot
            value={text}
            onChange={setText}
            placeholder={manualEntry?.prompt ?? t.messagePlaceholder}
            running={running}
            onStop={agent.stop}
            disabled={(!text.trim() && (!choice || Boolean(chosenStart))) || (agentModels ? !agentModels.model : !chosenStart && modelRequired)}
            onSubmit={handleSubmit}
            // On the models of an executor only when it takes files (CR-017).
            attachments={chosenStart ? startTakesFiles(chosenStart.subagentId) : !manualEntry && (agent.remote || onExecutor ? agent.executorAttachments : true)}
            models={pickerModels}
            selectedModel={pickerModel}
            actions={task.composerActions}
            commands={commands}
            // CR-060: in the main chat the commands are the sub agents: a button opens them too (framework CR-165); CR-086:
            // in the chat of a sub agent when an agent starts a chat of its own here.
            {...(isMain || starts.length ? { commandsButton: { label: t.slashSubagents } } : {})}
            // The search on top of "/" (framework CR-168), whatever the number of agents.
            commandsSearchable
            onModelChange={changeModel}
            modelPlaceholder={t.selectModelPlaceholder}
            // CR-065: the picker of Agentico, the effort of this chat at its foot (framework CR-169); CR-086: the agent
            // chosen to start a new chat, its models and effort.
            modelPicker={<ChatModelPicker models={pickerModels} model={pickerModel} onModelChange={changeModel} reasoning={agentModels ? agentModels.reasoning : agent.reasoning} onReasoningChange={agentModels ? agentModels.setReasoning : agent.setReasoning} placeholder={t.selectModelPlaceholder} />}
            {...(header ? { header } : {})}
            minHeight={44}
            maxHeight={220}
        />
        </>
    );
}

/** CR-086: whether the agent chosen to start a chat takes files with its first message (an executor only when it says so). */
function startTakesFiles(subagentId: string): boolean {
    const manifest = findSubagentManifest(subagentId);
    // CR-091: an agent chat takes files with its messages.
    if (manifest?.agentChat) return true;
    const executor = manifest?.definition.executor;
    return executor && !executor.alongside ? executor.attachments === true : true;
}

/** Il composer quando non c'è ancora un task attivo — il testo AVVIA una conversazione
 * (useAgentico().startOrchestrator) invece di proseguirla, quindi non c'è ancora un `agent`
 * da cui leggere il catalogo modelli: usa useAIModelCatalog direttamente (stessa fonte dati
 * di useAgent, vedi quel file) cosi la scelta del modello è possibile ANCHE prima che
 * l'orchestratore parta, non solo nei turni di follow-up. */
/** CR-060: the sub agent chosen with "/" for the next message: its name as a badge, taken away with its ×. */
/**
 * The agent the chat talks to, as the band at the top of the composer (framework CR-167): its picture, its name and what
 * it is in brackets, and the X to leave it. The sub agent chosen with "/" (CR-060) and the one a new chat starts with
 * (CR-061) have it too.
 */
function AgentBand({ author, slash, onLeave }: { author: ChatAuthor; slash?: string; onLeave?: () => void }) {
    const t = useAgenticoI18n();
    const name = authorLabel(author);
    const leave = interpolate(t.leaveAgent, { name: author.name });
    return (
        <span className="flex min-w-0 flex-1 items-center gap-2" data-agent-band="" {...(slash ? { 'data-slash-choice': slash, title: `/${slashNameOf(slash)}` } : {})}>
            {/* The picture only: its name is beside it. */}
            <span className="flex shrink-0" aria-hidden="true">
                {author.avatarUrl ? <ImageAvatar src={author.avatarUrl} alt="" width={18} height={18} /> : <Identicon value={author.name} size={18} />}
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
            {onLeave && <ActionButton icon="x" variant="link" className="p-0 text-muted-foreground hover:text-foreground" ariaLabel={leave} title={leave} onClick={onLeave} />}
        </span>
    );
}

/** The band of the sub agent chosen with "/": its name; its X takes the choice away. */
/** The band of the agent chosen with "/": CR-097, the name and role its start gives (the page names it), else its label. */
function slashBand(id: string, onRemove: () => void, start?: { label: string; role?: string } | null) {
    const author: ChatAuthor = start ? { name: start.label, ...(start.role ? { role: start.role } : {}) } : { name: findSubagentManifest(id)?.label ?? slashNameOf(id) };
    return <AgentBand author={author} slash={id} onLeave={onRemove} />;
}

function AgenticoStarterComposer() {
    const { startOrchestrator, startSubagent, slashChoice, setSlashChoice } = useAgentico();
    const t = useAgenticoI18n();
    const [text, setText] = useState('');
    // CR-060: "/" chooses a sub agent here too; the session loads it when it starts.
    const commands = useSlashSubagents();
    const { hasProviders, modelsByProvider, selectedModel, setSelectedModel } = useAIModelCatalog();
    // CR-024: the models of the harness of the host, before the catalog's.
    const harness = useAgenticoHarness();
    // CR-061: the subagent the app starts a new chat with here (read again when the app says it changed); its badge
    // taken away, or another chosen with "/", the chat starts with the orchestrator.
    const [primary, setPrimary] = useState(newChatSubagent);
    // Left with the X of its band (here or in the chat with it): until the app answers with another one.
    const [primaryOff, setPrimaryOff] = useState(() => newChatSubagentLeft(primary));
    useEffect(() => onNewChatChange(() => {
        const next = newChatSubagent();
        setPrimaryOff(newChatSubagentLeft(next));
        setPrimary(next);
    }), []);
    // CR-086: a sub agent chosen with "/" that starts a chat of its own: it, not the orchestrator.
    const chosenStart = slashChoice ? slashStartOf(slashChoice) : null;
    const startsWith = chosenStart ?? (!slashChoice && !primaryOff ? primary : null);
    // CR-086: an agent with the models of the runner: those, with what its project chose for it first.
    const agentModels = useAgentModelChoice(startsWith);

    // CR-065: the effort chosen for the chat this composer starts.
    const [startReasoning, setStartReasoning] = useState<AgenticoEffort | undefined>(undefined);
    const handleSubmit = (payload: { text: string; files: File[]; model: string }) => {
        if (startsWith) {
            const goal = payload.text.trim();
            if (!goal) return;
            const { params, taskId } = startsWith.start(goal);
            const model = agentModels ? agentModels.model : payload.model;
            const reasoning = agentModels ? agentModels.reasoning : startReasoning;
            startSubagent(startsWith.subagentId, params, {
                openingMessage: goal,
                ...(taskId ? { taskId } : {}),
                ...(payload.files.length > 0 ? { attachments: payload.files } : {}),
                ...(model ? { model } : {}),
                ...(reasoning ? { reasoning } : {}),
            });
            if (chosenStart) setSlashChoice(null);
            setText('');
            return;
        }
        if (!payload.text.trim() && !slashChoice) return;
        const goal = withSlashChoice(payload.text.trim(), slashChoice);
        setSlashChoice(null);
        startOrchestrator(goal, {
            attachments: payload.files.length > 0 ? payload.files : undefined,
            model: payload.model || undefined,
            ...(startReasoning ? { reasoning: startReasoning } : {}),
        });
        setText('');
    };

    // Stesso motivo di AgenticoComposer sopra: senza questo, l'avvio partirebbe con
    // `model: undefined` e farebbe scattare comunque il default hardcoded del provider dentro
    // AIProvider.complete().
    const modelRequired = agentModels ? !agentModels.model : hasProviders && !selectedModel;
    const startModels = agentModels ? agentModels.models : [...(harness?.models() ?? []), ...flattenModelOptions(modelsByProvider)];
    const startModel = agentModels ? agentModels.model : selectedModel;
    const changeModel = agentModels ? agentModels.setModel : setSelectedModel;

    return (
        <>
        <Chatbot
            value={text}
            onChange={setText}
            placeholder={t.orchestratorStarterPlaceholder}
            disabled={(!text.trim() && (!slashChoice || Boolean(chosenStart))) || modelRequired}
            onSubmit={handleSubmit}
            attachments={startsWith ? startTakesFiles(startsWith.subagentId) : true}
            commands={commands}
            commandsButton={{ label: t.slashSubagents }}
            commandsSearchable
            models={startModels}
            selectedModel={startModel}
            onModelChange={changeModel}
            modelPlaceholder={t.selectModelPlaceholder}
            modelPicker={<ChatModelPicker models={startModels} model={startModel} onModelChange={changeModel} reasoning={agentModels ? agentModels.reasoning : startReasoning} onReasoningChange={agentModels ? agentModels.setReasoning : setStartReasoning} placeholder={t.selectModelPlaceholder} />}
            {...(slashChoice ? { header: slashBand(slashChoice, () => setSlashChoice(null), chosenStart) }
                : startsWith ? { header: <AgentBand author={{ name: startsWith.label, ...(startsWith.role ? { role: startsWith.role } : {}) }} onLeave={() => leaveNewChatSubagent(startsWith.subagentId, startsWith.label)} /> }
                : {})}
            minHeight={44}
            maxHeight={220}
        />
        </>
    );
}

/** CR-011: renames a saved chat; an empty title gives it back the automatic one. */
function RenameChatModal({ chat, onClose }: { chat: ReturnType<typeof listEntityChats>[number]; onClose: () => void }) {
    const t = useAgenticoI18n();
    const form = useFormController();
    // What the field holds now: saved by the button of the modal, changed or not.
    const rename = () => {
        renameEntityChat(chat.scopeId, chat.subagentId, chat.entityId, String(form.record?.title ?? chatTitle(chat)), 'person');
        onClose();
        return Promise.resolve(true);
    };
    return (
        <Modal title={t.renameChat} size="sm" onClose={onClose} footer={<SaveFooter dirty={String(form.record?.title ?? chatTitle(chat)) !== chatTitle(chat)} onSave={rename} onCancel={onClose} />}>
            <Form appearance="empty" controller={form} defaultValues={{ title: chatTitle(chat) }} footer={false}>
                <Input name="title" label={t.chatTitleLabel} placeholder={chat.title} />
                <p className="text-xs text-muted-foreground">{t.chatTitleHint}</p>
            </Form>
        </Modal>
    );
}

/** "2 h ago": how long ago, in the language of the app (CR-003). */
function relativeTime(at: number, locale: string, now = Date.now()): string {
    const seconds = Math.round((at - now) / 1000);
    const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
    for (const [unit, size] of [['day', 86_400], ['hour', 3_600], ['minute', 60]] as const) {
        if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
    }
    return format.format(0, 'minute');
}

/** Card "pronto per una nuova istanza di X" — render deterministico della stessa
 * SubagentUsageCard passata al modello via pageContext (vedi useAgenticoPageContext, usata da
 * pagine come redirects/ToolPage.tsx), qui come lista scansionabile di campi invece che come
 * frase di prosa: un
 * badge required/optional per campo, non un paragrafo da cui l'utente (o un LLM) deve dedurre
 * cosa serve davvero. Sostituisce il vecchio `<p>{pageContext}</p>` SOLO quando c'è una card —
 * altrove resta il testo semplice (vedi il chiamante). */
function SubagentUsageCardView({ card }: { card: SubagentUsageCard }) {
    const t = useAgenticoI18n();
    // humanSummaryOnly (vedi SubagentCommand.humanSummaryOnly): un comando i cui campi tecnici
    // non rispecchiano come un umano pensa l'input (es. redirects: 4 campi separati ma un umano
    // ragiona in termini di "cosa mando", con una fonte sola spesso sufficiente per più campi)
    // mostra SOLO il racconto in prosa — l'elenco a badge richiesto/opzionale e l'esempio in
    // sintassi CLI implicherebbero erroneamente un modulo da compilare campo per campo.
    if (card.humanSummaryOnly) {
        return (
            <div className="space-y-2 rounded-lg border border-border/60 p-3">
                <p className="text-xs font-medium text-foreground">"{card.label}"</p>
                <p className="text-xs text-muted-foreground">{card.humanSummary}</p>
            </div>
        );
    }

    return (
        <div className="space-y-2 rounded-lg border border-border/60 p-3">
            <p className="text-xs font-medium text-foreground">{interpolate(t.newInstance, { label: card.label })}</p>
            <p className="text-xs text-muted-foreground">{card.humanSummary}</p>
            {card.fields.length > 0 && (
                <ul className="space-y-1">
                    {card.fields.map((f) => (
                        <li key={f.key} className="flex items-start gap-1.5 text-xs">
                            <Badge variant={f.required ? 'primary' : 'secondary'} className="mt-px shrink-0">
                                {f.required ? 'richiesto' : 'opzionale'}
                            </Badge>
                            <span className="min-w-0">
                                <span className="font-mono text-foreground">{f.key}</span>
                                {f.humanDescription ? <span className="text-muted-foreground"> — {f.humanDescription}</span> : null}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
            {card.example && (
                <p className="text-xs text-muted-foreground">Esempio: <span className="font-mono">{card.example}</span></p>
            )}
        </div>
    );
}

/** Messaggio semplice per un anchor componente↔subagent (SubagentComponentContext.userMessage) —
 * sostituisce la card a campi per QUESTO meccanismo: niente badge required/opzionale, il
 * componente vivo si popola da solo quando arriva un risultato (vedi SubagentRunner), non c'è un
 * modulo di parametri da compilare a vista. Più righe se sono ancorati più subagent
 * contemporaneamente (vedi AgenticoContext.anchoredUserMessages). */
function AnchoredUserMessageView({ messages }: { messages: string[] }) {
    return (
        <div className="space-y-2 rounded-lg border border-border/60 p-3">
            {messages.map((m, i) => (
                <p key={i} className="text-xs text-muted-foreground">{m}</p>
            ))}
        </div>
    );
}

/** Dropdown dello storico chat — TUTTE le chat salvate del tenant, mescolate across subagent
 * (theme, redirects, html-to-liquid: la label del subagent nella riga distingue da quale
 * viene), più recenti prima (vedi entityChatStore.listEntityChats). Un semplice filtro
 * testuale locale, non una ricerca full-text: basta per il volume atteso (una entry per
 * entità, non per esecuzione).
 *
 * `Dropdown`/`DropdownItem` del framework, non un overlay scritto a mano — posizionamento,
 * chiusura al click fuori/Escape, portal: tutto già risolto lì, riscriverlo qui sarebbe stato
 * puro doppione (bug corretto: la prima versione di questo pannello aveva un backdrop e un
 * `<button>` grezzi invece di riusare questi componenti). */
function AgenticoHistoryDropdown({
    scopeId, currentTaskId, currentChat, open, onOpenChange, onSelect, onNewChat, onArchivedCurrent,
}: {
    scopeId: string;
    /** The task open in the panel: its chat is marked in the list (CR-003). */
    currentTaskId: string | null;
    /** CR-033: the saved chat of the task open in the panel (a session with the orchestrator). */
    currentChat?: { subagentId: string; entityId: string };
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onSelect: (subagentId: string, entityId: string, snapshot: ReturnType<typeof listEntityChats>[number]) => void;
    onNewChat: () => void;
    /** The chat open in the panel was archived: the panel lets it go. */
    onArchivedCurrent: () => void;
}) {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const [search, setSearch] = useState('');
    // Bumped when a chat is archived, renamed or titled (CR-011), to read the list again.
    const [version, setVersion] = useState(0);
    useEffect(() => onEntityChatsChange(() => setVersion((value) => value + 1)), []);
    const entries = useMemo(() => (open ? listEntityChats(scopeId) : []), [scopeId, open, version]);
    // CR-011: the chat being renamed, in a modal of its own (the menu closes).
    const [renaming, setRenaming] = useState<ReturnType<typeof listEntityChats>[number] | null>(null);
    const isCurrent = (entry: { subagentId: string; entityId: string }) =>
        currentTaskId === entityChatTaskId(entry.subagentId, entry.entityId)
        || (currentChat?.subagentId === entry.subagentId && currentChat.entityId === entry.entityId);

    /** Archives a chat (CR-003): the host first (e.g. it closes a remote session, with its own
     * question if it has one), then off the history. A refusal of the host keeps the chat. */
    const archive = async (entry: ReturnType<typeof listEntityChats>[number]) => {
        const manifest = findSubagentManifest(entry.subagentId);
        const question = await manifest?.confirmArchive?.(entry.entityId, entry.params);
        if (question && !window.confirm(question)) return;
        try {
            await manifest?.onArchive?.(entry.entityId, entry.params);
        } catch {
            return;
        }
        removeEntityChat(scopeId, entry.subagentId, entry.entityId);
        // CR-056: the work areas of its runs on the runner go too.
        void forgetChatPackages(entityChatTaskId(entry.subagentId, entry.entityId));
        if (isCurrent(entry)) onArchivedCurrent();
        setVersion((value) => value + 1);
    };
    const filtered = useMemo(() => {
        const q = search.trim().toLowerCase();
        if (!q) return entries;
        return entries.filter((e) => {
            const label = findSubagentManifest(e.subagentId)?.label ?? e.subagentId;
            return chatTitle(e).toLowerCase().includes(q) || label.toLowerCase().includes(q);
        });
    }, [entries, search]);

    return (
        <>
        <Dropdown
            trigger={{ icon: 'history', title: t.chatHistory }}
            // Il default del tema per un trigger Dropdown è pensato per un select-like button
            // (bordo, sfondo) — questo è un'icona isolata nell'header, stesso trattamento di
            // AgenticoToggle qui accanto: nessun bordo, solo hover.
            triggerClassName="!h-9 !w-9 !p-0 rounded-md bg-transparent text-muted-foreground hover:bg-accent hover:text-foreground"
            open={open}
            onOpenChange={onOpenChange}
            position="end"
            strategy="absolute"
            menuClassName="w-[380px] max-h-[70vh] overflow-y-auto"
            header={
                <div className="flex items-center gap-2 px-1 pb-1.5">
                    <Icon name="search" size={14} className="shrink-0 text-muted-foreground" />
                    <input
                        autoFocus
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder={t.searchChats}
                        className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                    />
                    <ActionButton icon="square-pen" ariaLabel={t.newChat} title={t.newChat} variant="link" className="shrink-0" onClick={onNewChat} />
                </div>
            }
        >
            {filtered.length === 0 ? (
                <p className="px-2 py-3 text-center text-xs text-muted-foreground">
                    {entries.length === 0 ? t.noSavedChats : t.noResults}
                </p>
            ) : (
                filtered.map((entry) => {
                    const manifest = findSubagentManifest(entry.subagentId);
                    const current = isCurrent(entry);
                    return (
                        <DropdownItem
                            key={`${entry.subagentId}:${entry.entityId}`}
                            // The chat open in the panel is marked: the person sees where they are.
                            icon={current ? 'check' : manifest?.icon ?? 'bot'}
                            // The chat open in the panel stands out (its title in the color of the theme).
                            className={current ? 'bg-accent font-semibold text-primary' : undefined}
                            actions={[
                                { icon: 'pencil', label: t.renameChat, onClick: () => { onOpenChange(false); setRenaming(entry); } },
                                { icon: 'archive', label: t.archiveChat, onClick: () => void archive(entry) },
                            ]}
                            onClick={() => onSelect(entry.subagentId, entry.entityId, entry)}
                        >
                            <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                                {/* Its title only (CR-011: written by the model, by the person, else its first
                                    message); which agent it is, on hover and in its icon. */}
                                <span className="min-w-0 truncate" title={`${manifest?.label ?? entry.subagentId} · ${chatTitle(entry)}`}>
                                    {chatTitle(entry)}
                                </span>
                                {/* CR-010: when it started (how the person knows it again); its last message in the tooltip. */}
                                <span
                                    className="shrink-0 text-xs text-muted-foreground"
                                    title={`${t.chatStarted.replace('{at}', new Date(chatStartedAt(entry)).toLocaleString(locale))} · ${t.chatLastMessage.replace('{at}', new Date(entry.savedAt).toLocaleString(locale))}`}
                                >
                                    {relativeTime(chatStartedAt(entry), locale)}
                                </span>
                            </span>
                        </DropdownItem>
                    );
                })
            )}
        </Dropdown>
        {renaming && <RenameChatModal chat={renaming} onClose={() => setRenaming(null)} />}
        </>
    );
}

/** Agentico — il pannello globale, persistente e non-overlay per le sessioni agente — affianca
 * il CMS (che si stringe) invece di coprirlo, cosi la modale che ha avviato l'agente resta
 * aperta e utilizzabile accanto. Header: titolo dell'UNICO task attivo (mai una tab bar — "una
 * chat unica", decisione esplicita: avviarne uno nuovo sostituisce quello in corso, vedi
 * AgenticoContext.openTask) — NESSUNA ×: si apre/chiude solo con AgenticoToggle (nell'Header del
 * CMS, o come `closeSlot` di una Modal right), la stessa icona ovunque, mai una propria qui.
 * Body: lo stesso log di attività del pannello embedded (AgentActivityLog), o un placeholder
 * neutro se non c'è ancora nessun task — il pannello può restare aperto vuoto, non sparisce da
 * solo quando il task finisce. Footer: il composer di follow-up (vedi AgenticoComposer sopra),
 * nascosto quando non c'è un task attivo.
 *
 * Solo la sessione aperta in questa sessione browser (registry in memoria via AgenticoContext)
 * — nessuna persistenza cross-sessione (Fase 3, deferita).
 *
 * Nota sul naming: "Agentico" è il nome dell'orchestratore — questo pannello, il suo contesto
 * (AgenticoContext), il suo toggle (AgenticoToggle) — non degli agenti verticali che esegue
 * (theme-import, html-to-liquid, ...), che restano nel proprio dominio senza questo
 * prefisso: sono contenuto che Agentico orchestra, non parte della sua identità. */
export function Agentico({ defaultWidth, minWidth, maxWidth, onWidthChange }: AgenticoProps = {}) {
    const {
        task, isOpen, pendingGoal, orchestratorRunId, pageContext, pageContextCard,
        anchoredUserMessages, pendingResume, resumeRunId, closeCurrentTask, resumeEntityChat,
        pendingManualEntry, manualEntryRunId, startManualEntry, pendingExtraDestinations,
        pendingResumeWithAI, resumeWithAIRunId, pendingStart, startRunId,
        scope, threadEvents,
    } = useAgentico();

    const t = useAgenticoI18n();
    const bodyRef = useRef<HTMLDivElement | null>(null);
    const [historyOpen, setHistoryOpen] = useState(false);
    // CR-016: the message being edited, and a going back waiting for the person to confirm it.
    const [editing, setEditing] = useState<AgentActivityEntry | null>(null);
    const [goingBack, setGoingBack] = useState<{ entry: AgentActivityEntry; text?: string; steps: string[] } | null>(null);
    useEffect(() => { setEditing(null); setGoingBack(null); }, [task?.id]);
    // CR-056: the chat the runs on the runner are launched from (the work area of their agents).
    const runChat = task?.chat ? entityChatTaskId(task.chat.subagentId, task.chat.entityId) : task?.id;
    useEffect(() => {
        setChatPackagesChat(() => runChat);
        return () => setChatPackagesChat(null);
    }, [runChat]);
    // CR-011: once per scope and session, the saved chats without a title get one.
    useChatTitles(scope?.id);
    const panelWidth = usePanelWidth({ defaultWidth, minWidth, maxWidth, onWidthChange });

    // "Nuova chat" — congeda il task corrente (se c'è) e torna al composer "starter" del
    // contesto attuale, che già riflette dove ci si trova (vedi anchoredUserMessages/
    // pageContext) — nessun significato fisso, cambia da solo in base a dove si è. Un avviso
    // SOLO se la conversazione lasciata indietro non è mai stata salvata (vedi
    // AgenticoTask.savedToDisk): senza salvataggio andrebbe persa per sempre, nessun "torna
    // indietro" per scelta esplicita — una già salvata resta comunque recuperabile dallo
    // storico, quindi scartarla senza chiedere è sicuro.
    const handleNewChat = () => {
        if (task && !task.agent.running && !task.savedToDisk) {
            if (!window.confirm(t.unsavedConversationConfirm)) return;
        }
        closeCurrentTask();
        setHistoryOpen(false);
    };

    // Il transcript dell'orchestratore (se presente) viene PRIMA del log del subagent — vedi
    // AgenticoTask.precedingActivity: una chat unica e continua, mai due task da switchare.
    const displayedActivity = task ? [...(task.precedingActivity ?? []), ...task.agent.activity] : [];
    const activityCount = displayedActivity.length;
    // Punto della timeline in cui interlacciare `panelExtra` (vedi AgenticoTask.panelExtraAnchorIndex)
    // — assente = comportamento invariato, sempre in fondo. Clamp difensivo: un indice ricevuto
    // da un giro precedente potrebbe restare più corto/lungo del log corrente per un frame
    // (es. subito dopo che `stop()`/un nuovo run tronca `agent.activity`).
    const panelExtraAnchorIndex = Math.max(0, Math.min(task?.panelExtraAnchorIndex ?? activityCount, activityCount));
    const activityBeforePanelExtra = displayedActivity.slice(0, panelExtraAnchorIndex);
    const activityAfterPanelExtra = displayedActivity.slice(panelExtraAnchorIndex);
    const hasError = !!(task && !task.agent.running && task.agent.error);
    // CR-019: what happened around this chat (the host's events), from the last message of the session before it
    // (else from its start): among its turns by time, unless the person keeps to the conversation.
    const showEvents = useShowThreadEvents();
    const settingsPanel = useAgenticoSettings();
    const hasSettings = useHasAgenticoSettings();
    const openedAt = useRef<{ id?: string; at: number }>({ at: Date.now() });
    if (openedAt.current.id !== task?.id) openedAt.current = { id: task?.id, at: Date.now() };
    // CR-019: the events of the host from the start of this session (a new chat starts empty: what happened before is
    // at the end of the session before it).
    const eventsFrom = useMemo(() => {
        if (!scope || !task?.thread) return openedAt.current.at;
        const open = listEntityChats(scope.id).find((chat) => entityChatTaskId(chat.subagentId, chat.entityId) === task.id);
        return open ? chatStartedAt(open) : (displayedActivity.find((entry) => entry.at !== undefined)?.at ?? openedAt.current.at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [scope?.id, task?.thread, task?.id, activityCount === 0]);
    // CR-067: the events of the objects the cards follow are read even when the person hides the events (they go under
    // the cards); the others only when shown.
    const follows = followedObjects(displayedActivity).size > 0;
    const allEvents = useThreadEvents(task?.thread, eventsFrom, Infinity, showEvents || follows);
    const objectEvents = useObjectEvents(displayedActivity, allEvents, showEvents);
    const { threadEvents: eventsSource } = useAgentico();
    // CR-068: the runs on those objects, as they start and end.
    const objectRuns = useObjectRuns(objectEvents.objects, task?.thread);
    const objectValue = useMemo(() => (eventsSource ? { events: objectEvents.byObject, runs: objectRuns, ...(task?.thread ? { thread: task.thread } : {}) } : null), [eventsSource, objectEvents.byObject, objectRuns, task?.thread]);
    const events = objectEvents.loose;
    // With a part after `panelExtra`, the events after its first entry go with it.
    const splitAt = activityAfterPanelExtra.find((entry) => entry.at !== undefined)?.at;
    const eventsBefore = activityAfterPanelExtra.length === 0 || splitAt === undefined ? events : events.filter((event) => event.at < splitAt);
    const eventsAfter = activityAfterPanelExtra.length === 0 || splitAt === undefined ? [] : events.filter((event) => event.at >= splitAt);
    // CR-016: back to a message of the person. The steps done after it stay done: said first, when there are any.
    const rewindTo = (entry: AgentActivityEntry, text?: string) => {
        if (!task) return;
        setEditing(null);
        void task.agent.rewind(entry.id, text).then((result) => { if (result) task.onApplied(result); });
    };
    const stepsAfter = (entry: AgentActivityEntry): string[] => {
        const own = task?.agent.activity ?? [];
        const after = own.slice(own.findIndex((item) => item.id === entry.id) + 1);
        const labels = after.flatMap((item) => [
            ...(item.kind === 'tool' && item.status === 'done' ? [item.label] : []),
            ...(item.parts ?? []).flatMap((part) => (part.type === 'tool' && part.status === 'done' ? [part.label] : [])),
        ]);
        return [...new Set(labels.filter(Boolean))];
    };
    const askRewind = (entry: AgentActivityEntry, text?: string) => {
        const steps = stepsAfter(entry);
        if (steps.length) setGoingBack({ entry, steps, ...(text !== undefined ? { text } : {}) });
        else rewindTo(entry, text);
    };
    const messageActions: UserMessageActions | undefined = task ? {
        // Only the messages of this conversation (not of a transcript before it), sent with where to go back to.
        available: (entry) => task.agent.activity.some((item) => item.id === entry.id) && task.agent.rewindable(entry.id),
        disabled: task.agent.running,
        onRetry: (entry) => askRewind(entry),
        onEdit: (entry) => setEditing(entry),
    } : undefined;
    // Questions of the agent (CR-004): answerable in the entries of the live conversation only (not
    // in the transcript that precedes it); the result of the turn that carries them is applied
    // like the one of a message.
    const liveEntryIds = new Set(task?.agent.activity.map((entry) => entry.id) ?? []);
    const questions: AgentActivityLogQuestions | undefined = task ? {
        canAnswer: (entryId) => liveEntryIds.has(entryId),
        onAnswer: (entryId, partId, answers) => task.agent.answerQuestions(entryId, partId, answers).then((result) => {
            if (result) task.onApplied(result);
        }),
        // CR-014: the actions of the cards of the host.
        onCardAction: (entryId, partId, actionId) => task.agent.cardAction(entryId, partId, actionId),
        // CR-056: the cards of the runs on the runner, saved as they change.
        onCardUpdate: (entryId, partId, patch, note) => task.agent.updateCard(entryId, partId, patch, note),
    } : undefined;
    // Questions waiting in the latest message of the agent (CR-005) are docked at the bottom of the
    // panel, in place of the composer, as Claude Code and Cursor do; the message of the person no
    // longer sticks at the top meanwhile. Answered (or the turn stopped), they are back in the thread.
    const dockable = questions ? findDockedQuestions(displayedActivity, questions.canAnswer) : null;
    // CR-088: the person left the docked questions to write in their own words: in the thread again (still answerable),
    // the composer back with the focus, until they go back to them.
    const dockKey = dockable ? `${dockable.entry.id}:${dockable.part.id}` : null;
    const [leftQuestions, setLeftQuestions] = useState<string | null>(null);
    const docked = dockable && leftQuestions !== dockKey ? dockable : null;
    const composerRef = useRef<HTMLDivElement>(null);
    const leaveQuestions = () => {
        setLeftQuestions(dockKey);
        requestAnimationFrame(() => composerRef.current?.querySelector('textarea')?.focus());
    };
    // Il fallback dell'orchestratore (agenticoOrchestratorAgent.ts) non è mai un vero handoff —
    // solo un messaggio da leggere, non può indovinare l'intento senza AI. Quando invece il
    // target è già noto (scopedSubagentId esplicito, vedi startOrchestrator/TemplateImportButton)
    // e quel subagent dichiara un manualEntry, "Continua senza AI" può fare MEGLIO che mostrare
    // un messaggio generico: salta dritto al percorso manuale (vedi ManualEntryRunner) invece di
    // chiamare runFallback() sull'agent dell'orchestratore stesso.
    const scopedManifestForError = task?.id === ORCHESTRATOR_TASK_ID && task.scopedSubagentId
        ? findSubagentManifest(task.scopedSubagentId)
        : undefined;
    const manualEntryManifestForError = scopedManifestForError?.manualEntry ? scopedManifestForError : null;
    // Se l'utente è vicino al fondo (entro una tolleranza) o no — aggiornato da un listener di
    // scroll vero, non ricalcolato dentro l'effect sotto: lì il DOM ha GIÀ la nuova voce quando
    // gira, quindi "distanza dal fondo" rifletterebbe la nuova altezza invece della posizione in
    // cui si trovava l'utente PRIMA che arrivasse (bug segnalato: durante "sto pensando..." non
    // si riusciva a scrollare in alto per rileggere una chat ripresa — l'auto-scroll ririportava
    // giù a ogni singola voce d'attività, decine al secondo mentre l'agente lavora).
    const isNearBottomRef = useRef(true);
    useEffect(() => {
        const el = bodyRef.current;
        if (!el) return;
        const handleScroll = () => {
            isNearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        };
        el.addEventListener('scroll', handleScroll);
        return () => el.removeEventListener('scroll', handleScroll);
    }, [task?.id]);

    // Nuovo task selezionato/ripreso — sempre in fondo, a prescindere da dove si era scrollati
    // nel task PRECEDENTE (se ce n'era uno).
    useEffect(() => {
        const el = bodyRef.current;
        if (!el) return;
        isNearBottomRef.current = true;
        el.scrollTop = el.scrollHeight;
    }, [task?.id]);

    // Scende in fondo ogni volta che compare una nuova voce (nuovo messaggio utente, nuovo
    // turno "sto pensando", nuova tool call) o l'errore finale — cosi l'ultimo messaggio è
    // sempre a vista senza dover scrollare a mano, come una normale chat. SOLO se l'utente era
    // già vicino al fondo: chi ha scrollato in alto per rileggere (es. la cronologia ripresa)
    // non viene più riportato giù a forza mentre l'agente genera ancora.
    // A reply that grows in place (a streamed turn, CR-003) does not add an entry: its length
    // counts too, so the panel follows the text as it is written.
    const lastDetailLength = displayedActivity.at(-1)?.detail?.length ?? 0;
    useEffect(() => {
        const el = bodyRef.current;
        if (!el || !isNearBottomRef.current) return;
        el.scrollTop = el.scrollHeight;
    }, [activityCount, hasError, lastDetailLength]);

    // The content also grows after the text arrived (Markdown laid out, a block opened): whenever
    // its height changes, the panel follows it if the person was at the bottom (CR-003).
    const contentRef = useRef<HTMLDivElement | null>(null);
    useEffect(() => {
        const el = bodyRef.current;
        const content = contentRef.current;
        if (!el || !content || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => {
            if (isNearBottomRef.current) el.scrollTop = el.scrollHeight;
        });
        observer.observe(content);
        return () => observer.disconnect();
    }, [task?.id, isOpen]);

    // Montato SEMPRE quando c'è un goal in sospeso, indipendentemente da `isOpen` — se lo
    // gatassimo dietro `!isOpen return null` sotto, chiudere il pannello smonterebbe
    // OrchestratorRunner (e a cascata l'eventuale SubagentRunner), perdendo il riferimento vivo
    // all'agent in corso — stesso motivo per cui AgenticoContext (vedi commento su
    // AgenticoTask.agent) richiede che il componente proprietario resti montato.
    // `key={orchestratorRunId}` forza React a smontare/rimontare un'istanza FRESCA a ogni nuova
    // conversazione avviata per davvero (vedi AgenticoContext) — senza, un secondo
    // startOrchestrator() riuserebbe l'istanza precedente (il cui `handoff` interno è già
    // impostato), ignorando silenziosamente il nuovo goal.
    const orchestrator = pendingGoal ? <OrchestratorRunner key={orchestratorRunId} userGoal={pendingGoal} /> : null;

    // Stesso principio di `orchestrator` sopra — montato SEMPRE quando c'è un resume in
    // sospeso, indipendentemente da `isOpen`, per non perdere il riferimento vivo all'agent non
    // appena il pannello si richiude. `taskId` stabile per entità (non un uuid fresco): riaprire
    // il resume della STESSA entità aggiorna la stessa tab invece di duplicarla.
    const resumeManifest = pendingResume ? findSubagentManifest(pendingResume.subagentId) : undefined;
    // CR-033: a session with the orchestrator, reopened from the history.
    const resumeRunner = pendingResume?.subagentId === ORCHESTRATOR_CHAT_ID ? (
        <OrchestratorRunner key={resumeRunId} userGoal="" resume={pendingResume.snapshot} {...(pendingResume.note ? { note: pendingResume.note } : {})} />
    ) : pendingResume && resumeManifest ? (
        <SubagentRunner
            key={resumeRunId}
            manifest={resumeManifest}
            params={pendingResume.snapshot.params}
            taskId={entityChatTaskId(pendingResume.subagentId, pendingResume.entityId)}
            resumeSeed={{ history: pendingResume.snapshot.history, activity: pendingResume.snapshot.activity, ...(pendingResume.snapshot.applied ? { applied: pendingResume.snapshot.applied } : {}), ...(pendingResume.snapshot.reasoning ? { reasoning: pendingResume.snapshot.reasoning } : {}), ...(pendingResume.snapshot.model ? { model: pendingResume.snapshot.model } : {}) }}
            {...(pendingResume.note ? { note: pendingResume.note } : {})}
        />
    ) : null;

    // Stesso principio di `orchestrator`/`resumeRunner` sopra — percorso "senza AI" per un
    // subagent già noto (vedi AgenticoContext.startManualEntry/ManualEntryRunner), montato SEMPRE
    // indipendentemente da `isOpen`.
    const manualEntryManifest = pendingManualEntry ? findSubagentManifest(pendingManualEntry.subagentId) : undefined;
    const manualEntryRunner = pendingManualEntry && manualEntryManifest ? (
        <ManualEntryRunner
            key={manualEntryRunId}
            manifest={manualEntryManifest}
            extraDestinations={pendingManualEntry.extraDestinations}
        />
    ) : null;

    // "Riprendi con AI" (vedi AgenticoContext.resumeWithAI) — il contrario di manualEntryRunner:
    // un vero SubagentRunner (AI abilitata di default), avviato con gli ultimi parametri usati
    // nel percorso senza AI. Stesso identico trattamento "montato sempre, indipendentemente da
    // isOpen" di tutti gli altri runner sopra.
    const resumeWithAIManifest = pendingResumeWithAI ? findSubagentManifest(pendingResumeWithAI.subagentId) : undefined;
    const resumeWithAIRunner = pendingResumeWithAI && resumeWithAIManifest ? (
        <SubagentRunner
            key={resumeWithAIRunId}
            manifest={resumeWithAIManifest}
            params={pendingResumeWithAI.params}
            extraDestinations={pendingResumeWithAI.extraDestinations}
        />
    ) : null;

    // A subagent started by a page (AgenticoContext.startSubagent, CR-003) — mounted always, as
    // every runner above.
    const startManifest = pendingStart ? findSubagentManifest(pendingStart.subagentId) : undefined;
    const startRunner = pendingStart && startManifest ? (
        <SubagentRunner
            key={startRunId}
            manifest={startManifest}
            params={pendingStart.params}
            taskId={pendingStart.taskId}
            openingMessage={pendingStart.openingMessage}
            attachments={pendingStart.attachments}
            model={pendingStart.model}
            {...(pendingStart.reasoning ? { reasoning: pendingStart.reasoning } : {})}
            {...(pendingStart.precedingActivity ? { precedingActivity: pendingStart.precedingActivity } : {})}
            {...(pendingStart.note ? { note: pendingStart.note } : {})}
        />
    ) : null;

    // CR-037: the settings open from the app (a link `#agentico/<tab>`) with the chat closed too.
    if (!isOpen) return <>{orchestrator}{resumeRunner}{manualEntryRunner}{resumeWithAIRunner}{startRunner}<AgenticoSettingsModal /></>;

    return (
        <>
        {orchestrator}
        {resumeRunner}
        {manualEntryRunner}
        {resumeWithAIRunner}
        {startRunner}
        <div
            style={{ width: panelWidth.width }}
            className="relative flex h-full shrink-0 flex-col border-l border-border bg-background"
        >
            <AgenticoResizeHandle
                width={panelWidth.width}
                min={panelWidth.min}
                max={panelWidth.max}
                onResize={panelWidth.set}
                onCommit={panelWidth.commit}
                onReset={panelWidth.reset}
            />
            {/* Stessi `px-4 py-3` + `border-b/60` dell'header di Modal.tsx (framework) — la
                modale di import tema è affiancata a questo pannello, deve avere
                esattamente la stessa altezza di testata, non una vicina. L'icona robot è ORA
                sempre presente qui (non più solo nell'Header generale/come closeSlot delle
                modali) — il pannello "sembra" un sidebar/modale a sé, quindi deve avere la sua
                stessa affordance di apertura/chiusura sul proprio header, indipendentemente da
                cosa gli sta affianco (decisione esplicita, corregge l'asimmetria precedente). */}
            <div className="flex min-h-[60px] items-center gap-1 border-b border-border/60 px-4 py-3">
                {/* `leading-tight` (1.25), non `leading-none` (1): line-height 1 ritagliava il
                    discendente della "g" di "Agentico" su alcuni font — l'altezza della riga è
                    comunque garantita da `items-center` sul flex padre, non serve forzarla a 1.
                    Un solo task alla volta in tutta l'app (mai una tab bar, decisione esplicita:
                    "una chat unica") — il titolo mostra semplicemente cosa sta facendo ora
                    l'unica conversazione viva, o "Agentico" quando non ce n'è nessuna. */}
                <span className="min-w-0 flex-1 truncate text-lg font-semibold leading-tight">
                    {task ? task.title : 'Agentico'}
                </span>
                {/* Storico — TUTTE le chat salvate dello scope (vedi AgenticoHistoryDropdown),
                    mescolate across subagent, più recenti prima. Nessuna dipendenza da
                    `isOpen`/task: uno stato locale a sé, sempre disponibile col pannello aperto. */}
                {scope && (
                    <AgenticoHistoryDropdown
                        scopeId={scope.id}
                        currentTaskId={task?.id ?? null}
                        {...(task?.chat ? { currentChat: task.chat } : {})}
                        open={historyOpen}
                        onOpenChange={setHistoryOpen}
                        onNewChat={handleNewChat}
                        onSelect={(subagentId, entityId, snapshot) => resumeEntityChat(subagentId, entityId, snapshot)}
                        onArchivedCurrent={closeCurrentTask}
                    />
                )}
                {/* CR-022: the settings of Agentico and the connectors of the AI providers. */}
                {hasSettings && (
                    <ActionButton
                        icon="settings"
                        ariaLabel={t.settingsTitle}
                        title={t.settingsTitle}
                        variant="link"
                        className="p-1 text-muted-foreground"
                        onClick={() => settingsPanel.open()}
                    />
                )}
                <AgenticoToggle />
            </div>
            <AgenticoSettingsModal />

            {/* Niente `pt-*` qui — un padding-top sul contenitore di scroll resterebbe SEMPRE
                visibile sopra un elemento sticky `top-0` (lo spazio di offset per lo sticky è
                misurato dentro il padding-box di questo contenitore), lasciando lo spazietto tra
                header e bolla utente segnalato dall'utente. Lo spazio in alto si ottiene invece
                dentro il contenuto stesso (vedi il `pt-2` di AgentActivityLog), che scorre via
                normalmente invece di restare incollato all'header. */}
            {/* `min-h-0` lets docked questions (below) take the room; `min-h-24` keeps a strip of the thread in view. */}
            <div ref={bodyRef} className={`flex-1 overflow-y-auto px-3 pb-2 ${docked ? 'min-h-24' : 'min-h-0'}`}>
                {/* `pt-2` qui, non sul contenitore di scroll sopra — questo div scorre via
                    normalmente coi contenuti, cosi la bolla sticky dell'utente (dentro
                    AgentActivityLog) può incollarsi davvero a filo con l'header una volta
                    superato, invece di lasciare sempre visibile lo spazio di questo padding. */}
                <div ref={contentRef} className="pt-2">
                    {task ? (
                        <>
                            {/* CR-018: the earlier sessions of the same chat, read-only, loaded as the person scrolls up. */}
                            {/* Not for a chat taken over from an agent: its sessions are the agent's, already in it. */}
                            {scope && task.thread && task.id !== ORCHESTRATOR_TASK_ID && (
                                <EarlierSessions
                                    scopeId={scope.id}
                                    thread={task.thread}
                                    taskId={task.id}
                                    openFrom={eventsFrom}
                                    scrollRef={bodyRef}
                                    busy={task.agent.running}
                                    showEvents={showEvents}
                                    onLoad={() => { isNearBottomRef.current = false; }}
                                    onContinue={(chat) => resumeEntityChat(chat.subagentId, chat.entityId, chat)}
                                />
                            )}
                            {/* Prompt statico del percorso "senza AI" (vedi
                                SubagentManifest.manualEntry) — mostrato SOLO finché non c'è
                                ancora attività: una volta inviato il primo testo, la bolla utente
                                + il risultato raccontano da soli cosa sta succedendo, questo testo
                                diventerebbe solo rumore duplicato. */}
                            {task.manualEntry && displayedActivity.length === 0 && (
                                <p className="text-xs text-muted-foreground">{task.manualEntry.prompt}</p>
                            )}
                            <ObjectEventsContext.Provider value={objectValue}>
                            <AgentActivityLog activity={activityBeforePanelExtra} questions={questions} docked={docked} pinUserMessages={!docked} messageActions={messageActions} speaker={task.speaker} events={eventsBefore} />
                            {task.panelExtra && <div className="mt-3">{task.panelExtra}</div>}
                            {/* Conversazione successiva a `panelExtra` (retry, follow-up) — un
                                secondo <ul> (AgentActivityLog ne apre uno suo), non un problema:
                                lo sticky delle bolle utente è per-<li> rispetto allo scroll
                                container di questo pannello, non al singolo <ul> che le contiene. */}
                            {activityAfterPanelExtra.length > 0 && <AgentActivityLog activity={activityAfterPanelExtra} questions={questions} docked={docked} pinUserMessages={!docked} messageActions={messageActions} speaker={task.speaker} events={eventsAfter} />}
                            </ObjectEventsContext.Provider>
                            {!task.agent.running && task.agent.error && (
                                <div className="mt-2 flex items-center gap-2">
                                    <p className="flex-1 text-xs text-destructive">{task.agent.error}</p>
                                    {/* CR-016: the last message of the person sent again from where it was, when the
                                        chat can go back to it; else a new message "Retry." in the same conversation. */}
                                    <ActionButton
                                        label={t.retry}
                                        variant="secondary"
                                        className="shrink-0"
                                        onClick={() => {
                                            const last = [...task.agent.activity].reverse().find((entry) => entry.kind === 'user');
                                            if (last && task.agent.rewindable(last.id)) { askRewind(last); return; }
                                            void task.agent.sendMessage(t.retryMessage, { retry: true }).then((r) => { if (r) task.onApplied(r); });
                                        }}
                                    />
                                    {/* Ogni subagent ha un fallback deterministico a costo zero
                                        (vedi AgentDefinition.fallback) — quando la chiamata al
                                        modello fallisce (rete/provider giù, non solo AI
                                        disabilitata) l'utente non deve restare bloccato dietro
                                        "Riprova": può proseguire subito col risultato
                                        deterministico, generico per costruzione a QUALUNQUE
                                        subagent (nessuna label/logica specifica qui). */}
                                    {/* A remote agent has no deterministic result to fall back on. */}
                                    {/* Nor one that says it has none (CR-015): a chat, without a model, has nothing to give. */}
                                    {!task.agent.remote && task.agent.offersFallback !== false && <ActionButton
                                        label={t.continueWithoutAi}
                                        variant="secondary"
                                        className="shrink-0"
                                        onClick={() => {
                                            if (manualEntryManifestForError) {
                                                startManualEntry(manualEntryManifestForError.id, pendingExtraDestinations);
                                                return;
                                            }
                                            const r = task.agent.runFallback();
                                            if (r) task.onApplied(r);
                                        }}
                                    />}
                                </div>
                            )}
                        </>
                    ) : anchoredUserMessages.length > 0 ? (
                        // Uno o più componenti vivi sono ancorati a un subagent (vedi
                        // useSubagentComponentContext) — un semplice messaggio per l'utente, non
                        // un modulo di campi: il componente si popola da solo quando arriva un
                        // risultato, non c'è nulla da compilare a vista qui.
                        <AnchoredUserMessageView messages={anchoredUserMessages} />
                    ) : pageContextCard ? (
                        // Card strutturata (vedi SubagentUsageCardView sopra) quando il pageContext
                        // registrato riguarda un singolo subagent-comando (es. redirects/ToolPage.tsx)
                        // — zero costo/nessuna chiamata AI, e a differenza del vecchio paragrafo di prosa non
                        // lascia all'utente il compito di dedurre quali campi servono per partire.
                        <SubagentUsageCardView card={pageContextCard} />
                    ) : (
                        // Nessuna card disponibile (es. ToolsPage/RedirectsPage, pagine senza un
                        // singolo subagent-comando a cui riferirsi) — resta il testo semplice del
                        // pageContext, o il generico "dimmi cosa vuoi fare" se non c'è nemmeno quello.
                        <p className="text-xs text-muted-foreground">{pageContext ?? t.orchestratorStarterHint}</p>
                    )}
                </div>
            </div>

            {/* Stessi `px-4 py-3` + `border-t/60` del footer di Modal.tsx — stessa altezza di
                partenza del footer della modale adiacente (textarea a una riga, vedi sopra).
                Sempre presente col pannello aperto (non solo quando c'è un task attivo, a
                differenza di prima): il composer resta "stuck to bottom" identico in entrambi i
                casi — solo il body sopra cambia (log live o l'hint), mai il composer
                stesso a spostarsi al centro del pannello. */}
            {task && docked ? (
                // Docked questions (CR-005): as tall as they need up to the whole chat area, then
                // they scroll inside. The composer is hidden: the person answers here ("Other" takes
                // free text); a turn still running can be stopped from here.
                <section
                    aria-label={t.pendingQuestions}
                    className="flex min-h-0 shrink flex-col border-t border-border/60"
                    // CR-088: Esc leaves the questions for the composer.
                    onKeyDown={(event) => {
                        if (event.key !== 'Escape' || event.defaultPrevented) return;
                        event.preventDefault();
                        leaveQuestions();
                    }}
                >
                    {task.panelActions && <div className="shrink-0 px-4 pt-3">{task.panelActions}</div>}
                    <div className="min-h-0 overflow-y-auto px-4 py-3">
                        <QuestionsPart
                            key={`${docked.entry.id}:${docked.part.id}`}
                            entry={docked.entry}
                            part={docked.part}
                            questions={questions}
                            autoFocus
                            // CR-089: "Skip" next to Next (framework CR-172): out of the questions, to the composer.
                            footerActions={<ActionButton label={t.skipQuestions} title={t.skipQuestionsHint} variant="link" className="p-0 text-xs" onClick={leaveQuestions} />}
                        />
                    </div>
                    {task.agent.running && (
                        <div className="flex shrink-0 justify-end px-4 pb-3">
                            <ActionButton icon="square" label={t.stop} variant="secondary" onClick={task.agent.stop} />
                        </div>
                    )}
                </section>
            ) : (
                <div ref={composerRef} className="border-t border-border/60 px-4 py-3">
                    {/* What the controls of the host show (registerSubagentControls, CR-003), right above the composer. */}
                    {task?.panelActions && <div className="mb-2">{task.panelActions}</div>}
                    {task
                        ? <AgenticoComposer
                            key={task.id}
                            task={task}
                            editing={editing}
                            onCancelEdit={() => setEditing(null)}
                            onSendEdit={(entry, text) => askRewind(entry, text)}
                            // CR-088: the questions left open: the composer sends while their turn waits, and they dock again.
                            {...(dockable ? { openQuestions: { onBack: () => setLeftQuestions(null) } } : {})}
                        />
                        : <AgenticoStarterComposer />}
                </div>
            )}
            {goingBack && (
                <ModalYesNo
                    title={t.rewindTitle}
                    onClose={() => setGoingBack(null)}
                    onYes={async () => {
                        rewindTo(goingBack.entry, goingBack.text);
                        return true;
                    }}
                >
                    <p className="text-sm">{t.rewindText}</p>
                    <ul className="mt-2 list-disc space-y-0.5 ps-5 text-sm text-muted-foreground">
                        {goingBack.steps.slice(0, 8).map((step) => <li key={step}>{step}</li>)}
                    </ul>
                </ModalYesNo>
            )}
        </div>
        </>
    );
}
