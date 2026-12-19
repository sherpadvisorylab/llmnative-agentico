import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DataProvider, I18nProvider, MockDataProvider } from '@llmnative/react';
import { MemoryRouter } from 'react-router-dom';
import { AgenticoBackendError, type AgenticoBackend, type OrganizationPlace, type RunnerPackageItem, type RunnerPackagesState } from '../../src';
import { OrganizationModal, type AgenticoPlace } from '../../src/presentation/AgenticoOrganization';
import { AgenticoRunnerPackages } from '../../src/presentation/AgenticoRunnerPackages';

// CR-075: the section Installed of the sheet of a runner, and what is missing on a runner chosen for the organization.
afterEach(() => cleanup());

const item = (kind: RunnerPackageItem['kind'], name: string, more: Partial<RunnerPackageItem> = {}): RunnerPackageItem => ({
    kind, name, owner: name.split('/')[0], own: name.startsWith('cms/'), label: name.split('/')[1], description: '', version: '1.0.0', state: 'ready', ...more,
});
const full: RunnerPackagesState = {
    reach: 'ok',
    packages: [item('workflow', 'cms/triage'), item('agent', 'cms/worker'), item('tool', 'cms/board', { state: 'not-installed' }), item('tool', 'crm/lookup', { state: 'broken', problem: 'no manifest' })],
};

function sheet(state: RunnerPackagesState, change = vi.fn()) {
    render(<MemoryRouter><I18nProvider><AgenticoRunnerPackages runnerId="r1" backend={{ runnerPackages: { get: async () => state, change } } as unknown as AgenticoBackend} /></I18nProvider></MemoryRouter>);
    return change;
}
const row = async (name: string) => {
    await waitFor(() => expect(document.querySelector(`[data-package="${name}"]`)).toBeTruthy());
    return document.querySelector(`[data-package="${name}"]`)!.closest('tr')!;
};

describe('CR-075: the packages on a runner', () => {
    it('lists them with version and state; those of other apps have no button', async () => {
        sheet(full);
        expect((await row('cms/triage')).textContent).toContain('v1.0.0');
        expect(within(await row('cms/board')).getByRole('button', { name: 'Install' })).toBeTruthy();
        const other = await row('crm/lookup');
        expect(other.textContent).toContain('no manifest');
        expect(within(other).queryByRole('button')).toBeNull();
    });

    it('says what leaves and who has it on, then uninstalls; a refusal is said on its row', async () => {
        const change = sheet(full, vi.fn(async (_id: string, _action: string, target: { name: string }, confirm?: boolean) => {
            if (target.name === 'cms/worker') throw new AgenticoBackendError(409, 'needed-by', { packages: [{ kind: 'workflow', name: 'cms/triage' }] });
            if (!confirm) throw new AgenticoBackendError(409, 'needs-confirmation', { uninstall: [{ kind: 'workflow', name: 'cms/triage' }, { kind: 'tool', name: 'cms/git' }], organizations: ['acme'], others: 2 });
            return { ...full, packages: full.packages.map((one) => (one.name === 'cms/triage' ? { ...one, state: 'not-installed' as const } : one)) };
        }));
        const click = async (name: string) => {
            const button = within(await row(name)).getByRole('button', { name: 'Uninstall' });
            await act(async () => { fireEvent.click(button); });
        };
        await click('cms/worker');
        // CR-079: by name when the sheet knows it.
        expect((await row('cms/worker')).textContent).toContain('needed by triage');

        await click('cms/triage');
        const dialog = await screen.findByRole('dialog');
        expect(dialog.textContent).toContain('triage, cms/git');
        expect(dialog.textContent).toContain('acme, 2 other organizations');
        // CR-079: the action by its name, and Cancel.
        expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeTruthy();
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Uninstall' })); });
        expect(change).toHaveBeenLastCalledWith('r1', 'uninstall', expect.objectContaining({ name: 'cms/triage' }), true);
        expect((await row('cms/triage')).textContent).toContain('Not installed');
    });

    it('CR-079: one that cannot be uninstalled says why before the click, its button off; Cancel closes the window', async () => {
        const change = sheet({ ...full, packages: [
            item('workflow', 'cms/triage', { blocked: { on: { organizations: ['acme'], others: 1 } } }),
            item('agent', 'cms/worker', { blocked: { neededBy: ['Software delivery'], others: 2 } }),
            item('tool', 'cms/git'),
        ] }, vi.fn(async () => { throw new AgenticoBackendError(409, 'needs-confirmation', { uninstall: [{ kind: 'tool', name: 'cms/git' }] }); }));
        const triage = await row('cms/triage');
        expect(triage.querySelector('[data-blocked]')!.textContent).toBe('Cannot be uninstalled while it is on for: acme, another organization. Switch it off first.');
        expect((within(triage).getByRole('button', { name: 'Uninstall' }) as HTMLButtonElement).disabled).toBe(true);
        const worker = await row('cms/worker');
        expect(worker.querySelector('[data-blocked]')!.textContent).toBe('Cannot be uninstalled: needed by Software delivery, 2 packages of other organizations.');
        expect((within(worker).getByRole('button', { name: 'Uninstall' }) as HTMLButtonElement).disabled).toBe(true);
        await act(async () => { fireEvent.click(within(await row('cms/git')).getByRole('button', { name: 'Uninstall' })); });
        const dialog = await screen.findByRole('dialog');
        expect(dialog.textContent).toContain('These leave the runner: git.');
        await act(async () => { fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' })); });
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
        expect(change).toHaveBeenCalledTimes(1);
    });

    it('a runner that does not answer is said, and nothing can be changed', async () => {
        sheet({ reach: 'unreachable', packages: [] });
        expect(await screen.findByText(/does not answer/)).toBeTruthy();
        expect(screen.queryByRole('button')).toBeNull();
    });
});

describe('CR-075: a runner chosen for the organization', () => {
    const place: OrganizationPlace = { background: { runnerId: 'r1', default: null }, chat: { where: 'r1', chosen: false, default: null, ownDefault: false } };
    const runner = (id: string): AgenticoPlace => ({ id, label: id, icon: 'server', providers: [], default: null, groups: [] });
    const open = async (canInstall: boolean) => {
        const set = vi.fn(async () => place);
        const missing = vi.fn(async () => ({ canInstall, missing: [{ kind: 'workflow' as const, name: 'cms/triage', label: 'Triage', own: true }] }));
        render(
            <MemoryRouter><DataProvider registry={{ default: new MockDataProvider() }} defaultKey="default"><I18nProvider>
                <OrganizationModal backend={{ organization: { set, missing } } as unknown as AgenticoBackend} name="Acme" place={place} places={[runner('r1'), runner('r2')]} projectName={(key) => key} onOpen={() => undefined} onClose={() => undefined} />
            </I18nProvider></DataProvider></MemoryRouter>,
        );
        expect(missing).not.toHaveBeenCalled();
        await act(async () => { fireEvent.click(within(screen.getByRole('region', { name: 'Background work' })).getByRole('button', { name: /^r2/ })); });
        expect(screen.getAllByText(/Triage/)).toHaveLength(1);
        return set;
    };
    const save = () => act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Save' })); });

    it('says what is missing and installs it in the same step, unless it is switched off', async () => {
        const set = await open(true);
        await save();
        expect(set).toHaveBeenLastCalledWith(expect.objectContaining({ install: true }));
        fireEvent.click(screen.getByLabelText('Install what is missing when saving'));
        await save();
        expect(set).toHaveBeenLastCalledWith(expect.not.objectContaining({ install: true }));
    });

    it('who does not administer the runner reads who installs it', async () => {
        const set = await open(false);
        expect(screen.getByText(/Whoever administers the runner/)).toBeTruthy();
        expect(screen.queryByLabelText('Install what is missing when saving')).toBeNull();
        await save();
        expect(set).toHaveBeenLastCalledWith(expect.not.objectContaining({ install: true }));
    });
});
