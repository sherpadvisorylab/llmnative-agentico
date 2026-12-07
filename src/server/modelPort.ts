// CR-038 (architettura §6.8): the model port of the agents on the server, answered with the Cloud keys kept in
// Agentico (`agentico_connections` and the secrets) — the app needs no keys of its own. A model is `provider/model`;
// the accounts of the provider are tried in their order, skipping a key at its monthly limit, and the next one is
// tried when a call fails. Who paid is the account (`provider:account` in the budgets).
import type { AgentRunContext } from '../domain/agentRun';
import type { AgentPaidBy } from '../domain/agentRun';
import type { AgentModelPort } from './agents';
import type { Connections } from './connections';

export type ConnectionsModelPortOptions = {
    connections: Pick<Connections, 'accounts' | 'adapter'>;
    /** The namespace of the connections whose keys pay for a run (absent: no keys, the run is `unavailable`). */
    namespace: (context: AgentRunContext | undefined) => string | undefined;
    /** Whether a key may still pay this month (the budgets of Agentico); absent: always. */
    keyAvailable?: (paidBy: AgentPaidBy, organization?: string) => Promise<boolean>;
    log?: (event: string, details: Record<string, unknown>) => void;
};

/** `provider/model`: the provider and the model as it names it (the rest may hold more slashes). */
export function splitModelReference(reference: string): { provider: string; model: string } | null {
    const at = reference.indexOf('/');
    if (at <= 0 || at === reference.length - 1) return null;
    return { provider: reference.slice(0, at), model: reference.slice(at + 1) };
}

export function createConnectionsModelPort(options: ConnectionsModelPortOptions): AgentModelPort {
    const log = options.log ?? (() => undefined);
    return async (request) => {
        const reference = splitModelReference(request.model);
        if (!reference) throw new Error(`model "${request.model}": provider/model`);
        const namespace = options.namespace(request.context);
        if (!namespace) throw new Error('no connections for this run');
        const accounts = await options.connections.accounts(namespace, reference.provider);
        if (!accounts.length) throw new Error(`no key of ${reference.provider}`);
        let last: unknown = null;
        let limited = 0;
        for (const account of accounts) {
            const paidBy: AgentPaidBy = { provider: reference.provider, account: account.id, kind: 'key' };
            if (options.keyAvailable && !(await options.keyAvailable(paidBy, request.context?.organization))) {
                limited += 1;
                continue;
            }
            try {
                const adapter = await options.connections.adapter(namespace, reference.provider, account.id);
                if (!adapter) continue;
                // The framework has no system prompt in `complete`: the instruction comes first in the message.
                const answer = await adapter.complete({
                    model: reference.model,
                    prompt: `${request.system}\n\n${request.message}`,
                    output: { schema: request.schema as Record<string, unknown>, name: 'answer' },
                    ...(request.effort ? { reasoning: request.effort } : {}),
                });
                if (!answer || answer.type !== 'text' || answer.data === undefined) throw new Error('no structured answer');
                return {
                    output: answer.data,
                    inputTokens: answer.usage?.inputTokens ?? 0,
                    outputTokens: answer.usage?.outputTokens ?? 0,
                    paidBy,
                };
            } catch (failure) {
                last = failure;
                log('agent key failed', { provider: reference.provider, account: account.id, error: String((failure as Error)?.message ?? failure).slice(0, 200) });
            }
        }
        if (!last && limited) throw new Error(`every key of ${reference.provider} is at its monthly limit`);
        throw last instanceof Error ? last : new Error(String(last ?? `no key of ${reference.provider}`));
    };
}
