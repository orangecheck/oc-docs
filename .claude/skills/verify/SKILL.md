---
name: verify
description: Verify the orangecheck docs (ochk.io/docs, Next.js Pages Router with MDX pages under basePath /docs; repo oc-docs, public). Has the feature map of every written page, the generated SDK reference, every redirect and the search, how to check the deploy, and a proven recipe for each. Use to prove a docs change works, to find which file serves a docs URL, or to see what a change could break.
---

# Verify the docs

`FM=~/.claude/claude-core/bin/featuremap`

- **Where does a page live?** Look its URL up in `features.json` (`id`, `entry`), then
  read `features/<area>.md` for its recipe. `src/generated/doc-sources.json` maps
  every route to its source file too. The generated SDK reference is one entry,
  `page:/sdk/<package>/<page>`; its files are `src/pages/sdk/<package>/<page>.mdx`.
- **What did my change touch?** `$FM affected` (add `--since <base>` on a branch).
- **Keeping it current:** a new or moved page is picked up by `$FM generate --write`
  (MDX pages count because `pageExtensions` lists them). Update the matching
  `features/<area>.md` if it adds a section or a redirect, and confirm `$FM check`
  exits 0. Commit this with the page change. A TypeDoc sync PR needs none of this:
  `featuremap.config.json` ignores `src/pages/sdk/*/*`, so an export added or dropped
  by a release leaves the map current.

## Static checks

| Check          | Command                      | Proves                                                                                                                                                                                                                                                     | Baseline (2026-10-22, 5b46e02)                                                   |
| -------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| typecheck      | `yarn type-check`            | the design-system guard (`pretype-check`), then `tsc`                                                                                                                                                                                                      | passes                                                                           |
| lint           | `yarn lint`                  | the family eslint rules, `.claude/**` included                                                                                                                                                                                                             | passes                                                                           |
| format         | `yarn format:check`          | prettier over the whole tree, `.claude/**` and Markdown included                                                                                                                                                                                           | passes                                                                           |
| test           | `yarn test:run`              | moved pages, MDX table of contents, error-body and revocation guards                                                                                                                                                                                       | passes, 75 tests                                                                 |
| build          | `yarn build`                 | doc sources, search index, sitemap, llms.txt and the page copies, then `next build --webpack` of all pages                                                                                                                                                 | passes, 265 s                                                                    |
| csp            | `yarn oc-site-kit csp-check` | after `yarn build`: serves the build and reads every page against its own policy; each inline script it runs (logo, oc-pulse loader, theme) must be listed by hash in script-src, with no `'unsafe-inline'`, no handler attribute and no `javascript:` URL | passes 2026-11-08: 1567 pages, 0 failing; dropping the theme hash fails all 1567 |
| verify         | `yarn check`                 | typecheck, lint and format in one                                                                                                                                                                                                                          | passes                                                                           |
| internal links | `yarn check:internal-links`  | every `/…` link resolves to a page or a redirect, and every `#section` to an id on its page                                                                                                                                                                | passes                                                                           |
| kinds          | `yarn check:kinds`           | prose that names an artifact uses its Nostr kind from the registry page                                                                                                                                                                                    | passes                                                                           |
| sample imports | `yarn check:sample-imports`  | every `@orangecheck/*` import in a sample is a published export (network)                                                                                                                                                                                  | passes                                                                           |
| snippets       | `yarn check:snippets`        | every code block not marked `no-check` compiles against published packages (network, python3)                                                                                                                                                              | passes, 132 checked, 6 marked (2026-10-23)                                       |
| spec mirrors   | `yarn check:spec-mirrors`    | each `src/pages/<verb>/spec.mdx` names its spec repo's newest released CHANGELOG heading, and each vector count on a verb's pages equals that release's tag (network)                                                                                      | 6 compared; attest has no spec page; runs after sample imports                   |
| live links     | `yarn check:links`           | every concrete ochk.io URL a page hands a reader answers (network)                                                                                                                                                                                         | not in CI; run before a push                                                     |

CI (free: the repo is public) runs type-check, format, lint, test, the five
content checks and, in a second job, the build and csp, on pull requests and in the merge queue. It also fails on an absolute home-directory path in any tracked file, so never
write one here. The spec mirror check has no step of its own: `yarn check:sample-imports`
runs it after itself (`postcheck:sample-imports`), so CI needs no workflow change for it.

A new release in a spec repo's CHANGELOG fails the spec mirror check on every
pull request and queue entry, the bot's TypeDoc syncs included, until that verb's
`spec.mdx` names it. Refresh the mirror page first; that is what the check is for.

Known pre-existing failures: none.

## Launch

Production is the default target: `https://ochk.io/docs`, served by the `oc-docs`
Vercel project and reached through ochk.io's rewrite of `/docs/*`.

A local build, before a push:

```sh
yarn build                                  # 265 s; regenerates doc sources and the search index first
PORT=3418                                   # any free port
yarn start -p $PORT > /tmp/oc-docs-$PORT.log 2>&1 &
timeout 60 bash -c "until curl -s -o /dev/null http://localhost:$PORT/docs/lock/spec; do sleep 1; done"
```

Then run any recipe with `B=http://localhost:$PORT/docs` instead of the production
base. Every page answers under `/docs`; `http://localhost:$PORT/lock/spec` is a 404.
The old-host rules match by `Host`, so send `-H 'Host: docs.ochk.io'` to try them
locally.

## Doctor

```sh
# Production serves the commit you think it does: GitHub's Production deployment for it. No token.
SHA=$(git rev-parse origin/main)
D=$(gh api "repos/orangecheck/oc-docs/deployments?environment=Production&sha=$SHA" --jq '.[0].id')
gh api "repos/orangecheck/oc-docs/deployments/$D/statuses" --jq '.[0].state'   # success
curl -s -o /dev/null -w '%{http_code}\n' https://ochk.io/docs/lock/spec   # 200
```

The state is success. The bot's TypeDoc sync PRs land on main
often; a sync commit above yours carries your change too, so check ancestry
(`git merge-base --is-ancestor <yours> origin/main`) and read the deployment of
origin/main, not of your own sha.

## Drive

- **Pages and redirects:** `curl` for status, `Location` and the rendered `<title>`
  (recipes in `features/*.md`).
- **Search:** `scripts/docs-search.mjs` drives it in Chromium: `?q=`, `/`, Ctrl+K,
  results and Enter. Playwright comes from `PLAYWRIGHT_MODULE`, because this repo
  does not install it:

```sh
export PLAYWRIGHT_MODULE=/path/to/node_modules/playwright/index.mjs
node .claude/skills/verify/scripts/docs-search.mjs --q "device revocation" --expect /lock/
```

## Evidence

- Quote the command and its decisive output: status and `Location`, the `<title>`,
  the PASS lines.
- A changed page is proven when the live page carries the new text (`curl … | grep`)
  and no longer carries the old one. Check both.
- If a path is unreachable, name the missing precondition and prove the nearest real
  path. Never report it as verified.

## Cleanup

Stop the local server by its port, and only if it runs from this checkout (`yarn`'s
own pid is not the server's):

```sh
PID=$(ss -ltnp | grep ":$PORT " | grep -o 'pid=[0-9]*' | cut -d= -f2)
[ "$(readlink /proc/$PID/cwd)" = "$PWD" ] && kill $PID
```

Other sessions run Next servers on this machine; kill nothing else. `yarn build` writes `public/sitemap.xml`,
`public/llms.txt`, `public/llms-full.txt`, a `public/**/*.md` copy of each page and
`src/generated/doc-sources.json`; none is committed, so a build leaves the tree clean.
