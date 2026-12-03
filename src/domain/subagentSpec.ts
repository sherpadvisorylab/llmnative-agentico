// CR-035: a subagent of the browser is its card plus the part of the browser (its executor, cards, components). The
// card comes from the manifest: its id, label, icon, description, version, its commands with their schemas (Zod,
// converted to the subset of JSON Schema), the cross-agent tools it uses. The same card a server agent has, with its
// fingerprint, so a panel, a log or an MCP server name it the same way.
import { AGENT_SCHEMA_KEYWORDS, type AgentSchema } from './agentSchema';
import { agentFingerprint, type AgentSpec } from './agentSpec';
import { toJsonSchema } from './mcpTool';
import type { SubagentManifest } from './subagentManifest';

const TYPES = new Set(['object', 'string', 'number', 'boolean', 'array']);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A JSON Schema from Zod brought to the subset, to describe: what the subset cannot say is left out (a format, a
 * pattern, a union), a nullable type keeps its type, an integer is a number. Zod stays what validates in the browser.
 */
export function describedSchema(schema: unknown): AgentSchema {
    if (!isRecord(schema)) return {};
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(schema)) {
        if (!AGENT_SCHEMA_KEYWORDS.has(key)) continue;
        if (key === 'type') {
            const types = (Array.isArray(value) ? value : [value]).map((item) => (item === 'integer' ? 'number' : item)).filter((item) => TYPES.has(String(item)));
            if (types.length === 1) out.type = types[0];
        } else if (key === 'properties' && isRecord(value)) out.properties = Object.fromEntries(Object.entries(value).map(([name, sub]) => [name, describedSchema(sub)]));
        else if (key === 'items') out.items = describedSchema(value);
        else if (key === 'required' && Array.isArray(value)) out.required = value.filter((item) => typeof item === 'string');
        else if (key === 'enum' && Array.isArray(value)) out.enum = value;
        else if (key === 'description' && typeof value === 'string') out.description = value;
        else if ((key === 'minimum' || key === 'maximum' || key === 'minLength') && typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    }
    return out as AgentSchema;
}

/** The card of a subagent of the browser, from its manifest. */
export function subagentSpec(manifest: SubagentManifest<any, any, any>): AgentSpec {
    return {
        id: manifest.id,
        label: manifest.label,
        ...(manifest.icon ? { icon: manifest.icon } : {}),
        ...(manifest.description ? { description: manifest.description } : {}),
        version: manifest.version ?? '1',
        commands: manifest.commands.map((command) => ({
            name: command.name,
            summary: command.summary,
            inputSchema: describedSchema(toJsonSchema(command.inputSchema)),
            ...(command.outputSchema ? { outputSchema: describedSchema(toJsonSchema(command.outputSchema)) } : {}),
        })),
        ...(manifest.crossAgentToolIds?.length ? { tools: [...manifest.crossAgentToolIds] } : {}),
    };
}

/** The fingerprint of a subagent of the browser: `id@version#hash` of its card. */
export function subagentFingerprint(manifest: SubagentManifest<any, any, any>): Promise<string> {
    return agentFingerprint(subagentSpec(manifest));
}
