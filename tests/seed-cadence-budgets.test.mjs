// Fork cadence guard: the VPS cron (scripts/seed-cron.sh) runs seeders far less
// often than the upstream Railway crons their TTLs and health budgets were
// written for. Correlation cards expired after 20 min but were rebuilt hourly,
// so /api/health went EMPTY (crit) for most of every hour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { __testing__ } from '../api/health.js';
import { CACHE_TTL, INPUT_POLICIES } from '../scripts/seed-correlation.mjs';
import { SOURCE_MAX_AGE_MIN } from '../scripts/seed-cross-source-signals.mjs';

const { SEED_META } = __testing__;
const cron = readFileSync(new URL('../scripts/seed-cron.sh', import.meta.url), 'utf8');

// Tier cadence in minutes, as documented in the header of seed-cron.sh.
const TIER_MINUTES = { quotes: 20, intel: 60, signals: 60, thesis: 60 };

function tierRuns(tier) {
  const body = cron.match(new RegExp(`^  ${tier}\\)\\n([\\s\\S]*?)^    ;;`, 'm'))?.[1];
  assert.ok(body, `tier ${tier} not found in seed-cron.sh`);
  return [...body.matchAll(/^\s*run (\S+)/gm)].map((m) => m[1]);
}

/** Shortest documented cadence among the tiers that launch the seeder. */
function cadenceMinutes(script) {
  const cadences = Object.entries(TIER_MINUTES)
    .filter(([tier]) => tierRuns(tier).some((filter) => script.includes(filter)))
    .map(([, minutes]) => minutes);
  assert.ok(cadences.length > 0, `${script} is in no frequent tier`);
  return Math.min(...cadences);
}

for (const [check, script] of [
  ['correlationCards', 'seed-correlation.mjs'],
  ['crossSourceSignals', 'seed-cross-source-signals.mjs'],
  ['gdeltIntel', 'seed-gdelt-intel.mjs'],
  ['newsInsights', 'seed-insights.mjs'],
  ['earthquakes', 'seed-earthquakes.mjs'],
  ['portwatchDisruptions', 'seed-portwatch-disruptions.mjs'],
]) {
  test(`${check}: the health budget is longer than the cron cadence`, () => {
    const cadence = cadenceMinutes(script);
    assert.ok(
      SEED_META[check].maxStaleMin > cadence,
      `${check}: budget ${SEED_META[check].maxStaleMin}min, cadence ${cadence}min`,
    );
  });
}

test('correlation cards outlive their health budget and several cron ticks', () => {
  assert.ok(CACHE_TTL > SEED_META.correlationCards.maxStaleMin * 60);
  assert.ok(CACHE_TTL >= 3 * cadenceMinutes('seed-correlation.mjs') * 60);
});

test('derived seeders accept hourly inputs for as long as health does', () => {
  const policy = (key) => INPUT_POLICIES.find((p) => p.key === key).maxAgeMin;
  assert.equal(policy('seismology:earthquakes:v1'), SEED_META.earthquakes.maxStaleMin);
  assert.equal(policy('news:insights:v1'), SEED_META.newsInsights.maxStaleMin);
  assert.equal(SOURCE_MAX_AGE_MIN['seismology:earthquakes:v1'], SEED_META.earthquakes.maxStaleMin);
});
