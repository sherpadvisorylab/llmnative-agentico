// CR-076: the workflows an app makes one package run (its engine): each with its name, its agents, its projects and its
// own switch. On the runner there is the engine only; the workflows switched off are told to it in a field of its
// configuration, and it skips their objects. An app that declares none keeps its packages as they are.
// CR-078: a workflow may have its own package instead (a workflow on GitHub issues, runner 2.19), and its switch is that.
import type { GitHubIssuesPackage } from './runnerPackages';

/** A workflow of an organization, as the app declares it. */
export interface AppWorkflow {
    id: string;
    name: string;
    description?: string;
    /**
     * The workflow package of the app that runs it, by its name there (`playbook`). CR-078: with `package` too, the engine
     * it ran on before: it keeps running there until its organization moves (`migrate`); absent, it has only its own.
     */
    engine?: string;
    /**
     * CR-078: its own package (`AppWorkflows.packages`, a workflow `github-issues`), by its name there: its switch is
     * that package's on the runner, and nothing goes in `offField`.
     */
    package?: string;
    /** Its agents: `id` as the sub agent of the chat, when there is one. */
    agents: Array<{ id: string; label: string }>;
    /**
     * CR-090: its orchestrator, the sub agent of the chat that coordinates it (`id`), with the name the workflow gives it
     * (`label`, e.g. `Jonny`): the first row of its group on the page of the subagents.
     */
    orchestrator?: { id: string; label: string };
    /**
     * The projects that use it. `objects`: how the keys of its objects on the runner start (`org/repo#`), for its runs and
     * to know them when it is off. `event`: what starts the engine by hand on this project only ("Check now").
     */
    projects: Array<{ id: string; name: string; objects?: string; event?: Record<string, unknown> }>;
}

/** CR-076: how an app says its workflows (`createAgenticoServer({ agents: { workflows } })`). */
export interface AppWorkflows {
    /** Those of an organization (its namespace). */
    list: (namespace: string) => AppWorkflow[] | Promise<AppWorkflow[]>;
    /**
     * The field of the configuration of the engine that gets those switched off (JSON of `WorkflowOff[]`; not required).
     * CR-078: needed only by workflows run by an engine.
     */
    offField?: string;
    /**
     * CR-078 (runner 2.19): the packages of the workflows of an organization (`defineGitHubIssuesPackage`), each named by
     * the `package` of its workflow. Agentico sets their `tenant` and brings them to the runner of its background work
     * only; another organization never sees them. Read at every sync, and when its pages are opened.
     */
    packages?: (namespace: string) => GitHubIssuesPackage[] | Promise<GitHubIssuesPackage[]>;
}

/** What the engine is told of a workflow switched off: its id, its name, how the keys of its objects start. */
export interface WorkflowOff {
    id: string;
    name: string;
    objects: string[];
}

/** A workflow as the pages show it. */
export interface AppWorkflowView {
    id: string;
    name: string;
    description?: string;
    /** The package that runs it, `<app>/<name>`. */
    engine: string;
    agents: Array<{ id: string; label: string }>;
    /** CR-090: its orchestrator (see `AppWorkflow.orchestrator`). */
    orchestrator?: { id: string; label: string };
    /** Those the person may see. */
    projects: Array<{ id: string; name: string }>;
    active: boolean;
    /** CR-078: it runs in its own package, a workflow on GitHub issues. */
    type?: 'github-issues';
    /** CR-078: its own package, `<app>/<name>` (on the runner before its organization moves, off). */
    package?: string;
    /** CR-078: the engine it ran on before its organization moved, `<app>/<name>` (on the runner until the move takes it off). */
    before?: string;
    /** CR-078: it has its own package, and still runs on the engine of before until its organization moves. */
    moves?: boolean;
}

/**
 * CR-078: where a workflow runs for an organization: its own package once the organization moved (or when it has no
 * engine), else its engine.
 */
export const runsOwn = (workflow: AppWorkflow, moved: boolean): boolean => Boolean(workflow.package) && (moved || !workflow.engine);

export const workflowsOff = (workflows: AppWorkflow[], off: ReadonlySet<string>): WorkflowOff[] => workflows
    .filter((item) => off.has(item.id))
    .map((item) => ({ id: item.id, name: item.name, objects: item.projects.flatMap((project) => (project.objects ? [project.objects] : [])) }));

/** Whether an object of the engine (its key) is of a workflow. */
export const objectOf = (workflow: AppWorkflow, key: string | undefined): boolean => {
    // GitHub answers the name of a repository in its own case: the app may have it written otherwise.
    const given = key?.toLowerCase();
    return !!given && workflow.projects.some((project) => !!project.objects && given.startsWith(project.objects.toLowerCase()));
};

/**
 * Which workflows of an engine are off once one is switched. Switched on with the engine off, only that one goes on: the
 * others stay off, as the page showed them. `engineOn`: whether the engine has anything left to run (a workflow on that
 * some project uses).
 */
export function switchedWorkflows(workflows: AppWorkflow[], off: ReadonlySet<string>, id: string, active: boolean, engineWasOn: boolean): { off: Set<string>; engineOn: boolean } {
    const next = new Set(engineWasOn ? off : workflows.map((item) => item.id));
    if (active) next.delete(id);
    else next.add(id);
    return { off: next, engineOn: active || (engineWasOn && workflows.some((item) => !next.has(item.id) && item.projects.length > 0)) };
}
