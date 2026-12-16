// CR-067: the turns of the agents of a workflow on the object a card of the chat gave it, under the card.
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import type { ThreadEvent } from '../../src/domain/threadEvents';
import { followedObjects, objectTurns, roleLabel, splitObjectEvents, workflowObjectOf } from '../../src/domain/workflowObjectRuns';
import { ObjectEventsContext, ObjectTurns } from '../../src/presentation/ObjectTurns';
import { AgenticoProvider, type AgenticoScope } from '../../src';
import { agentOf } from '../../src/presentation/AgenticoActivity';

const event = (patch: Partial<ThreadEvent> & { id: string }): ThreadEvent => ({ at: 1, author: { name: 'Fra (Developer)' }, title: 'took it in charge', object: 'acme/app#9', ...patch });

describe('the turns of a workflow under the card of its object', () => {
    it('reads the object from the data of the card, and the objects the cards of a chat follow', () => {
        expect(workflowObjectOf({ data: { agenticoWorkflowObject: 'acme/app#9' } })).toBe('acme/app#9');
        expect(workflowObjectOf({ data: { agenticoWorkflowObject: '  ' } })).toBeNull();
        expect(workflowObjectOf({})).toBeNull();
        const activity = [{ parts: [{ type: 'text' }, { type: 'card', data: { agenticoWorkflowObject: 'acme/app#9' } }] }, { parts: [{ type: 'card', data: {} }] }];
        expect([...followedObjects(activity)]).toEqual(['acme/app#9']);
    });

    it('shows the role short in Activity', () => {
        expect(roleLabel('playbook__software-delivery__reviewer')).toBe('reviewer');
        expect(roleLabel('architect')).toBe('architect');
        expect(agentOf({ agent: 'playbook/generic', context: { role: 'playbook__software-delivery__developer' } })).toBe('playbook/generic · developer');
    });

    it('puts the events of a followed object under its card, the others among the turns', () => {
        const events = [event({ id: 'a' }), event({ id: 'b', object: 'acme/app#10' }), event({ id: 'c', object: undefined })];
        const { byObject, loose } = splitObjectEvents(events, new Set(['acme/app#9']));
        expect(byObject.get('acme/app#9')!.map((item) => item.id)).toEqual(['a']);
        expect(loose.map((item) => item.id)).toEqual(['b', 'c']);
    });

    it('waits for the first agent, shows the one at work, its turn over in place of its start, then waits for the next', () => {
        expect(objectTurns([])).toEqual({ turns: [], waitingFirst: true, waitingNext: false });
        const claim = event({ id: 'claim', at: 2, running: true });
        expect(objectTurns([claim])).toMatchObject({ waitingFirst: false, waitingNext: false });
        const done = event({ id: 'done', at: 3, title: '→ Alex (Reviewer) · Developed', body: 'Added the section.', completes: 'claim' });
        const after = objectTurns([{ ...claim, running: false }, done]);
        expect(after.turns.map((item) => item.id)).toEqual(['done']);
        expect(after.waitingNext).toBe(true);
        // Over (closed), or waiting on the person: no wait for an agent.
        expect(objectTurns([done, event({ id: 'closed', at: 4, final: true })]).waitingNext).toBe(false);
        expect(objectTurns([event({ id: 'asks', actions: [{ id: 'answer', label: 'Answer' }] })]).waitingNext).toBe(false);
    });

    it('renders the boxes of the agents and the waits', () => {
        const wrap = (byObject: ReadonlyMap<string, ThreadEvent[]> | null) => ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoProvider scope={{ id: 'acme' } as AgenticoScope}><ObjectEventsContext.Provider value={byObject}>{children}</ObjectEventsContext.Provider></AgenticoProvider></I18nProvider>
        );
        const none = render(<ObjectTurns object="acme/app#9" />, { wrapper: wrap(null) });
        expect(none.container.innerHTML).toBe('');
        none.unmount();
        const first = render(<ObjectTurns object="acme/app#9" />, { wrapper: wrap(new Map()) });
        expect(screen.getByText('Waiting for the workflow to take it on')).toBeTruthy();
        first.unmount();
        const events = [event({ id: 'claim', at: 2 }), event({ id: 'done', at: 3, title: 'Developed', completes: 'claim' })];
        const { container } = render(<ul><ObjectTurns object="acme/app#9" /></ul>, { wrapper: wrap(new Map([['acme/app#9', events]])) });
        const list = container.querySelector('ul')!;
        expect(within(list).getByText('Developed')).toBeTruthy();
        expect(within(list).queryByText('took it in charge')).toBeNull();
        expect(within(list).getAllByText('Fra (Developer)').length).toBeGreaterThan(0);
        expect(within(list).getByText('Waiting for the next agent')).toBeTruthy();
    });
});
