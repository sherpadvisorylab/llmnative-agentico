// CR-091: the definition a sub agent runs with: for an agent chat of a package (`SubagentManifest.agentChat`), its own
// with the executor of Agentico on that chat (through the server of the settings); for any other, its own.
import { useMemo } from 'react';
import { createAgentChatExecutor } from '../backend/agentChatExecutor';
import type { AgentDefinition } from '../domain/agentDefinition';
import type { SubagentManifest } from '../domain/subagentManifest';
import { useAgenticoI18n } from '../i18n';
import { useAgenticoSettings } from './AgenticoSettingsContext';

export function useSubagentDefinition<TParams, TContext, TResult>(manifest: SubagentManifest<TParams, TContext, TResult>): AgentDefinition<TParams, TContext, TResult> {
    const { backend } = useAgenticoSettings();
    const chats = backend?.agentChats;
    const t = useAgenticoI18n();
    return useMemo(() => {
        const chat = manifest.agentChat;
        if (!chat || !chats) return manifest.definition;
        const definition = manifest.definition;
        const raw = (params: TParams) => params as unknown as Record<string, unknown>;
        return {
            ...definition,
            executor: createAgentChatExecutor<TParams, TContext, TResult>({
                package: chat.package,
                client: chats,
                chatId: (params) => manifest.chatEntityId?.(raw(params)),
                ...(definition.modelProject ? { project: (params: TParams) => definition.modelProject!(params) } : {}),
                // CR-094: the approvals of the tools that wait for the person, and the cards of the app.
                ...(chat.describeApproval ? { describeApproval: (tool: string, input: Record<string, unknown>) => chat.describeApproval!(tool, input) } : {}),
                ...(chat.cardOf ? { cardOf: (tool: string, output: unknown) => chat.cardOf!(tool, output) } : {}),
                labels: {
                    approvalHeader: t.approvalHeader, approve: t.approve, reject: t.reject, approveQuestion: t.approveQuestion, approvalWaitsUntil: t.approvalWaitsUntil,
                    approvalApproved: t.approvalApproved, approvalApprovedBy: t.approvalApprovedBy, approvalRejected: t.approvalRejected, approvalRejectedBy: t.approvalRejectedBy, approvalExpired: t.approvalExpired,
                },
            }),
        };
    }, [manifest, chats, t]);
}
