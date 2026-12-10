import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { checkAgentSpec, registerSubagents, subagentAppOptions, subagentFingerprint, subagentSpec, type SubagentManifest } from '../../src';

// CR-035, step 4: a subagent of the browser is its card plus the part of the browser; what the app decides about it
// (index, destinations, auto-apply) is an option of the app, not of the card.

const manifest = (extra: Partial<SubagentManifest> = {}): SubagentManifest => ({
    id: 'redirects',
    label: 'Redirects',
    icon: 'route',
    description: 'Maps old paths to new ones.',
    commands: [{
        name: 'map_paths',
        summary: 'Maps the paths',
        inputSchema: z.object({
            siteHostname: z.string().url().describe('The site'),
            paths: z.array(z.string().min(1)),
            limit: z.number().int().min(1).max(500).optional(),
            mode: z.enum(['strict', 'loose']),
            note: z.string().nullable(),
            source: z.union([z.string(), z.number()]).optional(),
        }),
        outputSchema: z.object({ rules: z.array(z.object({ from: z.string(), to: z.string() })) }),
        describeOutput: () => 'rules',
    }],
    crossAgentToolIds: ['read_sitemap'],
    definition: {} as never,
    toParams: (input) => input,
    ...extra,
});

afterEach(() => {
    registerSubagents([]);
    vi.restoreAllMocks();
});

describe('the card of a subagent of the browser', () => {
    it('comes from its manifest, its Zod schemas in the subset: a valid card with its fingerprint', async () => {
        const card = subagentSpec(manifest());
        expect(checkAgentSpec(card)).toEqual([]);
        // CR-048: the contract of a command is its input and its output: a card without the output is refused.
        const { outputSchema: _gone, ...withoutOutput } = card.commands[0];
        expect(checkAgentSpec({ ...card, commands: [withoutOutput] })).toContain('commands[0].outputSchema: not an object');
        expect(card).toMatchObject({ id: 'redirects', label: 'Redirects', icon: 'route', version: '1', tools: ['read_sitemap'] });
        expect(card.commands[0].inputSchema).toEqual({
            type: 'object',
            required: ['siteHostname', 'paths', 'mode', 'note'],
            properties: {
                siteHostname: { type: 'string', description: 'The site' },
                paths: { type: 'array', items: { type: 'string', minLength: 1 } },
                limit: { type: 'number', minimum: 1, maximum: 500 },
                mode: { type: 'string', enum: ['strict', 'loose'] },
                note: { type: 'string' },
                source: {},
            },
        });
        expect(card.commands[0].outputSchema).toMatchObject({ type: 'object', required: ['rules'] });
        expect(await subagentFingerprint(manifest())).toMatch(/^redirects@1#[0-9a-f]{12}$/);
        // Its version is written by who writes it; a changed schema changes the hash.
        expect(await subagentFingerprint(manifest({ version: '2' }))).toMatch(/^redirects@2#/);
        const changed = manifest();
        changed.commands = [{ ...changed.commands[0], inputSchema: z.object({ siteHostname: z.string() }) }];
        expect((await subagentFingerprint(changed)).split('#')[1]).not.toBe((await subagentFingerprint(manifest())).split('#')[1]);
    });
});

describe('the options of the app for a subagent', () => {
    it('are given to registerSubagents, by id; the card has none of them', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const own = manifest({ id: 'themes' });
        registerSubagents([own], { themes: { indexPath: '/themes', destinationIds: ['theme-save'], autoApplyDestinationIds: [] } });
        expect(subagentAppOptions(own)).toEqual({ indexPath: '/themes', destinationIds: ['theme-save'], autoApplyDestinationIds: [] });
        expect(Object.keys(subagentSpec(own))).not.toEqual(expect.arrayContaining(['indexPath']));
        expect(warn).not.toHaveBeenCalled();
    });

    it('in the manifest of before: still read for a minor, with one warning', () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const old = manifest({ id: 'liquid', indexPath: '/library', destinationIds: ['component-save'], autoApplyDestinationIds: ['component-save'] });
        registerSubagents([old], { liquid: { indexPath: '/components' } });
        expect(subagentAppOptions(old)).toEqual({ indexPath: '/components', destinationIds: ['component-save'], autoApplyDestinationIds: ['component-save'] });
        subagentAppOptions(old);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0][0])).toContain('destinationIds, autoApplyDestinationIds in the manifest is deprecated');
    });
});
