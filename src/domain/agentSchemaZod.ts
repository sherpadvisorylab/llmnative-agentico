// CR-055: a schema of the subset (agentSchema.ts) as Zod, for what the chat takes in Zod (the commands of a subagent,
// the tools of the orchestrator): the packages of other apps on the runner declare JSON Schema.
import { z } from 'zod';
import type { AgentSchema } from './agentSchema';

/** The Zod of a schema of the subset; extra fields of an object are kept, a missing schema takes anything. */
export function zodOfAgentSchema(schema: AgentSchema | undefined): z.ZodType {
    if (!schema) return z.unknown();
    const described = <T extends z.ZodType>(type: T): z.ZodType => (schema.description ? type.describe(schema.description) : type);
    const values = schema.enum;
    if (values?.length && values.every((value): value is string => typeof value === 'string')) return described(z.enum(values as [string, ...string[]]));
    switch (schema.type) {
        case 'object': {
            const required = new Set(schema.required ?? []);
            const shape = Object.fromEntries(Object.entries(schema.properties ?? {}).map(([name, sub]) => {
                const type = zodOfAgentSchema(sub);
                return [name, required.has(name) ? type : type.optional()];
            }));
            return described(z.object(shape).passthrough());
        }
        case 'string': {
            const text = z.string();
            return described(schema.minLength !== undefined ? text.min(schema.minLength) : text);
        }
        case 'number': {
            let number = z.number();
            if (schema.minimum !== undefined) number = number.min(schema.minimum);
            if (schema.maximum !== undefined) number = number.max(schema.maximum);
            return described(number);
        }
        case 'boolean': return described(z.boolean());
        case 'array': return described(z.array(zodOfAgentSchema(schema.items)));
        default: return described(values?.length ? z.any().refine((value) => values.includes(value)) : z.unknown());
    }
}
