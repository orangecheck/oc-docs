// Every sign-out sample clears the cookie first, then ends the token in a try: a token
// orangecheck can't end must never leave someone signed in to your site.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');

const fences = (page: string) =>
    [
        ...readFileSync(join(ROOT, 'src/pages', `${page}.mdx`), 'utf8').matchAll(
            /^```\w+\n([\s\S]*?)^```$/gm
        ),
    ].map((m) => m[1]!);

const SIGN_OUTS = [
    { page: 'me/quickstart', clear: 'Max-Age=0', end: 'if (token) await revokeToken(token)' },
    { page: 'me/sdk', clear: 'Max-Age=0', end: 'if (token) await revokeToken(token)' },
    {
        page: 'sdk/python',
        clear: "res.delete_cookie('oc_session'",
        end: 'revoke_token(oc_session)',
    },
];

describe('sign-out samples', () => {
    it.each(SIGN_OUTS)(
        '$page clears the cookie, then ends the token inside a try',
        ({ page, clear, end }) => {
            const samples = fences(page).filter((body) => body.includes(end));
            expect(samples).toHaveLength(1);
            const body = samples[0]!;
            const at = body.indexOf(end);
            const cleared = body.indexOf(clear);
            expect(cleared).toBeGreaterThan(-1);
            expect(cleared).toBeLessThan(at);
            expect(body.slice(cleared, at)).toMatch(/\btry\b/);
            expect(body.slice(at)).toMatch(/\b(catch|except)\b/);
        }
    );
});
