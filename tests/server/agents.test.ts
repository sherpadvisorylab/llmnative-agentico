import { describe, expect, it } from 'vitest';
import { agentFingerprint, agentSchemaError, checkAgentSchema, checkAgentSpec, toAgentSchema, toJsonSchema, type AgentSpec } from '../../src';
import { AGENT_RUNS, createAgentRunner, memoryStores, type AgentModelPort } from '../../src/server';
import { z } from 'zod';

// CR-035, step 1: the card of an agent, its fingerprint, the subset of JSON Schema, and the one contract.

const classifier: AgentSpec = {
    id: 'leadClassifier',
    label: 'Lead classifier',
    version: '3',
    commands: [{
        name: 'run',
        summary: 'Classifies a request',
        instruction: 'Classify the request.',
        inputSchema: { type: 'object', properties: { text: { type: 'string' }, sender: { type: 'string' } } },
        outputSchema: { type: 'object', required: ['kind'], properties: { kind: { type: 'string', enum: ['lead', 'spam'] } } },
    }],
    defaults: { model: 'vertex/light', fallbackModel: 'vertex/strong', threshold: 0.8, retries: 1 },
};

/** A model that answers from a script: one answer (or failure) per call, in order. */
function scripted(answers: Array<unknown | Error>) {
    const calls: Array<Parameters<AgentModelPort>[0]> = [];
    const model: AgentModelPort = async (request) => {
        calls.push(request);
        const next = answers.shift();
        if (next instanceof Error) throw next;
        return { output: next, inputTokens: 10, outputTokens: 5, paidBy: { provider: 'vertex', kind: 'key' } };
    };
    return { model, calls };
}
const ok = (confidence: number, kind = 'lead') => ({ confidence, reason: 'it asks for a quote', result: { kind } });

function runner(answers: Array<unknown | Error>, extra: Partial<Parameters<typeof createAgentRunner>[0]> = {}) {
    const stores = memoryStores();
    const waits: number[] = [];
    const model = scripted(answers);
    const lines: Array<{ event: string; details: Record<string, unknown> }> = [];
    const agents = createAgentRunner({
        card: (id) => (id === classifier.id ? classifier : undefined),
        model: model.model,
        records: stores.records,
        wait: async (ms) => { waits.push(ms); },
        now: () => new Date('2026-12-03T12:00:00Z'),
        log: (event, details) => lines.push({ event, details }),
        ...extra,
    });
    return { agents, calls: model.calls, waits, stores, lines };
}
const ask = (input: Record<string, unknown> = { text: 'a quote for solar panels' }, more: object = {}) => ({ agent: 'leadClassifier', input, caller: { kind: 'trigger' as const, id: 'mail' }, ...more });

describe('the card of an agent', () => {
    it('has a fingerprint id@version#hash that changes with an instruction or a schema, not with its name (AC1)', async () => {
        const fingerprint = await agentFingerprint(classifier);
        expect(fingerprint).toMatch(/^leadClassifier@3#[0-9a-f]{12}$/);
        expect(await agentFingerprint({ ...classifier, label: 'Another name', description: 'x' })).toBe(fingerprint);
        // The order keys are written in does not matter.
        expect(await agentFingerprint({ defaults: classifier.defaults, commands: classifier.commands, version: '3', label: 'x', id: 'leadClassifier' })).toBe(fingerprint);
        const reworded = { ...classifier, commands: [{ ...classifier.commands[0], instruction: 'Classify the request carefully.' }] };
        expect(await agentFingerprint(reworded)).not.toBe(fingerprint);
        const reshaped = { ...classifier, commands: [{ ...classifier.commands[0], outputSchema: { type: 'object' as const } }] };
        expect(await agentFingerprint(reshaped)).not.toBe(fingerprint);
        // D2: the same version with another content is another fingerprint.
        expect((await agentFingerprint(reworded)).split('#')[0]).toBe('leadClassifier@3');
    });

    it('is refused with a schema outside the subset, and says where (AC4)', () => {
        expect(checkAgentSpec(classifier)).toEqual([]);
        const refused = { ...classifier, commands: [{ ...classifier.commands[0], inputSchema: { type: 'object', properties: { text: { type: 'string', pattern: '^a' } } } }] };
        expect(checkAgentSpec(refused)).toEqual(['commands[0].inputSchema.properties.text: "pattern" is not in the subset']);
        expect(checkAgentSpec({ id: '1x', label: '', version: '', commands: [] })).toHaveLength(4);
        expect(checkAgentSchema({ type: 'integer' })).toEqual(['$.type: "integer" is not a type of the subset']);
    });

    it('takes the schemas of agents written with Zod, once converted', () => {
        const converted = toAgentSchema(toJsonSchema(z.object({ url: z.string().describe('The site'), pages: z.array(z.string()).optional() })));
        expect(checkAgentSchema(converted)).toEqual([]);
        expect(converted).toMatchObject({ type: 'object', required: ['url'], properties: { url: { type: 'string', description: 'The site' } } });
    });

    it('checks values as the first app on the server did: trimmed texts, absent or null optional fields skipped', () => {
        const schema = { type: 'object' as const, required: ['name'], properties: { name: { type: 'string' as const, minLength: 1 }, note: { type: 'string' as const } } };
        expect(agentSchemaError(schema, { name: 'Ada', note: null })).toBeNull();
        expect(agentSchemaError(schema, { name: '  ' })).toBe('$.name: too short');
        expect(agentSchemaError(schema, { note: 'x' })).toBe('$.name: missing');
    });
});

describe('the one contract of a run', () => {
    it('ok: the result, its confidence and reason, usage with the fingerprint, and the attempt (AC2)', async () => {
        const { agents, calls } = runner([ok(0.93)]);
        const run = await agents.run(ask({ text: 'a quote', sender: 'ada@example.com', secretField: 'not for the model' }));
        expect(run).toMatchObject({ status: 'ok', agent: 'leadClassifier', command: 'run', result: { kind: 'lead' }, confidence: 0.93, reason: 'it asks for a quote', fallback: false });
        expect(run.usage).toMatchObject({ model: 'vertex/light', paidBy: { provider: 'vertex', kind: 'key' }, inputTokens: 10, outputTokens: 5, fingerprint: await agentFingerprint(classifier) });
        expect(run.attempts).toEqual([expect.objectContaining({ model: 'vertex/light', fallback: false, attempt: 1, status: 'ok', confidence: 0.93 })]);
        // The prompt in a stable order: the instruction as system, only the fields of the input schema in the message.
        expect(calls[0]).toMatchObject({ model: 'vertex/light', system: 'Classify the request.', message: JSON.stringify({ text: 'a quote', sender: 'ada@example.com' }) });
        expect(calls[0].schema.required).toEqual(['confidence', 'reason', 'result']);
    });

    it('below the threshold: the fallback model; below again: below-threshold, with what it answered (AC2)', async () => {
        const better = runner([ok(0.5), ok(0.9, 'spam')]);
        expect(await better.agents.run(ask())).toMatchObject({ status: 'ok', fallback: true, result: { kind: 'spam' }, usage: { model: 'vertex/strong', inputTokens: 20 } });
        expect(better.calls.map((call) => call.model)).toEqual(['vertex/light', 'vertex/strong']);
        const worse = runner([ok(0.5), ok(0.6)]);
        const run = await worse.agents.run(ask());
        expect(run).toMatchObject({ status: 'below-threshold', fallback: true, confidence: 0.6 });
        expect(run.attempts.map((item) => [item.model, item.status])).toEqual([['vertex/light', 'below-threshold'], ['vertex/strong', 'below-threshold']]);
    });

    it('retries a failed call with a growing wait, then the model is unavailable: error with why (AC2, AC4)', async () => {
        const { agents, waits } = runner([new Error('503'), { confidence: 2, reason: 'x', result: { kind: 'lead' } }]);
        const run = await agents.run(ask());
        expect(run).toMatchObject({ status: 'error', error: 'unavailable' });
        expect(run.detail).toContain('out of the schema');
        expect(run.attempts.map((item) => item.error?.slice(0, 15))).toEqual(['503', 'out of the sche']);
        expect(waits).toEqual([1000]);
    });

    it('an input outside its schema is refused before any call (AC4)', async () => {
        const { agents, calls } = runner([ok(0.9)]);
        expect(await agents.run(ask({ text: 42 }))).toMatchObject({ status: 'error', error: 'invalid-input', detail: 'input.text: not a text' });
        expect(await agents.run({ ...ask(), agent: 'nobody' })).toMatchObject({ status: 'error', error: 'unknown-agent' });
        expect(await agents.run({ ...ask(), command: 'other' })).toMatchObject({ status: 'error', error: 'unknown-command' });
        expect(calls).toHaveLength(0);
    });

    it('the same runId does not run twice; errors of the request are not kept for it (AC3)', async () => {
        const { agents, calls, stores } = runner([ok(0.9), ok(0.95)]);
        expect(await agents.run(ask({ text: 42 }, { runId: 'mail-1' }))).toMatchObject({ error: 'invalid-input' });
        const first = await agents.run(ask(undefined, { runId: 'mail-1' }));
        const again = await agents.run(ask(undefined, { runId: 'mail-1' }));
        expect(again).toMatchObject({ status: 'ok', confidence: 0.9, replayed: true, runId: 'mail-1' });
        expect({ ...again, replayed: undefined }).toEqual({ ...first, replayed: undefined });
        expect(calls).toHaveLength(1);
        expect(await stores.records.get(AGENT_RUNS, 'mail-1')).toMatchObject({ status: 'ok' });
        expect(await agents.run(ask(undefined, { runId: 'with/slash' }))).toMatchObject({ error: 'invalid-input' });
    });

    it('D4: an outcome the app kept before for the runId is given back, without running', async () => {
        const kept = { status: 'ok' as const, agent: 'leadClassifier', command: 'run', confidence: 0.88, fallback: false, attempts: [], usage: { inputTokens: 0, outputTokens: 0, durationMs: 0, fingerprint: '' }, at: '2026-11-30T00:00:00Z' };
        const { agents, calls } = runner([ok(0.9)], { hooks: { earlierRun: async (runId) => (runId === 'old-1' ? kept : null) } });
        expect(await agents.run(ask(undefined, { runId: 'old-1' }))).toMatchObject({ confidence: 0.88, replayed: true });
        expect(calls).toHaveLength(0);
    });

    it('the hooks of the app: settings, sections after the instruction, each attempt; one that fails is logged', async () => {
        const seen: string[] = [];
        const { agents, calls, lines } = runner([ok(0.7)], {
            hooks: {
                settings: async () => ({ model: 'vertex/chosen', threshold: 0.6 }),
                sections: async ({ trial }) => [`\n\nGuidelines:\n- trial ${trial}`, '\n\nExamples: none'],
                onAttempt: async (attempt) => { seen.push(`${attempt.model}:${attempt.status}`); throw new Error('log down'); },
            },
        });
        expect(await agents.run(ask())).toMatchObject({ status: 'ok', confidence: 0.7 });
        expect(calls[0]).toMatchObject({ model: 'vertex/chosen', system: 'Classify the request.\n\nGuidelines:\n- trial false\n\nExamples: none' });
        expect(seen).toEqual(['vertex/chosen:ok']);
        expect(lines).toEqual([expect.objectContaining({ event: 'agent hook failed', details: expect.objectContaining({ hook: 'onAttempt' }) })]);
    });

    it('a trial: no fallback, the answer whatever its confidence, never kept for its runId', async () => {
        const { agents, calls, stores } = runner([ok(0.4)]);
        const run = await agents.run(ask(undefined, { runId: 'trial-1', options: { trial: true, guidelines: ['new rule'] } }));
        expect(run).toMatchObject({ status: 'below-threshold', confidence: 0.4, fallback: false, result: { kind: 'lead' } });
        expect(calls).toHaveLength(1);
        expect(await stores.records.get(AGENT_RUNS, 'trial-1')).toBeNull();
    });

    it('dryRun: what the model would get, no call', async () => {
        const { agents, calls } = runner([]);
        expect(await agents.run(ask(undefined, { options: { dryRun: true } }))).toMatchObject({ status: 'ok', preview: { system: 'Classify the request.', message: '{"text":"a quote for solar panels"}' } });
        expect(calls).toHaveLength(0);
    });

    it('an app whose prompts name the answer in its own words keeps them (envelope)', async () => {
        const named: AgentSpec = { ...classifier, commands: [{ ...classifier.commands[0], envelope: { confidence: 'confidenza', reason: 'motivo', result: 'dati' } }] };
        const model = scripted([{ confidenza: 0.9, motivo: 'chiede un preventivo', dati: { kind: 'lead' } }]);
        const agents = createAgentRunner({ card: () => named, model: model.model });
        expect(await agents.run(ask())).toMatchObject({ status: 'ok', confidence: 0.9, reason: 'chiede un preventivo', result: { kind: 'lead' } });
        expect(model.calls[0].schema.required).toEqual(['confidenza', 'motivo', 'dati']);
    });

    it('an agent with no instruction is not run here (its own code runs it)', async () => {
        const coded: AgentSpec = { ...classifier, commands: [{ ...classifier.commands[0], instruction: undefined }] };
        const agents = createAgentRunner({ card: () => coded, model: scripted([]).model });
        expect(await agents.run(ask())).toMatchObject({ status: 'error', error: 'not-declarative' });
    });
});
