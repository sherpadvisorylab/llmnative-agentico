// CR-076: the parts every sheet of an agent, a tool or a workflow is made of, so that they all look the same whether the
// thing is of the app or a package of another on the runner: a section with its title, the tools one per line, the input
// and the output of the commands.
import React from 'react';
import { ActionButton, interpolate } from '@llmnative/react';
import type { AgenticoDict } from '../i18n';
import { DEFAULT_EFFORT } from '../domain/projectModels';
import { useEffortLabel } from './ModelEffortPicker';
import { FieldTable, fieldsOf } from './schemaFieldTable';
import { useModelNames } from './modelNames';

export function SheetSection({ title, help, label, id, children }: {
    title: React.ReactNode;
    help?: React.ReactNode;
    /** Its name for who does not see the title as text (a region). */
    label?: string;
    id?: string;
    children?: React.ReactNode;
}) {
    return (
        <section className="flex flex-col gap-2" {...(label ? { 'aria-label': label } : {})} {...(id ? { 'data-section': id } : {})}>
            <h4 className="mt-2 text-sm font-semibold">{title}</h4>
            {help && <p className="text-xs text-muted-foreground">{help}</p>}
            {children}
        </section>
    );
}

/** A tool as a person reads it: its name, its id small, what it does. */
export interface ToolLine {
    name: string;
    label: string;
    description?: string;
}

/** Its name opens its sheet, where it has one to open. */
export function ToolTitle({ t, tool, onOpenTool }: { t: AgenticoDict; tool: ToolLine; onOpenTool?: (name: string) => void }) {
    return (
        <>
            {onOpenTool ? <ActionButton variant="link" className="!p-0" label={tool.label} title={interpolate(t.toolOpen, { name: tool.label })} onClick={() => onOpenTool(tool.name)} /> : tool.label}
            {' '}<code className="text-xs text-muted-foreground">{tool.name}</code>
        </>
    );
}

/** The tools something uses, one per line; the name opens its sheet. */
export function ToolLines({ t, tools, onOpenTool }: { t: AgenticoDict; tools: ToolLine[]; onOpenTool?: (name: string) => void }) {
    if (!tools.length) return <p className="text-xs text-muted-foreground">{t.routingNoTools}</p>;
    return (
        <div className="divide-y divide-border rounded-lg border border-border bg-card">
            {tools.map((tool) => (
                <div key={tool.name} className="px-4 py-2.5" data-tool={tool.name}>
                    <div className="text-sm"><ToolTitle t={t} tool={tool} {...(onOpenTool ? { onOpenTool } : {})} /></div>
                    {tool.description && <div className="line-clamp-2 text-xs text-muted-foreground">{tool.description}</div>}
                </div>
            ))}
        </div>
    );
}

/** What an agent recommends: its model with the effort, its threshold. */
export function RecommendedSection({ t, defaults }: { t: AgenticoDict; defaults: { model?: string; effort?: string; threshold?: number } }) {
    const effortLabel = useEffortLabel();
    const names = useModelNames([defaults.model]);
    if (!defaults.model && !defaults.effort && defaults.threshold === undefined) return null;
    return (
        <SheetSection id="recommended" title={t.subagentsRecommended}>
            <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[6rem_minmax(0,1fr)]">
                {(defaults.model || defaults.effort) && <><dt className="text-muted-foreground">{t.subagentsModel}</dt><dd>{recommendedText(defaults, effortLabel, names)}</dd></>}
                {defaults.threshold !== undefined && <><dt className="text-muted-foreground">{t.subagentsThreshold}</dt><dd>{String(defaults.threshold)} <span className="text-muted-foreground">· {t.subagentsThresholdHelp}</span></dd></>}
            </dl>
        </SheetSection>
    );
}

/** CR-071: a model as the runner (`provider::model`) names it, by its name, with its effort; none: "—". CR-100: by the
 * name models.dev gives it when `names` has it ("Claude Sonnet 5.5"), else by its id. */
export function recommendedText(defaults: { model?: string; effort?: string } | undefined, effortLabel: ReturnType<typeof useEffortLabel>, names: Record<string, string> = {}): string {
    if (!defaults?.model && !defaults?.effort) return '—';
    const effort = effortLabel((defaults.effort ?? DEFAULT_EFFORT) as Parameters<typeof effortLabel>[0]);
    return defaults.model ? `${names[defaults.model] ?? defaults.model.split('::')[1] ?? defaults.model} · ${effort}` : effort;
}

/** The commands of an agent, each with its input and its output. `prefix`: how the chat calls them (`/redirects`). */
export function CommandSections({ t, commands, prefix }: {
    t: AgenticoDict;
    commands: Array<{ name: string; summary: string; inputSchema: Record<string, unknown>; outputSchema: Record<string, unknown> }>;
    prefix?: string;
}) {
    return (
        <>
            {commands.map((command) => (
                <section key={command.name} className="flex flex-col gap-2" data-command={command.name}>
                    <h4 className="mt-2 text-sm font-semibold">{t.subagentsCommand} <span className="font-mono">{prefix ? `${prefix} ${command.name}` : command.name}</span></h4>
                    <p className="text-xs text-muted-foreground">{command.summary}</p>
                    <p className="text-xs font-medium">{t.packagesInput}</p>
                    <FieldTable t={t} fields={fieldsOf(command.inputSchema)} />
                    <p className="text-xs font-medium">{t.packagesOutput}</p>
                    <FieldTable t={t} fields={fieldsOf(command.outputSchema)} />
                </section>
            ))}
        </>
    );
}

/** "1 tool", "3 tools". */
export const toolCount = (t: AgenticoDict, count: number) => (count === 0 ? t.routingNoTools : count === 1 ? t.toolsOne : interpolate(t.toolsCount, { count: String(count) }));
