// CR-042 (prototype `modelPicker`): one menu that picks a model and its effort together. The models are grouped by
// where they run (a runner, the Cloud) and by provider, under two sticky headers; a group with no model is not shown;
// the effort stays at the foot of the menu, on one line. Composed with the Dropdown of the framework.
import React from 'react';
import { Dropdown, DropdownItem, DropdownSection, Icon } from '@llmnative/react';
import { useAgenticoI18n } from '../i18n';

export type AgenticoEffort = 'low' | 'medium' | 'high' | 'max';
export type ModelEffortValue = { model?: string; reasoning?: AgenticoEffort };
/** Where the models of a group run: the first header (`Runner · name`, `Cloud`). */
export type ModelEffortWhere = { id: string; label: string; icon?: string };
export type ModelEffortGroup = { id: string; label: string; icon?: string; where?: ModelEffortWhere; models: Array<{ value: string; label?: string }> };

const EFFORTS: AgenticoEffort[] = ['low', 'medium', 'high', 'max'];

/** The name of an effort, or of none (the model's own). */
export function useEffortLabel() {
    const t = useAgenticoI18n();
    return (effort?: string) => ({ low: t.settingsReasoningLow, medium: t.settingsReasoningMedium, high: t.settingsReasoningHigh, max: t.settingsReasoningMax } as Record<string, string>)[effort ?? ''] ?? t.modelEffortOfModel;
}

/** A model and its effort, as a pill (the footer of a card, the trigger of the menu). */
export function ModelEffortPill({ model, reasoning, label, placeholder }: ModelEffortValue & { label?: string; placeholder?: string }) {
    const effortLabel = useEffortLabel();
    return (
        <span className="inline-flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium text-foreground">{model ? label ?? model : placeholder}</span>
            {model && <span className="shrink-0 text-muted-foreground">{effortLabel(reasoning)}</span>}
        </span>
    );
}

export function ModelEffortPicker({ groups, value, onChange, placeholder, ariaLabel, labelOf, position }: {
    groups: ModelEffortGroup[];
    value: ModelEffortValue;
    onChange: (value: ModelEffortValue) => void;
    /** What the trigger says without a model. */
    placeholder: string;
    ariaLabel?: string;
    /** The name of a model not among the groups (saved before, or not read yet): never its raw value when known. */
    labelOf?: (value: string) => string | undefined;
    /** Which side of the trigger the menu lines up with (`end`: a trigger on the right of its row). */
    position?: 'start' | 'end';
}) {
    const t = useAgenticoI18n();
    const effortLabel = useEffortLabel();
    // A model saved before and no longer offered stays a choice.
    const offered = groups.some((group) => group.models.some((model) => model.value === value.model));
    const named = (model: string) => labelOf?.(model) || undefined;
    const label = groups.flatMap((group) => group.models).find((model) => model.value === value.model)?.label ?? (value.model ? named(value.model) : undefined);
    const saved: ModelEffortGroup[] = value.model && !offered ? [{ id: '__saved', label: t.modelEffortSaved, models: [{ value: value.model, ...(named(value.model) ? { label: named(value.model)! } : {}) }] }] : [];
    const shown = [...saved, ...groups.filter((group) => group.models.length > 0)];
    // The groups under where they run, in order; a group without `where` is a section of its own.
    const wheres: Array<{ where?: ModelEffortWhere; groups: ModelEffortGroup[] }> = [];
    for (const group of shown) {
        const last = wheres[wheres.length - 1];
        if (group.where && last?.where?.id === group.where.id) last.groups.push(group);
        else wheres.push({ ...(group.where ? { where: group.where } : {}), groups: [group] });
    }
    const providerSection = (group: ModelEffortGroup, nested: boolean) => (
        <DropdownSection
            key={group.id}
            label={<span className="inline-flex items-center gap-1.5">{group.icon && <Icon name={group.icon} size={14} />}{group.label}</span>}
            ariaLabel={group.label}
            // As the prototype: the provider in plain case, muted; under a runner or the Cloud, right below it.
            headerClassName={nested ? 'pl-3 text-xs normal-case tracking-normal' : 'border-b-0 normal-case tracking-normal'}
        >
            {group.models.map((model) => (
                <DropdownItem
                    key={model.value}
                    onClick={() => onChange({ model: model.value, ...(value.reasoning ? { reasoning: value.reasoning } : {}) })}
                    className={model.value === value.model ? 'font-medium text-primary' : undefined}
                >
                    <span className="inline-flex min-w-0 items-center gap-2">
                        {model.value === value.model ? <Icon name="check" size={14} className="shrink-0" /> : <span className="inline-block w-3.5 shrink-0" />}
                        <span className="truncate">{model.label ?? model.value}</span>
                    </span>
                </DropdownItem>
            ))}
        </DropdownSection>
    );
    return (
        <span aria-label={ariaLabel} className="inline-block">
            <Dropdown
                closeOnSelect={false}
                placement="auto"
                {...(position ? { position } : {})}
                triggerClassName="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                menuClassName="w-80"
                trigger={<><ModelEffortPill {...value} {...(label ? { label } : {})} placeholder={placeholder} /><Icon name="chevron-down" size={14} className="shrink-0 text-muted-foreground" /></>}
                footer={(
                    <div className="flex flex-col gap-1 bg-muted/30 px-3 py-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t.modelEffortTitle}</span>
                        <div className="flex flex-nowrap gap-1" role="group" aria-label={t.modelEffortTitle}>
                            {[undefined, ...EFFORTS].map((effort) => {
                                const active = (value.reasoning ?? undefined) === effort;
                                return (
                                    <button
                                        key={effort ?? 'model'}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => onChange({ ...(value.model ? { model: value.model } : {}), ...(effort ? { reasoning: effort } : {}) })}
                                        className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-xs ${active ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background text-foreground hover:bg-muted'}`}
                                    >
                                        {effortLabel(effort)}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                )}
            >
                {shown.length === 0 && <p className="px-3 py-2 text-sm text-muted-foreground">{t.modelEffortNone}</p>}
                {wheres.map(({ where, groups: under }) => where ? (
                    <DropdownSection
                        key={`where:${where.id}`}
                        label={<span className="inline-flex items-center gap-1.5">{where.icon && <Icon name={where.icon} size={14} className="text-primary" />}{where.label}</span>}
                        ariaLabel={where.label}
                        headerClassName="font-semibold text-foreground"
                    >
                        {under.map((group) => providerSection(group, true))}
                    </DropdownSection>
                ) : providerSection(under[0], false))}
            </Dropdown>
        </span>
    );
}
