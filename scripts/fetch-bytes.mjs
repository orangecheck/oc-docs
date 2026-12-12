/**
 * A file's bytes from the network, trying again when the network failed rather
 * than the server. On 2026-12-12 a CI runner's DNS answered ENOTFOUND for
 * cdn.jsdelivr.net once, and the jsDelivr check failed a change that was fine.
 * A thrown fetch or body read, a 429 or a 5xx is tried again, up to four tries
 * in all; any other status fails at once, and so does every check on the bytes.
 */

const TRIES = 4;

/**
 * @param {string} url
 * @param {{
 *     fetch?: (url: string) => Promise<Response>,
 *     sleep?: (ms: number) => Promise<void>,
 *     log?: (line: string) => void,
 * }} [deps] the network, clock and log, which a test replaces
 * @returns {Promise<Buffer>}
 */
export async function fetchBytes(
    url,
    {
        fetch = globalThis.fetch,
        sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
        log = console.log,
    } = {}
) {
    for (let attempt = 1; ; attempt++) {
        let status;
        let why;
        try {
            const res = await fetch(url);
            if (res.ok) return Buffer.from(await res.arrayBuffer());
            status = res.status;
        } catch (err) {
            why = err?.cause?.message ?? err?.message ?? String(err);
        }
        if (status !== undefined) {
            if (status !== 429 && status < 500) throw new Error(`${url}: HTTP ${status}`);
            why = `HTTP ${status}`;
        }
        if (attempt === TRIES) throw new Error(`${url}: ${why} on all ${TRIES} tries`);
        log(`${url}: ${why}, trying again in ${5 * attempt} s`);
        await sleep(5_000 * attempt);
    }
}
