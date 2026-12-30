// CR-100: the names models.dev gives the models the runner and the apps write as ids (`opencode::claude-sonnet-5-5`).
import { useEffect, useState } from 'react';
import { withModelsDevNames } from '@llmnative/react';

/** CR-100: `provider::model` (the runner) or `provider/model` (the Cloud) → its provider and model. */
export function modelRefOf(value: string): { provider: string; model: string } | null {
    const at = value.indexOf('::');
    if (at > 0) return { provider: value.slice(0, at), model: value.slice(at + 2) };
    const slash = value.indexOf('/');
    return slash > 0 ? { provider: value.slice(0, slash), model: value.slice(slash + 1) } : null;
}

/** CR-100: the names models.dev gives the models of these values (`opencode::claude-sonnet-5-5` → Claude Sonnet 5.5). */
export async function modelNamesOf(values: readonly string[]): Promise<Record<string, string>> {
    const byProvider = new Map<string, Array<{ value: string; model: string }>>();
    for (const value of new Set(values)) {
        const ref = modelRefOf(value);
        if (ref) byProvider.set(ref.provider, [...(byProvider.get(ref.provider) ?? []), { value, model: ref.model }]);
    }
    const names: Record<string, string> = {};
    for (const [provider, items] of byProvider) {
        const named = await withModelsDevNames(provider, items.map((item) => ({ id: item.value, provider, model: item.model, label: item.model }))).catch(() => []);
        for (const model of named) if (model.name) names[model.id] = model.name;
    }
    return names;
}

/** CR-100: the names of these values, filled once models.dev answers (`{}` until then or without an answer). */
export function useModelNames(values: readonly (string | undefined)[]): Record<string, string> {
    const key = [...new Set(values.filter((value): value is string => !!value))].sort().join('\n');
    const [names, setNames] = useState<Record<string, string>>({});
    useEffect(() => {
        if (!key) return;
        let live = true;
        modelNamesOf(key.split('\n')).then((read) => { if (live) setNames(read); }, () => undefined);
        return () => { live = false; };
    }, [key]);
    return names;
}
