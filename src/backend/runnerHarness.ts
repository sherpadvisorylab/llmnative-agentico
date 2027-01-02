// CR-026: the harness of a runner for Agentico (from the CMS): Claude Code (or opencode) with the subscription of the
// person, on the runner of their namespace, through the server of Agentico (it checks the person and adds the key of
// the namespace). Agentico gives the brief and the tools of the agent; the harness runs the chat on the runner and
// calls the tools back in the app.
import { noCreditUntil, RunnerError, type RunnerChatModel, type RunnerClient, type RunnerModels, type RunnerOutcome } from '@llmnative/runner/client';
import { withModelsDevNames } from '@llmnative/react';
import type { AgentExecutorModel, AgentRunOutcome } from '../domain/agentDefinition';
import { HarnessChatGone, type AgenticoHarness, type AgenticoHarnessTurn } from '../domain/harness';
import type { AgenticoRunnerDefault } from './agenticoBackend';
import { DEFAULT_EFFORT, type AgentProjectModels } from '../domain/projectModels';

export type RunnerHarnessTexts = {
    /** The group of the models in the composer, e.g. "Claude Code · your subscription". */
    group: (provider: string) => string;
    /** The credit of the subscription is over until {at}. */
    noCredit: (at: string) => string;
    /** No subscription connected that runs this model. */
    noProvider: string;
    /** CR-043: the workspace has no runner (none is put on it, none of its own). */
    noRunner: string;
    /** The runner is busy or did not answer. */
    failed: (code: string) => string;
    /** CR-102: the models of a subscription could not be read from its provider. */
    modelsUnavailable: string;
};

const PROVIDER_NAMES: Record<string, string> = { 'claude-code': 'Claude Code', 'opencode-go': 'OpenCode Go', opencode: 'OpenCode Zen' };

/** The name of a provider of the runner (`claude-code` → Claude Code). */
export const providerName = (id: string) => PROVIDER_NAMES[id] ?? id;
const PREFIX = 'runner:';

/** `runner:claude-code/sonnet` ↔ the model of a chat on the runner. */
export function modelOf(value: string): RunnerChatModel | null {
    if (!value.startsWith(PREFIX)) return null;
    const [provider, ...rest] = value.slice(PREFIX.length).split('/');
    return provider && rest.length ? { provider, model: rest.join('/') } : null;
}

/**
 * The models the person can run now: providers with an account of theirs (or of the tenant) available. CR-099: an
 * alias whose version the runner knows (`resolved`, runner 2.27) is shown by the name of that version (`names`, from
 * models.dev) with the alias small next to it, else by the alias with the version next to it; the value stays the alias.
 */
export function harnessModels(models: RunnerModels, texts: Pick<RunnerHarnessTexts, 'group'>, names: Record<string, string> = {}): AgentExecutorModel[] {
    return models.providers
        .filter((provider) => provider.available > 0 && (provider.yours > 0 || provider.tenant > 0))
        .flatMap((provider) => provider.models.map((model) => ({
            ...runnerModelLabel(provider, model, names),
            value: `${PREFIX}${provider.id}/${model}`,
            group: texts.group(PROVIDER_NAMES[provider.id] ?? provider.id),
        })));
}

/**
 * CR-102: the subscriptions of the person whose models the runner could not read from their provider (runner 2.29):
 * a row of their group in the menu, so the person sees it instead of a group gone.
 */
export function unavailableModels(models: RunnerModels, texts: Pick<RunnerHarnessTexts, 'group' | 'modelsUnavailable'>): Array<{ group: string; label: string }> {
    return models.providers
        .filter((provider) => provider.error === 'models-unavailable' && (provider.yours > 0 || provider.tenant > 0))
        .map((provider) => ({ group: texts.group(PROVIDER_NAMES[provider.id] ?? provider.id), label: texts.modelsUnavailable }));
}

/**
 * CR-099, CR-100: how an alias of the runner is shown: the name of its version with the alias as detail; without a
 * name, the alias with the version as detail; without a version, the alias.
 */
export function runnerModelLabel(provider: { resolved?: Record<string, string> }, model: string, names: Record<string, string>): { label: string; detail?: string } {
    const version = provider.resolved?.[model];
    const name = version ? names[version] : undefined;
    return { label: name ?? model, ...(version ? { detail: name ? model : version } : {}) };
}

/** CR-099: the names models.dev gives the versions of the aliases of the runner (`claude-opus-5-5` → Claude Opus 5.5). */
export async function runnerModelNames(models: RunnerModels): Promise<Record<string, string>> {
    const names: Record<string, string> = {};
    for (const provider of models.providers) {
        const versions = [...new Set(Object.values(provider.resolved ?? {}))];
        if (!versions.length) continue;
        const named = await withModelsDevNames(provider.id, versions.map((id) => ({ id, provider: provider.id, model: id, label: id }))).catch(() => []);
        for (const model of named) if (model.name) names[model.model] = model.name;
    }
    return names;
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

/** Words for the person from what the runner said. */
function failureOf(error: unknown, texts: RunnerHarnessTexts): Error {
    if (error instanceof RunnerError) {
        if (error.code === 'no-credit') return new Error(texts.noCredit(error.until ? timeOf(error.until) : '?'));
        if (error.code === 'no-provider') return new Error(texts.noProvider);
        if (error.code === 'no-runner') return new Error(texts.noRunner);
        return new Error(texts.failed(error.code));
    }
    return error instanceof Error ? error : new Error(String(error));
}

/**
 * How much a model of the runner reasons, from the defaults of its subscription (CR-030): Claude Code by its effort,
 * opencode by the variant of the model (medium: its own default, none given).
 */
export function withReasoning(model: RunnerChatModel, reasoning: AgenticoRunnerDefault['reasoning']): RunnerChatModel {
    if (!reasoning) return model;
    if (model.provider === 'claude-code') return { ...model, effort: reasoning };
    return reasoning === 'medium' ? model : { ...model, variant: reasoning };
}

/**
 * CR-107: the aliases of the runner by the version they run as (`runner:claude-code/claude-opus-5-6` →
 * `runner:claude-code/opus`, from `resolved` of runner 2.27): a model saved by its version is the alias offered.
 */
export function runnerAliases(models: RunnerModels): Record<string, string> {
    const aliases: Record<string, string> = {};
    for (const provider of models.providers) {
        for (const [alias, version] of Object.entries(provider.resolved ?? {})) {
            if (alias !== version) aliases[`${PREFIX}${provider.id}/${version}`] ??= `${PREFIX}${provider.id}/${alias}`;
        }
    }
    return aliases;
}

/**
 * CR-047: what the project chose for an agent (`chat`, or the id of a subagent), as the harness names its models: a
 * model saved as `provider::model` that the runner runs now, and the effort. Nothing chosen: undefined.
 */
export function projectChoice(project: AgentProjectModels, agent: string, models: AgentExecutorModel[], aliases: Record<string, string> = {}): { model?: string; reasoning?: AgenticoRunnerDefault['reasoning'] } | undefined {
    const row = agent === 'chat' ? project.chat : project.agents?.[agent];
    if (!row) return undefined;
    const [provider, name] = row.model?.includes('::') ? row.model.split('::') : [undefined, undefined];
    const saved = provider && name ? `${PREFIX}${provider}/${name}` : undefined;
    // CR-107: a model saved by its version is the alias that runs as it.
    const value = saved && !models.some((item) => item.value === saved) ? aliases[saved] ?? saved : saved;
    const model = value && models.some((item) => item.value === value) ? value : undefined;
    return model || row.effort ? { ...(model ? { model } : {}), ...(row.effort ? { reasoning: row.effort } : {}) } : undefined;
}

/** CR-107: a model saved as `provider::model` as the runner names it, when it runs it now; else undefined. */
export function runnerModelFor(saved: string, models: AgentExecutorModel[], aliases: Record<string, string> = {}): string | undefined {
    return projectChoice({ agents: { saved: { model: saved } } }, 'saved', models, aliases)?.model;
}

/**
 * The model a chat starts with on the runner (CR-030): the default model of the first subscription, in the order of
 * the models offered, that the admin gave one and that runs it now; none otherwise (the chat starts on the catalog).
 */
export function defaultHarnessModel(models: AgentExecutorModel[], defaults: Record<string, AgenticoRunnerDefault>): string | undefined {
    const providers = [...new Set(models.map((model) => modelOf(model.value)?.provider).filter((id): id is string => !!id))];
    for (const provider of providers) {
        const chosen = defaults[provider]?.model;
        const value = chosen ? `${PREFIX}${provider}/${chosen}` : undefined;
        if (value && models.some((model) => model.value === value)) return value;
    }
    return undefined;
}

/**
 * A harness on a runner client (pointed at runnerApi of the tenant). `models` is what `refresh` read last: Agentico
 * asks for it while rendering, so it is kept here, not fetched each time. `defaults` (CR-030): per subscription, the
 * model chats start with and how much it reasons.
 */
export function createRunnerHarness(
    client: RunnerClient,
    texts: RunnerHarnessTexts,
    initial: AgentExecutorModel[] = [],
    loadDefaults?: () => Promise<Record<string, AgenticoRunnerDefault>>,
    // CR-034: the names of the accounts of the namespace (an account of the organization is not in the list of the person).
    loadAccountNames?: () => Promise<Array<{ id: string; label?: string }>>,
    // CR-047: the models the project chose for its chat and its agents (`provider::model`, as the panel saves them).
    loadProjectModels?: () => Promise<AgentProjectModels | undefined>,
    // CR-061: the model and effort Agentico resolves for an agent of a project of the app (`provider::model`).
    resolveProjectModel?: (project: string, agent: string) => Promise<{ model?: string; effort?: AgenticoRunnerDefault['reasoning'] } | undefined>,
): AgenticoHarness & { refresh(options?: { fresh?: boolean }): Promise<AgentExecutorModel[]>; models(): AgentExecutorModel[] } {
    let models = initial;
    let unavailable: Array<{ group: string; label: string }> = [];
    let defaults: Record<string, AgenticoRunnerDefault> = {};
    let project: AgentProjectModels = {};
    let aliases: Record<string, string> = {};
    // CR-034: the names of the accounts on the runner (the person's and the tenant's), read when an outcome names one
    // not known yet: the runner says only the id of the account that paid (D2), the name is the app's to show.
    let accountNames: Map<string, string> | null = null;
    const nameOf = async (account: string): Promise<string | undefined> => {
        const id = account.replace(/^[ut]:/, '');
        if (!accountNames?.has(id)) {
            const names = new Map<string, string>();
            // The accounts of the person, then those of the namespace (each one may be out of reach: the other still counts).
            const lists = await Promise.all([
                client.accounts.list().then((read) => read.accounts, () => []),
                loadAccountNames ? loadAccountNames().catch(() => []) : Promise.resolve([]),
            ]);
            for (const item of lists.flat()) if (item.label) names.set(item.id, item.label);
            accountNames = names;
        }
        return accountNames?.get(id);
    };
    /** The outcome of the runner as the chat shows it: its provider and account by name. */
    const outcomeOf = async (raw: RunnerOutcome | undefined): Promise<AgentRunOutcome | undefined> => {
        if (!raw) return undefined;
        const accountLabel = raw.paidBy ? await nameOf(raw.paidBy.account) : undefined;
        return {
            status: raw.status,
            ...(raw.usage ? { usage: raw.usage } : {}),
            ...(raw.paidBy ? { paidBy: { ...raw.paidBy, providerLabel: PROVIDER_NAMES[raw.paidBy.provider] ?? raw.paidBy.provider, ...(accountLabel ? { accountLabel } : {}) } } : {}),
            ...(raw.model ? { model: raw.model } : {}),
            ...(raw.resolvedModel ? { resolvedModel: raw.resolvedModel } : {}),
        };
    };
    return {
        models: () => models,
        defaultModel: () => defaultHarnessModel(models, defaults),
        // CR-070: the effort of the subscription of a model, for the settings and the composer to show it.
        effortOf: (value: string) => {
            const picked = modelOf(value);
            return picked ? defaults[picked.provider]?.reasoning : undefined;
        },
        choiceFor: (agent: string) => projectChoice(project, agent, models, aliases),
        // CR-107: the default an app gives its agent, saved as `provider::model`, as the model of the runner.
        modelFor: (saved: string) => runnerModelFor(saved, models, aliases),
        ...(resolveProjectModel ? {
            async resolveFor(projectId: string, agent: string) {
                const row = await resolveProjectModel(projectId, agent);
                if (!row) return undefined;
                // Read against the models of the runner when asked: they may come after the chat started.
                return {
                    get model() { return projectChoice({ agents: { [agent]: row } }, agent, models, aliases)?.model; },
                    ...(row.effort ? { reasoning: row.effort } : {}),
                };
            },
        } : {}),
        unavailable: () => unavailable,
        async refresh(options: { fresh?: boolean } = {}) {
            const [read, given, chosen] = await Promise.all([
                // CR-103: fresh when the menu opened (runner 2.30: it reads the providers again); else its copy.
                client.models(options.fresh ? { fresh: true } : {}),
                loadDefaults ? loadDefaults().catch(() => ({})) : Promise.resolve({}),
                loadProjectModels ? Promise.resolve().then(loadProjectModels).catch(() => undefined) : Promise.resolve(undefined),
            ]);
            models = harnessModels(read, texts, await runnerModelNames(read));
            unavailable = unavailableModels(read, texts);
            aliases = runnerAliases(read);
            defaults = given;
            project = chosen ?? {};
            return models;
        },
        async turn(turn: AgenticoHarnessTurn) {
            const picked = modelOf(turn.model);
            if (!picked) throw new Error(texts.noProvider);
            // CR-047: the effort the project chose for the agent, else the default of the subscription; CR-070: else the
            // end of the chain, as the settings show it (never the model's own).
            const model = withReasoning(picked, turn.reasoning ?? defaults[picked.provider]?.reasoning ?? DEFAULT_EFFORT);
            let text = '';
            let reasoning = '';
            let outcome: RunnerOutcome | undefined;
            try {
                if (turn.first) await client.chats.start(turn.chatId, turn.tools);
                const events = client.chats.send(turn.chatId, {
                    text: turn.prompt,
                    model,
                    // CR-033 (runner 2.1): the tools of this turn, which follow the page; a runner before 2.1 keeps those of the start.
                    ...(turn.first ? {} : { tools: turn.tools }),
                    // CR-034 (runner 2.3): the instructions that stay the same, as the system prompt; a runner before ignores it.
                    ...(turn.system ? { system: turn.system } : {}),
                    ...(turn.attachments?.length ? { attachments: turn.attachments.map((file) => ({ name: file.name ?? 'file', mimeType: file.mimeType, base64: file.base64 })) } : {}),
                }, turn.signal);
                for await (const event of events) {
                    if (event.type === 'text') {
                        text += event.text;
                        turn.onText(text);
                    } else if (event.type === 'reasoning') {
                        reasoning += event.text;
                        turn.onReasoning(reasoning);
                    } else if (event.type === 'step') {
                        turn.onStep({ id: event.id, label: event.label, status: event.status });
                    } else if (event.type === 'tool-call') {
                        // A tool of the agent: run in the app (approval, step, card), its answer back to the harness.
                        const answer = await turn.callTool(event.name, event.input);
                        await client.chats.answerCall(turn.chatId, event.id, answer);
                    } else if (event.type === 'error') {
                        outcome = event.outcome;
                        const until = noCreditUntil(event);
                        throw until ? new Error(texts.noCredit(timeOf(until))) : new Error(texts.failed(event.message));
                    } else if (event.type === 'done') {
                        outcome = event.outcome;
                        break;
                    }
                }
            } catch (error) {
                if (turn.signal.aborted) throw error;
                // The runner closed the chat (to make room, or it restarted): Agentico starts it again.
                if (!turn.first && error instanceof RunnerError && error.status === 404 && error.code === 'no-chat') throw new HarnessChatGone();
                throw failureOf(error, texts);
            }
            if (reasoning) turn.onReasoning(reasoning, { done: true });
            const said = await outcomeOf(outcome);
            return { text, ...(said ? { outcome: said } : {}) };
        },
        async close(chatId: string) {
            await client.chats.close(chatId).catch(() => false);
        },
    };
}
