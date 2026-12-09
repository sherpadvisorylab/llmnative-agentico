import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import { ModelEffortPicker, type ModelEffortValue } from '../../src/presentation/ModelEffortPicker';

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
    it('shows the model by its name with its effort, groups the models by provider, and keeps the effort when the model changes', () => {
        const seen: ModelEffortValue[] = [];
        render(<I18nProvider><Harness initial={{ model: 'anthropic:sonnet', reasoning: 'medium' }} seen={seen} /></I18nProvider>);
        const trigger = screen.getByRole('button', { name: /Claude Sonnet/ });
        expect(trigger).toHaveTextContent('Medium');
        fireEvent.click(trigger);
        expect(screen.getByText('OpenAI')).toBeInTheDocument();
        fireEvent.click(screen.getByText('GPT-5'));
        expect(seen.at(-1)).toEqual({ model: 'openai:gpt-5', reasoning: 'medium' });
        // The effort at the foot of the menu, on one line: "Default" is none (the model's own).
        fireEvent.click(screen.getByRole('button', { name: 'High' }));
        expect(seen.at(-1)).toEqual({ model: 'openai:gpt-5', reasoning: 'high' });
        fireEvent.click(screen.getByRole('button', { name: "Default" }));
        expect(seen.at(-1)).toEqual({ model: 'openai:gpt-5' });
    });

    it('groups by where the models run (a runner, the Cloud) and hides a provider with no model', () => {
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
        const runner = screen.getByRole('group', { name: 'Runner · runner-a' });
        expect(runner).toHaveTextContent('Claude Code');
        expect(runner).toHaveTextContent('Claude Sonnet');
        expect(screen.queryByText('OpenCode')).not.toBeInTheDocument();
        expect(screen.getByRole('group', { name: 'Cloud' })).toHaveTextContent('Claude Opus');
    });

    it('without a model it says so; a model no longer offered stays a choice', () => {
        const { unmount } = render(<I18nProvider><Harness initial={{}} seen={[]} /></I18nProvider>);
        expect(screen.getByRole('button', { name: /No default/ })).toBeInTheDocument();
        unmount();
        render(<I18nProvider><Harness initial={{ model: 'mistral:large' }} seen={[]} /></I18nProvider>);
        fireEvent.click(screen.getByRole('button', { name: /mistral:large/ }));
        expect(screen.getByText('Chosen before')).toBeInTheDocument();
    });
});
