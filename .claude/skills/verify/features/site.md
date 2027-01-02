# Site

The old host's 308s, moved pages, SDK aliases, page source addresses, the share card,
the error pages and the docs for language models.

<!-- covers: redirect:*, page:/sdks*, api:ANY /api/og, page:/404, page:/500, page:/llms.txt -->

## Sub-features

- two addresses: the docs live at `https://docs.ochk.io`, answered by oc-www
  (`src/lib/docs-host.ts` there), which reads this deployment and passes on a short
  list of headers and no cookie. `https://ochk.io/docs/<path>`, where they lived
  until 2027-01, redirects to the same path, the query kept, except `llms.txt`,
  `llms-full.txt` and the `.md` copies: those answer there as plain text, since
  installed `orangecheck-mcp` packages read them under that address only. This
  build sends `/docs/<path>` to docs.ochk.io itself too, and rewrites those text files.
- moved-pages: `src/lib/moved-pages.ts`, exact paths only. Retired fleet and console
  pages go to the docs home; symbols that moved packages go to their new page.
- sdk-package: `/sdk/<package>` goes to `/sdk/<package>/README`. The old `/sdks/*`
  group goes to `/sdk/*` and `/reference/error-codes`.
- source-address: a page's source file address goes to the page. `/<path>.mdx` goes
  to `/<path>`, a folder's `/<path>/index.mdx` to `/<path>`, and `/index.mdx` to the
  home. Crawlers and AI tools that read the repo ask for these. The markdown copies
  (`.md`) are never redirected.
- og: `GET /api/og?page=<path>`, the share card PNG with that docs page's own title (from the nav, section above it). A path the docs do not have, and any `?title=`, gets the default card, so a card never carries a caller's text (`src/lib/seo/og-card.ts`; every page's `og:image` names its path).
- 404 and 500: the error pages.
- llms: `scripts/gen-llms.mjs`, run by `build`, writes `public/llms.txt` (each page's
  own metadata title and description, linked to its copy, in sections by folder; the
  SDK reference's package entry points under `## Optional`), a markdown copy of every
  page at `public/<route>.md` (the root is `index.md`), and `public/llms-full.txt`
  (every written page, the SDK reference left out). Routes come from
  `scripts/page-routes.mjs`, as the sitemap's do. A page that uses a new component
  fails `src/__tests__/llms.test.ts` until `COMPONENTS` writes it out. ochk.io's own
  `/llms.txt` belongs to oc-www.

## How to reach it

- Any URL under `https://ochk.io/docs`.
- Any retired path on `https://docs.ochk.io`.
- `https://docs.ochk.io/api/og?page=%2Flock%2Fspec`
- `https://ochk.io/docs/llms.txt`, `https://ochk.io/docs/llms-full.txt`,
  `https://ochk.io/docs/me/quickstart.md`

## How to check it

Static: `src/__tests__/moved-pages.test.ts` (writes each moved page out and checks its
target), `src/__tests__/source-addresses.test.ts` (every .mdx page's source address
lands on its page), `yarn check:internal-links`, `src/__tests__/llms.test.ts` (the
index, the copies and the full file, from the real pages).

Runtime:

```sh
for p in / /lock/spec /federation/oc-me-v1 /.well-known/security.txt '/attest?x=1'; do
  printf 'ochk.io/docs%-26s ' "$p"; curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' "https://ochk.io/docs$p"
done
B=https://docs.ochk.io
for p in /sdks /sdks/javascript /sdk/lock-core /fleet /api /sdk/agent-core/type-aliases/ScopeOp.mdx /me/index.mdx /index.mdx; do
  printf '%-18s ' "$p"; curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' "$B$p"
done
curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "$B/api/og?page=%2Flock%2Fspec"   # 200 image/png
curl -s "$B/api/og" | sha256sum; curl -s "$B/api/og?title=Probe" | sha256sum   # the same hash: caller text is ignored
curl -s -o /dev/null -w '%{http_code}\n' "$B/nope"                                # 404
curl -s -o /dev/null -w '%{http_code}\n' "$B/500"                                 # 500
for p in /llms.txt /llms-full.txt /me/quickstart.md /index.md; do
  printf '%-20s ' "$p"; curl -s -o /dev/null -w '%{http_code} %{content_type}\n' "$B$p"
done   # 200 text/plain or text/markdown, charset=utf-8; never text/html
curl -s "$B/llms.txt" | grep -F '](https://ochk.io/docs/me/quickstart.md): '
# On a local build the old-host rules answer to the Host header:
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' "http://localhost:$PORT/docs/lock/spec"
# 307 https://docs.ochk.io/lock/spec
```

Proves it when:

| URL                                        | Status | Location                                                   |
| ------------------------------------------ | ------ | ---------------------------------------------------------- |
| `ochk.io/docs`                             | 307    | `https://docs.ochk.io/`                                    |
| `ochk.io/docs/lock/spec`                   | 307    | `https://docs.ochk.io/lock/spec`                           |
| `ochk.io/docs/federation/oc-me-v1`         | 307    | `https://docs.ochk.io/federation/oc-me-v1`                 |
| `ochk.io/docs/attest?x=1`                  | 307    | `https://docs.ochk.io/attest?x=1`                          |
| `/sdks`                                    | 308    | `https://docs.ochk.io/sdk`                                 |
| `/sdks/javascript`                         | 308    | `https://docs.ochk.io/sdk/sdk/README`                      |
| `/sdk/lock-core`                           | 308    | `https://docs.ochk.io/sdk/lock-core/README`                |
| `/fleet`, `/api`                           | 308    | `https://docs.ochk.io/`                                    |
| `/sdk/agent-core/type-aliases/ScopeOp.mdx` | 308    | `https://docs.ochk.io/sdk/agent-core/type-aliases/ScopeOp` |
| `/me/index.mdx`                            | 308    | `https://docs.ochk.io/me`                                  |
| `/index.mdx`                               | 308    | `https://docs.ochk.io/`                                    |

## Gotchas

- Browsers cache a 308. A page brought back at a moved path needs a new address, or
  its entry removed from `MOVED_PAGES` and the cache waited out.
- `MOVED_PAGES` takes exact paths only. A wildcard there would catch live pages.
- docs.ochk.io must stay attached to the oc-www Vercel project, never to oc-docs, so this build is never sent
  ochk.io's cookies. A domain detached from Vercel keeps its CNAME and serves an expired certificate.
