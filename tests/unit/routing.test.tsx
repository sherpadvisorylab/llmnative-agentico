import React from 'react';
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
    AgenticoProvider,
    FALLBACK_RULE_ID,
    diffAgenticoRouting,
    offerSubagentOn,
    rulesOfferingSubagent,
    matchAgenticoPage,
    mergeAgenticoRouting,
    mergeAgenticoPageRules,
    registerCrossAgentTools,
    registerSubagents,
    resolveAgenticoRoute,
    routePathOf,
    subagentToolsOf,
    useAgentico,
    useAgenticoPageContext,
    validateAgenticoRouting,
    type AgenticoPageRule,
    type AgenticoRouting,
    type SubagentManifest,
} from '../../src';
import { cleanRoutingChanges } from '../../src/domain/routing';
import { createOrchestratorAgentDefinition, type OrchestratorAgentContext } from '../../src/domain/orchestrator/agenticoOrchestratorAgent';

// CR-023 / CR-050: routing — per page rule (the first matching one wins, else the final rule) the context and the
// subagents offered in chat; the tools each subagent uses, the tools used everywhere.

const pages: AgenticoPageRule[] = [
    { id: 'page-editor', patterns: ['^/sites/(?<siteId>[^/]+)/pages/([^/]+)$'], context: 'Editing page {2} of site {siteId} ({path}), {unknown} stays.', subagents: ['theme'] },
    { id: 'sites', patterns: ['^/sites(/|$)'], subagents: ['redirects', 'theme', 'pinned'] },
    { id: 'off', patterns: ['.*'], disabled: true, context: 'never', subagents: ['theme'] },
];

function manifest(id: string, extra: Partial<SubagentManifest> = {}): SubagentManifest {
    return {
        id,
        label: id,
        icon: 'bot',
        description: id,
        indexPath: `/${id}`,
        destinationIds: [],
        commands: [{ name: 'run', summary: `Run ${id}`, inputSchema: z.object({}), outputSchema: z.object({}), describeOutput: () => id }],
        definition: { buildContext: () => ({}), buildPrompt: () => '', buildFollowUpPrompt: () => '', parseResponse: () => null, fallback: () => ({}) },
        toParams: (input) => input,
        ...extra,
    };
}

const subagents = [
    manifest('theme', { crossAgentToolIds: ['scrape_page'] }),
    manifest('redirects', { crossAgentToolIds: ['read_sitemap', 'scrape_page'] }),
    manifest('pinned', { onlyWhenAnchored: true, crossAgentToolIds: ['list_csv'] }),
];

const routing: AgenticoRouting = {
    pages,
    fallback: { context: 'Somewhere else: {path}.', subagents: ['theme'] },
    subagents: { redirects: { tools: ['read_sitemap'] } },
    tools: { ask_user: { everywhere: true } },
};

describe('matchAgenticoPage', () => {
    it('takes the first matching rule, on the path only, with its groups in the context', () => {
        const match = matchAgenticoPage(pages, '/sites/acme/pages/home?tab=seo#top');
        expect(match?.rule.id).toBe('page-editor');
        expect(match?.groups).toMatchObject({ siteId: 'acme', '1': 'acme', '2': 'home' });
        expect(match?.context).toBe('Editing page home of site acme (/sites/acme/pages/home), {unknown} stays.');
    });

    it('falls to the next rule; disabled and invalid rules never match; optional groups give empty text', () => {
        expect(matchAgenticoPage(pages, '/sites/acme')?.rule.id).toBe('sites');
        expect(matchAgenticoPage(pages, '/sites/acme')?.context).toBeNull();
        expect(matchAgenticoPage(pages, '/components')).toBeNull();
        expect(matchAgenticoPage([{ id: 'bad', patterns: ['(['] }, { id: 'ok', patterns: ['^/a$'] }], '/a')?.rule.id).toBe('ok');
        expect(matchAgenticoPage([{ id: 'ci', patterns: ['^/A$'], flags: 'gi' }], '/a')?.rule.id).toBe('ci');
        expect(matchAgenticoPage([{ id: 'opt', patterns: ['^/t(?:/(?<id>[^/]+))?$'], context: 'theme [{id}] {other}' }], '/t')?.context).toBe('theme [] {other}');
    });

    it('CR-051: a page has more paths; the first matching one gives the groups, a group of another path is empty', () => {
        const rules: AgenticoPageRule[] = [{ id: 'components', patterns: ['^/components/?$', '^/components/(?<componentId>[^/]+)$'], context: 'Components [{componentId}]' }];
        expect(matchAgenticoPage(rules, '/components')?.context).toBe('Components []');
        expect(matchAgenticoPage(rules, '/components/hero')?.context).toBe('Components [hero]');
        expect(matchAgenticoPage(rules, '/other')).toBeNull();
        expect(validateAgenticoRouting({ pages: [{ id: 'none', patterns: [] }] }, { subagents: [], toolNames: [] }).map((i) => i.code)).toEqual(['missing-pattern']);
        expect(() => cleanRoutingChanges({ pages: [{ id: 'none', patterns: [] }] })).toThrow(/patterns/);
    });

    it('routePathOf drops query and hash', () => {
        expect(routePathOf('/a/b?x=1#h')).toBe('/a/b');
        expect(routePathOf('/a#h?x')).toBe('/a');
    });
});

describe('resolveAgenticoRoute (CR-050: the subagents of the rule of the path)', () => {
    it('offers the subagents its rule names, in its order, and the tools they use plus the ones used everywhere', () => {
        const redirects = resolveAgenticoRoute(routing, '/sites/acme/redirects', subagents);
        expect(redirects.page?.rule.id).toBe('sites');
        expect(redirects.subagentIds).toEqual(['redirects', 'theme', 'pinned']); // pinned: still only when anchored
        expect(redirects.toolNames.sort()).toEqual(['ask_user', 'read_sitemap', 'scrape_page']);

        const editor = resolveAgenticoRoute(routing, '/sites/acme/pages/home', subagents);
        expect(editor.subagentIds).toEqual(['theme']);
        expect(editor.toolNames.sort()).toEqual(['ask_user', 'scrape_page']);
        expect(editor.context).toContain('Editing page home');
    });

    it('no rule matching: the final rule, its context and its subagents', () => {
        const route = resolveAgenticoRoute(routing, '/', subagents);
        expect(route.page).toBeNull();
        expect(route.context).toBe('Somewhere else: /.');
        expect(route.subagentIds).toEqual(['theme']);
        expect(route.toolNames.sort()).toEqual(['ask_user', 'scrape_page']);
        expect(route.toolsOf).toEqual({ theme: ['scrape_page', 'ask_user'], redirects: ['read_sitemap', 'ask_user'], pinned: ['list_csv', 'ask_user'] });
        expect(subagentToolsOf({}, subagents[0])).toEqual(['scrape_page']);
    });

    it('a subagent no rule names is not offered; an unknown id is ignored', () => {
        expect(resolveAgenticoRoute({}, '/x', subagents).subagentIds).toEqual([]);
        expect(resolveAgenticoRoute({ fallback: { subagents: ['ghost', 'redirects'] } }, '/x', subagents).subagentIds).toEqual(['redirects']);
        expect(resolveAgenticoRoute({}, '/x', subagents).context).toBeNull();
    });
});

describe('rulesOfferingSubagent and offerSubagentOn', () => {
    it('reads and writes where a subagent is offered: the page rules, the final one last', () => {
        expect(rulesOfferingSubagent(routing, 'theme')).toEqual(['page-editor', 'sites', 'off', FALLBACK_RULE_ID]);
        expect(rulesOfferingSubagent(routing, 'redirects')).toEqual(['sites']);
        const next = offerSubagentOn(routing, 'redirects', ['page-editor', FALLBACK_RULE_ID]);
        expect(rulesOfferingSubagent(next, 'redirects')).toEqual(['page-editor', FALLBACK_RULE_ID]);
        expect(next.pages?.find((rule) => rule.id === 'sites')?.subagents).toEqual(['theme', 'pinned']);
        expect(next.fallback?.subagents).toEqual(['theme', 'redirects']);
        // Nothing changes for the rules already right.
        expect(offerSubagentOn(routing, 'theme', rulesOfferingSubagent(routing, 'theme')).pages).toEqual(routing.pages);
    });
});

describe('merge and diff', () => {
    it('changes replace the default entry; page rules keep their origin and order; the final rule is replaced', () => {
        const merged = mergeAgenticoRouting(routing, {
            pages: [{ id: 'sites', patterns: ['^/sites/'] }, { id: 'new', patterns: ['^/n$'] }],
            pageOrder: ['new', 'page-editor'],
            fallback: { context: 'Elsewhere.' },
            subagents: { theme: { tools: [] } },
            tools: { ask_user: { everywhere: false } },
        });
        expect(merged.pages?.map((r) => r.id)).toEqual(['new', 'page-editor', 'sites', 'off']);
        expect(merged.fallback).toEqual({ context: 'Elsewhere.' });
        expect(merged.subagents?.theme).toEqual({ tools: [] });
        expect(merged.subagents?.redirects).toEqual(routing.subagents?.redirects);
        expect(merged.tools?.ask_user).toEqual({ everywhere: false });
        expect(mergeAgenticoRouting(routing, {}).fallback).toEqual(routing.fallback);
        expect(mergeAgenticoPageRules(pages, { pages: [{ id: 'sites', patterns: ['^/s'] }, { id: 'n', patterns: ['^/n'] }] }).map((r) => [r.id, r.origin]))
            .toEqual([['page-editor', 'default'], ['sites', 'modified'], ['off', 'default'], ['n', 'added']]);
    });

    it('diff keeps only what differs: the same routing gives nothing', () => {
        expect(diffAgenticoRouting(routing, routing)).toEqual({});
        // An empty entry is the same as a missing one; an explicit false the same as a missing tool.
        expect(diffAgenticoRouting({}, { subagents: { theme: {} }, tools: { x: { everywhere: false } }, fallback: {} })).toEqual({});
        const next: AgenticoRouting = offerSubagentOn({
            ...routing,
            pages: [pages[1], pages[0], pages[2]],
            subagents: { ...routing.subagents, theme: { tools: [] } },
            tools: { ask_user: { everywhere: false } },
        }, 'redirects', [FALLBACK_RULE_ID]);
        expect(diffAgenticoRouting(routing, next)).toEqual({
            pages: [{ ...pages[1], subagents: ['theme', 'pinned'] }],
            pageOrder: ['sites', 'page-editor', 'off'],
            fallback: { context: 'Somewhere else: {path}.', subagents: ['theme', 'redirects'] },
            subagents: { theme: { tools: [] } },
            tools: { ask_user: { everywhere: false } },
        });
        expect(mergeAgenticoRouting(routing, diffAgenticoRouting(routing, next))).toEqual(next);
    });

    it('cleanRoutingChanges keeps only what the routing holds: no paths on a subagent', () => {
        expect(cleanRoutingChanges({
            pages: [{ id: 'a', patterns: ['^/a'], subagents: ['theme', 'theme'] }],
            fallback: { context: 'x', subagents: ['redirects'], other: 1 },
            subagents: { theme: { paths: ['^/x'], tools: ['scrape_page'] }, redirects: { paths: [] } },
            tools: { ask_user: { everywhere: true, more: 1 } },
        })).toEqual({
            pages: [{ id: 'a', patterns: ['^/a'], subagents: ['theme'] }],
            fallback: { context: 'x', subagents: ['redirects'] },
            subagents: { theme: { tools: ['scrape_page'] }, redirects: {} },
            tools: { ask_user: { everywhere: true } },
        });
        expect(() => cleanRoutingChanges({ pages: [{ id: 'a', patterns: ['^/a'], subagents: 'theme' }] })).toThrow(/subagents/);
    });
});

describe('validateAgenticoRouting', () => {
    it('reports invalid patterns, ids, unknown or anchored subagents in a rule, unknown tools', () => {
        const issues = validateAgenticoRouting({
            pages: [{ id: 'a', patterns: ['('], subagents: ['ghost'] }, { id: 'a', patterns: ['^/b$'], subagents: ['pinned'] }, { id: ' ', patterns: ['^/c$'] }],
            fallback: { subagents: ['ghost'] },
            subagents: { theme: { tools: ['nope'] }, ghost: {} },
            tools: { missing: { everywhere: true } },
        }, { subagents, toolNames: ['scrape_page'] });
        expect(issues.map((i) => [i.where, i.key, i.index ?? null, i.code, i.level])).toEqual([
            ['page', 'a', 0, 'invalid-pattern', 'error'],
            ['page', 'a', 0, 'unknown-subagent', 'warning'],
            ['page', 'a', 1, 'duplicate-id', 'error'],
            ['page', 'a', 1, 'anchored-subagent', 'warning'],
            ['page', ' ', 2, 'missing-id', 'error'],
            ['fallback', 'fallback', null, 'unknown-subagent', 'warning'],
            ['subagent', 'theme', null, 'unknown-tool', 'error'],
            ['subagent', 'ghost', null, 'unknown-subagent', 'warning'],
            ['tool', 'missing', null, 'unknown-tool', 'warning'],
        ]);
    });
});

const tool = (name: string) => ({ name, description: name, inputSchema: z.object({}), outputSchema: z.object({}), effect: 'read' as const, execute: async () => ({}) });

describe('orchestrator under routing', () => {
    afterEach(() => { registerCrossAgentTools(); registerSubagents([]); });

    const labels = { unavailable: 'off', continueWithoutAi: 'go', preparing: '{label}', collecting: '{label}' };
    const run = (params: Parameters<ReturnType<typeof createOrchestratorAgentDefinition>['buildContext']>[0]) => {
        const definition = createOrchestratorAgentDefinition(labels);
        const context = definition.buildContext(params) as OrchestratorAgentContext;
        return { tools: definition.getTools!(params, context, undefined).map((t) => t.name), catalog: context.cliCatalog };
    };

    it('offers only what the route gives; the scoped subagent keeps the tools the routing gives it', () => {
        registerSubagents(subagents);
        registerCrossAgentTools(() => [tool('read_sitemap'), tool('scrape_page'), tool('list_csv')]);

        expect(run({ userGoal: '', pageContext: null, scopedSubagentId: null }).tools.sort())
            .toEqual(['list_csv', 'read_sitemap', 'redirects_run', 'scrape_page', 'theme_run']);

        const routed = run({ userGoal: '', pageContext: null, scopedSubagentId: null, route: { subagentIds: ['theme', 'pinned'], toolNames: ['scrape_page'] } });
        expect(routed.tools.sort()).toEqual(['scrape_page', 'theme_run']);
        expect(routed.catalog).not.toContain('redirects');

        const scoped = run({ userGoal: '', pageContext: null, scopedSubagentId: 'redirects', route: { subagentIds: [], toolNames: [], toolsOf: { redirects: ['read_sitemap'] } } });
        expect(scoped.tools.sort()).toEqual(['read_sitemap', 'redirects_run']);
        const manifestTools = run({ userGoal: '', pageContext: null, scopedSubagentId: 'redirects', route: { subagentIds: [], toolNames: [] } });
        expect(manifestTools.tools.sort()).toEqual(['read_sitemap', 'redirects_run', 'scrape_page']);
    });

    it('a subagent the workspace turned off in chat is neither offered nor loadable, unless the chat is scoped to it', () => {
        registerSubagents(subagents);
        registerCrossAgentTools(() => [tool('read_sitemap'), tool('scrape_page'), tool('list_csv')]);
        const off = run({ userGoal: '', pageContext: null, scopedSubagentId: null, off: ['theme'] });
        expect(off.tools).not.toContain('theme_run');
        expect(off.tools).toContain('redirects_run');
        expect(off.catalog).not.toContain('theme');
        expect(run({ userGoal: '', pageContext: null, scopedSubagentId: 'theme', off: ['theme'] }).tools).toContain('theme_run');
    });
});

describe('<AgenticoProvider route>', () => {
    afterEach(() => { registerSubagents([]); });

    function Probe({ out, pageText }: { out: { current: ReturnType<typeof useAgentico> | null }; pageText?: string }) {
        useAgenticoPageContext(pageText ?? null);
        out.current = useAgentico();
        return null;
    }

    it('exposes what is offered on the current path, the page context before the one of the page', async () => {
        registerSubagents(subagents);
        const out: { current: ReturnType<typeof useAgentico> | null } = { current: null };
        const { rerender } = render(
            <AgenticoProvider route={{ path: '/sites/acme/pages/home', defaults: routing }}><Probe out={out} pageText="The page form is open." /></AgenticoProvider>,
        );
        await act(async () => {});
        expect(out.current?.route?.page?.rule.id).toBe('page-editor');
        expect(out.current?.route?.subagentIds).toEqual(['theme']);
        expect(out.current?.pageContext).toBe('Editing page home of site acme (/sites/acme/pages/home), {unknown} stays.\n\nThe page form is open.');

        rerender(<AgenticoProvider route={{ path: '/components', defaults: routing }}><Probe out={out} /></AgenticoProvider>);
        await act(async () => {});
        expect(out.current?.route?.page).toBeNull();
        expect(out.current?.pageContext).toBe('Somewhere else: /components.');
    });
});
