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
        // The effort at the foot of the menu: "the model's own" is none.
        fireEvent.click(screen.getByRole('button', { name: 'High' }));
        expect(seen.at(-1)).toEqual({ model: 'openai:gpt-5', reasoning: 'high' });
        fireEvent.click(screen.getByRole('button', { name: "The model's own" }));
        expect(seen.at(-1)).toEqual({ model: 'openai:gpt-5' });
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
