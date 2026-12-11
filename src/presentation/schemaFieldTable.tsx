// The fields of a JSON Schema as a table (name, type, required, note): the input and output of commands and tools.
import React from 'react';
import { Table } from '@llmnative/react';
import { schemaFields, type SchemaField } from '../domain/schemaFields';
import type { AgenticoDict } from '../i18n';

/** A field of the input or the output of a command, as its schema says it. */
/** The fields of a JSON Schema of an object, nested ones exploded (`fonts[].family`): see schemaFields. */
export const fieldsOf = (schema: Record<string, unknown> | undefined): SchemaField[] => schemaFields(schema ?? {});

export function FieldTable({ t, fields }: { t: AgenticoDict; fields: SchemaField[] }) {
    if (!fields.length) return <p className="text-xs text-muted-foreground">{t.subagentsNoFields}</p>;
    return (
        <Table
            columns={[
                { key: 'name', label: t.subagentsField },
                { key: 'type', label: t.subagentsType },
                { key: 'required', label: t.subagentsRequired },
                { key: 'note', label: t.subagentsNotes },
            ]}
            records={fields.map((field) => ({ _key: field.path }))}
            renderCell={(record, key) => {
                const field = fields.find((item) => item.path === record._key)!;
                // A nested field (an element of a list, a field of an object): its path, indented under its parent.
                const cut = field.depth ? Math.max(field.path.lastIndexOf('.'), field.path.lastIndexOf('[]') + 1, field.path.lastIndexOf('{}') + 1) + 1 : 0;
                switch (key) {
                    case 'name': return (
                        <span className="font-mono text-xs" style={{ paddingLeft: `${field.depth}rem` }}>
                            {cut > 0 && <span className="text-muted-foreground">{field.path.slice(0, cut)}</span>}{field.path.slice(cut)}
                        </span>
                    );
                    case 'type': return <span className="text-xs">{field.type}</span>;
                    case 'required': return <span className="text-xs">{field.required ? t.subagentsYes : t.subagentsNo}</span>;
                    case 'note': return <span className="text-xs text-muted-foreground">{field.description ?? ''}</span>;
                    default: return null;
                }
            }}
        />
    );
}
