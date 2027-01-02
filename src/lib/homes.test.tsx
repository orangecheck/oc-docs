import type { ComponentType } from 'react';

import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { addressOf, APP_SECTIONS, homeOf, HOMES, linkFrom } from './homes.mjs';

/** The sections task 534 will move. Given by hand: the list itself is still empty. */
const MOVING = ['/me', '/integration', '/connect'];

describe('which site a docs page lives on', () => {
    it('is ochk.io for every page until the list says otherwise', () => {
        expect(APP_SECTIONS).toEqual([]);
        for (const r of ['/', '/me', '/me/quickstart', '/attest'])
            expect([r, homeOf(r), addressOf(r)]).toEqual([
                r,
                'io',
                r === '/' ? HOMES.io : `${HOMES.io}${r}`,
            ]);
    });

    it('takes a section whole, and nothing that only starts like it', () => {
        for (const r of ['/me', '/me/', '/me/operator/charter', '/me#top', '/connect?x=1'])
            expect([r, homeOf(r, MOVING)]).toEqual([r, 'app']);
        for (const r of ['/', '/media', '/mexico/me', '/sdk/me-client/README', '/connected'])
            expect([r, homeOf(r, MOVING)]).toEqual([r, 'io']);
    });

    it('links within a site as written, and across by the full address, whole', () => {
        const link = (here: string, href: string) => linkFrom(here, href, MOVING);
        expect(link('/me/api', '/me/sdk#ending-a-session')).toBe('/me/sdk#ending-a-session');
        expect(link('/attest', '/lock')).toBe('/lock');
        expect(link('/attest', '/me/sdk?q=1#a')).toBe('https://ochk.app/docs/me/sdk?q=1#a');
        expect(link('/me/custody', '/')).toBe('https://ochk.io/docs');
        expect(link('/me', '/attest/bonds')).toBe('https://ochk.io/docs/attest/bonds');
        for (const other of ['#part', 'https://ochk.app/trust', '//evil.example', 'mailto:a@b.c'])
            expect(link('/me', other)).toBe(other);
    });
});

describe('a page drawn while sections live on ochk.app', async () => {
    vi.resetModules();
    vi.doMock('./homes.mjs', async (orig) => {
        const real = await orig<typeof import('./homes.mjs')>();
        return {
            ...real,
            homeOf: (r: string) => real.homeOf(r, MOVING),
            addressOf: (h: string) => real.addressOf(h, MOVING),
            linkFrom: (a: string, h: string) => real.linkFrom(a, h, MOVING),
        };
    });
    const { docsMdxComponents } = await import('@/components/docs/mdx');
    const { DocsFrame } = await import('@/components/docs/DocsFrame');
    const { generateMetaTags } = await import('./seo/seo');
    const A = docsMdxComponents.a as ComponentType<{ href: string; children: string }>;
    const at = (path: string, node: React.ReactNode) =>
        renderToStaticMarkup(
            <RouterContext.Provider
                value={{ pathname: path, asPath: path, basePath: '/docs', query: {} } as never}
            >
                {node}
            </RouterContext.Provider>
        );

    it('sends a written link to the other site by its address, in this tab', () => {
        const cross = at('/attest/bonds', <A href="/me/require-bond#x">bar</A>);
        expect(cross).toContain('href="https://ochk.app/docs/me/require-bond#x"');
        expect(cross).not.toContain('_blank');
        expect(at('/me/custody', <A href="/me/sdk">s</A>)).not.toContain('https://');
    });

    it('does the same in the menu and the pager, and marks the page', () => {
        const html = at('/me/quickstart', <DocsFrame path="/me/quickstart">page</DocsFrame>);
        expect(html).toContain('href="https://ochk.io/docs/attest"');
        expect(html).not.toContain('href="https://ochk.app/docs/me');
        expect(html).toMatch(/aria-current="page"/);
    });

    it("names the page's own home as its address, wherever it was read", () => {
        expect(generateMetaTags({ canonical: '/me/api' }).canonical).toBe(
            'https://ochk.app/docs/me/api'
        );
        expect(generateMetaTags({ canonical: '/' }).canonical).toBe('https://ochk.io/docs');
        expect(generateMetaTags({ canonical: null }).canonical).toBeNull();
    });
});
