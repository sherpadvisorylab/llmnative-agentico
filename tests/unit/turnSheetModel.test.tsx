import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';

vi.mock('@llmnative/react', async (original) => ({
    ...(await original<typeof import('@llmnative/react')>()),
    // models.dev as the framework reads it: a name for the models it knows.
    withModelsDevNames: vi.fn(async (_provider: string, models: Array<{ model: string }>) => models.map((model) => (model.model === 'claude-opus-5-6' ? { ...model, name: 'Claude Opus 5.6' } : model))),
}));
import { modelValue, sheetOfOutcome, sheetOfRun } from '../../src/presentation/TurnSheet';

// CR-101: the technical sheet of a turn says the model an alias of Claude Code ran as, never a version guessed.

describe('CR-101: the model a turn ran as in its technical sheet', () => {
    it('takes the model the runner says an alias ran as, from a turn of a chat and from a run of a workflow', () => {
        expect(sheetOfOutcome({ status: 'ok', model: 'opus', resolvedModel: 'claude-opus-5-6' })).toMatchObject({ model: 'opus', resolvedModel: 'claude-opus-5-6' });
        expect(sheetOfRun({ id: 'r', object: 'o', agent: 'a', status: 'ok', at: '2026-12-30T00:00:00Z', model: 'opus', resolvedModel: 'claude-opus-5-6' })).toMatchObject({ model: 'opus', resolvedModel: 'claude-opus-5-6' });
        expect(sheetOfOutcome({ status: 'ok', model: 'opus' })).not.toHaveProperty('resolvedModel');
    });

    it('shows its name with the alias small, its id without a name, and the alias alone for a turn of before', () => {
        const names = { 'claude-code::claude-opus-5-6': 'Claude Opus 5.6' };
        expect(render(<>{modelValue({ model: 'opus', resolvedModel: 'claude-opus-5-6' }, names)}</>).container.textContent).toBe('Claude Opus 5.6 opus');
        expect(render(<>{modelValue({ model: 'sonnet', resolvedModel: 'claude-sonnet-5-6' }, names)}</>).container.textContent).toBe('claude-sonnet-5-6 sonnet');
        expect(modelValue({ model: 'opus' }, names)).toBe('opus');
        expect(modelValue({ model: 'claude-haiku-5-5' }, names)).toBe('claude-haiku-5-5');
    });
});
