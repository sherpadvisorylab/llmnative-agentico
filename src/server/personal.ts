// CR-038: the settings of the chats of each person, the chats themselves and the Pages of the app (§6.6.1), on the server of Agentico instead of
// the stores of the apps — they follow the person to another browser. The settings are of a person in an app; the
// chats are of a scope of an organization (CR-013: the other people of the scope see them).
import { AGENTICO_SETTING_KEYS, type AgenticoSettings } from '../domain/settings';
import type { EntityChatSnapshot } from '../domain/entityChatStore';
import { cleanRoutingChanges, type AgenticoRoutingChanges } from '../domain/routing';
import type { AgenticoRecords } from './ports';
import { queryRecords } from './stores';

export const SETTINGS = 'agentico_settings';
export const CHATS = 'agentico_chats';
/** CR-038: the changes to the routing of an app (its Pages): one document per app, for all its organizations. */
export const ROUTING = 'agentico_routing';

/** The largest chat kept (a document of a database holds about 1 MB). */
const MAX_CHAT_BYTES = 800_000;
const part = (value: string) => encodeURIComponent(value).replace(/\./g, '%2E');

type SettingsRecord = { id: string; app: string; user: string; values: Partial<AgenticoSettings>; updatedAt: string };
type RoutingRecord = { id: string; changes: AgenticoRoutingChanges; updatedAt: string; updatedBy: string };
type ChatRecord = { id: string; owner: string; scopeId: string; snapshot: EntityChatSnapshot; updatedAt: string };

export class PersonalError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PersonalError';
    }
}

/** Only the settings Agentico knows, with values of their type. */
export function cleanSettings(given: unknown): Partial<AgenticoSettings> {
    if (!given || typeof given !== 'object' || Array.isArray(given)) throw new PersonalError('settings: an object');
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(given as Record<string, unknown>)) {
        if (!AGENTICO_SETTING_KEYS.includes(key as keyof AgenticoSettings) || value === undefined || value === null) continue;
        if ((key === 'chatTitles' || key === 'threadEvents') && typeof value !== 'boolean') throw new PersonalError(`${key}: true or false`);
        if (key === 'defaultModel' && (typeof value !== 'string' || value.length > 200)) throw new PersonalError('defaultModel: a model reference');
        if (key === 'reasoning' && !['low', 'medium', 'high', 'max'].includes(String(value))) throw new PersonalError('reasoning: low, medium, high or max');
        if (key === 'providers' && (!Array.isArray(value) || value.some((item) => typeof item !== 'string'))) throw new PersonalError('providers: a list of ids');
        out[key] = value;
    }
    return out as Partial<AgenticoSettings>;
}

export function createPersonal(deps: { records: AgenticoRecords; now?: () => Date }) {
    const { records } = deps;
    const now = deps.now ?? (() => new Date());
    const settingsId = (app: string, user: string) => `${part(app)}~${part(user)}`;
    const chatId = (owner: string, scopeId: string, subagentId: string, entityId: string) => [owner, scopeId, subagentId, entityId].map(part).join('~');

    return {
        settings: {
            async get(app: string, user: string): Promise<Partial<AgenticoSettings>> {
                return (await records.get<SettingsRecord>(SETTINGS, settingsId(app, user)))?.values ?? {};
            },
            async set(app: string, user: string, given: unknown): Promise<Partial<AgenticoSettings>> {
                const values = cleanSettings(given);
                await records.put<SettingsRecord>(SETTINGS, { id: settingsId(app, user), app, user, values, updatedAt: now().toISOString() });
                return values;
            },
        },
        routing: {
            async get(app: string): Promise<AgenticoRoutingChanges> {
                const kept = (await records.get<RoutingRecord>(ROUTING, part(app)))?.changes ?? {};
                // Kept before a change of the model (CR-050, CR-051: no alias): a page rule without `patterns` is dropped,
                // the rest read as it is written now.
                const pages = Array.isArray(kept.pages) ? kept.pages.filter((rule) => Array.isArray((rule as { patterns?: unknown }).patterns)) : undefined;
                try {
                    return cleanRoutingChanges({ ...kept, ...(pages ? { pages } : {}) });
                } catch {
                    return {};
                }
            },
            async set(app: string, given: unknown, by: string): Promise<AgenticoRoutingChanges> {
                let changes: AgenticoRoutingChanges;
                try {
                    changes = cleanRoutingChanges(given);
                } catch (failure) {
                    throw new PersonalError(String((failure as Error).message));
                }
                await records.put<RoutingRecord>(ROUTING, { id: part(app), changes, updatedAt: now().toISOString(), updatedBy: by });
                return changes;
            },
        },
        chats: {
            /** The chats of a scope of an organization (`owner`: the key of its records). */
            async list(owner: string, scopeId: string): Promise<EntityChatSnapshot[]> {
                const rows = await queryRecords<ChatRecord>(records, CHATS, { where: { owner, scopeId } });
                return rows.map((row) => row.snapshot);
            },
            async save(owner: string, snapshot: unknown): Promise<void> {
                const chat = snapshot as EntityChatSnapshot;
                if (!chat || typeof chat !== 'object' || typeof chat.scopeId !== 'string' || typeof chat.subagentId !== 'string' || typeof chat.entityId !== 'string') {
                    throw new PersonalError('a chat: scopeId, subagentId and entityId');
                }
                if (JSON.stringify(chat).length > MAX_CHAT_BYTES) throw new PersonalError('the chat is too large');
                const { synced: _synced, ...kept } = chat as EntityChatSnapshot & { synced?: boolean };
                await records.put<ChatRecord>(CHATS, { id: chatId(owner, chat.scopeId, chat.subagentId, chat.entityId), owner, scopeId: chat.scopeId, snapshot: kept as EntityChatSnapshot, updatedAt: now().toISOString() });
            },
            async remove(owner: string, scopeId: string, subagentId: string, entityId: string): Promise<void> {
                await records.delete(CHATS, chatId(owner, scopeId, subagentId, entityId));
            },
        },
    };
}

export type Personal = ReturnType<typeof createPersonal>;
