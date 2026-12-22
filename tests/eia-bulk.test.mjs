import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';

import { __testing__ } from '../api/health.js';
import {
  EIA_BULK_SERIES, POINTS_PER_SERIES, fetchBulkSeries, readBulkRows, rowsFromBulkRecord,
} from '../scripts/_eia-bulk.mjs';
import { CACHE_TTL } from '../scripts/seed-eia-bulk.mjs';
import { parseSeries } from '../scripts/seed-eia-petroleum.mjs';

const line = (id, data, units = 'Dollars per Barrel') => JSON.stringify({ series_id: id, name: 'x', units, data });

/** Single-entry deflated ZIP, as served by EIA; sizes and CRC are not read. */
function zip(text) {
  const name = Buffer.from('PET.txt');
  const header = Buffer.alloc(30);
  header.writeUInt32LE(0x04034b50, 0);
  header.writeUInt16LE(8, 8);
  header.writeUInt16LE(name.length, 26);
  return Buffer.concat([header, name, deflateRawSync(text), Buffer.from('central directory')]);
}

/** Serves the bytes in small chunks, so that headers and lines get split. */
function responseOf(bytes, size = 7) {
  let at = 0;
  return new Response(new ReadableStream({
    pull(controller) {
      if (at >= bytes.length) return controller.close();
      controller.enqueue(new Uint8Array(bytes.subarray(at, at += size)));
    },
  }));
}

test('extracts the wanted series from a bulk ZIP, whatever the chunking', async () => {
  const wanted = EIA_BULK_SERIES.PET.map((id, i) => line(id, [['20261211', 80 + i], ['20261204', 79]]));
  const body = [line('PET.OTHER.W', [['20261211', 1]]), ...wanted].join('\n');
  const series = await fetchBulkSeries('PET', { fetchFn: async () => responseOf(zip(body)) });
  assert.deepEqual(Object.keys(series).sort(), [...EIA_BULK_SERIES.PET].sort());
  assert.deepEqual(series['PET.RWTC.W'][0], { period: '2026-12-11', value: 80, units: 'Dollars per Barrel' });
});

test('a missing series, a refusal or a non-ZIP body fails the run', async () => {
  const partial = zip(line('PET.RWTC.W', [['20261211', 80]]));
  await assert.rejects(fetchBulkSeries('PET', { fetchFn: async () => responseOf(partial) }), /missing PET\.RBRTE\.W/);
  await assert.rejects(fetchBulkSeries('PET', { fetchFn: async () => new Response('no', { status: 403 }) }), /403/);
  await assert.rejects(
    fetchBulkSeries('PET', { fetchFn: async () => new Response('<html>'.padEnd(64, 'x')) }),
    /not a deflated ZIP/,
  );
});

test('rows are newest first, capped, and skip withheld values', () => {
  const data = Array.from({ length: 20 }, (_, i) => [`202611${String(i + 10)}`, i]);
  const rows = rowsFromBulkRecord({ units: 'u', data: [['20261211', null], ...data] });
  assert.equal(rows.length, POINTS_PER_SERIES);
  assert.equal(rows[0].period, '2026-11-29');
});

test('snapshot rows feed the existing petroleum parser', async () => {
  const rows = [{ period: '2026-12-11', value: 82.89, units: 'u' }, { period: '2026-12-04', value: 80, units: 'u' }];
  const readSnapshot = async () => ({ series: { 'PET.RWTC.W': rows } });
  const parsed = parseSeries({ response: { data: await readBulkRows('PET.RWTC.W', { readSnapshot }) } });
  assert.equal(parsed.current, 82.89);
  assert.equal(parsed.previous, 80);
  assert.equal(await readBulkRows('PET.RBRTE.W'), null);
});

test('the snapshot outlives its health budget, which outlives the cadence', () => {
  const budget = __testing__.SEED_META.eiaBulk.maxStaleMin;
  assert.ok(budget > 360 && CACHE_TTL > budget * 60);
  const cron = readFileSync(new URL('../scripts/seed-cron.sh', import.meta.url), 'utf8');
  assert.ok(cron.indexOf('run seed-eia-bulk.mjs') < cron.indexOf('run seed-eia-petroleum.mjs'));
});
