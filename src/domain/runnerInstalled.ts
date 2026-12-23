// CR-075: what is installed on a runner, and what goes with it. Installed is of the runner (its packages); switched on is
// of an organization (`isActive`). A workflow needs its agents and its tools, an agent its tools: installing brings them,
// uninstalling takes away what nothing needs any more, and never what another package needs.
import type { PackageKind } from './runnerPackages';

export type PackageRef = { kind: PackageKind; name: string };
/** A package with what it needs (`<owner>/<name>`). */
export type LinkedPackage = PackageRef & { agents?: string[]; tools?: string[]; /** An agent of a workflow only: no chat offers it. */ chat?: false };

export const samePackage = (one: PackageRef, other: PackageRef) => one.kind === other.kind && one.name === other.name;
const has = (list: PackageRef[], item: PackageRef) => list.some((other) => samePackage(other, item));
const refOf = ({ kind, name }: PackageRef): PackageRef => ({ kind, name });

/** What a package needs directly. */
export const needsOf = (item: LinkedPackage): PackageRef[] => [
    ...(item.agents ?? []).map((name) => ({ kind: 'agent' as const, name })),
    ...(item.tools ?? []).map((name) => ({ kind: 'tool' as const, name })),
];

/** The packages with all they need, what is needed first (the order they are installed in). */
export function withNeeds(targets: PackageRef[], known: LinkedPackage[]): PackageRef[] {
    const out: PackageRef[] = [];
    const visiting = new Set<string>();
    const visit = (ref: PackageRef) => {
        const key = `${ref.kind}:${ref.name}`;
        if (visiting.has(key)) return;
        visiting.add(key);
        const item = known.find((other) => samePackage(other, ref));
        for (const need of item ? needsOf(item) : []) visit(need);
        out.push(refOf(ref));
    };
    for (const target of targets) visit(target);
    return out;
}

/** The packages that need this one. */
export const neededBy = (target: PackageRef, installed: LinkedPackage[]): PackageRef[] =>
    installed.filter((item) => !samePackage(item, target) && has(needsOf(item), target)).map(refOf);

/**
 * What uninstalling a package takes away: itself, then what it needed and nothing else needs (of the same app, and never
 * an agent a chat offers: people use it without the workflow). `blockedBy`: the packages that need it, of any app.
 */
export function uninstallPlan(target: PackageRef, installed: LinkedPackage[], own: (item: PackageRef) => boolean): { remove: PackageRef[]; blockedBy: PackageRef[] } {
    const remove = [refOf(target)];
    for (let grown = true; grown;) {
        grown = false;
        for (const item of installed) {
            if (has(remove, item) || !own(item) || (item.kind === 'agent' && item.chat !== false)) continue;
            const users = neededBy(item, installed);
            if (!users.length || !users.every((user) => has(remove, user))) continue;
            remove.push(refOf(item));
            grown = true;
        }
    }
    return { remove, blockedBy: neededBy(target, installed) };
}

/** A package in the sheet of a runner. */
/** CR-093: the apps that installed a package, as the pages say them: `playbook 1.2.0, cms 1.0.0`. */
export const installedByText = (installedBy: ReadonlyArray<{ app: string; version: string }>) => installedBy.map((item) => `${item.app} ${item.version}`).join(', ');

export interface RunnerPackageItem extends PackageRef {
    owner: string;
    /** Of this app: only these are installed and uninstalled here. */
    own: boolean;
    label: string;
    description: string;
    /** The version on the runner (that of the app when it is not there). */
    version: string;
    /** `outdated`: the runner has another version than the app; `not-installed`: of the app, not there. */
    state: 'ready' | 'broken' | 'outdated' | 'not-installed';
    /** CR-079: `outdated`: the version the app has. */
    latest?: string;
    /** CR-093 (runner 2.23): the apps that installed it there, each with its version. */
    installedBy?: Array<{ app: string; version: string }>;
    /**
     * CR-079: why it cannot be uninstalled now, said before the click: the packages that need it (by name; `others`:
     * those of organizations the viewer does not see), or the organizations that have it on (a workflow).
     */
    blocked?: { neededBy?: string[]; others?: number; on?: PackageUsers };
    problem?: string;
    /** Somebody uninstalled it here: it comes back only when it is installed again. */
    uninstalled?: { at: string; by?: string };
}

/** What the sheet of a runner shows of its packages, to whoever administers it. */
export interface RunnerPackagesState {
    /** `unreachable`, `too-old`: nothing is known of what is there; the choices made are kept. */
    reach: 'ok' | 'unreachable' | 'too-old';
    packages: RunnerPackageItem[];
}

/** The organizations something is on for: the names of those the person may see, how many the others are. */
export interface PackageUsers {
    organizations: string[];
    others: number;
}

/** Where a package is installed, for the pages (only the runners the person may see). */
export interface PackageInstalledOn {
    runner: { id: string; name: string };
    version: string;
    /** The person administers the runner (its sheet opens). */
    manage: boolean;
}
/** By package (`activationKey`), where it is installed; `unread`: the runners that did not answer. */
export interface PackagesInstalled {
    installed: Record<string, PackageInstalledOn[]>;
    unread: string[];
}

/** What an organization uses that a runner does not have. */
export interface MissingPackages {
    missing: Array<PackageRef & { label: string; own: boolean }>;
    /** The person administers the runner: those of the app may be installed with the choice. */
    canInstall: boolean;
}
