import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const DIR = join(__dirname, '..', 'pages', 'vault');
const flat = (s: string) => s.replace(/\s+/g, ' ');

// vault keeps team names, members and payments in plain text (vault.ochk.io/security), so the
// docs say what reaches it encrypted, as vault's own privacy-scope test makes its site say.
const UNSCOPED: RegExp[] = [
    /zero[\s-]+knowledge/i,
    /physically cannot/i,
    /ciphertext[\s-]+only/i,
    /\bonly\s+(?:the\s+)?ciphertext\b/i,
    /\b(?:we|OC|orangecheck|servers?)\s+(?:holds?|stores?|sees?|keeps?|gets?)\s+(?:only\s+)?ciphertext\b/i,
    /ciphertext and nothing else/i,
    /can(?:not|'t|’t)\s+read\s+your\s+data/i,
    /encrypts\s+everything|everything\s+is\s+encrypted/i,
    /only\s+what\s+we\s+can(?:not|'t|’t)\s+read/i,
    /from\s+reading\s+your\s+data/i,
    /nothing\s+(?:we|it|OC|orangecheck)\s+can\s+read/i,
    /\b(?:we|OC|orangecheck)\s+(?:cannot|can't|can’t)\s+decrypt\s*[:.;,—]/i,
];

describe('the vault docs claim no more privacy than vault.ochk.io does', () => {
    // The vault pages, and the docs index, whose vault row links them.
    const pages = [
        ...readdirSync(DIR)
            .filter((f) => f.endsWith('.mdx'))
            .map((f) => join(DIR, f)),
        join(DIR, '..', 'index.mdx'),
    ];

    it.each(pages)('%s makes no blanket privacy claim', (page) => {
        const text = flat(readFileSync(page, 'utf8'));
        expect(UNSCOPED.flatMap((re) => re.exec(text)?.[0] ?? [])).toEqual([]);
    });

    it('the overview says what reaches orangecheck encrypted and where the rest is listed', () => {
        const index = flat(readFileSync(join(DIR, 'index.mdx'), 'utf8'));
        expect(index).toContain(
            'Your entries and the keys that open them reach orangecheck only encrypted'
        );
        expect(index).toContain('[vault.ochk.io/security](https://vault.ochk.io/security)');
    });
});
