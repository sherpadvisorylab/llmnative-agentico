// CR-024: the harness of the host (`<AgenticoProvider harness>`), read by useAgent and by the composer that starts a chat.
import { createContext, useContext } from 'react';
import type { AgenticoHarness } from '../domain/harness';
import type { AgentEffort } from '../domain/projectModels';

export const AgenticoHarnessContext = createContext<AgenticoHarness | null>(null);

/** The harness of the host; null without one. */
export function useAgenticoHarness(): AgenticoHarness | null {
    return useContext(AgenticoHarnessContext);
}

/** CR-074: the model and effort the chats start with when the organization has them on the Cloud; null otherwise. */
export type CloudChat = { model?: string; reasoning?: AgentEffort };
/**
 * CR-074: the runner of the background work while the chats are on the Cloud, for the subagents of a project of the app
 * only (`modelProject`): their model is resolved there, and they may have none of the catalog. Null otherwise.
 */
export const AgenticoProjectHarnessContext = createContext<AgenticoHarness | null>(null);
export const AgenticoCloudChatContext = createContext<CloudChat | null>(null);
export const useCloudChat = (): CloudChat | null => useContext(AgenticoCloudChatContext);
