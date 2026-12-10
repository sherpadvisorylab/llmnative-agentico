// The fields of a JSON Schema of an object, for people (the tables of the panel) and for the help of a CLI: every field
// with its path, its type, whether it is required and its description — objects, arrays of objects and maps exploded,
// so the shape of each element is said too (`fonts[].family`, `ci.status`, `byPath{}`).

export type SchemaField = {
    /** The path of the field: `name`, `parent.child`, `list[].child`, `map{}`. */
    path: string;
    /** How deep it is (0: a field of the object itself). */
    depth: number;
    type: string;
    required: boolean;
    description?: string;
};

type Schema = Record<string, unknown>;
const isSchema = (value: unknown): value is Schema => !!value && typeof value === 'object' && !Array.isArray(value);

/** The type of a schema as people read it: `string`, `number[]`, `a | b`, `object`, `object[]`, `{ [key]: number }`. */
export function schemaType(schema: Schema): string {
    if (Array.isArray(schema.enum)) return (schema.enum as unknown[]).map((value) => JSON.stringify(value)).join(' | ');
    if (schema.const !== undefined) return JSON.stringify(schema.const);
    const union = (schema.anyOf ?? schema.oneOf) as unknown;
    if (Array.isArray(union)) return [...new Set(union.filter(isSchema).map(schemaType))].join(' | ');
    const type = Array.isArray(schema.type) ? (schema.type as string[]).filter((item) => item !== 'null').join(' | ') : schema.type;
    if (type === 'array') return `${schemaType(isSchema(schema.items) ? schema.items : {})}[]`;
    if (type === 'object' && !schema.properties && isSchema(schema.additionalProperties)) return `{ [key]: ${schemaType(schema.additionalProperties)} }`;
    return typeof type === 'string' ? type : 'any';
}

/** The object schema inside a schema (an object, an array of objects, a map of objects), if any, and how its path goes on. */
function inner(schema: Schema): { schema: Schema; suffix: string } | null {
    if (isSchema(schema.properties)) return { schema, suffix: '.' };
    if (schema.type === 'array' && isSchema(schema.items)) {
        const items = inner(schema.items);
        return items ? { schema: items.schema, suffix: `[]${items.suffix}` } : null;
    }
    if (isSchema(schema.additionalProperties)) {
        const values = inner(schema.additionalProperties);
        return values ? { schema: values.schema, suffix: `{}${values.suffix}` } : null;
    }
    return null;
}

/** Every field of an object schema, the nested ones after their parent, at most `maxDepth` deep. */
export function schemaFields(schema: Schema, maxDepth = 4): SchemaField[] {
    const out: SchemaField[] = [];
    const walk = (node: Schema, prefix: string, depth: number) => {
        const properties = isSchema(node.properties) ? (node.properties as Record<string, Schema>) : {};
        const required = new Set(Array.isArray(node.required) ? (node.required as string[]) : []);
        for (const [name, def] of Object.entries(properties)) {
            if (!isSchema(def)) continue;
            const path = `${prefix}${name}`;
            out.push({ path, depth, type: schemaType(def), required: required.has(name), ...(typeof def.description === 'string' ? { description: def.description } : {}) });
            const nested = depth < maxDepth ? inner(def) : null;
            if (nested) walk(nested.schema, `${path}${nested.suffix}`, depth + 1);
        }
    };
    // A union of objects at the top (a tool that answers a result or an error): the fields of each, once.
    const union = (schema.anyOf ?? schema.oneOf) as unknown;
    if (Array.isArray(union) && !schema.properties) {
        const seen = new Set<string>();
        for (const option of union.filter(isSchema)) {
            for (const field of schemaFields(option, maxDepth)) {
                if (seen.has(field.path)) continue;
                seen.add(field.path);
                out.push({ ...field, required: false });
            }
        }
        return out;
    }
    if (schema.type === 'array' && isSchema(schema.items)) {
        walk(inner(schema.items)?.schema ?? {}, '[].', 0);
        return out;
    }
    walk(schema, '', 0);
    return out;
}
