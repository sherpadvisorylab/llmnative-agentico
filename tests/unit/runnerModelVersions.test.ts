import { describe, expect, it, vi } from 'vitest';
import type { RunnerModels } from '@llmnative/runner/client';

vi.mock('@llmnative/react', async (original) => ({
    ...(await original<typeof import('@llmnative/react')>()),
    // models.dev as the framework reads it: a name for the versions it knows.
    withModelsDevNames: vi.fn(async (_provider: string, models: Array<{ model: string }>) => models.map((model) => (model.model === 'claude-opus-5-5' ? { ...model, name: 'Claude Opus 5.5' } : model))),
}));

const { harnessModels, runnerModelNames } = await import('../../src/backend/runnerHarness');

const texts = { group: (provider: string) => `${provider} · your subscription` };
const offer: RunnerModels = {
    providers: [{
        id: 'claude-code', kind: 'subscription', models: ['haiku', 'sonnet', 'opus'], accounts: 1, available: 1, yours: 1, tenant: 0,
        resolved: { opus: 'claude-opus-5-5', sonnet: 'claude-sonnet-9-9' },
    }],
};

describe('CR-099: the version of the models of the runner', () => {
    it('an alias of a known version by the name of models.dev, the alias small; without a name the version small; without a version as before', async () => {
        const models = harnessModels(offer, texts, await runnerModelNames(offer));
        expect(models).toEqual([
            { label: 'haiku', value: 'runner:claude-code/haiku', group: 'Claude Code · your subscription' },
            { label: 'sonnet', detail: 'claude-sonnet-9-9', value: 'runner:claude-code/sonnet', group: 'Claude Code · your subscription' },
            { label: 'Claude Opus 5.5', detail: 'opus', value: 'runner:claude-code/opus', group: 'Claude Code · your subscription' },
        ]);
    });

    it('a runner before 2.27 (no resolved) gives the aliases as before, with no lookup', async () => {
        const old: RunnerModels = { providers: [{ ...offer.providers[0]!, resolved: undefined }] };
        expect(await runnerModelNames(old)).toEqual({});
        expect(harnessModels(old, texts).map((model) => model.label)).toEqual(['haiku', 'sonnet', 'opus']);
        expect(harnessModels(old, texts).every((model) => model.detail === undefined)).toBe(true);
    });
});
