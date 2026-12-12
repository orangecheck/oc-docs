// scripts/npm-latest.mjs against a scripted registry and clock, so no request leaves the
// box. It replays 2026-11-03: lock-core 1.5.0 was listed as latest at 21:16:25, and its
// tarball still answered 404 when a docs check read it two minutes later. The wait
// returns only once the tarball is served, gives up after 15 minutes, and never waits
// for a version published more than an hour ago. A registry read that fails on the
// network or answers 5xx is tried again (2026-12-12, a runner's DNS); a tarball read
// that fails on the network is waited out like a 404.
import { describe, expect, it } from 'vitest';

import { latestServed } from '../../scripts/npm-latest.mjs';

const TARBALL = 'https://registry.npmjs.org/@orangecheck/lock-core/-/lock-core-1.5.0.tgz';
const REGISTRY = 'https://registry.npmjs.org/@orangecheck%2flock-core';

function dnsFailure() {
    return new TypeError('fetch failed', {
        cause: new Error('getaddrinfo ENOTFOUND registry.npmjs.org'),
    });
}

function registry({
    published = '2026-11-03T21:16:25.536Z',
    servedFrom = Infinity,
    statuses = [200],
    headFails = 0,
    deprecated,
}: {
    published?: string | null;
    servedFrom?: number;
    // The registry's answer to each read in turn; the last one repeats.
    statuses?: Array<number | 'ENOTFOUND'>;
    // How many tarball reads fail on the network before the rest are answered.
    headFails?: number;
    deprecated?: string;
} = {}) {
    const start = Date.parse('2026-11-03T21:18:20Z');
    let t = start;
    const heads: number[] = [];
    const reads: string[] = [];
    const logs: string[] = [];
    const doc = {
        'dist-tags': { latest: '1.5.0' },
        time: { '1.5.0': published },
        versions: { '1.5.0': { deprecated, dist: { tarball: TARBALL } } },
    };
    const deps = {
        fetch: async (url: string, init?: { method?: string }) => {
            if (init?.method === 'HEAD') {
                expect(url).toBe(TARBALL);
                heads.push(t);
                if (heads.length <= headFails) throw dnsFailure();
                return new Response(null, { status: t >= servedFrom ? 200 : 404 });
            }
            reads.push(url);
            const status = statuses[Math.min(reads.length, statuses.length) - 1];
            if (status === 'ENOTFOUND') throw dnsFailure();
            if (status !== 200) return new Response(null, { status });
            return new Response(JSON.stringify(doc), { status: 200 });
        },
        now: () => t,
        // The clock only moves here, so a wait with no end would never yield to a test timeout.
        sleep: async (ms: number) => {
            t += ms;
            if (t - start > 60 * 60_000) throw new Error('still waiting an hour later');
        },
        log: (line: string) => logs.push(line),
    };
    return { deps, heads, reads, logs, clock: () => t };
}

describe('latestServed', () => {
    it('waits for a fresh version until npm serves its tarball', async () => {
        const served = Date.parse('2026-11-03T21:22:00Z');
        const r = registry({ servedFrom: served });
        await expect(latestServed('@orangecheck/lock-core', r.deps)).resolves.toEqual({
            latest: '1.5.0',
            deprecated: undefined,
        });
        expect(r.reads).toEqual([REGISTRY]);
        // 404 at 21:18:20, :30, :50, 21:19:30, 21:20:50, then served at 21:22:50.
        expect(r.heads.map((h) => new Date(h).toISOString().slice(11, 19))).toEqual([
            '21:18:20',
            '21:18:30',
            '21:18:50',
            '21:19:30',
            '21:20:50',
            '21:22:50',
        ]);
        expect(r.clock()).toBeGreaterThanOrEqual(served);
        expect(r.logs[0]).toBe(
            '@orangecheck/lock-core@1.5.0 was published at 2026-11-03T21:16:25.536Z; npm answers 404 for its tarball, waiting 10 s'
        );
    });

    it('gives up after 15 minutes on a tarball npm never serves, naming it', async () => {
        const r = registry();
        const start = r.clock();
        await expect(latestServed('@orangecheck/lock-core', r.deps)).rejects.toThrow(
            `@orangecheck/lock-core@1.5.0 was published at 2026-11-03T21:16:25.536Z and npm still answers 404 for ${TARBALL}; run this check again once npm serves it`
        );
        expect(r.clock() - start).toBeGreaterThanOrEqual(15 * 60_000);
        expect(r.clock() - start).toBeLessThanOrEqual(15 * 60_000 + 120_000);
    });

    it('does not wait for a version published more than an hour ago', async () => {
        const r = registry({ published: '2026-11-03T20:18:19Z', deprecated: 'use lock-client' });
        await expect(latestServed('@orangecheck/lock-core', r.deps)).resolves.toEqual({
            latest: '1.5.0',
            deprecated: 'use lock-client',
        });
        expect(r.heads).toEqual([]);
    });

    it('does not wait for a version npm gives no publish time for', async () => {
        const r = registry({ published: null });
        await latestServed('@orangecheck/lock-core', r.deps);
        expect(r.heads).toEqual([]);
    });

    it('answers null for a package npm does not have, and throws at once on any other refusal', async () => {
        const missing = registry({ statuses: [404] });
        await expect(
            latestServed('@orangecheck/no-such-package', missing.deps)
        ).resolves.toBeNull();
        expect(missing.reads).toHaveLength(1);
        expect(missing.heads).toEqual([]);

        const refused = registry({ statuses: [403] });
        await expect(latestServed('@orangecheck/lock-core', refused.deps)).rejects.toThrow(
            'registry 403 for @orangecheck/lock-core'
        );
        expect(refused.reads).toHaveLength(1);
    });

    it('tries a registry read again after a DNS failure and a 503', async () => {
        const r = registry({
            statuses: ['ENOTFOUND', 503, 200],
            published: '2026-11-03T20:18:19Z',
        });
        await expect(latestServed('@orangecheck/lock-core', r.deps)).resolves.toEqual({
            latest: '1.5.0',
            deprecated: undefined,
        });
        expect(r.reads).toEqual([REGISTRY, REGISTRY, REGISTRY]);
        expect(r.logs).toEqual([
            `${REGISTRY}: getaddrinfo ENOTFOUND registry.npmjs.org, trying again in 5 s`,
            `${REGISTRY}: HTTP 503, trying again in 10 s`,
        ]);
    });

    it('gives up on a registry that answers 503 to every try, naming it', async () => {
        const r = registry({ statuses: [503] });
        await expect(latestServed('@orangecheck/lock-core', r.deps)).rejects.toThrow(
            `${REGISTRY}: HTTP 503 on all 4 tries`
        );
        expect(r.reads).toHaveLength(4);
    });

    it('waits out a tarball read that fails on the network', async () => {
        const r = registry({ servedFrom: 0, headFails: 2 });
        await expect(latestServed('@orangecheck/lock-core', r.deps)).resolves.toEqual({
            latest: '1.5.0',
            deprecated: undefined,
        });
        expect(r.heads).toHaveLength(3);
        expect(r.logs[0]).toBe(
            '@orangecheck/lock-core@1.5.0 was published at 2026-11-03T21:16:25.536Z; npm failed to answer (getaddrinfo ENOTFOUND registry.npmjs.org) for its tarball, waiting 10 s'
        );
    });

    it('names a network failure when the tarball read never succeeds', async () => {
        const r = registry({ headFails: Infinity });
        await expect(latestServed('@orangecheck/lock-core', r.deps)).rejects.toThrow(
            `npm still failed to answer (getaddrinfo ENOTFOUND registry.npmjs.org) for ${TARBALL}`
        );
    });
});
