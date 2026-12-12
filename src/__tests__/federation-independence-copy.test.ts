import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// The signed record names jurisdictions, and one country can hold several, so no page claims countries.
const read = (p: string) =>
    readFileSync(join(process.cwd(), 'src/pages', p), 'utf8')
        .split(/\s+/)
        .join(' ');

describe('the independence check says what its signed record says', () => {
    it('federation check 8 claims places with their own laws, not countries', () => {
        const page = read('me/federation.mdx');
        expect(page).toContain('separate legal entities in 3 or more places with their own laws');
        expect(page).toContain('Separate legal entities and places with their own laws (8)');
        expect(page).not.toMatch(/\bcountries\b/i);
    });

    it.each(['me/custody.mdx', 'me/balance-statement.mdx', 'charter.mdx'])(
        '%s claims no countries',
        (f) => {
            expect(read(f)).not.toMatch(/\bcountries\b/i);
        }
    );
});
