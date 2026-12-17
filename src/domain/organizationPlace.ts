// CR-074: where an organization works. Two choices of its admins: the runner of the background work (its workflows and
// the agents they launch, never the Cloud) and where its chats go (a runner, or the Cloud); each with a default model
// and effort. A project chooses its models, its memory and its budget, no runner any more (`ProjectSettings.where` of
// CR-047): `planPlaces` says what the choices saved before become.
import type { AgentEffort } from './projectModels';
import { CLOUD_PLACE } from './projectSettings';

/** A model and its effort: `<provider>::<model>` on a runner, the id of the catalog on the Cloud. */
export type PlaceDefault = { model?: string; effort?: AgentEffort };

/** Where an organization works, as its people see it. */
export interface OrganizationPlace {
    organization?: string;
    /** The background work: the workflows and their agents. `default`: that of the organization on this runner. */
    background: { runnerId?: string; default: PlaceDefault | null };
    /**
     * The chats. `where`: where they go now (a runner, `cloud`, or nowhere); `chosen`: false when they follow the
     * background. `default`: what a chat starts with; `ownDefault`: false when it is the one of where they go.
     */
    chat: { where?: string; chosen: boolean; default: PlaceDefault | null; ownDefault: boolean };
    /** The projects that had chosen another place, which the organization could not take over (until its admin saves). */
    left?: Array<{ project: string; where: string }>;
}

/** What an admin changes; a field left out stays. */
export interface OrganizationPlacePatch {
    background?: { runnerId?: string; default?: PlaceDefault | null };
    /** `where`: null follows the background again. `default`: null takes the one of where the chats go. */
    chat?: { where?: string | null; default?: PlaceDefault | null };
    /** CR-075: installs first, on the runners it goes to, the packages of the app it uses and they do not have. */
    install?: boolean;
}

export interface PlacesPlan {
    /** The runner of the background work, when the organization had none. */
    background?: string;
    /** The runner of the chats. */
    chat?: string;
    /** The choices that became none of these. */
    left: Array<{ project: string; where: string }>;
}

/**
 * What the places chosen by the projects of an organization become. Never a guess: one choice of every project becomes
 * the organization's, different ones are left to its admin. A project on the Cloud had its chat on the runner all the
 * same (only its agents were on the keys of the Cloud), so it never sends the chats of the organization there.
 * `followers`: whether a project follows the organization (unknown counts as yes).
 */
export function planPlaces(given: { runnerId?: string; chatWhere?: string; choices: Array<{ project: string; where: string }>; usable: (runnerId: string) => boolean; followers: boolean }): PlacesPlan {
    // A runner that went was already ignored: the project followed the organization.
    const choices = given.choices.filter((item) => item.where === CLOUD_PLACE || given.usable(item.where));
    const other = choices.filter((item) => item.where !== given.runnerId);
    if (!other.length) return { left: [] };
    const places = [...new Set(choices.map((item) => item.where))];
    const one = places.length === 1 && places[0] !== CLOUD_PLACE ? places[0] : undefined;
    if (one && !given.runnerId) return { background: one, left: [] };
    if (one && !given.chatWhere && !given.followers) return { chat: one, left: [] };
    return { left: other.filter((item) => item.where !== given.chatWhere) };
}
