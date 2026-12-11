// CR-055: the packages of other apps on the runner, read for the chat where the backend has them (`backend.packages`):
// once, again when a package is switched on or off (`reloadChatPackages`) and when the person comes back to the tab.
// Mounted by the provider only with a backend; nothing changes without packages.
import { useEffect, useMemo } from 'react';
import type { AgenticoBackend } from '../backend/agenticoBackend';
import { setChatPackages, setChatPackagesReload, type ChatPackagesLabels } from '../domain/chatPackages';
import { useAgenticoI18n } from '../i18n';

export function ChatPackagesLoader({ backend }: { backend: AgenticoBackend }) {
    const t = useAgenticoI18n();
    const labels = useMemo<ChatPackagesLabels>(() => ({
        running: t.packagesChatRunning,
        failed: t.packagesChatFailed,
        once: t.packagesChatOnce,
        belowThreshold: t.packagesChatBelowThreshold,
        confidence: t.packagesChatConfidence,
        done: t.packagesChatDone,
        launched: t.packagesRunLaunched,
        backgroundParam: t.packagesRunBackgroundParam,
        resumeParam: t.packagesRunResumeParam,
    }), [t]);
    const client = backend.packages;
    useEffect(() => {
        if (!client) return;
        let live = true;
        // A runner that does not answer: the chat offers no package of other apps, as without a runner.
        const read = async () => {
            const state = await client.get().catch(() => null);
            if (live) setChatPackages(state, client, labels);
        };
        setChatPackagesReload(read);
        void read();
        const onVisible = () => { if (globalThis.document?.visibilityState === 'visible') void read(); };
        globalThis.document?.addEventListener('visibilitychange', onVisible);
        return () => {
            live = false;
            globalThis.document?.removeEventListener('visibilitychange', onVisible);
            setChatPackagesReload(null);
            setChatPackages(null, null, labels);
        };
    }, [client, labels]);
    return null;
}
