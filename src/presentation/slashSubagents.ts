// CR-060: "/" in the composers of the main chat (the one that starts it and the one of the session): the sub agents the
// person may call, of the app and of the other apps switched on, grouped by app. Chosen, the message starts with its id;
// the session loads it (OrchestratorRunner).
import { createElement, useMemo, useSyncExternalStore } from 'react';
import type { EditorCommand } from '@llmnative/react';
import { chatPackagesVersion, subscribeChatPackages } from '../domain/chatPackages';
import { findSubagentManifest, getChatSubagents, onNewChatChange, slashNameOf, slashStartOf } from '../domain/subagentRegistry';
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

/** CR-086: the answers of `slashStart` change with the page: "/" is built again when the app says so. */
let slashStartsVersion = 0;
const subscribeSlashStarts = (listener: () => void) => onNewChatChange(() => { slashStartsVersion += 1; listener(); });
const slashStartsSnapshot = () => slashStartsVersion;

/**
 * The commands of "/": one per sub agent offered to the person; `onChoose` hears the one chosen. The one chosen is a
 * badge of the composer (`slashChoice`), not text: what was typed after "/" goes away. CR-086: a sub agent with
 * `slashStart` is offered while it answers (also when `onlyWhenAnchored`) and `onChoose` does not hear it: it starts a
 * chat of its own. `onlyStarts`: only those (the chat of a sub agent).
 */
export function useSlashSubagents(onChoose?: (id: string) => void, options?: { onlyStarts?: boolean }): EditorCommand[] {
    const t = useAgenticoI18n();
    const { chatAgentsOff, setSlashChoice } = useAgentico();
    const version = useSyncExternalStore(subscribeChatPackages, chatPackagesVersion);
    const starts = useSyncExternalStore(subscribeSlashStarts, slashStartsSnapshot);
    const onlyStarts = options?.onlyStarts ?? false;
    return useMemo(() => getChatSubagents()
        .filter((manifest) => !chatAgentsOff.includes(manifest.id))
        .filter((manifest) => (manifest.slashStart ? Boolean(slashStartOf(manifest.id)) : !onlyStarts && !manifest.onlyWhenAnchored))
        .map((manifest) => ({ manifest, start: manifest.slashStart ? slashStartOf(manifest.id) : null }))
        .map(({ manifest, start }) => ({
            // The name with "/" between app and agent (and the levels after), never the id of the tools of the model.
            name: slashNameOf(manifest.id),
            // `/Anna (analyst)` under the heading of its workflow (framework CR-168); typing its name finds it too.
            // CR-097: those of its `slashStart` first, when the page says them.
            label: start?.slashLabel ?? manifest.slashLabel ?? manifest.label,
            icon: manifest.icon ?? 'bot',
            // CR-097: an agent the page names (its start has `slashLabel`) has the picture of that name, as in its chat.
            ...(manifest.author ? { avatar: slashAvatar(manifest.author) } : start?.slashLabel ? { avatar: slashAvatar({ name: start.label }) } : {}),
            group: start?.slashGroup ?? manifest.slashGroup ?? t.slashSubagents,
            handler: () => {
                setSlashChoice(manifest.id);
                if (!manifest.slashStart) onChoose?.(manifest.id);
                return '';
            },
        })),
        // eslint-disable-next-line react-hooks/exhaustive-deps
    [version, starts, chatAgentsOff, t, onlyStarts]);
}
