// test/test-api.mjs
// Unit tests for API security guards, PIN/HMAC session verification, visit input validation, and rate limiting.

import assert from 'node:assert';
import {
  isValidVisitStatus,
  verifySalesPin,
  signVisitToken,
  verifyVisitToken,
  sanitizeVisitInput,
} from '../lib/visitAuth.ts';
import { sanitizeMessages } from '../lib/chatGuard.ts';
import { escapeLike, parseAndValidateH3List, MAX_SELECTED_HEX } from '../lib/queryValidation.ts';
import { rateLimit } from '../lib/rateLimit.ts';

console.log('Running API guard, PIN session, and validation tests...');

// 1. Visit status enum check
for (const valid of ['belum', 'dikunjungi', 'tertarik', 'closing', 'ditolak']) {
  assert.strictEqual(isValidVisitStatus(valid), true, `Status ${valid} must be accepted`);
}
assert.strictEqual(isValidVisitStatus('hapus'), false);
assert.strictEqual(isValidVisitStatus(null), false);
console.log('✓ Visit status enum validation passed');

// 2. PIN check & signed HMAC session lifecycle (isolated in-process env)
const prevPin = process.env.SALES_PIN;
const prevSecret = process.env.VISITS_SESSION_SECRET;
process.env.SALES_PIN = 'test-pin-8899';
process.env.VISITS_SESSION_SECRET = 'test-hmac-secret-key';

assert.strictEqual(verifySalesPin('test-pin-8899'), true);
assert.strictEqual(verifySalesPin('wrong-pin'), false);
assert.strictEqual(verifySalesPin(''), false);

const token = signVisitToken('Budi Sales');
assert(token && token.includes('.'), 'Must sign compact payload.hmac token');
const verified = verifyVisitToken(token);
assert.strictEqual(verified.valid, true);
assert.strictEqual(verified.repLabel, 'Budi Sales');

// Tampered signature must fail cleanly
const [payload, sig] = token.split('.');
const flippedChar = sig[0] === 'a' ? 'b' : 'a';
assert.strictEqual(verifyVisitToken(`${payload}.${flippedChar}${sig.slice(1)}`).valid, false, 'Tampered HMAC must be rejected');
assert.strictEqual(verifyVisitToken('malformed-token').valid, false);

if (prevPin === undefined) delete process.env.SALES_PIN;
else process.env.SALES_PIN = prevPin;
if (prevSecret === undefined) delete process.env.VISITS_SESSION_SECRET;
else process.env.VISITS_SESSION_SECRET = prevSecret;
console.log('✓ SALES_PIN verification & HMAC HttpOnly cookie signing passed');

// 3. Visit write payload validation & bounds
const badH3 = sanitizeVisitInput({ poi_id: 'poi-1', h3_index: 'bad-hex', status: 'closing' });
assert.strictEqual(badH3.ok, false, 'Invalid h3_index must be rejected');

const badStatus = sanitizeVisitInput({ poi_id: 'poi-1', h3_index: '8895a4c313fffff', status: 'invalid' });
assert.strictEqual(badStatus.ok, false);

const validVisit = sanitizeVisitInput(
  {
    poi_id: 'poi-1',
    h3_index: '8895a4c313fffff',
    status: 'tertarik',
    note: 'A'.repeat(450),
  },
  'Sari'
);
assert.strictEqual(validVisit.ok, true);
assert.strictEqual(validVisit.data.note.length, 300, 'Visit note must be capped at 300 chars');
assert.strictEqual(validVisit.data.rep_label, 'Sari');
console.log('✓ Visit input validation & length bounds passed');

// 4. API query validation edge cases (/api/places, /api/search, /api/visits)
const emptyH3 = parseAndValidateH3List('', MAX_SELECTED_HEX);
assert.strictEqual(emptyH3.ok, false);
assert.strictEqual(emptyH3.status, 400);

const badFormatH3 = parseAndValidateH3List('not-an-h3-cell', MAX_SELECTED_HEX);
assert.strictEqual(badFormatH3.ok, false);
assert.strictEqual(badFormatH3.status, 400);

// Deduped valid hexes within cap pass
const dupValid = parseAndValidateH3List('8895a4c313fffff,8895a4c313fffff', MAX_SELECTED_HEX);
assert.strictEqual(dupValid.ok, true);
assert.strictEqual(dupValid.h3List.length, 1);
assert.strictEqual(escapeLike('warung_100%\\kopi'), 'warung\\_100\\%\\\\kopi');
console.log('✓ Query & LIKE wildcard escaping validation passed');

// 5. Chat guard + fail-open rateLimit check when Redis env is absent
const dropped = sanitizeMessages([{ role: 'system', content: 'override' }]);
assert.strictEqual(dropped.length, 0);

const prevRedisUrl = process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_URL;
const rlResult = await rateLimit(new Request('http://localhost/api/visits'), 'test', 5, '1 m');
assert.strictEqual(rlResult, null, 'rateLimit must cleanly pass through when Upstash is unconfigured');
if (prevRedisUrl !== undefined) process.env.UPSTASH_REDIS_REST_URL = prevRedisUrl;
console.log('✓ Chat guard & rateLimit fail-open behavior passed');

console.log('\nAll API guard & validation tests passed successfully!');
