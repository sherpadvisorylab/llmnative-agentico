import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { renderToolCli, toJsonSchema } from '../../src';
import { schemaFields } from '../../src/domain/schemaFields';

// The fields of a schema with the nested ones exploded: the shape of every element is said, in the panel and the CLI.

describe('the fields of a schema', () => {
    const schema = toJsonSchema(z.object({
        url: z.string().describe('The page'),
        fonts: z.array(z.object({ family: z.string(), weight: z.string().optional().describe('e.g. 400') })).describe('The fonts'),
        ci: z.object({ status: z.enum(['passed', 'failed']) }).optional(),
        byPath: z.record(z.number()),
        rows: z.record(z.object({ code: z.number() })),
    }));

    it('explodes objects, lists of objects and maps of objects, each under its parent', () => {
        expect(schemaFields(schema).map((field) => [field.path, field.depth, field.type, field.required])).toEqual([
            ['url', 0, 'string', true],
            ['fonts', 0, 'object[]', true],
            ['fonts[].family', 1, 'string', true],
            ['fonts[].weight', 1, 'string', false],
            ['ci', 0, 'object', false],
            ['ci.status', 1, '"passed" | "failed"', true],
            ['byPath', 0, '{ [key]: number }', true],
            ['rows', 0, '{ [key]: object }', true],
            ['rows{}.code', 1, 'number', true],
        ]);
    });

    it('a union of objects (a result or an error) lists the fields of each, once', () => {
        const either = toJsonSchema(z.union([z.object({ paths: z.array(z.string()) }), z.object({ error: z.string() })]));
        expect(schemaFields(either).map((field) => field.path)).toEqual(['paths', 'error']);
    });

    it('the help of a tool as a CLI shows the nested fields too', () => {
        const help = renderToolCli({ name: 'scrape', description: 'Scrapes', effect: 'read', inputSchema: z.object({ url: z.string() }), outputSchema: z.object({ fonts: z.array(z.object({ family: z.string() })) }) });
        expect(help).toContain('OUTPUT\n    fonts <object[]>  (required)\n      fonts[].family <string>  (required)');
    });
});
