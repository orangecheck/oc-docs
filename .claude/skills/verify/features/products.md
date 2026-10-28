# Products

The docs for ochk.app and its API (`/me`), OC Vault, OC Cosign and Connect, and the
two charters.

<!-- covers: page:/me*, page:/vault*, page:/cosign*, page:/connect, page:/federation/oc-me-v1, page:/charter -->

## Sub-features

- me: ochk.app and the me.ochk.io API: quickstart, SDK (`@orangecheck/me-client`),
  API, webhooks, custody, federation, operator pages (charter, runbook, in-browser
  operator, test stack), paying users, balance statement, drops, require-bond, glossary,
  integrations.
  Every session sample on the quickstart and SDK pages takes its audience from
  the server's config (`OC_AUDIENCE`, the domain when unset), never the request,
  and the pages say to set it to the development origin on localhost.
  The operator test stack page (`/me/operator/test-stack`) gives an invited operator
  the test addresses, the mutinynet Esplora and the kit commands in order.
- vault, cosign, connect: each product's guide pages.
- cosign/proofs: "Check it yourself": the campaign and update documents and the badge attestation, the `stamp verify` and `oc verify` commands, the trust anchors named (cosign.ochk.io as aggregator, the three calendars, mempool.space), and the c1, c4 and a1 test vectors, which must match oc-cosign-web's `src/lib/proofs/__fixtures__`.
- federation/oc-me-v1: the signed federation charter. Its URL is quoted in signed
  material, so it must never move. Its old address on docs.ochk.io must keep landing
  here.
- charter: the OrangeCheck charter, ratified v1, the eight commitments to customers
  and the protocol family.

## How to reach it

- `https://ochk.io/docs/me`, `/docs/vault`, `/docs/cosign`, `/docs/connect`
- `https://ochk.io/docs/federation/oc-me-v1`, and its old address
  `https://docs.ochk.io/federation/oc-me-v1` (308)
- `https://ochk.io/docs/charter`

## How to check it

Static: `yarn check:internal-links`, `yarn check:sample-imports`, `yarn check:snippets`, `yarn build`.

Runtime:

```sh
B=https://ochk.io/docs
for p in me me/quickstart me/sdk me/operator/charter me/operator/test-stack vault cosign cosign/proofs connect federation/oc-me-v1 charter; do
  printf '%-22s ' $p; curl -s -o /dev/null -w '%{http_code}\n' "$B/$p"
done                                                                    # every one 200
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' https://docs.ochk.io/federation/oc-me-v1
# 308 https://ochk.io/docs/federation/oc-me-v1
curl -s "$B/vault/protocol" | grep -oE 'id="(signed-lock-export|the-bitcoin-device-tier)"'
# id="signed-lock-export" and id="the-bitcoin-device-tier"
curl -s "$B/me/operator/test-stack" | grep -oE 'Operator Test Stack|https://mutinynet.com/api|https://oc-me-test.vercel.app/api/operator/attestation|OC_PORTAL_BASE' | sort -u
# all four: the title, the Esplora, the attestation URL and the kit's API setting
curl -s "$B/me/quickstart" | grep -c 'OC_AUDIENCE=http://localhost:3000'   # 1 or more: the local audience
curl -s $B/cosign/proofs | grep -c -E 'dbfd853f6d6c77aa612af813cea9b2fc01a5083d1c9a8600876b55cbcb09741d|a28f345228b616fe0c1d2aeb0fd75a1c030771031345ce50f6eec4730a837884'
# 2 or more: the c1 stamp id and the a1 attestation id are on the page
```

Proves it when: every page is 200, the charter's old address is one 308 to its
new one, the vault protocol page carries the `.lock` export and the Bitcoin
device tier sections, and the operator test stack page names its Esplora, its
attestation URL and `OC_PORTAL_BASE`.

## Gotchas

- Human-facing links in these pages say ochk.app. API URLs, `/.well-known/*`, the
  sign-in popup and kind 30087 keep their me.ochk.io names. A sweep that rewrites
  every `me.ochk.io` breaks the API pages.
