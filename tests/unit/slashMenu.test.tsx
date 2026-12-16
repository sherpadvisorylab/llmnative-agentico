// CR-060: "/" in the main chat: the sub agents the person may call, each a command of the composer; chosen, it is loaded
// for the session and the message starts with its name.
import React, { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { z } from 'zod';
import { I18nProvider, type EditorCommand } from '@llmnative/react';

const mockProvider = {
    id: 'mock', label: 'Mock', defaultModel: 'm',
    getCapabilities: async () => ({}),
    validateApiKey: async () => ({ ok: true }),
    complete: async () => ({ type: 'text' as const, text: 'Hello.' }),
};
vi.mock('@llmnative/react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@llmnative/react')>();
    return { ...actual, useAIProviderRegistry: () => ({ registry: { mock: mockProvider } }) };
});
vi.mock('../../src/presentation/useAIModelCatalog', () => {
    const catalog = { hasProviders: true, modelsByProvider: {}, modelsLoading: false, selectedModel: 'mock/m', setSelectedModel: () => undefined };
    return { useAIModelCatalog: () => catalog };
});

const { Agentico, AgenticoProvider, registerSubagents, useAgentico } = await import('../../src');

const manifest = (id: string, label: string, extra: Record<string, unknown> = {}) => ({
    id, label, icon: 'code', description: label,
    commands: [{ name: 'run', summary: label, inputSchema: z.object({}), describeOutput: () => '' }],
    definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: (text: string) => text, parseResponse: () => null, fallback: () => ({}) },
    toParams: (input: Record<string, unknown>) => input,
    ...extra,
}) as never;

let commands: EditorCommand[] | undefined;
let choice: string | null = null;
function Probe() {
    const { startOrchestrator, task, slashChoice } = useAgentico();
    choice = slashChoice;
    useEffect(() => { startOrchestrator('Hi'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    commands = task?.composerCommands;
    return null;
}

beforeEach(() => {
    localStorage.clear();
    commands = undefined;
    registerSubagents([manifest('liquid', 'Liquid importer'), manifest('editor', 'Page editor', { onlyWhenAnchored: true })]);
});
afterEach(() => {
    localStorage.clear();
    registerSubagents([]);
});

describe('CR-060: the menu with "/" in the main chat', () => {
    it('a sub agent shows as its slashLabel under its slashGroup, its slashName to type (framework CR-168)', async () => {
        registerSubagents([manifest('anna', 'Anna (analyst) · shop', { slashName: 'shop/delivery/anna', slashLabel: 'Anna (analyst)', slashGroup: 'Delivery (shop)', author: { name: 'Anna' } })]);
        render(
            <I18nProvider>
                <AgenticoProvider scope={{ id: 'acme', dataProvider: {} } as never}>
                    <Probe />
                    <Agentico />
                </AgenticoProvider>
            </I18nProvider>,
        );
        await waitFor(() => expect(commands?.length).toBeGreaterThan(0));
        expect(commands!.map((command) => [command.name, command.label, command.group])).toEqual([['shop/delivery/anna', 'Anna (analyst)', 'Delivery (shop)']]);
        // With who it is in the chat, its avatar; without, its icon only.
        expect(commands![0].avatar).toBeTruthy();
    });

    it('lists the sub agents the person may call; the one chosen is a badge of the composer, not text', async () => {
        render(
            <I18nProvider>
                <AgenticoProvider scope={{ id: 'acme', dataProvider: {} } as never}>
                    <Probe />
                    <Agentico />
                </AgenticoProvider>
            </I18nProvider>,
        );
        await waitFor(() => expect(commands?.length).toBeGreaterThan(0));
        // One for a page only (onlyWhenAnchored) is not in the menu.
        // Its line is its label, under "Sub agents" when it gives no heading of its own.
        expect(commands!.map((command) => [command.name, command.label, command.group])).toEqual([['liquid', 'Liquid importer', 'Sub agents']]);
        expect(await commands![0].handler!({ value: '/li', textBeforeCaret: '/li', textAfterCaret: '', trigger: '/', query: 'li' })).toBe('');
        await waitFor(() => expect(choice).toBe('liquid'));
    });

    it('a message that starts with /<id> of a sub agent chose it; any other does not', async () => {
        const { chosenSubagent } = await import('../../src/presentation/slashSubagents');
        expect(chosenSubagent('/liquid make a hero')).toBe('liquid');
        expect(chosenSubagent('  /liquid')).toBe('liquid');
        expect(chosenSubagent('/unknown hi')).toBeUndefined();
        expect(chosenSubagent('use /liquid')).toBeUndefined();
        const { slashPrefixOf, withSlashChoice } = await import('../../src/presentation/slashSubagents');
        expect(withSlashChoice('make a hero', 'liquid')).toBe('/liquid make a hero');
        expect(withSlashChoice('make a hero', null)).toBe('make a hero');
        expect(slashPrefixOf('/liquid make a hero')).toEqual({ id: 'liquid', name: 'liquid', label: 'Liquid importer', rest: 'make a hero' });
    });
});
