import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { DocsFrame } from './DocsFrame';

/** The docs header for a page. */
function header(bare = false): string {
    const router = { pathname: '/attest/api', basePath: '', query: {}, asPath: '/attest/api' };
    const html = renderToStaticMarkup(
        <RouterContext.Provider value={router as never}>
            <DocsFrame path="/attest/api" bare={bare}>
                page
            </DocsFrame>
        </RouterContext.Provider>
    );
    return html.slice(html.indexOf('<header'), html.indexOf('</header>'));
}

/** The whole docs page for a path. */
function page(bare: boolean): string {
    const router = { pathname: '/attest/api', basePath: '', query: {}, asPath: '/attest/api' };
    return renderToStaticMarkup(
        <RouterContext.Provider value={router as never}>
            <DocsFrame path="/attest/api" bare={bare}>
                page
            </DocsFrame>
        </RouterContext.Provider>
    );
}

/** Each link as "words -> href", with what is hidden from a reader (aria-hidden leaves) dropped. */
function links(html: string): string[] {
    return [...html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attrs, inner]) => {
        const words = inner!
            .replace(/<span aria-hidden="true"[^>]*>[^<]*<\/span>/g, '')
            .replace(/<[^>]+>/g, '')
            .trim();
        return `${words} -> ${attrs!.match(/href="([^"]*)"/)?.[1]}`;
    });
}

const SIGN_IN = 'https://ochk.io/signin';

describe('the docs header', () => {
    it.each([false, true])('holds one way in, to ochk.io, and no account (bare %s)', (bare) => {
        const html = header(bare);
        const ways = links(html).filter((l) => l.includes('/signin'));
        // The bar's, and the phone menu's when it is drawn.
        expect(new Set(ways)).toEqual(new Set([`Sign in -> ${SIGN_IN}`]));
        expect(links(html)).toContain('Docs -> https://docs.ochk.io/');
        // ochk.io's session never reaches the docs, so nothing here says who is signed in.
        expect(html).not.toMatch(/\sdata-oca-account=/);
        expect(html).not.toContain('Your account');
    });

    it('draws one lockup in each logo', () => {
        // Classic and pixel, one shown by the page's switch. Each flat check is a 16 by 10
        // drawing (mark 0.4.0); the app icon's tile is never in chrome.
        const html = header();
        expect(html.match(/\sdata-oca-logo="classic"/g)).toHaveLength(1);
        expect(html.match(/\sdata-oca-logo="pixel"/g)).toHaveLength(1);
        expect(html.match(/viewBox="0 0 16 10"/g)).toHaveLength(2);
    });
});

/** A page frame's own attribute (its class also names it, for the nested-frame rule). */
const FRAMES = /\sdata-oca-page-frame=""/g;

describe('the docs page frame', () => {
    it('puts a bare page (404, 500) in one framed column, its main', () => {
        const html = page(true);
        expect(html.match(FRAMES)).toHaveLength(1);
        expect(html).toMatch(
            /<main(?=[^>]*\bid="main-content")(?=[^>]*\sdata-oca-page-frame="")[^>]*>/
        );
    });

    it('draws one framed column on a docs page too, never one inside another', () => {
        expect(page(false).match(FRAMES)).toHaveLength(1);
    });
});
