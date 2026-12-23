// CR-091: the definition a sub agent runs with: for an agent chat of a package (`SubagentManifest.agentChat`), its own
// with the executor of Agentico on that chat (through the server of the settings); for any other, its own.
import { useMemo } from 'react';
import { createAgentChatExecutor } from '../backend/agentChatExecutor';
import type { AgentDefinition } from '../domain/agentDefinition';
import type { SubagentManifest } from '../domain/subagentManifest';
import { useAgenticoSettings } from './AgenticoSettingsContext';

export function useSubagentDefinition<TParams, TContext, TResult>(manifest: SubagentManifest<TParams, TContext, TResult>): AgentDefinition<TParams, TContext, TResult> {
    const { backend } = useAgenticoSettings();
    const chats = backend?.agentChats;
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
            }),
        };
    }, [manifest, chats]);
}
