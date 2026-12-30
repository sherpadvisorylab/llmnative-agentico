// Contratto comune a ogni agente AI del CMS (theme import, html-to-liquid import, e i
// prossimi) — vedi domain/subagents/theme/agent.ts e
// domain/subagents/htmlToLiquid/agent.ts per le implementazioni concrete, e
// agentico/presentation/useAgent.ts per l'unico esecutore che le consuma.
//
// Il controller (buildContext) gira SEMPRE, che l'AI sia abilitata o meno — produce sia il
// contesto passato al prompt sia la base per il fallback deterministico. `fallback` è quindi
// obbligatorio, non opzionale: non esiste un agente senza risultato utilizzabile a costo zero.

import type { z } from 'zod';
import type { AIAttachment } from '@llmnative/react';
import type { EntityChatActivityEntry } from './entityChatStore';
import type { AgentCard, AgentCardOutcome, AgentCardPart, AgentQuestion, AgentQuestionAnswer, AgentQuestionsAnswers } from './messageParts';

/** Rif mutabile, sempre aggiornato da useAgent.ts all'inizio di ogni turno (roundTrip 0) con
 * gli allegati grezzi (base64) di QUESTO turno — mai un valore statico catturato una volta:
 * un tool creato da getTools() (chiamato una sola volta per sessione) deve comunque vedere gli
 * allegati dell'ULTIMO messaggio, non quelli del primo. Esiste per un solo motivo: un allegato
 * testuale grande (es. un CSV da alcuni MB) non può essere incollato per intero nel messaggio
 * al modello — supererebbe qualunque finestra di contesto — ma un tool (es.
 * extract_csv_column) può leggerlo direttamente da qui, bypassando quel limite. `undefined` =
 * nessun allegato in questo turno. */
export interface LatestAttachmentsRef {
    current: AIAttachment[] | undefined;
}

/** Tool che il modello può scegliere di invocare durante la conversazione — `execute` è
 * l'implementazione VERA, mai inviata al provider (solo name/description/inputSchema lo sono,
 * via useAgent, convertito in JSON Schema in quel punto — vedi mcpTool.ts). Tipicamente
 * chiude su `params`/`context` dell'agente per rieseguire il controller con argomenti
 * diversi suggeriti dall'utente in un messaggio di follow-up. */
/** CR-060: what a tool may do while it works: show its card in the chat, hear the stop of the turn. */
export interface AgentToolWork {
    card(card: AgentCard): void;
    signal: AbortSignal;
}

export interface AgentTool {
    name: string;
    description: string;
    /** Zod, non JSON Schema — sorgente unica di validazione/tipi. Serializzato a JSON
     * Schema solo al bordo del provider AI (useAgent.ts), mai qui. */
    inputSchema: z.ZodType;
    /** CR-049: what the tool answers, as a CLI declares its output — required; the answer is checked against it (an
     * answer out of the contract is an error of the tool, never given to the model). */
    outputSchema: z.ZodType;
    /** CR-049: whether the tool only reads or changes something (a write). */
    effect: 'read' | 'write';
    /**
     * CR-060: `work.card` shows (once) the card of the call while it works, e.g. the card of a run on the runner that
     * follows the run by itself; `work.signal` is the stop of the turn. A tool that does not use them is unchanged.
     */
    execute: (input: Record<string, unknown>, work?: AgentToolWork) => Promise<unknown>;
    /** Etichetta human-friendly per la UI mentre il tool gira (es. "Ricontrollo
     * https://example.com/about…") — puramente deterministica/locale, MAI generata
     * chiedendo al modello di narrare se stesso (inaffidabile, spreca token, e duplica
     * un'informazione — name+input — già strutturata nella risposta del provider). Assente =
     * la UI mostra un'etichetta generica col solo nome del tool. */
    describeInvocation?: (input: Record<string, unknown>) => string;
    /** Frase completa e discorsiva sullo scopo GENERALE del tool (es. "Sto ricontrollando il
     * sito per aggiornare branding e stile…"), SENZA i parametri della singola chiamata —
     * quelli li mostra già la riga della tool call sotto, via describeInvocation. Usata SOLO
     * per il turno "sto pensando" che ha richiesto questo tool senza scrivere testo libero
     * (vedi useAgent.ts/thinkingDisplayLabel): senza questo campo, quella riga ripeterebbe
     * parola per parola l'etichetta della tool call subito sotto — la stessa informazione
     * scritta due volte una sopra l'altra. Assente = ripiega su describeInvocation (meglio
     * di niente, ma con la ripetizione). */
    describeIntent?: string;
    /** true (or true for this input) = the tool runs only once the person approves it (CR-008): the turn
     * stops on a question docked at the bottom of the chat, Approve / Reject with a reason. Rejected,
     * the tool does not run and the model is told why. For what stops work, spends or cannot be undone. */
    needsApproval?: boolean | ((input: Record<string, unknown>) => boolean);
    /** What the tool is about to do, said to the person in the approval (e.g. "Close #141: duplicate of
     * #139"). Absent = `describeInvocation`, else the name of the tool. */
    describeApproval?: (input: Record<string, unknown>) => string;
    /** CR-014: a card in the chat once the tool ran (e.g. the draft it wrote, with its actions); none: nothing shown. */
    card?: (input: Record<string, unknown>, output: unknown) => AgentCard | undefined;
}

export interface AgentDefinition<TParams, TContext, TResult> {
    /** Gira sempre, con o senza AI — estrazione/parsing deterministico dei dati grezzi. */
    buildContext(params: TParams): Promise<TContext> | TContext;
    /** Prompt finale da inviare al provider — già completamente renderizzato (nessuna
     * sostituzione ulteriore lato hook). */
    buildPrompt(params: TParams, context: TContext): string;
    /** Incorpora un messaggio libero dell'utente in un turno di follow-up (conversazione già
     * avviata da run(), vedi useAgent.sendMessage) — DEVE ripetere il contratto di output
     * (schema atteso) di buildPrompt: il modello tende a rispondere in prosa libera dopo
     * qualche turno se non gli si ricorda il formato, e un fallimento di parseResponse a
     * quel punto farebbe silenziosamente perdere il risultato del turno all'utente. */
    buildFollowUpPrompt(userText: string, params: TParams, context: TContext): string;
    /** Valida/interpreta la risposta grezza dell'AI. `null` = risposta non valida → fallback. */
    parseResponse(raw: string, params: TParams, context: TContext): TResult | null;
    /** Risultato deterministico usato quando l'AI è disabilitata, non disponibile, o la sua
     * risposta non è valida. */
    fallback(params: TParams, context: TContext): TResult;
    /** Frase da mostrare nel log di attività quando l'utente preme "Continua senza AI" (vedi
     * useAgent.runFallback) — descrive COSA rappresenta il risultato appena prodotto per
     * QUESTO agente specifico, perché runFallback (generico per costruzione, non conosce la
     * forma di TResult) non può saperlo da solo. Per un agente il cui fallback produce un
     * output azionabile (import HTML, tema, redirect) basta una conferma breve ("pronto per la
     * revisione qui sotto"); per l'orchestratore è FONDAMENTALE: il suo fallback non è un vero
     * handoff (non può indovinare l'intento dell'utente senza AI), è SOLO un messaggio da
     * leggere — a differenza di un turno AI riuscito, il cui testo libero è già visibile di suo
     * nel log "sto pensando", qui non esiste un turno equivalente che lo mostri, quindi senza
     * questo hook il messaggio sparirebbe nel nulla (bug osservato: click su "Continua senza
     * AI", nessun feedback, l'utente non sa se l'import è riuscito o no). Assente = etichetta
     * generica ("Continuo senza AI — uso il risultato deterministico."). */
    describeFallback?(result: TResult): string;
    /** Tool disponibili al modello durante l'intera conversazione (primo turno e ogni
     * messaggio di follow-up) — assente o [] = nessun tool per questo agente.
     * `attachmentsRef` — vedi LatestAttachmentsRef: solo i tool che ne hanno davvero bisogno
     * (oggi extract_csv_column) lo leggono, tutti gli altri lo ignorano tranquillamente
     * (parametro opzionale, retrocompatibile con ogni getTools già scritto). */
    getTools?(params: TParams, context: TContext, attachmentsRef?: LatestAttachmentsRef): AgentTool[];
    /** Id di micro-prompt trasversali (vedi microPrompts.ts) da aggiungere in coda a
     * buildPrompt/buildFollowUpPrompt — applicati centralmente da useAgent, non da questo
     * agente: qui si dichiara solo QUALI si vogliono, mai il loro testo. Assente o [] =
     * nessuno. */
    microPromptIds?: string[];
    /** true = the replies of the model are messages of a chat (CR-007): each is a text part of its
     * turn (Markdown), and the subagent keeps no result to apply (no preview, no destinations).
     * For an agent that talks and uses tools, with nothing to save at the end. `parseResponse`
     * still runs on each reply (what `run` and `sendMessage` resolve to). */
    conversational?: boolean;
    /**
     * CR-034: the instructions of the agent that do not change from one message to the next (who it is, how it
     * answers). Where the turn runs on a harness that takes a system prompt (the runner, 2.3), they go there on every
     * turn, the same each time (the cache of the provider holds), and the first message is `buildFirstMessage`.
     * Absent: everything in the message, as before. The AI catalog keeps the message as it is.
     */
    buildSystemPrompt?(params: TParams, context: TContext): string;
    /** CR-034: with `buildSystemPrompt`, the first message without what the system prompt says; `text` = the request. */
    buildFirstMessage?(params: TParams, context: TContext, text: string): string;
    /**
     * CR-033: the tools may change within a turn (a tool loaded others: `load_tools` of the orchestrator). `version`
     * changes when they do: on the AI catalog the tools are read again before the next call of the model; on a
     * harness, whose tools are fixed for a message, the turn goes on once more with `continuePrompt`.
     */
    reloadTools?: { version(context: TContext): number; continuePrompt: string };
    /**
     * CR-015: false = no "Continue without AI" when the model fails: the agent has no result of its own without a
     * model (e.g. a chat), so only Retry is offered. Absent: offered, as before.
     */
    offersFallback?: boolean;
    /**
     * A reply of the agent as the chat shows and keeps it, from the text of the model: e.g. without the signature a
     * model puts at the start of it when the chat shows the name of who speaks already. Applied to the text as it
     * streams, to the reply at the end of the turn, and to the replies of the chat so far given back to a model.
     * Absent: the text as it comes.
     */
    replyText?(text: string, params: TParams): string;
    /**
     * CR-014: runs an action of a card of the chat (the host's: open what it drafted, discard it…); its outcome
     * goes into the card, whose buttons are then off. A rejection is shown as an error of the card.
     */
    onCardAction?(params: TParams, card: AgentCardPart, actionId: string): Promise<AgentCardOutcome | undefined>;
    /** Present = the turns of this agent are answered by the host, not by the AI provider of
     * Agentico (CR-003): a remote agent with its own memory, for example an opencode session on
     * a server. `useAgent` then builds no prompt, needs no model and never falls back: it gives
     * the executor the text of the person and shows what it reports. `buildPrompt`,
     * `buildFollowUpPrompt`, `parseResponse` and `fallback` stay required by the type but are not
     * called. */
    executor?: AgentExecutor<TParams, TContext, TResult>;
    /**
     * CR-061: the project of the app (its id in the organization) this agent works for, from its params. On the harness
     * its model and effort are those Agentico resolves for that project and this agent (the project's choice, else the
     * default of where the project runs), not those of the project of the person. Absent: the project of the person.
     */
    modelProject?(params: TParams): string | undefined;
}

/** One step of a remote agent, shown as a line of the activity log and updated by `id`
 * (e.g. "wrote GLOSSARY.md"). */
export interface AgentExecutorStep {
    id: string;
    label: string;
    status: 'running' | 'done' | 'error';
}

/** One turn given to an `AgentExecutor`. */
export interface AgentExecutorTurn<TParams, TContext> {
    params: TParams;
    context: TContext;
    /** What the person wrote: the opening message on the first turn (possibly empty), then
     * each follow-up, as typed — never a prompt built by Agentico. */
    text: string;
    /** true on the turn of `run()`, false on every follow-up. */
    first: boolean;
    /** Aborted when the person stops the turn. */
    signal: AbortSignal;
    /** The model the person picked among `AgentExecutor.models`, if the executor offers any. */
    model?: string;
    /**
     * CR-085: how much the model reasons on this turn: the effort chosen in the chat, else the one the project chose for
     * the agent (`projectReasoning`); absent: the default of the model.
     */
    reasoning?: 'low' | 'medium' | 'high' | 'max';
    /** CR-016: present on the first turn after the person took the chat back to one of their messages
     * (Retry from here, Edit). What the executor keeps of the conversation (a session on a server) is
     * past: it starts again from `activity`, the chat as it is now, before `text`. */
    rewound?: { activity: EntityChatActivityEntry[] };
    /** CR-017: the files the person sent with this message (`AgentExecutor.attachments`), as the AI providers take them. */
    attachments?: AIAttachment[];
    /** Present when the person answered questions of an earlier turn (CR-004): the turn carries
     * them, structured, with `text` empty. The executor decides how to forward them (e.g. to the
     * `question` tool of its session). Questions answered while their own turn is still running
     * resolve the promise of `onQuestions` instead. */
    answers?: AgentQuestionsAnswers;
    /** The reply so far, whole (not a delta): shown as it grows, as Markdown. Without `part.id` it
     * is the one reply of the turn (CR-003), kept below the steps and the reasoning; with an id it is
     * a text part of its own, in the order it first arrived (CR-004). `part.done` ends its streaming. */
    onText(text: string, part?: AgentExecutorPartOptions): void;
    /** The reasoning of the model so far, whole (not a delta), as Markdown: shown closed behind
     * "Reasoned for 12 s" (CR-004). Without `part.id` it is one reasoning part per turn. It ends with
     * `part.done`, when another kind of part arrives, or with the turn; `part.duration` (seconds)
     * replaces the time Agentico measures. */
    onReasoning(text: string, part?: AgentExecutorPartOptions & { duration?: number }): void;
    /** A step of the agent: added the first time its id is seen, updated after. Consecutive steps
     * are shown as one collapsible group. */
    onStep(step: AgentExecutorStep): void;
    /** CR-014: a card in the message (e.g. what a tool of the host prepared), with its actions. */
    onCard?(card: AgentCard): void;
    /** Questions to the person, answered with a click (CR-004). The promise resolves with the
     * answers if they come while this turn is still running (e.g. the session waits for them);
     * once the turn has ended (or the chat was reloaded), the answers arrive as a new turn with
     * `answers` instead. It rejects when the person stops the turn. `part.id` names the set
     * (default: made up by Agentico) and is the `answers.id` of that later turn. */
    onQuestions(questions: AgentQuestion[], part?: { id?: string }): Promise<AgentQuestionAnswer[]>;
    /**
     * CR-094: questions no longer waiting for the person (decided elsewhere, or past their time): shown with these
     * answers, or as skipped without; no longer answerable, their promise forgotten.
     */
    onQuestionsClosed?(partId: string, answers?: AgentQuestionAnswer[]): void;
}

/** Which part an `onText`/`onReasoning` call updates, and whether it is complete. */
export interface AgentExecutorPartOptions {
    /** The part to update: created the first time it is seen. */
    id?: string;
    /** The part is complete: no longer streaming. */
    done?: boolean;
}

/** A badge on the right of the header of a group of models (CR-009, CR-121 of the framework). */
export type AgentModelGroupBadge = { label: string; variant?: 'info' | 'success' | 'warning' | 'danger' | 'primary' | 'secondary' | 'light' | 'dark' };

/** A model an executor offers in the composer. */
/** CR-099: `detail`, shown small next to the label and searched: the alias of a model named by its version, or its id. */
export type AgentExecutorModel = { label: string; value: string; detail?: string; group?: string; groupBadge?: AgentModelGroupBadge };

/**
 * CR-034: how a turn ended, said by where it ran (e.g. the runner): the tokens (`inputTokens` holds those of the cache),
 * who paid — the account and its kind, with the name the app knows it by — and the model.
 */
export type AgentRunOutcome = {
    status: 'ok' | 'no-credit' | 'failed' | 'stopped';
    usage?: { inputTokens: number; outputTokens: number; cacheReadTokens?: number; cacheWriteTokens?: number; reasoningTokens?: number; costUsd?: number };
    paidBy?: { provider: string; account: string; kind: 'subscription' | 'key'; providerLabel?: string; accountLabel?: string };
    model?: string;
    /** CR-101: for an alias of Claude Code, the model it ran as in this turn (runner 2.28, `claude-opus-5-6`). */
    resolvedModel?: string;
};

/** CR-092: a turn running elsewhere, followed: shown as it comes, as a turn of the executor. */
export type AgentExecutorFollow<TParams, TContext> = Pick<AgentExecutorTurn<TParams, TContext>, 'params' | 'context' | 'signal' | 'onText' | 'onReasoning' | 'onStep' | 'onQuestions' | 'onCard' | 'onQuestionsClosed'>;

/** The host side of a remote agent: one call per turn, resolved when its reply is complete. */
export interface AgentExecutor<TParams, TContext, TResult> {
    /** `outcome` (CR-034): how the turn ended, its tokens and who paid, when the executor knows. */
    turn(turn: AgentExecutorTurn<TParams, TContext>): Promise<{ text: string; result?: TResult; outcome?: AgentRunOutcome }>;
    /**
     * CR-092: whether a turn of this chat runs now elsewhere (sent before a reload, or from another page): asked when the
     * chat is reopened. With `follow`.
     */
    busy?(params: TParams): Promise<boolean>;
    /**
     * CR-092: follows that turn to its end, shown as a reply that comes (the composer busy, the stop there); null when
     * it ended meanwhile. `signal`: the person stopped it.
     */
    follow?(turn: AgentExecutorFollow<TParams, TContext>): Promise<{ text: string; outcome?: AgentRunOutcome } | null>;
    /** The models the person can pick in the composer, at any time: what one means is the host's
     * (e.g. the model of the remote session from the next message). Absent = no picker. */
    models?(params: TParams): AgentExecutorModel[];
    /** The model picked at first, e.g. the one the remote session runs with. */
    defaultModel?(params: TParams): string | undefined;
    /**
     * CR-047: the model the project chose for this agent: it wins over the one the person used last (a pick in the
     * composer of this chat still wins over it).
     */
    projectModel?(params: TParams): string | undefined;
    /** CR-085: the effort the project chose for this agent, given to a turn when the chat chose none. */
    projectReasoning?(params: TParams): 'low' | 'medium' | 'high' | 'max' | undefined;
    /**
     * CR-085: the executor answers every turn, but the models are those of the runner of the chats, as for an agent on
     * the harness: the composer offers them with the model and effort the project chose for this agent (Agentico →
     * Projects, by the id of the subagent and `modelProject`) first, and a turn carries the model picked as the runner
     * names it (`provider::model`) and its `reasoning`. `models`/`defaultModel`/`projectModel` of the executor are then
     * not used. Without a harness, the executor's own as before.
     */
    modelChoice?: boolean;
    /** CR-061: read before the models are offered when a chat starts or is reopened (e.g. the choice of its project). */
    prepare?(params: TParams): Promise<void>;
    /**
     * CR-009: the agent stays an agent of the AI catalog of the app (its prompts, its tools, its approvals)
     * and the executor answers only the turns whose model is one of its own; the composer offers both.
     * `first` of a turn of the executor: its first turn in the chat.
     */
    alongside?: boolean;
    /**
     * CR-016: the executor starts again from the chat when the person takes it back to one of their messages
     * (its turn then carries `rewound`). Without it, an agent with an executor offers no Retry from here nor
     * Edit: what the executor keeps of the conversation would not go back with the chat.
     */
    canRewind?: boolean;
    /**
     * CR-017: the executor takes files with a message (chosen, dropped or pasted in the composer), which then offers
     * them on its models too; they reach its turn as `attachments`. Without it, no attachments on its models.
     */
    attachments?: boolean;
    /** CR-009: the group (and its badge) the models of the AI catalog are listed under, next to the executor's. */
    catalogGroup?(provider: string, label: string): { group: string; badge?: AgentModelGroupBadge };
    /**
     * CR-010: the providers of the AI catalog this chat may run on (absent: all). The composer lists only
     * their models; a model of another provider is never used: the first model of the executor is picked
     * instead, else the first allowed model of the catalog.
     */
    catalogProviders?(params: TParams): readonly string[] | undefined;
    /**
     * CR-012: how much the model reasons on the turns of this chat on a provider of the AI catalog (sent as
     * `reasoning` on each of its requests, @llmnative/react 1.46); absent: the default of the model.
     */
    catalogReasoning?(params: TParams, provider: string): 'low' | 'medium' | 'high' | 'max' | undefined;
}

/**
 * CR-049: what is wrong with the answer of a tool against its `outputSchema` (null: it keeps its contract). An answer out
 * of the contract is an error of the tool: it never reaches the model.
 */
export function toolOutputError(tool: Pick<AgentTool, 'name' | 'outputSchema'>, output: unknown): string | null {
    const checked = tool.outputSchema.safeParse(output);
    return checked.success ? null : `The answer of ${tool.name} is out of its contract: ${checked.error.issues.map((issue) => `${issue.path.join('.') || '$'} ${issue.message}`).join('; ')}`;
}
