import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoBackendError, type AgenticoBackend, type OrganizationPlace } from '../../src';
import { OrganizationModal, type AgenticoPlace } from '../../src/presentation/AgenticoOrganization';

const runner = (id: string, model?: string): AgenticoPlace => ({ id, label: id, icon: 'server', providers: ['Claude Code'], default: model ? { model, label: model } : null, groups: [], read: true });
const place: OrganizationPlace = {
    background: { runnerId: 'r1', default: { model: 'claude-code::opus', effort: 'high' } },
    chat: { where: 'r1', chosen: false, default: { model: 'claude-code::opus', effort: 'high' }, ownDefault: false },
    left: [{ project: 'acme/crm', where: 'r2' }],
};

function open(set: (patch: unknown) => Promise<unknown>) {
    const onClose = vi.fn();
    render(
        <MemoryRouter><I18nProvider>
            <OrganizationModal backend={{ organization: { set } } as unknown as AgenticoBackend} name="Acme" place={place} places={[runner('r1', 'claude-code::opus'), runner('r2', 'claude-code::sonnet'), { ...runner('cloud'), label: 'Cloud', icon: 'cloud' }]} projectName={() => 'CRM'} onOpen={() => undefined} onClose={onClose} />
        </I18nProvider></MemoryRouter>,
    );
    return onClose;
}
const save = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });

describe('CR-074: the window of the organization', () => {
    it('a new runner comes with its own default; the places left are said, and saving confirms them', async () => {
        const set = vi.fn(async () => place);
        const onClose = open(set);
        expect(screen.getByText('CRM: r2')).toBeInTheDocument();
        fireEvent.click(within(screen.getByRole('region', { name: 'Background work' })).getByRole('button', { name: /^r2/ }));
        await save();
        expect(set).toHaveBeenCalledWith({ background: { runnerId: 'r2', default: { model: 'claude-code::sonnet' } }, chat: { where: null, default: null } });
        expect(onClose).toHaveBeenCalledWith(true);
    });

    it('says which workflows to switch off first, and stays open', async () => {
        const onClose = open(async () => { throw new AgenticoBackendError(409, 'workflows-active', { workflows: ['cms/triage', 'cms/nightly'] }); });
        fireEvent.click(within(screen.getByRole('region', { name: 'Background work' })).getByRole('button', { name: /^r2/ }));
        await save();
        expect(screen.getByText(/cms\/triage, cms\/nightly/)).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });
});
