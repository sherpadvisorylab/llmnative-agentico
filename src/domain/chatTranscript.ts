// What was said in a chat, as text for a model: who wrote each message and what. Used when the person leaves the
// agent they talked with and the chat goes on with another one (the band of the composer).
import type { ChatAuthor } from './entityChatStore';

type Entry = { kind: string; detail?: string; author?: ChatAuthor; parts?: ReadonlyArray<{ type: string; text?: string }> };

/** The text of a message: what the person wrote, or the text the agent wrote. */
function textOf(entry: Entry): string {
    if (entry.kind === 'user') return (entry.detail ?? '').trim();
    const parts = entry.parts?.filter((part) => part.type === 'text' && part.text).map((part) => part.text!.trim()) ?? [];
    return (parts.length ? parts.join('\n\n') : entry.detail ?? '').trim();
}

/**
 * The messages of the chat, `Name: text`, oldest first; at most `max` characters, the latest kept (an earlier part cut
 * is said with `…`).
 */
export function chatTranscript(activity: readonly Entry[], names: { person: string; agent: string }, max = 12_000): string {
    const lines = activity
        .filter((entry) => entry.kind === 'user' || entry.kind === 'thinking')
        .map((entry) => ({ who: entry.kind === 'user' ? entry.author?.name ?? names.person : entry.author?.name ?? names.agent, text: textOf(entry) }))
        .filter((line) => line.text)
        .map((line) => `${line.who}: ${line.text}`);
    let text = lines.join('\n\n');
    if (text.length > max) text = `…\n\n${text.slice(text.length - max)}`;
    return text;
}

/**
 * CR-097: the messages of a chat that goes on with an agent picked with "/": each reply of an agent under who wrote it
 * (`speaker` for those with no author). None when the person has not written yet: a new chat starts as before.
 */
export function joinedActivity<E extends Entry>(activity: readonly E[], speaker?: ChatAuthor): E[] {
    if (!activity.some((entry) => entry.kind === 'user')) return [];
    return activity.map((entry) => (entry.kind === 'thinking' && speaker && !entry.author ? { ...entry, author: speaker } : entry));
}

/** CR-097: who answered in those messages, `name (role)`, each once, in order. */
export function joinedAgents(activity: readonly Entry[]): string[] {
    const names = activity.filter((entry) => entry.kind === 'thinking' && entry.author)
        .map((entry) => (entry.author!.role ? `${entry.author!.name} (${entry.author!.role})` : entry.author!.name));
    return [...new Set(names)];
}
