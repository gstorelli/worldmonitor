// USGS ShakeMap intensity at the critical nodes, written hourly to Redis by
// scripts/seed-thesis-shakemap.mjs. Redis only: reading the grids takes too long
// for a request. `status` tells the client what it is looking at: `ok`, `stale`
// (last good maps, seeder late) or `unavailable` (no data, never an empty success).
import { jsonResponse } from '../_json-response.js';
import { readJsonFromUpstashWithStatus } from '../_upstash-json.js';

export const config = { runtime: 'edge' };

const SHAKEMAP_REDIS_KEY = 'thesis:shakemap:v1';
// The seeder runs hourly: older than this means the cron missed two runs.
const MAX_AGE_MS = 3 * 60 * 60_000;

export function shapeShakeMap(stored, now) {
  const value = stored.status === 'hit' ? stored.value : null;
  const at = Date.parse(value?.generatedAt || '');
  if (!Array.isArray(value?.events) || !Number.isFinite(at)) return { status: 'unavailable', generatedAt: null, events: [] };
  return { ...value, status: now - at <= MAX_AGE_MS ? 'ok' : 'stale' };
}

export default async function handler() {
  const payload = shapeShakeMap(await readJsonFromUpstashWithStatus(SHAKEMAP_REDIS_KEY), Date.now());
  return jsonResponse(payload, 200, { 'Cache-Control': payload.status === 'ok' ? 'public, max-age=300' : 'no-store' });
}
