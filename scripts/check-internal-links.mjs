/**
 * Resolve every site-internal link in src/pages against the pages tree,
 * offline, so a broken link fails CI before it deploys.
 *
 * Why: the TypeDoc SDK pages shipped 838 links to `interfaces/Poll.mdx`-style
 * paths. The site routes `/sdk/<pkg>/interfaces/Poll`, so every one was a 404.
 * check-doc-links.mjs asks the live site, but only about absolute `/…` links,
 * so a relative link never reached it.
 *
 * A link passes when it resolves (the way a browser resolves it from the
 * page's own URL) to a page file, a file under public/, or the source of a
 * redirect in next.config.ts. Links ending in `.mdx` always fail.
 *
 * It also fails a link into an orangecheck repo a stranger cannot open. The
 * federation, custody and operator pages sent readers to a private repo's
 * files for months; to anyone outside the org each was a 404. A repo missing
 * from PUBLIC_REPOS counts as private, so a new private repo is caught without
 * anyone remembering to list it. Add a repo here only once it is public.
 *
 * A link with a #section passes only when its page has that id. A wrong section
 * used to pass, and the reader landed at the top of the page. An MDX page's ids
 * come from compiling it with the plugins in next.config.ts that set ids; a .tsx
 * page's from its literal id="…" attributes.
 *
 * Usage: node scripts/check-internal-links.mjs
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { compile } from '@mdx-js/mdx';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';

import rehypeTypedoc from '../src/lib/rehype-typedoc.mjs';

const PAGES = 'src/pages';
const ORIGIN = 'https://docs.ochk.io';

function walk(dir) {
    const out = [];
    for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) out.push(...walk(p));
        else out.push(p);
    }
    return out;
}

function routeOf(file) {
    const r = '/' + relative(PAGES, file).replace(/\.(mdx|md|tsx|ts|jsx|js)$/, '');
    if (r === '/index') return '/';
    return r.endsWith('/index') ? r.slice(0, -'/index'.length) : r;
}

const files = walk(PAGES).filter((f) => /\.(mdx|md|tsx)$/.test(f));
const fileOf = new Map(files.map((f) => [routeOf(f), f]));
const routes = new Set(fileOf.keys());

const config = readFileSync('next.config.ts', 'utf8');
const redirects = new Set([...config.matchAll(/source:\s*'([^']+)'/g)].map((m) => m[1]));

// The ids below come from these plugins. rehypeKeepIds, rehypeCode and rehypeToc set none.
// A change to either list may change the ids, so it stops here until this file follows.
const PLUGINS = {
    remark: "remarkPlugins: [['remark-gfm']]",
    rehype: 'rehypePlugins: [rehypeSlug, rehypeKeepIds, rehypeTypedoc, rehypeCode, rehypeToc]',
};
for (const line of Object.values(PLUGINS)) {
    if (!config.includes(line)) {
        console.log(`internal links: next.config.ts no longer has "${line}".`);
        console.log(
            '  Update the plugins in scripts/check-internal-links.mjs to match, then run it again.'
        );
        process.exit(1);
    }
}

const idCache = new Map();
async function idsOf(file) {
    if (idCache.has(file)) return idCache.get(file);
    const ids = new Set();
    const src = readFileSync(file, 'utf8');
    if (file.endsWith('.tsx')) {
        for (const m of src.matchAll(
            /\bid=(?:"([^"]+)"|'([^']+)'|\{\s*["'`]([^"'`$]+)["'`]\s*\})/g
        ))
            ids.add(m[1] ?? m[2] ?? m[3]);
    } else {
        const collect = () => (tree) => {
            const visit = (node) => {
                if (node.type === 'element' && typeof node.properties?.id === 'string')
                    ids.add(node.properties.id);
                if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') {
                    for (const a of node.attributes ?? [])
                        if (a.name === 'id' && typeof a.value === 'string') ids.add(a.value);
                }
                for (const child of node.children ?? []) visit(child);
            };
            visit(tree);
        };
        // rehype-typedoc acts only on files under src/pages/sdk, so it needs the path.
        await compile(
            { value: src, path: resolve(file) },
            { remarkPlugins: [remarkGfm], rehypePlugins: [rehypeSlug, rehypeTypedoc, collect] }
        );
    }
    idCache.set(file, ids);
    return ids;
}

function resolves(path) {
    const p = path.length > 1 ? path.replace(/\/$/, '') : path;
    return routes.has(p) || redirects.has(p) || existsSync(join('public', p));
}

const PUBLIC_REPOS = new Set([
    '.github',
    'bitcoin',
    'oc-agent-examples',
    'oc-agent-protocol',
    'oc-attest-protocol',
    'oc-chat-protocol',
    'oc-docs',
    'oc-guardian-kit',
    'oc-load-vault-secrets-action',
    'oc-lock-protocol',
    'oc-media-kit',
    'oc-onboarding-examples',
    'oc-packages',
    'oc-pledge-protocol',
    'oc-portal-web',
    'oc-relay-infra',
    'oc-stamp-protocol',
    'oc-vault-extension',
    'oc-vote-examples',
    'oc-vote-protocol',
]);
const ORG_REPO = /github\.com\/orangecheck\/([A-Za-z0-9._-]+)/g;

// Markdown link targets and JSX href="…" values.
const LINK_RES = [/\]\(([^)\s]+)\)/g, /href=["']([^"']+)["']/g];
const FENCE = /^\s*(```|~~~)/;

const failures = [];
const sections = [];
let checked = 0;
for (const file of files) {
    const route = routeOf(file);
    // Resolve like a browser does from the page's served URL (no trailing slash).
    const base = new URL(route, ORIGIN);
    let inFence = false;
    readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
            // In code too: a `git clone` of a private repo fails a stranger the same way.
            for (const m of line.matchAll(ORG_REPO)) {
                const repo = m[1].replace(/\.+$/, '').replace(/\.git$/, ''); // a sentence's full stop is not the name
                if (!PUBLIC_REPOS.has(repo)) {
                    failures.push(`${file}:${i + 1}  ${m[0]}  (private repo: a reader gets a 404)`);
                }
            }
            if (FENCE.test(line)) inFence = !inFence;
            if (inFence) return;
            for (const re of LINK_RES) {
                for (const m of line.matchAll(re)) {
                    const target = m[1];
                    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
                    if (target.startsWith('//')) continue;
                    if (/[{}$<>]/.test(target)) continue; // JSX expression, not a literal link
                    const where = `${file}:${i + 1}`;
                    if (target.startsWith('#')) {
                        if (target.length > 1)
                            sections.push({ where, target, page: file, id: target.slice(1) });
                        continue;
                    }
                    const url = new URL(target, base);
                    if (url.origin !== ORIGIN) continue;
                    checked++;
                    const path = decodeURIComponent(url.pathname);
                    if (/\.mdx?$/.test(url.pathname)) {
                        failures.push(`${where}  ${target}  (links to a source file, not a route)`);
                    } else if (!resolves(path)) {
                        failures.push(
                            `${where}  ${target}  (resolves to ${url.pathname}: no page)`
                        );
                    } else if (url.hash.length > 1) {
                        // A redirect or a public file has no ids here to check against.
                        const page = fileOf.get(path.length > 1 ? path.replace(/\/$/, '') : path);
                        if (page) sections.push({ where, target, page, id: url.hash.slice(1) });
                    }
                }
            }
        });
}

for (const s of sections) {
    let id;
    try {
        id = decodeURIComponent(s.id);
    } catch {
        id = s.id;
    }
    if (!(await idsOf(s.page)).has(id))
        failures.push(`${s.where}  ${s.target}  (${s.page} has no section with id "${id}")`);
}

console.log(
    `internal links: ${checked} checked, ${sections.length} sections checked · ${failures.length} broken`
);
for (const f of failures) console.log(`  ${f}`);
if (failures.length > 0) process.exitCode = 1;
