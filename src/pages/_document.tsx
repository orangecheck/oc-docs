import { FontPreloads } from '@orangecheck/app-design/fonts';
import { THEME_COLOR } from '@orangecheck/app-design/tokens';
import { FamilyAnalytics } from '@orangecheck/site-kit/analytics';
import { Head, Html, Main, NextScript } from 'next/document';

import { ANALYTICS } from '@/lib/inline-scripts';

export default function Document() {
    return (
        // data-oc-app scopes every token and base rule of @orangecheck/app-design.
        // suppressHydrationWarning: next-themes sets the mode class before React hydrates.
        <Html lang="en" data-oc-app="ochk" suppressHydrationWarning>
            <Head>
                {/* Inter, and the code face every docs page opens on, requested before
                    the stylesheet names them. */}
                <FontPreloads mono />
                {/* Favicons · the orangecheck mark's tile, as on ochk.io, from
                    @orangecheck/mark (assets/favicon/*, copied into public/favicons/).
                    /favicons/* is cached as immutable, so a new set bumps ?v=. */}
                <link rel="icon" type="image/svg+xml" href="/favicons/favicon.svg?v=3" />
                <link rel="icon" type="image/x-icon" href="/favicons/favicon.ico?v=3" />
                <link
                    rel="icon"
                    type="image/png"
                    sizes="16x16"
                    href="/favicons/favicon-16x16.png?v=3"
                />
                <link
                    rel="icon"
                    type="image/png"
                    sizes="32x32"
                    href="/favicons/favicon-32x32.png?v=3"
                />
                <link
                    rel="apple-touch-icon"
                    sizes="180x180"
                    href="/favicons/apple-touch-icon.png?v=3"
                />
                <link rel="manifest" href="/favicons/site.webmanifest?v=3" />
                <meta name="application-name" content="orangecheck docs" />
                {/* The browser's chrome takes the page's own ground in each mode, from the tokens. */}
                <meta
                    name="theme-color"
                    media="(prefers-color-scheme: light)"
                    content={THEME_COLOR.light}
                />
                <meta
                    name="theme-color"
                    media="(prefers-color-scheme: dark)"
                    content={THEME_COLOR.dark}
                />
                <meta name="color-scheme" content="light dark" />

                {/* oc-pulse, each page reported as origin and path only, on docs.ochk.io
                    itself. script-src runs its loader by hash,
                    from the same props (lib/inline-scripts.ts). */}
                <FamilyAnalytics {...ANALYTICS} />
            </Head>
            <body>
                <Main />
                <NextScript />
            </body>
        </Html>
    );
}
