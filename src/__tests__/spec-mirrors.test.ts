// scripts/check-spec-mirrors.mjs run against a scratch pages tree with fetch stubbed, so
// no request leaves the box: a mirror one release behind its spec repo must fail the run.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { describe, expect, it } from 'vitest';

import { latestRelease, statedVersions } from '../../scripts/check-spec-mirrors.mjs';

const RAW = 'https://raw.test/orangecheck';

// Serves STUB_CHANGELOGS[repo] for each CHANGELOG URL; a number answers that status and 0 throws,
// as a timeout does. A list gives one answer per request, in order.
const STUB = `
const logs = JSON.parse(process.env.STUB_CHANGELOGS);
globalThis.fetch = async (url) => {
    const repo = String(url).split('/').at(-3);
    const log = Array.isArray(logs[repo]) ? logs[repo].shift() : logs[repo];
    if (log === 0) throw new Error('timed out');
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

/**
 * Runs the checker over a tree where every mirror names its repo's latest release, with `pages`
 * (verb → page text, null to leave the page out) and `logs` (repo → stubbed answer) laid over it.
 */
function run(
    pages: Record<string, string | null> = {},
    logs: Record<string, string | number | (string | number)[]> = {}
) {
    const dir = mkdtempSync(join(tmpdir(), 'spec-mirrors-'));
    for (const [verb, text] of Object.entries({ ...CURRENT_PAGES, ...pages })) {
        if (text === null) continue;
        mkdirSync(join(dir, 'src/pages', verb), { recursive: true });
        writeFileSync(join(dir, 'src/pages', verb, 'spec.mdx'), text);
    }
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
                    STUB_CHANGELOGS: JSON.stringify({ ...CURRENT_LOGS, ...logs }),
                },
            }
        );
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
}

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

    it('asks again once after a 5xx or a timeout, and only once', () => {
        const page = { pledge: card('oc-pledge-protocol', '2.0.0') };
        for (const first of [503, 0]) {
            const r = run(page, { 'oc-pledge-protocol': [first, log('2.0.0')] });
            expect(r.stdout).toContain('6 compared · 0 wrong');
            expect(r.status).toBe(0);
        }
        const r = run(page, { 'oc-pledge-protocol': [503, 503, log('2.0.0')] });
        expect(r.status).toBe(1);
        expect(r.stdout).toContain(
            'could not be read (https://raw.test/orangecheck/oc-pledge-protocol/main/CHANGELOG.md: HTTP 503)'
        );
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
