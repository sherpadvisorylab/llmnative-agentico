import React, { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { z } from 'zod';
import { I18nProvider } from '@llmnative/react';
import { moreToLoad, scrollToTop } from './scrollToTop';
import {
    Agentico,
    AgenticoProvider,
    placeEvents,
    imagePreviews,
    registerSubagents,
    useAgentico,
    type AgentExecutorTurn,
    type AgenticoScope,
    type EntityChatSnapshot,
    type SubagentManifest,
    type ThreadEvent,
    type ThreadEventsSource,
} from '../../src';

// CR-019: what happened around a chat, said by the host, among its messages.

type Params = { project: string };
type Turn = AgentExecutorTurn<Params, Params> & { reply: (text: string) => void };

function manifest(turns: Turn[]): SubagentManifest<Params, Params, string> {
    return {
        id: 'design',
        label: 'Design',
        icon: 'bot',
        description: 'Designs.',
        indexPath: '/design',
        destinationIds: [],
        commands: [{ name: 'start', summary: 'Start', inputSchema: z.object({ project: z.string() }), outputSchema: z.object({}), describeOutput: () => 'design' }],
        definition: {
            buildContext: (params) => params,
            buildPrompt: () => { throw new Error('no prompt'); },
            buildFollowUpPrompt: () => { throw new Error('no prompt'); },
            parseResponse: () => { throw new Error('no parsing'); },
            fallback: () => { throw new Error('no fallback'); },
            conversational: true,
            executor: {
                turn: (turn) => new Promise((resolve) => { turns.push({ ...turn, reply: (text) => resolve({ text }) }); }),
            },
        },
        toParams: (input) => ({ project: String(input.project ?? '') }),
        thread: (params) => `project:${String(params.project)}`,
        speaker: () => ({ name: 'Jonny' }),
    };
}

const event = (id: string, at: number, title: string, extra: Partial<ThreadEvent> = {}): ThreadEvent => ({ id, at, author: { name: 'Leo' }, title, ...extra });

const STORE = 'llmnative.agentico.entityChat';

function Opener({ resume, start }: { resume?: EntityChatSnapshot; start?: boolean }) {
    const { startSubagent, resumeEntityChat } = useAgentico();
    useEffect(() => {
        if (resume) resumeEntityChat('design', resume.entityId, resume);
        else if (start) startSubagent('design', { project: 'shop' }, { openingMessage: 'Plan the shop' });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

function renderPanel(source: ThreadEventsSource | null, opener: { resume?: EntityChatSnapshot; start?: boolean }) {
    return render(
        <I18nProvider>
            <AgenticoProvider scope={{ id: 'acme' } as AgenticoScope} threadEvents={source}>
                <Opener {...opener} />
                <Agentico />
            </AgenticoProvider>
        </I18nProvider>,
    );
}

beforeEach(() => { localStorage.clear(); });
afterEach(() => { localStorage.clear(); });

describe('the events of a chat', () => {
    it('are placed before the turn they came before; turns without a time take the one before them', () => {
        const slots = placeEvents([100, undefined, 300], [event('a', 50, 'A'), event('b', 150, 'B'), event('c', 250, 'C'), event('d', 400, 'D')]);
        expect(slots.map((slot) => slot.map((e) => e.id))).toEqual([['a'], [], ['b', 'c'], ['d']]);
        expect(placeEvents([], [event('a', 1, 'A')]).map((slot) => slot.map((e) => e.id))).toEqual([['a']]);
    });

    it('the messages get the time they were born, kept with the chat', async () => {
        const turns: Turn[] = [];
        registerSubagents([{ ...manifest(turns), chatEntityId: () => 'c1' }]);
        const before = Date.now();
        renderPanel(null, { start: true });
        await waitFor(() => expect(turns).toHaveLength(1));
        await act(async () => { turns[0].reply('Hello.'); });
        await screen.findByText('Hello.');
        await waitFor(() => expect(JSON.parse(localStorage.getItem(STORE) ?? '[]')).toHaveLength(1));
        const [saved] = JSON.parse(localStorage.getItem(STORE) ?? '[]') as EntityChatSnapshot[];
        expect(saved.activity.every((entry) => typeof entry.at === 'number' && entry.at >= before)).toBe(true);
    });

    it('are shown among the messages with who did them, read again when the host says so, hidden by the filter', async () => {
        registerSubagents([manifest([])]);
        const saved: EntityChatSnapshot = {
            scopeId: 'acme', subagentId: 'design', entityId: 's1', params: { project: 'shop' }, title: 'Shop', savedAt: 3000, startedAt: 1000,
            history: [],
            activity: [
                { id: 'u1', kind: 'user', label: 'Tu', status: 'done', detail: 'first question', at: 1000 },
                { id: 'a1', kind: 'thinking', label: '', status: 'done', detail: 'first answer', at: 1100 },
                { id: 'u2', kind: 'user', label: 'Tu', status: 'done', detail: 'second question', at: 3000 },
            ],
        };
        localStorage.setItem(STORE, JSON.stringify([saved]));
        let events = [event('e1', 2000, '#291 handed to developer', { body: 'Rewritten with R1–R12.', href: 'https://example.com/291' })];
        let changed = () => {};
        const loads: Array<[string, number, number]> = [];
        const source: ThreadEventsSource = {
            load: (thread, from, to) => { loads.push([thread, from, to]); return events; },
            subscribe: (_thread, onChange) => { changed = onChange; return () => { changed = () => {}; }; },
        };
        renderPanel(source, { resume: saved });
        const card = await screen.findByRole('listitem', { name: 'Leo: #291 handed to developer' });
        expect(loads[0]).toEqual(['project:shop', 1000, Infinity]);
        // Between the first answer and the second question.
        const order = [screen.getByText('first answer'), card, screen.getByText('second question')];
        expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(order[1].compareDocumentPosition(order[2]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        // What it said, opened on a click; where to read it whole.
        expect(screen.queryByText('Rewritten with R1–R12.')).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'More' }));
        expect(await screen.findByText('Rewritten with R1–R12.')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Open' })).toHaveAttribute('href', 'https://example.com/291');

        // A new event: read again when the host says so.
        events = [...events, event('e2', 3500, 'Fra claimed #291', { author: { name: 'Fra' } })];
        act(() => changed());
        expect(await screen.findByRole('listitem', { name: 'Fra: Fra claimed #291' })).toBeInTheDocument();

        // The filter: the conversation only, kept in this browser.
        fireEvent.click(screen.getByRole('button', { name: 'Conversation only' }));
        await waitFor(() => expect(screen.queryByRole('listitem', { name: /Leo:/ })).toBeNull());
        expect(localStorage.getItem('llmnative.agentico.threadEvents')).toBe('off');
        fireEvent.click(screen.getByRole('button', { name: 'Show what the agents did' }));
        expect(await screen.findByRole('listitem', { name: /Leo:/ })).toBeInTheDocument();
    });

    it('a session has those from its start: a new one starts empty, the ones before it are at the end of the session before', async () => {
        registerSubagents([manifest([])]);
        const chat = (entityId: string, startedAt: number, savedAt: number, text: string): EntityChatSnapshot => ({
            scopeId: 'acme', subagentId: 'design', entityId, params: { project: 'shop' }, title: text, savedAt, startedAt,
            history: [], activity: [{ id: `u-${entityId}`, kind: 'user', label: 'Tu', status: 'done', detail: text, at: startedAt }],
        });
        const older = chat('s0', 1000, 1500, 'older question');
        const open = chat('s1', 3000, 3100, 'new question');
        localStorage.setItem(STORE, JSON.stringify([older, open]));
        const loads: Array<[string, number, number]> = [];
        const source: ThreadEventsSource = {
            load: (thread, from, to) => { loads.push([thread, from, to]); return [event('e1', 2000, '#291 handed to developer')].filter((item) => item.at >= from && item.at < to); },
            subscribe: () => () => {},
        };
        renderPanel(source, { resume: open });
        await screen.findByText('new question');
        await waitFor(() => expect(loads).toContainEqual(['project:shop', 3000, Infinity]));
        expect(screen.queryByRole('listitem', { name: /#291/ })).toBeNull();
        // The session before: from its start to the start of the open one, with the event between them at its end.
        await scrollToTop();
        expect(await screen.findByRole('listitem', { name: 'Leo: #291 handed to developer' })).toBeInTheDocument();
        expect(loads).toContainEqual(['project:shop', 1000, 3000]);
    });

    it('CR-067: those of the object a card follows go under the card, its buttons gone, even with the events hidden', async () => {
        registerSubagents([manifest([])]);
        localStorage.setItem('llmnative.agentico.threadEvents', 'off');
        const card = {
            type: 'card', id: 'cr', title: 'Login with SSO', details: '## Summary', actions: [{ id: 'open', label: 'Open the CR', variant: 'primary' }],
            data: { agenticoWorkflowObject: 'acme/shop#13' },
            outcome: { status: 'done', text: 'CR #13 opened', link: { label: '#13', url: 'https://github.com/acme/shop/issues/13' } },
        };
        const saved: EntityChatSnapshot = {
            scopeId: 'acme', subagentId: 'design', entityId: 's1', params: { project: 'shop' }, title: 'Shop', savedAt: 3000, startedAt: 1000,
            history: [],
            activity: [
                { id: 'u1', kind: 'user', label: 'Tu', status: 'done', detail: 'open a CR', at: 1000 },
                { id: 'a1', kind: 'thinking', label: '', status: 'done', at: 1100, parts: [card as never] },
            ],
        };
        localStorage.setItem(STORE, JSON.stringify([saved]));
        const events = [
            event('claim', 2000, 'took it in charge', { author: { name: 'Fra (Developer)' }, object: 'acme/shop#13' }),
            event('done', 2500, 'handed it to Alex · Developed', { author: { name: 'Fra (Developer)' }, object: 'acme/shop#13', completes: 'claim' }),
            event('other', 2600, '#12 closed', { object: 'acme/shop#12' }),
        ];
        renderPanel({ load: () => events }, { resume: saved });
        expect(await screen.findByRole('listitem', { name: 'Fra (Developer): handed it to Alex · Developed' })).toBeInTheDocument();
        expect(screen.queryByRole('listitem', { name: /took it in charge/ })).toBeNull();
        expect(screen.getByText('Waiting for the next agent')).toBeInTheDocument();
        // Hidden: the events of the chat that no card follows.
        expect(screen.queryByRole('listitem', { name: /#12 closed/ })).toBeNull();
        // The title opens the CR; the buttons are gone once used, the outcome stays.
        expect(screen.getByRole('link', { name: 'Login with SSO' })).toHaveAttribute('href', 'https://github.com/acme/shop/issues/13');
        expect(screen.queryByRole('button', { name: 'Open the CR' })).toBeNull();
        expect(screen.getByText('CR #13 opened')).toBeInTheDocument();
    });

    it('without a source the panel has no filter and no events', async () => {
        registerSubagents([manifest([])]);
        const saved: EntityChatSnapshot = {
            scopeId: 'acme', subagentId: 'design', entityId: 's1', params: { project: 'shop' }, title: 'Shop', savedAt: 3000, startedAt: 1000,
            history: [], activity: [{ id: 'u1', kind: 'user', label: 'Tu', status: 'done', detail: 'first question', at: 1000 }],
        };
        localStorage.setItem(STORE, JSON.stringify([saved]));
        renderPanel(null, { resume: saved });
        await screen.findByText('first question');
        expect(screen.queryByRole('button', { name: 'Conversation only' })).toBeNull();
    });

    it('one still going on has a spinner (CR-020)', async () => {
        registerSubagents([manifest([])]);
        const saved: EntityChatSnapshot = {
            scopeId: 'acme', subagentId: 'design', entityId: 's1', params: { project: 'shop' }, title: 'Shop', savedAt: 3000, startedAt: 1000,
            history: [], activity: [{ id: 'u1', kind: 'user', label: 'Tu', status: 'done', detail: 'first question', at: 1000 }],
        };
        localStorage.setItem(STORE, JSON.stringify([saved]));
        renderPanel({ load: () => [event('e1', 2000, 'Fra took #291', { running: true }), event('e2', 1500, '#290 closed')] }, { resume: saved });
        const running = await screen.findByRole('listitem', { name: 'Leo: Fra took #291' });
        expect(running).toHaveAttribute('aria-busy', 'true');
        expect(screen.getByRole('listitem', { name: 'Leo: #290 closed' })).not.toHaveAttribute('aria-busy');
    });
});

describe('the actions of an event (CR-021)', () => {
    it('show the body at once, put a text in the field of the chat, or send it', async () => {
        const turns: Turn[] = [];
        registerSubagents([manifest(turns)]);
        const saved: EntityChatSnapshot = {
            scopeId: 'acme', subagentId: 'design', entityId: 's1', params: { project: 'shop' }, title: 'Shop', savedAt: 3000, startedAt: 1000,
            history: [{ role: 'user', content: 'hello' }, { role: 'assistant', content: 'hi' }],
            activity: [{ id: 'u1', kind: 'user', label: 'Tu', status: 'done', detail: 'hello', at: 1000 }],
        };
        localStorage.setItem(STORE, JSON.stringify([saved]));
        const blocked = event('b1', 2000, '#296 waits for you', {
            open: true, body: 'Which layout do you want?',
            actions: [{ id: 'ask', label: 'Ask Jonny' }, { id: 'answer', label: 'Answer', primary: true }],
        });
        const source: ThreadEventsSource = {
            load: () => [blocked],
            onAction: async (_event, action, chat) => {
                if (action === 'answer') chat.compose('My answers on #296: ');
                else await chat.send('Explain the questions on #296');
            },
        };
        const { container } = renderPanel(source, { resume: saved });
        // Open at once: the questions are in sight.
        expect(await screen.findByText('Which layout do you want?')).toBeInTheDocument();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Answer' })); await new Promise((r) => setTimeout(r, 100)); });
        await waitFor(() => expect((container.querySelector('textarea') as HTMLTextAreaElement).value).toBe('My answers on #296: '));
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Ask Jonny' })); await new Promise((r) => setTimeout(r, 100)); });
        await waitFor(() => expect(turns).toHaveLength(1));
        expect(turns[0].text).toBe('Explain the questions on #296');
        await act(async () => { turns[0].reply('Leo asks which layout.'); });
        expect(await screen.findByText('Leo asks which layout.')).toBeInTheDocument();
    });
});

describe('the images of a message (CR-020)', () => {
    it('stay in sight as previews, opened larger on a click; other files as their names', async () => {
        registerSubagents([manifest([])]);
        const src = 'data:image/jpeg;base64,AAAA';
        const saved: EntityChatSnapshot = {
            scopeId: 'acme', subagentId: 'design', entityId: 's1', params: { project: 'shop' }, title: 'Shop', savedAt: 3000, startedAt: 1000,
            history: [],
            activity: [{
                id: 'u1', kind: 'user', label: 'Tu', status: 'done', detail: 'why did it fail?', at: 1000,
                attachmentNames: ['screen.png', 'log.txt'], attachmentPreviews: [{ name: 'screen.png', src }],
            }],
        };
        localStorage.setItem(STORE, JSON.stringify([saved]));
        renderPanel(null, { resume: saved });
        const image = await screen.findByRole('img', { name: 'screen.png' });
        expect(image).toHaveAttribute('src', src);
        // The image is not repeated as a name; the text file is.
        expect(screen.queryByText('screen.png')).toBeNull();
        expect(screen.getByText('log.txt')).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'screen.png' }));
        await waitFor(() => expect(screen.getAllByRole('img', { name: 'screen.png' })).toHaveLength(2));
    });

    it('a browser that cannot draw them keeps the names only', async () => {
        const previews = await imagePreviews([new File(['x'], 'a.png', { type: 'image/png' }), new File(['y'], 'b.txt', { type: 'text/plain' })]);
        expect(Array.isArray(previews)).toBe(true);
        expect(previews.every((preview) => preview.name === 'a.png')).toBe(true);
    });
});
