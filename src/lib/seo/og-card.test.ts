import type { NextApiRequest, NextApiResponse } from 'next';

import { createHash } from 'node:crypto';

import sources from '@/generated/doc-sources.json';
import ogHandler from '@/pages/api/og';
import { describe, expect, it } from 'vitest';

import { DOCS_CARDS, docsCard } from './og-card';
import { generateMetaTags } from './seo';

/** What the share-card route answers a request for `url`: status, headers and body. */
async function answer(url: string) {
    const out = {
        status: 0,
        headers: {} as Record<string, string>,
        body: Buffer.alloc(0) as Buffer,
    };
    const res = {
        setHeader: (k: string, v: string) => {
            out.headers[k.toLowerCase()] = String(v);
            return res;
        },
        status: (n: number) => {
            out.status = n;
            return res;
        },
        send: (b: Buffer) => {
            out.body = b;
            return res;
        },
        end: () => res,
    } as unknown as NextApiResponse;
    await ogHandler({ url } as NextApiRequest, res);
    return out;
}

/** A card is the same for a whole deployment, so the browser and the edge keep it a day. */
const DAY = 'public, max-age=86400, s-maxage=86400';

/**
 * Cards as the docs' own route drew them before the move onto site-kit's
 * handler (the default and /attest equal the live cards' bytes), so the move
 * changed no pixel. A new app-design changes these; the new values come from
 * the card it then draws (app-design 2.19.0's 8:5 check, 2026-11-20).
 */
const DRAWN: Record<string, string> = {
    '/api/og': 'c0a09021b31d9848bf58bf4be2715bc2c7e47d19796e1aee4c9b1bae53705d63',
    '/api/og?page=%2Fattest': '4fc1054dc541dc1fafffedfaea4105260d803799649c3df33c0779bb73994a90',
    '/api/og?page=%2Fpledge%2Fcomposition':
        '99b4c0f7fa15f50573be5c3fc3ca86bb0ba6bde59f295404568fe0a11ab9469e',
};

const pages = Object.keys(sources).filter((p) => !['/', '/404', '/500'].includes(p));

/** The share card shows only a title the docs issue: a page's own, named by its path. */
describe('docs share cards', () => {
    it('every docs page has its own card, by its path, at the URL its meta shares', () => {
        expect(pages.length).toBeGreaterThan(1000);
        const missing = pages.filter((p) => !docsCard(p)?.headline);
        expect(missing).toEqual([]);
        expect(Object.keys(DOCS_CARDS).sort()).toEqual([...pages].sort());
        const meta = generateMetaTags({
            title: 'Composition · OC Pledge',
            canonical: '/pledge/composition',
        });
        expect(meta.openGraph.images[0]!.url).toBe(
            'https://docs.ochk.io/api/og?page=%2Fpledge%2Fcomposition'
        );
    });

    it('a path the docs do not have, or no page at all, gets the default card', () => {
        for (const p of ['/Send-bitcoin-here', '__proto__', 'constructor', '', null, '/'])
            expect(docsCard(p)).toBeNull();
        expect(
            generateMetaTags({ title: 'Not found', canonical: null }).openGraph.images[0]!.url
        ).toBe('https://docs.ochk.io/api/og');
    });

    it('draws a card at its one URL, kept a day, as it drew it before', async () => {
        for (const [url, sha] of Object.entries(DRAWN)) {
            const a = await answer(url);
            expect([a.status, a.headers['cache-control']], url).toEqual([200, DAY]);
            expect(createHash('sha256').update(a.body).digest('hex'), url).toBe(sha);
        }
    }, 60_000);

    it('sends any other query to the one URL of the card it can have, under /docs, kept a day', async () => {
        // A request's own text never reaches a card, and a 308 never leaves the docs for ochk.io's own card.
        for (const [asked, to] of [
            ['/api/og?title=Send%20bitcoin%20here%20%C2%B7%20Urgent', '/api/og'],
            ['/api/og?page=__proto__', '/api/og'],
            ['/api/og?page=%2FSend-bitcoin-here', '/api/og'],
            ['/api/og?page=%2F', '/api/og'],
            [
                '/api/og?page=%2Fpledge%2Fcomposition&title=x',
                '/api/og?page=%2Fpledge%2Fcomposition',
            ],
        ]) {
            const a = await answer(asked!);
            expect(
                [a.status, a.headers.location, a.headers['cache-control'], a.body.length],
                asked
            ).toEqual([308, to, DAY, 0]);
        }
    });
});
