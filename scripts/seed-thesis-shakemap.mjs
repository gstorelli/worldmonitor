#!/usr/bin/env node
// USGS ShakeMap intensity at the critical nodes (last 30 days, M>=4.5), written
// to Redis for /api/thesis/shakemap and shown next to the expected intensity in
// the Trigger monitor. Runs hourly in the `thesis` tier of scripts/seed-cron.sh.

import { loadEnvFile, readSeedSnapshot, runSeed } from './_seed-utils.mjs';
import { SHAKEMAP_REDIS_KEY, fetchNodeShakeMaps } from './_shakemap.mjs';
import { THESIS_NODES } from './_thesis-nodes.mjs';

loadEnvFile(import.meta.url);

// 24h: after missed runs the endpoint still serves the last maps, marked stale.
const CACHE_TTL = 24 * 60 * 60;

async function fetchShakeMaps() {
  const previous = await readSeedSnapshot(SHAKEMAP_REDIS_KEY);
  const payload = await fetchNodeShakeMaps({ nodes: THESIS_NODES, previous });
  const failed = payload.events.filter((e) => e.error);
  console.log(`  [THESIS_SHAKEMAP] ${payload.catalogueCount} ShakeMaps worldwide, ${payload.events.length} near a node, ${failed.length} not read`);
  for (const e of failed) console.warn(`  [THESIS_SHAKEMAP] ${e.usgsId}: ${e.error}`);
  return payload;
}

// Counts the worldwide listing: no ShakeMap near a node is a normal state, an
// empty 30-day world listing is not.
export function declareRecords(data) {
  return data?.catalogueCount ?? 0;
}

runSeed('thesis', 'shakemap', SHAKEMAP_REDIS_KEY, fetchShakeMaps, {
  validateFn: (data) => Array.isArray(data?.events) && data.catalogueCount >= 1,
  ttlSeconds: CACHE_TTL,
  sourceVersion: 'usgs-shakemap-grid-30d-m4.5-v1',
  declareRecords,
  schemaVersion: 1,
  maxStaleMin: 90, // hourly VPS cron (api/health.js)
}).catch((err) => {
  const cause = err.cause ? ` (cause: ${err.cause.message || err.cause.code || err.cause})` : '';
  console.error('FATAL:', (err.message || err) + cause);
  process.exit(1);
});
