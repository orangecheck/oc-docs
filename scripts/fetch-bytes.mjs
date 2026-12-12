/**
 * A read from the network that tries again when the network failed rather than
 * the server. On 2026-12-12 a CI runner's DNS answered ENOTFOUND for
 * cdn.jsdelivr.net once, and the jsDelivr check failed a change that was fine.
 * A thrown fetch or body read, a 429 or a 5xx is tried again, up to four tries
 * in all; any other status is handed back at once, and so is every check on
 * what was read. npm-latest.mjs reads the registry the same way.
 */

const TRIES = 4;

/** What a failed fetch says: the cause (getaddrinfo ENOTFOUND …) when it has one. */
export function failure(err) {
    return err?.cause?.message ?? err?.message ?? String(err);
}

/**
 * @template T
 * @param {string} url
 * @param {{
 *     init?: { method?: string },
 *     read?: (res: Response) => Promise<T>,
 *     fetch?: (url: string, init?: { method?: string }) => Promise<Response>,
 *     sleep?: (ms: number) => Promise<void>,
 *     log?: (line: string) => void,
 * }} [opts] read runs on a 2xx inside the retry; the network, clock and log are what a test replaces
 * @returns {Promise<{ res: Response, body: T | undefined }>} body is undefined for any status but a 2xx
 */
export async function fetchRetry(
    url,
    {
        init,
        read = async () => undefined,
        fetch = globalThis.fetch,
        sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
        log = console.log,
    } = {}
) {
    for (let attempt = 1; ; attempt++) {
        let why;
        try {
            const res = await fetch(url, init);
            if (res.ok) return { res, body: await read(res) };
            if (res.status !== 429 && res.status < 500) return { res, body: undefined };
            why = `HTTP ${res.status}`;
        } catch (err) {
            why = failure(err);
        }
        if (attempt === TRIES) throw new Error(`${url}: ${why} on all ${TRIES} tries`);
        log(`${url}: ${why}, trying again in ${5 * attempt} s`);
        await sleep(5_000 * attempt);
    }
}

/**
 * @param {string} url
 * @param {Parameters<typeof fetchRetry>[1]} [deps]
 * @returns {Promise<Buffer>}
 */
export async function fetchBytes(url, deps = {}) {
    const { res, body } = await fetchRetry(url, {
        ...deps,
        read: async (r) => Buffer.from(await r.arrayBuffer()),
    });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return body;
}
