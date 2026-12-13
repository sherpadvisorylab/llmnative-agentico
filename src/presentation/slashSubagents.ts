// CR-060: "/" in the composers of the main chat (the one that starts it and the one of the session): the sub agents the
// person may call, of the app and of the other apps switched on, grouped by app. Chosen, the message starts with its id;
// the session loads it (OrchestratorRunner).
import { useMemo, useSyncExternalStore } from 'react';
import type { EditorCommand } from '@llmnative/react';
import { chatPackagesVersion, subscribeChatPackages } from '../domain/chatPackages';
import { getChatSubagents, slashNameOf } from '../domain/subagentRegistry';
import { useAgenticoI18n } from '../i18n';
import { useAgentico } from './AgenticoContext';

/** The id of the sub agent a message chose with "/" at its start (`/crm/classifier …`, or its id), when it is one. */
export function chosenSubagent(text: string): string | undefined {
    const name = /^\/([A-Za-z0-9_./-]+)(\s|$)/.exec(text.trim())?.[1];
    if (!name) return undefined;
    return getChatSubagents().find((manifest) => slashNameOf(manifest.id) === name || manifest.id === name)?.id;
}

/** The commands of "/": one per sub agent offered to the person; `onChoose` hears the one chosen. */
export function useSlashSubagents(onChoose?: (id: string) => void): EditorCommand[] {
    const t = useAgenticoI18n();
    const { chatAgentsOff } = useAgentico();
    const version = useSyncExternalStore(subscribeChatPackages, chatPackagesVersion);
    return useMemo(() => getChatSubagents()
        .filter((manifest) => !manifest.onlyWhenAnchored && !chatAgentsOff.includes(manifest.id))
        .map((manifest) => ({
            // The name with "/" between app and agent (and the levels after), never the id of the tools of the model.
            name: slashNameOf(manifest.id),
            description: manifest.label,
            icon: manifest.icon ?? 'bot',
            // One section of "/": other commands may come in their own.
            group: t.slashSubagents,
            handler: () => {
                onChoose?.(manifest.id);
                return `/${slashNameOf(manifest.id)} `;
            },
        })),
        // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, chatAgentsOff, t]);
}
