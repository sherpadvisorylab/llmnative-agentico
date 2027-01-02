// CR-091: the agent chats of a package as a chat of Agentico — what the browser sends, and the first message of a chat,
// the same for every app: the skill the agent starts with, on the topic the person wrote, with the context of the app.
import type { RunnerChatModel } from '@llmnative/runner/client';

/** The id of an agent chat: 8 hex characters. */
export const AGENT_CHAT_ID = /^[a-f0-9]{8}$/;
/**
 * The name of the package of an agent of the app (without `<app>/`), or its identity `<group>/<name>` (CR-093: a package
 * with a group of its own).
 */
export const AGENT_CHAT_NAME = /^(?:[a-z0-9][a-z0-9-]{0,62}\/)?[a-z][a-z0-9-]{0,62}$/;

/** What a person does with an agent chat, as the app is asked (`authorize`). */
/** CR-094: `approve`, deciding a call of a tool of the agent that waits for a person (the app may ask more than `send`). */
export type AgentChatAction = 'start' | 'send' | 'read' | 'close' | 'approve';

/** A message to an agent chat (`POST agents/-/agent-chats/:id/messages`). */
export type AgentChatSendBody = {
    text: string;
    /** The model of the turn as the runner names it, with its effort. */
    model?: RunnerChatModel;
    /** The answers to the questions of the turn before, by the id of their set. */
    answers?: Record<string, string[][]>;
    attachments?: Array<{ name: string; mimeType: string; base64: string }>;
    /**
     * The chat opened by this browser: started on the runner, or resumed there (its work kept). `params`: what the app
     * reads in `prepare` (e.g. the project and the session), never secrets.
     */
    start?: { agent: string; project?: string; params: Record<string, unknown> };
};

/** The first message of an agent chat: the skill on the topic, then the context of the app, then the files given. */
export function agentChatFirstMessage(input: { skill?: string; topic: string; context?: string; files?: string[] }): string {
    const topic = input.topic.trim();
    return [
        // CR-106: without a topic (a chat the app opens by itself), the skill alone.
        input.skill ? (topic ? `Start with the skill \`${input.skill}\` on this topic: ${topic}` : `Start with the skill \`${input.skill}\`.`) : topic,
        input.context?.trim() ?? '',
        input.files?.length ? `Files given: ${input.files.join(', ')} (in /work/attachments/).` : '',
    ].filter(Boolean).join('\n\n');
}
