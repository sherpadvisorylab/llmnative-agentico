import React, { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { z } from 'zod';
import { I18nProvider } from '@llmnative/react';
import {
    Agentico,
    AgenticoProvider,
    registerDestinations,
    registerSubagents,
    useAgentico,
    type AgenticoScope,
    type EntityChatSnapshot,
    type SubagentManifest,
} from '../../src';
import { saveEntityChat } from '../../src/domain/entityChatStore';

type Params = { source: string };
type Result = { title: string };

const save = vi.fn(async () => ({ id: 'component-hero' }));

function manifest(): SubagentManifest<Params, Params, Result> {
    return {
        id: 'importer',
        label: 'Importer',
        icon: 'bot',
        description: 'Imports.',
        indexPath: '/importer',
        destinationIds: ['library'],
        commands: [{ name: 'start', summary: 'Start', inputSchema: z.object({ source: z.string() }), outputSchema: z.object({}), describeOutput: () => 'importer' }],
        definition: {
            buildContext: (params) => params,
            buildPrompt: () => 'prompt',
            buildFollowUpPrompt: (text) => text,
            parseResponse: (raw) => { try { const v = JSON.parse(raw) as Result; return v.title ? v : null; } catch { return null; } },
            fallback: () => ({ title: 'fallback' }),
        },
        toParams: (input) => ({ source: String(input.source ?? '') }),
    };
}

function Resumer({ snapshot }: { snapshot: EntityChatSnapshot }) {
    const { resumeEntityChat } = useAgentico();
    useEffect(() => { resumeEntityChat('importer', snapshot.entityId, snapshot); }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

const snapshotOf = (applied?: string[]): EntityChatSnapshot => ({
    scopeId: 'acme', subagentId: 'importer', entityId: 'component-hero', params: { source: '<h1>Hi</h1>' }, title: 'Hero', savedAt: 1,
    history: [{ role: 'assistant', content: '{"title":"Hero"}' }, { role: 'assistant', content: 'Done, anything else?' }],
    activity: [{ id: 'a', kind: 'thinking', label: 'Importer', status: 'done', detail: 'Done, anything else?' }],
    ...(applied ? { applied } : {}),
});

function renderResumed(snapshot: EntityChatSnapshot) {
    return render(
        <I18nProvider>
            <AgenticoProvider scope={{ id: 'acme', dataProvider: {} } as unknown as AgenticoScope}>
                <Resumer snapshot={snapshot} />
                <Agentico />
            </AgenticoProvider>
        </I18nProvider>,
    );
}

beforeEach(() => {
    localStorage.clear();
    save.mockClear();
    registerSubagents([manifest()]);
    registerDestinations({ library: { id: 'library', label: 'Save to library', apply: save } });
});
afterEach(() => { localStorage.clear(); });

describe('a chat reopened from the history', () => {
    it('shows its result again, read from its last reply that holds one, with its destinations', async () => {
        renderResumed(snapshotOf());
        const button = await screen.findByRole('button', { name: /Save to library/ });
        expect(button).toBeEnabled();
        fireEvent.click(button);
        await waitFor(() => expect(save).toHaveBeenCalledWith({ title: 'Hero' }, expect.anything(), expect.anything()));
    });

    it('shows a destination its result was already applied to as done', async () => {
        renderResumed(snapshotOf(['library']));
        const button = await screen.findByRole('button', { name: /Save to library/ });
        expect(button.textContent).toContain('✓');
    });
});

describe('the destinations a chat was applied to', () => {
    it('are kept by every later save', () => {
        const base = { scopeId: 'acme', subagentId: 'importer', entityId: 'e', params: {}, title: 'E', history: [], activity: [] };
        saveEntityChat({ ...base, applied: ['library'] });
        saveEntityChat(base);
        saveEntityChat({ ...base, applied: ['json-export'] });
        const saved = (JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => localStorage.getItem(k)?.includes('"importer"'))!)!) as EntityChatSnapshot[])[0];
        expect(saved.applied).toEqual(['library', 'json-export']);
    });
});
