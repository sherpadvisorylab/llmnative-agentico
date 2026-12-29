import { describe, expect, it } from 'vitest';
import type { AIModelDescriptor } from '@llmnative/react';
import { runnerModelLabel } from '../../src/backend/runnerHarness';
import { cloudModelOption } from '../../src/presentation/AgenticoProjects';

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
});
