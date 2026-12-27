/**
 * A page's source file address (`<page>.mdx`, the name the repo gives it) lands on
 * the page itself: crawlers and AI tools that read the repo ask for it. Each address
 * runs through Next's own matcher over the real next.config, for every .mdx page.
 */
import { readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import {
    getRedirectUrl,
    unstable_getResponseFromNextConfig,
} from 'next/experimental/testing/server';
import { describe, expect, it } from 'vitest';

import nextConfig from '../../next.config';

const HOST = 'https://ochk.io';
const PAGES = resolve(__dirname, '../pages');

const answer = (url: string) => unstable_getResponseFromNextConfig({ url, nextConfig });

function walk(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
        const abs = join(dir, name);
        return statSync(abs).isDirectory() ? walk(abs) : [abs];
    });
}

/** Each .mdx page file: its address as the repo names it, and the page a browser lands on. */
const sources = walk(PAGES)
    .map((f) => relative(PAGES, f))
    .filter((f) => f.endsWith('.mdx') && !/^(_|api\/)/.test(f) && !f.includes('['))
    .map((f) => ({
        file: `${HOST}/docs/${f}`,
        page: `${HOST}/docs${`/${f.replace(/\.mdx$/, '').replace(/(^|\/)index$/, '')}`.replace(/\/$/, '')}`,
    }));

describe('a page source address', () => {
    it('is listed for every .mdx page, folder pages and the home included', () => {
        expect(sources.length).toBeGreaterThan(1000);
        expect(sources).toContainEqual({
            file: `${HOST}/docs/index.mdx`,
            page: `${HOST}/docs`,
        });
    });

    // Every page through Next's matcher takes seconds on a loaded box (see moved-pages).
    it('lands on its page in one 308', { timeout: 60_000 }, async () => {
        const wrong: string[] = [];
        for (const s of sources) {
            const res = await answer(s.file);
            const location = getRedirectUrl(res);
            if (res.status !== 308 || location !== s.page) {
                wrong.push(`${s.file} → ${res.status} ${location}`);
            }
        }
        expect(wrong).toEqual([]);
    });

    it.each([
        '/docs/sdk/agent-core/type-aliases/ScopeOp.md',
        '/docs/me/quickstart.md',
        '/docs/index.md',
        '/docs/llms.txt',
        '/docs/llms-full.txt',
        '/docs/sdk/agent-core/type-aliases/ScopeOp',
    ])('leaves %s alone', async (path) => {
        expect(getRedirectUrl(await answer(`${HOST}${path}`))).toBeFalsy();
    });
});
