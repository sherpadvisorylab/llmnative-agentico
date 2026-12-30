// CR-042 (prototype `modelPicker`): one menu that picks a model and its effort together. The models are grouped by
// where they run (a runner, the Cloud) and by provider, under two sticky headers; a group with no model is not shown;
// the effort stays at the foot of the menu, on one line.
// CR-065: exported for the apps, with `effort={false}` (the model alone), as a form field (`ModelEffortField`,
// `ModelEffortFormField`) and with the groups of the Cloud built from the connections of the organization
// (`cloudModelGroups`, `useCloudModelGroups`). The menu is the `AsyncDropdown` of the framework (CR-169): its sections,
// groups, search, more choices and field; Agentico adds the models, their groups and the effort in the footer.
import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { AI_PROVIDER_DESCRIPTORS, AsyncDropdown, Badge, Icon, interpolate, searchDropdownItems, useFieldValidation, useFormContext, type AIConnectionStore, type ChangeHandler } from '@llmnative/react';
import { useAgenticoI18n } from '../i18n';
import { CLOUD_PLACE } from '../domain/projectSettings';

export type AgenticoEffort = 'low' | 'medium' | 'high' | 'max';
/** The model chosen (or, `multiple`, the models in order: the first that runs wins) and its effort. */
export type ModelEffortValue = { model?: string; models?: string[]; reasoning?: AgenticoEffort };
/** Where the models of a group run: the first header (`Runner · name`, `Cloud`). */
export type ModelEffortWhere = { id: string; label: string; icon?: string };
/**
 * A model of a group: `hint` on the right of its row (a price), `highlight` a row that stands out (a free model),
 * `detail` small next to its name and searched (CR-098: the id of a model shown by its name, `describeAIModel`).
 */
/** CR-102: `unavailable`, a row that says why a group has no model (shown muted, never picked). */
export type ModelEffortModel = { value: string; label?: string; detail?: string; hint?: React.ReactNode; highlight?: boolean; unavailable?: boolean };
/** The models of a provider; `badge` on the right of its heading (a subscription, paid by use). */
export type ModelEffortGroup = { id: string; label: string; icon?: string; where?: ModelEffortWhere; badge?: { label: string; variant?: BadgeVariant }; models: ModelEffortModel[] };

const EFFORTS: AgenticoEffort[] = ['low', 'medium', 'high', 'max'];

/** The name of an effort, or of none (the model's own). */
export function useEffortLabel(none?: string) {
    const t = useAgenticoI18n();
    return (effort?: string) => ({ low: t.settingsReasoningLow, medium: t.settingsReasoningMedium, high: t.settingsReasoningHigh, max: t.settingsReasoningMax } as Record<string, string>)[effort ?? ''] ?? none ?? t.modelEffortOfModel;
}

/**
 * A model and its effort, as a pill (the footer of a card, the trigger of the menu). CR-070: `effortResolved`, the
 * effort used when none is chosen, shown in its place.
 */
export function ModelEffortPill({ model, reasoning, label, placeholder, effort = true, effortDefault, effortResolved }: ModelEffortValue & { label?: string; placeholder?: string; effort?: boolean; effortDefault?: string; effortResolved?: AgenticoEffort }) {
    const effortLabel = useEffortLabel(effortDefault);
    return (
        <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className={`truncate ${model ? 'font-medium text-foreground' : 'text-muted-foreground'}`}>{model ? label ?? model : placeholder}</span>
            {model && effort && <span className="shrink-0 text-muted-foreground">{effortLabel(reasoning ?? effortResolved)}</span>}
        </span>
    );
}

export type ModelEffortPickerProps = {
    groups: ModelEffortGroup[];
    /** CR-103: the menu opened (the person is about to pick a model): the moment to read the models fresh. */
    onOpen?: () => void;
    value: ModelEffortValue;
    onChange: (value: ModelEffortValue) => void;
    /** What the trigger says without a model. */
    placeholder: string;
    ariaLabel?: string;
    /** The name of a model not among the groups (saved before, or not read yet): never its raw value when known. */
    labelOf?: (value: string) => string | undefined;
    /** Which side of the trigger the menu lines up with (`end`: a trigger on the right of its row). */
    position?: 'start' | 'end';
    /** CR-065: `false` picks the model alone: no effort at the foot of the menu nor in the pill, none in the value. */
    effort?: boolean;
    /** CR-065: the trigger of a form field (as wide as its row, squared as the other fields) instead of a pill. */
    block?: boolean;
    /** CR-065: the field is in error (its border says so). */
    invalid?: boolean;
    /** The id of the trigger (a label points to it). */
    id?: string;
    disabled?: boolean;
    /** A search on top of the menu, by the name of a model or of its provider: by default with more than
     *  `SEARCH_FROM` models. */
    searchable?: boolean;
    /** CR-065: more models, in order (`value.models`): a click adds one at the end or takes it away; the field shows them
     *  as numbered chips. */
    multiple?: boolean;
    /** With `multiple`, how many at most. */
    max?: number;
    /** The name of no effort (the model's own by default; e.g. "As its skill"). */
    effortDefault?: string;
    /**
     * CR-070: the effort used when none is chosen (the next level of the chain, at its end `DEFAULT_EFFORT`): the pill
     * shows it instead of "Default", and the choice of none in the menu says it ("Default (Medium)").
     */
    effortResolved?: AgenticoEffort;
    /** One model: a first item that chooses none (e.g. "As its skill"), when none is a choice. */
    noneLabel?: string;
    /** CR-065: the class of the trigger (e.g. the one of the composer of the chat) and its icon. */
    triggerClassName?: string;
    icon?: string;
    /** Where the menu opens (`top` from the composer at the foot of the panel). */
    placement?: 'auto' | 'top' | 'bottom';
};

type BadgeVariant = React.ComponentProps<typeof Badge>['variant'];

/** From how many models the menu has its search (unless `searchable` says otherwise). */
export const SEARCH_FROM = 8;

/** A model of the menu, with its group and where it runs. */
type Row = ModelEffortModel & { group: ModelEffortGroup };

export function ModelEffortPicker({ groups, value, onChange, placeholder, ariaLabel, labelOf, position, effort = true, block = false, invalid = false, id, disabled = false, searchable, multiple = false, max, effortDefault, effortResolved, noneLabel, triggerClassName, icon, placement = 'auto', onOpen }: ModelEffortPickerProps) {
    const t = useAgenticoI18n();
    const [open, setOpen] = useState(false);
    const effortLabel = useEffortLabel(effortDefault);
    const chosen = multiple ? value.models ?? [] : value.model ? [value.model] : [];
    const named = (model: string) => labelOf?.(model) || undefined;
    // The groups as they are given: an app may build them at every render, the menu reads them again only when they change.
    const signature = JSON.stringify(groups);
    const rows = useMemo<Row[]>(() => groups.flatMap((group) => group.models.map((model) => ({ ...model, group }))),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [signature]);
    const nameOf = (model: string) => rows.find((row) => row.value === model)?.label ?? named(model);
    const label = value.model ? nameOf(value.model) : undefined;
    const loadItems = useCallback(async (query: string) => searchDropdownItems(rows, query, {
        text: (row) => `${row.label ?? ''} ${row.detail ?? ''} ${row.value}`,
        group: (row) => row.group.label,
        section: (row) => row.group.where?.label,
    }), [rows]);
    const icons = useMemo(() => new Map(groups.flatMap((group) => [[group.label, group.icon], ...(group.where ? [[group.where.label, group.where.icon] as const] : [])])),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [signature]);
    const badges = useMemo(() => new Map(groups.filter((group) => group.badge).map((group) => [group.label, group.badge!])),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [signature]);
    const heading = (name: string, strong = false) => {
        const headingIcon = icons.get(name);
        const badge = strong ? undefined : badges.get(name);
        const title = <span className="inline-flex min-w-0 items-center gap-1.5">{headingIcon && <Icon name={headingIcon} size={14} className={strong ? 'text-primary' : undefined} />}<span className="truncate">{name}</span></span>;
        return badge ? <span className="flex w-full items-center justify-between gap-2">{title}<Badge variant={badge.variant ?? 'light'}>{badge.label}</Badge></span> : title;
    };

    const withEffort = effort && value.reasoning ? { reasoning: value.reasoning } : {};
    /** The models in order: a model chosen is taken away, another added at the end. */
    const listWith = (model: string) => (chosen.includes(model) ? chosen.filter((item) => item !== model) : [...chosen, model]);
    const pick = (model: string) => onChange(multiple ? { models: listWith(model), ...withEffort } : { model, ...withEffort });
    const remove = (model: string) => onChange({ models: chosen.filter((item) => item !== model), ...withEffort });

    const pill = 'inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring';
    const chips = multiple && block;
    const names = chosen.map((model) => nameOf(model) ?? model);
    const chevron = <Icon name="chevron-down" size={14} className="shrink-0 text-muted-foreground" />;
    const trigger = chips
        ? (
            <>
                <span className="inline-flex min-w-0 items-center gap-1.5">
                    <span className="truncate text-muted-foreground">{chosen.length ? t.modelEffortAdd : placeholder}</span>
                    {effort && chosen.length > 0 && <span className="shrink-0 rounded bg-muted px-1.5 text-xs text-muted-foreground">{effortLabel(value.reasoning ?? effortResolved)}</span>}
                </span>
                {chevron}
            </>
        )
        : <>{icon && <Icon name={icon} size={14} className="shrink-0" />}<ModelEffortPill {...value} {...(multiple ? (chosen.length ? { model: chosen[0], label: names.join(', ') } : {}) : label ? { label } : {})} placeholder={placeholder} effort={effort} {...(effortDefault ? { effortDefault } : {})} {...(effortResolved ? { effortResolved } : {})} />{chevron}</>;
    const total = rows.length;

    return (
        <span aria-label={ariaLabel} className={block ? 'block w-full' : 'inline-block'}>
            <AsyncDropdown<Row>
                trigger={trigger}
                open={open}
                onOpenChange={(next) => {
                    setOpen(next);
                    if (next) onOpen?.();
                }}
                placement={placement}
                {...(position ? { position } : {})}
                appearance={block ? 'field' : 'pill'}
                {...(block ? {} : { triggerClassName: triggerClassName ?? pill })}
                menuClassName="w-80"
                triggerProps={{ ...(id ? { id } : {}), disabled }}
                invalid={invalid}
                debounceMs={0}
                // CR-105: a model picked closes the menu, as a select; the effort at its foot keeps it open (the
                // person may change it after the model), and so do more models (`multiple`, the next to add).
                searchable={searchable ?? SEARCH_FROM}
                searchPlaceholder={t.modelEffortSearch}
                emptyState={total ? t.modelEffortNoMatch : t.modelEffortNone}
                loadItems={loadItems}
                getItemId={(row) => row.value}
                renderItem={(row) => (
                    <span className="flex min-w-0 flex-1 items-center gap-3">
                        <span className="min-w-0 truncate">
                            {row.label ?? row.value}
                            {row.detail && <span className="ml-1.5 text-xs text-muted-foreground">{row.detail}</span>}
                        </span>
                        {row.hint !== undefined && <span className="ml-auto shrink-0 whitespace-nowrap text-xs tabular-nums text-muted-foreground">{row.hint}</span>}
                    </span>
                )}
                getItemClassName={(row) => (row.unavailable ? 'cursor-not-allowed text-muted-foreground opacity-70' : row.highlight ? 'bg-success/10 hover:bg-success/20 focus:bg-success/20' : undefined)}
                getItemGroup={(row) => row.group.label}
                renderGroupHeader={(group) => heading(group)}
                getItemSection={(row) => row.group.where?.label}
                renderSectionHeader={(section) => heading(section, true)}
                {...(multiple ? { multiple: true, selectedIds: chosen, ...(max !== undefined ? { max } : {}) } : { selectedId: value.model ?? null })}
                // The models saved before and no longer offered stay a choice.
                getMissingItem={(model) => ({ value: model, ...(named(model) ? { label: named(model)! } : {}), group: { id: '__saved', label: t.modelEffortSaved, models: [] } })}
                missingGroupLabel={t.modelEffortSaved}
                {...(noneLabel && !multiple ? { noneItem: { label: noneLabel, onSelect: () => onChange({ ...withEffort }) } } : {})}
                // A row that says why a group has no model is never picked: the menu stays open.
                onSelect={(row) => { if (row.unavailable) return false; pick(row.value); return true; }}
                {...(chips ? {
                    renderSelected: () => chosen.map((model, at) => (
                        <span key={model} className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-sm">
                            <span className="text-xs text-muted-foreground">{at + 1}</span>
                            <span className="truncate">{names[at]}</span>
                            <button
                                type="button"
                                disabled={disabled}
                                aria-label={interpolate(t.modelEffortRemove, { name: names[at]! })}
                                onClick={() => remove(model)}
                                className="rounded text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                            >
                                <Icon name="x" size={12} />
                            </button>
                        </span>
                    )),
                } : {})}
                {...(effort ? {
                    footer: (
                        <div className="flex flex-col gap-1 bg-muted/30 px-3 py-2">
                            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.modelEffortTitle}</span>
                            <div className="flex flex-wrap gap-1" role="group" aria-label={t.modelEffortTitle}>
                                {[undefined, ...EFFORTS].map((level) => {
                                    const active = (value.reasoning ?? undefined) === level;
                                    return (
                                        <button
                                            key={level ?? 'model'}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => onChange({ ...(multiple ? { models: chosen } : value.model ? { model: value.model } : {}), ...(level ? { reasoning: level } : {}) })}
                                            className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-xs ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted'}`}
                                        >
                                            {!level && effortResolved && !effortDefault ? interpolate(t.modelEffortDefaultIs, { effort: effortLabel(effortResolved) }) : effortLabel(level)}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ),
                } : {})}
            />
        </span>
    );
}

/**
 * CR-065: the picker as a field of a form: its label, the trigger as wide as the other fields, the error in place of the
 * feedback. Controlled: the app keeps the value and gives it to its form (the record of `onSubmit`), and says the error
 * of a required field left empty (see the README).
 */
export function ModelEffortField({ label, required = false, error, feedback, ...picker }: Omit<ModelEffortPickerProps, 'block' | 'invalid'> & {
    label: React.ReactNode;
    required?: boolean;
    /** The error of the field: shown in place of the feedback, the trigger in error. */
    error?: string;
    feedback?: React.ReactNode;
}) {
    const own = useId();
    const id = picker.id ?? own;
    return (
        <div className="mb-3">
            <label htmlFor={id} className="mb-1 block text-sm font-medium leading-5 text-foreground">
                {label} {required && <span className="text-destructive">*</span>}
            </label>
            <ModelEffortPicker {...picker} id={id} block invalid={Boolean(error)} />
            {error ? (
                <div className="mt-1 flex items-center gap-1 text-xs text-foreground" role="alert" aria-live="polite">
                    <Icon name="warning-circle" size={12} className="shrink-0 text-destructive" />
                    <span>{error}</span>
                </div>
            ) : feedback ? <div className="mt-1 text-xs text-muted-foreground">{feedback}</div> : null}
        </div>
    );
}

/** The efforts a form may hold (anything else is none). */
const effortOf = (value: unknown): AgenticoEffort | undefined => (EFFORTS.includes(value as AgenticoEffort) ? value as AgenticoEffort : undefined);

/**
 * CR-065: the picker as a field of the framework's `Form`: the model (or, `multiple`, the array of the models) in the
 * record at `name`, the effort at `effortName` (`''` for none); the form sees the change as from its other fields
 * (dirty, saved, sent). `required` takes part in the validation of the form (CR-169, `useFieldValidation`): left
 * empty, the form is not saved and the field says why; `error` is an error of the app, shown first.
 */
export function ModelEffortFormField({ name, effortName, ...field }: Omit<React.ComponentProps<typeof ModelEffortField>, 'value' | 'onChange' | 'effort'> & {
    name: string;
    /** Where the effort goes in the record; none: no effort. */
    effortName?: string;
    onChange?: (value: ModelEffortValue) => void;
}) {
    const models = useFormContext({ name });
    const invalid = useFieldValidation(name, { required: Boolean(field.required), label: field.label });
    // A hook is always called: without `effortName` it reads the same field, and is not used.
    const effortField = useFormContext({ name: effortName ?? name });
    const raw = models.value as unknown;
    const list = Array.isArray(raw) ? raw.map(String).filter(Boolean) : raw ? [String(raw)] : [];
    const reasoning = effortName ? effortOf(effortField.value) : undefined;
    const value: ModelEffortValue = {
        ...(field.multiple ? { models: list } : list[0] ? { model: list[0] } : {}),
        ...(reasoning ? { reasoning } : {}),
    };
    const set = (target: string, next: unknown) => (target === name ? models : effortField).handleChange({ target: { name: target, value: next } } as unknown as ChangeHandler);
    return (
        <ModelEffortField
            {...field}
            {...(field.error ?? invalid ? { error: field.error ?? invalid } : {})}
            effort={Boolean(effortName)}
            value={value}
            onChange={(next) => {
                const chosen = field.multiple ? next.models ?? [] : next.model ?? '';
                if (JSON.stringify(chosen) !== JSON.stringify(field.multiple ? list : list[0] ?? '')) set(name, chosen);
                if (effortName && (next.reasoning ?? '') !== (reasoning ?? '')) set(effortName, next.reasoning ?? '');
                field.onChange?.(next);
            }}
        />
    );
}

/** The name of a provider of the framework (`AI_PROVIDER_DESCRIPTORS`), else its id. */
export const cloudProviderLabel = (id: string) => AI_PROVIDER_DESCRIPTORS.find((descriptor) => descriptor.id === id)?.label ?? id;
/** A model of the Cloud is `provider:model` (or the model alone); its name is what follows. */
export const cloudModelName = (id: string) => (id.includes(':') ? id.slice(id.indexOf(':') + 1) : id);

export type CloudModelGroupsOptions = {
    /** The first header of the groups (the Cloud). */
    where: ModelEffortWhere;
    /** The value of a model: `provider/model` by default (the agents of Agentico); an app maps the provider to its own key. */
    modelValue?: (provider: string, model: string) => string;
    /** The name of a provider: its name in the framework by default. */
    providerLabel?: (provider: string) => string;
};

/**
 * CR-065: the groups of the Cloud, one per provider connected in the organization (in its order), with the models the
 * provider lists. A provider that lists none, or fails to, is left out.
 */
export async function cloudModelGroups(store: AIConnectionStore, { where, modelValue = (provider, model) => `${provider}/${model}`, providerLabel = cloudProviderLabel }: CloudModelGroupsOptions): Promise<ModelEffortGroup[]> {
    const snapshot = await store.load();
    const groups = await Promise.all(snapshot.providers.map(async (provider): Promise<ModelEffortGroup> => ({
        id: provider.id,
        label: providerLabel(provider.id),
        icon: 'cloud',
        where,
        models: (await (store.models ? store.models(provider.id) : Promise.resolve([])).catch(() => [])).map((model) => {
            const name = cloudModelName(model.id);
            return { value: modelValue(provider.id, name), label: cloudModelName(model.label ?? model.id) };
        }),
    })));
    return groups.filter((group) => group.models.length > 0);
}

/**
 * CR-065: the groups of the Cloud of an organization, under the header "Cloud", read once (and again when the store
 * changes). `null` while they are read.
 */
export function useCloudModelGroups(store: AIConnectionStore | undefined, options?: Partial<CloudModelGroupsOptions>): ModelEffortGroup[] | null {
    const t = useAgenticoI18n();
    const [groups, setGroups] = useState<ModelEffortGroup[] | null>(null);
    const modelValue = options?.modelValue;
    const providerLabel = options?.providerLabel;
    const where = options?.where ?? { id: CLOUD_PLACE, label: t.cloudTitle, icon: 'cloud' };
    useEffect(() => {
        let live = true;
        setGroups(null);
        if (!store) {
            setGroups([]);
            return undefined;
        }
        cloudModelGroups(store, { where, ...(modelValue ? { modelValue } : {}), ...(providerLabel ? { providerLabel } : {}) })
            .then((read) => { if (live) setGroups(read); }, () => { if (live) setGroups([]); });
        return () => { live = false; };
        // The functions of the options are read with the store: an app passes them stable.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [store]);
    return groups;
}
