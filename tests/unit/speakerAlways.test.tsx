// CR-096: who speaks, always: each reply of a chat says who wrote it (its picture, its name and what it is), and the name
// opens the technical sheet of the turn.
import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import { authorLabel, speakerOf } from '../../src';
import { AgentActivityLog } from '../../src/presentation/AgentActivityLog';

describe('who answers in a chat of a subagent', () => {
    it('its speaker, else its author, else its label: never no one', () => {
        expect(speakerOf({ label: 'Anna (analyst)', speaker: () => ({ name: 'Anna', role: 'analyst' }) }, {})).toEqual({ name: 'Anna', role: 'analyst' });
        expect(speakerOf({ label: 'Anna (analyst)', speaker: () => undefined, author: { name: 'Anna (analyst)' } }, {})).toEqual({ name: 'Anna (analyst)' });
        expect(speakerOf({ label: 'Redirects' }, {})).toEqual({ name: 'Redirects' });
    });

    it('its name with what it is, as the band of the composer says it', () => {
        expect(authorLabel({ name: 'Jonny', role: 'Orchestrator' })).toBe('Jonny (Orchestrator)');
        expect(authorLabel({ name: 'Agentico' })).toBe('Agentico');
    });

    it('a reply shows its name and what it is, and the name opens the sheet of the turn', () => {
        const entry = { id: 't', kind: 'thinking' as const, label: '', status: 'done' as const, parts: [{ type: 'text' as const, id: 'text', text: 'ok' }], outcome: { status: 'ok' as const, model: 'sonnet', usage: { inputTokens: 12000, outputTokens: 310 }, paidBy: { provider: 'claude-code', account: 'a', kind: 'subscription' as const, providerLabel: 'Claude Code' } } };
        render(<I18nProvider><AgentActivityLog activity={[entry]} speaker={{ name: 'Jonny', role: 'Orchestrator' }} /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: 'Jonny (Orchestrator)' }));
        expect((document.querySelector('[data-turn-sheet]') as HTMLElement).textContent).toContain('sonnet');
    });

    it('a person who writes is named too, next to the agent that answers', () => {
        const activity = [
            { id: 'u', kind: 'user' as const, label: 'hello', status: 'done' as const, author: { name: 'ada' } },
            { id: 't', kind: 'thinking' as const, label: '', status: 'done' as const, parts: [{ type: 'text' as const, id: 'text', text: 'hi' }] },
        ];
        render(<I18nProvider><AgentActivityLog activity={activity as never} speaker={{ name: 'Agentico' }} /></I18nProvider>);
        expect(screen.getAllByText('ada').length).toBeGreaterThan(0);
        expect(screen.getAllByText('Agentico').length).toBeGreaterThan(0);
    });
});

describe('CR-097: the messages of a chat that goes on with another agent', () => {
    it('joinedActivity names the replies with no author; none before the person wrote', async () => {
        const { joinedActivity, joinedAgents } = await import('../../src/domain/chatTranscript');
        const jonny = { name: 'Jonny', role: 'Orchestrator' };
        expect(joinedActivity([{ kind: 'thinking', detail: 'Hi' }], jonny)).toEqual([]);
        const joined = joinedActivity([{ kind: 'user', detail: 'Q' }, { kind: 'thinking', detail: 'A' }, { kind: 'thinking', detail: 'B', author: { name: 'Anna' } }], jonny);
        expect(joined.map((entry) => entry.author?.name)).toEqual([undefined, 'Jonny', 'Anna']);
        expect(joinedAgents(joined)).toEqual(['Jonny (Orchestrator)', 'Anna']);
    });
});
