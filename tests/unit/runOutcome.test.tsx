// CR-034: the outcome of a turn — who paid and the tokens — read from the runner and shown under the reply.
import React from 'react';
import { describe, expect, it } from 'vitest';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import { useAgent, type AgentDefinition, type AgenticoHarness } from '../../src';
import { AgentActivityLog } from '../../src/presentation/AgentActivityLog';
import { createRunnerHarness } from '../../src/backend/runnerHarness';
import { AgenticoHarnessContext } from '../../src/presentation/harnessContext';

const texts = { group: () => '', noCredit: (at: string) => `no credit until ${at}`, noProvider: 'none', failed: (code: string) => `failed ${code}` };
const outcome = {
    status: 'ok' as const,
    usage: { inputTokens: 12_400, outputTokens: 310, cacheReadTokens: 11_000 },
    paidBy: { provider: 'claude-code', account: 't:ab12', kind: 'subscription' as const },
    model: 'sonnet',
};

describe('the outcome of a turn on the runner', () => {
    it('the harness returns it with the provider and the account by their names', async () => {
        const client = {
            chats: {
                start: async () => ({ id: 'abcdef01' }),
                send: () => (async function* () { yield { type: 'text', text: 'hi' }; yield { type: 'done', outcome }; })(),
                answerCall: async () => true, stop: async () => true, close: async () => true,
            },
            accounts: { list: async () => ({ accounts: [{ provider: 'claude-code', id: 'ab12', label: 'Max di Consuletica', at: '', scope: 'tenant' }] }) },
            models: async () => ({ providers: [] }),
        };
        const harness = createRunnerHarness(client as never, texts);
        const reply = await harness.turn({
            chatId: 'abcdef01', first: true, prompt: 'hi', model: 'runner:claude-code/sonnet', tools: [], callTool: async () => ({ result: null }),
            signal: new AbortController().signal, onText: () => {}, onReasoning: () => {}, onStep: () => {},
        } as never);
        expect(reply).toEqual({
            text: 'hi',
            outcome: { ...outcome, paidBy: { ...outcome.paidBy, providerLabel: 'Claude Code', accountLabel: 'Max di Consuletica' } },
        });
    });

    it('a runner before 2.2 says nothing of it: no outcome', async () => {
        const client = {
            chats: {
                start: async () => ({ id: 'abcdef01' }),
                send: () => (async function* () { yield { type: 'text', text: 'hi' }; yield { type: 'done' }; })(),
                answerCall: async () => true, stop: async () => true, close: async () => true,
            },
            accounts: { list: async () => ({ accounts: [] }) },
            models: async () => ({ providers: [] }),
        };
        const reply = await createRunnerHarness(client as never, texts).turn({
            chatId: 'abcdef01', first: true, prompt: 'hi', model: 'runner:claude-code/sonnet', tools: [], callTool: async () => ({ result: null }),
            signal: new AbortController().signal, onText: () => {}, onReasoning: () => {}, onStep: () => {},
        } as never);
        expect(reply).toEqual({ text: 'hi' });
    });

    it('the turn keeps it, and the chat shows who paid and the tokens under the reply', async () => {
        const said = { ...outcome, paidBy: { ...outcome.paidBy, providerLabel: 'Claude Code', accountLabel: 'Max di Consuletica' } };
        const harness: AgenticoHarness = {
            models: () => [{ label: 'Claude Code', value: 'runner:claude-code/sonnet' }],
            turn: async () => ({ text: 'Done.', outcome: said }),
        };
        const definition: AgentDefinition<{ goal: string }, { goal: string }, { said: string }> = {
            buildContext: (params) => params, buildPrompt: (params) => params.goal, buildFollowUpPrompt: (text) => text,
            parseResponse: (raw) => ({ said: raw }), fallback: () => ({ said: '' }),
        };
        const wrapper = ({ children }: { children: React.ReactNode }) => (
            <I18nProvider><AgenticoHarnessContext.Provider value={harness}>{children}</AgenticoHarnessContext.Provider></I18nProvider>
        );
        const { result } = renderHook(() => useAgent(definition), { wrapper });
        await act(async () => { await result.current.run({ goal: 'hello' }, { model: 'runner:claude-code/sonnet' }); });
        await waitFor(() => expect(result.current.activity.find((entry) => entry.outcome)?.outcome).toEqual(said));

        render(<I18nProvider><AgentActivityLog activity={result.current.activity} /></I18nProvider>);
        expect(screen.getByText('Claude Code · Max di Consuletica · 12k in · 310 out (11k from the cache)')).toBeInTheDocument();
    });

    it('without the name of the account, its kind', () => {
        const entry = { id: 't', kind: 'thinking' as const, label: '', status: 'done' as const, parts: [{ type: 'text' as const, id: 'text', text: 'ok' }], outcome: { status: 'ok' as const, usage: { inputTokens: 900, outputTokens: 40 }, paidBy: { provider: 'anthropic', account: 't:1', kind: 'key' as const, providerLabel: 'Anthropic' } } };
        render(<I18nProvider><AgentActivityLog activity={[entry]} /></I18nProvider>);
        expect(screen.getByText('Anthropic · key · 900 in · 40 out')).toBeInTheDocument();
    });
});
