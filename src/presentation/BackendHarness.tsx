// CR-026: the harness of the runner of the namespace, built by Agentico from the server of the host: the models of the
// person's subscriptions next to the API models, for every agent. Offered only when the runner answers; otherwise
// Agentico stays on the API models. Mounted by the provider only with a backend (it reads the texts of Agentico).
// The models are read again when the settings close (a subscription connected or taken away) and when the person
// comes back to the tab; with `backend.id` the ones read last are shown at once, before the runner answers.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { interpolate } from '@llmnative/react';
import type { AgenticoBackend, AgenticoMe } from '../backend/agenticoBackend';
import { createRunnerHarness } from '../backend/runnerHarness';
import type { AgentExecutorModel } from '../domain/agentDefinition';
import type { AgenticoHarness } from '../domain/harness';
import { useAgenticoI18n } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import type { CloudChat } from './harnessContext';

const storageKey = (id: string) => `agentico.harness.models.${id}`;
/** CR-103: a fresh read of the models of the runner of the last minute counts: reopening the menu is no call. */
export const HARNESS_FRESH_MS = 60 * 1000;

/** The models of the runner read last for this backend, kept in the browser (names only, nothing secret). */
export function cachedHarnessModels(id: string | undefined): AgentExecutorModel[] {
    if (!id) return [];
    try {
        const saved = JSON.parse(globalThis.localStorage?.getItem(storageKey(id)) ?? '[]') as unknown;
        return Array.isArray(saved) ? saved.filter((item): item is AgentExecutorModel => !!item && typeof item.value === 'string' && typeof item.label === 'string') : [];
    } catch {
        return [];
    }
}

function keepHarnessModels(id: string | undefined, models: AgentExecutorModel[]) {
    if (!id) return;
    try {
        if (models.length) globalThis.localStorage?.setItem(storageKey(id), JSON.stringify(models));
        else globalThis.localStorage?.removeItem(storageKey(id));
    } catch {
        // No storage (a private window): read each time.
    }
}

/** CR-074: what the chats on the Cloud start with: the project's choice, else the organization's; null on a runner. */
function cloudChatOf(me: AgenticoMe | null): CloudChat | null {
    if (me?.chat?.where !== 'cloud') return null;
    const project = me.models?.chat;
    const model = project?.model ?? me.chat.default?.model;
    const reasoning = project?.effort ?? me.chat.default?.effort;
    return { ...(model ? { model } : {}), ...(reasoning ? { reasoning } : {}) };
}

export function BackendHarness({ backend, onChange, onCloudChat, onProjectHarness }: { backend: AgenticoBackend; onChange: (harness: AgenticoHarness | null) => void; onCloudChat?: (chat: CloudChat | null) => void; onProjectHarness?: (harness: AgenticoHarness | null) => void }) {
    const t = useAgenticoI18n();
    const { isOpen } = useAgenticoSettings();
    // The texts are read when used: the harness follows the backend only, never a new render of the host.
    const texts = useRef(t);
    texts.current = t;
    // Who the person is, read once with the models of the runner.
    const mine = useRef<Promise<AgenticoMe> | null>(null);
    const harness = useMemo(() => createRunnerHarness(backend.runner(), {
        group: (provider) => interpolate(texts.current.harnessGroup, { provider }),
        noCredit: (at) => interpolate(texts.current.harnessNoCredit, { at }),
        get noProvider() { return texts.current.harnessNoProvider; },
        get noRunner() { return texts.current.harnessNoRunner; },
        failed: (code) => interpolate(texts.current.harnessFailed, { code }),
        get modelsUnavailable() { return texts.current.harnessModelsUnavailable; },
    }, cachedHarnessModels(backend.id), () => backend.runnerDefaults.get('chat'), () => backend.runnerAccountNames(), () => (mine.current ?? backend.me()).then((me) => me.models),
    // CR-061: an agent of a project of the app follows what Agentico resolves for that project.
    backend.projects?.resolve ? (project, agent) => backend.projects!.resolve!(project, [{ id: agent }]).then((read) => read.agents[agent]) : undefined), [backend]);
    // CR-103: the menu of the models opened: the models read fresh from the runner, at most once a minute.
    const freshen = useRef<() => void>(() => undefined);
    const given = useCallback((models: AgentExecutorModel[]): AgenticoHarness | null => (
        models.length ? { ...harness, models: () => models, defaultModel: harness.defaultModel, choiceFor: harness.choiceFor, ...(harness.resolveFor ? { resolveFor: harness.resolveFor } : {}), freshen: () => freshen.current() } : null
    ), [harness]);
    const offer = useCallback((models: AgentExecutorModel[]) => onChange(given(models)), [given, onChange]);
    const read = useCallback(async (fresh = false) => {
        const asked = Promise.resolve().then(() => backend.me());
        mine.current = asked;
        const [models, me] = await Promise.all([harness.refresh({ fresh }).catch(() => null), asked.catch(() => null)]);
        // CR-074: the organization has its chats on the Cloud: no model of the runner is offered to them.
        const cloud = cloudChatOf(me);
        onCloudChat?.(cloud);
        onProjectHarness?.(cloud ? given(models ?? []) : null);
        if (cloud) {
            keepHarnessModels(backend.id, []);
            return [] as AgentExecutorModel[];
        }
        if (models) keepHarnessModels(backend.id, models);
        return models ?? [];
    }, [harness, backend, given, onCloudChat, onProjectHarness]);

    const freshAt = useRef(0);
    freshen.current = () => {
        if (Date.now() - freshAt.current < HARNESS_FRESH_MS) return;
        freshAt.current = Date.now();
        void read(true).then(offer);
    };

    useEffect(() => {
        let current = true;
        // The models read last, at once; then the ones the runner gives now.
        const cached = harness.models();
        if (cached.length) offer(cached);
        void read().then((models) => { if (current) offer(models); });
        const again = () => {
            if (document.visibilityState === 'visible') void read().then((models) => { if (current) offer(models); });
        };
        document.addEventListener('visibilitychange', again);
        return () => {
            current = false;
            document.removeEventListener('visibilitychange', again);
            onChange(null);
        };
    }, [harness, offer, read, onChange]);

    // The settings closed: a subscription may have been connected or taken away.
    const wasOpen = useRef(isOpen);
    useEffect(() => {
        if (wasOpen.current && !isOpen) void read().then(offer);
        wasOpen.current = isOpen;
    }, [isOpen, read, offer]);
    return null;
}
