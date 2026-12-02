// CR-031: the names of Agentico, in one place. Three levels: the app (`crm`, `cms`, `playbook`: physical), the
// organization and its projects (logical, given by the app). The apps are a suite: they do not know each other, and
// reach the same part of a memory only by following these same rules on the same memory server.
//   - the organization names the tenant on the runner and the records of the server (connections, runners, memory);
//   - the memory of a project is `<organization>:<project>` (only `<project>` for an app without organizations), the
//     memory of the organization is `<organization>`. Supermemory v5 keeps letters, digits, `_`, `:` and `-` in a
//     name, so the `organization/project` of the design is written with `:`, as Playbook already does (`org:repo`).
// Before CR-031 (the names `legacy` keeps until a host migrates): `<app>` or `<app>-<tenant>` was at once the tenant
// on the runner, the container of the memory and the id of the records.

/** An app: lowercase letters and digits, no hyphen (as the project of the keys of the runner before 2.0). */
export const APP_ID = /^[a-z0-9]{1,32}$/;
/** An organization: a tenant of the runner (2.0). */
export const ORGANIZATION_ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
/** A project as the app names it (a site, a repository): its id in a name of the memory is `projectKey`. */
export const PROJECT_REF = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;

/** Before CR-031: the app, called project (`crm`). */
export const PROJECT_ID = APP_ID;
/** Before CR-031: what fits after `<app>-` in a tenant of the runner (63 characters in all). */
export const TENANT_ID = /^[a-z0-9][a-z0-9-]{0,29}$/;

export class NamespaceError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'NamespaceError';
    }
}

/** An organization, checked. */
export function organizationId(value: string): string {
    if (!ORGANIZATION_ID.test(value)) throw new NamespaceError(`invalid organization "${value}"`);
    return value;
}

/** A project in a name of the memory: what supermemory keeps (a dot of a repository or of a site becomes `-`). */
export function projectKey(project: string): string {
    if (!PROJECT_REF.test(project)) throw new NamespaceError(`invalid project "${project}"`);
    return project.replace(/[^A-Za-z0-9_-]/g, '-');
}

/**
 * The name of a memory: of a project of an organization (`acme:example-com`), of the organization (`acme`), or of
 * a project of an app without organizations (`example-com`).
 */
export function memoryNamespace(organization: string | undefined, project?: string): string {
    if (organization) organizationId(organization);
    if (!project) {
        if (!organization) throw new NamespaceError('a memory needs an organization or a project');
        return organization;
    }
    return organization ? `${organization}:${projectKey(project)}` : projectKey(project);
}

/** Whether a name of the memory is of an organization: the organization itself or one of its projects. */
export const inOrganization = (organization: string, namespace: string) => namespace === organization || namespace.startsWith(`${organization}:`);

/** Before CR-031: the namespace of an app and its tenant, `<app>` or `<app>-<tenant>`, checked. */
export function namespaceOf(project: string, tenant?: string): string {
    if (!PROJECT_ID.test(project)) throw new NamespaceError(`invalid project "${project}"`);
    if (tenant === undefined || tenant === '') return project;
    if (!TENANT_ID.test(tenant)) throw new NamespaceError(`invalid tenant "${tenant}"`);
    return `${project}-${tenant}`;
}

/** Before CR-031: whether a namespace is of an app. */
export const inProject = (project: string, namespace: string) => namespace === project || namespace.startsWith(`${project}-`);

/** Before CR-031: the tenant of a namespace of an app, or undefined for the app itself. */
export const tenantOf = (project: string, namespace: string) => (namespace === project ? undefined : namespace.slice(project.length + 1));
