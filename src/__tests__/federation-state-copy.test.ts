import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { findDocsMeta } from '../components/docs/nav';

const ME = join(__dirname, '..', 'pages', 'me');
// The charter and the FAQ say it too, outside me/.
const pages = [
    ...readdirSync(ME, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.mdx')),
    '../charter.mdx',
    '../reference/faq.mdx',
];
const read = (f: string) =>
    readFileSync(join(ME, f), 'utf8').replace(/^> ?/gm, '').replace(/\s+/g, ' ');

// Federations with guardians run on the test stack, so "none is connected" is
// true of the real Bitcoin network only, and every page that says it names that.
// A one-key rail with no guardians can be connected there for a bounded test, so
// each also says the federations it means have guardians.
describe('where the docs say no federation is connected', () => {
    it('each one says on the real Bitcoin network, and with guardians', () => {
        const said = pages.flatMap((f) =>
            // A sentence ends at a full stop before a space, so ochk.app stays inside one.
            [
                ...read(f).matchAll(
                    /no (?:guardian )?federation (?:with guardians )?is (?:bound|connected).*?\.(?=\s|$)/gi
                ),
            ].map((m) => `${f}: ${m[0]}`)
        );
        expect(said.length).toBeGreaterThanOrEqual(6);
        for (const s of said) {
            expect(s).toMatch(/ on the real Bitcoin network/);
            expect(s).toMatch(/guardian federation|federation with guardians/i);
        }
    });
});

// The same words ochk.app's signed-out pages use (federation-words.ts there).
const FEDERATION_GLOSS =
    'A federation is a group of guardians who hold bitcoin together, so moving it takes several of them agreeing.';

// The pages a person who earns sats reads, not the operator runbook or the signed charter.
const READER_PAGES = ['federation.mdx', 'custody.mdx', 'balance-statement.mdx'];

describe('the reader pages use the plain words', () => {
    it.each(READER_PAGES)('%s keeps the old words out', (f) => {
        const text = read(f);
        expect(text).not.toMatch(/executor|identity key|guardian federation|settlement signer/i);
        expect(text).not.toMatch(/\b(?:accrued?|bring-up)\b/i);
    });

    // The nav blurb is the description a reader page serves (findDocsMeta), so it keeps them out too.
    it.each(READER_PAGES)('%s serves a description in the plain words', (f) => {
        const { description } = findDocsMeta(`/me/${f.replace(/\.mdx$/, '')}`);
        expect(description).toBeTruthy();
        expect(description).not.toMatch(
            /executor|identity key|guardian federation|settlement signer|descriptor|envelope|graduation|M-of-N/i
        );
    });

    it('glosses a federation on every reader page that names one', () => {
        const naming = READER_PAGES.filter((f) => /federation/i.test(read(f)));
        expect(naming).toEqual(['federation.mdx', 'custody.mdx']);
        for (const f of naming) expect(read(f)).toContain(FEDERATION_GLOSS);
    });

    it('names the practice network before its name', () => {
        for (const f of ['federation.mdx', 'custody.mdx']) {
            const text = read(f);
            expect(text).toContain('a practice Bitcoin network (mutinynet, a signet)');
            expect(text.split('a practice Bitcoin network (mutinynet').join('')).not.toMatch(
                /mutinynet/i
            );
        }
    });

    it('names the payout server as what holds your claim, on both pages', () => {
        for (const f of ['federation.mdx', 'custody.mdx'])
            expect(read(f)).toContain("orangecheck's payout server holds your claim on it");
    });
});

// /api/federations gains a record when the bounded test starts, so no page counts its entries.
describe('no page says how many entries /api/federations lists', () => {
    const all = readdirSync(join(ME, '..'), { recursive: true, encoding: 'utf8' }).filter(
        (f) => f.endsWith('.mdx') && !f.startsWith('sdk/')
    );
    it.each(all)('%s', (f) => {
        expect(read(join('..', f))).not.toMatch(
            /(?:lists|holds|has|contains) (?:one|two|three|four|\d+) (?:entries|federations)|(?:neither|both) with an invite/i
        );
    });
});
