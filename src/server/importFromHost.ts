// CR-038: what an app had in its own stores, moved into Agentico once — its Cloud keys, the models of its projects,
// the settings of the chats of its people, its Pages and the currency of its organizations. It may run again (at
// every start, until the app drops its stores): a value Agentico already has is never overwritten, so what people
// changed in the panel stays.
import type { AgentBudgets } from '../domain/agentActivity';
import type { AgentProjectModels } from '../domain/projectModels';
import type { AgenticoRoutingChanges } from '../domain/routing';
import type { AgenticoSettings } from '../domain/settings';
import type { AgentActivityLog } from './activity';
import type { Connections } from './connections';
import type { Personal } from './personal';

export interface AgenticoHostImport {
    /** The app the settings of the chats and the Pages are of (`crm`, `cms`, `playbook`). */
    app: string;
    /** Cloud keys: written only for a provider without keys in the organization (namespace) yet. */
    keys?: Array<{ organization: string; provider: string; fields: Record<string, string>; label?: string }>;
    /** By project key (`organization/project`): each row (the chat, an agent) only when the project has none. */
    projectModels?: Record<string, AgentProjectModels>;
    /** By person: each setting only when the person has not set it. */
    chatSettings?: Array<{ user: string; settings: Partial<AgenticoSettings> }>;
    /** The changes to the Pages of the app: only when Agentico has none. */
    routing?: AgenticoRoutingChanges;
    /** By organization: only when it has no currency yet. */
    currency?: Record<string, NonNullable<AgentBudgets['currency']>>;
}

/** What was written and what was already there (by `kind:target`), and what could not be written. */
export interface AgenticoHostImportReport {
    written: string[];
    kept: string[];
    failed: Array<{ item: string; error: string }>;
}

export async function importFromHost(
    deps: { connections: Connections; personal: Personal; activity: AgentActivityLog | null; by?: string },
    given: AgenticoHostImport,
): Promise<AgenticoHostImportReport> {
    const by = deps.by ?? 'import';
    const report: AgenticoHostImportReport = { written: [], kept: [], failed: [] };
    const step = async (item: string, work: () => Promise<boolean>) => {
        try {
            (await work() ? report.written : report.kept).push(item);
        } catch (failure) {
            report.failed.push({ item, error: String((failure as Error)?.message ?? failure).slice(0, 200) });
        }
    };

    for (const key of given.keys ?? []) {
        await step(`key:${key.organization}/${key.provider}`, async () => {
            if ((await deps.connections.accounts(key.organization, key.provider)).length) return false;
            const result = await deps.connections.addAccount(key.organization, key.provider, { ...key.fields, ...(key.label ? { label: key.label } : {}) });
            if (!result.ok) throw new Error(result.error ?? 'rejected');
            return true;
        });
    }

    if (deps.activity) {
        const activity = deps.activity;
        for (const [project, models] of Object.entries(given.projectModels ?? {})) {
            await step(`models:${project}`, async () => {
                const before = await activity.models.get(project);
                const added = Object.keys(models.agents ?? {}).filter((id) => !before.agents?.[id]);
                const chat = !before.chat && models.chat;
                if (!added.length && !chat) return false;
                const agents = { ...(before.agents ?? {}), ...Object.fromEntries(added.map((id) => [id, models.agents![id]])) };
                const next: AgentProjectModels = {
                    ...(before.chat ?? models.chat ? { chat: before.chat ?? models.chat } : {}),
                    ...(Object.keys(agents).length ? { agents } : {}),
                };
                await activity.models.set(project, next, by);
                return true;
            });
        }
        for (const [organization, currency] of Object.entries(given.currency ?? {})) {
            await step(`currency:${organization}`, async () => {
                const { budgets } = await activity.budgets.get(organization);
                if (budgets.currency) return false;
                await activity.budgets.set(organization, { ...budgets, currency }, by);
                return Boolean((await activity.budgets.get(organization)).budgets.currency);
            });
        }
    } else if (given.projectModels || given.currency) {
        report.failed.push({ item: 'activity', error: 'the agents of the server are off: no models or currency' });
    }

    for (const person of given.chatSettings ?? []) {
        await step(`settings:${person.user}`, async () => {
            const before = await deps.personal.settings.get(given.app, person.user);
            const added = Object.entries(person.settings).filter(([key, value]) => value !== undefined && !(key in before));
            if (!added.length) return false;
            await deps.personal.settings.set(given.app, person.user, { ...before, ...Object.fromEntries(added) });
            return true;
        });
    }

    if (given.routing) {
        const routing = given.routing;
        await step(`routing:${given.app}`, async () => {
            if (Object.keys(await deps.personal.routing.get(given.app)).length) return false;
            await deps.personal.routing.set(given.app, routing, by);
            return true;
        });
    }
    return report;
}
