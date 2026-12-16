// CR-067: the turns of the agents of a workflow on the object a card of the chat gave it, under the card.
import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import type { ThreadEvent } from '../../src/domain/threadEvents';
import { followedObjects, objectTurns, roleLabel, splitObjectEvents, workflowObjectOf } from '../../src/domain/workflowObjectRuns';
import { ObjectEventsContext, ObjectTurns } from '../../src/presentation/ObjectTurns';
import { AgenticoProvider, createAgenticoBackend, type AgenticoScope } from '../../src';
import { durationText, objectRunOf, type ObjectRun } from '../../src/domain/objectRuns';
import { liveLines } from '../../src/presentation/RunLive';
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
        expect(after.turns.map((item) => item.event?.id)).toEqual(['done']);
        expect(after.waitingNext).toBe(true);
        // Over (closed), or waiting on the person: no wait for an agent.
        expect(objectTurns([done, event({ id: 'closed', at: 4, final: true })]).waitingNext).toBe(false);
        expect(objectTurns([event({ id: 'asks', actions: [{ id: 'answer', label: 'Answer' }] })]).waitingNext).toBe(false);
    });

    it('renders the boxes of the agents and the waits', () => {
        const wrap = (byObject: ReadonlyMap<string, ThreadEvent[]> | null, runs: ReadonlyMap<string, ObjectRun[]> = new Map()) => ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoProvider scope={{ id: 'acme' } as AgenticoScope}><ObjectEventsContext.Provider value={byObject ? { events: byObject, runs } : null}>{children}</ObjectEventsContext.Provider></AgenticoProvider></I18nProvider>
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

    it('CR-068: a run gives its turn the loader and, once over, its time and cost; a run not told yet has a box of its own', () => {
        const run = (patch: Partial<ObjectRun> & { id: string }): ObjectRun => ({ object: 'acme/app#9', agent: 'playbook/agent', status: 'ok', at: '2026-12-16T10:00:00.000Z', ...patch });
        const at = (iso: string) => Date.parse(iso);
        // Started, not told yet: a box of its own; no wait.
        const started = objectTurns([], [run({ id: 'r1', role: 'architect', status: 'running', runId: 'run-1' })]);
        expect(started).toMatchObject({ waitingFirst: false, waitingNext: false, turns: [{ live: true, run: { id: 'r1' } }] });
        // Told: the claim gets the run (at work), no second box.
        const claim = event({ id: 'claim', at: at('2026-12-16T10:00:05.000Z'), role: 'architect' });
        const told = objectTurns([claim], [run({ id: 'r1', role: 'architect', status: 'running', runId: 'run-1' })]);
        expect(told.turns).toHaveLength(1);
        expect(told.turns[0]).toMatchObject({ event: { id: 'claim' }, run: { id: 'r1' }, live: true });
        // Over: the move that ends it gets the run ended (time and cost); the next agent is awaited.
        const done = event({ id: 'done', at: at('2026-12-16T10:02:00.000Z'), role: 'architect', completes: 'claim' });
        const over = objectTurns([claim, done], [run({ id: 'r1', role: 'architect', status: 'ok', durationMs: 65_000, cost: 0.12 })]);
        expect(over.turns).toEqual([{ event: done, run: expect.objectContaining({ id: 'r1' }), live: false }]);
        expect(over.waitingNext).toBe(true);
        // Another agent starts: its box at once, no wait.
        const next = objectTurns([claim, done], [run({ id: 'r1', role: 'architect' }), run({ id: 'r2', role: 'developer', status: 'queued', at: '2026-12-16T10:03:00.000Z' })]);
        expect(next.turns.map((turn) => turn.run?.id)).toEqual(['r1', 'r2']);
        expect(next.waitingNext).toBe(false);
        expect(durationText(65_000)).toBe('1 min 5 s');
    });

    it('CR-068: the box of a run not told yet, and the time and cost of a turn over', () => {
        const wrap = (events: ThreadEvent[], runs: ObjectRun[]) => ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoProvider scope={{ id: 'acme' } as AgenticoScope}><ObjectEventsContext.Provider value={{ events: new Map([['acme/app#9', events]]), runs: new Map([['acme/app#9', runs]]) }}>{children}</ObjectEventsContext.Provider></AgenticoProvider></I18nProvider>
        );
        const first = render(<ul><ObjectTurns object="acme/app#9" /></ul>, { wrapper: wrap([], [{ id: 'r1', object: 'acme/app#9', agent: 'playbook/agent', role: 'playbook__delivery__architect', status: 'running', at: '2026-12-16T10:00:00.000Z' }]) });
        expect(screen.getByText('architect is at work')).toBeTruthy();
        expect(screen.queryByText('Waiting for the workflow to take it on')).toBeNull();
        first.unmount();
        const done = event({ id: 'done', at: Date.parse('2026-12-16T10:02:00.000Z'), role: 'architect', title: 'Ready', completes: 'claim' });
        render(<ul><ObjectTurns object="acme/app#9" /></ul>, { wrapper: wrap([event({ id: 'claim', role: 'architect' }), done], [{ id: 'r1', object: 'acme/app#9', agent: 'playbook/agent', role: 'architect', status: 'ok', at: '2026-12-16T10:00:00.000Z', durationMs: 65_000, cost: 0.12 }]) });
        expect(screen.getByText(/^1 min 5 s · .*0[.,]12/)).toBeTruthy();
    });

    it('CR-068: the name of the agent of a run opens its sheet; a subscription shows no amount beside the time, its cost apart as not paid', () => {
        const wrap = (events: ThreadEvent[], runs: ObjectRun[]) => ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoProvider scope={{ id: 'acme' } as AgenticoScope}><ObjectEventsContext.Provider value={{ events: new Map([['acme/app#9', events]]), runs: new Map([['acme/app#9', runs]]) }}>{children}</ObjectEventsContext.Provider></AgenticoProvider></I18nProvider>
        );
        const done = event({ id: 'done', at: Date.parse('2026-12-16T10:02:00.000Z'), role: 'architect', title: 'Ready', completes: 'claim' });
        const run: ObjectRun = { id: 'r1', object: 'acme/app#9', agent: 'playbook/agent', role: 'architect', status: 'ok', at: '2026-12-16T10:00:00.000Z', durationMs: 65_000, cost: 0, model: 'sonnet', paidBy: { provider: 'claude-code', kind: 'subscription' }, inputTokens: 1200, outputTokens: 80, costUsd: 0.42 };
        render(<ul><ObjectTurns object="acme/app#9" /></ul>, { wrapper: wrap([event({ id: 'claim', role: 'architect' }), done], [run]) });
        expect(screen.getByText(/^1 min 5 s ·$/)).toBeTruthy();
        const name = screen.getAllByRole('button').find((button) => button.textContent === done.author.name)!;
        fireEvent.click(name);
        const sheet = document.querySelector('[data-turn-sheet]') as HTMLElement;
        expect(sheet.textContent).toContain('sonnet');
        expect(sheet.textContent).toContain('Claude Code');
        expect(sheet.textContent).toContain('Subscription (fixed cost)');
        expect(sheet.textContent).toContain('Cost (not paid)');
        expect(sheet.textContent).toMatch(/0[.,]42/);
    });

    it('CR-068: the live lines of a run: its text joined, its steps and tools, the last ones', () => {
        let lines = liveLines([], { type: 'text', text: 'Reading the ' });
        lines = liveLines(lines, { type: 'text', text: 'README.' });
        lines = liveLines(lines, { type: 'step', label: 'Edit README.md', status: 'running' });
        lines = liveLines(lines, { type: 'step', label: 'Edit README.md', status: 'done' });
        lines = liveLines(lines, { type: 'tool-call', tool: 'playbook__report' });
        lines = liveLines(lines, { type: 'status' });
        expect(lines).toEqual([{ kind: 'text', text: 'Reading the README.' }, { kind: 'step', text: 'Edit README.md' }, { kind: 'step', text: 'playbook__report' }]);
        for (let index = 0; index < 10; index++) lines = liveLines(lines, { type: 'tool-call', tool: `t${index}` });
        expect(lines).toHaveLength(6);
    });

    it('CR-068: the browser reads the runs of objects from the stream of Agentico', async () => {
        const asked: string[] = [];
        const body = ': open\n\nevent: run\ndata: {"id":"a1","object":"acme/app#9","agent":"x","role":"architect","status":"running","at":"2026-12-16T10:00:00.000Z"}\n\n: ping\n\nevent: run\ndata: not json\n\n';
        const backend = createAgenticoBackend({ baseUrl: 'https://studio.test/api/', fetch: (async (url: string) => { asked.push(url); return new Response(body, { headers: { 'content-type': 'text/event-stream' } }); }) as unknown as typeof fetch });
        const runs: ObjectRun[] = [];
        for await (const run of backend.activity!.stream!(['acme/app#9', 'acme/app#10'])) runs.push(run);
        expect(asked).toEqual(['https://studio.test/api/agents/-/activity/stream?object=acme%2Fapp%239&object=acme%2Fapp%2310']);
        expect(runs).toEqual([expect.objectContaining({ id: 'a1', role: 'architect', status: 'running' })]);
    });
});

describe('the role of a run on an object (CR-068)', () => {
    it('is the short one, so the run goes in the box the host told for that role', () => {
        const row = { id: 'a1', agent: 'playbook', status: 'running', at: '2020-01-01T10:00:00.000Z', context: { role: 'playbook__software-delivery__architect', refs: { object: 'o/r#20' } } };
        const run = objectRunOf(row as never)!;
        expect(run.role).toBe('architect');
        const told: ThreadEvent = { id: 'e1', at: Date.parse('2020-01-01T10:00:05.000Z'), title: 'Leo took it', author: { name: 'Leo (Architect)' }, object: 'o/r#20', role: 'architect', running: true } as ThreadEvent;
        const turns = objectTurns([told], [run]).turns;
        expect(turns).toHaveLength(1);
        expect(turns[0]).toMatchObject({ event: told, run, live: true });
    });
});
