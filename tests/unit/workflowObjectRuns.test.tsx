// CR-067: the agents of a workflow at work on the object a card of the chat gave it, as boxes under the card.
import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import type { AgenticoBackend } from '../../src/backend/agenticoBackend';
import type { AgentActivity } from '../../src/domain/agentActivity';
import { FAST_POLL_MS, SLOW_POLL_MS, durationText, nextPollMs, roleLabel, runSummary, workflowObjectOf, workflowRuns } from '../../src/domain/workflowObjectRuns';
import { AgenticoSettingsProvider } from '../../src/presentation/AgenticoSettingsContext';
import { WorkflowObjectRuns } from '../../src/presentation/WorkflowObjectRuns';
import { agentOf } from '../../src/presentation/AgenticoActivity';

const row = (patch: Partial<AgentActivity>): AgentActivity => ({
    id: 'a1', status: 'ok', agent: 'playbook/generic', command: 'run', fallback: false, attempts: [],
    usage: { inputTokens: 0, outputTokens: 0, durationMs: 0 } as AgentActivity['usage'],
    caller: { kind: 'trigger', id: 'workflow:software-delivery:issue' }, context: { refs: { object: 'acme/app#9' } }, input: {},
    at: '2026-12-16T10:00:00.000Z',
    ...patch,
});

describe('the runs of a workflow on the object of a card', () => {
    it('reads the object from the data of the card', () => {
        expect(workflowObjectOf({ data: { agenticoWorkflowObject: 'acme/app#9' } })).toBe('acme/app#9');
        expect(workflowObjectOf({ data: { agenticoWorkflowObject: '  ' } })).toBeNull();
        expect(workflowObjectOf({ data: { type: 'feature' } })).toBeNull();
        expect(workflowObjectOf({})).toBeNull();
    });

    it('shows the role short, here and in Activity', () => {
        expect(roleLabel('playbook__software-delivery__reviewer')).toBe('reviewer');
        expect(roleLabel('architect')).toBe('architect');
        expect(roleLabel(undefined)).toBeUndefined();
        expect(agentOf({ agent: 'playbook/generic', context: { role: 'playbook__software-delivery__developer' } })).toBe('playbook/generic · developer');
    });

    it('orders the runs, leaves the trials out, and checks often only while something moves', () => {
        const now = new Date('2026-12-16T12:00:00.000Z').getTime();
        const runs = workflowRuns([row({ id: 'b', at: '2026-12-16T11:00:00.000Z' }), row({ id: 'a', at: '2026-12-16T10:00:00.000Z' }), row({ id: 't', trial: true })]);
        expect(runs.map((item) => item.id)).toEqual(['a', 'b']);
        expect(nextPollMs([], now)).toBe(FAST_POLL_MS);
        expect(nextPollMs([row({ status: 'running' })], now)).toBe(FAST_POLL_MS);
        expect(nextPollMs([row({ at: '2026-12-16T11:55:00.000Z' })], now)).toBe(FAST_POLL_MS);
        expect(nextPollMs([row({ at: '2026-12-16T11:00:00.000Z' })], now)).toBe(SLOW_POLL_MS);
    });

    it('says what a run gave, in short', () => {
        expect(runSummary(row({ result: 'Plan written.' }))).toBe('Plan written.');
        expect(runSummary(row({ result: { summary: 'PR #10 opened' } }))).toBe('PR #10 opened');
        expect(runSummary(row({ reason: 'No changes needed' }))).toBe('No changes needed');
        expect(runSummary(row({ status: 'error', error: 'timeout' as AgentActivity['error'], detail: 'runner' }))).toBe('timeout: runner');
        expect(runSummary(row({ result: 'x'.repeat(500) })).length).toBe(401);
        expect(durationText(42_000)).toBe('42 s');
        expect(durationText(185_000)).toBe('3 min 5 s');
        expect(durationText(3_720_000)).toBe('1 h 2 min');
    });

    it('waits for the workflow, then shows one box per agent, running or done', async () => {
        let rows: AgentActivity[] = [];
        const asked: unknown[] = [];
        const backend = { activity: { list: async (filter: unknown) => { asked.push(filter); return { activity: rows }; } } } as unknown as AgenticoBackend;
        const wrap = ({ children }: { children: React.ReactNode }) => <I18nProvider><AgenticoSettingsProvider config={{ backend }}>{children}</AgenticoSettingsProvider></I18nProvider>;
        const first = render(<WorkflowObjectRuns object="acme/app#9" />, { wrapper: wrap });
        await waitFor(() => expect(screen.getByText('Waiting for the workflow to take it on')).toBeTruthy());
        expect(asked[0]).toEqual({ object: 'acme/app#9', limit: 50 });
        first.unmount();

        rows = [
            row({ id: 'r2', status: 'running', context: { role: 'playbook__software-delivery__developer', refs: { object: 'acme/app#9' } }, at: new Date().toISOString() }),
            row({ id: 'r1', result: { summary: 'Plan written.' }, cost: 0.12, usage: { inputTokens: 1, outputTokens: 1, durationMs: 65_000 } as AgentActivity['usage'], context: { role: 'playbook__software-delivery__architect', refs: { object: 'acme/app#9' } }, at: '2020-01-01T10:00:00.000Z' }),
        ];
        render(<WorkflowObjectRuns object="acme/app#9" />, { wrapper: wrap });
        await waitFor(() => expect(screen.getAllByTestId('workflow-run-box')).toHaveLength(2));
        const [done, running] = screen.getAllByTestId('workflow-run-box');
        expect(within(done).getByText('playbook/generic · architect')).toBeTruthy();
        expect(within(done).getByText('Plan written.')).toBeTruthy();
        expect(within(done).getByText('1 min 5 s')).toBeTruthy();
        expect(within(done).getByText('Details')).toBeTruthy();
        expect(within(running).getByText('playbook/generic · developer')).toBeTruthy();
        expect(within(running).getByText(/^Working · /)).toBeTruthy();
    });
});
