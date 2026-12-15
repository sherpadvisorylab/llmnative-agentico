/**
 * 0.79.1: a failed update says where the runner went back to (`from`). Once the runner is at another release (updated
 * since, by hand or by its builder), that outcome is old: not shown. Without a release read, it is shown as before.
 */
export function failedUpdateStillHolds<T extends { status: string; from: string }>(update: T | undefined, release: string | undefined): update is T {
    if (update?.status !== 'failed') return false;
    return !release || release === update.from;
}
