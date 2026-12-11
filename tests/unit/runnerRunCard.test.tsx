import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import { agenticoTranslations } from '../../src';
import { CardPart } from '../../src/presentation/AgentActivityLog';
import { runCard, setChatPackages } from '../../src/domain/chatPackages';
import type { AgentRun } from '../../src/domain/agentRun';
import type { AgentCardPart } from '../../src/domain/messageParts';
import type { AgentActivityEntry } from '../../src/presentation/useAgent';

// CR-056: the card of a run on the runner in the chat — it follows the run by itself, shows the writes it holds with
// Approve / Reject, and its outcome is saved with the chat.

const labels = { running: '{label}', failed: '{error}', once: 'once', belowThreshold: 'below', confidence: '{percent}%', done: 'done' };
const run = (over: Partial<AgentRun>): AgentRun => ({ status: 'ok', agent: 'crm/x', command: 'c', fallback: false, attempts: [], at: '', usage: { inputTokens: 0, outputTokens: 0, durationMs: 0, fingerprint: 'f' }, ...over });

afterEach(() => {
    cleanup();
    setChatPackages(null, null, labels);
});

function show(part: AgentCardPart, onCardUpdate = vi.fn()) {
    const entry = { id: 'e1', role: 'assistant', text: '', parts: [part] } as unknown as AgentActivityEntry;
    render(
        <I18nProvider config={{ locale: 'en', translations: { en: agenticoTranslations.en } }}>
            <CardPart entry={entry} part={part} questions={{ canAnswer: () => true, onAnswer: async () => undefined, onCardUpdate }} />
        </I18nProvider>,
    );
    return onCardUpdate;
}

describe('the card of a run on the runner', () => {
    it('follows the run until the writes it holds, then the person approves them and it goes on to its outcome', async () => {
        const streams = [
            [
                { type: 'event', event: { seq: 1, at: '', type: 'tool-call', id: 'c1', tool: 'crm/lookup' } },
                { type: 'event', event: { seq: 2, at: '', type: 'approval-required', write: { id: 'w1', tool: 'crm/notify', input: { to: 'ana' }, status: 'pending' } } },
                { type: 'run', run: run({ status: 'needs-approval' }) },
            ],
            [{ type: 'run', run: run({ status: 'ok', result: { sent: true } }) }],
        ];
        const client = {
            run: vi.fn(),
            launch: vi.fn(),
            getRun: vi.fn(),
            runEvents: vi.fn(async function* () { for (const item of streams.shift() ?? []) yield item as never; }),
            approveRun: vi.fn(async () => run({ status: 'running' })),
            rejectRun: vi.fn(),
            cancelRun: vi.fn(),
        };
        setChatPackages({ packages: [], runner: null, editable: false }, client, labels);
        const card = runCard({ runId: 'run_1', kind: 'agent', name: 'crm/x', label: 'Mailer', status: 'running', background: true });
        const saved = show({ type: 'card', ...card });
        expect(await screen.findByText('crm/notify')).toBeTruthy();
        expect(screen.getByText('Waiting for your approval')).toBeTruthy();
        expect(screen.getByText('In the background')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
        await waitFor(() => expect(client.approveRun).toHaveBeenCalledWith('run_1'));
        await waitFor(() => expect(screen.getByText('Done')).toBeTruthy());
        // Saved as it changed; once over, with its outcome and a note for the model (it ran in the background).
        const last = saved.mock.calls.at(-1)!;
        expect(last[2]).toMatchObject({ data: { agenticoRun: { status: 'ok', result: { sent: true } } }, outcome: { status: 'done' } });
        expect(last[3]).toContain('ended: ok');
    });

    it('an outcome saved with the chat is shown as it is, without following the run again', () => {
        const runEvents = vi.fn();
        setChatPackages({ packages: [], runner: null, editable: false }, { run: vi.fn(), runEvents, getRun: vi.fn(), launch: vi.fn() }, labels);
        const card = runCard({ runId: 'run_2', kind: 'tool', name: 'crm/x', label: 'Lookup', status: 'ok', result: { id: 'c-1' } });
        show({ type: 'card', ...card, outcome: { status: 'done', text: 'Done' } });
        expect(screen.getByText('Lookup')).toBeTruthy();
        expect(runEvents).not.toHaveBeenCalled();
        expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();
    });
});
