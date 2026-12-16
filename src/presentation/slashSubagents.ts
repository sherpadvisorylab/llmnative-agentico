// CR-060: "/" in the composers of the main chat (the one that starts it and the one of the session): the sub agents the
// person may call, of the app and of the other apps switched on, grouped by app. Chosen, the message starts with its id;
// the session loads it (OrchestratorRunner).
import { createElement, useMemo, useSyncExternalStore } from 'react';
import type { EditorCommand } from '@llmnative/react';
import { chatPackagesVersion, subscribeChatPackages } from '../domain/chatPackages';
import { findSubagentManifest, getChatSubagents, slashNameOf } from '../domain/subagentRegistry';
import { useAgenticoI18n } from '../i18n';
import { useAgentico } from './AgenticoContext';
import { ChatAvatar } from './AgentActivityLog';
import type { ChatAuthor } from '../domain/entityChatStore';

/** In "/", the picture of an agent as the chat shows it (framework CR-168). */
export const slashAvatar = (author: ChatAuthor) => createElement(ChatAvatar, { author, size: 16 });

/** The id of the sub agent a message chose with "/" at its start (`/crm/classifier …`, or its id), when it is one. */
export function chosenSubagent(text: string): string | undefined {
    const name = /^\/([A-Za-z0-9_./-]+)(\s|$)/.exec(text.trim())?.[1];
    if (!name) return undefined;
    return getChatSubagents().find((manifest) => slashNameOf(manifest.id) === name || manifest.id === name)?.id;
}

/** A message that starts with "/<name>" of a sub agent: that sub agent (its label) and the rest of the message. */
export function slashPrefixOf(text: string): { id: string; name: string; label: string; rest: string } | null {
    const id = chosenSubagent(text);
    if (!id) return null;
    const rest = text.trim().replace(/^\/\S+\s*/, '');
    return { id, name: slashNameOf(id), label: findSubagentManifest(id)?.label ?? slashNameOf(id), rest };
}

/** The text sent for a message with a sub agent chosen in the composer: "/<name> " before it, as the model reads it. */
export const withSlashChoice = (text: string, choice: string | null) => (choice ? `/${slashNameOf(choice)} ${text}` : text);

/**
 * The commands of "/": one per sub agent offered to the person; `onChoose` hears the one chosen. The one chosen is a
 * badge of the composer (`slashChoice`), not text: what was typed after "/" goes away.
 */
export function useSlashSubagents(onChoose?: (id: string) => void): EditorCommand[] {
    const t = useAgenticoI18n();
    const { chatAgentsOff, setSlashChoice } = useAgentico();
    const version = useSyncExternalStore(subscribeChatPackages, chatPackagesVersion);
    return useMemo(() => getChatSubagents()
        .filter((manifest) => !manifest.onlyWhenAnchored && !chatAgentsOff.includes(manifest.id))
        .map((manifest) => ({
            // The name with "/" between app and agent (and the levels after), never the id of the tools of the model.
            name: slashNameOf(manifest.id),
            // `/Anna (analyst)` under the heading of its workflow (framework CR-168); typing its name finds it too.
            label: manifest.slashLabel ?? manifest.label,
            icon: manifest.icon ?? 'bot',
            ...(manifest.author ? { avatar: slashAvatar(manifest.author) } : {}),
            group: manifest.slashGroup ?? t.slashSubagents,
            handler: () => {
                setSlashChoice(manifest.id);
                onChoose?.(manifest.id);
                return '';
            },
        })),
        // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, chatAgentsOff, t]);
}
