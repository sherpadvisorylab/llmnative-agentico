import { describe, expect, it } from 'vitest';
import { chatTranscript } from '../../src/domain/chatTranscript';

describe('what was said in a chat, for the agent that takes it over', () => {
    it('names who wrote each message, the text of the agent from its parts, the latest kept', () => {
        const activity = [
            { kind: 'user', detail: 'Make a test CR', author: { name: 'Ada' } },
            { kind: 'thinking', parts: [{ type: 'tool', text: 'x' }, { type: 'text', text: 'Draft ready.' }], author: { name: 'Jonny (Orchestrator)' } },
            { kind: 'event', detail: 'moved' },
            { kind: 'user', detail: 'Thanks' },
        ];
        expect(chatTranscript(activity, { person: 'The person', agent: 'Jonny' })).toBe('Ada: Make a test CR\n\nJonny (Orchestrator): Draft ready.\n\nThe person: Thanks');
        const long = chatTranscript([{ kind: 'user', detail: 'a'.repeat(50) }, { kind: 'user', detail: 'end' }], { person: 'P', agent: 'A' }, 10);
        expect(long.startsWith('…')).toBe(true);
        expect(long.endsWith('P: end')).toBe(true);
    });
});
