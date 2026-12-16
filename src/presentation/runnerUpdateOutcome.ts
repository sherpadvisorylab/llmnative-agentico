import { interpolate } from '@llmnative/react';
import type { AgenticoDict } from '../i18n/types';

/**
 * 0.79.1: a failed update says where the runner went back to (`from`). Once the runner is at another release (updated
 * since, by hand or by its builder), that outcome is old: not shown. Without a release read, it is shown as before.
 */
export function failedUpdateStillHolds<T extends { status: string; from: string }>(update: T | undefined, release: string | undefined): update is T {
    if (update?.status !== 'failed') return false;
    return !release || release === update.from;
}

/** CR-034: whether `a` is a release after `b` (x.y.z). */
export function newerVersion(a: string, b: string): boolean {
    const parts = (value: string) => value.split('-')[0].split('.').map((part) => Number(part) || 0);
    const [x, y] = [parts(a), parts(b)];
    for (let index = 0; index < 3; index += 1) if ((x[index] ?? 0) !== (y[index] ?? 0)) return (x[index] ?? 0) > (y[index] ?? 0);
    return false;
}

/** What a failed update of a runner says: its reason, and where the runner went back to (the sheet and CR-066). */
export function failedUpdateMessage(t: AgenticoDict, update: { to: string; from: string; error?: string }): string {
    // Coolify puts nothing back by itself: what is there is to be seen in its panel.
    if (update.error === 'timeout') return interpolate(t.runnerUpdateTimeout, { to: update.to });
    const why = update.error === 'pull' ? t.runnerUpdateError_pull : update.error === 'unhealthy' ? t.runnerUpdateError_unhealthy : t.runnerUpdateError_start;
    return interpolate(t.runnerUpdateFailed, { to: update.to, from: update.from, why });
}
