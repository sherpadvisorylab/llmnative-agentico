// CR-078 (runner 2.19): the workflows on GitHub issues of the organization, above its workflows, for its admin. The
// connections of its runner (its GitHub App, its memory) as state only — which fields are given, never the values, and
// no page asks for them: the studio that made the GitHub App writes them. The one address its GitHub App calls, with
// "New address"; the events no workflow on took; and the move from the engine of before, step by step.
import React, { useCallback, useEffect, useState } from 'react';
import { ActionButton, Alert, Badge, LoadingButton, interpolate } from '@llmnative/react';
import type { GitHubIssuesConnection, GitHubIssuesMigration, GitHubIssuesState, MigrationStep } from '../domain/runnerPackages';
import type { AgenticoDict } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';
import { CopyButton } from './AgenticoMcpSettings';
import { SheetSection } from './agentSheet';

const errorOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
/** How often the page reads the move again while it runs. */
const POLL_MS = 3000;

const when = (at: string) => {
    const date = new Date(at);
    return Number.isNaN(date.getTime()) ? at : date.toLocaleString();
};

export const stepLabel = (t: AgenticoDict, step: MigrationStep) => ({
    prepare: t.githubIssuesStepPrepare, stop: t.githubIssuesStepStop, webhook: t.githubIssuesStepWebhook,
    start: t.githubIssuesStepStart, reconcile: t.githubIssuesStepReconcile, remove: t.githubIssuesStepRemove,
})[step];

const statusOf = (t: AgenticoDict, status: GitHubIssuesMigration['steps'][number]['status']) => ({
    pending: [t.githubIssuesStepPending, 'light'], running: [t.githubIssuesStepRunning, 'info'], done: [t.githubIssuesStepDone, 'success'],
    failed: [t.githubIssuesStepFailed, 'danger'], skipped: [t.githubIssuesStepSkipped, 'warning'],
} as const)[status];

function ConnectionLine({ t, label, connection }: { t: AgenticoDict; label: string; connection: GitHubIssuesConnection }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm" data-connection={connection.name}>
            <span>{label}</span>
            {connection.complete
                ? <Badge variant="success">{t.githubIssuesComplete}</Badge>
                : <Badge variant="warning">{interpolate(t.githubIssuesMissing, { fields: connection.missing.join(', ') })}</Badge>}
        </div>
    );
}

/** The move as it went: each step, its state and what it said. */
export function MigrationSteps({ t, migration }: { t: AgenticoDict; migration: GitHubIssuesMigration }) {
    return (
        <ol className="flex flex-col gap-1 text-sm" data-migration={migration.status}>
            {migration.steps.map((item) => {
                const [label, variant] = statusOf(t, item.status);
                return (
                    <li key={item.step} className="flex flex-wrap items-center gap-2" data-step={item.step} data-status={item.status}>
                        <Badge variant={variant}>{label}</Badge>
                        <span>{stepLabel(t, item.step)}</span>
                        {item.detail && <span className="break-all text-xs text-muted-foreground">{item.detail}</span>}
                        {item.step === 'webhook' && item.status === 'skipped' && <span className="text-xs text-muted-foreground">{t.githubIssuesWebhookByHand}</span>}
                    </li>
                );
            })}
        </ol>
    );
}

export function AgenticoGitHubIssues({ t, onChanged }: { t: AgenticoDict; onChanged?: () => void }) {
    const { backend } = useAgenticoSettings();
    const client = backend?.packages;
    const [state, setState] = useState<GitHubIssuesState | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<{ text: string; variant: 'success' | 'warning' } | null>(null);
    // CR-083: a move over before this panel opened is one line, its steps behind "Details"; one that ran or ended
    // here stays whole while the panel is open.
    const [movedHere, setMovedHere] = useState(false);
    const [details, setDetails] = useState(false);

    const reload = useCallback(async () => {
        if (!client?.githubIssues) return;
        try {
            setState(await client.githubIssues());
            setError(null);
        } catch (failure) {
            setError(errorOf(failure));
        }
    }, [client]);
    useEffect(() => { void reload(); }, [reload]);
    // While the move runs, read again; once over, the workflows of the page changed with it.
    const running = state?.migration?.status === 'running';
    useEffect(() => {
        if (!running) return undefined;
        setMovedHere(true);
        const timer = setInterval(() => { void reload(); }, POLL_MS);
        return () => { clearInterval(timer); onChanged?.(); };
    }, [running, reload]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!client?.githubIssues || (!state && !error)) return null;

    const rotate = async () => {
        setError(null);
        try {
            const { state: next, followed } = await client.rotateGitHubIssuesWebhook!();
            setState(next);
            setNotice(followed && !followed.ok
                ? { variant: 'warning', text: interpolate(t.workflowRotatedNotFollowed, { detail: followed.detail ?? '' }) }
                : { variant: 'success', text: followed?.ok ? t.workflowRotatedFollowed : t.workflowRotated });
        } catch (failure) {
            setError(errorOf(failure));
        }
    };
    const migrate = async () => {
        setError(null);
        setNotice(null);
        try {
            const migration = await client.migrateGitHubIssues!();
            setMovedHere(true);
            setState((current) => (current ? { ...current, migration } : current));
            // CR-079: over at once: the workflows of the page (and where they are installed) changed with it.
            if (migration.status !== 'running') onChanged?.();
        } catch (failure) {
            setError(errorOf(failure));
        }
    };

    const seeEvents = async () => {
        setError(null);
        try {
            setState(await client.seeGitHubIssuesEvents!());
        } catch (failure) {
            setError(errorOf(failure));
        }
    };

    const migration = state?.migration;
    const events = state?.events;
    // CR-083: only the events beyond those the organization saw; a count lower than that is the runner counting from zero.
    const seenCount = state?.eventsSeen?.unrouted ?? 0;
    const unrouted = !events ? 0 : events.unrouted < seenCount ? events.unrouted : events.unrouted - seenCount;
    const folded = migration?.status === 'done' && !movedHere && !details;
    // CR-079: the contract is a problem while repositories name one the runner does not know now; without that list (a
    // runner that could not say), the count says it as before.
    const contractNow = Boolean(events && events.contract > 0 && (state?.repositoriesToUpdate ? state.repositoriesToUpdate.length > 0 : true));
    return (
        <SheetSection id="github-issues" title={t.githubIssuesTitle} help={t.githubIssuesHelp}>
            <div className="flex flex-col gap-3" data-section="github-issues">
                {state?.reach === 'no-runner' && <p className="text-xs text-muted-foreground">{t.packagesNoRunner}</p>}
                {state?.reach === 'too-old' && <Alert variant="warning">{t.githubIssuesTooOld}</Alert>}
                {state?.reach === 'unreachable' && <Alert variant="warning">{t.githubIssuesUnreachable}</Alert>}
                {state?.connections && (
                    <>
                        <div className="divide-y divide-border rounded-lg border border-border bg-card">
                            <ConnectionLine t={t} label={t.githubIssuesConnectionGithub} connection={state.connections.github} />
                            <ConnectionLine t={t} label={t.githubIssuesConnectionMemory} connection={state.connections.memory} />
                        </div>
                        <p className="text-xs text-muted-foreground">{t.githubIssuesConnectionsHelp}</p>
                        {!state.connections.github.complete && state.moved && <Alert variant="warning">{t.githubIssuesConnectionMissing}</Alert>}
                        <div className="flex flex-col gap-1" data-section="github-issues-webhook">
                            <span className="text-sm font-medium">{t.githubIssuesWebhook}</span>
                            {/* CR-082: the address, and on its line the two things done with it, as icons (their text as tooltip). */}
                            <div className="flex items-center gap-2">
                                {state.webhook
                                    ? <code className="min-w-0 flex-1 break-all text-xs">{state.webhook.url ?? state.webhook.path}</code>
                                    : <span className="min-w-0 flex-1 text-xs text-muted-foreground">{t.githubIssuesWebhookNone}</span>}
                                <div className="flex shrink-0 items-center gap-1">
                                    {state.webhook && <CopyButton iconOnly text={state.webhook.url ?? state.webhook.path} label={t.mcpCopy} copiedLabel={t.mcpCopied} />}
                                    <LoadingButton variant="outline-secondary" icon="refresh-cw" ariaLabel={t.githubIssuesRotate} title={t.githubIssuesRotate} onClick={rotate} />
                                </div>
                            </div>
                            <p className="text-xs text-muted-foreground">{t.githubIssuesWebhookHelp}</p>
                        </div>
                        {events && (unrouted > 0 || contractNow) && (
                            <Alert variant="warning">
                                <div className="flex flex-col gap-1" data-section="github-issues-events">
                                    {unrouted > 0 && (
                                        <div className="flex items-start justify-between gap-2" data-unrouted>
                                            <span>{interpolate(state.eventsSeen ? t.githubIssuesUnroutedNew : t.githubIssuesUnrouted, { count: String(unrouted) })}</span>
                                            {client.seeGitHubIssuesEvents && <span className="shrink-0"><LoadingButton variant="outline-secondary" className="px-2 py-1 text-xs" icon="check" label={t.githubIssuesSeen} onClick={seeEvents} /></span>}
                                        </div>
                                    )}
                                    {/* CR-079: what to do, and on which repositories; gone once they are put right. */}
                                    {contractNow && (state.repositoriesToUpdate?.length
                                        ? <span data-contract-repositories>{interpolate(t.githubIssuesContractRepositories, { repositories: state.repositoriesToUpdate.join(', ') })}</span>
                                        : <span>{interpolate(t.githubIssuesContract, { count: String(events.contract) })}</span>)}
                                    {events.last && ((events.last.reason === 'unrouted' && unrouted > 0) || contractNow) && <span className="text-xs">{interpolate(t.githubIssuesLast, { repository: events.last.repository, at: when(events.last.at) })}</span>}
                                </div>
                            </Alert>
                        )}
                    </>
                )}
                {state && folded && migration && (
                    <div className="flex items-center justify-between gap-2 text-sm" data-section="github-issues-move" data-folded>
                        <span className="text-muted-foreground">{interpolate(t.githubIssuesMovedOn, { at: when(migration.endedAt ?? migration.steps.at(-1)?.at ?? migration.startedAt) })}</span>
                        <ActionButton variant="link" className="p-0 text-xs" label={t.githubIssuesMoveDetails} onClick={() => setDetails(true)} />
                    </div>
                )}
                {state && !folded && (state.toMove.length > 0 || migration) && (
                    <div className="flex flex-col gap-2" data-section="github-issues-move">
                        <span className="text-sm font-medium">{t.githubIssuesMove}</span>
                        {state.toMove.length > 0 && <p className="text-xs text-muted-foreground">{interpolate(t.githubIssuesMoveHelp, { workflows: state.toMove.map((item) => item.name).join(', ') })}</p>}
                        {migration && <MigrationSteps t={t} migration={migration} />}
                        {migration?.status === 'done' && <Alert variant="success">{t.githubIssuesMoveDone}</Alert>}
                        {migration?.status === 'failed' && <Alert variant="danger">{t.githubIssuesMoveFailed}</Alert>}
                        {state.toMove.length > 0 && !running && state.reach === 'ok' && (
                            <span><LoadingButton variant="primary" icon="arrow-right" label={t.githubIssuesMove} onClick={migrate} /></span>
                        )}
                    </div>
                )}
                {notice && <Alert variant={notice.variant}>{notice.text}</Alert>}
                {error && <p className="text-sm text-destructive">{error}</p>}
            </div>
        </SheetSection>
    );
}
