/**
 * SEO utilities for ochk.io/docs — mirrors ochk.io's shape so tooling and
 * social-card tests work identically.
 */
import { addressOf, HOMES } from '@/lib/homes.mjs';
import { SITE_CONFIG } from '@/lib/site.config';

import { docsCard } from './og-card';

export interface SEOConfig {
    title?: string;
    description?: string;
    /** A path under /docs ('/' is the docs home), or null for a page that names no canonical (404, 500). */
    canonical: string | null;
    ogImage?: string;
    ogType?: 'website' | 'article';
    noindex?: boolean;
    keywords?: string[];
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || SITE_CONFIG.siteUrl;
const SITE_NAME = 'orangecheck docs';
const DEFAULT_TITLE = 'orangecheck documentation';
const DEFAULT_DESCRIPTION =
    'The orangecheck handbook. Six verbs — am, whisper, decide, declare, delegate, swear — mapped to identity, confidentiality, legitimacy, provenance, authority, commitment. Six composable protocols on Bitcoin: OC Attest, OC Lock, OC Vote, OC Stamp, OC Agent, OC Pledge. BIP-322 + Nostr kind-30078 + OpenTimestamps. Every artifact verifies offline, forever.';

/** A docs page shares its own card, named by its path; any other page the default card. */
const ogCard = (canonical: string | null) =>
    docsCard(canonical)
        ? `${SITE_URL}/api/og?page=${encodeURIComponent(canonical!)}`
        : `${SITE_URL}/api/og`;

export function generateMetaTags(config: SEOConfig) {
    const {
        title = DEFAULT_TITLE,
        description = DEFAULT_DESCRIPTION,
        canonical,
        ogImage = ogCard(canonical),
        ogType = 'website',
        noindex = false,
        keywords = [],
    } = config;

    const fullTitle = title === DEFAULT_TITLE ? title : `${title} — ${SITE_NAME}`;
    // The page's own home, whichever site it was read on. '/' is /docs: /docs/ would redirect to it.
    const canonicalUrl =
        canonical === null ? null : addressOf(canonical).replace(HOMES.io, () => SITE_URL);

    return {
        title: fullTitle,
        description,
        canonical: canonicalUrl,
        openGraph: {
            type: ogType,
            url: canonicalUrl,
            title: fullTitle,
            description,
            siteName: SITE_NAME,
            images: [{ url: ogImage, width: 1200, height: 630, alt: title }],
        },
        twitter: {
            card: 'summary_large_image',
            title: fullTitle,
            description,
            images: [ogImage],
        },
        robots: noindex ? { index: false, follow: false } : { index: true, follow: true },
        keywords: keywords.length > 0 ? keywords.join(', ') : undefined,
    };
}
