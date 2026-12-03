// CR-035 (D1): the schemas of an agent card are JSON Schema, in one declared subset — the one a model receives and its
// answer must pass. Agents written in code (Zod) are converted with `toJsonSchema`; registrations from data (an app that
// makes agents from its own data) send this form. A small validator, no dependency: the same rules on every side.

/** The JSON Schema an agent card uses: only these keywords. */
export interface AgentSchema {
    type?: 'object' | 'string' | 'number' | 'boolean' | 'array';
    description?: string;
    properties?: Record<string, AgentSchema>;
    required?: string[];
    enum?: unknown[];
    minimum?: number;
    maximum?: number;
    minLength?: number;
    items?: AgentSchema;
}

/** The keywords of the subset (D1). Anything else in a registered schema is refused. */
export const AGENT_SCHEMA_KEYWORDS: ReadonlySet<string> = new Set(['type', 'description', 'properties', 'required', 'enum', 'minimum', 'maximum', 'minLength', 'items']);
/** Keywords a converter (Zod → JSON Schema) adds that say nothing to the validator: dropped by `toAgentSchema`. */
const ANNOTATIONS = new Set(['$schema', 'additionalProperties', 'default', 'title', '$id', 'examples']);
const TYPES = new Set(['object', 'string', 'number', 'boolean', 'array']);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown) => typeof value === 'number' && Number.isFinite(value);

/** What is wrong with a schema (empty: it is in the subset), each problem with where it is. */
export function checkAgentSchema(schema: unknown, path = '$'): string[] {
    if (!isRecord(schema)) return [`${path}: not an object`];
    const problems: string[] = [];
    for (const key of Object.keys(schema)) {
        if (!AGENT_SCHEMA_KEYWORDS.has(key)) problems.push(`${path}: "${key}" is not in the subset`);
    }
    if (schema.type !== undefined && !TYPES.has(String(schema.type))) problems.push(`${path}.type: "${String(schema.type)}" is not a type of the subset`);
    if (schema.description !== undefined && typeof schema.description !== 'string') problems.push(`${path}.description: not a text`);
    if (schema.properties !== undefined) {
        if (!isRecord(schema.properties)) problems.push(`${path}.properties: not an object`);
        else for (const [name, sub] of Object.entries(schema.properties)) problems.push(...checkAgentSchema(sub, `${path}.properties.${name}`));
    }
    if (schema.required !== undefined && !(Array.isArray(schema.required) && schema.required.every((item) => typeof item === 'string'))) problems.push(`${path}.required: not a list of names`);
    if (schema.enum !== undefined && !Array.isArray(schema.enum)) problems.push(`${path}.enum: not a list`);
    for (const key of ['minimum', 'maximum', 'minLength'] as const) {
        if (schema[key] !== undefined && !finite(schema[key])) problems.push(`${path}.${key}: not a number`);
    }
    if (schema.items !== undefined) problems.push(...checkAgentSchema(schema.items, `${path}.items`));
    return problems;
}

/**
 * Where a value does not pass a schema (null: it passes). The rules are those the first app on the server used
 * (its agents keep their answers): a text counts its length without the spaces around it; a field that is absent or
 * `null` and not required is not checked.
 */
export function agentSchemaError(schema: AgentSchema, value: unknown, path = '$'): string | null {
    if (schema.enum && !schema.enum.includes(value)) return `${path}: not one of the values allowed`;
    switch (schema.type) {
        case undefined:
            return null;
        case 'string':
            if (typeof value !== 'string') return `${path}: not a text`;
            return value.trim().length >= (schema.minLength ?? 0) ? null : `${path}: too short`;
        case 'number':
            if (!finite(value)) return `${path}: not a number`;
            return (value as number) >= (schema.minimum ?? -Infinity) && (value as number) <= (schema.maximum ?? Infinity) ? null : `${path}: out of range`;
        case 'boolean':
            return typeof value === 'boolean' ? null : `${path}: not true or false`;
        case 'array': {
            if (!Array.isArray(value)) return `${path}: not a list`;
            if (!schema.items) return null;
            for (let index = 0; index < value.length; index += 1) {
                const error = agentSchemaError(schema.items, value[index], `${path}[${index}]`);
                if (error) return error;
            }
            return null;
        }
        case 'object': {
            if (!isRecord(value)) return `${path}: not an object`;
            for (const name of schema.required ?? []) {
                if (!(name in value) || value[name] === undefined) return `${path}.${name}: missing`;
            }
            for (const [name, sub] of Object.entries(schema.properties ?? {})) {
                const given = value[name];
                if (given === undefined || (given === null && !schema.required?.includes(name))) continue;
                const error = agentSchemaError(sub, given, `${path}.${name}`);
                if (error) return error;
            }
            return null;
        }
        default:
            return `${path}: unknown type`;
    }
}

/**
 * A JSON Schema from a converter (e.g. `toJsonSchema` of a Zod schema) brought to the subset: annotations that do not
 * change what passes are dropped; a keyword that would change it is kept, so `checkAgentSchema` refuses it.
 */
export function toAgentSchema(schema: Record<string, unknown>): AgentSchema {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(schema)) {
        if (ANNOTATIONS.has(key)) continue;
        if (key === 'properties' && isRecord(value)) out.properties = Object.fromEntries(Object.entries(value).map(([name, sub]) => [name, isRecord(sub) ? toAgentSchema(sub) : sub]));
        else if (key === 'items' && isRecord(value)) out.items = toAgentSchema(value);
        else out[key] = value;
    }
    return out as AgentSchema;
}
