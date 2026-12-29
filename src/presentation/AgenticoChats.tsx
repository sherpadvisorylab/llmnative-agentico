// The Chat tab as the prototype (`chat` of docs/agentico-ui.html): "Your chats" — the model and effort a chat opens
// with (the project's when you choose none: a Default badge), titles written by the model, the events of the other
// agents — only for you, in every project; then "Subagents in chat" — which subagents the chat of the workspace offers,
// one switch each and one for all, chosen by its admin. Everything waits for Save, on only when something changed.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActionButton, Badge, Form, Icon, Switch, describeAIModel, interpolate, type AIModelDescriptor } from '@llmnative/react';
import type { AgenticoMe } from '../backend/agenticoBackend';
import { getSubagentRegistry } from '../domain/subagentRegistry';
import { useAgenticoI18n } from '../i18n';
import { FALLBACK_RULE_ID, rulesOfferingSubagent } from '../domain/routing';
import { useAgentico } from './AgenticoContext';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { useAgenticoHarness, useCloudChat } from './harnessContext';
import { ModelEffortPicker, useEffortLabel, type AgenticoEffort, type ModelEffortGroup, type ModelEffortValue } from './ModelEffortPicker';
import { DEFAULT_EFFORT } from '../domain/projectModels';
import { useDirty } from './saveState';
import { useAIModelCatalog } from './useAIModelCatalog';

/** What the foot of the panel needs: whether something changed, and how to save it. */
export type AgenticoChatsState = { dirty: boolean; save: () => Promise<void> };

/** The name of a model value: a model of the runner (`runner:provider/model`, `provider::model`) or of the Cloud (`provider:model`). */
const modelName = (value: string) => value.replace(/^runner:[^/]+\//, '').replace(/^[^:]+::/, '').replace(/^[^:/]+:/, '');

export function AgenticoChatsTab({ me, onState }: { me: AgenticoMe | null; onState: (state: AgenticoChatsState | null) => void }) {
    // After a save the tab starts again from what is saved (and Save turns off).
    const [turn, setTurn] = useState(0);
    return <ChatsBody key={turn} me={me} onState={onState} onSaved={() => setTurn((value) => value + 1)} />;
}

function ChatsBody({ me, onState, onSaved }: { me: AgenticoMe | null; onState: (state: AgenticoChatsState | null) => void; onSaved: () => void }) {
    const t = useAgenticoI18n();
    const effortLabel = useEffortLabel();
    const { settings, shown, save, backend, models: hostModels } = useAgenticoSettings();
    const { routing, chatAgentsOff, setChatAgentsOff } = useAgentico();
    const harness = useAgenticoHarness();
    const cloudChat = useCloudChat();
    const { modelsByProvider } = useAIModelCatalog({ unfiltered: true });
    const admin = me ? me.role !== 'member' : false;
    const withAgents = Boolean(backend?.chatAgents);

    const [mine, setMine] = useState<ModelEffortValue>({ ...(settings.defaultModel ? { model: settings.defaultModel } : {}), ...(settings.reasoning ? { reasoning: settings.reasoning as AgenticoEffort } : {}) });
    const [titles, setTitles] = useState(Boolean(settings.chatTitles));
    const [events, setEvents] = useState(Boolean(settings.threadEvents));
    const [off, setOff] = useState<string[]>(chatAgentsOff);
    const [switchesTurn, setSwitchesTurn] = useState(0);
    const dirty = useDirty({ mine, titles, events, off: [...off].sort() });

    const subagents = getSubagentRegistry().filter((manifest) => !manifest.onlyWhenAnchored);
    const on = subagents.filter((manifest) => !off.includes(manifest.id));

    // The models of the runner and of the Cloud, under where they run.
    const groups = useMemo((): ModelEffortGroup[] => {
        const runner = { id: 'runner', label: t.chatsRunner, icon: 'server' };
        const cloud = { id: 'cloud', label: t.cloudTitle, icon: 'cloud' };
        const byGroup = new Map<string, ModelEffortGroup>();
        for (const model of harness?.models() ?? []) {
            const label = model.group ?? t.chatsRunner;
            const group: ModelEffortGroup = byGroup.get(`r:${label}`) ?? { id: `r:${label}`, label, icon: 'terminal', where: runner, models: [] };
            // CR-099: the name of the version of an alias with the alias next to it, else the alias.
            group.models.push({ value: model.value, label: model.label || modelName(model.value), ...(model.detail ? { detail: model.detail } : {}) });
            byGroup.set(`r:${label}`, group);
        }
        const cloudModels: Array<{ value: string; label: string; detail?: string; group: string }> = hostModels
            ? hostModels.map((model) => ({ value: model.value, label: model.label, group: model.group ?? t.cloudTitle }))
            // CR-098: the name of models.dev with the id as its detail.
            : Object.values(modelsByProvider).flat().map((model: AIModelDescriptor) => ({ value: model.id, ...describeAIModel(model), group: model.providerLabel ?? model.provider }));
        for (const model of cloudModels) {
            const group: ModelEffortGroup = byGroup.get(`c:${model.group}`) ?? { id: `c:${model.group}`, label: model.group, icon: 'cloud', where: cloud, models: [] };
            group.models.push({ value: model.value, label: model.label, ...(model.detail ? { detail: model.detail } : {}) });
            byGroup.set(`c:${model.group}`, group);
        }
        return [...byGroup.values()];
    }, [harness, hostModels, modelsByProvider, t]);
    const nameOf = (value: string) => groups.flatMap((group) => group.models).find((model) => model.value === value)?.label ?? modelName(value);

    // What a chat opens with when you choose nothing: the project's choice, else the default of the runner.
    const projectChat = me?.models?.chat;
    const fallbackModel = projectChat?.model ?? harness?.defaultModel?.() ?? cloudChat?.model;
    // CR-070: the effort as a chat will use it when you choose none: the project's, else the subscription's, else medium.
    const effortFor = (model: string | undefined): AgenticoEffort => projectChat?.effort ?? (model ? harness?.effortOf?.(model) : undefined) ?? cloudChat?.reasoning ?? DEFAULT_EFFORT;
    const fallback = fallbackModel ? `${nameOf(fallbackModel)} · ${effortLabel(effortFor(fallbackModel))}` : t.connDefaultNone;
    const picked = Boolean(mine.model || mine.reasoning);

    const saveAll = async () => {
        await save({
            ...(shown.includes('defaultModel') ? { defaultModel: mine.model || undefined } : {}),
            ...(shown.includes('reasoning') ? { reasoning: mine.reasoning || undefined } : {}),
            ...(shown.includes('chatTitles') ? { chatTitles: titles } : {}),
            ...(shown.includes('threadEvents') ? { threadEvents: events } : {}),
        });
        if (withAgents && admin && [...off].sort().join() !== [...chatAgentsOff].sort().join()) {
            const saved = await backend!.chatAgents!.set(off);
            setChatAgentsOff(saved);
        }
        onSaved();
    };
    // The foot of the panel learns only when "changed" flips; the save it calls reads this render (a ref).
    const saveRef = useRef(saveAll);
    saveRef.current = saveAll;
    useEffect(() => { onState({ dirty, save: () => saveRef.current() }); }, [dirty, onState]);
    useEffect(() => () => onState(null), [onState]);

    // CR-050: the page rules offering it; no routing = everywhere.
    const pagesOf = (id: string) => {
        if (routing.path === null) return t.chatAgentEverywhere;
        const labels = rulesOfferingSubagent(routing.routing, id)
            .map((rule) => (rule === FALLBACK_RULE_ID ? t.routingFallbackLabel : routing.pages.find((page) => page.id === rule)?.label ?? rule));
        return labels.length ? labels.join(', ') : t.chatAgentNowhere;
    };
    const item = (label: string, hint: string, control: React.ReactNode) => (
        <div className="flex items-center justify-between gap-4 px-4 py-3">
            <div className="min-w-0">
                <div className="text-sm font-medium">{label}</div>
                <div className="text-xs text-muted-foreground">{hint}</div>
            </div>
            <div className="shrink-0">{control}</div>
        </div>
    );
    const section = (title: string, note: string) => (
        <div className="flex items-baseline justify-between gap-3">
            <h4 className="text-sm font-semibold">{title}</h4>
            <span className="text-xs text-muted-foreground">{note}</span>
        </div>
    );
    const showModel = shown.includes('defaultModel') || shown.includes('reasoning');

    return (
        <div className="flex flex-col gap-6">
            {(showModel || shown.includes('chatTitles') || shown.includes('threadEvents')) && (
                <section className="flex flex-col gap-2" aria-label={t.chatsYours}>
                    {section(t.chatsYours, t.chatsYoursNote)}
                    <Form appearance="empty" showNotice={false} defaultValues={{ titles: titles ? 'on' : '', events: events ? 'on' : '' }} onSubmit={() => false}>
                        <div className="divide-y divide-border rounded-lg border border-border bg-card">
                            {showModel && item(t.chatsModel, t.chatsModelHelp, (
                                <span className="flex items-center gap-1.5" data-chat-model>
                                    {!picked && <Badge variant="secondary">{t.projectsDefaultBadge}</Badge>}
                                    <ModelEffortPicker groups={groups} value={mine} onChange={setMine} placeholder={fallback} effortResolved={effortFor(mine.model ?? fallbackModel)} ariaLabel={t.chatsModel} position="end" labelOf={nameOf} />
                                    {picked && <ActionButton variant="link" icon="rotate-ccw" ariaLabel={t.projectsUseDefault} title={t.projectsUseDefault} onClick={() => setMine({})} />}
                                </span>
                            ))}
                            {shown.includes('chatTitles') && item(t.chatsTitles, t.chatsTitlesHelp, <Switch name="titles" valueChecked="on" ariaLabel={t.chatsTitles} inheritWrapperClassName={false} wrapperClassName="m-0" onChange={({ value }) => setTitles(Boolean(value))} />)}
                            {shown.includes('threadEvents') && item(t.chatsEvents, t.chatsEventsHelp, <Switch name="events" valueChecked="on" ariaLabel={t.chatsEvents} inheritWrapperClassName={false} wrapperClassName="m-0" onChange={({ value }) => setEvents(Boolean(value))} />)}
                        </div>
                    </Form>
                </section>
            )}
            {withAgents && subagents.length > 0 && (
                <section className="flex flex-col gap-2" aria-label={t.chatsAgents}>
                    {section(t.chatsAgents, admin ? t.chatsAgentsNote : t.chatsAgentsNoteMember)}
                    <Form
                        key={switchesTurn}
                        appearance="empty"
                        showNotice={false}
                        defaultValues={{ all: on.length === subagents.length ? 'on' : '', ...Object.fromEntries(subagents.map((manifest) => [`agent_${manifest.id}`, off.includes(manifest.id) ? '' : 'on'])) }}
                        onSubmit={() => false}
                    >
                        <div className="overflow-hidden rounded-lg border border-border bg-card">
                            <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/50 px-4 py-2">
                                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{interpolate(t.chatsAgentsCount, { on: String(on.length), all: String(subagents.length) })}</span>
                                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                                    {t.chatsAgentsAll}
                                    <Switch
                                        name="all"
                                        valueChecked="on"
                                        ariaLabel={t.chatsAgentsAllLabel}
                                        disabled={!admin}
                                        inheritWrapperClassName={false}
                                        wrapperClassName="m-0"
                                        onChange={({ value }) => { setOff(value ? [] : subagents.map((manifest) => manifest.id)); setSwitchesTurn((n) => n + 1); }}
                                    />
                                </span>
                            </div>
                            <div className="divide-y divide-border">
                                {subagents.map((manifest) => (
                                    <div key={manifest.id} className="flex items-center gap-3 px-4 py-2.5" data-chat-agent={manifest.id}>
                                        <Icon name={manifest.icon || 'bot'} size={16} className="shrink-0 text-primary" />
                                        <div className="min-w-0 flex-1">
                                            <div className="text-sm">{manifest.label}</div>
                                            <div className="truncate text-xs text-muted-foreground">{pagesOf(manifest.id)}</div>
                                        </div>
                                        <Switch
                                            name={`agent_${manifest.id}`}
                                            valueChecked="on"
                                            ariaLabel={interpolate(t.chatsAgentIn, { label: manifest.label })}
                                            disabled={!admin}
                                            inheritWrapperClassName={false}
                                            wrapperClassName="m-0"
                                            onChange={({ value }) => {
                                                setOff((before) => (value ? before.filter((id) => id !== manifest.id) : [...new Set([...before, manifest.id])]));
                                                // "All" follows: the switches are drawn again from the new state.
                                                setSwitchesTurn((n) => n + 1);
                                            }}
                                        />
                                    </div>
                                ))}
                            </div>
                        </div>
                    </Form>
                </section>
            )}
        </div>
    );
}
