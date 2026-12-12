// A balance statement checks offline only against a key the reader trusts, and that key comes from
// me.ochk.io's key set (jwks_url), so every short line about the check names where the key comes from.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const flat = (s: string) => s.split(/\s+/).join(' ');

describe('the balance statement page names the key the offline check trusts', () => {
    const page = flat(read('pages/me/balance-statement.mdx'));
    const nav = flat(read('components/docs/nav.ts'));

    it('says the key comes from me.ochk.io in the head, the opening and the nav', () => {
        expect(page).toMatch(
            /description: "[^"]*check it offline against the key me\.ochk\.io publishes\./
        );
        expect(page).toContain(
            'check the signature offline, against the key me.ochk.io publishes for it'
        );
        expect(nav).toContain('check it offline against the key me.ochk.io publishes.');
    });

    it('keeps the key set the page tells readers to fetch', () => {
        expect(page).toContain('https://me.ochk.io/.well-known/oc-envelope-jwks.json');
    });

    it('never says the check needs nothing from orangecheck', () => {
        expect(page).not.toMatch(/without asking orangecheck/);
        expect(page).not.toMatch(/check it offline\. /);
        expect(nav).not.toMatch(/records for you\. Anyone can check it offline\."/);
    });
});
