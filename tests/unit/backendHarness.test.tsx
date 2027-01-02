import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoProvider, agenticoTranslations, createAgenticoBackend, type AgenticoBackend, type AgenticoSettingsConfig } from '../../src';
import { BackendHarness, cachedHarnessModels } from '../../src/presentation/BackendHarness';
import { AgenticoSettingsProvider, useAgenticoSettings } from '../../src/presentation/AgenticoSettingsContext';
import type { AgenticoHarness } from '../../src/domain/harness';
import type { CloudChat } from '../../src/presentation/harnessContext';
import { defaultHarnessModel, projectChoice, runnerAliases, runnerModelFor, withReasoning } from '../../src/backend/runnerHarness';

// CR-026: the harness of the runner of the namespace reads its models once per backend, however often the host
// renders — with the strings of Agentico of the host too (a new object each render looped on /v1/models).

function runnerBackend() {
    const asked: string[] = [];
    const fetch = (async (input: string | URL | Request) => {
        const url = String(input instanceof Request ? input.url : input);
        asked.push(new URL(url).pathname);
        if (url.endsWith('/runner/v1/models')) {
            return Response.json({ providers: [{ id: 'claude-code', kind: 'subscription', models: ['haiku'], accounts: 1, available: 1, yours: 0, tenant: 1 }] });
        }
        return new Response('{}', { status: 404 });
    }) as typeof globalThis.fetch;
    return { backend: createAgenticoBackend({ baseUrl: 'https://host.test/api/agentico', fetch }), asked };
}

describe('the harness of the backend', () => {
    it('reads the models of the runner once, across renders of the host with its own strings', async () => {
        const { backend, asked } = runnerBackend();
        let rerender: () => void = () => undefined;
        function Host() {
            const [, setTick] = useState(0);
            rerender = () => setTick((tick) => tick + 1);
            const settings: AgenticoSettingsConfig = { backend };
            return (
                <MemoryRouter>
                    <DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default">
                        <AgenticoProvider settings={settings}>{null}</AgenticoProvider>
                    </DataProvider>
                </MemoryRouter>
            );
        }
        render(<I18nProvider config={{ locale: 'it', translations: { it: agenticoTranslations.it } }}><Host /></I18nProvider>);
        await waitFor(() => expect(asked.filter((path) => path.endsWith('/runner/v1/models'))).toHaveLength(1));
        for (let index = 0; index < 5; index += 1) await act(async () => rerender());
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(asked.filter((path) => path.endsWith('/runner/v1/models'))).toHaveLength(1);
    });
});

describe('the defaults of the subscriptions (CR-030)', () => {
    const models = [
        { label: 'sonnet', value: 'runner:claude-code/sonnet' },
        { label: 'opus', value: 'runner:claude-code/opus' },
        { label: 'OpenCode Go · kimi-k3', value: 'runner:opencode-go/kimi-k3' },
    ];

    it('a chat starts on the default model of the first subscription that has one it runs; none: on the catalog', () => {
        expect(defaultHarnessModel(models, {})).toBeUndefined();
        expect(defaultHarnessModel(models, { 'opencode-go': { model: 'kimi-k3' } })).toBe('runner:opencode-go/kimi-k3');
        expect(defaultHarnessModel(models, { 'claude-code': { model: 'opus' }, 'opencode-go': { model: 'kimi-k3' } })).toBe('runner:claude-code/opus');
        // A model the subscription does not run now is passed over.
        expect(defaultHarnessModel(models, { 'claude-code': { model: 'gone' }, 'opencode-go': { model: 'kimi-k3' } })).toBe('runner:opencode-go/kimi-k3');
        expect(defaultHarnessModel(models, { 'claude-code': { reasoning: 'high' } })).toBeUndefined();
    });

    it('CR-047: the choice of the project for an agent, as the harness names its models (only one it runs now)', () => {
        const models = [{ value: 'runner:claude-code/opus', label: 'opus' }, { value: 'runner:opencode-go/kimi-k3', label: 'kimi' }];
        const project = { chat: { model: 'claude-code::opus', effort: 'high' as const }, agents: { writer: { effort: 'low' as const }, gone: { model: 'claude-code::nope' }, cloud: { model: 'openai/gpt-x', threshold: 0.9 } } };
        expect(projectChoice(project, 'chat', models)).toEqual({ model: 'runner:claude-code/opus', reasoning: 'high' });
        expect(projectChoice(project, 'writer', models)).toEqual({ reasoning: 'low' });
        expect(projectChoice(project, 'gone', models)).toBeUndefined();
        expect(projectChoice(project, 'cloud', models)).toBeUndefined();
        expect(projectChoice(project, 'other', models)).toBeUndefined();
    });

    it('CR-107: a model saved as provider::model (the default of an app) as the runner names it, only one it runs now', () => {
        const models = [{ value: 'runner:claude-code/opus', label: 'opus' }];
        expect(runnerModelFor('claude-code::opus', models)).toBe('runner:claude-code/opus');
        expect(runnerModelFor('claude-code::nope', models)).toBeUndefined();
        expect(runnerModelFor('opus', models)).toBeUndefined();
    });

    it('CR-107: a model saved by its version (claude-opus-5-6) is the alias of the runner that runs as it', () => {
        const read = { providers: [{ id: 'claude-code', models: ['opus', 'sonnet'], resolved: { opus: 'claude-opus-5-6', sonnet: 'claude-sonnet-5-6' }, available: 1, yours: 1, tenant: 0 }] } as never;
        const aliases = runnerAliases(read);
        expect(aliases).toEqual({ 'runner:claude-code/claude-opus-5-6': 'runner:claude-code/opus', 'runner:claude-code/claude-sonnet-5-6': 'runner:claude-code/sonnet' });
        const models = [{ value: 'runner:claude-code/opus', label: 'Claude Opus 5.6' }, { value: 'runner:claude-code/sonnet', label: 'Claude Sonnet 5.6' }];
        expect(runnerModelFor('claude-code::claude-opus-5-6', models, aliases)).toBe('runner:claude-code/opus');
        expect(projectChoice({ agents: { dev: { model: 'claude-code::claude-sonnet-5-6', effort: 'low' } } }, 'dev', models, aliases)).toEqual({ model: 'runner:claude-code/sonnet', reasoning: 'low' });
        expect(runnerModelFor('claude-code::claude-haiku-5-5', models, aliases)).toBeUndefined();
    });

    it('how much it reasons: Claude Code by its effort, opencode by the variant (medium: its own default)', () => {
        expect(withReasoning({ provider: 'claude-code', model: 'opus' }, 'max')).toEqual({ provider: 'claude-code', model: 'opus', effort: 'max' });
        expect(withReasoning({ provider: 'opencode-go', model: 'kimi-k3' }, 'high')).toEqual({ provider: 'opencode-go', model: 'kimi-k3', variant: 'high' });
        expect(withReasoning({ provider: 'opencode-go', model: 'kimi-k3' }, 'medium')).toEqual({ provider: 'opencode-go', model: 'kimi-k3' });
        expect(withReasoning({ provider: 'claude-code', model: 'opus' }, undefined)).toEqual({ provider: 'claude-code', model: 'opus' });
    });
});

// The models of the runner in the composer: shown at once from the last read, read again when the settings close (a
// subscription connected or taken away) and when the person comes back to the tab.
const providers = (count: number) => ({ providers: count ? [{ id: 'claude-code', kind: 'subscription', models: ['sonnet'], accounts: count, available: count, yours: 0, tenant: count }] : [] });

function backendOf(read: () => unknown, id?: string): AgenticoBackend {
    return {
        ...(id ? { id } : {}),
        runner: () => ({ models: async () => read() }),
        runnerDefaults: { get: async () => ({}) },
    } as unknown as AgenticoBackend;
}

let settingsPanel: ReturnType<typeof useAgenticoSettings> | undefined;
function SettingsProbe() {
    settingsPanel = useAgenticoSettings();
    return null;
}

function mount(backend: AgenticoBackend) {
    const offered: Array<AgenticoHarness | null> = [];
    render(
        <I18nProvider>
            <AgenticoSettingsProvider config={{ backend }}>
                <SettingsProbe />
                <BackendHarness backend={backend} onChange={(harness) => offered.push(harness)} />
            </AgenticoSettingsProvider>
        </I18nProvider>,
    );
    const last = () => offered.at(-1)?.models().map((model) => model.value) ?? null;
    return { offered, last };
}

describe('the models of the runner in the composer', () => {
    afterEach(() => localStorage.clear());

    it('are read again when the settings close: a subscription connected shows without a reload', async () => {
        let accounts = 0;
        const read = vi.fn(() => providers(accounts));
        const { last } = mount(backendOf(read));
        await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
        expect(last()).toBeNull();
        act(() => settingsPanel!.open());
        accounts = 1;
        act(() => settingsPanel!.close());
        await waitFor(() => expect(last()).toEqual(['runner:claude-code/sonnet']));
    });

    it('CR-074: with the chats of the organization on the Cloud none is offered, and the chat starts on its default; back on the runner they show', async () => {
        let where: 'cloud' | undefined = 'cloud';
        const backend = {
            id: 'cloudy',
            runner: () => ({ models: async () => providers(1) }),
            runnerDefaults: { get: async () => ({}) },
            me: async () => ({ ...(where ? { chat: { where, default: { model: 'openai/gpt-5', effort: 'high' } } } : {}), models: { chat: { effort: 'low' } } }),
        } as unknown as AgenticoBackend;
        const offered: Array<AgenticoHarness | null> = [];
        const cloud: Array<CloudChat | null> = [];
        // For the subagents of a project of the app, which have no model of the catalog.
        const project: Array<AgenticoHarness | null> = [];
        render(<I18nProvider><AgenticoSettingsProvider config={{ backend }}><BackendHarness backend={backend} onChange={(harness) => offered.push(harness)} onCloudChat={(chat) => cloud.push(chat)} onProjectHarness={(harness) => project.push(harness)} /></AgenticoSettingsProvider></I18nProvider>);
        await waitFor(() => expect(cloud.at(-1)).toEqual({ model: 'openai/gpt-5', reasoning: 'low' }));
        expect(offered.at(-1) ?? null).toBeNull();
        expect(project.at(-1)?.models().map((model) => model.value)).toEqual(['runner:claude-code/sonnet']);
        expect(cachedHarnessModels('cloudy')).toEqual([]);
        where = undefined;
        act(() => { document.dispatchEvent(new Event('visibilitychange')); });
        await waitFor(() => expect(offered.at(-1)?.models().map((model) => model.value)).toEqual(['runner:claude-code/sonnet']));
        expect(cloud.at(-1)).toBeNull();
        expect(project.at(-1)).toBeNull();
    });

    it('are read again when the person comes back to the tab', async () => {
        let accounts = 1;
        const { last } = mount(backendOf(() => providers(accounts)));
        await waitFor(() => expect(last()).toEqual(['runner:claude-code/sonnet']));
        accounts = 0;
        act(() => { document.dispatchEvent(new Event('visibilitychange')); });
        await waitFor(() => expect(last()).toBeNull());
    });

    it('with an id, the ones read last are shown at once, before the runner answers', async () => {
        let answer!: (value: unknown) => void;
        const pending = new Promise((resolve) => { answer = resolve; });
        localStorage.setItem('agentico.harness.models.demo', JSON.stringify([{ label: 'Claude Code · sonnet', value: 'runner:claude-code/sonnet', group: 'Claude Code' }]));
        const { last } = mount(backendOf(() => pending, 'demo'));
        expect(last()).toEqual(['runner:claude-code/sonnet']);
        await act(async () => { answer(providers(0)); });
        await waitFor(() => expect(last()).toBeNull());
        expect(cachedHarnessModels('demo')).toEqual([]);
    });
});

