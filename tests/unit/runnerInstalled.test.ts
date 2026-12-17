import { describe, expect, it } from 'vitest';
import { neededBy, uninstallPlan, withNeeds, type LinkedPackage } from '../../src/domain/runnerInstalled';

// CR-075: what a package brings when installed, what goes with it and what stops it when uninstalled.
const flow: LinkedPackage = { kind: 'workflow', name: 'cms/triage', agents: ['cms/worker', 'cms/writer'], tools: ['cms/board'] };
const worker: LinkedPackage = { kind: 'agent', name: 'cms/worker', chat: false, tools: ['cms/git', 'cms/fetch'] };
const writer: LinkedPackage = { kind: 'agent', name: 'cms/writer', tools: ['cms/fetch'] };
const tool = (name: string): LinkedPackage => ({ kind: 'tool', name });
const all = [flow, worker, writer, tool('cms/board'), tool('cms/git'), tool('cms/fetch')];
const own = ({ name }: { name: string }) => name.startsWith('cms/');
const names = (list: Array<{ name: string }>) => list.map((item) => item.name);

describe('CR-075: the needs of a package', () => {
    it('installing brings the agents and the tools, each once, what is needed first', () => {
        expect(names(withNeeds([flow], all))).toEqual(['cms/git', 'cms/fetch', 'cms/worker', 'cms/writer', 'cms/board', 'cms/triage']);
        expect(names(withNeeds([writer], all))).toEqual(['cms/fetch', 'cms/writer']);
    });

    it('uninstalling takes what nothing needs any more; an agent the chats offer stays, with its tools', () => {
        const plan = uninstallPlan(flow, all, own);
        expect(plan.blockedBy).toEqual([]);
        expect(names(plan.remove).sort()).toEqual(['cms/board', 'cms/git', 'cms/triage', 'cms/worker']);
    });

    it('what another package needs stops it, also of another app; what is of another app never goes', () => {
        const crm: LinkedPackage = { kind: 'agent', name: 'crm/helper', tools: ['cms/fetch', 'cms/board'] };
        expect(neededBy(tool('cms/fetch'), [...all, crm]).map((item) => item.name)).toEqual(['cms/worker', 'cms/writer', 'crm/helper']);
        expect(names(uninstallPlan(flow, [...all, crm], own).remove)).not.toContain('cms/board');
        const borrowing: LinkedPackage = { kind: 'workflow', name: 'cms/borrow', agents: [], tools: ['crm/lookup'] };
        expect(names(uninstallPlan(borrowing, [borrowing, tool('crm/lookup')], own).remove)).toEqual(['cms/borrow']);
    });
});
