// CR-080: the workers of an organization in real time.
import { describe, expect, it } from 'vitest';
import type { AgentActivity } from '../../src/domain/agentActivity';
import { applyWorkerTurn, workerSlots, workerTurnOf, type WorkerTurn } from '../../src/domain/workerTurns';
import { liveWorkerTurns, workersStream, type WorkersSource } from '../../src/server/workersStream';

const row = (id: string, patch: Partial<AgentActivity> & { org?: string; object?: string; role?: string } = {}): AgentActivity => {
    const { org = 'acme', object = 'acme/site#7', role = 'playbook__delivery__architect', ...rest } = patch;
    return {
        id,
        agent: 'runner/github-issues-agent',
        status: 'running',
        at: '2026-12-20T10:00:00.000Z',
        caller: { kind: 'runner' },
        context: { organization: org, role, project: `${org}/site`, refs: { workflow: 'playbook/software-delivery', object } },
        input: {},
        runner: { runId: `run-${id}`, runnerId: 'r1' },
        ...rest,
    } as unknown as AgentActivity;
};

const turn = (id: string, patch: Partial<WorkerTurn> = {}): WorkerTurn => ({ id, workflow: 'playbook/x', agent: 'a', status: 'running', at: `2026-12-20T10:0${id.length}:00.000Z`, ...patch });

describe('the turns of the workers', () => {
    it('are the runs of a workflow, with the role short', () => {
        expect(workerTurnOf(row('1'))).toMatchObject({ id: '1', runId: 'run-1', runnerId: 'r1', workflow: 'playbook/software-delivery', object: 'acme/site#7', role: 'architect', project: 'acme/site', status: 'running' });
        expect(workerTurnOf({ ...row('2'), context: { app: 'playbook' } } as unknown as AgentActivity)).toBeNull();
    });

    it('keep the turns at work, the latest row of each, oldest first', () => {
        const rows = [row('a', { at: '2026-12-20T10:05:00.000Z' }), row('b', { at: '2026-12-20T10:01:00.000Z' }), row('a', { status: 'ok', at: '2026-12-20T10:05:00.000Z' })];
        expect(liveWorkerTurns(rows).map((one) => one.id)).toEqual(['b']);
        const turns = applyWorkerTurn([turn('x')], turn('yy'));
        expect(turns.map((one) => one.id)).toEqual(['x', 'yy']);
        expect(applyWorkerTurn(turns, turn('x', { status: 'ok' })).map((one) => one.id)).toEqual(['yy']);
        expect(applyWorkerTurn(turns, turn('x', { status: 'queued' }))[0].status).toBe('queued');
    });

    it('fill the boxes of each runner: as many as it runs at once, more when more are at work', () => {
        const runners = [{ id: 'r1', name: 'One', slots: 2 }, { id: 'r2', name: 'Two', slots: null }];
        const slots = workerSlots({ runners, turns: [turn('x', { runnerId: 'r1' }), turn('yy', { runnerId: 'r3' })] });
        expect(slots.map((slot) => [slot.runner.id, slot.index, slot.turn?.id])).toEqual([['r1', 1, 'x'], ['r1', 2, undefined], ['r2', 1, undefined], ['r3', 1, 'yy']]);
        const busy = workerSlots({ runners: [{ id: 'r1', name: 'One', slots: 1 }], turns: [turn('x', { runnerId: 'r1' }), turn('yy', { runnerId: 'r1' })] });
        expect(busy.map((slot) => slot.turn?.id)).toEqual(['x', 'yy']);
        expect(workerSlots({ runners: [], turns: [] })).toEqual([]);
    });
});

describe('the stream of the workers', () => {
    const source = (rows: AgentActivity[]) => {
        const listeners = new Set<(row: AgentActivity) => void>();
        const value: WorkersSource = {
            list: async (viewer) => rows.filter((one) => one.context.organization === viewer.organization),
            onChange: (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
            sees: (one, viewer) => one.context.organization === viewer.organization,
        };
        return { value, write: (one: AgentActivity) => listeners.forEach((listener) => listener(one)), listeners };
    };
    const read = (response: Response) => {
        const reader = response.body!.getReader();
        const decoder = new TextDecoder();
        let text = '';
        return async (count: number) => {
            while ((text.match(/^event: /gm) ?? []).length < count) {
                const { value, done } = await reader.read();
                if (done) break;
                text += decoder.decode(value);
            }
            return text.split('\n\n').filter((block) => block.startsWith('event: ')).map((block) => ({ type: block.slice(7, block.indexOf('\n')), data: JSON.parse(block.slice(block.indexOf('data: ') + 6)) }));
        };
    };

    it('gives the state first, then each turn of the organization, never one of another; closed, it lets go', async () => {
        // The log lists newest first.
        const { value, write, listeners } = source([row('2', { at: '2026-12-20T10:02:00.000Z' }), row('1', { status: 'ok' }), row('9', { org: 'other' })]);
        const abort = new AbortController();
        let closed = 0;
        const response = workersStream(value, { organization: 'acme' } as never, async () => [{ id: 'r1', name: 'One', slots: 2 }], { signal: abort.signal, onClose: () => { closed += 1; }, now: () => Date.parse('2026-12-20T11:00:00.000Z') });
        expect(response.headers.get('content-type')).toBe('text/event-stream');
        const events = read(response);
        const [state] = await events(1);
        expect(state.type).toBe('state');
        expect(state.data.runners).toEqual([{ id: 'r1', name: 'One', slots: 2 }]);
        expect(state.data.turns.map((one: WorkerTurn) => one.id)).toEqual(['2']);
        write(row('9', { org: 'other' }));
        write(row('3', { object: 'acme/site#8', role: 'developer' }));
        write(row('2', { status: 'ok' }));
        const all = await events(3);
        expect(all.slice(1).map((one) => [one.type, one.data.id, one.data.status])).toEqual([['turn', '3', 'running'], ['turn', '2', 'ok']]);
        abort.abort();
        expect(closed).toBe(1);
        expect(listeners.size).toBe(0);
    });
});
