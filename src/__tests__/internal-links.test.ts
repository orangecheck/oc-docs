// scripts/check-internal-links.mjs on a small site of its own, so a link to a section a page
// does not have fails, and one to a section it has passes: a heading, a same-page link, an
// SDK property anchor and a .tsx id. A redirect's section is not checked.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../scripts/check-internal-links.mjs', import.meta.url));
const CONFIG = `export default {
    remarkPlugins: [['remark-gfm']],
    rehypePlugins: [rehypeSlug, rehypeKeepIds, rehypeTypedoc, rehypeCode, rehypeToc],
    redirects: [{ source: '/old', destination: '/guide' }],
};
`;

let root = '';
afterEach(() => {
    if (root) rmSync(root, { recursive: true, force: true });
    root = '';
});

function site(files: Record<string, string>) {
    root = mkdtempSync(join(tmpdir(), 'docs-links-'));
    for (const [path, body] of Object.entries(files)) {
        mkdirSync(dirname(join(root, path)), { recursive: true });
        writeFileSync(join(root, path), body);
    }
}

function run(): { code: number; out: string } {
    try {
        return {
            code: 0,
            out: execFileSync(process.execPath, [SCRIPT], { cwd: root, encoding: 'utf8' }),
        };
    } catch (e) {
        const err = e as { status: number; stdout: string };
        return { code: err.status, out: err.stdout };
    }
}

describe('internal links: sections', () => {
    it('fails a section the page does not have and passes one it has', () => {
        site({
            'next.config.ts': CONFIG,
            'src/pages/index.mdx': [
                '# Home',
                '',
                '[a](/guide#real-section) [b](/guide#missing)',
                '[c](#home) [d](#nowhere)',
                '[e](/sdk/pkg/interfaces/Thing#property-now) [f](/sdk/pkg/interfaces/Thing#property-gone)',
                '[g](/page#from-tsx) [h](/old#anything) [i](/guide/#slash-missing)',
                '',
            ].join('\n'),
            'src/pages/guide.mdx': '# Guide\n\n## Real section\n',
            'src/pages/sdk/pkg/interfaces/Thing.mdx': [
                '# Thing',
                '',
                '| Property | Type |',
                '| --- | --- |',
                '| &lt;a id="property-now">&lt;/a> `now` | `string` |',
                '',
            ].join('\n'),
            'src/pages/page.tsx':
                'export default function Page() {\n    return <h2 id="from-tsx">Page</h2>;\n}\n',
        });
        const { code, out } = run();
        expect(code).toBe(1);
        expect(out).toContain('8 sections checked · 4 broken');
        expect(out).toContain('/guide/#slash-missing');
        expect(out).toContain('/guide#missing');
        expect(out).toContain('  #nowhere  ');
        expect(out).toContain('Thing#property-gone');
        for (const ok of [
            '#real-section',
            '  #home  ',
            '#property-now',
            '#from-tsx',
            '/old#anything',
        ])
            expect(out).not.toContain(ok);
    });

    it('passes a site whose sections all exist', () => {
        site({
            'next.config.ts': CONFIG,
            'src/pages/index.mdx': '# Home\n\n[a](/guide#real-section) [b](#home)\n',
            'src/pages/guide.mdx': '# Guide\n\n## Real section\n',
        });
        const { code, out } = run();
        expect(out).toContain('2 sections checked · 0 broken');
        expect(code).toBe(0);
    });

    it.each([
        ['rehype', CONFIG.replace('rehypeSlug, ', 'rehypeSlug, rehypeAutolink, ')],
        ['remark', CONFIG.replace("[['remark-gfm']]", "[['remark-gfm'], ['remark-math']]")],
    ])('stops when next.config.ts changes the %s plugins that set ids', (_, config) => {
        site({ 'next.config.ts': config, 'src/pages/index.mdx': '# Home\n' });
        const { code, out } = run();
        expect(code).toBe(1);
        expect(out).toContain('no longer has');
    });
});
