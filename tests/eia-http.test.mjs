import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { EIA_HEADERS, describeEiaRefusal } from '../scripts/_eia-http.mjs';

test('a rejected key and a refused client read differently in the log', async () => {
  const key = new Response('{"error":{"code":"API_KEY_INVALID","message":"x"}}', { status: 403 });
  assert.equal(await describeEiaRefusal(key), 'HTTP 403 API_KEY_INVALID');
  const edge = new Response('<HTML><TITLE>Access Denied</TITLE> http://api-a.eia.gov/?api_key=SECRET</HTML>', { status: 403 });
  const reason = await describeEiaRefusal(edge);
  assert.match(reason, /refused by the EIA edge/);
  assert.doesNotMatch(reason, /SECRET/);
  assert.equal(await describeEiaRefusal(new Response('', { status: 502 })), 'HTTP 502');
});

test('every scheduled EIA seeder identifies itself honestly', () => {
  assert.doesNotMatch(EIA_HEADERS['User-Agent'], /Mozilla|Chrome/);
  for (const name of ['seed-eia-petroleum', 'seed-economy', 'seed-fuel-prices']) {
    assert.match(readFileSync(new URL(`../scripts/${name}.mjs`, import.meta.url), 'utf8'), /headers: EIA_HEADERS/, name);
  }
});
