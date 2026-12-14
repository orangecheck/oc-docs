/**
 * Fail when a page that mirrors a spec names a version other than the spec's latest release,
 * or a vector count other than that release's.
 *
 * Why: lock/spec.mdx said 2.5.0 for days after OC Lock 2.6.0 shipped, and
 * agent/spec.mdx said 1.11.0 after the 1.11.1 errata. The mirrors are copied by
 * hand and nothing compared them with the spec repos.
 *
 * A release is the newest `## [X.Y.Z]` heading in the spec repo's CHANGELOG.md
 * on main; `## [Unreleased]` is not one. A mirror is src/pages/<verb>/spec.mdx,
 * and every version it states (a SpecCard `version`, a `**Version:**` line, a
 * `**Status: X.Y.Z` line) must equal that release. OC Attest has no such page:
 * its pages summarize and state no version, so it is reported and skipped. Any
 * other missing page, or a CHANGELOG that cannot be read, fails the run, since
 * a check that saw nothing proves nothing.
 *
 * A vector count on any page under src/pages/<verb>/ ("24 canonical vectors",
 * "`v01`–`v24` test fixtures", "passes all 24") must equal the number of vector
 * files at the top of test-vectors/ in the release the spec page names, read
 * from that release's tag. Pages outside the verb folders, the conformance page
 * among them, count each repo's main and are not read.
 *
 * Needs the network (raw.githubusercontent.com, codeload.github.com). A read that
 * fails on the network, a 429 or a 5xx is tried again, as every network check
 * here does (fetch-bytes.mjs), each try under its own timeout.
 *
 * Usage: node scripts/check-spec-mirrors.mjs
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

import { fetchRetry } from './fetch-bytes.mjs';

const PAGES = 'src/pages';
const RAW = process.env.OC_SPEC_RAW ?? 'https://raw.githubusercontent.com/orangecheck';
const ARCHIVE = process.env.OC_SPEC_ARCHIVE ?? 'https://codeload.github.com/orangecheck';
const TIMEOUT_MS = 20_000;

// The verb pages and the spec repo each mirrors; OC Chat is a mode of OC Lock with its own repo.
const SPECS = {
    attest: 'oc-attest-protocol',
    lock: 'oc-lock-protocol',
    vote: 'oc-vote-protocol',
    stamp: 'oc-stamp-protocol',
    agent: 'oc-agent-protocol',
    pledge: 'oc-pledge-protocol',
    chat: 'oc-chat-protocol',
};

// Verbs whose pages state no spec version. Every other verb must have a spec page.
const NO_SPEC_PAGE = new Set(['attest']);

const SEMVER = String.raw`(\d+)\.(\d+)\.(\d+)`;
const RELEASE = new RegExp(String.raw`^## \[${SEMVER}\]`, 'gm');
const STATED = [
    new RegExp(String.raw`<SpecCard\b(?:"[^"]*"|[^>"])*?\bversion="v?${SEMVER}"`, 'g'),
    new RegExp(String.raw`\*\*Version:\*\*\s*v?${SEMVER}`, 'g'),
    new RegExp(String.raw`\*\*Status:\s*v?${SEMVER}`, 'g'),
];

// A vector file at the top of test-vectors/: v01-….json, tv01-….json or vc01-….json.
const VECTOR_FILE = /^test-vectors\/(?:tv|vc|v)\d+[^/]*\.json$/;
const COUNTED = String.raw`(?:canonical\s+|conformance\s+|test\s+)?(?:vectors|fixtures)\b`;
const COUNTS = [
    new RegExp(String.raw`\b(?<n>\d+)\s+${COUNTED}`, 'g'),
    new RegExp(String.raw`\b(?:passes|runs)\s+all\s+(?<n>\d+)\b`, 'g'),
    new RegExp(
        String.raw`\`?(?<p>tv|vc|v)0*1\`?\s*(?:–|-|to)\s*\`?\k<p>(?<n>\d+)\`?\s+${COUNTED}`,
        'g'
    ),
];

const parts = (m) => [Number(m[1]), Number(m[2]), Number(m[3])];
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const show = (v) => v.join('.');

/** The newest released version a CHANGELOG lists, or null when it lists none. */
export function latestRelease(changelog) {
    const versions = [...changelog.matchAll(RELEASE)].map(parts).sort(compare);
    return versions.at(-1) ?? null;
}

/** Every version a mirror page states, in the order they appear. */
export function statedVersions(page) {
    return STATED.flatMap((re) => [...page.matchAll(re)].map((m) => ({ at: m.index, v: parts(m) })))
        .sort((a, b) => a.at - b.at)
        .map((s) => s.v);
}

/** Every vector count a page states, with its line. */
export function statedCounts(page) {
    return COUNTS.flatMap((re) => [...page.matchAll(re)])
        .sort((a, b) => a.index - b.index)
        .map((m) => ({ line: page.slice(0, m.index).split('\n').length, n: Number(m.groups.n) }));
}

/** The paths of the files in a tar archive, a pax `path` record or ustar prefix included. */
function tarFiles(tar) {
    const files = [];
    let paxPath = null;
    for (let at = 0; at + 512 <= tar.length; ) {
        const header = tar.subarray(at, at + 512);
        if (header.every((b) => b === 0)) break;
        const field = (from, length) =>
            header
                .subarray(from, from + length)
                .toString('utf8')
                .replace(/\0[^]*$/, '');
        const size = parseInt(field(124, 12).trim() || '0', 8);
        const type = field(156, 1);
        const body = tar.subarray(at + 512, at + 512 + size).toString('utf8');
        at += 512 + Math.ceil(size / 512) * 512;
        if (type === 'x') {
            paxPath = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body)?.[1] ?? null;
            continue;
        }
        const prefix = field(345, 155);
        const name = paxPath ?? (prefix ? `${prefix}/${field(0, 100)}` : field(0, 100));
        paxPath = null;
        if (type === '0' || type === '') files.push(name);
    }
    return files;
}

/** How many vector files a release archive (.tar.gz, one top-level folder) holds. */
export function vectorCount(tarGz) {
    return tarFiles(gunzipSync(tarGz)).filter((path) =>
        VECTOR_FILE.test(path.slice(path.indexOf('/') + 1))
    ).length;
}

/** Every vector count stated on the pages under src/pages/<verb>/. */
function countsOn(verb) {
    const dir = `${PAGES}/${verb}`;
    if (!existsSync(dir)) return [];
    return readdirSync(dir, { recursive: true })
        .filter((name) => /\.mdx?$/.test(name))
        .sort()
        .flatMap((name) => {
            const file = join(dir, name);
            return statedCounts(readFileSync(file, 'utf8')).map((c) => ({ file, ...c }));
        });
}

async function get(url, read) {
    const { res, body } = await fetchRetry(url, {
        fetch: (u) => fetch(u, { signal: AbortSignal.timeout(TIMEOUT_MS) }),
        read,
    });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return body;
}

const changelog = (repo) => get(`${RAW}/${repo}/main/CHANGELOG.md`, (r) => r.text());
const archive = (repo, version) =>
    get(`${ARCHIVE}/${repo}/tar.gz/refs/tags/v${show(version)}`, async (r) =>
        Buffer.from(await r.arrayBuffer())
    );

async function main() {
    const failures = [];
    const lines = [];
    let compared = 0;
    for (const [verb, repo] of Object.entries(SPECS)) {
        const file = `${PAGES}/${verb}/spec.mdx`;
        const counts = countsOn(verb);
        if (!existsSync(file)) {
            if (!NO_SPEC_PAGE.has(verb))
                failures.push(
                    `${file} is missing; only ${[...NO_SPEC_PAGE].join(', ')} has no spec page`
                );
            else if (counts.length === 0) lines.push(`${verb}: no ${file}, nothing to compare`);
            for (const c of counts)
                failures.push(
                    `${c.file}:${c.line} counts vectors, but ${verb} has no spec page to name the release it counts`
                );
            continue;
        }
        let latest;
        try {
            latest = latestRelease(await changelog(repo));
        } catch (e) {
            failures.push(`${repo} CHANGELOG.md could not be read (${e.message})`);
            continue;
        }
        if (!latest) {
            failures.push(`${repo} CHANGELOG.md lists no released version`);
            continue;
        }
        const stated = statedVersions(readFileSync(file, 'utf8'));
        if (stated.length === 0) {
            failures.push(`${file} states no version; ${repo} has released ${show(latest)}`);
            continue;
        }
        for (const v of stated) {
            const c = compare(v, latest);
            if (c < 0) failures.push(`${file} says ${show(v)}, behind ${repo} ${show(latest)}`);
            if (c > 0)
                failures.push(
                    `${file} says ${show(v)}, which ${repo} has not released (latest ${show(latest)})`
                );
        }
        compared++;
        lines.push(`${verb}: ${stated.map(show).join(', ')} · ${repo} ${show(latest)}`);
        if (counts.length === 0) continue;
        const [release] = stated;
        let total;
        try {
            total = vectorCount(await archive(repo, release));
        } catch (e) {
            failures.push(`${repo} v${show(release)} could not be read (${e.message})`);
            continue;
        }
        for (const c of counts)
            if (c.n !== total)
                failures.push(
                    `${c.file}:${c.line} says ${c.n} vectors; ${repo} v${show(release)} has ${total}`
                );
        lines.push(
            `${verb}: ${counts.length} vector counts · ${repo} v${show(release)} has ${total}`
        );
    }
    console.log(`spec mirrors: ${compared} compared · ${failures.length} wrong`);
    for (const l of lines) console.log(`  ${l}`);
    for (const f of failures) console.log(`  FAIL ${f}`);
    if (failures.length > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
