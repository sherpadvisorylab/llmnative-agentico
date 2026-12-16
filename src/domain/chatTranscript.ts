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
