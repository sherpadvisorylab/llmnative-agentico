import { describe, expect, it } from 'vitest';
import { DEFAULT_EFFORT, resolveAgentModel, runnerDefaultModel } from '../../src/domain/projectModels';

describe('#45: the model an agent will use', () => {
    it('takes the model of the project, else of the agent, else of where it runs', () => {
        const place = { model: 'claude-code::opus', effort: 'high' as const };
        expect(resolveAgentModel({ project: { model: 'p' }, agent: { model: 'a', effort: 'low' }, place })).toEqual({ model: 'p', effort: 'low', from: { model: 'project', effort: 'agent' } });
        expect(resolveAgentModel({ agent: { model: 'a' }, place })).toEqual({ model: 'a', effort: 'high', from: { model: 'agent', effort: 'place' } });
        expect(resolveAgentModel({ project: { effort: 'max' }, place })).toEqual({ model: 'claude-code::opus', effort: 'max', from: { model: 'place', effort: 'project' } });
        expect(resolveAgentModel({ place })).toEqual({ ...place, from: { model: 'place', effort: 'place' } });
    });

    it('CR-070: a model runs with an effort — medium when no level says one', () => {
        expect(DEFAULT_EFFORT).toBe('medium');
        expect(resolveAgentModel({ project: { model: 'p' }, place: { model: 'claude-code::opus' } })).toEqual({ model: 'p', effort: 'medium', from: { model: 'project', effort: 'default' } });
        expect(resolveAgentModel({ agent: { model: 'a' }, place: { model: 'claude-code::opus', effort: 'high' } })).toEqual({ model: 'a', effort: 'high', from: { model: 'agent', effort: 'place' } });
        // No model: no effort either (nothing runs).
        expect(resolveAgentModel({ project: { effort: 'low' } })).toEqual({ effort: 'low', from: { effort: 'project' } });
    });

    it('says nothing when no one has a model', () => {
        expect(resolveAgentModel({})).toEqual({ from: {} });
        expect(resolveAgentModel({ project: null, agent: null, place: null })).toEqual({ from: {} });
    });

    it('the default of a runner: the first subscription with a model', () => {
        expect(runnerDefaultModel(undefined)).toBeNull();
        expect(runnerDefaultModel({ 'claude-code': { reasoning: 'high' } })).toBeNull();
        expect(runnerDefaultModel({ 'claude-code': {}, 'opencode-go': { model: 'kimi-k2', effort: 'low' } })).toEqual({ model: 'opencode-go::kimi-k2', label: 'kimi-k2', effort: 'low' });
    });
});

describe('#45: the choices of a project as the runner keeps them', () => {
    it('only the agents on a model of a provider of the runner, with their effort', async () => {
        const { runnerChoicesOf } = await import('../../src/server/server');
        expect(runnerChoicesOf(null)).toEqual({});
        expect(runnerChoicesOf({ agents: { analyst: { model: 'claude-code::opus', effort: 'max' }, cloud: { model: 'openai/gpt-5' }, none: { threshold: 0.5 }, 'bad id!': { model: 'claude-code::opus' } } }))
            .toEqual({ analyst: { provider: 'claude-code', model: 'opus', effort: 'max' } });
    });
});
