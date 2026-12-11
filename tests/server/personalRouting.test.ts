import { describe, expect, it } from 'vitest';
import { memoryStores } from '../../src/server';
import { createPersonal, ROUTING } from '../../src/server/personal';

// CR-050 / CR-051: the Pages kept before a change of the model are read as the model is now, never given broken.

describe('personal.routing.get', () => {
    it('drops a page rule kept without patterns and the paths of a subagent', async () => {
        const { records } = memoryStores();
        const personal = createPersonal({ records });
        await records.put(ROUTING, {
            id: 'crm',
            changes: {
                pages: [{ id: 'old', pattern: '^/a$' }, { id: 'new', patterns: ['^/b$'], subagents: ['theme'] }],
                pageOrder: ['new', 'old'],
                subagents: { theme: { paths: ['^/x'], tools: ['read_sitemap'] } },
            },
            updatedAt: '2026-12-01T00:00:00.000Z',
            updatedBy: 'u',
        });
        expect(await personal.routing.get('crm')).toEqual({
            pages: [{ id: 'new', patterns: ['^/b$'], subagents: ['theme'] }],
            pageOrder: ['new', 'old'],
            subagents: { theme: { tools: ['read_sitemap'] } },
        });
    });

    it('nothing kept: no changes', async () => {
        expect(await createPersonal(memoryStores()).routing.get('crm')).toEqual({});
    });
});
