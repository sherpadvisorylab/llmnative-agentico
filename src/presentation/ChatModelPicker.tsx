// CR-065: the menu of the models in the composer of the chat is the picker of Agentico (framework CR-169,
// `Chatbot.modelPicker`): the models of the chat as before (their groups, badges and prices), the effort of the chat
// at its foot. The effort chosen here is the chat's: before the project's and the settings'.
import React, { useMemo } from 'react';
import { formatModelPrice, isFreeModelOption, useAIProviderRegistry, useI18n, type ChatbotModelOption } from '@llmnative/react';
import { freshenCatalog, useCatalogUnavailable } from './modelFreshness';
import { ModelEffortPicker, type AgenticoEffort, type ModelEffortGroup } from './ModelEffortPicker';
import { DEFAULT_EFFORT } from '../domain/projectModels';
import { useAgenticoHarness, useCloudChat } from './harnessContext';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { useAgenticoI18n } from '../i18n';

/** The class of the trigger of the models in the composer (as the menu of `Chatbot`). */
const COMPOSER_TRIGGER = 'inline-flex h-7 max-w-[180px] items-center gap-1 truncate rounded-md px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';

/**
 * The options of the models of a chat as groups of the picker: in the order each group first appears, the ungrouped
 * first, the models of each group by their name in natural order (CR-104: the versions of a family next to each other,
 * whatever order the provider lists them in). CR-102: a group whose models could not be read says so in a row that
 * cannot be picked, its badge an error.
 */
const MODEL_ORDER = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

export function chatModelGroups(options: readonly ChatbotModelOption[], priceMissing: string, unavailable: ReadonlyArray<{ group: string; label: string }> = [], badge = ''): ModelEffortGroup[] {
    const groups: ModelEffortGroup[] = [];
    for (const option of options) {
        const id = option.group ?? '';
        let group = groups.find((candidate) => candidate.id === id);
        if (!group) {
            group = { id, label: option.group ?? '', models: [], ...(option.groupBadge ? { badge: { label: option.groupBadge.label, ...(option.groupBadge.variant ? { variant: option.groupBadge.variant } : {}) } } : {}) };
            if (id) groups.push(group); else groups.unshift(group);
        }
        if (!group.badge && option.groupBadge) group.badge = { label: option.groupBadge.label, ...(option.groupBadge.variant ? { variant: option.groupBadge.variant } : {}) };
        group.models.push({
            value: option.value,
            label: option.label,
            ...(option.detail ? { detail: option.detail } : {}),
            ...(option.pricing ? { hint: `$${formatModelPrice(option.pricing.input)} / $${formatModelPrice(option.pricing.output)}` } : option.pricing === null ? { hint: priceMissing } : {}),
            ...(isFreeModelOption(option) ? { highlight: true } : {}),
        });
    }
    for (const group of groups) group.models.sort((a, b) => MODEL_ORDER.compare(a.label ?? a.value ?? '', b.label ?? b.value ?? '') || MODEL_ORDER.compare(a.value ?? '', b.value ?? ''));
    for (const missing of unavailable) {
        let group = groups.find((candidate) => candidate.id === missing.group);
        if (!group) groups.push(group = { id: missing.group, label: missing.group, models: [] });
        if (badge) group.badge = { label: badge, variant: 'danger' };
        group.models.push({ value: `__unavailable:${missing.group}`, label: missing.label, unavailable: true });
    }
    return groups;
}

export function ChatModelPicker({ models, model, onModelChange, reasoning, onReasoningChange, placeholder }: {
    models: readonly ChatbotModelOption[];
    model: string;
    onModelChange: (model: string) => void;
    reasoning: AgenticoEffort | undefined;
    onReasoningChange: (reasoning: AgenticoEffort | undefined) => void;
    placeholder: string;
}) {
    const prompt = useI18n('prompt');
    const harness = useAgenticoHarness();
    const registry = useAIProviderRegistry()?.registry ?? {};
    const t = useAgenticoI18n();
    // CR-103: the subscriptions of the runner and the providers of the Cloud whose models were not read.
    const cloudMissing = useCatalogUnavailable();
    const unavailable = [...(harness?.unavailable?.() ?? []), ...cloudMissing.map((group) => ({ group, label: t.harnessModelsUnavailable }))];
    const missingKey = JSON.stringify(unavailable ?? []);
    const groups = useMemo(() => chatModelGroups(models, prompt.modelPriceNotFound, unavailable, t.harnessModelsUnavailableBadge),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [models, prompt.modelPriceNotFound, missingKey, t.harnessModelsUnavailableBadge]);
    const cloudChat = useCloudChat();
    const { settings } = useAgenticoSettings();
    if (models.length === 0 && !unavailable.length) return null;
    // CR-070: the effort the chat uses when it chose none: the person's for their chats, the project's, the subscription
    // of the model, else medium.
    const fromSettings = settings.reasoning as AgenticoEffort | undefined;
    const effortResolved = fromSettings ?? harness?.choiceFor?.('chat')?.reasoning ?? (model ? harness?.effortOf?.(model) : undefined) ?? cloudChat?.reasoning ?? DEFAULT_EFFORT;
    return (
        <ModelEffortPicker
            groups={groups}
            // CR-103: the person is about to pick: the models of the runner and of the providers read fresh.
            onOpen={() => {
                harness?.freshen?.();
                const allowed = settings.providers;
                void freshenCatalog(Object.fromEntries(Object.entries(registry).filter(([id]) => !allowed || allowed.includes(id))));
            }}
            value={{ ...(model ? { model } : {}), ...(reasoning ? { reasoning } : {}) }}
            onChange={(next) => {
                if ((next.model ?? '') !== model && next.model) onModelChange(next.model);
                if (next.reasoning !== reasoning) onReasoningChange(next.reasoning);
            }}
            placeholder={placeholder}
            effortResolved={effortResolved}
            labelOf={(value) => models.find((option) => option.value === value)?.label}
            icon="cpu"
            triggerClassName={COMPOSER_TRIGGER}
            placement="top"
            position="start"
            searchable
        />
    );
}
