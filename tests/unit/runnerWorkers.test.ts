import { describe, expect, it } from 'vitest';
import { suggestedWorkers, workersValid } from '../../src/domain/runnerWorkers';

const GB = 1024 ** 3;

describe('the workers of a runner (#44)', () => {
    it('what a machine suggests: one worker each 3 GB free, never more than its cores; the cores but one shared', () => {
        expect(suggestedWorkers({ totalBytes: 12 * GB, availableBytes: 8 * GB, cpus: 6 })).toEqual({ maxRuns: 2, agentMemory: '3g', agentCpus: 2.5 });
        expect(suggestedWorkers({ totalBytes: 4 * GB, availableBytes: 1 * GB, cpus: 2 })).toEqual({ maxRuns: 1, agentMemory: '3g', agentCpus: 1 });
        expect(suggestedWorkers({ totalBytes: 64 * GB, availableBytes: 60 * GB, cpus: 4 })).toEqual({ maxRuns: 4, agentMemory: '10g', agentCpus: 0.5 });
    });

    it('the values the runner takes', () => {
        expect(workersValid({ maxRuns: 2, agentMemory: '512m', agentCpus: 1.5 })).toBe(true);
        expect(workersValid({ maxRuns: null, agentMemory: null, agentCpus: null })).toBe(true);
        for (const wrong of [{ maxRuns: 0 }, { maxRuns: 1.5 }, { agentMemory: '3gb' }, { agentMemory: '0g' }, { agentCpus: 0.7 }, { agentCpus: 65 }]) expect(workersValid(wrong)).toBe(false);
    });
});
