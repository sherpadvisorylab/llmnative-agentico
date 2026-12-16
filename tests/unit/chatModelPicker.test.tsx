import React, { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, type ChatbotModelOption } from '@llmnative/react';
import { ChatModelPicker, chatModelGroups, type AgenticoEffort } from '../../src';

// CR-065: the menu of the models in the composer of the chat, with the effort of the chat at its foot.
const options: ChatbotModelOption[] = [
    { value: 'h:opus', label: 'Claude Opus' },
    { value: 'a/sonnet', label: 'Sonnet', group: 'Anthropic', groupBadge: { label: 'API', variant: 'info' }, pricing: { input: 3, output: 15, currency: 'USD', source: 'models.dev' } },
    { value: 'a/unknown', label: 'Unknown', group: 'Anthropic', pricing: null },
];

describe('the model picker of the chat (CR-065)', () => {
    it('groups the models of the chat as the composer did: the ungrouped first, badges and prices', () => {
        const groups = chatModelGroups(options, 'no price');
        expect(groups.map((group) => group.id)).toEqual(['', 'Anthropic']);
        expect(groups[1].badge).toEqual({ label: 'API', variant: 'info' });
        expect(groups[1].models.map((model) => model.hint)).toEqual(['$3 / $15', 'no price']);
        expect(groups[0].models[0].hint).toBeUndefined();
    });

    it('sets the effort of the chat from the foot of the menu', async () => {
        let effort: AgenticoEffort | undefined;
        function Host() {
            const [model, setModel] = useState('h:opus');
            const [reasoning, setReasoning] = useState<AgenticoEffort | undefined>(undefined);
            effort = reasoning;
            return <ChatModelPicker models={options} model={model} onModelChange={setModel} reasoning={reasoning} onReasoningChange={setReasoning} placeholder="Pick" />;
        }
        render(<I18nProvider><Host /></I18nProvider>);
        fireEvent.click(screen.getAllByText('Claude Opus')[0]);
        await screen.findAllByRole('menuitem');
        fireEvent.click(screen.getByRole('button', { name: 'High' }));
        expect(effort).toBe('high');
    });

    it('shows nothing without models', () => {
        const { container } = render(<I18nProvider><ChatModelPicker models={[]} model="" onModelChange={() => undefined} reasoning={undefined} onReasoningChange={() => undefined} placeholder="Pick" /></I18nProvider>);
        expect(container.textContent).toBe('');
    });
});
