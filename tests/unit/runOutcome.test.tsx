// CR-034: the outcome of a turn — who paid and the tokens — read from the runner and shown under the reply.
import React from 'react';
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import { useAgent, type AgentDefinition, type AgenticoHarness } from '../../src';
import { AgentActivityLog } from '../../src/presentation/AgentActivityLog';
import { createRunnerHarness } from '../../src/backend/runnerHarness';
import { AgenticoHarnessContext } from '../../src/presentation/harnessContext';

const texts = { group: () => '', noCredit: (at: string) => `no credit until ${at}`, noProvider: 'none', noRunner: 'no runner', failed: (code: string) => `failed ${code}`, modelsUnavailable: 'not read' };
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

describe('the name of an account of the organization', () => {
    it('not in the list of the person: read from the names of the namespace', async () => {
        const client = {
            chats: {
                start: async () => ({ id: 'abcdef01' }),
                send: () => (async function* () { yield { type: 'text', text: 'hi' }; yield { type: 'done', outcome: { ...outcome, paidBy: { ...outcome.paidBy, account: 't:07a8' } } }; })(),
                answerCall: async () => true, stop: async () => true, close: async () => true,
            },
            // The person has an account of their own; the one that paid is the organization's.
            accounts: { list: async () => ({ accounts: [{ provider: 'claude-code', id: 'mine', label: 'Mio', at: '', scope: 'user' }] }) },
            models: async () => ({ providers: [] }),
        };
        const harness = createRunnerHarness(client as never, texts, [], undefined, async () => [{ id: '07a8', label: 'Max di Consuletica' }]);
        const reply = await harness.turn({
            chatId: 'abcdef01', first: true, prompt: 'hi', model: 'runner:claude-code/sonnet', tools: [], callTool: async () => ({ result: null }),
            signal: new AbortController().signal, onText: () => {}, onReasoning: () => {}, onStep: () => {},
        } as never);
        expect(reply.outcome?.paidBy?.accountLabel).toBe('Max di Consuletica');
    });
});

describe('the system prompt of a harness', () => {
    it('the instructions that stay the same go as the system prompt of every turn, and the first message does not repeat them', async () => {
        const { createHarnessExecutor } = await import('../../src');
        const turns: Array<{ prompt: string; system?: string; first: boolean }> = [];
        const harness: AgenticoHarness = {
            models: () => [],
            turn: async (turn) => { turns.push({ prompt: turn.prompt, system: turn.system, first: turn.first }); return { text: `reply ${turns.length}` }; },
        };
        const definition: AgentDefinition<{ goal: string }, { goal: string }, { said: string }> = {
            buildContext: (params) => params,
            buildPrompt: (params) => `INSTRUCTIONS\n${params.goal}`,
            buildSystemPrompt: () => 'INSTRUCTIONS',
            buildFirstMessage: (_params, _context, text) => `Request: ${text}`,
            buildFollowUpPrompt: (text) => `Follow-up: ${text}`,
            parseResponse: (raw) => ({ said: raw }), fallback: () => ({ said: '' }),
        };
        const executor = createHarnessExecutor(definition, harness, { labels: { approveQuestion: '', approve: '', reject: '', rejected: '' } });
        const base = { params: { goal: 'a page' }, context: { goal: 'a page' }, signal: new AbortController().signal, onText: () => {}, onReasoning: () => {}, onStep: () => {}, onQuestions: async () => [] };
        await executor.turn({ ...base, text: 'make a page', first: true } as never);
        await executor.turn({ ...base, text: 'make it blue', first: false } as never);
        expect(turns).toEqual([
            { prompt: 'Request: make a page', system: 'INSTRUCTIONS', first: true },
            { prompt: 'Follow-up: make it blue', system: 'INSTRUCTIONS', first: false },
        ]);
    });

    it('the runner harness sends it with the message (runner 2.3)', async () => {
        const sent: Array<{ system?: string }> = [];
        const client = {
            chats: {
                start: async () => ({ id: 'abcdef01' }),
                send: (_id: string, message: { system?: string }) => { sent.push(message); return (async function* () { yield { type: 'done' }; })(); },
                answerCall: async () => true, stop: async () => true, close: async () => true,
            },
            accounts: { list: async () => ({ accounts: [] }) },
            models: async () => ({ providers: [] }),
        };
        await createRunnerHarness(client as never, texts).turn({
            chatId: 'abcdef01', first: true, prompt: 'hi', system: 'You are Agentico.', model: 'runner:claude-code/sonnet', tools: [], callTool: async () => ({ result: null }),
            signal: new AbortController().signal, onText: () => {}, onReasoning: () => {}, onStep: () => {},
        } as never);
        expect(sent[0].system).toBe('You are Agentico.');
    });

    it('the orchestrator: who it is and how it answers in the system prompt; the page, the request and the tools in the message', async () => {
        const { registerSubagents } = await import('../../src');
        const { createOrchestratorAgentDefinition } = await import('../../src/domain/orchestrator/agenticoOrchestratorAgent');
        const { getAgenticoPrompts } = await import('../../src/domain/prompts');
        const { z } = await import('zod');
        registerSubagents([{
            id: 'liquid', label: 'Liquid', icon: 'code', description: 'Converts HTML.', indexPath: '/l', destinationIds: [],
            commands: [{ name: 'run', summary: 'Convert', inputSchema: z.object({}), describeOutput: () => '' }],
            definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
            toParams: (input: Record<string, unknown>) => input,
        } as never]);
        const orchestrator = createOrchestratorAgentDefinition({ unavailable: '', continueWithoutAi: '', preparing: '', collecting: '' });
        const params = { userGoal: 'make a component', pageContext: 'Library › Components', scopedSubagentId: null, route: null };
        const context = orchestrator.buildContext(params) as never;
        const system = orchestrator.buildSystemPrompt!(params, context);
        expect(system).toContain(getAgenticoPrompts().orchestratorIntro);
        expect(system).not.toContain('Library › Components');
        const first = orchestrator.buildFirstMessage!(params, context, 'make a component');
        expect(first).toContain('Library › Components');
        expect(first).toContain('make a component');
        expect(first).toContain('liquid');
        expect(first).not.toContain(getAgenticoPrompts().orchestratorIntro);
        // Started again in the middle of the chat: no request (it is in the chat so far).
        expect(orchestrator.buildFirstMessage!(params, context, '')).not.toContain(getAgenticoPrompts().userRequestHeading);
    });
});

describe('the model of an agent of a project of the app on the runner (CR-061)', () => {
    it('is the one Agentico resolves, as the harness names it, read against the models the runner gives', async () => {
        const client = {
            models: async () => ({ providers: [{ id: 'claude-code', available: 1, yours: 1, tenant: 0, models: ['sonnet', 'opus'] }] }),
        };
        const asked: Array<[string, string]> = [];
        const harness = createRunnerHarness(client as never, texts, [], undefined, undefined, undefined, async (project, agent) => {
            asked.push([project, agent]);
            return { model: 'claude-code::opus', effort: 'high' };
        });
        const before = await harness.resolveFor!('shop', 'project-chat');
        // The runner has not answered yet: no model of its own, the effort already.
        expect(before?.model).toBeUndefined();
        expect(before?.reasoning).toBe('high');
        await harness.refresh();
        expect(before?.model).toBe('runner:claude-code/opus');
        expect(asked).toEqual([['shop', 'project-chat']]);
    });
});

describe('the technical sheet of a turn (CR-068)', () => {
    it('in a chat that shows who speaks, the name of the agent opens it, no line under the reply', () => {
        const entry = { id: 't', kind: 'thinking' as const, label: '', status: 'done' as const, parts: [{ type: 'text' as const, id: 'text', text: 'ok' }], outcome: { status: 'ok' as const, model: 'sonnet', usage: { inputTokens: 12000, outputTokens: 310, cacheReadTokens: 11000 }, paidBy: { provider: 'claude-code', account: 'a', kind: 'subscription' as const, providerLabel: 'Claude Code', accountLabel: 'Max' } } };
        render(<I18nProvider><AgentActivityLog activity={[entry]} speaker={{ name: 'Jonny' }} /></I18nProvider>);
        expect(document.querySelector('[data-turn-outcome]')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Jonny' }));
        const sheet = document.querySelector('[data-turn-sheet]') as HTMLElement;
        expect(sheet).not.toBeNull();
        expect(sheet.textContent).toContain('sonnet');
        expect(sheet.textContent).toContain('Claude Code');
        expect(sheet.textContent).toContain('Max');
    });
});
