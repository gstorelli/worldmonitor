#!/usr/bin/env node
// Recent EU legal acts touching the thesis goods or trade defence (antidumping,
// countervailing duties, tariffs, CN classification), from the Publications
// Office SPARQL endpoint. Feeds the Policy workspace "Monitor" tab via
// /api/policy/registry, and the legal clerk ("Proposte" tab) with OJ C notices and
// acts that cite the register. Runs every 6 hours in the `slow` cron tier.

import { readFileSync } from 'node:fs';
import { CHROME_UA, loadEnvFile, runSeed } from './_seed-utils.mjs';
import { ACTS_WINDOW_DAYS, EU_ACTS_KEY, SPARQL_ENDPOINT, actsFromBindings, buildActsQuery, buildNoticesQuery, clerkActs } from './_policy-eu-acts.mjs';

loadEnvFile(import.meta.url);

const CACHE_TTL = 3 * 24 * 60 * 60; // 3 days: survives a day of SPARQL outages at a 6h cadence

async function sparql(query, timeoutMs) {
  const res = await fetch(`${SPARQL_ENDPOINT}?${new URLSearchParams({ query })}`, {
    headers: { Accept: 'application/sparql-results+json', 'User-Agent': CHROME_UA },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`SPARQL HTTP ${res.status}`);
  return res.json();
}

function registerCelex() {
  const registry = JSON.parse(readFileSync(new URL('../data/policy-registry.json', import.meta.url), 'utf8'));
  return registry.entries.map((e) => e.celex).filter(Boolean);
}

async function fetchActs() {
  const since = new Date(Date.now() - ACTS_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 10);
  const json = await sparql(buildActsQuery(since), 90_000);
  const total = json?.results?.bindings?.length ?? 0;
  const acts = actsFromBindings(json);
  console.log(`  [EU_ACTS] ${total} acts since ${since}, ${acts.length} relevant`);
  // The notices are an extra: without them the acts are still published, and the
  // payload says so.
  let notices = null;
  try {
    notices = await sparql(buildNoticesQuery(since), 60_000);
  } catch (err) {
    console.warn(`  [EU_ACTS] OJ C notices not read: ${err.message}`);
  }
  const forClerk = clerkActs(json, notices, registerCelex());
  console.log(`  [EU_ACTS] ${notices ? notices.results?.bindings?.length ?? 0 : 'no'} OJ C notices, ${forClerk.length} more acts for the legal clerk`);
  return { windowDays: ACTS_WINDOW_DAYS, since, scanned: total, source: 'Publications Office SPARQL (CELLAR)', acts, clerkActs: forClerk, noticesRead: notices !== null };
}

function validate(data) {
  // Zero relevant acts in 30 days is possible; zero scanned acts means a broken query.
  return Array.isArray(data?.acts) && Number(data?.scanned) > 0;
}

export function declareRecords(data) {
  return Array.isArray(data?.acts) ? data.acts.length : 0;
}

runSeed('policy', 'eu-acts', EU_ACTS_KEY, fetchActs, {
  validateFn: validate,
  ttlSeconds: CACHE_TTL,
  sourceVersion: 'cellar-sparql-30d-v1',
  declareRecords,
  zeroIsValid: true,
  schemaVersion: 1,
  maxStaleMin: 1080, // 6h cadence (slow tier), 3 missed runs
  lockTtlMs: 180_000,
}).catch((err) => {
  const cause = err.cause ? ` (cause: ${err.cause.message || err.cause.code || err.cause})` : '';
  console.error('FATAL:', (err.message || err) + cause);
  process.exit(1);
});
