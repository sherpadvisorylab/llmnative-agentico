// CR-049: a tool is a CLI — its help, rendered from its schemas the same way as the help of a subagent
// (renderManifestCli.ts): usage with its flags, the parameters, the output, the effect. Deterministic, no model.
import type { AgentTool } from '../agentDefinition';
import { toJsonSchema } from '../mcpTool';

type Field = { key: string; type: string; required: boolean; description: string };

/** The fields of the JSON Schema of an object: name, type, required, description. */
function fieldsOf(schema: Record<string, unknown>): Field[] {
    const properties = (schema.properties as Record<string, Record<string, unknown>> | undefined) ?? {};
    const required = new Set((schema.required as string[] | undefined) ?? []);
    const typeOf = (def: Record<string, unknown>): string => {
        if (Array.isArray(def.enum)) return (def.enum as unknown[]).map(String).join('|');
        if (def.type === 'array') return `${typeOf((def.items ?? {}) as Record<string, unknown>)}[]`;
        return typeof def.type === 'string' ? def.type : 'any';
    };
    return Object.entries(properties).map(([key, def]) => ({
        key,
        type: typeOf(def),
        required: required.has(key),
        description: typeof def.description === 'string' ? def.description : '',
    }));
}

const line = (field: Field) => `    ${field.key} <${field.type}>  (${field.required ? 'required' : 'optional'})${field.description ? ` — ${field.description}` : ''}`;

/** The help of a tool, as a CLI gives it: what it does, its effect, how to call it, what it answers. */
export function renderToolCli(tool: Pick<AgentTool, 'name' | 'description' | 'inputSchema' | 'outputSchema' | 'effect'>): string {
    const input = fieldsOf(toJsonSchema(tool.inputSchema));
    const outputSchema = toJsonSchema(tool.outputSchema);
    const output = fieldsOf(outputSchema);
    const flags = input.map((field) => (field.required ? `--${field.key} <${field.type}>` : `[--${field.key} <${field.type}>]`));
    return [
        'NAME',
        `  ${tool.name}`,
        '',
        'DESCRIPTION',
        ...tool.description.split('\n').map((text) => `  ${text}`),
        '',
        'EFFECT',
        `  ${tool.effect}`,
        '',
        'USAGE',
        `  ${[tool.name, ...flags].join(' ')}`,
        ...(input.length ? ['', 'PARAMS', ...input.map((field) => line({ ...field, key: `--${field.key}` }))] : []),
        '',
        'OUTPUT',
        ...(output.length ? output.map(line) : [`    <${typeof outputSchema.type === 'string' ? outputSchema.type : 'any'}>`]),
    ].join('\n');
}
