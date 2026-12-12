// Code already installed reads these docs: it links to their sections, and @orangecheck/mcp
// copies passages out of the .md copies. Moving one breaks a reader nobody can update.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { compile } from '@mdx-js/mdx';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import { beforeAll, describe, expect, it } from 'vitest';

import { generate } from '../../scripts/gen-llms.mjs';

const ROOT = join(__dirname, '..', '..');
const QS = 'me/quickstart';

type Pick = { code: string } | { text: string } | { all: true };

interface Link {
    reader: string;
    page: string;
    id: string;
    /** For a kept old id: the heading it must sit right above. */
    lands?: string;
}

interface Excerpt {
    /** Each one reads every pick; `mcp <version> guide` is that release's integration guide. */
    readers: string[];
    page: string;
    section: string;
    picks: Pick[];
}

const LINKS: Link[] = [
    {
        reader: 'me-client popup.ts, me.ochk.io /popup/signin and mcp 0.2.0 check_setup',
        page: QS,
        id: '2--add-the-sign-in-popup',
        lands: '2--add-the-sign-in-button',
    },
    {
        reader: 'mcp 0.2.0 check_setup',
        page: QS,
        id: '5--check-it-before-real-people-sign-in',
        lands: 'check-it-before-real-people-sign-in',
    },
    { reader: 'mcp 0.2.0 check_setup', page: QS, id: '1--create-a-project' },
    {
        reader: 'mcp 0.2.0 and 0.2.1 check_setup and project tools',
        page: QS,
        id: '1--when-you-pay',
    },
    {
        reader: 'mcp 0.2.0 and 0.2.1 check_setup',
        page: QS,
        id: '3--check-the-session-on-your-server',
    },
    { reader: 'mcp 0.2.0 domain tools and read_doc', page: QS, id: '5--go-live' },
    { reader: 'mcp 0.2.1 check_setup', page: QS, id: '2--add-the-sign-in-button' },
    { reader: 'mcp 0.2.1 check_setup and domain tools', page: QS, id: '5--verify-your-domain' },
    { reader: 'mcp 0.2.1 check_setup', page: QS, id: 'check-it-before-real-people-sign-in' },
    {
        reader: 'mcp 0.2.0 and 0.2.1 guide and check_setup',
        page: 'me/integrations',
        id: 'errors-and-edge-cases',
    },
    {
        reader: 'mcp 0.2.0 and 0.2.1 check_setup',
        page: 'me/sdk',
        id: 'when-someone-ends-every-session',
    },
    { reader: 'me-client transport.ts', page: 'me/sdk', id: 'where-each-call-goes' },
    {
        reader: 'mcp 0.2.0 and 0.2.1 project tools',
        page: 'integration/native-sign-in',
        id: 'turn-it-on',
    },
];

// mcp's tests read this list too, so neither side can change a pick without the other.
const EXCERPTS = JSON.parse(
    readFileSync(join(__dirname, 'shipped-readers.json'), 'utf8')
) as Excerpt[];

// Every page the list reads, named here so the feature map ties this test to each one.
const EXCERPT_PAGES = [
    'integration/native-sign-in',
    'integration/reference',
    'integration/sign-in-button',
    'me/quickstart',
    'me/sdk',
    'sdk/python',
];

// ── the .md copies, read as mcp's markdown.ts reads them ────────────────────

const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/;
const CLOSE = /^ {0,3}(`{3,}|~{3,})\s*$/;

function fenced(lines: string[]): boolean[] {
    const out: boolean[] = [];
    let open: string | null = null;
    for (const line of lines) {
        if (open === null) {
            const m = FENCE.exec(line);
            if (m) open = m[1]!;
            out.push(m !== null);
        } else {
            out.push(true);
            const c = CLOSE.exec(line);
            if (c && c[1]![0] === open[0] && c[1]!.length >= open.length) open = null;
        }
    }
    return out;
}

const headingText = (raw: string) =>
    raw
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/(\*\*|__)(.*?)\1/g, '$2')
        .trim();

/** The section under the heading whose text is exactly `name`, to the next heading as deep or less. */
function section(md: string, name: string): string | undefined {
    const lines = md.split('\n');
    const f = fenced(lines);
    const hs = lines.flatMap((line, i) => {
        const m = f[i] ? null : /^(#{1,6})\s+(.+)$/.exec(line);
        return m ? [{ depth: m[1]!.length, text: headingText(m[2]!), line: i }] : [];
    });
    const h = hs.find((x) => x.text.toLowerCase() === name.toLowerCase());
    if (!h) return undefined;
    const next = hs.find((x) => x.line > h.line && x.depth <= h.depth);
    return lines.slice(h.line + 1, next ? next.line : lines.length).join('\n');
}

/** Code fences whole, and runs of text split at blank lines. */
function blocks(md: string): { kind: 'code' | 'text'; body: string }[] {
    const lines = md.split('\n');
    const f = fenced(lines);
    const out: { kind: 'code' | 'text'; body: string }[] = [];
    let text: string[] = [];
    const flush = () => {
        if (text.length) out.push({ kind: 'text', body: text.join('\n') });
        text = [];
    };
    for (let i = 0; i < lines.length; i++) {
        if (f[i]) {
            flush();
            const body: string[] = [];
            let j = i + 1;
            while (j < lines.length && f[j] && !CLOSE.test(lines[j]!)) body.push(lines[j++]!);
            out.push({ kind: 'code', body: body.join('\n') });
            i = j;
            continue;
        }
        if (lines[i]!.trim() === '' || /^#{1,6}\s/.test(lines[i]!)) flush();
        else text.push(lines[i]!);
    }
    flush();
    return out;
}

const flat = (s: string) => s.replace(/\s+/g, ' ');

// ── the rendered page's ids, as check-internal-links collects them ──────────

async function idsOf(page: string): Promise<Set<string>> {
    const ids = new Set<string>();
    const collect = () => (tree: unknown) => {
        const visit = (node: {
            type?: string;
            properties?: { id?: unknown };
            attributes?: { name?: string; value?: unknown }[];
            children?: unknown[];
        }) => {
            if (node.type === 'element' && typeof node.properties?.id === 'string')
                ids.add(node.properties.id);
            if (node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement')
                for (const a of node.attributes ?? [])
                    if (a.name === 'id' && typeof a.value === 'string') ids.add(a.value);
            for (const child of node.children ?? []) visit(child as typeof node);
        };
        visit(tree as Parameters<typeof visit>[0]);
    };
    const src = readFileSync(join(ROOT, 'src/pages', `${page}.mdx`), 'utf8');
    await compile(src, { remarkPlugins: [remarkGfm], rehypePlugins: [rehypeSlug, collect] });
    return ids;
}

let md: Map<string, string>;
beforeAll(() => {
    md = generate(ROOT).files;
}, 60_000);

describe('links shipped code makes into the docs', () => {
    it.each(LINKS)('$page#$id ($reader) is on the page', async ({ page, id }) => {
        expect(await idsOf(page)).toContain(id);
    });

    it.each(LINKS.filter((l) => l.lands))(
        'the kept id $id sits right above #$lands',
        async ({ page, id, lands }) => {
            const lines = readFileSync(join(ROOT, 'src/pages', `${page}.mdx`), 'utf8').split('\n');
            const at = lines.indexOf(`<a id="${id}" />`);
            expect(at).toBeGreaterThan(-1);
            const next = lines.slice(at + 1).find((l) => l.trim() !== '')!;
            const slug = headingText(next.replace(/^#+\s+/, ''))
                .toLowerCase()
                .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
                .replace(/ /g, '-');
            expect(next).toMatch(/^#{2,6}\s/);
            expect(slug).toBe(lands);
        }
    );
});

describe('passages @orangecheck/mcp copies out of the .md copies', () => {
    const rows = EXCERPTS.flatMap((e) =>
        e.picks.map((pick) => ({ ...e, reader: e.readers.join(', '), pick }))
    );

    it('reads only the pages named in this file', () => {
        for (const e of EXCERPTS) expect(EXCERPT_PAGES, e.section).toContain(e.page);
    });

    it('lists each pick as one code, text or whole-section read', () => {
        expect(EXCERPTS.length).toBeGreaterThan(0);
        for (const e of EXCERPTS) {
            expect(e.readers.length, e.section).toBeGreaterThan(0);
            for (const p of e.picks) {
                const entries = Object.entries(p);
                expect(entries, JSON.stringify(p)).toHaveLength(1);
                const [k, v] = entries[0]!;
                const ok =
                    k === 'all'
                        ? v === true
                        : (k === 'code' || k === 'text') && typeof v === 'string' && v !== '';
                expect(ok, JSON.stringify(p)).toBe(true);
            }
        }
    });
    it.each(rows)('$page "$section" has $pick ($reader)', ({ page, section: name, pick }) => {
        const copy = md.get(`${page}.md`);
        expect(copy, `no ${page}.md`).toBeDefined();
        const sec = section(copy!, name);
        expect(sec, `no section "${name}"`).toBeDefined();
        if ('all' in pick) {
            expect(sec!.trim().length).toBeGreaterThan(200);
            return;
        }
        const found =
            'code' in pick
                ? blocks(sec!).some((b) => b.kind === 'code' && b.body.includes(pick.code))
                : blocks(sec!).some(
                      (b) => b.kind === 'text' && flat(b.body).includes(flat(pick.text))
                  );
        expect(found).toBe(true);
    });

    it('looks only inside the section it names', () => {
        const step2 = section(md.get(`${QS}.md`)!, '2 · add the sign-in button')!;
        const step5 = section(md.get(`${QS}.md`)!, '5 · verify your domain')!;
        const has = (sec: string, code: string) =>
            blocks(sec).some((b) => b.kind === 'code' && b.body.includes(code));
        expect(has(step5, 'oc-verify=<token>')).toBe(true);
        expect(has(step2, 'oc-verify=<token>')).toBe(false);
    });
});
