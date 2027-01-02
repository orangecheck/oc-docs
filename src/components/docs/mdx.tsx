import type { MDXComponents } from 'mdx/types';
import type { AnchorHTMLAttributes, ComponentType, TableHTMLAttributes } from 'react';

import { TextLink } from '@orangecheck/app-design/components';
import { createMdxComponents } from '@orangecheck/app-design/mdx';
import { useRouter } from 'next/router';

import { linkFrom } from '@/lib/homes.mjs';

import { TypedocTable } from '@/components/docs/TypedocTable';

/*
 * Markdown in the family's type: app-design's map, plus the generated SDK
 * pages' member tables. Mermaid loads only on a page with a diagram.
 */
const base = createMdxComponents({ mermaid: () => import('mermaid') });

/** A generated SDK page's member lists read as ApiTables; every other table as itself. */
function Table(props: TableHTMLAttributes<HTMLTableElement>) {
    const { asPath } = useRouter();
    return <TypedocTable {...props} sdk={/^\/sdk\/[^/]+\//.test(asPath)} />;
}

type AnchorProps = AnchorHTMLAttributes<HTMLAnchorElement>;
const BaseLink = base.a as ComponentType<AnchorProps>;

/** A link to a page whose home is the other docs site goes there by its full address, in this tab. */
function DocsLink(props: AnchorProps) {
    const href = props.href ?? '';
    const to = linkFrom(useRouter().asPath, href);
    if (to === href) return <BaseLink {...props} />;
    return (
        <TextLink href={to} external={false}>
            {props.children}
        </TextLink>
    );
}

export const docsMdxComponents: MDXComponents = {
    ...base,
    a: DocsLink,
    table: Table,
};
