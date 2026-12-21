// #44 (runner 2.14): the workers of the machine of a runner, in its sheet, for whoever administers it (the platform, or
// the admin of an organization that owns it, as its update; on a shared machine they hold for all): how many agents of the runs work at once, the memory and the cores of each, what the
// machine suggests and where each value comes from. Saved on the runner, they hold for the next agent, no restart.
// CR-082: saved with the Save of the sheet, with the rest of it (`onChange` says what the fields hold).
import React, { useEffect, useState } from 'react';
import { ActionButton, Alert, Form, Input, String as TextInput, interpolate } from '@llmnative/react';
import type { AgenticoBackend, AgenticoRunnerLimits, AgenticoRunnerLimitsPatch } from '../backend/agenticoBackend';
import { suggestedWorkers, workersValid, type RunnerMachineInfo } from '../domain/runnerWorkers';
import { useAgenticoI18n } from '../i18n';

const GB = 1024 ** 3;
const reason = (failure: unknown) => (failure instanceof Error ? failure.message : String(failure));
type Draft = { maxRuns: string; agentMemory: string; agentCpus: string };

const draftOf = (limits: AgenticoRunnerLimits): Draft => ({
    maxRuns: limits.maxRuns == null ? '' : String(limits.maxRuns),
    agentMemory: limits.agentMemory ?? '',
    agentCpus: limits.agentCpus == null ? '' : String(limits.agentCpus),
});

/** What the fields say: a value, or null (empty: back to the environment of the runner). */
function patchOf(draft: Draft): AgenticoRunnerLimitsPatch {
    const number = (text: string) => (text.trim() === '' ? null : Number(text.replace(',', '.')));
    return { maxRuns: number(draft.maxRuns), agentMemory: draft.agentMemory.trim() === '' ? null : draft.agentMemory.trim().toLowerCase(), agentCpus: number(draft.agentCpus) };
}

/** CR-082: what the fields of the workers hold, for the Save of the sheet: changed, valid, what to send. */
export type RunnerWorkersDraft = { dirty: boolean; valid: boolean; patch: AgenticoRunnerLimitsPatch };

export function AgenticoRunnerWorkers({ backend, runnerId, machine, onChange }: {
    backend: AgenticoBackend;
    runnerId: string;
    /** What the runner says of its machine, for the values it suggests. */
    machine?: RunnerMachineInfo;
    /** CR-082: the fields as they are now (null until the values are read), saved by the sheet. */
    onChange?: (draft: RunnerWorkersDraft | null) => void;
}) {
    const t = useAgenticoI18n();
    const [limits, setLimits] = useState<AgenticoRunnerLimits | null>(null);
    const [tooOld, setTooOld] = useState(false);
    const [draft, setDraft] = useState<Draft>({ maxRuns: '', agentMemory: '', agentCpus: '' });
    /** The fields are rebuilt when their values come from elsewhere (read, suggested, put back). */
    const [formKey, setFormKey] = useState(0);
    const [error, setError] = useState<string | null>(null);

    const show = (read: AgenticoRunnerLimits) => {
        setLimits(read);
        setDraft(draftOf(read));
        setFormKey((value) => value + 1);
    };
    useEffect(() => {
        let live = true;
        backend.runnerLimits.get(runnerId).then((read) => { if (live) show(read); }, (failure) => {
            if (!live) return;
            if (reason(failure) === 'RUNNER_TOO_OLD') setTooOld(true);
            else setError(reason(failure));
        });
        return () => { live = false; };
    }, [backend, runnerId]);
    useEffect(() => {
        if (!onChange) return;
        if (!limits) {
            onChange(null);
            return;
        }
        const patch = patchOf(draft);
        const before = draftOf(limits);
        onChange({ dirty: draft.maxRuns !== before.maxRuns || draft.agentMemory !== before.agentMemory || draft.agentCpus !== before.agentCpus, valid: workersValid(patch), patch });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [limits, draft]);
    // Gone from the sheet (the runner updating): nothing of it to save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => () => onChange?.(null), []);

    const title = <span className="text-sm font-medium text-foreground">{t.runnerWorkersTitle}</span>;
    if (tooOld) {
        return (
            <section className="flex flex-col gap-2" data-section="runner-workers">
                {title}
                <Alert variant="warning">{t.runnerWorkersTooOld}</Alert>
            </section>
        );
    }
    if (!limits) return error ? <section className="flex flex-col gap-2" data-section="runner-workers">{title}<Alert variant="danger">{error}</Alert></section> : null;

    const anySaved = Object.values(limits.source).includes('saved');
    const suggestion = machine && machine.cpus > 0 && machine.availableBytes > 0 ? suggestedWorkers(machine) : null;
    const fromOf = (field: keyof AgenticoRunnerLimits['source']) => (limits.source[field] === 'saved' ? t.runnerWorkersFrom_saved : limits.source[field] === 'environment' ? t.runnerWorkersFrom_environment : t.runnerWorkersFrom_none);

    // CR-082: the values in the fields; the Save of the sheet sends them.
    const put = (next: Draft) => {
        setDraft(next);
        setFormKey((value) => value + 1);
    };
    /**
     * Under each field: what is wrong with its value (alone, as the runner checks it), else where it comes from. In the
     * feedback: the error of a validator shows only when a Form is submitted, and these fields are saved by the sheet.
     */
    const under = (field: keyof Draft, message: string) => (workersValid(patchOf({ maxRuns: '', agentMemory: '', agentCpus: '', [field]: draft[field] })) ? fromOf(field) : message);
    const change = (field: keyof Draft) => ({ value }: { value?: unknown }) => {
        setDraft((current) => ({ ...current, [field]: value === undefined || value === null ? '' : String(value) }));
    };

    return (
        <section className="flex flex-col gap-2 rounded-lg border border-border p-3" data-section="runner-workers">
            {title}
            <p className="text-xs text-muted-foreground">{t.runnerWorkersHelp}</p>
            {machine && (
                <p className="text-xs" data-machine>
                    {interpolate(t.runnerWorkersMachine, { total: String(Math.round(machine.totalBytes / GB)), free: String(Math.round(machine.availableBytes / GB)), cpus: String(machine.cpus) })}
                </p>
            )}
            {error && <Alert variant="danger">{error}</Alert>}
            <Form key={formKey} appearance="empty" showNotice={false} defaultValues={draft} onSubmit={() => false}>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Input name="maxRuns" type="number" min={1} max={1000} step={1} label={t.runnerWorkersCount} placeholder={t.runnerWorkersFrom_none} feedback={under('maxRuns', t.runnerWorkersCountInvalid)} onChange={change('maxRuns')} />
                    <TextInput name="agentMemory" label={t.runnerWorkersMemory} placeholder="3g" feedback={under('agentMemory', t.runnerWorkersMemoryInvalid)} onChange={change('agentMemory')} />
                    <Input name="agentCpus" type="number" min={0.5} max={64} step={0.5} label={t.runnerWorkersCpus} placeholder={t.runnerWorkersFrom_none} feedback={under('agentCpus', t.runnerWorkersCpusInvalid)} onChange={change('agentCpus')} />
                </div>
            </Form>
            <p className="text-xs text-muted-foreground">{t.runnerWorkersEmpty}</p>
            {suggestion && (
                <p className="text-xs text-muted-foreground" data-suggested>
                    {interpolate(t.runnerWorkersSuggested, { count: String(suggestion.maxRuns), memory: suggestion.agentMemory, cpus: String(suggestion.agentCpus) })}
                </p>
            )}
            {(suggestion || anySaved) && (
                <div className="flex flex-wrap items-center gap-2">
                    {suggestion && <ActionButton variant="link" label={t.runnerWorkersSuggest} onClick={() => put({ maxRuns: String(suggestion.maxRuns), agentMemory: suggestion.agentMemory, agentCpus: String(suggestion.agentCpus) })} />}
                    {/* Empty fields: the Save of the sheet takes them back to the environment of the runner. */}
                    {anySaved && <ActionButton variant="link" label={t.runnerWorkersReset} onClick={() => put({ maxRuns: '', agentMemory: '', agentCpus: '' })} />}
                </div>
            )}
        </section>
    );
}
