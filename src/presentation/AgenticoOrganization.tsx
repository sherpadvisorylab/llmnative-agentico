// CR-074: where an organization works, in the page Projects — the summary on its card (the runner of the background work
// and where its chats go, each with its default) and the window that changes them. A runner is chosen here for every
// project; the Cloud only for the chats.
import React, { useEffect, useState } from 'react';
import { ActionButton, Alert, Badge, Form, Icon, LoadingButton, Modal, Switch, interpolate } from '@llmnative/react';
import { AgenticoBackendError, type AgenticoBackend } from '../backend/agenticoBackend';
import type { OrganizationPlace, PlaceDefault } from '../domain/organizationPlace';
import { DEFAULT_EFFORT } from '../domain/projectModels';
import { CLOUD_PLACE } from '../domain/projectSettings';
import type { MissingPackages } from '../domain/runnerInstalled';
import { useAgenticoI18n } from '../i18n';
import { reasonOf } from './activityFormat';
import { packageRefusal } from './AgenticoRunnerPackages';
import { useDirty } from './saveState';
import { ModelEffortPicker, cloudModelName, useEffortLabel, type ModelEffortGroup, type ModelEffortValue } from './ModelEffortPicker';

/** Where an organization may work: a runner of its own, or the Cloud. */
export type AgenticoPlace = {
    id: string;
    label: string;
    icon: 'server' | 'cloud';
    /** The providers there (with an account the organization may use). */
    providers: string[];
    /** Its default model and effort, with the name of the model. */
    default: (ModelEffortValue & { label?: string }) | null;
    /** The models there, for the chat. */
    groups: ModelEffortGroup[];
    /** #45: a runner that answered (its default is known, so a missing one is said). */
    read?: boolean;
};

/** The name of a model, wherever it runs (`<provider>::<model>` on a runner). */
export const placeModelName = (model: string) => (model.includes('::') ? model.slice(model.indexOf('::') + 2) : cloudModelName(model));
const valueOf = (given: PlaceDefault | null | undefined): ModelEffortValue => ({ ...(given?.model ? { model: given.model } : {}), ...(given?.effort ? { reasoning: given.effort } : {}) });
const defaultOf = (value: ModelEffortValue): PlaceDefault | null => (value.model || value.reasoning ? { ...(value.model ? { model: value.model } : {}), ...(value.reasoning ? { effort: value.reasoning } : {}) } : null);
const sameValue = (one: ModelEffortValue, other: ModelEffortValue) => one.model === other.model && one.reasoning === other.reasoning;

/** The two places on the card of the organization. */
export function OrganizationSummary({ place, places }: { place: OrganizationPlace; places: Record<string, AgenticoPlace> }) {
    const t = useAgenticoI18n();
    const effortLabel = useEffortLabel();
    const line = (id: 'background' | 'chat', title: string, where: string | undefined, given: PlaceDefault | null, note?: string) => {
        const at = where ? places[where] : undefined;
        return (
            <div className="flex min-w-0 flex-1 flex-col gap-0.5" data-place={id}>
                <span className="text-xs text-muted-foreground">{title}</span>
                {where
                    ? <span className="flex items-center gap-1.5 text-sm"><Icon name={at?.icon ?? 'server'} size={14} className="text-primary" />{at?.label ?? '…'}{note && <span className="text-xs text-muted-foreground">{note}</span>}</span>
                    : <span className="flex items-center gap-1.5 text-sm text-warning"><Icon name="circle-alert" size={14} />{t.projectsWhereNone}</span>}
                {where && <span className="text-xs text-muted-foreground">{given?.model ? interpolate(t.projectsDefaultLine, { model: placeModelName(given.model), effort: effortLabel(given.effort ?? DEFAULT_EFFORT) }) : t.connDefaultNone}</span>}
            </div>
        );
    };
    return (
        <div className="flex flex-wrap gap-4">
            {line('background', t.organizationBackground, place.background.runnerId, place.background.default)}
            {line('chat', t.organizationChat, place.chat.where, place.chat.default, place.chat.chosen ? undefined : t.organizationSame)}
        </div>
    );
}

type MissingRead = MissingPackages | { error: unknown };
/** CR-075: what the organization uses that a runner just chosen does not have (undefined: not asked, or not read yet). */
function useMissing(backend: AgenticoBackend, runnerId: string, use: 'background' | 'chat', chosen: boolean): MissingRead | undefined {
    const [read, setRead] = useState<{ runnerId: string; answer: MissingRead } | null>(null);
    useEffect(() => {
        const client = backend.organization;
        if (!chosen || !runnerId || runnerId === CLOUD_PLACE || !client?.missing) return undefined;
        let live = true;
        client.missing(runnerId, use).then((answer) => { if (live) setRead({ runnerId, answer }); }, (error: unknown) => { if (live) setRead({ runnerId, answer: { error } }); });
        return () => { live = false; };
    }, [backend, runnerId, use, chosen]);
    return chosen && read?.runnerId === runnerId ? read.answer : undefined;
}
/** Those of the app, the only ones installed from here. */
const ownMissing = (read: MissingRead | undefined) => (read && 'missing' in read ? read.missing.filter((item) => item.own) : []);

/** The window of the organization: the two places and their defaults, saved together. */
export function OrganizationModal({ backend, name, place, places, projectName, onOpen, onClose }: {
    backend: AgenticoBackend;
    name: string;
    place: OrganizationPlace;
    /** The runners the organization may use, then the Cloud. */
    places: AgenticoPlace[];
    projectName: (key: string) => string;
    /** The window opened: the models of the Cloud are read. */
    onOpen: () => void;
    onClose: (saved: boolean) => void;
}) {
    const t = useAgenticoI18n();
    const effortLabel = useEffortLabel();
    const [runner, setRunner] = useState(place.background.runnerId ?? '');
    /** Empty: where the background work is. */
    const [chat, setChat] = useState(place.chat.chosen ? place.chat.where ?? '' : '');
    const [background, setBackground] = useState<ModelEffortValue>(valueOf(place.background.default));
    const [chats, setChats] = useState<ModelEffortValue>(place.chat.ownDefault ? valueOf(place.chat.default) : {});
    const [error, setError] = useState<string | null>(null);
    const dirty = useDirty({ runner, chat, background, chats });
    // Read once, when the window opens.
    useEffect(() => { onOpen(); }, []);
    const find = (id: string) => places.find((item) => item.id === id);
    const runners = places.filter((item) => item.id !== CLOUD_PLACE);
    const at = find(runner);
    const chatAt = find(chat || runner);
    /** What the chats start with when nothing is chosen for them. */
    const chatFallback: ModelEffortValue = (chat || runner) === runner ? background : chatAt?.default ?? {};

    // CR-075: on a runner just chosen, what is missing there, installed with the choice when the person may.
    const chatTarget = chat || runner;
    const missingBackground = useMissing(backend, runner, 'background', runner !== (place.background.runnerId ?? ''));
    const missingChat = useMissing(backend, chatTarget, 'chat', chatTarget !== (place.chat.where ?? ''));
    const [install, setInstall] = useState(true);
    const toInstall = [missingBackground, missingChat].filter((read) => ownMissing(read).length);
    const installable = toInstall.length > 0 && toInstall.every((read) => read && 'canInstall' in read && read.canInstall);

    const pickRunner = (id: string) => {
        if (id === runner) return;
        setRunner(id);
        // The default is of the runner: the one the organization has there already.
        const there = id === place.background.runnerId ? valueOf(place.background.default) : find(id)?.default;
        setBackground({ ...(there?.model ? { model: there.model } : {}), ...(there?.reasoning ? { reasoning: there.reasoning } : {}) });
        if (!chat) setChats({});
    };
    const pickChat = (id: string) => {
        if (id === chat) return;
        setChat(id);
        setChats({});
    };

    const save = async () => {
        setError(null);
        const moved = runner !== (place.background.runnerId ?? '');
        try {
            await backend.organization!.set({
                background: {
                    ...(moved ? { runnerId: runner } : {}),
                    ...(runner && (moved || !sameValue(background, valueOf(place.background.default))) ? { default: background.model ? defaultOf(background) : null } : {}),
                },
                chat: { where: chat || null, default: defaultOf(chats) },
                ...(install && installable ? { install: true } : {}),
            });
            onClose(true);
        } catch (failure) {
            if (failure instanceof AgenticoBackendError && failure.code === 'workflows-active') {
                const names = Array.isArray(failure.details.workflows) ? failure.details.workflows.map(String) : [];
                setError(interpolate(t.organizationWorkflowsOn, { workflows: names.join(', ') }));
            } else if (failure instanceof AgenticoBackendError && ['needs-other-app', 'refused', 'runner-unreachable', 'runner-too-old'].includes(failure.code)) setError(packageRefusal(t, failure));
            else setError(interpolate(t.activityActionError, { error: reasonOf(failure) }));
        }
    };

    const missingNote = (read: MissingRead | undefined) => {
        if (!read) return null;
        if ('error' in read) return <Alert variant="warning">{packageRefusal(t, read.error)}</Alert>;
        const own = ownMissing(read).map((item) => item.label);
        const others = read.missing.filter((item) => !item.own).map((item) => item.name);
        if (!own.length && !others.length) return null;
        return (
            <Alert variant="warning">
                <div className="flex flex-col gap-1" data-missing>
                    {own.length > 0 && <span>{interpolate(t.organizationMissing, { packages: own.join(', ') })}{!read.canInstall && ` ${t.organizationMissingAsk}`}</span>}
                    {others.length > 0 && <span>{interpolate(t.organizationMissingOthers, { packages: others.join(', ') })}</span>}
                </div>
            </Alert>
        );
    };

    const tile = (item: { id: string; label: string; icon: string; providers?: string[]; help?: string }, on: boolean, current: boolean, pick: () => void) => (
        <button
            key={item.id || 'same'}
            type="button"
            aria-pressed={on}
            onClick={pick}
            className={`flex flex-col gap-1 rounded-lg border p-3 text-left ${on ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border bg-card hover:bg-muted/40'}`}
        >
            <span className="flex items-center gap-1.5 text-sm font-semibold">
                <Icon name={item.icon} size={16} className="text-primary" />
                <span className="truncate">{item.label}</span>
                {current && <span className="ml-auto text-xs font-normal text-muted-foreground">{t.projectsCurrent}</span>}
            </span>
            <span className="text-xs text-muted-foreground">{item.help ?? (item.providers?.join(' · ') || t.projectsNoProviders)}</span>
        </button>
    );
    const picker = (value: ModelEffortValue, groups: ModelEffortGroup[], onChange: (next: ModelEffortValue) => void, fallback: ModelEffortValue) => {
        const effort = value.reasoning ?? fallback.reasoning ?? DEFAULT_EFFORT;
        return (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2">
                <span className="text-sm">{t.organizationDefault}</span>
                <span className="flex items-center gap-1.5">
                    <ModelEffortPicker
                        groups={groups}
                        value={value}
                        onChange={onChange}
                        placeholder={fallback.model ? `${placeModelName(fallback.model)} · ${effortLabel(effort)}` : t.connDefaultNone}
                        effortResolved={effort}
                        ariaLabel={t.organizationDefault}
                        position="end"
                        labelOf={placeModelName}
                    />
                    {(value.model || value.reasoning) && <ActionButton variant="link" icon="rotate-ccw" ariaLabel={t.projectsUseDefault} title={t.projectsUseDefault} onClick={() => onChange({})} />}
                </span>
            </div>
        );
    };

    return (
        <Modal
            title={name}
            header={<span className="text-sm text-muted-foreground">{t.organizationTitle}</span>}
            position="right"
            size="xl"
            onClose={() => onClose(false)}
            footer={(
                <>
                    <LoadingButton variant="primary" label={t.settingsSave} disabled={!dirty && !place.left?.length} onClick={save} />
                    <ActionButton variant="link" label={t.cancelEdit} onClick={() => onClose(false)} />
                </>
            )}
        >
            <div className="flex flex-col gap-6">
                {error && <Alert variant="danger">{error}</Alert>}
                {place.left && place.left.length > 0 && (
                    <Alert variant="warning">
                        <div className="flex flex-col gap-1">
                            <span>{t.organizationLeft}</span>
                            <span className="flex flex-wrap gap-1.5">{place.left.map((item) => <Badge key={item.project} variant="light">{`${projectName(item.project)}: ${find(item.where)?.label ?? item.where}`}</Badge>)}</span>
                        </div>
                    </Alert>
                )}
                <section className="flex flex-col gap-2" aria-label={t.organizationBackground}>
                    <span className="flex items-center gap-1.5 text-sm font-medium"><Icon name="server" size={16} className="text-primary" />{t.organizationBackground}</span>
                    <p className="text-xs text-muted-foreground">{t.organizationBackgroundHelp}</p>
                    {!runners.length && <Alert variant="warning">{t.connNoRunner}</Alert>}
                    <div className="grid gap-2 sm:grid-cols-3">
                        {runners.map((item) => tile(item, item.id === runner, item.id === place.background.runnerId, () => pickRunner(item.id)))}
                    </div>
                    {missingNote(missingBackground)}
                    {runner && picker(background, at?.groups ?? [], (next) => setBackground(next.model ? next : {}), {})}
                    {runner && at?.read && !background.model && <Alert variant="warning">{interpolate(t.projectsPlaceNoDefault, { where: at.label })}</Alert>}
                </section>
                <section className="flex flex-col gap-2" aria-label={t.organizationChat}>
                    <span className="flex items-center gap-1.5 text-sm font-medium"><Icon name="message-square" size={16} className="text-primary" />{t.organizationChat}</span>
                    <p className="text-xs text-muted-foreground">{t.organizationChatHelp}</p>
                    <div className="grid gap-2 sm:grid-cols-3">
                        {tile({ id: '', label: t.organizationSame, icon: 'link', help: at?.label ?? t.projectsWhereNone }, chat === '', !place.chat.chosen, () => pickChat(''))}
                        {places.map((item) => tile(item, item.id === chat, place.chat.chosen && item.id === place.chat.where, () => pickChat(item.id)))}
                    </div>
                    {chat === CLOUD_PLACE && <p className="text-xs text-muted-foreground">{t.organizationCloudHelp}</p>}
                    {/* On the same runner, the background says it above. */}
                    {!(chatTarget === runner && missingBackground) && missingNote(missingChat)}
                    {(chat || runner) && picker(chats, chatAt?.groups ?? [], setChats, chatFallback)}
                </section>
                {installable && (
                    <Form appearance="empty" showNotice={false} defaultValues={{ install: 'true' }} onSubmit={() => false}>
                        <Switch name="install" label={t.organizationMissingInstall} valueChecked="true" onChange={({ value }: { value?: unknown }) => setInstall(Boolean(value))} />
                    </Form>
                )}
            </div>
        </Modal>
    );
}
