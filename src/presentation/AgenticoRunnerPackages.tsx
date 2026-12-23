// CR-075: what is installed on a runner, in its sheet, for whoever administers it: the workflows, the sub agents and the
// tools of every app, with version and state. Those of this app are installed and uninstalled here, with what they need;
// a package uninstalled stays off until it is installed again. What goes along, or what stops it, is said first.
import React, { useEffect, useState } from 'react';
import { Alert, Badge, LoadingButton, ModalYesNo, Table, interpolate } from '@llmnative/react';
import { AgenticoBackendError, type AgenticoBackend } from '../backend/agenticoBackend';
import { reloadChatPackages } from '../domain/chatPackages';
import { installedByText, type RunnerPackageItem, type RunnerPackagesState } from '../domain/runnerInstalled';
import type { PackageKind } from '../domain/runnerPackages';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';

const keyOf = (item: { kind: string; name: string }) => `${item.kind}:${item.name}`;
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
/**
 * The packages named for people, given as ids or with their kind: CR-079, by their name when the sheet knows them
 * (`label`), else by the id.
 */
const namesOf = (value: unknown, label: (name: string) => string = (name) => name) => list(value)
    .map((item) => label(item && typeof item === 'object' ? String((item as { name?: unknown }).name ?? '') : String(item))).join(', ');

/** Who has a package on: the organizations by name, the others by number. */
function usersOf(t: AgenticoDict, details: Record<string, unknown>): string {
    const others = Number(details.others) || 0;
    return [
        ...list(details.organizations).map(String),
        ...(others ? [others === 1 ? t.runnerPackagesOneOther : interpolate(t.runnerPackagesOthers, { count: String(others) })] : []),
    ].join(', ');
}

/** Why a package is not installed or uninstalled, in the words of the person. */
export function packageRefusal(t: AgenticoDict, failure: unknown, label?: (name: string) => string): string {
    if (!(failure instanceof AgenticoBackendError)) return failure instanceof Error ? failure.message : String(failure);
    const { code, details } = failure;
    if (code === 'needed-by') return interpolate(t.runnerPackagesNeededBy, { packages: namesOf(details.packages, label) });
    if (code === 'workflow-active') return interpolate(t.runnerPackagesWorkflowOn, { who: usersOf(t, details) });
    if (code === 'needs-other-app') return interpolate(t.runnerPackagesOtherApp, { packages: namesOf(details.packages, label) });
    if (code === 'refused') return interpolate(t.runnerPackagesRefused, { problems: `${details.package ? `${String(details.package)}: ` : ''}${list(details.problems).map(String).join('; ')}` });
    if (code === 'runner-unreachable') return t.runnerPackagesUnreachable;
    if (code === 'runner-too-old') return t.runnerPackagesTooOld;
    return failure.message;
}

const STATE = {
    ready: { variant: 'success', label: 'runnerPackagesReady' },
    broken: { variant: 'danger', label: 'packagesBroken' },
    outdated: { variant: 'warning', label: 'runnerPackagesOutdated' },
    'not-installed': { variant: 'light', label: 'runnerPackagesNotInstalled' },
} as const;

type Asking = { item: RunnerPackageItem; action: 'install' | 'uninstall'; text: string; used?: string };

/** CR-079: why one cannot be uninstalled now, as the sheet of the runner said it. */
export function blockedText(t: AgenticoDict, blocked: NonNullable<RunnerPackageItem['blocked']>): string {
    if (blocked.on) return interpolate(t.runnerPackagesWorkflowOn, { who: usersOf(t, blocked.on as unknown as Record<string, unknown>) });
    const others = blocked.others ?? 0;
    return interpolate(t.runnerPackagesNeededBy, {
        packages: [...(blocked.neededBy ?? []), ...(others ? [others === 1 ? t.runnerPackagesOtherPackage : interpolate(t.runnerPackagesOtherPackages, { count: String(others) })] : [])].join(', '),
    });
}

export function AgenticoRunnerPackages({ backend, runnerId }: { backend: AgenticoBackend; runnerId: string }) {
    const t = useAgenticoI18n();
    const client = backend.runnerPackages;
    const [state, setState] = useState<RunnerPackagesState | null>(null);
    const [error, setError] = useState<string | null>(null);
    /** Why the last change of a package was refused, on its row. */
    const [refused, setRefused] = useState<{ key: string; text: string } | null>(null);
    const [asking, setAsking] = useState<Asking | null>(null);

    useEffect(() => {
        if (!client) return undefined;
        let live = true;
        setState(null);
        setError(null);
        client.get(runnerId).then((read) => { if (live) setState(read); }, (failure) => { if (live) setError(packageRefusal(t, failure)); });
        return () => { live = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [client, runnerId]);
    if (!client || (!state && !error)) return null;
    // CR-079: a package by its name, when it is in the sheet.
    const label = (name: string) => state?.packages.find((item) => item.name === name)?.label ?? name;

    const change = async (item: RunnerPackageItem, action: 'install' | 'uninstall', confirm = false) => {
        setRefused(null);
        try {
            setState(await client.change(runnerId, action, item, confirm));
            // CR-055: the chat offers what is there now.
            void reloadChatPackages();
        } catch (failure) {
            if (failure instanceof AgenticoBackendError && failure.code === 'needs-confirmation') {
                const used = usersOf(t, failure.details);
                setAsking({
                    item, action,
                    text: interpolate(action === 'install' ? t.runnerPackagesInstallConfirm : t.runnerPackagesUninstallConfirm, { items: namesOf(failure.details[action], label) }),
                    ...(used ? { used: interpolate(t.runnerPackagesInUse, { who: used }) } : {}),
                });
                return;
            }
            setRefused({ key: keyOf(item), text: packageRefusal(t, failure, label) });
        }
    };

    const group = (kind: PackageKind, title: string) => {
        const items = (state?.packages ?? []).filter((item) => item.kind === kind);
        if (!items.length) return null;
        return (
            <div className="flex flex-col gap-1" data-kind={kind}>
                <span className="text-xs font-medium text-muted-foreground">{title}</span>
                <Table
                    columns={[
                        { key: 'package', label: t.packagesColPackage },
                        { key: 'owner', label: t.packagesColApp },
                        { key: 'state', label: t.packagesColState },
                        { key: 'action', label: '' },
                    ]}
                    records={items.map((item) => ({ _key: item.name }))}
                    renderCell={(record, key) => {
                        const item = items.find((one) => one.name === record._key)!;
                        switch (key) {
                            case 'package': return (
                                <div className="min-w-0" data-package={item.name}>
                                    <div className="flex flex-wrap items-center gap-1.5 font-medium">
                                        {item.label}
                                        <span className="text-xs font-normal text-muted-foreground">v{item.version}</span>
                                    </div>
                                    {item.problem && <div className="text-xs text-warning">{item.problem}</div>}
                                    {/* CR-093: a package more apps installed says them, each with its version. */}
                                    {(item.installedBy?.length ?? 0) > 1 && <div className="text-xs text-muted-foreground" data-installed-by>{interpolate(t.packagesInstalledBy, { apps: installedByText(item.installedBy!) })}</div>}
                                    {/* CR-079: why it cannot be uninstalled, before the click. */}
                                    {item.blocked && <div className="text-xs text-muted-foreground" data-blocked>{blockedText(t, item.blocked)}</div>}
                                    {refused?.key === keyOf(item) && <Alert variant="warning">{refused.text}</Alert>}
                                </div>
                            );
                            case 'owner': return item.own ? <Badge variant="light">{t.packagesOwn}</Badge> : <span className="font-mono text-xs">{item.owner}</span>;
                            // CR-079: one not updated says the version the app has.
                            case 'state': return <Badge variant={STATE[item.state].variant}>{item.state === 'outdated' && item.latest ? interpolate(t.packagesLatestBadge, { version: item.latest }) : t[STATE[item.state].label]}</Badge>;
                            case 'action': {
                                if (!item.own) return null;
                                const action = item.state === 'not-installed' ? 'install' : 'uninstall';
                                const blocked = action === 'uninstall' && item.blocked ? blockedText(t, item.blocked) : undefined;
                                return <LoadingButton variant="link" label={action === 'install' ? t.runnerPackagesInstall : t.runnerPackagesUninstall} disabled={Boolean(blocked)} {...(blocked ? { title: blocked } : {})} onClick={() => change(item, action)} />;
                            }
                            default: return null;
                        }
                    }}
                />
            </div>
        );
    };

    return (
        <section className="flex flex-col gap-2 rounded-lg border border-border p-3" data-section="runner-packages">
            <span className="text-sm font-medium text-foreground">{t.runnerPackagesTitle}</span>
            <p className="text-xs text-muted-foreground">{t.runnerPackagesHelp}</p>
            {error && <Alert variant="danger">{error}</Alert>}
            {state && state.reach !== 'ok' && <Alert variant="warning">{state.reach === 'too-old' ? t.runnerPackagesTooOld : t.runnerPackagesUnreachable}</Alert>}
            {group('workflow', t.settingsWorkflows)}
            {group('agent', t.settingsSubagents)}
            {group('tool', t.settingsTools)}
            {asking && (
                <ModalYesNo
                    title={`${asking.action === 'install' ? t.runnerPackagesInstall : t.runnerPackagesUninstall}: ${asking.item.label}`}
                    danger={asking.action === 'uninstall'}
                    // CR-079: the action by its name, and a way back.
                    yesLabel={asking.action === 'install' ? t.runnerPackagesInstall : t.runnerPackagesUninstall}
                    noLabel={t.cancelEdit}
                    onNo={async () => { setAsking(null); return true; }}
                    onClose={() => setAsking(null)}
                    onYes={async () => {
                        await change(asking.item, asking.action, true);
                        setAsking(null);
                        return true;
                    }}
                >
                    <p>{asking.text}</p>
                    {asking.used && <p>{asking.used}</p>}
                </ModalYesNo>
            )}
        </section>
    );
}
