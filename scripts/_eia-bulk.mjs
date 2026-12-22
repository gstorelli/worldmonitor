// EIA weekly series from the public bulk files (no API key).
//
// api.eia.gov refuses the VPS seeders with HTTP 403 since 18/12/2026 although the
// key is valid. The bulk files carry the same series, are regenerated twice a
// day and need no key. seed-eia-bulk.mjs downloads them and stores only the
// series below; the EIA seeders read that snapshot and use the API for whatever
// it lacks.
import { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createInflateRaw } from 'node:zlib';

import { EIA_HEADERS, describeEiaRefusal } from './_eia-http.mjs';
import { readSeedSnapshot } from './_seed-utils.mjs';

export const EIA_BULK_KEY = 'energy:eia-bulk:v1';
const BULK_BASE_URL = 'https://www.eia.gov/opendata/bulk/';
export const POINTS_PER_SERIES = 10; // consumers show 8 weeks and need one more for the change

export const EIA_BULK_SERIES = Object.freeze({
  PET: Object.freeze([
    'PET.RWTC.W', 'PET.RBRTE.W', 'PET.WCRFPUS2.W', 'PET.WCESTUS1.W', 'PET.WCRSTUS1.W',
    'PET.WCSSTUS1.W', 'PET.WCRRIUS2.W',
    'PET.EMM_EPMR_PTE_NUS_DPG.W', 'PET.EMD_EPD2DXL0_PTE_NUS_DPG.W',
  ]),
  NG: Object.freeze(['NG.NW2_EPG0_SWO_R48_BCF.W']),
});

/** One bulk line -> rows shaped like the API's (`period` ISO, newest first). */
export function rowsFromBulkRecord(record) {
  const rows = (Array.isArray(record?.data) ? record.data : [])
    .filter(([day, value]) => /^\d{8}$/.test(String(day)) && value != null && Number.isFinite(Number(value)))
    .map(([day, value]) => ({
      period: String(day).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'),
      value: Number(value),
      units: String(record.units ?? ''),
    }));
  return rows.sort((a, b) => b.period.localeCompare(a.period)).slice(0, POINTS_PER_SERIES);
}

/** Collects the wanted series from the newline-delimited JSON of a bulk file. */
export function createSeriesCollector(seriesIds) {
  const wanted = new Set(seriesIds);
  const series = {};
  const decoder = new TextDecoder();
  let tail = '';
  const readLine = (line) => {
    const id = /^\s*\{"series_id":\s*"([^"]+)"/.exec(line)?.[1];
    if (!id || !wanted.has(id)) return;
    const rows = rowsFromBulkRecord(JSON.parse(line));
    if (rows.length > 0) series[id] = rows;
  };
  const sink = new Writable({
    write(chunk, _enc, done) {
      try {
        const lines = (tail + decoder.decode(chunk, { stream: true })).split('\n');
        tail = lines.pop();
        for (const line of lines) readLine(line);
        done();
      } catch (err) { done(err); }
    },
    final(done) {
      try { readLine(tail + decoder.decode()); done(); } catch (err) { done(err); }
    },
  });
  return { sink, series };
}

/** Raw deflate bytes of the single entry of a bulk ZIP, header stripped. */
export async function* zipEntryBytes(source) {
  let head = Buffer.alloc(0);
  let started = false;
  for await (const chunk of source) {
    if (started) { yield chunk; continue; }
    head = Buffer.concat([head, chunk]);
    if (head.length < 30) continue;
    if (head.readUInt32LE(0) !== 0x04034b50 || head.readUInt16LE(8) !== 8) {
      throw new Error('EIA bulk: not a deflated ZIP entry');
    }
    const start = 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
    if (head.length < start) continue;
    started = true;
    if (head.length > start) yield head.subarray(start);
  }
  if (!started) throw new Error('EIA bulk: truncated ZIP');
}

export async function fetchBulkSeries(dataset, { fetchFn = globalThis.fetch, timeoutMs = 150_000 } = {}) {
  const resp = await fetchFn(`${BULK_BASE_URL}${dataset}.zip`, {
    headers: { ...EIA_HEADERS, Accept: '*/*' },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!resp.ok) throw new Error(`EIA bulk ${dataset}: ${await describeEiaRefusal(resp)}`);
  const { sink, series } = createSeriesCollector(EIA_BULK_SERIES[dataset]);
  // Streamed: PET is ~370 MB uncompressed, seeder containers are capped at 1 GB.
  await pipeline(zipEntryBytes(Readable.fromWeb(resp.body)), createInflateRaw(), sink);
  const missing = EIA_BULK_SERIES[dataset].filter((id) => !series[id]);
  if (missing.length > 0) throw new Error(`EIA bulk ${dataset}: missing ${missing.join(', ')}`);
  return series;
}

let snapshotPromise;

/** Rows of a series from the stored bulk snapshot, or null. */
export async function readBulkRows(seriesId, { readSnapshot = readSeedSnapshot } = {}) {
  snapshotPromise ??= Promise.resolve(readSnapshot(EIA_BULK_KEY)).catch(() => null);
  const rows = (await snapshotPromise)?.series?.[seriesId];
  return Array.isArray(rows) && rows.length > 0 ? rows : null;
}
