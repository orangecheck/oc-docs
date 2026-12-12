// The native sign-in server samples start a session of their own (random id, never the
// did), keep rh/aud/iat, end the token after the exchange and check the session without
// its jti, as /me/sdk's "if your own session replaces the token" says.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

const TEXT = readFileSync(
    join(__dirname, '..', '..', 'src/pages/integration/native-sign-in.mdx'),
    'utf8'
);
const FENCES = [...TEXT.matchAll(/^```(\w+)[^\n]*\n([\s\S]*?)^```$/gm)].map((m) => ({
    lang: m[1]!,
    body: m[2]!,
}));
const only = (lang: string, has: string) => {
    const found = FENCES.filter((f) => f.lang === lang && f.body.includes(has));
    expect(found).toHaveLength(1);
    return found[0]!.body;
};
const PROSE = TEXT.replace(/^```[\s\S]*?^```$/gm, '').replace(/\s+/g, ' ');

const NODE = only('ts', 'exchangeNativeCode(');
const PY = only('python', 'exchange_native_code(');
const LISTENER = only('gdscript', 'class_name OrangecheckSignIn');
const CALLER = only('gdscript', '_on_code_received');

const SAMPLES = [
    {
        name: 'Node',
        body: NODE,
        id: 'randomBytes(32)',
        spend: 'spendOnce(',
        keep: /sessions\.set\(id, \{([\s\S]*?)\}\);/,
        kept: ["rh: s.rh ?? ''", 'aud: String(s.aud)', 'iat: s.iat ?? 0'],
        revoke: 'await revokeToken(out.token);',
        ok: 'return { status: 200, session: id };',
        status: /revocations\s*\.status\(\{([^}]*)\}\)/,
    },
    {
        name: 'Python',
        body: PY,
        id: 'secrets.token_urlsafe(32)',
        spend: 'spend_once(',
        keep: /sessions\[session_id\] = GameSession\(([^)]*)\)/,
        kept: ['rh=s.rh', 'aud=AUDIENCE', 'iat=s.iat'],
        revoke: 'revoke_token(got.token)',
        ok: 'return 200, session_id',
        status: /revocations\.status\(([^)]*)\)/,
    },
];

describe.each(SAMPLES)('the $name sample', (s) => {
    it('starts a session under a random id, never the did', () => {
        expect(s.body).toContain(s.id);
        expect(s.body).toContain(s.ok);
        expect(s.body).not.toMatch(/session:\s*[^,}\n]*did|return 200, [^\n]*did_oc/);
    });

    it('keeps the token’s rh, aud and iat before the session goes out', () => {
        const kept = s.keep.exec(s.body);
        expect(kept).not.toBeNull();
        for (const k of s.kept) expect(kept![1]).toContain(k);
        expect(kept!.index).toBeLessThan(s.body.indexOf(s.ok));
    });

    it('ends the token right after the exchange, before answering', () => {
        const at = s.body.indexOf(s.revoke);
        expect(at).toBeGreaterThan(s.body.indexOf(s.spend));
        expect(at).toBeLessThan(s.body.indexOf(s.ok));
    });

    it('asks the list about the session with rh, aud and iat only', () => {
        const call = s.status.exec(s.body);
        expect(call).not.toBeNull();
        const names = [...call![1]!.matchAll(/\b(rh|aud|iat|jti|sub)\b/g)].map((m) => m[1]);
        expect([...new Set(names)].sort()).toEqual(['aud', 'iat', 'rh']);
    });

    it('takes the audience from config', () => {
        expect(s.body).toMatch(
            /^(?:const )?AUDIENCE = (?:process\.env\.OC_AUDIENCE \|\| |os\.environ\.get\("OC_AUDIENCE"\) or )/m
        );
    });
});

describe('the page', () => {
    it('names revokeToken and says the helper does not end the token', () => {
        expect(PROSE).toContain(
            "The helper doesn't end the token itself: the samples call `revokeToken` (`revoke_token`) right after the exchange."
        );
        expect(PROSE).toContain(
            '[if your own session replaces the token](/me/sdk#if-your-own-session-replaces-the-token)'
        );
    });

    it('says the versions that answer `audience`', () => {
        expect(PROSE).toContain(
            'Your server needs `@orangecheck/me-client` 0.63.0 (with `@orangecheck/auth-core`) or `orangecheck` 3.19.0.'
        );
    });

    it('says going live always needs a verified domain', () => {
        expect(PROSE).toContain('Going live always needs a verified domain');
        expect(PROSE).toContain(
            'Going live keeps it on, since a project goes live only with a verified domain.'
        );
        expect(PROSE).not.toMatch(/turns it off otherwise/i);
    });

    it('says the Python route sends its string under the names the game reads', () => {
        expect(PROSE).toContain(
            'Your route sends that string as JSON, under `session` with a 200 and under `back_url` with a 403: what the Godot half reads.'
        );
        expect(CALLER).toContain('fields.get("session", "")');
        expect(CALLER).toContain('fields.get("back_url", "")');
    });

    it('says the limit is your server’s address and leaves the code usable', () => {
        expect(PROSE).toContain("30 a minute from your server's address");
        expect(PROSE).toContain("The code isn't spent: send it again within its minute.");
    });

    it('opens the link only on this device: no QR code', () => {
        expect(LISTENER).not.toMatch(/QR/i);
        expect(LISTENER).toContain('Open it on this device');
    });

    it('answers each of the server’s replies in the game', () => {
        expect(CALLER).toMatch(/^\t\t200:\n\t\t\tsigned_in\.emit/m);
        expect(CALLER).toMatch(
            /^\t\t403:\n(?:\t\t\t.*\n)*?\t\t\tsign_in_failed\.emit\([^\n]*, back_url\)\n\t\t503:/m
        );
        expect(CALLER).toMatch(/^\t\t503:\n/m);
        expect(CALLER).toMatch(/^\t\t_:\n\t\t\t# 401/m);
        expect(CALLER).toContain('else 503');
    });

    it('keeps what connect returns as an int, so the script loads with warnings as errors', () => {
        expect(CALLER).toContain(
            '\tvar _connected: int = http.request_completed.connect(_on_answer)\n'
        );
        for (const body of [LISTENER, CALLER]) {
            expect(body).not.toMatch(/^\s*var \w+: (?!int\b)\w+ = [^\n]*\.connect\(/m);
        }
    });
});
