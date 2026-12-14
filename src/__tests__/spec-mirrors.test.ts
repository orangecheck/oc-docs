// scripts/check-spec-mirrors.mjs run against a scratch pages tree with fetch stubbed, so
// no request leaves the box: a mirror one release behind its spec repo must fail the run, and so
// must a page whose vector count differs from the release it names.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
    latestRelease,
    statedCounts,
    statedVersions,
    vectorCount,
} from '../../scripts/check-spec-mirrors.mjs';

const RAW = 'https://raw.test/orangecheck';

const ARCHIVE = 'https://archive.test/orangecheck';

// Serves STUB_CHANGELOGS[repo] for each CHANGELOG URL; a number answers that status, 0 throws,
// as a timeout does, and -1 answers 200 with a body cut off mid-read. A list gives one answer per
// request, in order. An archive URL is served from STUB_ARCHIVES['<repo>@<ref>'], a .tar.gz path
// or a status, after any statuses listed for it in STUB_ARCHIVES_FIRST; any other ref answers 404.
// A request without a timeout, or with one an earlier request carried, answers 418. The waits
// between tries take no time, and each one of a second or more is written to stderr as 'wait <ms>'.
const STUB = `
import { readFileSync } from 'node:fs';
const logs = JSON.parse(process.env.STUB_CHANGELOGS);
const archives = JSON.parse(process.env.STUB_ARCHIVES);
const firsts = JSON.parse(process.env.STUB_ARCHIVES_FIRST);
const wait = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms, ...args) => {
    if (ms >= 1000) process.stderr.write('wait ' + ms + '\\n');
    return wait(fn, 0, ...args);
};
const seen = new WeakSet();
globalThis.fetch = async (url, init) => {
    const signal = init?.signal;
    if (!(signal instanceof AbortSignal) || seen.has(signal)) return new Response('', { status: 418 });
    seen.add(signal);
    const parts = String(url).split('/');
    if (parts.includes('tar.gz')) {
        const key = parts.at(-5) + '@' + parts.at(-1);
        const first = firsts[key]?.shift();
        if (first !== undefined) return new Response('', { status: first });
        const got = archives[key] ?? 404;
        if (typeof got === 'number') return new Response('', { status: got });
        return new Response(readFileSync(got), { status: 200 });
    }
    const repo = parts.at(-3);
    const log = Array.isArray(logs[repo]) ? logs[repo].shift() : logs[repo];
    if (log === 0) throw new Error('timed out');
    if (log === -1) {
        const cut = new ReadableStream({ pull: (c) => c.error(new Error('connection reset')) });
        return new Response(cut, { status: 200 });
    }
    if (typeof log === 'number') return new Response('', { status: log });
    return new Response(log ?? '', { status: log === undefined ? 404 : 200 });
};
`;

const card = (repo: string, v: string) =>
    `<SpecCard\n    repo="${repo}"\n    kind="spec"\n    note="a -> b"\n    version="v${v}"\n/>\n`;

const log = (...versions: string[]) =>
    [
        '# Changelog',
        '',
        '## [Unreleased]',
        '',
        ...versions.map((v) => `## [${v}] — 2026-11-21\n`),
    ].join('\n');

// Every verb with a spec page, and its repo. OC Attest has none.
const REPOS: Record<string, string> = {
    lock: 'oc-lock-protocol',
    vote: 'oc-vote-protocol',
    stamp: 'oc-stamp-protocol',
    agent: 'oc-agent-protocol',
    pledge: 'oc-pledge-protocol',
    chat: 'oc-chat-protocol',
};
const CURRENT_PAGES = Object.fromEntries(
    Object.entries(REPOS).map(([verb, repo]) => [verb, card(repo, '1.0.0')])
);
const CURRENT_LOGS = Object.fromEntries(Object.values(REPOS).map((repo) => [repo, log('1.0.0')]));

/** A release archive as GitHub builds it: every path under one `<repo>-<version>/` folder. */
function tarball(dir: string, root: string, paths: string[], format = 'pax') {
    for (const path of paths) {
        mkdirSync(dirname(join(dir, root, path)), { recursive: true });
        writeFileSync(join(dir, root, path), '{}\n');
    }
    const out = join(dir, `${root}.tar.gz`);
    const tar = spawnSync('tar', [`--format=${format}`, '-czf', out, '-C', dir, root]);
    if (tar.status !== 0) throw new Error(String(tar.stderr));
    return out;
}

const vectors = (n: number) =>
    Array.from(
        { length: n },
        (_, i) => `test-vectors/v${String(i + 1).padStart(2, '0')}-case.json`
    );

type Extra = {
    files?: Record<string, string>;
    archives?: Record<string, string[] | number>;
    archivesFirst?: Record<string, number[]>;
};

/**
 * Runs the checker over a tree where every mirror names its repo's latest release, with `pages`
 * (verb → page text, null to leave the page out) and `logs` (repo → stubbed answer) laid over it.
 * `files` adds pages by path under src/pages; `archives` serves '<repo>@<ref>' release archives,
 * each after the statuses `archivesFirst` lists for it.
 */
function run(
    pages: Record<string, string | null> = {},
    logs: Record<string, string | number | (string | number)[]> = {},
    { files = {}, archives = {}, archivesFirst = {} }: Extra = {}
) {
    const dir = mkdtempSync(join(tmpdir(), 'spec-mirrors-'));
    for (const [verb, text] of Object.entries({ ...CURRENT_PAGES, ...pages })) {
        if (text === null) continue;
        mkdirSync(join(dir, 'src/pages', verb), { recursive: true });
        writeFileSync(join(dir, 'src/pages', verb, 'spec.mdx'), text);
    }
    for (const [path, text] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, 'src/pages', path)), { recursive: true });
        writeFileSync(join(dir, 'src/pages', path), text);
    }
    const served = Object.fromEntries(
        Object.entries(archives).map(([key, got]) => {
            if (typeof got === 'number') return [key, got];
            const [repo, ref] = key.split('@');
            return [key, tarball(join(dir, 'archives'), `${repo}-${ref.replace(/^v/, '')}`, got)];
        })
    );
    writeFileSync(join(dir, 'stub.mjs'), STUB);
    try {
        return spawnSync(
            'node',
            [
                '--import',
                pathToFileURL(join(dir, 'stub.mjs')).href,
                resolve('scripts/check-spec-mirrors.mjs'),
            ],
            {
                cwd: dir,
                encoding: 'utf8',
                env: {
                    ...process.env,
                    OC_SPEC_RAW: RAW,
                    OC_SPEC_ARCHIVE: ARCHIVE,
                    STUB_CHANGELOGS: JSON.stringify({ ...CURRENT_LOGS, ...logs }),
                    STUB_ARCHIVES: JSON.stringify(served),
                    STUB_ARCHIVES_FIRST: JSON.stringify(archivesFirst),
                },
            }
        );
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

/** The waits between tries, in ms, as the stub wrote them to stderr. */
const waits = (r: ReturnType<typeof run>) =>
    [...r.stderr.matchAll(/^wait (\d+)$/gm)].map((m) => Number(m[1]));

describe('scripts/check-spec-mirrors.mjs', () => {
    it('passes when every mirror names its repo’s latest release', () => {
        const r = run(
            {
                lock: '**Status:** stable · **Version:** 2.6.0 · **Supersedes:** v1\n',
                chat: card('oc-chat-protocol', '0.5.0') + '\n> **Status: 0.5.0 (2026-11-21).**\n',
            },
            { 'oc-lock-protocol': log('2.6.0', '2.5.0'), 'oc-chat-protocol': log('0.5.0', '0.4.0') }
        );
        expect(r.stdout).toContain('6 compared · 0 wrong');
        expect(r.status).toBe(0);
    });

    it('fails a mirror one release behind, naming both versions', () => {
        const r = run(
            { lock: '**Status:** stable · **Version:** 2.5.0 · **Supersedes:** v1\n' },
            { 'oc-lock-protocol': log('2.6.0', '2.5.0') }
        );
        expect(r.status).toBe(1);
        expect(r.stdout).toContain(
            'src/pages/lock/spec.mdx says 2.5.0, behind oc-lock-protocol 2.6.0'
        );
    });

    it('fails a SpecCard one patch behind even when another line on the page is current', () => {
        const r = run(
            { agent: card('oc-agent-protocol', '1.11.0') + '\n**Version:** 1.11.1\n' },
            { 'oc-agent-protocol': log('1.11.1', '1.11.0') }
        );
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('says 1.11.0, behind oc-agent-protocol 1.11.1');
        expect(r.stdout).not.toContain('says 1.11.1');
    });

    it('fails a mirror that names a version the repo has not released', () => {
        const r = run(
            { vote: card('oc-vote-protocol', '0.3.0') },
            { 'oc-vote-protocol': log('0.2.0') }
        );
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('which oc-vote-protocol has not released (latest 0.2.0)');
    });

    it('fails a mirror that states no version', () => {
        const r = run({ stamp: '# Specification\n' }, { 'oc-stamp-protocol': log('1.1.0') });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('src/pages/stamp/spec.mdx states no version');
    });

    it('fails when a CHANGELOG cannot be read, whether refused or timed out', () => {
        const page = { pledge: card('oc-pledge-protocol', '2.0.0') };
        for (const answer of [404, 0]) {
            const r = run(page, { 'oc-pledge-protocol': answer });
            expect(r.status).toBe(1);
            expect(r.stdout).toContain('oc-pledge-protocol CHANGELOG.md could not be read');
        }
    });

    // The stub refuses a timeout signal it has seen, so each try passes only under its own.
    it('asks again after a 5xx, a 429, a timeout or a body cut off, each try under its own timeout', () => {
        const page = { pledge: card('oc-pledge-protocol', '2.0.0') };
        for (const first of [503, 429, 0, -1]) {
            const r = run(page, { 'oc-pledge-protocol': [first, log('2.0.0')] });
            expect(r.stdout).toContain('6 compared · 0 wrong');
            expect(r.status).toBe(0);
            expect(waits(r)).toEqual([5_000]);
        }
    });

    it('waits 5, 10 and 15 s between tries, and gives up after the fourth', () => {
        const page = { pledge: card('oc-pledge-protocol', '2.0.0') };
        const fourth = run(page, { 'oc-pledge-protocol': [503, 0, -1, log('2.0.0')] });
        expect(fourth.stdout).toContain('6 compared · 0 wrong');
        expect(fourth.status).toBe(0);
        expect(waits(fourth)).toEqual([5_000, 10_000, 15_000]);
        const r = run(page, { 'oc-pledge-protocol': [503, 503, 503, 503, log('2.0.0')] });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain(
            'could not be read (https://raw.test/orangecheck/oc-pledge-protocol/main/CHANGELOG.md: HTTP 503 on all 4 tries)'
        );
        expect(waits(r)).toEqual([5_000, 10_000, 15_000]);
    });

    it('does not ask again after a refusal', () => {
        const page = { pledge: card('oc-pledge-protocol', '2.0.0') };
        const r = run(page, { 'oc-pledge-protocol': [404, log('2.0.0')] });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain(
            'could not be read (https://raw.test/orangecheck/oc-pledge-protocol/main/CHANGELOG.md: HTTP 404)'
        );
        expect(waits(r)).toEqual([]);
    });

    it('skips OC Attest, which has no spec page, and still compares the other six', () => {
        const r = run();
        expect(r.status).toBe(0);
        expect(r.stdout).toContain('attest: no src/pages/attest/spec.mdx, nothing to compare');
        expect(r.stdout).toContain('6 compared · 0 wrong');
    });

    it('fails when any other verb’s spec page is missing, as a moved page would be', () => {
        const r = run({ lock: null });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain(
            'src/pages/lock/spec.mdx is missing; only attest has no spec page'
        );
    });

    it('fails a tree with no spec pages at all, rather than passing on nothing', () => {
        const r = run(Object.fromEntries(Object.keys(REPOS).map((verb) => [verb, null])));
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('0 compared · 6 wrong');
    });
});

describe('scripts/check-spec-mirrors.mjs vector counts', () => {
    const VOTE = 'oc-vote-protocol@v1.0.0';
    const COUNTS = {
        'vote/index.mdx':
            '- Conformance vectors — `v01`–`v03` test fixtures\n- Conformance vectors: 3 fixtures\n',
        'vote/tally-algorithm.mdx':
            'The 3 canonical\nvectors in `test-vectors/`. The reference\nimplementation passes all 3.\n',
    };

    it('passes when every count on a verb’s pages equals the vectors at the release it names', () => {
        const extra = [
            'test-vectors/README.md',
            'test-vectors/generate.mjs',
            'test-vectors/sub/v09-x.json',
        ];
        const r = run({}, {}, { files: COUNTS, archives: { [VOTE]: [...vectors(3), ...extra] } });
        expect(r.stdout).toContain('vote: 4 vector counts · oc-vote-protocol v1.0.0 has 3');
        expect(r.stdout).toContain('6 compared · 0 wrong');
        expect(r.status).toBe(0);
    });

    it('fails a count one behind the release, naming the page, its line and both counts', () => {
        const r = run({}, {}, { files: COUNTS, archives: { [VOTE]: vectors(4) } });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain(
            'src/pages/vote/index.mdx:1 says 3 vectors; oc-vote-protocol v1.0.0 has 4'
        );
        expect(r.stdout).toContain('src/pages/vote/tally-algorithm.mdx:1 says 3 vectors');
        expect(r.stdout).toContain('src/pages/vote/tally-algorithm.mdx:3 says 3 vectors');
    });

    it('counts at the release the spec page names, not main, so unreleased vectors fail it', () => {
        const files = { 'vote/index.mdx': 'Conformance vectors: 4 fixtures\n' };
        const archives = { [VOTE]: vectors(3), 'oc-vote-protocol@main': vectors(4) };
        const r = run({}, {}, { files, archives });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('says 4 vectors; oc-vote-protocol v1.0.0 has 3');
    });

    it('reads each form a count takes: N vectors, a v01 range, and passes all N', () => {
        for (const text of [
            'The 2 canonical vectors',
            '`v01`–`v02` test fixtures',
            'passes all 2.',
        ]) {
            const r = run(
                {},
                {},
                { files: { 'vote/x.mdx': text + '\n' }, archives: { [VOTE]: vectors(3) } }
            );
            expect(r.status, text).toBe(1);
            expect(r.stdout, text).toContain(
                'src/pages/vote/x.mdx:1 says 2 vectors; oc-vote-protocol v1.0.0 has 3'
            );
        }
    });

    it('asks again for a release archive after a 5xx or a 429', () => {
        const r = run(
            {},
            {},
            {
                files: COUNTS,
                archives: { [VOTE]: vectors(3) },
                archivesFirst: { [VOTE]: [503, 429] },
            }
        );
        expect(r.stdout).toContain('oc-vote-protocol v1.0.0 has 3');
        expect(r.status).toBe(0);
        expect(waits(r)).toEqual([5_000, 10_000]);
    });

    it('fails when the release archive cannot be read, as when the release has no tag', () => {
        const r = run({}, {}, { files: COUNTS, archives: { [VOTE]: 404 } });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain(
            'oc-vote-protocol v1.0.0 could not be read (https://archive.test/orangecheck/oc-vote-protocol/tar.gz/refs/tags/v1.0.0: HTTP 404)'
        );
    });

    it('counts a vector whose path is too long for a plain tar header', () => {
        const long = `test-vectors/v03-${'x'.repeat(120)}.json`;
        const r = run({}, {}, { files: COUNTS, archives: { [VOTE]: [...vectors(2), long] } });
        expect(r.stdout).toContain('oc-vote-protocol v1.0.0 has 3');
        expect(r.status).toBe(0);
    });

    it('reads counts on pages in a verb’s subfolders too', () => {
        const files = { 'vote/guides/x.mdx': 'The 2 canonical vectors\n' };
        const r = run({}, {}, { files, archives: { [VOTE]: vectors(3) } });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain('src/pages/vote/guides/x.mdx:1 says 2 vectors');
    });

    it('counts at the release the spec page names even when a later one exists', () => {
        const r = run(
            {},
            { 'oc-vote-protocol': log('1.1.0', '1.0.0') },
            {
                files: { 'vote/x.mdx': 'The 3 canonical vectors\n' },
                archives: { [VOTE]: vectors(3), 'oc-vote-protocol@v1.1.0': vectors(5) },
            }
        );
        expect(r.stdout).toContain('vote: 1 vector counts · oc-vote-protocol v1.0.0 has 3');
        expect(r.stdout).toContain('says 1.0.0, behind oc-vote-protocol 1.1.0');
    });

    it('fails a count on a verb with no spec page, since no page names the release it counts', () => {
        const r = run({}, {}, { files: { 'attest/index.mdx': 'x\nThe 3 conformance vectors\n' } });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain(
            'src/pages/attest/index.mdx:2 counts vectors, but attest has no spec page to name the release it counts'
        );
    });

    it('reads no count outside the verb folders, and no archive when a verb states none', () => {
        const files = {
            'ecosystem/conformance.mdx': 'OC Vote: 99 vectors, and the SDK passes all 99.\n',
        };
        const r = run({}, {}, { files });
        expect(r.stdout).toContain('6 compared · 0 wrong');
        expect(r.status).toBe(0);
    });
});

describe('statedCounts and vectorCount', () => {
    it('reads a count wherever its words wrap, and not a number that counts something else', () => {
        const text =
            'a\nThe 24 canonical\nvectors; `v01` to `v24` fixtures\nAll 5 transition classes; 31 scope cases\n';
        expect(statedCounts(text)).toEqual([
            { line: 2, n: 24 },
            { line: 3, n: 24 },
        ]);
    });

    it('reads a path split across the ustar prefix and name fields', () => {
        const dir = mkdtempSync(join(tmpdir(), 'spec-mirrors-tar-'));
        try {
            const split = `test-vectors/v02-${'y'.repeat(90)}.json`;
            const tgz = tarball(dir, 'oc-x-protocol-1.0.0', [...vectors(1), split], 'ustar');
            expect(vectorCount(readFileSync(tgz))).toBe(2);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });

    it('counts only vector files at the top of test-vectors/', () => {
        const dir = mkdtempSync(join(tmpdir(), 'spec-mirrors-tar-'));
        try {
            const paths = [
                ...vectors(2),
                'test-vectors/tv03-a.json',
                'test-vectors/vc04-b.json',
                'test-vectors/README.md',
                'test-vectors/device-binding/v01-x.json',
                'test-vectors/v1/v01-x.json',
                'v05-root.json',
            ];
            expect(vectorCount(readFileSync(tarball(dir, 'oc-x-protocol-1.0.0', paths)))).toBe(4);
        } finally {
            rmSync(dir, { recursive: true, force: true });
        }
    });
});

describe('latestRelease and statedVersions', () => {
    it('takes the highest released heading, never Unreleased, whatever the order', () => {
        expect(latestRelease(log('1.0.6', '1.1.0', '1.0.10'))).toEqual([1, 1, 0]);
        expect(latestRelease('## [Unreleased]\n')).toBeNull();
    });

    it('reads every version a page states, a SpecCard whose note holds ">" included', () => {
        const page = `${card('oc-chat-protocol', '0.5.0')}\n> **Status: 0.4.0 (2026-10-27).**\n**Version:** 0.3.5\n`;
        expect(statedVersions(page)).toEqual([
            [0, 5, 0],
            [0, 4, 0],
            [0, 3, 5],
        ]);
    });
});
