import { describe, expect, it } from 'vitest';
import { planPlaces } from '../../src/domain/organizationPlace';
import { resolveAgentModel } from '../../src/domain/projectModels';

describe('CR-074: the places the projects chose become the organization’s', () => {
    const plan = (given: Partial<Parameters<typeof planPlaces>[0]>) => planPlaces({ runnerId: 'r1', choices: [], usable: (id) => ['r1', 'r2', 'r3'].includes(id), followers: false, ...given });
    const choice = (project: string, where: string) => ({ project, where });

    it('nothing to do: no choice, the same runner, or one that went', () => {
        expect(plan({})).toEqual({ left: [] });
        expect(plan({ choices: [choice('a', 'r1'), choice('b', 'r1')] })).toEqual({ left: [] });
        expect(plan({ choices: [choice('a', 'gone')] })).toEqual({ left: [] });
    });

    it('one other runner for every project: the one of the chats; of the background when there was none', () => {
        expect(plan({ choices: [choice('a', 'r2'), choice('b', 'r2')] })).toEqual({ chat: 'r2', left: [] });
        expect(plan({ runnerId: undefined, choices: [choice('a', 'r2')] })).toEqual({ background: 'r2', left: [] });
    });

    it('what cannot be decided is left for the admin: several places, projects that follow, the Cloud, a place of the chats already there', () => {
        expect(plan({ choices: [choice('a', 'r2'), choice('b', 'r3')] })).toEqual({ left: [choice('a', 'r2'), choice('b', 'r3')] });
        expect(plan({ choices: [choice('a', 'r1'), choice('b', 'r2')] })).toEqual({ left: [choice('b', 'r2')] });
        expect(plan({ choices: [choice('a', 'r2')], followers: true })).toEqual({ left: [choice('a', 'r2')] });
        expect(plan({ choices: [choice('a', 'cloud')] })).toEqual({ left: [choice('a', 'cloud')] });
        expect(plan({ chatWhere: 'r3', choices: [choice('a', 'r2'), choice('b', 'r3')] })).toEqual({ left: [choice('a', 'r2')] });
    });

    it('the default of the organization comes after the agent and before the place', () => {
        const place = { model: 'claude-code::opus', effort: 'high' as const };
        expect(resolveAgentModel({ organization: { model: 'claude-code::sonnet' }, place })).toMatchObject({ model: 'claude-code::sonnet', from: { model: 'organization' } });
        expect(resolveAgentModel({ project: { model: 'p' }, organization: { model: 'o', effort: 'low' }, place })).toEqual({ model: 'p', effort: 'low', from: { model: 'project', effort: 'organization' } });
    });
});
