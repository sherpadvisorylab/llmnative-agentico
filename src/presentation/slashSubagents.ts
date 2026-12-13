// CR-060: "/" in the composers of the main chat (the one that starts it and the one of the session): the sub agents the
// person may call, of the app and of the other apps switched on, grouped by app. Chosen, the message starts with its id;
// the session loads it (OrchestratorRunner).
import { useMemo, useSyncExternalStore } from 'react';
import type { EditorCommand } from '@llmnative/react';
import { chatPackagesVersion, subscribeChatPackages } from '../domain/chatPackages';
import { getChatSubagents, isPackageSubagent } from '../domain/subagentRegistry';
import { useAgenticoI18n } from '../i18n';
import { useAgentico } from './AgenticoContext';

/** The id a message chose with "/" at its start (`/crm__classifier …`), when it is one of the sub agents. */
export function chosenSubagent(text: string): string | undefined {
    const id = /^\/([A-Za-z0-9_.-]+)(\s|$)/.exec(text.trim())?.[1];
    return id && getChatSubagents().some((manifest) => manifest.id === id) ? id : undefined;
}

/** The commands of "/": one per sub agent offered to the person; `onChoose` hears the one chosen. */
export function useSlashSubagents(onChoose?: (id: string) => void): EditorCommand[] {
    const t = useAgenticoI18n();
    const { chatAgentsOff } = useAgentico();
    const version = useSyncExternalStore(subscribeChatPackages, chatPackagesVersion);
    return useMemo(() => getChatSubagents()
        .filter((manifest) => !manifest.onlyWhenAnchored && !chatAgentsOff.includes(manifest.id))
        .map((manifest) => ({
            name: manifest.id,
            description: manifest.label,
            icon: manifest.icon ?? 'bot',
            group: isPackageSubagent(manifest.id) ? manifest.id.split('__')[0] : t.packagesOwn,
            handler: () => {
                onChoose?.(manifest.id);
                return `/${manifest.id} `;
            },
        })),
        // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, chatAgentsOff, t]);
}
