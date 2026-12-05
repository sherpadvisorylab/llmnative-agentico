// CR-025: what the host gives the server of Agentico. Who asks (from its own sign-in), where it keeps documents that
// are not secret, and where it keeps secrets. Everything else (connections, runners, memories, projects) is the
// package's.

/**
 * What a person may do:
 * - `platform`: the runners and memories of the project, and which runner and memory each namespace uses;
 * - `admin`: the cloud connections of their namespace;
 * - `member`: use them (models, runner, memory).
 */
export type AgenticoRole = 'platform' | 'admin' | 'member';

/**
 * Who asks, as the host knows it from its own sign-in (CR-031): the app, the organization of the person and the
 * project they work in. The app gives its projects (`projects` of the server); the project is where the person is.
 */
export interface AgenticoAppIdentity {
    user: { id: string; name?: string };
    role: AgenticoRole;
    /** The app (`crm`, `cms`, `playbook`): lowercase letters and digits, no hyphen. */
    app: string;
    /** The organization of the person (a tenant of the runner); absent for an app without organizations. */
    organization?: string;
    /** The project the person works in, as the app names it (a site, a repository); absent outside a project. */
    project?: string;
}

/** Who asks, before CR-031: `project` was the app and `tenant` the organization. Still read as such. */
export interface AgenticoLegacyIdentity {
    user: { id: string; name?: string };
    role: AgenticoRole;
    /** The app of the host (`crm`, `cms`, `playbook`). */
    project: string;
    /** The organization inside a multi-tenant app; absent for an app with one. */
    tenant?: string;
    app?: undefined;
}

export type AgenticoIdentity = AgenticoAppIdentity | AgenticoLegacyIdentity;

/** A project of an organization, as the app gives it: its id (a site, a repository) and its name. */
export type AgenticoKnownProject = { id: string; name?: string };

/**
 * CR-036: a narrower read of a collection — fields equal to values (a dotted path reaches inside, e.g.
 * `context.organization`), fields at or after a value (a time), an order and a limit.
 */
export interface AgenticoRecordsQuery {
    where?: Record<string, string | number | boolean>;
    since?: { field: string; value: string | number };
    order?: { field: string; direction: 'asc' | 'desc' };
    limit?: number;
}

/** Documents that are not secret, by collection; every document carries its own `id`. */
export interface AgenticoRecords {
    get<T extends { id: string }>(collection: string, id: string): Promise<T | null>;
    list<T extends { id: string }>(collection: string): Promise<T[]>;
    put<T extends { id: string }>(collection: string, record: T): Promise<void>;
    delete(collection: string, id: string): Promise<void>;
    /**
     * CR-036: optional, for a host with a database (the activity log grows): without it Agentico reads the list and
     * filters it in memory (`queryRecords`).
     */
    query?<T extends { id: string }>(collection: string, query: AgenticoRecordsQuery): Promise<T[]>;
}

/** Secrets by name (keys of runners and providers, keys of memories): never in a document, an answer or a log. */
export interface AgenticoSecrets {
    get(name: string): Promise<string | null>;
    set(name: string, value: string): Promise<void>;
    delete(name: string): Promise<void>;
}

/** An organization the app knows (the workspaces of a CMS): listed even before it has a runner. Before CR-031: a tenant. */
export type AgenticoKnownTenant = { id: string; name?: string };
