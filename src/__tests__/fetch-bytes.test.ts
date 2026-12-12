// scripts/fetch-bytes.mjs against a scripted network, so no request leaves the box. It
// replays 2026-12-12: a runner's DNS answered ENOTFOUND for cdn.jsdelivr.net once and
// failed the jsDelivr check on a change that was fine. A failed network or a 429/5xx is
// tried again, four tries in all; a 404 fails on the first try.
import { describe, expect, it } from 'vitest';

import { fetchBytes } from '../../scripts/fetch-bytes.mjs';

const URL_ = 'https://cdn.jsdelivr.net/npm/@orangecheck/me-client@0.71.0/dist/button.css';

function network(answers: Array<number | 'ENOTFOUND'>) {
    const calls: string[] = [];
    const sleeps: number[] = [];
    const logs: string[] = [];
    const deps = {
        fetch: async (url: string) => {
            calls.push(url);
            const a = answers[calls.length - 1];
            if (a === undefined) throw new Error('fetched more often than scripted');
            if (a === 'ENOTFOUND') {
                throw new TypeError('fetch failed', {
                    cause: new Error(`getaddrinfo ENOTFOUND cdn.jsdelivr.net`),
                });
            }
            return new Response(a === 200 ? 'bytes' : 'no', { status: a });
        },
        sleep: async (ms: number) => {
            sleeps.push(ms);
        },
        log: (line: string) => {
            logs.push(line);
        },
    };
    return { deps, calls, sleeps, logs };
}

describe('fetchBytes', () => {
    it('returns the bytes on the first try', async () => {
        const n = network([200]);
        expect((await fetchBytes(URL_, n.deps)).toString()).toBe('bytes');
        expect(n.calls).toEqual([URL_]);
        expect(n.sleeps).toEqual([]);
    });

    it('tries again after a DNS failure and returns the bytes', async () => {
        const n = network(['ENOTFOUND', 'ENOTFOUND', 200]);
        expect((await fetchBytes(URL_, n.deps)).toString()).toBe('bytes');
        expect(n.calls).toHaveLength(3);
        expect(n.sleeps).toEqual([5_000, 10_000]);
        expect(n.logs[0]).toContain('getaddrinfo ENOTFOUND cdn.jsdelivr.net');
    });

    it('tries again after a 503 and after a 429', async () => {
        const n = network([503, 429, 200]);
        expect((await fetchBytes(URL_, n.deps)).toString()).toBe('bytes');
        expect(n.calls).toHaveLength(3);
    });

    it('gives up after four failed tries and says why', async () => {
        const n = network(['ENOTFOUND', 'ENOTFOUND', 'ENOTFOUND', 'ENOTFOUND']);
        await expect(fetchBytes(URL_, n.deps)).rejects.toThrow(
            `${URL_}: getaddrinfo ENOTFOUND cdn.jsdelivr.net on all 4 tries`
        );
        expect(n.calls).toHaveLength(4);
        expect(n.sleeps).toEqual([5_000, 10_000, 15_000]);
    });

    it('fails a 404 on the first try', async () => {
        const n = network([404]);
        await expect(fetchBytes(URL_, n.deps)).rejects.toThrow(`${URL_}: HTTP 404`);
        expect(n.calls).toHaveLength(1);
        expect(n.sleeps).toEqual([]);
    });
});
