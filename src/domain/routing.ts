// Routing (CR-023): what Agentico knows and offers at each point of the host app.
//
// Three things, each kept where people look for it (Settings › Subagents, Tools, Pages):
// - a PAGE rule says where the person is: an ordered list, the FIRST rule with a pattern matching the
//   path wins (a page has one or more patterns, CR-051). It gives the model a context and names the subagents offered in chat there (CR-050).
//   When no rule matches, the final rule "All other pages" (`fallback`) does, with its own context
//   and subagents;
// - a SUBAGENT uses some data-collection tools (none declared = the ones of its manifest,
//   SubagentManifest.crossAgentToolIds). Where it is offered is said by the page rules, never by
//   the subagent: one listed in no rule is offered only when a chat is scoped to it;
// - a TOOL may be used by every subagent ("everywhere"), otherwise by the subagents that name it:
//   the two views edit the same relation, it is kept on the subagent side.
// On a path the orchestrator offers the subagents of its rule, and the tools they use plus the ones
// used everywhere. No routing at all (no `<AgenticoProvider route>`) = everything is offered.
// Routing decides what Agentico proposes, it is not access control.
//
// The host declares its defaults in code and may keep changes made by people elsewhere (its
// database, per tenant…): mergeAgenticoRouting() puts the two together, diffAgenticoRouting()
// gives back only what differs.
import type { SubagentManifest } from './subagentManifest';

/** A context for the model about a point of the host app. */
export interface AgenticoPageRule {
    /** Stable id: a saved change replaces the default rule with the same id. */
    id: string;
    /** Name shown to people. */
    label?: string;
    /** CR-051: the paths of the page, regular expressions matched against the path only (no query, no hash), e.g.
     * `^/sites/(?<siteId>[^/]+)/pages/(?<pageId>[^/]+)$`; the page applies when one of them matches (the first one, in
     * order, gives the groups). Anchor them (`^…$`) to match the whole path. At least one. */
    patterns: string[];
    /** Flags of the regular expressions (`i`…). `g` and `y` are ignored. */
    flags?: string;
    /** Text for the model. `{name}` = a named group of the pattern that matched, `{1}`, `{2}`… = numbered groups,
     * `{path}` = the whole path. A group that matched nothing (an optional one, or one of another pattern of the page)
     * gives an empty text; a placeholder that is no group stays as it is. */
    context?: string;
    /** A disabled rule never matches (a default rule turned off by a saved change). */
    disabled?: boolean;
    /** CR-050: ids of the subagents offered in chat on the paths of this rule, in this order. Absent = none. */
    subagents?: string[];
}

/** CR-050: the final rule, "All other pages": it applies when no page rule matches the path. */
export interface AgenticoFallbackPage {
    /** Text for the model; `{path}` = the whole path. */
    context?: string;
    /** Ids of the subagents offered in chat there. Absent = none. */
    subagents?: string[];
}

/** What a subagent uses. Where it is offered is said by the page rules (CR-050). */
export interface AgenticoSubagentRouting {
    /** Names of the data-collection tools it uses. Absent = the ones of its manifest
     * (`crossAgentToolIds`). Tools used everywhere are added anyway. */
    tools?: string[];
}

export interface AgenticoToolRouting {
    /** Used by every subagent, so offered on every page. */
    everywhere?: boolean;
}

/** The routing of the host: its defaults in code, or those with the changes kept by people. */
export interface AgenticoRouting {
    /** Context and subagents per path, in order: the first matching rule wins. */
    pages?: AgenticoPageRule[];
    /** CR-050: the rule when none of `pages` matches. Absent = no context, no subagent. */
    fallback?: AgenticoFallbackPage;
    /** By subagent id. A subagent missing here: the tools of its manifest. */
    subagents?: Record<string, AgenticoSubagentRouting>;
    /** By tool name. A tool missing here: used by the subagents that name it. */
    tools?: Record<string, AgenticoToolRouting>;
}

/** Where a page rule comes from, after mergeAgenticoRouting(). */
export type AgenticoRoutingOrigin = 'default' | 'modified' | 'added';

export interface AgenticoPageRuleWithOrigin extends AgenticoPageRule {
    origin: AgenticoRoutingOrigin;
    /** The default rule this one changes (only when `origin` is `modified`). */
    defaultRule?: AgenticoPageRule;
}

/** Changes kept by the host over its defaults: only what differs. */
export interface AgenticoRoutingChanges {
    /** Page rules replacing a default rule with the same id, or added. */
    pages?: AgenticoPageRule[];
    /** Order of the page rules by id. Ids missing here keep their place after the listed ones. */
    pageOrder?: string[];
    /** CR-050: replaces the final rule of the defaults. */
    fallback?: AgenticoFallbackPage;
    /** Entries replacing the default entry of the same subagent. */
    subagents?: Record<string, AgenticoSubagentRouting>;
    /** Entries replacing the default entry of the same tool. */
    tools?: Record<string, AgenticoToolRouting>;
}

/** Where the host keeps the changes people make to its routing (its database, per tenant…). */
export interface AgenticoRoutingStore {
    /** The changes kept; nothing kept: `null` or `{}`. */
    load(): Promise<AgenticoRoutingChanges | null>;
    /** Keeps the changes (only what differs from the defaults; `{}` = back to the defaults). */
    save(changes: AgenticoRoutingChanges): Promise<void>;
    /** CR-038: whether the person may change them (absent: yes); the settings show them read-only otherwise. */
    canSave?(): Promise<boolean>;
}

/** CR-038: the changes as a store keeps them, checked: only known fields, page rules with a pattern that compiles. */
export function cleanRoutingChanges(given: unknown): AgenticoRoutingChanges {
    const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
    const ids = (value: unknown, where: string): string[] | undefined => {
        if (value === undefined) return undefined;
        if (!Array.isArray(value) || value.some((id) => typeof id !== 'string')) throw new Error(`${where}: a list of subagent ids`);
        return [...new Set((value as string[]).map((id) => id.slice(0, 100)))];
    };
    if (!isRecord(given)) throw new Error('routing: an object');
    const out: AgenticoRoutingChanges = {};
    if (given.pages !== undefined) {
        if (!Array.isArray(given.pages)) throw new Error('pages: a list');
        out.pages = given.pages.map((rule, index) => {
            if (!isRecord(rule) || typeof rule.id !== 'string' || !rule.id || !Array.isArray(rule.patterns) || rule.patterns.length === 0 || rule.patterns.some((pattern) => typeof pattern !== 'string')) {
                throw new Error(`pages[${index}]: id and patterns`);
            }
            for (const pattern of rule.patterns as string[]) {
                const compiled = compileRoutePattern(pattern, typeof rule.flags === 'string' ? rule.flags : '');
                if (compiled instanceof Error) throw new Error(`pages[${index}]: ${compiled.message}`);
            }
            return {
                id: rule.id.slice(0, 100),
                patterns: (rule.patterns as string[]).slice(0, 20).map((pattern) => pattern.slice(0, 500)),
                ...(typeof rule.label === 'string' ? { label: rule.label.slice(0, 200) } : {}),
                ...(typeof rule.flags === 'string' ? { flags: rule.flags.slice(0, 10) } : {}),
                ...(typeof rule.context === 'string' ? { context: rule.context.slice(0, 4000) } : {}),
                ...(rule.disabled === true ? { disabled: true } : {}),
                ...(rule.subagents !== undefined ? { subagents: ids(rule.subagents, `pages[${index}].subagents`) } : {}),
            };
        });
    }
    if (given.fallback !== undefined) {
        if (!isRecord(given.fallback)) throw new Error('fallback: an object');
        const { context, subagents } = given.fallback;
        if (context !== undefined && typeof context !== 'string') throw new Error('fallback.context: a text');
        out.fallback = {
            ...(typeof context === 'string' ? { context: context.slice(0, 4000) } : {}),
            ...(subagents !== undefined ? { subagents: ids(subagents, 'fallback.subagents') } : {}),
        };
    }
    if (given.pageOrder !== undefined) {
        if (!Array.isArray(given.pageOrder) || given.pageOrder.some((id) => typeof id !== 'string')) throw new Error('pageOrder: a list of ids');
        out.pageOrder = given.pageOrder as string[];
    }
    for (const field of ['subagents', 'tools'] as const) {
        const map = given[field];
        if (map === undefined) continue;
        if (!isRecord(map) || Object.values(map).some((entry) => !isRecord(entry))) throw new Error(`${field}: a map of entries`);
    }
    if (isRecord(given.subagents)) {
        // Only what a subagent entry holds: its tools (where it is offered is said by the page rules).
        out.subagents = Object.fromEntries(Object.entries(given.subagents as Record<string, Record<string, unknown>>).map(([id, entry]) => {
            if (entry.tools !== undefined && (!Array.isArray(entry.tools) || entry.tools.some((name) => typeof name !== 'string'))) throw new Error(`subagents.${id}.tools: a list of tool names`);
            return [id, entry.tools !== undefined ? { tools: entry.tools as string[] } : {}];
        }));
    }
    if (isRecord(given.tools)) {
        out.tools = Object.fromEntries(Object.entries(given.tools as Record<string, Record<string, unknown>>).map(([name, entry]) => [name, entry.everywhere === true ? { everywhere: true } : {}]));
    }
    return out;
}

/** The page rule matching a path. */
export interface AgenticoPageMatch {
    rule: AgenticoPageRule;
    /** Groups of the pattern: named ones by name, numbered ones by number ("1", "2"…). */
    groups: Record<string, string>;
    /** The context of the rule with its placeholders filled, `null` when the rule has none. */
    context: string | null;
}

/** What Agentico offers on a path. */
export interface AgenticoRouteMatch {
    path: string;
    /** The page rule of the path, `null` = none (the final rule applies). */
    page: AgenticoPageMatch | null;
    /** The context of the page rule, or of the final rule; `null` = none. */
    context: string | null;
    /** Subagents of the rule of the path (a subagent only for an anchored page is still offered only when scoped). */
    subagentIds: string[];
    /** Data-collection tools offered: the ones the subagents offered here use, and the ones used everywhere. */
    toolNames: string[];
    /** The tools each registered subagent uses, wherever it is offered (a scoped chat uses these). */
    toolsOf: Record<string, string[]>;
}

export type AgenticoRoutingIssueCode =
    | 'invalid-pattern'
    | 'missing-pattern'
    | 'duplicate-id'
    | 'missing-id'
    | 'unknown-subagent'
    | 'unknown-tool'
    | 'anchored-subagent';

export interface AgenticoRoutingIssue {
    /** What the issue is about: a page rule (key = its id), the final rule (key `fallback`), a subagent (its id) or a tool (its name). */
    where: 'page' | 'fallback' | 'subagent' | 'tool';
    key: string;
    /** Index of the page rule the issue is about. */
    index?: number;
    code: AgenticoRoutingIssueCode;
    /** `error`: it cannot work as written. `warning`: it works, maybe not as expected. */
    level: 'error' | 'warning';
    /** The subagent id, tool name or the error of the regular expression the issue is about. */
    detail?: string;
}

type KnownSubagent = Pick<SubagentManifest, 'id' | 'onlyWhenAnchored' | 'crossAgentToolIds'>;

/** The path matched: query and hash removed. */
export function routePathOf(location: string): string {
    const cut = location.search(/[?#]/);
    return cut === -1 ? location : location.slice(0, cut);
}

const compiled = new Map<string, RegExp | Error>();

/** The regular expression of a pattern, or its error. Cached. */
export function compileRoutePattern(pattern: string, flags = ''): RegExp | Error {
    const cleanFlags = flags.replace(/[gy]/g, '');
    const key = `${cleanFlags}/${pattern}`;
    let entry = compiled.get(key);
    if (!entry) {
        try {
            entry = new RegExp(pattern, cleanFlags);
        } catch (error) {
            entry = error instanceof Error ? error : new Error(String(error));
        }
        compiled.set(key, entry);
    }
    return entry;
}

function interpolateContext(text: string, groups: Record<string, string>, groupNames: ReadonlySet<string>, path: string): string {
    return text.replace(/\{(\w+)\}/g, (whole, name: string) => {
        if (name === 'path') return path;
        if (name in groups) return groups[name];
        return groupNames.has(name) ? '' : whole;
    });
}

/** The first enabled page rule matching `location` (path, query and hash allowed: only the path counts). */
export function matchAgenticoPage(rules: readonly AgenticoPageRule[], location: string): AgenticoPageMatch | null {
    const path = routePathOf(location);
    for (const rule of rules) {
        if (rule.disabled) continue;
        for (const pattern of rule.patterns ?? []) {
            const regex = compileRoutePattern(pattern, rule.flags);
            if (regex instanceof Error) continue;
            const found = regex.exec(path);
            if (!found) continue;
            const groups: Record<string, string> = {};
            found.slice(1).forEach((value, i) => { if (value !== undefined) groups[String(i + 1)] = value; });
            for (const [name, value] of Object.entries(found.groups ?? {})) if (value !== undefined) groups[name] = value;
            // The named groups of every pattern of the page: one the matching pattern lacks gives an empty text.
            const groupNames = new Set([
                ...(rule.patterns ?? []).flatMap((other) => [...other.matchAll(/\(\?<([A-Za-z_]\w*)>/g)].map((m) => m[1])),
                ...found.slice(1).map((_, i) => String(i + 1)),
            ]);
            return { rule, groups, context: rule.context ? interpolateContext(rule.context, groups, groupNames, path) : null };
        }
    }
    return null;
}

/** The tools a subagent uses: its routing, else its manifest; plus the ones used everywhere. */
export function subagentToolsOf(routing: AgenticoRouting, manifest: KnownSubagent): string[] {
    const own = routing.subagents?.[manifest.id]?.tools ?? manifest.crossAgentToolIds ?? [];
    const everywhere = Object.entries(routing.tools ?? {}).filter(([, entry]) => entry.everywhere).map(([name]) => name);
    return [...new Set([...own, ...everywhere])];
}

/** What Agentico offers on `location` with `routing`, for the registered `subagents`. */
export function resolveAgenticoRoute(routing: AgenticoRouting, location: string, subagents: readonly KnownSubagent[]): AgenticoRouteMatch {
    const path = routePathOf(location);
    const page = matchAgenticoPage(routing.pages ?? [], path);
    const toolsOf = Object.fromEntries(subagents.map((manifest) => [manifest.id, subagentToolsOf(routing, manifest)]));
    const named = page ? page.rule.subagents ?? [] : routing.fallback?.subagents ?? [];
    const offered = named.map((id) => subagents.find((manifest) => manifest.id === id)).filter((manifest): manifest is KnownSubagent => !!manifest);
    const fallbackContext = routing.fallback?.context ? interpolateContext(routing.fallback.context, {}, new Set(), path) : null;
    const everywhere = Object.entries(routing.tools ?? {}).filter(([, entry]) => entry.everywhere).map(([name]) => name);
    const toolNames = [...new Set([
        ...offered.filter((manifest) => !manifest.onlyWhenAnchored).flatMap((manifest) => toolsOf[manifest.id]),
        ...everywhere,
    ])];
    return { path, page, context: page ? page.context : fallbackContext, subagentIds: offered.map((manifest) => manifest.id), toolNames, toolsOf };
}

/** The page rules of the defaults with the changes, each one with its origin. */
export function mergeAgenticoPageRules(
    defaults: readonly AgenticoPageRule[],
    changes?: Pick<AgenticoRoutingChanges, 'pages' | 'pageOrder'> | null,
): AgenticoPageRuleWithOrigin[] {
    const changed = new Map((changes?.pages ?? []).map((rule) => [rule.id, rule]));
    const defaultIds = new Set(defaults.map((rule) => rule.id));
    const merged: AgenticoPageRuleWithOrigin[] = [
        ...defaults.map((rule): AgenticoPageRuleWithOrigin => {
            const change = changed.get(rule.id);
            return change ? { ...change, origin: 'modified', defaultRule: rule } : { ...rule, origin: 'default' };
        }),
        ...(changes?.pages ?? []).filter((rule) => !defaultIds.has(rule.id)).map((rule): AgenticoPageRuleWithOrigin => ({ ...rule, origin: 'added' })),
    ];
    const order = changes?.pageOrder ?? [];
    if (order.length === 0) return merged;
    const rank = new Map(order.map((id, i) => [id, i]));
    // Stable: listed ids first in their order, the others after them in their own order.
    return merged
        .map((rule, i) => ({ rule, i }))
        .sort((a, b) => (rank.get(a.rule.id) ?? order.length + a.i) - (rank.get(b.rule.id) ?? order.length + b.i))
        .map(({ rule }) => rule);
}

/** The defaults of the host with the changes kept elsewhere. */
export function mergeAgenticoRouting(defaults: AgenticoRouting, changes?: AgenticoRoutingChanges | null): AgenticoRouting {
    return {
        pages: mergeAgenticoPageRules(defaults.pages ?? [], changes).map(stripOrigin),
        ...(changes?.fallback ?? defaults.fallback ? { fallback: changes?.fallback ?? defaults.fallback } : {}),
        subagents: { ...defaults.subagents, ...changes?.subagents },
        tools: { ...defaults.tools, ...changes?.tools },
    };
}

function stripOrigin({ origin: _origin, defaultRule: _defaultRule, ...rule }: AgenticoPageRule & Partial<AgenticoPageRuleWithOrigin>): AgenticoPageRule {
    return rule;
}

const normPage = (rule: AgenticoPageRule) => JSON.stringify({
    id: rule.id, label: rule.label ?? '', patterns: rule.patterns, flags: rule.flags ?? '', context: rule.context ?? '', disabled: rule.disabled ?? false, subagents: rule.subagents ?? [],
});
const normFallback = (entry: AgenticoFallbackPage | undefined) => JSON.stringify({ context: entry?.context ?? '', subagents: entry?.subagents ?? [] });
const normSubagent = (entry: AgenticoSubagentRouting | undefined) => JSON.stringify({ tools: entry?.tools ?? null });
const normTool = (entry: AgenticoToolRouting | undefined) => JSON.stringify({ everywhere: entry?.everywhere ?? false });

/** What a host saves to get `next` back from its `defaults` with mergeAgenticoRouting(): only the
 * page rules, subagents and tools that differ, and the order of the page rules when it changed. */
export function diffAgenticoRouting(defaults: AgenticoRouting, next: AgenticoRouting): AgenticoRoutingChanges {
    const changes: AgenticoRoutingChanges = {};
    const defaultPages = defaults.pages ?? [];
    const byId = new Map(defaultPages.map((rule) => [rule.id, rule]));
    const pages = (next.pages ?? []).map(stripOrigin);
    const changedPages = pages.filter((rule) => {
        const original = byId.get(rule.id);
        return !original || normPage(original) !== normPage(rule);
    });
    if (changedPages.length > 0) changes.pages = changedPages;
    const defaultOrder = defaultPages.map((rule) => rule.id);
    const order = pages.map((rule) => rule.id);
    if (order.length !== defaultOrder.length || order.some((id, i) => id !== defaultOrder[i])) changes.pageOrder = order;
    if (next.fallback && normFallback(next.fallback) !== normFallback(defaults.fallback)) changes.fallback = next.fallback;

    const subagents = Object.fromEntries(Object.entries(next.subagents ?? {})
        .filter(([id, entry]) => normSubagent(entry) !== normSubagent(defaults.subagents?.[id])));
    if (Object.keys(subagents).length > 0) changes.subagents = subagents;
    const tools = Object.fromEntries(Object.entries(next.tools ?? {})
        .filter(([name, entry]) => normTool(entry) !== normTool(defaults.tools?.[name])));
    if (Object.keys(tools).length > 0) changes.tools = tools;
    return changes;
}

/** Problems of a routing, against the subagents and data-collection tools the host registers. */
export function validateAgenticoRouting(
    routing: AgenticoRouting,
    known: { subagents: readonly KnownSubagent[]; toolNames: readonly string[] },
): AgenticoRoutingIssue[] {
    const issues: AgenticoRoutingIssue[] = [];
    const seen = new Set<string>();
    const subagents = new Map(known.subagents.map((manifest) => [manifest.id, manifest]));
    const tools = new Set(known.toolNames);
    /** The subagents a rule offers: registered ones, not for an anchored page only. */
    const offeredIssues = (ids: readonly string[] | undefined, base: Pick<AgenticoRoutingIssue, 'where' | 'key' | 'index'>) => {
        for (const id of ids ?? []) {
            const manifest = subagents.get(id);
            if (!manifest) issues.push({ ...base, code: 'unknown-subagent', level: 'warning', detail: id });
            else if (manifest.onlyWhenAnchored) issues.push({ ...base, code: 'anchored-subagent', level: 'warning', detail: id });
        }
    };
    (routing.pages ?? []).forEach((rule, index) => {
        const base = { where: 'page' as const, key: rule.id, index };
        if (!rule.id.trim()) issues.push({ ...base, code: 'missing-id', level: 'error' });
        else if (seen.has(rule.id)) issues.push({ ...base, code: 'duplicate-id', level: 'error' });
        seen.add(rule.id);
        if (!rule.patterns?.length) issues.push({ ...base, code: 'missing-pattern', level: 'error' });
        for (const pattern of rule.patterns ?? []) {
            const regex = compileRoutePattern(pattern, rule.flags);
            if (regex instanceof Error) issues.push({ ...base, code: 'invalid-pattern', level: 'error', detail: regex.message });
        }
        offeredIssues(rule.subagents, base);
    });
    offeredIssues(routing.fallback?.subagents, { where: 'fallback', key: 'fallback' });
    for (const [id, entry] of Object.entries(routing.subagents ?? {})) {
        if (!subagents.has(id)) { issues.push({ where: 'subagent', key: id, code: 'unknown-subagent', level: 'warning', detail: id }); continue; }
        for (const name of entry.tools ?? []) {
            if (!tools.has(name)) issues.push({ where: 'subagent', key: id, code: 'unknown-tool', level: 'error', detail: name });
        }
    }
    for (const name of Object.keys(routing.tools ?? {})) {
        if (!tools.has(name)) issues.push({ where: 'tool', key: name, code: 'unknown-tool', level: 'warning', detail: name });
    }
    return issues;
}

/** CR-050: the id the final rule ("All other pages") has where rules are listed by id. */
export const FALLBACK_RULE_ID = 'fallback';

/** CR-050: the rules offering a subagent in chat, by id, in their order; the final rule last (FALLBACK_RULE_ID). */
export function rulesOfferingSubagent(routing: AgenticoRouting, subagentId: string): string[] {
    const ids = (routing.pages ?? []).filter((rule) => rule.subagents?.includes(subagentId)).map((rule) => rule.id);
    return routing.fallback?.subagents?.includes(subagentId) ? [...ids, FALLBACK_RULE_ID] : ids;
}

/** CR-050: the routing with a subagent offered by exactly the rules `ruleIds` (FALLBACK_RULE_ID = the final rule). */
export function offerSubagentOn(routing: AgenticoRouting, subagentId: string, ruleIds: readonly string[]): AgenticoRouting {
    const wanted = new Set(ruleIds);
    const toggle = (list: readonly string[] | undefined, on: boolean): string[] => {
        const without = (list ?? []).filter((id) => id !== subagentId);
        return on ? [...without, subagentId] : without;
    };
    const keep = (list: readonly string[] | undefined, on: boolean) => (list ?? []).includes(subagentId) === on;
    return {
        ...routing,
        pages: (routing.pages ?? []).map((rule) => (keep(rule.subagents, wanted.has(rule.id)) ? rule : { ...rule, subagents: toggle(rule.subagents, wanted.has(rule.id)) })),
        ...(routing.fallback || wanted.has(FALLBACK_RULE_ID)
            ? { fallback: keep(routing.fallback?.subagents, wanted.has(FALLBACK_RULE_ID)) ? routing.fallback : { ...routing.fallback, subagents: toggle(routing.fallback?.subagents, wanted.has(FALLBACK_RULE_ID)) } }
            : {}),
    };
}
