/**
 * Single source of truth for this site's identity: where it is served and
 * where its source lives. Edit here once and every surface follows.
 */
export const SITE_CONFIG = {
    // Answered by ochk.io's project (oc-www src/lib/docs-host.ts), which reads this deployment for it.
    hostname: 'docs.ochk.io',
    siteUrl: 'https://docs.ochk.io',
    github: 'orangecheck/oc-docs',
} as const;
