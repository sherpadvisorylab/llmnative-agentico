// CR-056: the card of a run on the runner in the chat. It follows the run by itself, from where its stream was: what it
// does (the tools it calls), the writes it holds with Approve / Reject, Cancel while it is not over, then its outcome.
// Saved with the chat as it changes (`onCardUpdate`), so a chat opened again shows the outcome, or follows the run again
// from its last event. In the background, the model hears the outcome with the next message. CR-058: once an agent gave
// its result, the card offers where it may go, as a run in the foreground does (the destinations of its package, the
// components open of its twin of the browser, JSON); the ones applied are saved with the card.
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActionButton, Badge, Card, ChatMarkdown, Input, LoadingButton, interpolate } from '@llmnative/react';
import { isRunSettled, type AgentRun } from '../domain/agentRun';
import { chatPackageId, chatPackagesVersion, fieldsText, followRun, getChatPackagesClient, notifyRunDecided, runCardData, subscribeChatPackages, withRun, type ChatRunCardData } from '../domain/chatPackages';
import { componentSubagentOf, findSubagentManifest, resultMetaOf } from '../domain/subagentRegistry';
import type { SubagentManifest } from '../domain/subagentManifest';
import { useAgentico } from './AgenticoContext';
import { buildLiveAnchorDestination } from './liveAnchorDestination';
import { ResultDestinationPicker } from './ResultDestinationPicker';
import type { AgentCardPart } from '../domain/messageParts';
import { useAgenticoI18n, type AgenticoDict } from '../i18n';
import type { AgentActivityLogQuestions } from './AgentActivityLog';
import type { AgentActivityEntry } from './useAgent';

/** Over: nothing more comes (waiting for a person is not over). */
const over = (status: AgentRun['status']) => isRunSettled(status) && status !== 'needs-approval';

function statusOf(t: AgenticoDict, data: ChatRunCardData): { label: string; variant: 'info' | 'light' | 'success' | 'warning' | 'danger' } {
    switch (data.status) {
        case 'queued': return { label: t.packagesRunQueued, variant: 'light' };
        case 'running': return { label: t.packagesRunRunning, variant: 'info' };
        case 'needs-approval': return { label: t.packagesRunNeedsApproval, variant: 'warning' };
        case 'cancelled': return { label: t.packagesRunCancelled, variant: 'light' };
        case 'error': return { label: interpolate(t.packagesRunFailed, { error: data.error ?? 'error' }), variant: 'danger' };
        case 'below-threshold': return { label: t.packagesChatBelowThreshold, variant: 'warning' };
        default: return { label: typeof data.confidence === 'number' ? interpolate(t.packagesChatConfidence, { percent: String(Math.round(data.confidence * 100)) }) : t.packagesRunDone, variant: 'success' };
    }
}

/** What the model hears of a run in the background once it is over. */
function noteOf(data: ChatRunCardData): string {
    const result = data.result !== undefined ? ` — result: ${JSON.stringify(data.result).slice(0, 2000)}` : '';
    return `[The run in the background "${data.label}" (${data.runId}) ended: ${data.status}${data.error ? ` (${data.error})` : ''}${result}]`;
}

/** CR-058: where the result of an agent on the runner may go, from its card (as from a run in the foreground). */
function RunDestinations({ manifest, data, onApplied }: { manifest: SubagentManifest<any, any, any>; data: ChatRunCardData; onApplied: (destinationId: string) => void }) {
    const sidebar = useAgentico();
    const twin = componentSubagentOf(manifest.id);
    const anchors = sidebar.componentAnchors.filter((anchor) => anchor.subagentId === twin && anchor.onResult);
    const pinned = sidebar.componentAnchors.find((anchor) => anchor.subagentId === twin && anchor.pinnedEntityId)?.pinnedEntityId;
    const meta = resultMetaOf(manifest.id, { input: data.input ?? {}, ...(data.command ? { command: data.command } : {}) }, pinned);
    const live = buildLiveAnchorDestination(anchors, meta, sidebar.task?.id ?? '');
    return (
        <ResultDestinationPicker
            manifest={manifest} result={data.result} meta={meta}
            initiallyApplied={data.applied} onApplied={(destinationId) => onApplied(destinationId)}
            {...(live ? { extraDestinations: [live] } : {})}
        />
    );
}

export function RunnerRunCard({ entry, part, questions }: { entry: AgentActivityEntry; part: AgentCardPart; questions?: AgentActivityLogQuestions }) {
    const t = useAgenticoI18n();
    const saved = runCardData(part)!;
    const [data, setData] = useState<ChatRunCardData>(saved);
    const [rejecting, setRejecting] = useState(false);
    const [reason, setReason] = useState('');
    const [failure, setFailure] = useState<string | null>(null);
    const client = getChatPackagesClient();
    // The last state saved with the chat: saved again only when it says something new.
    const savedStatus = useRef(saved.status);
    const save = (next: ChatRunCardData, force = false) => {
        if (!questions?.onCardUpdate) return;
        const changed = force || next.status !== savedStatus.current || (next.writes?.length ?? 0) !== (saved.writes?.length ?? 0);
        if (!changed) return;
        savedStatus.current = next.status;
        const ended = over(next.status);
        questions.onCardUpdate(entry.id, part.id, {
            data: { agenticoRun: next },
            ...(ended ? { outcome: { status: next.status === 'error' ? 'error' as const : next.status === 'cancelled' ? 'dismissed' as const : 'done' as const, text: statusOf(t, next).label } } : {}),
        }, ended && next.background && !force ? noteOf(next) : undefined);
    };

    // Follows the run while it is not over: from its last event, again after a cut, after a decision on its writes.
    useEffect(() => {
        if (!client?.runEvents || !client.getRun || over(saved.status) || part.outcome) return;
        const controller = new AbortController();
        void followRun(client, saved, {
            signal: controller.signal,
            onData: (next) => { setData(next); save(next); },
        }).then((run) => setData((now) => {
            const next = withRun(now, run);
            save(next);
            return next;
        })).catch(() => undefined);
        return () => controller.abort();
        // Once per card: the run is followed from what the chat kept.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [client, saved.runId]);

    const act = async (work: () => Promise<AgentRun>) => {
        setFailure(null);
        try {
            const run = await work();
            const next = withRun(data, run);
            setData(next);
            save(next);
            notifyRunDecided(data.runId);
        } catch (error) {
            setFailure(error instanceof Error ? error.message : String(error));
        }
    };

    const status = statusOf(t, data);
    // CR-058: the subagent of the package, once the chat has it (the packages are read again after a reload).
    useSyncExternalStore(subscribeChatPackages, chatPackagesVersion);
    const manifest = data.kind === 'agent' && data.status === 'ok' && data.result !== undefined ? findSubagentManifest(chatPackageId(data.name)) : undefined;
    const applied = (destinationId: string) => {
        const next = { ...data, applied: [...new Set([...(data.applied ?? []), destinationId])] };
        setData(next);
        save(next, true);
    };
    const pending = (data.writes ?? []).filter((write) => write.status === 'pending' || !write.status);
    const writeLabel = (write: NonNullable<ChatRunCardData['writes']>[number]) => ({
        pending: t.packagesRunWritePending, done: t.packagesRunWriteDone, failed: t.packagesRunWriteFailed, rejected: t.packagesRunWriteRejected,
    })[write.status ?? 'pending'];
    const running = !over(data.status);
    return (
        <Card
            headerClassName="flex items-center justify-between gap-2 px-3 py-2"
            bodyClassName="space-y-2 px-3 py-2"
            header={(
                <>
                    <span className="min-w-0 text-xs font-semibold text-foreground">{data.label}</span>
                    <span className="flex items-center gap-1">
                        {data.background && <Badge variant="light">{t.packagesRunBackground}</Badge>}
                        <Badge variant={status.variant}>{status.label}</Badge>
                    </span>
                </>
            )}
            footer={running && client ? (
                <div className="flex items-center gap-1 px-3 py-2">
                    <LoadingButton icon="x" label={t.packagesRunCancel} variant="outline-secondary" onClick={() => act(() => client.cancelRun!(data.runId))} />
                    {data.status === 'needs-approval' && pending.length > 0 && !rejecting && (
                        <span className="ms-auto flex items-center gap-1">
                            <ActionButton label={t.packagesRunReject} variant="outline-danger" onClick={() => setRejecting(true)} />
                            <LoadingButton icon="check" label={t.packagesRunApprove} variant="primary" onClick={() => act(() => client.approveRun!(data.runId))} />
                        </span>
                    )}
                </div>
            ) : undefined}
        >
            {(data.tools ?? []).length > 0 && (
                <ul className="space-y-0.5 text-xs text-muted-foreground">
                    {data.tools!.map((tool) => (
                        <li key={tool.id}>
                            {tool.status === 'running' ? '…' : tool.status === 'error' ? '✗' : tool.status === 'held' ? '⏸' : '✓'} {tool.tool}
                        </li>
                    ))}
                </ul>
            )}
            {(data.writes ?? []).map((write, index) => (
                <div key={write.id ?? index} className="rounded border border-border px-2 py-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{write.tool}</span>
                        <Badge variant={write.status === 'done' ? 'success' : write.status === 'failed' || write.status === 'rejected' ? 'danger' : 'warning'}>{writeLabel(write)}</Badge>
                    </div>
                    <ChatMarkdown content={`\`\`\`json\n${JSON.stringify(write.input, null, 2)}\n\`\`\``} className="break-words text-xs" />
                    {write.reason && <p className="text-muted-foreground">{write.reason}</p>}
                </div>
            ))}
            {rejecting && client && (
                <div className="flex items-end gap-2">
                    <Input name={`reason-${data.runId}`} label={t.packagesRunRejectReason} maxLength={500} onChange={({ value }) => setReason(String(value ?? ''))} />
                    <LoadingButton label={t.packagesRunReject} variant="outline-danger" onClick={async () => { await act(() => client.rejectRun!(data.runId, reason.trim() || undefined)); setRejecting(false); }} />
                </div>
            )}
            {over(data.status) && data.result !== undefined && <ChatMarkdown content={fieldsText(data.result)} className="break-words text-xs leading-relaxed text-foreground" />}
            {over(data.status) && data.reason && <p className="text-xs text-muted-foreground">{data.reason}</p>}
            {manifest && <RunDestinations manifest={manifest} data={data} onApplied={applied} />}
            {failure && <p className="text-xs text-destructive">{failure}</p>}
        </Card>
    );
}
