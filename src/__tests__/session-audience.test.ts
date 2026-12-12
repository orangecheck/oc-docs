// A session sample's audience is the server's own setting (OC_AUDIENCE, the domain when unset),
// never the request's Origin or Host: on localhost ochk.io binds the token to the local origin.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');

const page = (p: string) => readFileSync(join(ROOT, 'src/pages', `${p}.mdx`), 'utf8');

const fences = (p: string) =>
    [...page(p).matchAll(/^```(\w+)[^\n]*\n([\s\S]*?)^```$/gm)].map((m) => ({
        lang: m[1]!,
        body: m[2]!,
    }));

const PAGES = [
    'me/quickstart',
    'me/sdk',
    'me/require-bond',
    'integration/index',
    'integration/native-sign-in',
    'sdk/python',
];

// What checks a sign-in token, in either SDK or by hand.
const CHECKS =
    /checkOcToken|withOcAuth|ocAuthExpress|ocAuthHono|getOcSession|checkOcSession|verifyOcToken|exchangeNativeCode|WithOcAuthOptions|verify_session|check_oc_session|exchange_native_code|warm_session|jwt\.decode/;
// The one sample that is a local test against a stand-in issuer, not a server's config.
const STAND_IN = "issuer: 'http://localhost:4000'";
// Origins a sample names that are never an audience.
const NOT_AUDIENCES = new Set([
    'https://ochk.io',
    'https://oc-me-test.vercel.app',
    'https://oc-www-test.vercel.app',
]);
const FROM_CONFIG = /OC_AUDIENCE \|\| $|OC_AUDIENCE["']\) or $/;
const READS_REQUEST =
    /headers\.(?:origin|host)\b|headers\[['"](?:origin|host|x-forwarded-host)['"]\]|header\(['"](?:origin|host)['"]\)|\.hostname\b|base_url|url\.netloc/i;
// me.ochk.io's dev-origin.ts: the only local form a development origin takes.
const LOCAL_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;

const sessionSamples = PAGES.flatMap((p) =>
    fences(p)
        .filter((f) => ['ts', 'tsx', 'js', 'python'].includes(f.lang))
        .filter((f) => CHECKS.test(f.body) && !f.body.includes(STAND_IN))
        .map((f, i) => ({ page: p, n: i, ...f }))
);

describe('session samples take the audience from config', () => {
    it('finds the samples on every page', () => {
        for (const p of PAGES) {
            expect(
                sessionSamples.some((s) => s.page === p),
                p
            ).toBe(true);
        }
        expect(sessionSamples.length).toBeGreaterThan(20);
    });

    it.each(sessionSamples)('$page sample $n names an origin only as the fallback', ({ body }) => {
        for (const m of body.matchAll(/(['"])(https?:\/\/[\w.:-]+)\1/g)) {
            if (NOT_AUDIENCES.has(m[2]!)) continue;
            expect(body.slice(0, m.index), m[0]).toMatch(FROM_CONFIG);
        }
    });

    it.each(sessionSamples)('$page sample $n passes OC_AUDIENCE or its constant', ({ body }) => {
        for (const m of body.matchAll(/\baudience\s*[:=]\s*([^,\n}]+)/g)) {
            expect(m[1]!.trim(), m[0]).toMatch(
                /^(?:process\.env\.OC_AUDIENCE \|\| '[^']+'|AUDIENCE\)?)$/
            );
        }
        if (/\bAUDIENCE\b/.test(body)) {
            expect(body).toMatch(
                /^(?:const )?AUDIENCE = (?:process\.env\.OC_AUDIENCE \|\| |os\.environ\.get\(["']OC_AUDIENCE["']\) or )/m
            );
        }
    });

    it.each(sessionSamples)('$page sample $n never reads the request origin', ({ body }) => {
        expect(body).not.toMatch(READS_REQUEST);
    });

    it.each(['me/quickstart', 'me/sdk', 'integration/native-sign-in'])(
        '%s says the local value, a development origin',
        (p) => {
            const said = page(p).replace(/\s+/g, ' ');
            const local = /`OC_AUDIENCE=(http:\/\/[^`]+)`/.exec(said);
            expect(local).not.toBeNull();
            expect(local![1]).toMatch(LOCAL_ORIGIN_RE);
            expect(said).toContain('development origin');
        }
    );

    it.each(['me/quickstart', 'me/sdk', 'sdk/python'])(
        '%s says never to take it from the request',
        (p) => {
            expect(page(p).replace(/\s+/g, ' ')).toMatch(
                /never (?:take it )?from the request's `Origin` or `Host`/i
            );
        }
    );
});
