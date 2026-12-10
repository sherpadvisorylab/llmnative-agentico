// CR-035: the card of an agent — what it registers, the same in the browser and on the server, with nothing of one app.
// Its fingerprint `id@version#hash` names the version a run used: `version` is written by who registers it, the hash
// is computed from what changes a run (instructions, schemas, tools, memory, defaults) — D2: the hash identifies it.
import { checkAgentSchema, type AgentSchema } from './agentSchema';

/**
 * The names of the fields of the answer of a declarative agent: its confidence, its reason, its result. English by
 * default; an app whose prompts already use other names keeps them (its agents answer as before).
 */
export interface AgentEnvelope {
    confidence: string;
    reason: string;
    result: string;
}

export const DEFAULT_ENVELOPE: AgentEnvelope = { confidence: 'confidence', reason: 'reason', result: 'result' };

/** One command of an agent. */
export interface AgentSpecCommand {
    /** snake_case or camelCase, unique in the agent. */
    name: string;
    /** One line: what it does. */
    summary: string;
    inputSchema: AgentSchema;
    /** The shape of `result` (inside the envelope, for a declarative agent): required, the contract is input and output (CR-048). */
    outputSchema: AgentSchema;
    /** A declarative agent: what the model is told to do. Absent: the agent runs its own code. */
    instruction?: string;
    envelope?: AgentEnvelope;
}

/** How an agent starts: the app may change them (its settings), a run may choose the model. */
export interface AgentDefaults {
    /** A model reference as the model port of the app reads it (e.g. `provider/model`). */
    model?: string;
    effort?: 'low' | 'medium' | 'high' | 'max';
    /** 0–1: an answer below it is `below-threshold` (after the fallback model, when there is one). */
    threshold?: number;
    /** The model tried when the answer of the first is below the threshold. */
    fallbackModel?: string;
    /** Retries of a failed call, before giving up on a model. */
    retries?: number;
}

/** What starts an agent besides a person: declared by the app, shown read-only. */
export interface AgentTrigger {
    id: string;
    kind: 'cron' | 'event' | 'webhook';
    description?: string;
}

export interface AgentSpec {
    /** Stable, `[a-zA-Z][a-zA-Z0-9_-]*`. */
    id: string;
    label: string;
    icon?: string;
    description?: string;
    /** Written by who registers it (e.g. `4`, `1.2.0`). */
    version: string;
    commands: AgentSpecCommand[];
    /** The names of the tools it uses. */
    tools?: string[];
    /** On the working memory of the project: none, read, or read and write. */
    memory?: 'none' | 'read' | 'write';
    defaults?: AgentDefaults;
    triggers?: AgentTrigger[];
    /** Where the chat offers it: path rules, as suggestions (the routing of the project decides). */
    pages?: string[];
}

const ID = /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/;
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** What is wrong with a card (empty: it can be registered). */
export function checkAgentSpec(card: unknown): string[] {
    if (!isRecord(card)) return ['the card is not an object'];
    const problems: string[] = [];
    if (typeof card.id !== 'string' || !ID.test(card.id)) problems.push('id: letters, digits, _ and -, starting with a letter');
    if (typeof card.label !== 'string' || !card.label.trim()) problems.push('label: missing');
    if (typeof card.version !== 'string' || !card.version.trim() || card.version.length > 40) problems.push('version: missing');
    if (!Array.isArray(card.commands) || card.commands.length === 0) {
        problems.push('commands: at least one');
    } else {
        const names = new Set<string>();
        card.commands.forEach((command: unknown, index) => {
            const at = `commands[${index}]`;
            if (!isRecord(command)) return void problems.push(`${at}: not an object`);
            if (typeof command.name !== 'string' || !ID.test(command.name)) problems.push(`${at}.name: letters, digits, _ and -`);
            else if (names.has(command.name)) problems.push(`${at}.name: "${command.name}" twice`);
            else names.add(command.name);
            if (typeof command.summary !== 'string') problems.push(`${at}.summary: missing`);
            problems.push(...checkAgentSchema(command.inputSchema, `${at}.inputSchema`));
            problems.push(...checkAgentSchema(command.outputSchema, `${at}.outputSchema`));
            if (command.instruction !== undefined && typeof command.instruction !== 'string') problems.push(`${at}.instruction: not a text`);
            if (command.envelope !== undefined) {
                const envelope = command.envelope as Record<string, unknown>;
                if (!isRecord(envelope) || !['confidence', 'reason', 'result'].every((key) => typeof envelope[key] === 'string' && envelope[key])) problems.push(`${at}.envelope: confidence, reason and result`);
            }
        });
    }
    if (card.tools !== undefined && !(Array.isArray(card.tools) && card.tools.every((tool) => typeof tool === 'string'))) problems.push('tools: a list of names');
    if (card.memory !== undefined && !['none', 'read', 'write'].includes(String(card.memory))) problems.push('memory: none, read or write');
    if (card.defaults !== undefined) {
        const defaults = card.defaults as Record<string, unknown>;
        if (!isRecord(defaults)) problems.push('defaults: not an object');
        else {
            if (defaults.threshold !== undefined && !(typeof defaults.threshold === 'number' && defaults.threshold >= 0 && defaults.threshold <= 1)) problems.push('defaults.threshold: 0–1');
            if (defaults.retries !== undefined && !(Number.isInteger(defaults.retries) && (defaults.retries as number) >= 0 && (defaults.retries as number) <= 10)) problems.push('defaults.retries: 0–10');
            if (defaults.effort !== undefined && !['low', 'medium', 'high', 'max'].includes(String(defaults.effort))) problems.push('defaults.effort: low, medium, high or max');
        }
    }
    if (card.triggers !== undefined && !(Array.isArray(card.triggers) && card.triggers.every((trigger) => isRecord(trigger) && typeof trigger.id === 'string' && ['cron', 'event', 'webhook'].includes(String(trigger.kind))))) problems.push('triggers: id and kind (cron, event, webhook)');
    if (card.pages !== undefined && !(Array.isArray(card.pages) && card.pages.every((page) => typeof page === 'string'))) problems.push('pages: a list of rules');
    return problems;
}

/** JSON with the keys in order: the same content gives the same text, whatever order it was written in. */
export function canonicalJson(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item === undefined ? null : item)).join(',')}]`;
    if (isRecord(value)) {
        const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
        return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
}

/** What changes a run: the part of the card the hash is computed from. Its name, icon and where it is offered do not. */
export function agentSpecContent(card: AgentSpec) {
    return { commands: card.commands, tools: card.tools ?? [], memory: card.memory ?? 'none', defaults: card.defaults ?? {} };
}

/** The hash of a card: sha256 of its content, the first 12 hex digits. */
export async function agentSpecHash(card: AgentSpec): Promise<string> {
    const bytes = new TextEncoder().encode(canonicalJson(agentSpecContent(card)));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    return Array.from(digest.slice(0, 6), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The fingerprint of a card: `id@version#hash`. */
export async function agentFingerprint(card: AgentSpec): Promise<string> {
    return `${card.id}@${card.version}#${await agentSpecHash(card)}`;
}
