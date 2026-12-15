// #50 (runner 2.18): the latest release of the image of a runner built FROM llmnative-runner.
import { afterEach, describe, expect, it } from 'vitest';
import { forgetImageReleases, imageRepositoryOf, latestImageRelease } from '../../src/server/imageReleases';

afterEach(() => forgetImageReleases());

describe('the repository of an image', () => {
    it('a registry and a name; Docker Hub when it names no registry', () => {
        expect(imageRepositoryOf('ghcr.io/acme/app-runner')).toEqual({ registry: 'ghcr.io', name: 'acme/app-runner' });
        expect(imageRepositoryOf('acme/app-runner')).toEqual({ registry: 'registry-1.docker.io', name: 'acme/app-runner' });
        expect(imageRepositoryOf('docker.io/acme/app-runner')).toEqual({ registry: 'registry-1.docker.io', name: 'acme/app-runner' });
    });

    it('not a public registry (an address, a port, localhost) or not a name: none', () => {
        expect(imageRepositoryOf('10.0.0.5/acme/app')).toBeNull();
        expect(imageRepositoryOf('localhost/acme/app')).toBeNull();
        expect(imageRepositoryOf('registry.local:5000/acme/app')).toBeNull();
        expect(imageRepositoryOf('ghcr.io/Acme/App Runner')).toBeNull();
    });
});

describe('the latest release of an image', () => {
    const tags = (list: string[], seen: string[] = []) => (async (input: string | URL | Request) => {
        const url = String(input);
        seen.push(url);
        if (url.startsWith('https://ghcr.io/v2/')) return Response.json({ tags: list });
        return new Response('{}', { status: 404 });
    }) as typeof fetch;

    it('the highest x.y.z tag, kept ten minutes', async () => {
        const seen: string[] = [];
        expect(await latestImageRelease('ghcr.io/acme/app-runner', tags(['0.9.0', '0.10.0', 'latest', '0.11.0-rc.1'], seen), 0)).toBe('0.10.0');
        expect(await latestImageRelease('ghcr.io/acme/app-runner', tags(['9.9.9'], seen), 60_000)).toBe('0.10.0');
        expect(seen).toHaveLength(1);
        expect(await latestImageRelease('ghcr.io/acme/app-runner', tags(['9.9.9'], seen), 11 * 60_000)).toBe('9.9.9');
    });

    it('a token whose realm is not a public https address: not asked, none', async () => {
        const asked: string[] = [];
        const fetchImpl = (async (input: string | URL | Request) => {
            const url = String(input);
            asked.push(url);
            return new Response('{}', { status: 401, headers: { 'www-authenticate': 'Bearer realm="http://10.0.0.1/token",service="x"' } });
        }) as typeof fetch;
        expect(await latestImageRelease('ghcr.io/acme/app-runner', fetchImpl, 0)).toBeNull();
        expect(asked).toEqual(['https://ghcr.io/v2/acme/app-runner/tags/list?n=1000']);
    });

    it('a registry that does not answer, or an image that is not one: none, not kept', async () => {
        const failing = (async () => { throw new Error('down'); }) as unknown as typeof fetch;
        expect(await latestImageRelease('ghcr.io/acme/app-runner', failing, 0)).toBeNull();
        expect(await latestImageRelease('ghcr.io/acme/app-runner', tags(['1.0.0']), 1)).toBe('1.0.0');
        expect(await latestImageRelease('localhost/acme/app', tags(['1.0.0']), 0)).toBeNull();
    });
});
