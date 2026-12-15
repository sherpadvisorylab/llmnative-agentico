// #50 (runner 2.18): the latest release of the image of a runner built FROM llmnative-runner, from the tags of its
// repository in its registry (OCI distribution: GET /v2/<name>/tags/list, with the anonymous token the registry asks
// for in its WWW-Authenticate). Public images only; kept ten minutes per repository; a failed read is not kept.

const RELEASE_TTL = 10 * 60_000;
const VERSION = /^\d+\.\d+\.\d+$/;
/** A registry by its public name: no address, no port of a machine of the network, no localhost. */
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const NAME = /^[a-z0-9]+([._-][a-z0-9]+)*(\/[a-z0-9]+([._-][a-z0-9]+)*)+$/;

const cache = new Map<string, { version: string | null; at: number }>();

/** The registry and the name of an image (`ghcr.io/acme/app-runner`); Docker Hub when it names no registry. */
export function imageRepositoryOf(repository: string): { registry: string; name: string } | null {
    const parts = repository.trim().toLowerCase().split('/');
    // As Docker: a first part with a dot or a port, or localhost, names a registry (then checked as a public one).
    const named = parts.length > 1 && (/[.:]/.test(parts[0]) || parts[0] === 'localhost');
    const registry = named ? parts[0] : 'registry-1.docker.io';
    const rest = named ? parts.slice(1) : parts.length === 1 ? ['library', parts[0]] : parts;
    const name = rest.join('/');
    if (!HOST.test(registry) || !NAME.test(name)) return null;
    return { registry: registry === 'docker.io' ? 'registry-1.docker.io' : registry, name };
}

/** Compares two versions x.y.z. */
const compare = (a: string, b: string) => {
    const [x, y] = [a.split('.').map(Number), b.split('.').map(Number)];
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
};

/** The Bearer challenge of a registry: where to ask a token, for which service and scope. */
function challengeOf(header: string | null): { realm: string; service?: string; scope?: string } | null {
    if (!header || !/^bearer\s/i.test(header)) return null;
    const values = Object.fromEntries([...header.matchAll(/(\w+)="([^"]*)"/g)].map((match) => [match[1].toLowerCase(), match[2]]));
    if (!values.realm) return null;
    try {
        const realm = new URL(values.realm);
        if (realm.protocol !== 'https:' || !HOST.test(realm.hostname)) return null;
    } catch {
        return null;
    }
    return { realm: values.realm, ...(values.service ? { service: values.service } : {}), ...(values.scope ? { scope: values.scope } : {}) };
}

/**
 * The highest version tag (x.y.z) of an image, or null when it cannot be read (a private image, a registry that does
 * not answer, a repository that is not one).
 */
export async function latestImageRelease(repository: string, fetchImpl: typeof fetch, now = Date.now()): Promise<string | null> {
    const image = imageRepositoryOf(repository);
    if (!image) return null;
    const key = `${image.registry}/${image.name}`;
    const kept = cache.get(key);
    if (kept && now - kept.at < RELEASE_TTL) return kept.version;
    const tagsUrl = `https://${image.registry}/v2/${image.name}/tags/list?n=1000`;
    const timeout = () => AbortSignal.timeout(10_000);
    try {
        let answer = await fetchImpl(tagsUrl, { headers: { accept: 'application/json' }, signal: timeout(), redirect: 'error' });
        if (answer.status === 401) {
            const challenge = challengeOf(answer.headers.get('www-authenticate'));
            if (!challenge) return null;
            const tokenUrl = new URL(challenge.realm);
            if (challenge.service) tokenUrl.searchParams.set('service', challenge.service);
            tokenUrl.searchParams.set('scope', challenge.scope ?? `repository:${image.name}:pull`);
            const granted = await fetchImpl(tokenUrl.toString(), { headers: { accept: 'application/json' }, signal: timeout(), redirect: 'error' });
            if (!granted.ok) return null;
            const { token, access_token: accessToken } = await granted.json() as { token?: string; access_token?: string };
            const bearer = token ?? accessToken;
            if (!bearer) return null;
            answer = await fetchImpl(tagsUrl, { headers: { accept: 'application/json', authorization: `Bearer ${bearer}` }, signal: timeout(), redirect: 'error' });
        }
        if (!answer.ok) return null;
        const { tags } = await answer.json() as { tags?: unknown };
        const versions = Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === 'string' && VERSION.test(tag)) : [];
        const version = versions.sort(compare).pop() ?? null;
        cache.set(key, { version, at: now });
        return version;
    } catch {
        return null;
    }
}

/** For the tests: the copies of the last minutes forgotten. */
export function forgetImageReleases(): void {
    cache.clear();
}
