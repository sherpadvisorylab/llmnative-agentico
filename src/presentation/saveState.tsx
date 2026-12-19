// Every Save of Agentico is on only when something changed (decision of 10/12/2026): `useDirty` remembers what a window
// opened with and says whether it differs now; `SaveFooter` is the foot of a window with that Save and Cancel.
import React, { useRef } from 'react';
import { ActionButton, LoadingButton } from '@llmnative/react';
import { useAgenticoI18n } from '../i18n';

/**
 * Whether `value` differs from what it was when `ready` first held (default: at once): compared as JSON, so a value
 * changed and put back is no change. Before `ready` (what to edit is still being read) nothing is dirty.
 */
export function useDirty(value: unknown, ready = true): boolean {
    const initial = useRef<string | null>(null);
    const now = JSON.stringify(value ?? null);
    if (!ready) return false;
    if (initial.current === null) initial.current = now;
    return now !== initial.current;
}

/** The foot of a window: Save (on only when `dirty`), then Cancel. `onSave` closes the window itself when it is done. */
export function SaveFooter({ dirty, onSave, onCancel, label, loadingLabel, disabled }: {
    dirty: boolean;
    onSave: () => Promise<unknown> | unknown;
    onCancel: () => void;
    label?: string;
    /** CR-079: what Save says while it waits (e.g. "Switching on…"). */
    loadingLabel?: string;
    /** Off for another reason too (a field missing). */
    disabled?: boolean;
}) {
    const t = useAgenticoI18n();
    return (
        <>
            <LoadingButton variant="primary" label={label ?? t.settingsSave} {...(loadingLabel ? { loadingLabel } : {})} disabled={!dirty || Boolean(disabled)} onClick={async () => { await onSave(); }} />
            <ActionButton variant="link" label={t.cancelEdit} onClick={onCancel} />
        </>
    );
}
