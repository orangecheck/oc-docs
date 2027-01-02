import type { DocsNavSection } from '@orangecheck/app-design/chrome';
import type { Crumb, PagerLink, TocItem } from '@orangecheck/app-design/components';
import type { ReactNode } from 'react';

import {
    DOCS_HEADER_NAV,
    DocsShell,
    OchkIoFooter,
    SiteHeader,
    SkipLink,
} from '@orangecheck/app-design/chrome';
import { Breadcrumbs, DocsPager, PageFrame, TextLink } from '@orangecheck/app-design/components';
import { DOCS_HREF, OCHK_IO } from '@orangecheck/app-design/family';

import { linkFrom } from '@/lib/homes.mjs';
import { SITE_CONFIG } from '@/lib/site.config';

import { DocsSearch } from '@/components/docs/DocsSearch';
import { DOCS_NAV, findDocsPage, findSectionFor, prevNextFor } from '@/components/docs/nav';
import { docSourceUrl } from '@/components/docs/sources';

/** The menu as the page at `path` links it: a page that lives on the other docs site, by its full address. */
const navFrom = (path: string): DocsNavSection[] =>
    DOCS_NAV.map((s) => ({
        label: s.label,
        items: s.items.map((i) => ({
            href: linkFrom(path, i.href),
            label: i.label,
            badge: i.badge,
        })),
    }));

/** Docs › section › page; a generated SDK page sits under its package. */
function crumbsFor(path: string): Crumb[] | null {
    if (path === '/') return null;
    const root: Crumb = { href: '/', label: 'Docs' };
    const page = findDocsPage(path);
    const section = findSectionFor(path);
    if (page && section) {
        const first = section.items[0]!;
        // A section's first page is the section: "Docs › OC Attest", not "› Overview".
        return first.href === page.href
            ? [root, { label: section.label }]
            : [root, { href: first.href, label: section.label }, { label: page.label }];
    }
    const sdk = path.match(/^\/sdk\/([^/]+)\/(.+)$/);
    if (sdk) {
        return [
            root,
            { href: '/sdk', label: 'SDKs' },
            { href: `/sdk/${sdk[1]}/README`, label: `@orangecheck/${sdk[1]}` },
            { label: sdk[2]!.split('/').pop()! },
        ];
    }
    return [root, { label: path.split('/').pop()! }];
}

/** A deep SDK page has no item of its own: its package's README opens the SDKs. */
function navItemFor(path: string): string | undefined {
    if (findDocsPage(path)) return undefined;
    const pkg = path.match(/^\/sdk\/([^/]+)\/.+$/)?.[1];
    const readme = pkg ? `/sdk/${pkg}/README` : undefined;
    return readme && findDocsPage(readme) ? readme : undefined;
}

function pagerFor(path: string): { prev?: PagerLink; next?: PagerLink } {
    const { prev, next } = prevNextFor(path);
    const here = findSectionFor(path)?.label;
    const link = (p: NonNullable<typeof prev>): PagerLink => ({
        href: linkFrom(path, p.href),
        label: p.label,
        section: p.section !== here ? p.section : undefined,
    });
    return { prev: prev ? link(prev) : undefined, next: next ? link(next) : undefined };
}

const search = <DocsSearch />;

/** The way in, to ochk.io's sign-in. Who is signed in is ochk.io's to know: its session never reaches the docs. */
const signIn = { label: 'Sign in', href: `${OCHK_IO}/signin` };

/** ochk.io's menu, with Docs at the address the docs have now. */
const HEADER_NAV = DOCS_HEADER_NAV.map((n) =>
    n.href === DOCS_HREF ? { ...n, href: `${SITE_CONFIG.siteUrl}/` } : n
);
const header = (
    <SiteHeader home={OCHK_IO} family="docs" nav={HEADER_NAV} search={search} cta={signIn} />
);

/**
 * The docs in ochk.io's frame: its header with Docs marked, the sections on
 * the left, the page, what is on it on the right, ochk.io's footer. `bare`
 * pages (404, 500) take the header and footer without the sections.
 */
export function DocsFrame({
    path,
    bare = false,
    toc,
    children,
}: {
    /** The page's path, without the base path, query or hash. */
    path: string;
    bare?: boolean;
    /** Built with the page, so the list is in the first paint; without it DocsShell reads the headings. */
    toc?: TocItem[];
    children: ReactNode;
}) {
    if (bare) {
        return (
            <div className="bg-background flex min-h-dvh flex-col">
                <SkipLink />
                {header}
                {/* The page's one framed column, as DocsShell draws for every other page. */}
                <PageFrame id="main-content" className="flex-1">
                    {children}
                </PageFrame>
                <OchkIoFooter />
            </div>
        );
    }
    const crumbs = crumbsFor(path);
    const source = docSourceUrl(path);
    const { prev, next } = pagerFor(path);
    return (
        <DocsShell
            nav={navFrom(path)}
            current={path}
            navCurrent={navItemFor(path)}
            header={header}
            breadcrumbs={
                crumbs ? (
                    <Breadcrumbs
                        items={crumbs}
                        action={source ? <TextLink href={source}>View source</TextLink> : null}
                    />
                ) : null
            }
            toc={toc}
            pager={<DocsPager prev={prev} next={next} />}
        >
            {children}
        </DocsShell>
    );
}
