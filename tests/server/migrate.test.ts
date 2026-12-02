// @vitest-environment node
// CR-031: the data of a host from `<app>[-<tenant>]` to the names of the organization, a dry run first.
import { describe, expect, it } from 'vitest';
import { createMemories, memoryStores, migrateAgenticoNamespaces } from '../../src/server';

/** A memory server that keeps documents by namespace, as supermemory v5 answers. */
function fakeMemory() {
    const spaces = new Map<string, Map<string, { content: string; metadata: Record<string, unknown> }>>();
    const space = (name: string) => {
        let found = spaces.get(name);
        if (!found) spaces.set(name, found = new Map());
        return found;
    };
    const fetchImpl = (async (input: string | URL | Request, init: RequestInit = {}) => {
        const url = new URL(String(input));
        const [, , ns, ...rest] = url.pathname.split('/');
        const name = decodeURIComponent(ns ?? '');
        const body = init.body ? JSON.parse(String(init.body)) : {};
        const method = init.method ?? 'GET';
        if (rest[0] === 'search') return Response.json({ results: [] });
        if (rest[0] === 'list') return Response.json({ documents: [...space(name).keys()].map((id) => ({ id })), pagination: { totalPages: 1 } });
        if (rest[0] === 'document' && rest[1]) {
            const id = decodeURIComponent(rest[1]);
            const found = space(name).get(id);
            if (method === 'GET') return found ? Response.json({ id, ...found }) : new Response('{}', { status: 404 });
            if (method === 'PATCH') {
                if (!found) return new Response('{}', { status: 404 });
                space(name).set(id, { content: body.content ?? found.content, metadata: body.metadata ?? found.metadata });
                return Response.json({ id });
            }
        }
        if (rest[0] === 'document' && method === 'POST') {
            space(name).set(body.id ?? `d${space(name).size}`, { content: body.content, metadata: body.metadata });
            return Response.json({ id: body.id });
        }
        if (rest[0] === 'document' && method === 'DELETE') {
            for (const id of body.ids as string[]) space(name).delete(id);
            return Response.json({ ok: true });
        }
        return new Response('{}', { status: 404 });
    }) as typeof fetch;
    return { spaces, fetch: fetchImpl };
}

describe('migrateAgenticoNamespaces', () => {
    it('moves records, secrets, owners, chats and the memory of each namespace to its organization; a dry run first', async () => {
        const { records, secrets } = memoryStores();
        const memory = fakeMemory();
        await records.put('agentico_memories', { id: 'm1', name: 'Mem', apiUrl: 'https://memory.test', owners: ['cms-acme'], createdAt: 0 });
        await secrets.set('memory/m1/key', 'mem-key');
        const memories = createMemories({ records, secrets, fetch: memory.fetch });
        await memories.write('m1', 'cms-acme', { title: 'Decision', content: 'We chose X.', documentId: 'decision-x' });
        await records.put('agentico_namespaces', { id: 'cms-acme', runnerId: 'r1', runnerKeyId: 'k1', memoryId: 'm1', defaults: { 'claude-code': { model: 'sonnet' } } });
        await records.put('agentico_namespaces', { id: 'cms', runnerId: 'r1' });
        await records.put('agentico_namespaces', { id: 'crm-other', runnerId: 'r1' });
        await secrets.set('namespace/cms-acme/runner/r1', 'rk_acme');
        await records.put('agentico_connections', { id: 'cms-acme', providers: [{ id: 'openai', accounts: [{ id: 'a1' }] }] });
        await secrets.set('ai/cms-acme/openai/a1', '{"apiKey":"sk-1"}');
        await records.put('agentico_runners', { id: 'r1', name: 'R', url: 'https://runner.test', isDefault: false, draining: false, owners: ['cms-acme'], createdAt: 0, updatedAt: 0 });
        await records.put('agentico_runner_chats', { id: 'cms-acme_ana_abcdef12', runnerId: 'r1' });

        const plan = await migrateAgenticoNamespaces({ records, secrets, app: 'cms', memory: { 'cms-acme': 'acme:example-com' }, fetch: memory.fetch });
        expect(plan).toEqual({
            applied: false,
            moves: [{ from: 'cms-acme', to: 'acme', merge: false }],
            memory: [{ memoryId: 'm1', from: 'cms-acme', to: 'acme:example-com' }],
            skipped: [{ namespace: 'crm-other', reason: 'other-app' }],
        });
        expect(await records.get('agentico_namespaces', 'acme')).toBeNull();

        const done = await migrateAgenticoNamespaces({ records, secrets, app: 'cms', memory: { 'cms-acme': 'acme:example-com' }, apply: true, fetch: memory.fetch });
        expect(done.applied).toBe(true);
        expect(done.memory[0].documents).toBe(1);
        expect(await records.get('agentico_namespaces', 'acme')).toEqual({ id: 'acme', runnerId: 'r1', runnerKeyId: 'k1', memoryId: 'm1', defaults: { 'claude-code': { model: 'sonnet' } } });
        expect(await records.get('agentico_namespaces', 'cms-acme')).toBeNull();
        expect(await records.get('agentico_namespaces', 'cms')).toMatchObject({ runnerId: 'r1' });
        expect(await secrets.get('namespace/acme/runner/r1')).toBe('rk_acme');
        expect(await secrets.get('namespace/cms-acme/runner/r1')).toBeNull();
        expect(await records.get('agentico_connections', 'acme')).toMatchObject({ providers: [{ id: 'openai' }] });
        expect(await secrets.get('ai/acme/openai/a1')).toBe('{"apiKey":"sk-1"}');
        expect((await records.get<{ id: string; owners: string[] }>('agentico_runners', 'r1'))!.owners).toEqual(['acme']);
        expect((await records.get<{ id: string; owners: string[] }>('agentico_memories', 'm1'))!.owners).toEqual(['acme']);
        expect(await records.get('agentico_runner_chats', 'acme_ana_abcdef12')).toMatchObject({ runnerId: 'r1' });

        // The memory copied under its new name with what the document says of it; the old one kept until checked.
        expect(memory.spaces.get('acme:example-com')!.get('decision-x')!.metadata).toMatchObject({ title: 'Decision', tags: 'acme:example-com' });
        expect(memory.spaces.get('cms-acme')!.size).toBe(1);
        expect(await memories.removeMoved('m1', 'cms-acme', 'acme:example-com')).toEqual({ removed: 1 });
        expect(memory.spaces.get('cms-acme')!.size).toBe(0);
        await memories.write('m1', 'old', { title: 'T', content: 'C', documentId: 'only-old' });
        await expect(memories.removeMoved('m1', 'old', 'acme:example-com')).rejects.toThrow('copy again first');
    });

    it('into an organization that has records already: its own kept, the missing ones added', async () => {
        const { records, secrets } = memoryStores();
        await records.put('agentico_connections', { id: 'acme', providers: [{ id: 'openai', accounts: [{ id: 'b1' }] }] });
        await records.put('agentico_connections', { id: 'cms-acme', providers: [{ id: 'openai', accounts: [{ id: 'a1' }] }, { id: 'groq', accounts: [{ id: 'g1' }] }] });
        await secrets.set('ai/cms-acme/groq/g1', '{"apiKey":"gsk"}');
        await records.put('agentico_connections', { id: 'crm', providers: [] });
        const plan = await migrateAgenticoNamespaces({ records, secrets, app: 'cms', apply: true });
        expect(plan.moves).toEqual([{ from: 'cms-acme', to: 'acme', merge: true }]);
        expect(plan.skipped.map((item) => item.namespace).sort()).toEqual(['acme', 'crm']);
        const merged = await records.get<{ id: string; providers: Array<{ id: string; accounts: Array<{ id: string }> }> }>('agentico_connections', 'acme');
        expect(merged!.providers.map((p) => [p.id, p.accounts[0].id])).toEqual([['openai', 'b1'], ['groq', 'g1']]);
        expect(await secrets.get('ai/acme/groq/g1')).toBe('{"apiKey":"gsk"}');
    });

    it('names the namespace of the app itself when told', async () => {
        const { records, secrets } = memoryStores();
        await records.put('agentico_namespaces', { id: 'crm', runnerId: 'r1' });
        expect((await migrateAgenticoNamespaces({ records, secrets, app: 'crm' })).moves).toEqual([]);
        expect((await migrateAgenticoNamespaces({ records, secrets, app: 'crm', map: { crm: 'consuletica' } })).moves).toEqual([{ from: 'crm', to: 'consuletica', merge: false }]);
    });
});
