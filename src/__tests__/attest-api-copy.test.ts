// /api/check answers what it could not read with 503 and a *_unread code, so the page's table lists
// exactly the SDK's UnreadReason codes (its generated reference), and a 404 is only a finished read.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');
const flat = (s: string) => s.split(/\s+/).join(' ');

const page = read('pages/attest/api.mdx');
const text = flat(page);
const unreadCodes = [
    ...read('pages/sdk/sdk/type-aliases/UnreadReason.mdx').matchAll(/\| "([a-z_]+_unread)"/g),
].map((m) => m[1]);
const check = page.slice(
    page.indexOf('## `GET /api/check`'),
    page.indexOf('## `POST /api/verify`')
);

describe('the OC Attest API page says what /api/check could not read', () => {
    it('lists every UnreadReason code in the 503 table, and no other', () => {
        expect(unreadCodes).toHaveLength(6);
        const rows = [...check.matchAll(/^\| `([a-z_]+_unread)` /gm)].map((m) => m[1]);
        expect(rows.sort()).toEqual([...unreadCodes].sort());
    });

    it('answers an unread with 503, and a 404 only after a read that finished', () => {
        expect(check).toContain('### Response — not read (503)');
        expect(text).toContain('A 404 comes only after a read that finished');
        expect(text).not.toMatch(/no relay answered also finds nothing and answers 404/);
        expect(text).toMatch(
            /\| 503 \| `\/api\/check` or `\/api\/discover` could not finish the read/
        );
    });

    it('names key_holder, identity_trust and a key-holder refusal', () => {
        const fields = flat(check);
        expect(fields).toContain("`key_holder` when attest.ochk.io's key-holder judge ran");
        expect(fields).toContain('`"accepted"`');
        expect(fields).toContain('`"report"`');
        expect(fields).toContain('`"report"`: the judge did not accept the signature');
        expect(fields).toContain('a record refuses it, or the read did not finish');
        expect(fields).toContain('blockstream.info');
        expect(fields).toContain('`identity_trust: "self_asserted"` when you asked by `identity`');
        expect(text).toMatch(/\| `sig_key_held` +\| error +\|/);
    });
});
