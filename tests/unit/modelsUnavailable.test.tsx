import React from 'react';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { I18nProvider, type ChatbotModelOption } from '@llmnative/react';
import type { RunnerModels } from '@llmnative/runner/client';
import { ModelEffortPicker, chatModelGroups, type ModelEffortValue } from '../../src';
import { harnessModels, unavailableModels } from '../../src/backend/runnerHarness';

// CR-102: a subscription whose models the runner could not read from its provider (runner 2.29) is said in the menu.
const read: RunnerModels = {
    providers: [
        { id: 'claude-code', kind: 'subscription', models: [], accounts: 1, available: 1, yours: 1, tenant: 0, error: 'models-unavailable' },
        { id: 'opencode-go', kind: 'subscription', models: ['kimi-k3'], accounts: 1, available: 1, yours: 0, tenant: 1 },
        // Not the person's: nothing to say.
        { id: 'opencode', kind: 'subscription', models: [], accounts: 0, available: 0, yours: 0, tenant: 0, error: 'models-unavailable' },
    ],
};
const texts = { group: (provider: string) => `${provider} · yours`, modelsUnavailable: 'Models not read' };

describe('the models a provider did not give (CR-102)', () => {
    it('names the subscriptions of the person whose models were not read, and offers no model for them', () => {
        expect(unavailableModels(read, texts)).toEqual([{ group: 'Claude Code · yours', label: 'Models not read' }]);
        expect(harnessModels(read, texts).map((model) => model.value)).toEqual(['runner:opencode-go/kimi-k3']);
    });

    it('a row in the group of the provider, its badge an error; another group as it was', () => {
        const options: ChatbotModelOption[] = [{ value: 'runner:opencode-go/kimi-k3', label: 'kimi-k3', group: 'OpenCode Go · yours' }];
        const groups = chatModelGroups(options, 'no price', unavailableModels(read, texts), 'Error');
        expect(groups.map((group) => [group.id, group.badge?.label, group.models.map((model) => [model.label, model.unavailable ?? false])])).toEqual([
            ['OpenCode Go · yours', undefined, [['kimi-k3', false]]],
            ['Claude Code · yours', 'Error', [['Models not read', true]]],
        ]);
    });

    it('the row cannot be picked', async () => {
        const changes: ModelEffortValue[] = [];
        render(
            <I18nProvider>
                <ModelEffortPicker
                    groups={[{ id: 'cc', label: 'Claude Code', badge: { label: 'Error', variant: 'danger' }, models: [{ value: '__unavailable:cc', label: 'Models not read', unavailable: true }, { value: 'runner:x/y', label: 'Y' }] }]}
                    value={{}}
                    onChange={(next) => changes.push(next)}
                    placeholder="Pick"
                    effort={false}
                />
            </I18nProvider>,
        );
        fireEvent.click(screen.getByText('Pick'));
        const rows = await screen.findAllByRole('menuitem');
        fireEvent.click(rows[0]!);
        expect(changes).toEqual([]);
        fireEvent.click(rows[1]!);
        expect(changes).toEqual([{ model: 'runner:x/y' }]);
    });
});
