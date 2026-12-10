// CR-049: a tool is a CLI — its help, rendered from its schemas the same way as the help of a subagent
// (renderManifestCli.ts): usage with its flags, the parameters, the output, the effect. Deterministic, no model. Nested
// objects and lists of objects are exploded (`fonts[].family`): the shape of every element is said.
import type { AgentTool } from '../agentDefinition';
import { toJsonSchema } from '../mcpTool';
import { schemaFields, schemaType, type SchemaField } from '../schemaFields';

const line = (field: SchemaField, flag = false) =>
    `    ${'  '.repeat(field.depth)}${flag && field.depth === 0 ? '--' : ''}${field.path} <${field.type}>  (${field.required ? 'required' : 'optional'})${field.description ? ` — ${field.description}` : ''}`;

/** The help of a tool, as a CLI gives it: what it does, its effect, how to call it, what it answers. */
export function renderToolCli(tool: Pick<AgentTool, 'name' | 'description' | 'inputSchema' | 'outputSchema' | 'effect'>): string {
    const input = schemaFields(toJsonSchema(tool.inputSchema));
    const outputSchema = toJsonSchema(tool.outputSchema);
    const output = schemaFields(outputSchema);
    const flags = input.filter((field) => field.depth === 0).map((field) => (field.required ? `--${field.path} <${field.type}>` : `[--${field.path} <${field.type}>]`));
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
        ...(input.length ? ['', 'PARAMS', ...input.map((field) => line(field, true))] : []),
        '',
        'OUTPUT',
        ...(output.length ? output.map((field) => line(field)) : [`    <${schemaType(outputSchema)}>`]),
    ].join('\n');
}
