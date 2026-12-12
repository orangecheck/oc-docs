// checkOcToken and verifyOcToken don't read the list of ended sessions, so a page that teaches checking a
// token once must send the reader to a check that does: withOcAuth, or the list asked by hand.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const PAGES = join(__dirname, '..', 'pages');

function mdx(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) return relative(PAGES, p) === 'sdk' ? [] : mdx(p);
        return name.endsWith('.mdx') ? [p] : [];
    });
}

const prose = (text: string) =>
    text
        .replace(/^```[\s\S]*?^```$/gm, '')
        .split(/\n\s*\n/)
        .map((para) => para.split(/\s+/).join(' ').trim());

const CHECK_ONCE =
    /\b(?:check|checks|checked|verify|verifies|verified) (?:the|a|that|each)(?: [\w.-]+){0,3} token (?:only )?once\b/i;
const SDK_EXCHANGE = '/me/sdk#if-your-own-session-replaces-the-token';

describe('pages that check a token once name the list of ended sessions', () => {
    const pages = mdx(PAGES);

    it('finds the hand-written pages', () => {
        expect(pages.length).toBeGreaterThan(20);
    });

    for (const file of pages) {
        const once = prose(readFileSync(file, 'utf8')).filter((para) => CHECK_ONCE.test(para));
        if (once.length === 0) continue;
        it(relative(PAGES, file), () => {
            for (const para of once) {
                expect(para).toContain('list of ended sessions');
                expect(para.includes('withOcAuth') || para.includes(SDK_EXCHANGE)).toBe(true);
            }
        });
    }

    it("require-bond says checkOcToken doesn't read the list, and links the exchange that asks it", () => {
        const para = prose(readFileSync(join(PAGES, 'me', 'require-bond.mdx'), 'utf8')).find((p) =>
            p.startsWith('`checkOcToken` and `verifyOcToken` check the token')
        );
        expect(para).toBeDefined();
        expect(para).toMatch(
            /not your list of ended sessions: a token the person ended passes them until it expires/
        );
        expect(para).toContain(SDK_EXCHANGE);
        expect(para).toContain('inside `withOcAuth`');
        // withOcAuth asks the list only with both server values set.
        expect(para).toMatch(
            /inside `withOcAuth` with `OC_PROJECT_KEY` and `OC_SIGNING_SECRET` set: without them it reads no list/
        );
        // Checked another way, the floor alone is not enough: the list is asked after it.
        const after = para!.slice(para!.indexOf('checkSignInRule'));
        expect(after).toMatch(/ask the list of ended sessions/);
    });

    it('the linked section asks the list', () => {
        const sdk = readFileSync(join(PAGES, 'me', 'sdk.mdx'), 'utf8');
        const at = sdk.indexOf('### if your own session replaces the token');
        expect(at).toBeGreaterThan(-1);
        const section = sdk.slice(at, sdk.indexOf('\n## ', at));
        expect(section).toContain('integratorRevocationCheck');
        expect(section).toContain("ended === 'revoked'");
    });
});
