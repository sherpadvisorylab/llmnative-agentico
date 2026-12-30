import { describe, expect, it, vi } from 'vitest';
import type { AIModelDescriptor } from '@llmnative/react';

vi.mock('@llmnative/react', async (original) => ({
    ...(await original<typeof import('@llmnative/react')>()),
    // models.dev as the framework reads it: a name for the models it knows.
    withModelsDevNames: vi.fn(async (_provider: string, models: Array<{ model: string }>) => models.map((model) => (model.model === 'claude-sonnet-5-5' ? { ...model, name: 'Claude Sonnet 5.5' } : model))),
}));
import { runnerModelLabel } from '../../src/backend/runnerHarness';
import { recommendedText } from '../../src/presentation/agentSheet';
import { cloudModelOption, defaultLabelOf, modelLabelIn, modelNamesOf, modelRefOf, unnamedVersions } from '../../src/presentation/AgenticoProjects';

describe('CR-100: names and versions of the models in Projects', () => {
    it('an alias of the runner as in the composer: the name of its version, else its version as detail, else the alias', () => {
        const provider = { resolved: { opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-9-9' } };
        const names = { 'claude-opus-5-5': 'Claude Opus 5.5' };
        expect(runnerModelLabel(provider, 'opus', names)).toEqual({ label: 'Claude Opus 5.5', detail: 'opus' });
        expect(runnerModelLabel(provider, 'sonnet', names)).toEqual({ label: 'sonnet', detail: 'claude-sonnet-9-9' });
        expect(runnerModelLabel(provider, 'haiku', names)).toEqual({ label: 'haiku' });
        expect(runnerModelLabel({}, 'opus', names)).toEqual({ label: 'opus' });
    });

    it('a model of the Cloud by the name of models.dev with its id as detail; the value unchanged', () => {
        const model = (extra: Partial<AIModelDescriptor>): AIModelDescriptor => ({ id: 'opencode:claude-opus-5-5', provider: 'opencode', model: 'claude-opus-5-5', label: 'claude-opus-5-5', ...extra });
        expect(cloudModelOption(model({ name: 'Claude Opus 5.5' }))).toEqual({ value: 'opencode:claude-opus-5-5', label: 'Claude Opus 5.5', detail: 'claude-opus-5-5' });
        expect(cloudModelOption(model({}))).toEqual({ value: 'opencode:claude-opus-5-5', label: 'claude-opus-5-5' });
    });

    it('the default of an agent or of where it runs by the name of its model among those of the row, else as before', () => {
        const groups = [
            { id: 'opencode', label: 'OpenCode', models: [{ value: 'opencode/claude-sonnet-5-5', label: 'Claude Sonnet 5.5', detail: 'claude-sonnet-5-5' }] },
            { id: 'claude-code', label: 'Claude Code', models: [{ value: 'claude-code::sonnet', label: 'Claude Sonnet 5.5', detail: 'sonnet' }] },
        ];
        expect(modelLabelIn(groups, 'opencode/claude-sonnet-5-5')).toBe('Claude Sonnet 5.5');
        expect(modelLabelIn(groups, 'claude-code::sonnet')).toBe('Claude Sonnet 5.5');
        expect(modelLabelIn(groups, 'opencode/deepseek-v4.1-flash')).toBeUndefined();
        expect(modelLabelIn(groups, undefined)).toBeUndefined();
        // A model of the row without a name (an alias the runner has not run): no name, the label of the default stays.
        expect(modelLabelIn([{ id: 'claude-code', label: 'Claude Code', models: [{ value: 'claude-code::haiku', label: 'haiku' }] }], 'claude-code::haiku')).toBeUndefined();
    });

    it('the default model of an agent on the runner or the Cloud: its provider and model, and its name from models.dev', async () => {
        expect(modelRefOf('opencode::claude-sonnet-5-5')).toEqual({ provider: 'opencode', model: 'claude-sonnet-5-5' });
        expect(modelRefOf('opencode/claude-sonnet-5-5')).toEqual({ provider: 'opencode', model: 'claude-sonnet-5-5' });
        expect(modelRefOf('sonnet')).toBeNull();
        expect(await modelNamesOf(['opencode::claude-sonnet-5-5', 'opencode::not-a-model-x', 'sonnet'])).toEqual({ 'opencode::claude-sonnet-5-5': 'Claude Sonnet 5.5' });
    });

    it('the default of a row: the name of its model, else its label already a name, else the name of the version of its alias', () => {
        const runner = [{ id: 'claude-code', label: 'Claude Code', models: [{ value: 'claude-code::sonnet', label: 'sonnet', detail: 'claude-sonnet-5-5' }] }];
        expect(unnamedVersions(runner)).toEqual(['claude-code::claude-sonnet-5-5']);
        // The version of the alias named on models.dev.
        expect(defaultLabelOf({ model: 'claude-code::sonnet', label: 'sonnet' }, runner, { 'claude-code::claude-sonnet-5-5': 'Claude Sonnet 5.5' })).toBe('Claude Sonnet 5.5');
        // A label already a name (the default of the runner by its version) stays.
        expect(defaultLabelOf({ model: 'claude-code::sonnet', label: 'Claude Sonnet 5.5' }, runner, {})).toBe('Claude Sonnet 5.5');
        // The default of an agent named on models.dev.
        expect(defaultLabelOf({ model: 'opencode::claude-sonnet-5-5', label: 'claude-sonnet-5-5' }, [], { 'opencode::claude-sonnet-5-5': 'Claude Sonnet 5.5' })).toBe('Claude Sonnet 5.5');
        // Nothing known: as before.
        expect(defaultLabelOf({ model: 'claude-code::sonnet', label: 'sonnet' }, runner, {})).toBe('sonnet');
    });

    it('the model an agent recommends (Subagents → Recommended) by the name of models.dev, else by its id', () => {
        const effortLabel = ((effort: string) => effort[0]!.toUpperCase() + effort.slice(1)) as Parameters<typeof recommendedText>[1];
        const names = { 'opencode::claude-sonnet-5-5': 'Claude Sonnet 5.5' };
        expect(recommendedText({ model: 'opencode::claude-sonnet-5-5', effort: 'high' }, effortLabel, names)).toBe('Claude Sonnet 5.5 · High');
        expect(recommendedText({ model: 'opencode::deepseek-v4.1-flash', effort: 'high' }, effortLabel, names)).toBe('deepseek-v4.1-flash · High');
        expect(recommendedText({ model: 'opencode::claude-sonnet-5-5' }, effortLabel)).toBe('claude-sonnet-5-5 · Medium');
        expect(recommendedText(undefined, effortLabel, names)).toBe('—');
    });
});
