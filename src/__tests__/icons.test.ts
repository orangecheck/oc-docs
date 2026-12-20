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

    it('every icon the pages and the manifest name carries the one version of the set', () => {
        const doc = readFileSync(join(process.cwd(), 'src/pages/_document.tsx'), 'utf8');
        const manifest = JSON.parse(readFileSync(join(FAVICONS, 'site.webmanifest'), 'utf8')) as {
            icons: { src: string }[];
        };
        const urls = [
            ...[
                ...doc.matchAll(
                    /\/favicons\/[\w.-]+\.(?:svg|ico|png|webmanifest)(?:\?v=[^"'`\s>]*)?/g
                ),
            ].map((m) => m[0]),
            ...manifest.icons.map((i) => i.src),
        ];
        expect(markFiles.length).toBeGreaterThanOrEqual(8);
        expect(urls.length).toBeGreaterThanOrEqual(8);
        const versions = urls.map((u) => /\?v=(\d+)$/.exec(u)?.[1] ?? `none in ${u}`);
        expect(new Set(versions)).toEqual(new Set([versions[0]]));
        expect(versions[0]).toMatch(/^\d+$/);
    });
});
