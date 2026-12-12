// scripts/fetch-bytes.mjs against a scripted network, so no request leaves the box. It
// replays 2026-12-12: a runner's DNS answered ENOTFOUND for cdn.jsdelivr.net once and
// failed the jsDelivr check on a change that was fine. A failed network or a 429/5xx is
// tried again, four tries in all, and so is a body that breaks off; a 404 or a 403
// fails on the first try.
import { describe, expect, it } from 'vitest';

import { fetchBytes, fetchRetry } from '../../scripts/fetch-bytes.mjs';

const URL_ = 'https://cdn.jsdelivr.net/npm/@orangecheck/me-client@0.71.0/dist/button.css';

function network(answers: Array<number | 'ENOTFOUND' | 'BROKEN'>) {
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
            if (a === 'BROKEN') {
                // A 200 whose body breaks off mid-read, as a dropped connection does.
                const body = new ReadableStream({
                    start(c) {
                        c.error(new Error('terminated'));
                    },
                });
                return new Response(body, { status: 200 });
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

    it('tries again when a body breaks off mid-read', async () => {
        const n = network(['BROKEN', 200]);
        expect((await fetchBytes(URL_, n.deps)).toString()).toBe('bytes');
        expect(n.calls).toHaveLength(2);
        expect(n.sleeps).toEqual([5_000]);
        expect(n.logs).toEqual([`${URL_}: terminated, trying again in 5 s`]);
    });

    it('tries again after a 500 and names the status', async () => {
        const n = network([500, 200]);
        expect((await fetchBytes(URL_, n.deps)).toString()).toBe('bytes');
        expect(n.logs).toEqual([`${URL_}: HTTP 500, trying again in 5 s`]);
    });

    it('names the status when every try was a 5xx', async () => {
        const n = network([502, 503, 500, 504]);
        await expect(fetchBytes(URL_, n.deps)).rejects.toThrow(`${URL_}: HTTP 504 on all 4 tries`);
    });

    it('gives up after four failed tries and says why', async () => {
        const n = network(['ENOTFOUND', 'ENOTFOUND', 'ENOTFOUND', 'ENOTFOUND']);
        await expect(fetchBytes(URL_, n.deps)).rejects.toThrow(
            `${URL_}: getaddrinfo ENOTFOUND cdn.jsdelivr.net on all 4 tries`
        );
        expect(n.calls).toHaveLength(4);
        expect(n.sleeps).toEqual([5_000, 10_000, 15_000]);
    });

    it('fails a 404 or a 403 on the first try', async () => {
        for (const status of [404, 403]) {
            const n = network([status]);
            await expect(fetchBytes(URL_, n.deps)).rejects.toThrow(`${URL_}: HTTP ${status}`);
            expect(n.calls).toHaveLength(1);
            expect(n.sleeps).toEqual([]);
        }
    });
});

describe('fetchRetry', () => {
    it('hands back a 404 at once, unread, for the caller to judge', async () => {
        const n = network([404]);
        let reads = 0;
        const got = await fetchRetry(URL_, {
            ...n.deps,
            read: async () => {
                reads++;
            },
        });
        expect(got.res.status).toBe(404);
        expect(got.body).toBeUndefined();
        expect(reads).toBe(0);
        expect(n.sleeps).toEqual([]);
    });
});
