import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { z } from 'zod';
import { I18nProvider } from '@llmnative/react';
import { AgenticoProvider, agenticoTranslations, registerDestinations, registerPackageDestination, registerSubagents, useSubagentComponentContext, type AgenticoScope, type ResultDestination, type SubagentManifest } from '../../src';
import { CardPart } from '../../src/presentation/AgentActivityLog';
import { runCard, setChatPackages, type ChatPackagesClient, type ChatPackagesLabels, type ChatRunCardData } from '../../src/domain/chatPackages';
import { componentSubagentOf, packageTwinOf, resultMetaOf } from '../../src/domain/subagentRegistry';
import { createOrchestratorAgentDefinition, type OrchestratorAgentContext } from '../../src/domain/orchestrator/agenticoOrchestratorAgent';
import type { AgentSchema } from '../../src/domain/agentSchema';
import type { PackagesState, PackageView } from '../../src/domain/runnerPackages';
import type { AgentCardPart } from '../../src/domain/messageParts';
import type { AgentActivityEntry } from '../../src/presentation/useAgent';

// CR-058: the results of the packages of the app go where those of the browser go — the destinations from the card of
// a run in the background, the components open of the subagent of the browser with the same name.

const labels: ChatPackagesLabels = { running: '{label}', failed: '{error}', once: 'once', belowThreshold: 'below', confidence: '{percent}%', done: 'done' };
const urlInput: AgentSchema = { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] };
const theme: AgentSchema = { type: 'object', properties: { color: { type: 'string' } }, required: ['color'] };
const view = (over: Partial<PackageView>): PackageView => ({
    kind: 'agent', name: 'cms/theme', owner: 'cms', own: true, version: '1.0.0', label: 'Theme extractor (runner)', description: 'Reads a theme.',
    status: 'ready', active: true, writes: false, execution: 'harness',
    commands: [{ name: 'extract', summary: 'Extracts', inputSchema: urlInput, outputSchema: theme }],
    ...over,
});
const state: PackagesState = {
    runner: { id: 'r1', name: 'Runner A' },
    editable: true,
    packages: [
        view({}),
        view({ name: 'cms/report', label: 'Report' }),
        view({ name: 'crm/theme', owner: 'crm', own: false, label: 'Theme of the CRM' }),
    ],
};
const client = (): ChatPackagesClient => ({ run: vi.fn(), launch: vi.fn(), getRun: vi.fn(), runEvents: vi.fn() });

function browserSubagent(id: string): SubagentManifest<any, any, any> {
    return {
        id,
        label: id,
        icon: 'bot',
        description: `The ${id} of the browser.`,
        commands: [{ name: 'extract', summary: 'Extracts', inputSchema: z.object({ url: z.string() }), outputSchema: z.object({}), describeOutput: () => '{}' }],
        componentContexts: { editor: { agenticoHint: 'The theme open.', userMessage: 'Fills the theme.' } },
        definition: {
            buildContext: () => ({}),
            buildPrompt: () => '',
            buildFollowUpPrompt: (text: string) => text,
            parseResponse: () => null,
            fallback: () => ({}),
        },
        toParams: (input: Record<string, unknown>) => input,
    } as SubagentManifest<any, any, any>;
}

afterEach(() => {
    cleanup();
    setChatPackages(null, null, labels);
    registerSubagents([]);
});

describe('a package of the app and the subagent of the browser with its name', () => {
    it('are one agent: its components take the result, never those of a package of another app', () => {
        registerSubagents([browserSubagent('theme')]);
        setChatPackages(state, client(), labels);
        expect(packageTwinOf('cms__theme')).toBe('theme');
        expect(componentSubagentOf('cms__theme')).toBe('theme');
        // A package of the app without a subagent of its name, and one of another app: none.
        expect(packageTwinOf('cms__report')).toBeUndefined();
        expect(packageTwinOf('crm__theme')).toBeUndefined();
        expect(componentSubagentOf('crm__theme')).toBe('crm__theme');
        expect(componentSubagentOf('theme')).toBe('theme');
    });

    it('a result carries the fields of the input, without the parameters of the chat', () => {
        registerSubagents([browserSubagent('theme')]);
        setChatPackages(state, client(), labels);
        expect(resultMetaOf('cms__theme', { command: 'extract', input: { url: 'https://a.it', background: true, resume: 'r' } }, 'a.it'))
            .toEqual({ url: 'https://a.it', command: 'extract', input: { url: 'https://a.it', background: true, resume: 'r' }, pinnedEntityId: 'a.it' });
        // A subagent of the browser: its parameters as they are.
        expect(resultMetaOf('theme', { url: 'https://a.it' })).toEqual({ url: 'https://a.it' });
    });

    it('the orchestrator offers the package where it offers its twin: on the page anchored to it and by the routing', () => {
        registerSubagents([browserSubagent('theme'), browserSubagent('redirects')]);
        setChatPackages(state, client(), labels);
        const definition = createOrchestratorAgentDefinition({ unavailable: 'off', continueWithoutAi: 'go', preparing: '{label}', collecting: '{label}' });
        const names = (params: Record<string, unknown>) => definition.getTools!(params as never, definition.buildContext(params as never) as OrchestratorAgentContext).map((tool) => tool.name);
        const scoped = names({ userGoal: '', pageContext: null, scopedSubagentId: 'theme', route: { subagentIds: ['redirects'], toolNames: [] } });
        expect(scoped).toEqual(expect.arrayContaining(['theme_extract', 'cms__theme_extract']));
        expect(scoped).not.toContain('crm__theme_extract');
        const routed = names({ userGoal: '', pageContext: null, scopedSubagentId: null, route: { subagentIds: ['theme'], toolNames: [] } });
        expect(routed).toEqual(expect.arrayContaining(['theme_extract', 'cms__theme_extract']));
        const elsewhere = names({ userGoal: '', pageContext: null, scopedSubagentId: null, route: { subagentIds: ['redirects'], toolNames: [] } });
        expect(elsewhere).not.toContain('cms__theme_extract');
    });
});

describe('the card of a run in the background, once the agent gave its result', () => {
    const received: Array<{ result: unknown; meta: Record<string, unknown> }> = [];
    function Editor() {
        useSubagentComponentContext('theme', 'editor', (result, meta) => received.push({ result, meta }), undefined, true, 'a.it');
        return null;
    }

    function show(data: ChatRunCardData, onCardUpdate = vi.fn()) {
        const card = runCard(data);
        const part: AgentCardPart = { type: 'card', ...card, outcome: { status: 'done', text: 'Done' } };
        const entry = { id: 'e1', role: 'assistant', text: '', parts: [part] } as unknown as AgentActivityEntry;
        render(
            <I18nProvider config={{ locale: 'en', translations: { en: agenticoTranslations.en } }}>
                <AgenticoProvider scope={{ id: 'acme' } as AgenticoScope}>
                    <Editor />
                    <CardPart entry={entry} part={part} questions={{ canAnswer: () => true, onAnswer: async () => undefined, onCardUpdate }} />
                </AgenticoProvider>
            </I18nProvider>,
        );
        return onCardUpdate;
    }

    const done: ChatRunCardData = { runId: 'run_1', kind: 'agent', name: 'cms/theme', label: 'Theme extractor (runner)', status: 'ok', background: true, result: { color: '#0a7cff' }, input: { url: 'https://a.it' }, command: 'extract' };

    it('offers the destinations of its package, the component open and JSON; the one applied stays marked with the card', async () => {
        received.length = 0;
        const save: ResultDestination = { id: 'theme-save', label: 'Save the theme', apply: vi.fn(async () => ({ id: 'a.it' })) };
        registerDestinations({ 'theme-save': save });
        registerPackageDestination('cms/theme', ['theme-save']);
        registerSubagents([browserSubagent('theme')]);
        setChatPackages(state, client(), labels);
        const saved = show(done);

        fireEvent.click(await screen.findByRole('button', { name: 'Save the theme' }));
        await waitFor(() => expect(save.apply).toHaveBeenCalled());
        const [result, , meta] = (save.apply as ReturnType<typeof vi.fn>).mock.calls[0];
        expect(result).toEqual({ color: '#0a7cff' });
        expect(meta).toMatchObject({ url: 'https://a.it', input: { url: 'https://a.it' }, command: 'extract', pinnedEntityId: 'a.it' });
        await waitFor(() => expect(saved).toHaveBeenCalledWith('e1', expect.any(String), expect.objectContaining({ data: { agenticoRun: expect.objectContaining({ applied: ['theme-save'] }) } }), undefined));

        // The editor of the theme open takes it, as from the subagent of the browser.
        const live = screen.getAllByRole('button').find((button) => button.textContent?.includes('componente aperto'))!;
        fireEvent.click(live);
        await waitFor(() => expect(received).toHaveLength(1));
        expect(received[0]).toMatchObject({ result: { color: '#0a7cff' }, meta: { url: 'https://a.it' } });
        expect(screen.getByRole('button', { name: 'Export as JSON' })).toBeTruthy();
    });

    it('a destination applied before is shown applied when the chat is opened again', async () => {
        registerDestinations({ 'theme-save': { id: 'theme-save', label: 'Save the theme', apply: vi.fn() } });
        registerPackageDestination('cms/theme', ['theme-save']);
        registerSubagents([browserSubagent('theme')]);
        setChatPackages(state, client(), labels);
        show({ ...done, applied: ['theme-save'] });
        expect((await screen.findByRole('button', { name: '✓ Save the theme' }))).toBeTruthy();
    });

    it('offers nothing below the threshold, for a tool, or for a package the chat does not have', () => {
        registerSubagents([browserSubagent('theme')]);
        setChatPackages(state, client(), labels);
        show({ ...done, runId: 'run_2', status: 'below-threshold' });
        show({ ...done, runId: 'run_3', kind: 'tool', name: 'cms/lookup' });
        show({ ...done, runId: 'run_4', name: 'cms/gone' });
        expect(screen.queryByRole('button', { name: 'Export as JSON' })).toBeNull();
    });
});
