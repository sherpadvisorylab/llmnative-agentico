import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createCrossAgentTools, registerCrossAgentTools, runHostTool, type AgentTool } from '../../src';
import { createAgenticoServer, createToolGate, memoryStores } from '../../src/server';

// CR-049: a tool is a CLI — its input and its output are declared, with its effect; an answer out of its contract is an
// error of the tool and never reaches the model.

const labels = { approveQuestion: 'Approve? {action}', approve: 'Approve', reject: 'Reject', rejected: 'Not done{reason}.' };
const turn = { onStep: () => undefined, onQuestions: async () => ({ answers: [] }), onCard: () => undefined } as never;

afterEach(() => registerCrossAgentTools());

describe('the contract of a tool (CR-049)', () => {
    it('a tool of the browser whose answer is out of its contract is an error', async () => {
        const count: AgentTool = { name: 'count', description: 'Counts', inputSchema: z.object({}), outputSchema: z.object({ total: z.number() }), effect: 'read', execute: async () => ({ total: 'three' }) };
        const answer = await runHostTool([count], 'count', {}, turn, labels);
        expect(answer.isError).toBe(true);
        expect(String(answer.result)).toContain('The answer of count is out of its contract');
        const good: AgentTool = { ...count, execute: async () => ({ total: 3 }) };
        expect(await runHostTool([good], 'count', {}, turn, labels)).toEqual({ result: { total: 3 } });
    });

    it('a tool of the browser without its output or its effect is refused when the tools are made', () => {
        registerCrossAgentTools(() => [{ name: 'old', description: 'Old', inputSchema: z.object({}), execute: async () => ({}) } as unknown as AgentTool]);
        expect(() => createCrossAgentTools({ collected: {} } as never)).toThrow('the tool old breaks its contract — outputSchema: a Zod schema; effect: read or write');
    });

    it('a tool of the server: its answer is checked, and one without its contract stops the server at the start', async () => {
        const gate = createToolGate({
            spec: { id: 'a', label: 'A', version: '1', tools: ['count'], commands: [{ name: 'run', summary: 'Runs', inputSchema: { type: 'object' }, outputSchema: { type: 'object' } }] },
            tools: [{ name: 'count', description: 'Counts', effect: 'read', inputSchema: { type: 'object' }, outputSchema: { type: 'object', required: ['total'], properties: { total: { type: 'number' } } }, execute: async () => ({ total: 'three' }) }],
            request: { agent: 'a', input: {}, caller: { kind: 'user', id: 'u' } },
            rule: 'apply',
        });
        await expect(gate.call('count', {})).rejects.toThrow('count output');
        expect(() => createAgenticoServer({
            identity: async () => null,
            platformName: 'Test',
            ...memoryStores(),
            agents: { tools: [{ name: 'old', description: 'Old', effect: 'read', inputSchema: { type: 'object' }, execute: async () => ({}) } as never] },
        })).toThrow('the tool old breaks its contract');
    });
});

describe('the help of a tool as a CLI (CR-049)', () => {
    it('is rendered from its schemas: usage with its flags, params, output, effect', async () => {
        const { renderToolCli } = await import('../../src');
        const help = renderToolCli({
            name: 'extract_csv_column',
            description: 'Extracts a column of a CSV.',
            effect: 'read',
            inputSchema: z.object({ pathColumn: z.string().describe('The column of the paths'), statusColumn: z.string().optional() }),
            outputSchema: z.object({ paths: z.array(z.string()).describe('The paths read'), skipped: z.number() }),
        });
        expect(help).toContain('USAGE\n  extract_csv_column --pathColumn <string> [--statusColumn <string>]');
        expect(help).toContain('    --pathColumn <string>  (required) — The column of the paths');
        expect(help).toContain('OUTPUT\n    paths <string[]>  (required) — The paths read\n    skipped <number>  (required)');
        expect(help).toContain('EFFECT\n  read');
    });
});
