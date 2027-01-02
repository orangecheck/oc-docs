/**
 * Which site each docs page lives on. One build serves ochk.io/docs and, from release 2 of task
 * 534, ochk.app/docs: every page has one home, and the other site links to it by its full address.
 * A click inside the docs never asks the server, so no redirect would correct a link made wrong.
 * The app, the sitemap and the redirects all read this file.
 */

export const HOMES = { io: 'https://ochk.io/docs', app: 'https://ochk.app/docs' };

/** The sections that live on ochk.app, each with every page under it. None yet: every page is ochk.io's. */
export const APP_SECTIONS = /** @type {string[]} */ ([]);

const pathOf = (/** @type {string} */ href) => href.split(/[?#]/)[0].replace(/\/$/, '') || '/';

/**
 * @param {string} route a docs route, without /docs: '/', '/me/quickstart'
 * @returns {'io' | 'app'}
 */
export function homeOf(route, sections = APP_SECTIONS) {
    const path = pathOf(route);
    return sections.some((s) => path === s || path.startsWith(`${s}/`)) ? 'app' : 'io';
}

/** A docs link's full address, at its page's home. @param {string} href a route, with any query or hash */
export function addressOf(href, sections = APP_SECTIONS) {
    const rest = href.slice(href.split(/[?#]/)[0].length);
    const path = pathOf(href);
    return `${HOMES[homeOf(path, sections)]}${path === '/' ? '' : path}${rest}`;
}

/**
 * A link on the page at `here`: as written to a page of the same site, its full address to the other's.
 * Anything that is no docs route is left alone.
 * @param {string} here
 * @param {string} href
 */
export function linkFrom(here, href, sections = APP_SECTIONS) {
    if (!href.startsWith('/') || href.startsWith('//')) return href;
    return homeOf(href, sections) === homeOf(here, sections) ? href : addressOf(href, sections);
}
