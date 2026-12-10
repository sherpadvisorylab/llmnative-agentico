import { describe, expect, it } from 'vitest';
import type { AgentSpec } from '../../src';
import { createAgenticoServer, createAgentRunner, createToolGate, memoryStores, type AgenticoIdentity as AgentIdentityLike, type AgentServerTool } from '../../src/server';

// CR-035, step 2: the registry on the server (code and registrations from data, by scope), the routes of the one
// contract, and the tools with their effect.

const declarative = (id: string, instruction = 'Answer.'): AgentSpec => ({
    id,
    label: id,
    version: '1',
    commands: [{ name: 'run', summary: 'Runs', instruction, inputSchema: { type: 'object', properties: { text: { type: 'string' } } }, outputSchema: { type: 'object', properties: { kind: { type: 'string' } } } }],
    defaults: { model: 'app/light', threshold: 0.5 },
});

/** An agent written in code: it saves a note through a tool that writes. */
const noter: AgentSpec = {
    id: 'noter',
    label: 'Noter',
    version: '2',
    tools: ['save_note', 'read_notes'],
    commands: [{ name: 'note', summary: 'Saves a note', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }, outputSchema: { type: 'object' } }],
};

function setup() {
    const stores = memoryStores();
    const saved: string[] = [];
    const tools: AgentServerTool[] = [
        { name: 'save_note', description: 'Saves', effect: 'write', inputSchema: { type: 'object', required: ['text'], properties: { text: { type: 'string' } } }, outputSchema: { type: 'object', properties: { saved: { type: 'boolean' } } }, execute: async (input) => { saved.push(String(input.text)); return { saved: true }; } },
        { name: 'read_notes', description: 'Reads', effect: 'read', inputSchema: { type: 'object' }, outputSchema: { type: 'array', items: { type: 'string' } }, execute: async () => saved },
        { name: 'delete_all', description: 'Not of the noter', effect: 'write', inputSchema: { type: 'object' }, outputSchema: {}, execute: async () => { saved.length = 0; } },
    ];
    let rule: 'apply' | 'queue' = 'queue';
    let who: AgentIdentityLike = { user: { id: 'app' }, role: 'platform', app: 'crm', organization: 'acme' };
    const lines: Array<Record<string, unknown>> = [];
    const server = createAgenticoServer({
        identity: async () => who,
        ...stores,
        platformName: 'Test',
        basePath: '/api',
        naming: 'organization',
        log: (event, details) => lines.push({ event, ...details }),
        agents: {
            code: [
                { spec: declarative('classifier', 'Classify.') },
                {
                    spec: noter,
                    execute: async ({ input, tools: gate }) => {
                        const answer = await gate.call('save_note', { text: input.text });
                        return { status: 'ok', result: answer, confidence: 1, reason: 'asked' };
                    },
                },
            ],
            model: async ({ model, system }) => ({ output: { confidence: 0.9, reason: `${model}: ${system}`, result: { kind: 'lead' } }, inputTokens: 3, outputTokens: 2 }),
            tools,
            hooks: { writeRule: () => rule },
        },
    });
    const call = async (as: AgentIdentityLike, method: string, path: string, body?: unknown) => {
        who = as;
        const response = await server.handle(new Request(`https://host.test/api${path}`, { method, headers: body ? { 'content-type': 'application/json' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) }));
        return { status: response.status, json: await response.json() as any };
    };
    return { call, saved, tools, setRule: (value: 'apply' | 'queue') => { rule = value; }, lines, stores };
}

const app: AgentIdentityLike = { user: { id: 'app' }, role: 'platform', app: 'crm', organization: 'acme' };
const ada: AgentIdentityLike = { user: { id: 'ada' }, role: 'admin', app: 'crm', organization: 'acme', project: 'shop' };
const bob: AgentIdentityLike = { user: { id: 'bob' }, role: 'member', app: 'crm', organization: 'acme', project: 'blog' };
const eve: AgentIdentityLike = { user: { id: 'eve' }, role: 'admin', app: 'crm', organization: 'other', project: 'shop' };

describe('the registry of the agents on the server', () => {
    it('lists the agents in code to everybody, without their instructions; an admin reads them', async () => {
        const { call } = setup();
        const listed = await call(bob, 'GET', '/agents');
        expect(listed.json.agents.map((agent: { id: string }) => agent.id)).toEqual(['classifier', 'noter']);
        expect(listed.json.agents[0]).toMatchObject({ origin: 'code', scope: { kind: 'app' }, fingerprint: expect.stringMatching(/^classifier@1#/) });
        expect(listed.json.agents[0].commands[0]).toEqual(expect.objectContaining({ name: 'run', declarative: true }));
        expect(listed.json.agents[0].commands[0].instruction).toBeUndefined();
        expect((await call(ada, 'GET', '/agents/classifier')).json.agent.commands[0].instruction).toBe('Classify.');
    });

    it('registers, updates and withdraws an agent made from data, seen only in its scope (AC6)', async () => {
        const { call, lines } = setup();
        // An admin registers for its own project; the most specific scope wins.
        expect((await call(ada, 'PUT', '/agents/designer', { spec: declarative('designer', 'Design for the shop.'), scope: 'project' })).status).toBe(200);
        expect((await call(app, 'PUT', '/agents/designer', { spec: declarative('designer', 'Design for acme.'), scope: 'organization', organization: 'acme' })).status).toBe(200);
        const inShop = await call(ada, 'GET', '/agents/designer');
        expect(inShop.json.agent).toMatchObject({ origin: 'registered', scope: { kind: 'project', organization: 'acme', project: 'shop' } });
        expect(inShop.json.agent.commands[0].instruction).toBe('Design for the shop.');
        expect((await call({ ...ada, project: 'blog' }, 'GET', '/agents/designer')).json.agent.commands[0].instruction).toBe('Design for acme.');
        // Another organization does not see it, and cannot run it.
        expect((await call(eve, 'GET', '/agents')).json.agents.map((agent: { id: string }) => agent.id)).toEqual(['classifier', 'noter']);
        expect((await call(eve, 'POST', '/agents/designer/run', { input: {} })).status).toBe(404);
        // Updated with the same version and another content: taken, and logged (D2).
        const updated = await call(ada, 'PUT', '/agents/designer', { spec: declarative('designer', 'Design for the shop, in blue.'), scope: 'project' });
        expect(updated.json.agent.fingerprint).not.toBe(inShop.json.agent.fingerprint);
        expect(lines.some((line) => line.event === 'agent version reused')).toBe(true);
        // Withdrawn from the project: the organization's is seen again.
        expect((await call(ada, 'DELETE', '/agents/designer?scope=project')).status).toBe(200);
        expect((await call(ada, 'GET', '/agents/designer')).json.agent.scope).toEqual({ kind: 'organization', organization: 'acme' });
    });

    it('refuses what is not valid, an id in code, and who may not register', async () => {
        const { call } = setup();
        const bad = { ...declarative('odd'), commands: [{ ...declarative('odd').commands[0], inputSchema: { type: 'object', additionalProperties: false } }] };
        expect((await call(ada, 'PUT', '/agents/odd', { spec: bad, scope: 'project' })).json).toEqual({ error: 'INVALID_AGENT', problems: ['commands[0].inputSchema: "additionalProperties" is not in the subset'] });
        expect((await call(ada, 'PUT', '/agents/classifier', { spec: declarative('classifier'), scope: 'project' })).status).toBe(409);
        expect((await call(ada, 'PUT', '/agents/x', { spec: declarative('y'), scope: 'project' })).status).toBe(400);
        expect((await call(bob, 'PUT', '/agents/mine', { spec: declarative('mine'), scope: 'project' })).status).toBe(403);
        expect((await call(ada, 'PUT', '/agents/everywhere', { spec: declarative('everywhere'), scope: 'app' })).status).toBe(403);
        expect((await call(ada, 'DELETE', '/agents/never?scope=project')).status).toBe(404);
    });
});

describe('the one contract over HTTP', () => {
    it('runs a declarative agent where the person is: the context from the session, a person is always themselves', async () => {
        const { call, stores } = setup();
        const answer = await call(bob, 'POST', '/agents/classifier/run', { input: { text: 'hello' }, caller: { kind: 'trigger', id: 'fake' }, context: { organization: 'other', page: '/leads/1' }, options: { model: 'app/strong' }, runId: 'r-1' });
        expect(answer.status).toBe(200);
        expect(answer.json.run).toMatchObject({ status: 'ok', result: { kind: 'lead' }, reason: 'app/light: Classify.', runId: 'r-1' });
        // The model is not a member's to choose; the run is kept for its runId.
        expect(await stores.records.get('agentico_runs', 'r-1')).toMatchObject({ status: 'ok' });
        expect((await call(bob, 'POST', '/agents/classifier/run', { input: { text: 'hello' }, runId: 'r-1' })).json.run.replayed).toBe(true);
        expect((await call(bob, 'POST', '/agents/classifier/other', { input: {} })).status).toBe(404);
    });

    it('a tool that writes, from a trigger with the rule queue: not written, given back for approval (AC5)', async () => {
        const { call, saved, setRule } = setup();
        const queued = await call(app, 'POST', '/agents/noter/note', { input: { text: 'call Ada' }, caller: { kind: 'trigger', id: 'cron' } });
        expect(queued.json.run).toMatchObject({ status: 'needs-approval', writes: [{ tool: 'save_note', input: { text: 'call Ada' } }], result: { queued: true } });
        expect(saved).toEqual([]);
        // With the rule apply it writes; a person (not a trigger) writes whatever the rule.
        setRule('apply');
        expect((await call(app, 'POST', '/agents/noter/note', { input: { text: 'call Bob' }, caller: { kind: 'trigger', id: 'cron' } })).json.run.status).toBe('ok');
        setRule('queue');
        expect((await call(bob, 'POST', '/agents/noter/note', { input: { text: 'by hand' } })).json.run.status).toBe('ok');
        expect(saved).toEqual(['call Bob', 'by hand']);
    });
});

describe('the gate of the tools', () => {
    it('lets an agent call only its own tools, with an input that passes their schema', async () => {
        const { tools } = setup();
        const gate = createToolGate({ spec: noter, tools, request: { agent: 'noter', input: {}, caller: { kind: 'user', id: 'ada' } }, rule: 'queue' });
        await expect(gate.call('delete_all', {})).rejects.toThrow('tool "delete_all" is not one of noter');
        await expect(gate.call('save_note', {})).rejects.toThrow('save_note.text: missing');
        expect(await gate.call('save_note', { text: 'x' })).toEqual({ saved: true });
        expect(gate.writes).toEqual([]);
    });

    it('an agent in code whose result is out of its schema, or that throws: error, with why', async () => {
        const spec: AgentSpec = { ...noter, commands: [{ ...noter.commands[0], outputSchema: { type: 'object', required: ['id'] } }] };
        const agents = createAgentRunner({ card: () => spec, code: () => async () => ({ status: 'ok', result: {} }) });
        expect(await agents.run({ agent: 'noter', input: { text: 'x' }, caller: { kind: 'user', id: 'a' } })).toMatchObject({ status: 'error', error: 'unavailable', detail: 'out of the schema: result.id: missing' });
        const throwing = createAgentRunner({ card: () => spec, code: () => async () => { throw new Error('db down'); } });
        expect(await throwing.run({ agent: 'noter', input: { text: 'x' }, caller: { kind: 'user', id: 'a' } })).toMatchObject({ status: 'error', detail: 'db down' });
    });
});
