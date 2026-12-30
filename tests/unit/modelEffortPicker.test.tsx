import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DataProvider, Form, I18nProvider, MockDataProvider, useFormController, type AIConnectionStore } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { ModelEffortPicker, type ModelEffortValue } from '../../src/presentation/ModelEffortPicker';
import { ModelEffortField, ModelEffortFormField, cloudModelGroups, useCloudModelGroups, type ModelEffortGroup } from '../../src';

// CR-042: one menu that picks a model and its effort together (the prototype's `modelPicker`).

function Harness({ initial, seen }: { initial: ModelEffortValue; seen: ModelEffortValue[] }) {
    const [value, setValue] = useState(initial);
    return (
        <ModelEffortPicker
            groups={[
                { id: 'anthropic', label: 'Anthropic', models: [{ value: 'anthropic:sonnet', label: 'Claude Sonnet' }, { value: 'anthropic:opus', label: 'Claude Opus' }] },
                { id: 'openai', label: 'OpenAI', models: [{ value: 'openai:gpt-5', label: 'GPT-5' }] },
            ]}
            value={value}
            onChange={(next) => { seen.push(next); setValue(next); }}
            placeholder="No default"
        />
    );
}

describe('the picker of model and effort', () => {
    it('shows the model by its name with its effort, groups the models by provider, and keeps the effort when the model changes', async () => {
        const seen: ModelEffortValue[] = [];
        render(<I18nProvider><Harness initial={{ model: 'anthropic:sonnet', reasoning: 'medium' }} seen={seen} /></I18nProvider>);
        const trigger = screen.getByRole('button', { name: /Claude Sonnet/ });
        expect(trigger).toHaveTextContent('Medium');
        fireEvent.click(trigger);
        await screen.findAllByRole('menuitem');
        expect(screen.getByText('OpenAI')).toBeInTheDocument();
        fireEvent.click(screen.getByText('GPT-5'));
        expect(seen.at(-1)).toEqual({ model: 'openai:gpt-5', reasoning: 'medium' });
        // CR-105: a model picked closes the menu.
        await waitFor(() => expect(screen.queryByRole('menuitem')).not.toBeInTheDocument());
        fireEvent.click(screen.getByRole('button', { name: /GPT-5/ }));
        await screen.findAllByRole('menuitem');
        // The effort at the foot of the menu, on one line: "Default" is none (the model's own); it keeps the menu open.
        fireEvent.click(screen.getByRole('button', { name: 'High' }));
        expect(seen.at(-1)).toEqual({ model: 'openai:gpt-5', reasoning: 'high' });
        fireEvent.click(screen.getByRole('button', { name: "Default" }));
        expect(seen.at(-1)).toEqual({ model: 'openai:gpt-5' });
        expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0);
    });

    it('groups by where the models run (a runner, the Cloud) and hides a provider with no model', async () => {
        const where = { id: 'r1', label: 'Runner · runner-a', icon: 'server' };
        render(<I18nProvider><ModelEffortPicker
            groups={[
                { id: 'claude-code', label: 'Claude Code', where, models: [{ value: 'claude-code::sonnet', label: 'Claude Sonnet' }] },
                { id: 'opencode', label: 'OpenCode', where, models: [] },
                { id: 'anthropic', label: 'Anthropic', where: { id: 'cloud', label: 'Cloud', icon: 'cloud' }, models: [{ value: 'anthropic:opus', label: 'Claude Opus' }] },
            ]}
            value={{}}
            onChange={() => undefined}
            placeholder="No default"
        /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: /No default/ }));
        await screen.findAllByRole('menuitem');
        const runner = screen.getByRole('group', { name: 'Runner · runner-a' });
        expect(runner).toHaveTextContent('Claude Code');
        expect(runner).toHaveTextContent('Claude Sonnet');
        expect(screen.queryByText('OpenCode')).not.toBeInTheDocument();
        expect(screen.getByRole('group', { name: 'Cloud' })).toHaveTextContent('Claude Opus');
    });

    it('a row that says why a group has no model is never picked and keeps the menu open (CR-105)', async () => {
        const seen: ModelEffortValue[] = [];
        render(<I18nProvider><ModelEffortPicker
            groups={[{ id: 'opencode', label: 'OpenCode', models: [{ value: 'opencode::none', label: 'Models not read', unavailable: true }, { value: 'opencode::a', label: 'Model A' }] }]}
            value={{}}
            onChange={(next) => { seen.push(next); }}
            placeholder="No default"
        /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: /No default/ }));
        await screen.findAllByRole('menuitem');
        fireEvent.click(screen.getByText('Models not read'));
        await act(async () => undefined);
        expect(seen).toEqual([]);
        expect(screen.getByText('Model A')).toBeInTheDocument();
    });

    it('without a model it says so; a model no longer offered stays a choice', async () => {
        const { unmount } = render(<I18nProvider><Harness initial={{}} seen={[]} /></I18nProvider>);
        expect(screen.getByRole('button', { name: /No default/ })).toBeInTheDocument();
        unmount();
        render(<I18nProvider><Harness initial={{ model: 'mistral:large' }} seen={[]} /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: /mistral:large/ }));
        await screen.findAllByRole('menuitem');
        expect(screen.getByText('Chosen before')).toBeInTheDocument();
    });
});

// CR-065: the picker exported for the apps.
const GROUPS: ModelEffortGroup[] = [
    { id: 'anthropic', label: 'Anthropic', where: { id: 'cloud', label: 'Cloud', icon: 'cloud' }, models: [{ value: 'anthropic/claude-sonnet', label: 'Claude Sonnet' }] },
    { id: 'openai', label: 'OpenAI', where: { id: 'cloud', label: 'Cloud', icon: 'cloud' }, models: [{ value: 'openai/gpt-5', label: 'GPT-5' }] },
];

/** An app's form with the picker as a required field (the pattern of the README). */
function DesignForm({ sent }: { sent: Array<Record<string, unknown>> }) {
    const form = useFormController();
    const [model, setModel] = useState<string | undefined>(undefined);
    const [error, setError] = useState<string | undefined>(undefined);
    return (
        <>
            <Form controller={form} appearance="empty" onSubmit={({ record }) => {
                if (!model) { setError('Choose a model'); return false; }
                sent.push({ ...record, model });
                return undefined;
            }}>
                <ModelEffortField label="Model" required groups={GROUPS} value={model ? { model } : {}} onChange={(next) => { setModel(next.model); setError(undefined); }} placeholder="Choose" effort={false} {...(error ? { error } : {})} feedback="Where it runs" />
            </Form>
            <button type="button" onClick={() => { void form.save(); }}>Start</button>
        </>
    );
}

describe('the picker for the apps (CR-065)', () => {
    it('with effort={false} shows no effort, in the menu nor in the pill, and picks the model alone', async () => {
        const seen: ModelEffortValue[] = [];
        render(<I18nProvider><ModelEffortPicker groups={GROUPS} value={{ model: 'anthropic/claude-sonnet', reasoning: 'high' }} onChange={(next) => seen.push(next)} placeholder="Choose" effort={false} /></I18nProvider>);
        const trigger = screen.getByRole('button', { name: /Claude Sonnet/ });
        expect(trigger).not.toHaveTextContent('High');
        fireEvent.click(trigger);
        await screen.findAllByRole('menuitem');
        expect(screen.queryByRole('group', { name: 'Effort' })).not.toBeInTheDocument();
        expect(screen.getByRole('group', { name: 'Cloud' })).toHaveTextContent('OpenAI');
        fireEvent.click(screen.getByText('GPT-5'));
        expect(seen.at(-1)).toEqual({ model: 'openai/gpt-5' });
    });

    it('in a form: labelled, the chosen value reaches the form, a required field left empty shows its error', async () => {
        const sent: Array<Record<string, unknown>> = [];
        render(<MemoryRouter><DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default"><I18nProvider><DesignForm sent={sent} /></I18nProvider></DataProvider></MemoryRouter>);
        const trigger = screen.getByLabelText(/Model/);
        expect(trigger.tagName).toBe('BUTTON');
        expect(screen.getByText('Where it runs')).toBeInTheDocument();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start' })); });
        expect(sent).toEqual([]);
        expect(screen.getByRole('alert')).toHaveTextContent('Choose a model');
        expect(trigger).toHaveAttribute('aria-invalid', 'true');
        fireEvent.click(trigger);
        await screen.findAllByRole('menuitem');
        fireEvent.click(screen.getByText('GPT-5'));
        expect(screen.queryByText('Choose a model')).not.toBeInTheDocument();
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Start' })); });
        await waitFor(() => expect(sent).toEqual([{ model: 'openai/gpt-5' }]));
    });

    it('builds the groups of the Cloud from the connections: one per provider in order, the app\'s values, none without models', async () => {
        const store = {
            load: async () => ({ providers: [{ id: 'gemini' }, { id: 'anthropic' }, { id: 'groq' }] }),
            models: async (provider: string) => (provider === 'gemini' ? [{ id: 'gemini:gemini-2.5-pro', label: 'gemini:Gemini 2.5 Pro' }] : provider === 'anthropic' ? [{ id: 'claude-sonnet-4-5' }] : []),
        } as unknown as AIConnectionStore;
        const where = { id: 'cloud', label: 'Cloud', icon: 'cloud' };
        const groups = await cloudModelGroups(store, { where, modelValue: (provider, model) => `${provider === 'gemini' ? 'google' : provider}/${model}` });
        expect(groups.map((group) => group.id)).toEqual(['gemini', 'anthropic']);
        expect(groups[0]).toMatchObject({ label: expect.any(String), where, models: [{ value: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro' }] });
        expect(groups[1]!.models).toEqual([{ value: 'anthropic/claude-sonnet-4-5', label: 'claude-sonnet-4-5' }]);

        function Groups() {
            const read = useCloudModelGroups(store);
            return <span>{read === null ? 'loading' : read.map((group) => `${group.where?.label}:${group.models[0]!.value}`).join(' ')}</span>;
        }
        render(<I18nProvider><Groups /></I18nProvider>);
        expect(await screen.findByText('Cloud:gemini/gemini-2.5-pro Cloud:anthropic/claude-sonnet-4-5')).toBeInTheDocument();
    });
});

describe('the search of the model picker', () => {
    const many: ModelEffortGroup[] = [
        { id: 'anthropic', label: 'Anthropic', models: ['Claude Sonnet', 'Claude Opus', 'Claude Haiku', 'Claude Fable'].map((name) => ({ value: `anthropic/${name.toLowerCase().replace(' ', '-')}`, label: name })) },
        { id: 'openai', label: 'OpenAI', models: ['GPT-5', 'GPT-5 mini', 'GPT-5 nano'].map((name) => ({ value: `openai/${name.toLowerCase().replace(/ /g, '-')}`, label: name })) },
        { id: 'mistral', label: 'Mistral', models: [{ value: 'mistral/large', label: 'Mistral Large' }, { value: 'mistral/small', label: 'Mistral Small' }] },
    ];

    it('appears with many models, filters by model or provider, hides the groups left empty, Enter picks the first', async () => {
        const seen: ModelEffortValue[] = [];
        render(<I18nProvider><ModelEffortPicker groups={many} value={{}} onChange={(next) => seen.push(next)} placeholder="Choose" effort={false} /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: /Choose/ }));
        await screen.findAllByRole('menuitem');
        const search = screen.getByRole('textbox', { name: 'Search a model' });
        fireEvent.change(search, { target: { value: 'gpt' } });
        await waitFor(() => expect(screen.queryByText('Claude Opus')).not.toBeInTheDocument());
        expect(screen.getByText('GPT-5 mini')).toBeInTheDocument();
        expect(screen.queryByText('Anthropic')).not.toBeInTheDocument();
        // A provider by its name: all its models.
        fireEvent.change(search, { target: { value: 'mistral' } });
        await waitFor(() => expect(screen.queryByText('GPT-5')).not.toBeInTheDocument());
        expect(screen.getByText('Mistral Small')).toBeInTheDocument();
        fireEvent.change(search, { target: { value: 'nothing like it' } });
        expect(await screen.findByText('No model matches.')).toBeInTheDocument();
        fireEvent.change(search, { target: { value: 'opus' } });
        await screen.findByText('Claude Opus');
        fireEvent.keyDown(search, { key: 'Enter' });
        expect(seen.at(-1)).toEqual({ model: 'anthropic/claude-opus' });
    });

    it('is not there with few models, unless asked', async () => {
        const { unmount } = render(<I18nProvider><ModelEffortPicker groups={GROUPS} value={{}} onChange={() => undefined} placeholder="Choose" /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: /Choose/ }));
        expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
        unmount();
        render(<I18nProvider><ModelEffortPicker groups={GROUPS} value={{}} onChange={() => undefined} placeholder="Choose" searchable /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: /Choose/ }));
        await screen.findAllByRole('menuitem');
        expect(screen.getByRole('textbox')).toBeInTheDocument();
    });
});

describe('more models in order, and the field of a form', () => {
    it('adds at the end, takes away, keeps the effort, and stops at max', async () => {
        function Many({ seen, max }: { seen: ModelEffortValue[]; max?: number }) {
            const [value, setValue] = useState<ModelEffortValue>({ models: ['openai/gpt-5'], reasoning: 'high' });
            return <ModelEffortPicker groups={GROUPS} value={value} onChange={(next) => { seen.push(next); setValue(next); }} placeholder="Choose" multiple block effortDefault="As its skill" {...(max ? { max } : {})} />;
        }
        const seen: ModelEffortValue[] = [];
        const { unmount } = render(<I18nProvider><Many seen={seen} /></I18nProvider>);
        // The chips in order, the trigger adds.
        expect(screen.getByRole('button', { name: 'Remove GPT-5' })).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: /Add a model/ }));
        await screen.findAllByRole('menuitem');
        fireEvent.click(screen.getByText('Claude Sonnet'));
        expect(seen.at(-1)).toEqual({ models: ['openai/gpt-5', 'anthropic/claude-sonnet'], reasoning: 'high' });
        // The menu stays open: a second click on a chosen model takes it away.
        fireEvent.click(screen.getAllByText('GPT-5').at(-1)!);
        expect(seen.at(-1)).toEqual({ models: ['anthropic/claude-sonnet'], reasoning: 'high' });
        fireEvent.click(screen.getByRole('button', { name: 'As its skill' }));
        expect(seen.at(-1)).toEqual({ models: ['anthropic/claude-sonnet'] });
        fireEvent.click(screen.getByRole('button', { name: 'Remove Claude Sonnet' }));
        expect(seen.at(-1)).toEqual({ models: [] });
        unmount();
        const capped: ModelEffortValue[] = [];
        render(<I18nProvider><Many seen={capped} max={1} /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: /Add a model/ }));
        await screen.findAllByRole('menuitem');
        // At max the others cannot be chosen: a chosen one is taken away first.
        fireEvent.click(screen.getByText('Claude Sonnet'));
        expect(capped).toEqual([]);
    });

    it('in the framework Form: the models and the effort reach the record', async () => {
        const sent: Array<Record<string, unknown>> = [];
        function Agent() {
            const form = useFormController();
            return (
                <>
                    <Form controller={form} appearance="empty" defaultValues={{ models: ['openai/gpt-5'], reasoning: '' }} onSubmit={({ record }) => { sent.push(record ?? {}); }}>
                        <ModelEffortFormField name="models" effortName="reasoning" multiple label="Models" groups={GROUPS} placeholder="As its skill" />
                    </Form>
                    <button type="button" onClick={() => { void form.save(); }}>Send</button>
                </>
            );
        }
        render(<MemoryRouter><DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default"><I18nProvider><Agent /></I18nProvider></DataProvider></MemoryRouter>);
        expect(screen.getByRole('button', { name: 'Remove GPT-5' })).toBeInTheDocument();
        fireEvent.click(screen.getByLabelText(/Models/));
        await screen.findAllByRole('menuitem');
        fireEvent.click(screen.getByText('Claude Sonnet'));
        fireEvent.click(screen.getByRole('button', { name: 'Max' }));
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
        await waitFor(() => expect(sent.at(-1)).toMatchObject({ models: ['openai/gpt-5', 'anthropic/claude-sonnet'], reasoning: 'max' }));
    });
});

describe('the field of a form validated by the form (CR-169)', () => {
    it('required and empty: the form is not sent and the field says why; chosen, it is sent', async () => {
        const sent: Array<Record<string, unknown>> = [];
        function Required() {
            const form = useFormController();
            return (
                <>
                    <Form controller={form} appearance="empty" defaultValues={{ model: '' }} onSubmit={({ record }) => { sent.push(record ?? {}); }}>
                        <ModelEffortFormField name="model" required label="Model" groups={GROUPS} placeholder="Choose" />
                    </Form>
                    <button type="button" onClick={() => { void form.save(); }}>Send</button>
                </>
            );
        }
        render(<MemoryRouter><DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default"><I18nProvider><Required /></I18nProvider></DataProvider></MemoryRouter>);
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
        expect(await screen.findByRole('alert')).toBeInTheDocument();
        expect(screen.getByLabelText(/Model/)).toHaveAttribute('aria-invalid', 'true');
        expect(sent).toEqual([]);
        fireEvent.click(screen.getByLabelText(/Model/));
        fireEvent.click(await screen.findByText('GPT-5'));
        await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
        await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send' })); });
        await waitFor(() => expect(sent).toEqual([{ model: 'openai/gpt-5' }]));
    });
});
