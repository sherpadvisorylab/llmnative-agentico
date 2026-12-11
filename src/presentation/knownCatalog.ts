// The subagents and the data-collection tools the app registers, as the pages of the panel list them (Subagents, Tools,
// Pages, MCP). The tools are only listed, never run.
import { useMemo } from 'react';
import { proxyFetch } from '@llmnative/react';
import type { AgentTool } from '../domain/agentDefinition';
import { getSubagentRegistry } from '../domain/subagentRegistry';
import { createCrossAgentTools } from '../domain/crossAgentTools';

export interface KnownSubagent { id: string; label: string; description: string; icon?: string; version?: string; onlyWhenAnchored?: boolean; crossAgentToolIds?: string[] }
export interface Known {
    subagents: KnownSubagent[];
    tools: Array<Pick<AgentTool, 'name' | 'description' | 'inputSchema' | 'outputSchema' | 'effect'>>;
    toolNames: string[];
}

/** The subagents and the data-collection tools the host registers. The tools are only listed, never run. */
export function useKnown(): Known {
    return useMemo(() => {
        const subagents = getSubagentRegistry().map((m) => ({ id: m.id, label: m.label, description: m.description, icon: m.icon, ...(m.version ? { version: m.version } : {}), onlyWhenAnchored: m.onlyWhenAnchored, crossAgentToolIds: m.crossAgentToolIds }));
        const tools = createCrossAgentTools({ attachmentsRef: undefined, collected: {}, proxyFetch }).map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema, outputSchema: tool.outputSchema, effect: tool.effect }));
        return { subagents, tools, toolNames: tools.map((tool) => tool.name) };
    }, []);
}
