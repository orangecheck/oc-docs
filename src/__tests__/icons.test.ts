import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Every orangecheck site draws the same check: the docs' icons are @orangecheck/mark's files, byte for byte.
const MARK = dirname(
    createRequire(import.meta.url).resolve('@orangecheck/mark/assets/favicon/favicon.svg')
);
const FAVICONS = join(process.cwd(), 'public', 'favicons');
const markFiles = readdirSync(MARK).sort();

describe("the docs' icons", () => {
    it.each(markFiles)('public/favicons/%s is the mark’s', (f) => {
        expect(readFileSync(join(FAVICONS, f)).equals(readFileSync(join(MARK, f)))).toBe(true);
    });

    it('the pages and the manifest ask for one version of the set', () => {
        const text = ['src/pages/_document.tsx', 'public/favicons/site.webmanifest'].map((p) =>
            readFileSync(join(process.cwd(), p), 'utf8')
        );
        const versions = new Set(
            text.flatMap((t) => [...t.matchAll(/\?v=(\d+)/g)].map((m) => m[1]))
        );
        expect(markFiles.length).toBeGreaterThanOrEqual(8);
        expect([...versions]).toHaveLength(1);
    });
});
