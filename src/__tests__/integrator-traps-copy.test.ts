import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Traps integrators hit: a wrapper that disables the button mid-click, and keeping a token the exchange should end.
const read = (p: string) =>
    readFileSync(join(process.cwd(), 'src/pages', p), 'utf8')
        .split(/\s+/)
        .join(' ');

describe('the docs warn against disabling the sign-in button during its click', () => {
    it('the button page names the capture-phase trap and where a loading state belongs', () => {
        const page = read('integration/sign-in-button.mdx');
        const section = page.slice(
            page.indexOf('## While it works'),
            page.indexOf("## When it doesn't sign in")
        );
        expect(section).toContain('That includes a `disabled` set during the click itself.');
        expect(section).toContain(
            'A wrapper that disables the button or swaps it out from `onClickCapture`, or disables or covers it from `pointerdown`, acts before the click reaches it'
        );
        // A cover added from onClickCapture lets the window open, so the page claims no drop for it.
        expect(section).not.toContain('handler disables or covers the button');
        expect(section).toContain('no window opens, and nothing is logged');
        expect(section).toMatch(
            /start it from `onOutcome`, from `onSignedIn`, or from a wrapper's bubbling `onClick`/
        );
    });

    it('the quickstart says it next to the button and links the section', () => {
        const page = read('me/quickstart.mdx');
        const at = page.indexOf('The button keeps your class and adds the orangecheck mark.');
        expect(at).toBeGreaterThan(-1);
        const after = page.slice(at, at + 400);
        expect(after).toContain(
            'A wrapper that disables it, swaps it out or covers it as the click starts can drop the click'
        );
        expect(after).not.toContain('the click is dropped');
        expect(after).toContain('(/integration/sign-in-button#while-it-works)');
    });

    it('the quickstart tells a site whose own session replaces the token that it keeps none', () => {
        const page = read('me/quickstart.mdx');
        const at = page.indexOf(
            "This step's cookie and its sign-out are for a site whose session is the token."
        );
        expect(at).toBeGreaterThan(-1);
        const para = page.slice(at, page.indexOf('`@orangecheck/auth-client` is for', at));
        expect(para).toContain('your server keeps no token');
        expect(para).toContain('sign-out ends only your own session');
        expect(para).toContain(
            'the list reaches that session through the `rh`, `aud` and `iat` it keeps'
        );
        expect(para).toContain('(/me/sdk#if-your-own-session-replaces-the-token)');
    });
});
