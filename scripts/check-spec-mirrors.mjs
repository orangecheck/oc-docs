/**
 * Fail when a page that mirrors a spec names a version other than the spec's latest release.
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
 * a check that saw nothing proves nothing. Needs the network
 * (raw.githubusercontent.com).
 *
 * Usage: node scripts/check-spec-mirrors.mjs
 */
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PAGES = 'src/pages';
const RAW = process.env.OC_SPEC_RAW ?? 'https://raw.githubusercontent.com/orangecheck';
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

async function changelog(repo) {
    const url = `${RAW}/${repo}/main/CHANGELOG.md`;
    let last = '';
    for (let attempt = 0; attempt < 2; attempt++) {
        try {
            const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
            if (r.ok) return await r.text();
            last = `HTTP ${r.status}`;
            if (r.status < 500) break;
        } catch (e) {
            last = e instanceof Error ? e.message : String(e);
        }
    }
    throw new Error(`${url}: ${last}`);
}

async function main() {
    const failures = [];
    const lines = [];
    let compared = 0;
    for (const [verb, repo] of Object.entries(SPECS)) {
        const file = `${PAGES}/${verb}/spec.mdx`;
        if (!existsSync(file)) {
            if (NO_SPEC_PAGE.has(verb)) lines.push(`${verb}: no ${file}, nothing to compare`);
            else
                failures.push(
                    `${file} is missing; only ${[...NO_SPEC_PAGE].join(', ')} has no spec page`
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
    }
    console.log(`spec mirrors: ${compared} compared · ${failures.length} wrong`);
    for (const l of lines) console.log(`  ${l}`);
    for (const f of failures) console.log(`  FAIL ${f}`);
    if (failures.length > 0) process.exitCode = 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();
