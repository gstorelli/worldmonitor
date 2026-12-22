#!/usr/bin/env node
// EIA weekly series from the public bulk files, every 6 h (context tier of
// scripts/seed-cron.sh). See _eia-bulk.mjs for why the API is not enough.
import { loadEnvFile, runSeed } from './_seed-utils.mjs';
import { EIA_BULK_KEY, EIA_BULK_SERIES, fetchBulkSeries } from './_eia-bulk.mjs';

loadEnvFile(import.meta.url);

// 3 days: outlives the 18 h health budget, then expires so that a dead feed
// cannot keep dressing old prices as fresh.
export const CACHE_TTL = 3 * 24 * 60 * 60;
const EXPECTED = Object.values(EIA_BULK_SERIES).flat().length;

async function fetchAll() {
  const series = {};
  for (const dataset of Object.keys(EIA_BULK_SERIES)) {
    Object.assign(series, await fetchBulkSeries(dataset));
  }
  for (const [id, rows] of Object.entries(series)) console.log(`  ${id}: ${rows[0].period} = ${rows[0].value} ${rows[0].units}`);
  return { series };
}

export function declareRecords(data) {
  return Object.keys(data?.series ?? {}).length;
}

if (process.argv[1]?.endsWith('seed-eia-bulk.mjs')) {
  runSeed('energy', 'eia-bulk', EIA_BULK_KEY, fetchAll, {
    validateFn: (data) => declareRecords(data) === EXPECTED,
    ttlSeconds: CACHE_TTL,
    sourceVersion: 'eia-bulk-v1',
    declareRecords,
    schemaVersion: 1,
    maxStaleMin: 1080, // 6h cadence, 3 missed runs
    lockTtlMs: 420_000,
  }).catch((err) => {
    const cause = err.cause ? ` (cause: ${err.cause.message || err.cause.code || err.cause})` : '';
    console.error('FATAL:', (err.message || err) + cause);
    process.exit(1);
  });
}
