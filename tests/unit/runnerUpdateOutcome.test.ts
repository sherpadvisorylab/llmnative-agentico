// 0.79.1: the outcome of a failed update of a runner, shown only while the runner is where it went back to.
import { describe, expect, it } from 'vitest';
import { failedUpdateStillHolds } from '../../src/presentation/runnerUpdateOutcome';

describe('a failed update of a runner', () => {
    const failed = { status: 'failed', from: '2.16.0', to: '2.17.0' };

    it('shown while the runner is at the release it went back to, or when its release is not read', () => {
        expect(failedUpdateStillHolds(failed, '2.16.0')).toBe(true);
        expect(failedUpdateStillHolds(failed, undefined)).toBe(true);
    });

    it('not once the runner is at another release (updated since: playbook-runner 0.75.0 after 2.16.0)', () => {
        expect(failedUpdateStillHolds(failed, '0.75.0')).toBe(false);
        expect(failedUpdateStillHolds(failed, '2.17.0')).toBe(false);
    });

    it('not an update that did not fail, nor none', () => {
        expect(failedUpdateStillHolds({ status: 'done', from: '2.16.0' }, '2.16.0')).toBe(false);
        expect(failedUpdateStillHolds(undefined, '2.16.0')).toBe(false);
    });
});
