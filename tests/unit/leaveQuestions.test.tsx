import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';

// CR-088: a message of the person while the questions of an agent of Agentico are open. The agent runs on a model of
// its executor alongside the AI catalog (not a remote subagent): the model hears that the questions had no answer.
vi.mock('@llmnative/react', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@llmnative/react')>();
    return { ...actual, useAIProviderRegistry: () => ({ registry: {} }) };
});
vi.mock('../../src/presentation/useAIModelCatalog', () => ({
    useAIModelCatalog: () => ({ hasProviders: false, modelsByProvider: {}, modelsLoading: false, selectedModel: '', setSelectedModel: () => undefined }),
}));

const { useAgent, skippedQuestionsNote } = await import('../../src');
type Definition = import('../../src').AgentDefinition<{ project: string }, { project: string }, { text: string }>;

const questions = [
    { id: 'db', header: 'Database', question: 'Which database?', options: [{ label: 'Postgres' }, { label: 'SQLite' }] },
    { id: 'mode', question: 'How do we go on?', options: [{ label: 'Step by step' }, { label: 'All at once' }] },
];

const wrapper = ({ children }: { children: React.ReactNode }) => <I18nProvider>{children}</I18nProvider>;

describe('a message of the person instead of the answers (CR-088)', () => {
    it('names the questions that had no answer', () => {
        expect(skippedQuestionsNote(questions)).toContain('(Database; How do we go on?)');
        expect(skippedQuestionsNote([])).not.toContain('(');
    });

    it('stops the turn that waits for the answers, closes the questions and tells the model', async () => {
        const texts: string[] = [];
        const definition: Definition = {
            buildContext: (params) => params,
            buildPrompt: (params) => `You talk about ${params.project}.`,
            buildFollowUpPrompt: (text) => text,
            parseResponse: (raw) => (raw.trim() ? { text: raw.trim() } : null),
            fallback: () => ({ text: 'no model' }),
            conversational: true,
            executor: {
                alongside: true,
                models: () => [{ label: 'Claude Opus', value: 'h:opus' }],
                turn: async (turn) => {
                    texts.push(turn.text);
                    // The first turn waits for the answers (the session of the executor asked them).
                    if (texts.length === 1) await turn.onQuestions(questions, { id: 'q1' });
                    return { text: texts.length === 1 ? 'Answered.' : 'Searching the memory.' };
                },
            },
        };
        const { result } = renderHook(() => useAgent(definition, { defaultEnabled: true }), { wrapper });
        await act(async () => { await result.current.resume({ project: 'shop' }, { history: [], activity: [] }); });
        let first!: Promise<unknown>;
        act(() => { first = result.current.sendMessage('Plan the shop'); });
        await waitFor(() => expect(result.current.activity.at(-1)?.parts?.some((part) => part.type === 'questions')).toBe(true));
        expect(result.current.running).toBe(true);
        const asking = result.current.activity.at(-1)!;

        await act(async () => { await result.current.sendMessage('Search the memory of the project first'); });
        await first;
        expect(result.current.error).toBeNull();
        // The next message of the same chat, with the note for the model before it.
        expect(texts).toHaveLength(2);
        expect(texts[1]).toBe(`${skippedQuestionsNote(questions)}\n\nSearch the memory of the project first`);
        // The questions are closed: shown, not answered, and the turn that asked them stopped.
        const entry = result.current.activity.find((item) => item.id === asking.id)!;
        expect(entry.status).toBe('stopped');
        expect(entry.parts?.find((part) => part.type === 'questions')).toMatchObject({ id: 'q1', skipped: true });
        expect(entry.parts?.find((part) => part.type === 'questions')).not.toHaveProperty('answers');
        expect(result.current.activity.filter((item) => item.kind === 'user').map((item) => item.detail)).toEqual(['Plan the shop', 'Search the memory of the project first']);
        expect(result.current.activity.at(-1)?.detail).toBe('Searching the memory.');
    });
});
