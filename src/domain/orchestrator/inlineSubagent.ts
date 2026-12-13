// CR-060: a sub agent in line in the chat, as the chatbots of the field call one: a tool call of the orchestrator that
// runs it now, shows its card in the chat while it works and answers the model with its outcome, in the same turn. Today
// the agents on the runner (packages, CR-055/056): the card of their run follows it by itself (steps, writes to approve,
// outcome, destinations). The sub agents of the browser with a report or components of the page stay steps (CR-033).
import { z } from 'zod';
import type { AgentToolWork } from '../agentDefinition';
import type { SubagentManifest } from '../subagentManifest';
import { isPackageSubagent } from '../subagentRegistry';

/** What a sub agent run in line answers the model. */
export const inlineOutcomeSchema = z.object({
    status: z.enum(['ok', 'queued', 'error']).describe('ok: it ran and this is its result; queued: launched in the background (its card follows it); error: it did not run'),
    result: z.unknown().optional().describe('What it produced (ok)'),
    reason: z.string().optional().describe('What it says of its result, or where it is'),
    error: z.string().optional().describe('Why it did not run (error)'),
});
export type InlineOutcome = z.infer<typeof inlineOutcomeSchema>;

/**
 * Whether a sub agent runs in line: one answer (not a chat of its own) from an executor — an agent on the runner, or a
 * sub agent of the app that says `inline` (e.g. a role of a workflow, run through it).
 */
export function runsInline(manifest: SubagentManifest<any, any, any>): boolean {
    return (isPackageSubagent(manifest.id) || manifest.inline === true) && Boolean(manifest.definition.executor) && !manifest.definition.conversational;
}

/** Runs a sub agent in line with the parameters the orchestrator collected; its card shown once, as it starts. */
export async function runInline(manifest: SubagentManifest<any, any, any>, collected: Record<string, unknown>, work?: AgentToolWork): Promise<InlineOutcome> {
    const executor = manifest.definition.executor!;
    const signal = work?.signal ?? new AbortController().signal;
    let shown = false;
    try {
        const turn = await executor.turn({
            params: manifest.toParams(collected),
            context: {},
            text: '',
            first: true,
            signal,
            onText: () => undefined,
            onReasoning: () => undefined,
            onStep: () => undefined,
            // An agent in line asks nothing: what it needs the orchestrator collected before calling it.
            onQuestions: () => Promise.reject(new Error('an agent in line asks no questions')),
            onCard: (card) => {
                if (shown) return;
                shown = true;
                work?.card(card);
            },
        });
        const failed = turn.outcome?.status === 'failed' || turn.outcome?.status === 'no-credit';
        if (failed) return { status: 'error', error: turn.text };
        const launched = turn.result && typeof turn.result === 'object' && 'runId' in (turn.result as Record<string, unknown>) && (collected.input as Record<string, unknown> | undefined)?.background === true;
        if (launched) return { status: 'queued', reason: turn.text };
        return { status: 'ok', ...(turn.result !== undefined ? { result: turn.result } : {}), ...(turn.text ? { reason: turn.text } : {}) };
    } catch (error) {
        return { status: 'error', error: error instanceof Error ? error.message : String(error) };
    }
}
