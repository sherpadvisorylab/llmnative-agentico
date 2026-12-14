// CR-026: the harness of the runner of the namespace, built by Agentico from the server of the host: the models of the
// person's subscriptions next to the API models, for every agent. Offered only when the runner answers; otherwise
// Agentico stays on the API models. Mounted by the provider only with a backend (it reads the texts of Agentico).
// The models are read again when the settings close (a subscription connected or taken away) and when the person
// comes back to the tab; with `backend.id` the ones read last are shown at once, before the runner answers.
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { interpolate } from '@llmnative/react';
import type { AgenticoBackend } from '../backend/agenticoBackend';
import { createRunnerHarness } from '../backend/runnerHarness';
import type { AgentExecutorModel } from '../domain/agentDefinition';
import type { AgenticoHarness } from '../domain/harness';
import { useAgenticoI18n } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';

const storageKey = (id: string) => `agentico.harness.models.${id}`;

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

export function BackendHarness({ backend, onChange }: { backend: AgenticoBackend; onChange: (harness: AgenticoHarness | null) => void }) {
    const t = useAgenticoI18n();
    const { isOpen } = useAgenticoSettings();
    // The texts are read when used: the harness follows the backend only, never a new render of the host.
    const texts = useRef(t);
    texts.current = t;
    const harness = useMemo(() => createRunnerHarness(backend.runner(), {
        group: (provider) => interpolate(texts.current.harnessGroup, { provider }),
        noCredit: (at) => interpolate(texts.current.harnessNoCredit, { at }),
        get noProvider() { return texts.current.harnessNoProvider; },
        get noRunner() { return texts.current.harnessNoRunner; },
        failed: (code) => interpolate(texts.current.harnessFailed, { code }),
    }, cachedHarnessModels(backend.id), () => backend.runnerDefaults.get(), () => backend.runnerAccountNames(), () => backend.me().then((me) => me.models),
    // CR-061: an agent of a project of the app follows what Agentico resolves for that project.
    backend.projects?.resolve ? (project, agent) => backend.projects!.resolve!(project, [{ id: agent }]).then((read) => read.agents[agent]) : undefined), [backend]);
    const offer = useCallback((models: AgentExecutorModel[]) => {
        onChange(models.length ? { ...harness, models: () => models, defaultModel: harness.defaultModel, choiceFor: harness.choiceFor, ...(harness.resolveFor ? { resolveFor: harness.resolveFor } : {}) } : null);
    }, [harness, onChange]);
    const read = useCallback(() => harness.refresh().then(
        (models) => {
            keepHarnessModels(backend.id, models);
            return models;
        },
        () => [] as AgentExecutorModel[],
    ), [harness, backend.id]);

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
