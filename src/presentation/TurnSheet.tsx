// CR-068: the technical sheet of the work of an agent, opened from its name: the model, who paid and how (a
// subscription: a fixed cost, the cost the runner gives is what it would have cost, not paid), the tokens, the time
// and the cost. The same for a turn of the agent of the chat and for a run of an agent of a workflow.
import React from 'react';
import { DescriptionList, Dropdown, useI18n } from '@llmnative/react';
import type { AgentRunOutcome } from '../domain/agentDefinition';
import { durationText, type ObjectRun } from '../domain/objectRuns';
import { providerName } from '../backend/runnerHarness';
import { money } from './activityFormat';
import { useModelNames } from './modelNames';
import { useAgenticoI18n } from '../i18n';

export interface TurnSheetValue {
    model?: string;
    /** CR-101: for an alias of Claude Code, the model it ran as in this turn (runner 2.28). */
    resolvedModel?: string;
    provider?: string;
    account?: string;
    kind?: 'subscription' | 'key';
    inputTokens?: number;
    outputTokens?: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    reasoningTokens?: number;
    costUsd?: number;
    durationMs?: number;
}

/** The sheet of a turn of the agent of the chat. */
export function sheetOfOutcome(outcome: AgentRunOutcome): TurnSheetValue {
    const paidBy = outcome.paidBy;
    const usage = outcome.usage;
    return {
        ...(outcome.model ? { model: outcome.model } : {}),
        ...(outcome.resolvedModel ? { resolvedModel: outcome.resolvedModel } : {}),
        ...(paidBy ? { provider: paidBy.providerLabel ?? providerName(paidBy.provider), kind: paidBy.kind, ...(paidBy.accountLabel ? { account: paidBy.accountLabel } : {}) } : {}),
        ...(usage ? {
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            ...(usage.cacheReadTokens ? { cacheReadTokens: usage.cacheReadTokens } : {}),
            ...(usage.cacheWriteTokens ? { cacheWriteTokens: usage.cacheWriteTokens } : {}),
            ...(usage.reasoningTokens ? { reasoningTokens: usage.reasoningTokens } : {}),
            ...(typeof usage.costUsd === 'number' ? { costUsd: usage.costUsd } : {}),
        } : {}),
    };
}

/** The sheet of a run of an agent of a workflow (its row in the activity log). */
export function sheetOfRun(run: ObjectRun): TurnSheetValue {
    const costUsd = run.paidBy?.kind === 'subscription' ? run.costUsd : run.cost ?? run.costUsd;
    return {
        ...(run.model ? { model: run.model } : {}),
        ...(run.resolvedModel ? { resolvedModel: run.resolvedModel } : {}),
        ...(run.paidBy ? { provider: providerName(run.paidBy.provider), kind: run.paidBy.kind } : {}),
        ...(run.inputTokens ? { inputTokens: run.inputTokens } : {}),
        ...(run.outputTokens ? { outputTokens: run.outputTokens } : {}),
        ...(typeof costUsd === 'number' ? { costUsd } : {}),
        ...(run.durationMs ? { durationMs: run.durationMs } : {}),
    };
}

/** Whether a sheet says anything. */
export const sheetSays = (sheet: TurnSheetValue) => Object.keys(sheet).length > 0;

export function TurnSheet({ sheets }: { sheets: readonly TurnSheetValue[] }) {
    const t = useAgenticoI18n();
    const { locale } = useI18n();
    const count = (n: number | undefined) => (n ? n.toLocaleString(locale) : undefined);
    const names = useModelNames(sheets.map((sheet) => (sheet.resolvedModel ? resolvedRef(sheet.resolvedModel) : undefined)));
    return (
        <div className="w-80 max-w-[85vw] space-y-3 px-3 py-2 text-xs" data-turn-sheet="">
            {sheets.map((sheet, index) => {
                const subscription = sheet.kind === 'subscription';
                const rows = [
                    { label: t.turnSheetModel, value: modelValue(sheet, names) },
                    { label: t.turnSheetProvider, value: sheet.provider },
                    { label: t.turnSheetAccount, value: sheet.account },
                    { label: t.turnSheetBilling, value: sheet.kind ? (subscription ? t.turnSheetSubscription : t.turnSheetPayPerUse) : undefined },
                    { label: t.turnSheetInput, value: count(sheet.inputTokens) },
                    { label: t.turnSheetOutput, value: count(sheet.outputTokens) },
                    { label: t.turnSheetCacheRead, value: count(sheet.cacheReadTokens) },
                    { label: t.turnSheetCacheWrite, value: count(sheet.cacheWriteTokens) },
                    { label: t.turnSheetReasoning, value: count(sheet.reasoningTokens) },
                    { label: t.turnSheetDuration, value: sheet.durationMs ? durationText(sheet.durationMs) : undefined },
                    // A subscription does not pay per run: what the runner says it cost is shown apart, as not paid.
                    { label: subscription ? t.turnSheetCostNotional : t.turnSheetCost, value: sheet.costUsd ? money(sheet.costUsd, locale) : undefined },
                ].filter((row) => row.value);
                return (
                    <div key={index} className={index > 0 ? 'border-t border-border pt-3' : ''}>
                        <DescriptionList labelWidth="9rem" items={rows} />
                    </div>
                );
            })}
        </div>
    );
}

/** CR-101: the model an alias of Claude Code ran as, as models.dev knows it. */
const resolvedRef = (id: string) => `claude-code::${id}`;

/**
 * CR-101: the model of a turn: the one an alias ran as, by its name (else its id), with the alias small next to it; a turn
 * without it (before runner 2.28, or not an alias): the model as chosen.
 */
export function modelValue(sheet: Pick<TurnSheetValue, 'model' | 'resolvedModel'>, names: Record<string, string>): React.ReactNode {
    if (!sheet.resolvedModel) return sheet.model;
    const label = names[resolvedRef(sheet.resolvedModel)] ?? sheet.resolvedModel;
    return sheet.model && sheet.model !== sheet.resolvedModel
        ? <span data-model={sheet.resolvedModel}>{label} <span className="text-muted-foreground">{sheet.model}</span></span>
        : <span data-model={sheet.resolvedModel}>{label}</span>;
}

/** The name of an agent: it opens its technical sheet when there is one. */
export function SheetName({ name, sheets, className }: { name: string; sheets: readonly TurnSheetValue[]; className: string }) {
    const t = useAgenticoI18n();
    const said = sheets.filter(sheetSays);
    if (!said.length) return <span className={className}>{name}</span>;
    return (
        <Dropdown
            trigger={name}
            header={t.turnSheetTitle}
            closeOnSelect={false}
            placement="auto"
            triggerClassName={`${className} rounded underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
        >
            <TurnSheet sheets={said} />
        </Dropdown>
    );
}
