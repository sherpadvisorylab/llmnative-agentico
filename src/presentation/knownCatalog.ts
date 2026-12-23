// The subagents and the data-collection tools the app registers, as the pages of the panel list them (Subagents, Tools,
// Pages, MCP). The tools are only listed, never run.
import { useEffect, useMemo, useState } from 'react';
import { proxyFetch } from '@llmnative/react';
import type { AgentTool } from '../domain/agentDefinition';
import type { SubagentManifest } from '../domain/subagentManifest';
import { getChatSubagents, getSubagentRegistry } from '../domain/subagentRegistry';
import { chatPackagesVersion, subscribeChatPackages } from '../domain/chatPackages';
import { createCrossAgentTools } from '../domain/crossAgentTools';

export interface KnownSubagent { id: string; label: string; description: string; icon?: string; version?: string; onlyWhenAnchored?: boolean; crossAgentToolIds?: string[]; /** CR-071 */ defaults?: SubagentManifest['defaults']; /** CR-090 */ package?: string; /** CR-090 */ group?: string }
export interface Known {
    subagents: KnownSubagent[];
    tools: Array<Pick<AgentTool, 'name' | 'description' | 'inputSchema' | 'outputSchema' | 'effect'>>;
    toolNames: string[];
    /** CR-055: the agents of other apps on the runner the organization switched on: the Pages may offer them. */
    packages: KnownSubagent[];
}

/** The subagents and the data-collection tools the host registers. The tools are only listed, never run. */
export function useKnown(): Known {
    const [version, setVersion] = useState(chatPackagesVersion);
    useEffect(() => subscribeChatPackages(() => setVersion(chatPackagesVersion())), []);
    return useMemo(() => {
        const subagents = getSubagentRegistry().map((m) => ({ id: m.id, label: m.label, description: m.description, icon: m.icon, ...(m.version ? { version: m.version } : {}), onlyWhenAnchored: m.onlyWhenAnchored, crossAgentToolIds: m.crossAgentToolIds, ...(m.defaults ? { defaults: m.defaults } : {}), ...(m.package ? { package: m.package } : {}), ...(m.group ? { group: m.group } : {}) }));
        const tools = createCrossAgentTools({ attachmentsRef: undefined, collected: {}, proxyFetch }).map((tool) => ({ name: tool.name, description: tool.description, inputSchema: tool.inputSchema, outputSchema: tool.outputSchema, effect: tool.effect }));
        const own = new Set(subagents.map((item) => item.id));
        const packages = getChatSubagents().filter((m) => !own.has(m.id)).map((m) => ({ id: m.id, label: m.label, description: m.description, icon: m.icon, ...(m.version ? { version: m.version } : {}) }));
        return { subagents, tools, toolNames: tools.map((tool) => tool.name), packages };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [version]);
}
