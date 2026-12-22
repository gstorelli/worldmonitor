import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THESIS_NODES } from '../src/config/thesis-model.ts';
import { PROTOCOL_V1_0 } from '../src/config/thesis-protocol.ts';
import { buildChains, expectedIntensityAt, type TriggerEvent } from '../src/services/thesis/risk-chain.ts';
import { findShakeMap, intensitiesAtNodes, type ShakeMapRecord } from '../src/services/thesis/shakemap.ts';
import {
  SHAKEMAP_RADIUS_KM,
  SHAKEMAP_REDIS_KEY,
  fetchNodeShakeMaps,
  gridUrlFromDetail,
  parseShakeMapGrid,
  sampleMmi,
} from '../scripts/_shakemap.mjs';
import { THESIS_NODES as SEED_NODES } from '../scripts/_thesis-nodes.mjs';
import { shapeShakeMap } from '../api/thesis/shakemap.js';

// Synthetic grid (not USGS data): MMI = lon + 2 * lat - 160, linear, so the
// bilinear value is known exactly. Rows run north to south as in ShakeMap 4.
const mmiAt = (lat: number, lon: number) => lon + 2 * lat - 160;
function gridXml({ lon0 = 120, lon1 = 123, lat0 = 26, lat1 = 23, step = 0.5, type = 'ACTUAL', drop = 0 } = {}): string {
  const rows: string[] = [];
  const nlon = Math.round((lon1 - lon0) / step) + 1;
  const nlat = Math.round((lat0 - lat1) / step) + 1;
  for (let j = 0; j < nlat; j++) {
    for (let i = 0; i < nlon; i++) {
      const lon = lon0 + i * step;
      const lat = lat0 - j * step;
      rows.push(`${lon.toFixed(4)} ${lat.toFixed(4)} 1.0 ${mmiAt(lat, lon).toFixed(4)}`);
    }
  }
  return `<?xml version="1.0"?>
<shakemap_grid event_id="ustest" shakemap_version="3" process_timestamp="2026-12-20T10:00:00" map_status="REVIEWED" shakemap_event_type="${type}">
<event event_id="ustest" magnitude="6.0" depth="10" lat="24" lon="121.6" />
<grid_specification lon_min="${lon0}" lat_min="${lat1}" lon_max="${lon1}" lat_max="${lat0}" nlon="${nlon}" nlat="${nlat}" />
<grid_field index="1" name="LON" units="dd" />
<grid_field index="2" name="LAT" units="dd" />
<grid_field index="3" name="PGA" units="%g" />
<grid_field index="4" name="MMI" units="intensity" />
<grid_data>
${rows.slice(drop).join('\n')}
</grid_data>
</shakemap_grid>`;
}

const T0 = Date.UTC(2026, 11, 20, 9);
const GRID_URL = 'https://earthquake.usgs.gov/product/shakemap/ustest/us/1/download/grid.xml';
const feature = (id: string, lat: number, lon: number, updated = 1) => ({
  id, properties: { time: T0, updated, mag: 6, url: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}` }, geometry: { coordinates: [lon, lat, 10] },
});

function fakeUsgs(features: unknown[], xml: string, { detailFails = false } = {}) {
  const calls: string[] = [];
  const fetchFn = async (url: string) => {
    calls.push(url);
    if (url.includes('producttype=shakemap')) return new Response(JSON.stringify({ features }));
    if (url === GRID_URL) return new Response(xml);
    if (detailFails) return new Response('', { status: 500 });
    return new Response(JSON.stringify({ properties: { products: { shakemap: [{ status: 'UPDATE', contents: { 'download/grid.xml': { url: GRID_URL } } }] } } }));
  };
  return { fetchFn, calls };
}

describe('ShakeMap grid', () => {
  it('interpolates MMI at a point and reads the provenance', () => {
    const grid = parseShakeMapGrid(gridXml());
    assert.equal(grid.version, '3');
    assert.equal(grid.mapStatus, 'REVIEWED');
    assert.equal(grid.processedAt, '2026-12-20T10:00:00.000Z', 'UTC even though USGS omits the zone');
    assert.ok(Math.abs(sampleMmi(grid, 24.78, 121.01)! - mmiAt(24.78, 121.01)) < 0.01);
    assert.equal(sampleMmi(grid, 26, 120), mmiAt(26, 120), 'corner of the map');
    assert.equal(sampleMmi(grid, 23, 123), mmiAt(23, 123), 'opposite corner');
  });

  it('gives no value outside the map', () => {
    const grid = parseShakeMapGrid(gridXml());
    assert.equal(sampleMmi(grid, 22.9, 121), null);
    assert.equal(sampleMmi(grid, 24, 119.5), null);
  });

  it('rejects a grid that does not match its own specification', () => {
    assert.throws(() => parseShakeMapGrid(gridXml({ drop: 1 })), /rows/);
    assert.throws(() => parseShakeMapGrid('<html>error</html>'), /specification/);
  });

  it('only follows grid URLs on the USGS host', () => {
    const detail = (url: string) => ({ properties: { products: { shakemap: [{ contents: { 'download/grid.xml': { url } } }] } } });
    assert.equal(gridUrlFromDetail(detail(GRID_URL)), GRID_URL);
    assert.equal(gridUrlFromDetail(detail('https://example.org/grid.xml')), null);
    assert.equal(gridUrlFromDetail({}), null);
  });
});

describe('ShakeMap seeder', () => {
  it('uses the protocol radius and the key read by the endpoint and the health check', () => {
    assert.equal(SHAKEMAP_RADIUS_KM, PROTOCOL_V1_0.radiusKm);
    for (const file of ['../api/thesis/shakemap.js', '../api/health.js']) {
      assert.ok(readFileSync(new URL(file, import.meta.url), 'utf8').includes(`'${SHAKEMAP_REDIS_KEY}'`), file);
    }
  });

  it('samples every node near the event, null when the map does not cover it', async () => {
    const { fetchFn, calls } = fakeUsgs([feature('ustest', 24, 121.6), feature('usfar', 0, 0)], gridXml());
    const out = await fetchNodeShakeMaps({ nodes: SEED_NODES, fetchFn, nowMs: T0 });
    assert.equal(out.catalogueCount, 2);
    assert.equal(out.events.length, 1, 'events far from every node are not downloaded');
    assert.equal(calls.length, 3);
    const nodes = new Map(out.events[0].nodes.map((n: { id: string; mmi: number | null }) => [n.id, n.mmi]));
    assert.ok(Math.abs((nodes.get('hsinchu') as number) - mmiAt(24.78, 121.01)) < 0.01);
    assert.equal(nodes.get('taiwan-strait'), null);
  });

  it('reuses an unchanged map and reads an updated one again', async () => {
    const first = await fetchNodeShakeMaps({ nodes: SEED_NODES, fetchFn: fakeUsgs([feature('ustest', 24, 121.6)], gridXml()).fetchFn, nowMs: T0 });
    const same = fakeUsgs([feature('ustest', 24, 121.6)], gridXml());
    const reused = await fetchNodeShakeMaps({ nodes: SEED_NODES, fetchFn: same.fetchFn, previous: first, nowMs: T0 });
    assert.equal(same.calls.length, 1);
    assert.deepEqual(reused.events, first.events);
    const changed = fakeUsgs([feature('ustest', 24, 121.6, 2)], gridXml());
    await fetchNodeShakeMaps({ nodes: SEED_NODES, fetchFn: changed.fetchFn, previous: first, nowMs: T0 });
    assert.equal(changed.calls.length, 3);
  });

  it('keeps an unreadable or scenario map without a value', async () => {
    for (const usgs of [fakeUsgs([feature('ustest', 24, 121.6)], '', { detailFails: true }), fakeUsgs([feature('ustest', 24, 121.6)], gridXml({ type: 'SCENARIO' }))]) {
      const out = await fetchNodeShakeMaps({ nodes: SEED_NODES, fetchFn: usgs.fetchFn, nowMs: T0 });
      assert.ok(out.events[0].error);
      assert.deepEqual(out.events[0].nodes, []);
    }
  });
});

describe('/api/thesis/shakemap status', () => {
  it('separates current, stale and missing data', () => {
    const value = { generatedAt: new Date(T0).toISOString(), events: [] };
    assert.equal(shapeShakeMap({ status: 'hit', value }, T0 + 3_600_000).status, 'ok');
    assert.equal(shapeShakeMap({ status: 'hit', value }, T0 + 4 * 3_600_000).status, 'stale');
    assert.equal(shapeShakeMap({ status: 'miss', value: null }, T0).status, 'unavailable');
    assert.equal(shapeShakeMap({ status: 'error', value: null }, T0).status, 'unavailable');
  });
});

describe('ShakeMap next to the expected intensity', () => {
  const event: TriggerEvent = {
    id: 'emsc-1', kind: 'earthquake', source: 'EMSC', title: 'Taiwan', lat: 24, lon: 121.6, time: T0, magnitude: 6, magnitudeType: 'mw', depthKm: 10,
  };
  const record = (over: Partial<ShakeMapRecord> = {}): ShakeMapRecord => ({
    usgsId: 'ustest', time: T0 + 2_000, lat: 24.1, lon: 121.7, mag: 6, url: null, version: '3', mapStatus: 'REVIEWED', processedAt: null,
    nodes: [{ id: 'hsinchu', mmi: 4.2 }, { id: 'taiwan-strait', mmi: null }], ...over,
  });

  it('pairs the catalogues by time and epicentre, and not when ambiguous', () => {
    assert.equal(findShakeMap(event, [record()])?.usgsId, 'ustest');
    assert.equal(findShakeMap(event, [record({ time: T0 + 31_000 })]), null);
    assert.equal(findShakeMap(event, [record({ lat: 26 })]), null);
    assert.equal(findShakeMap(event, [record(), record({ usgsId: 'usother' })]), null);
    assert.equal(findShakeMap({ ...event, id: 'usgs-usother' }, [record(), record({ usgsId: 'usother' })])?.usgsId, 'usother');
    assert.equal(findShakeMap({ ...event, kind: 'flood' }, [record()]), null);
  });

  it('gives both values per node, nearest first, without filling gaps', () => {
    const rows = intensitiesAtNodes(event, THESIS_NODES, record());
    assert.deepEqual([...rows].sort((a, b) => a.distanceKm - b.distanceKm), rows);
    assert.ok(rows.every((r) => r.distanceKm <= PROTOCOL_V1_0.radiusKm));
    const hsinchu = rows.find((r) => r.nodeId === 'hsinchu')!;
    assert.equal(hsinchu.expected, expectedIntensityAt(event, hsinchu.distanceKm));
    assert.equal(hsinchu.shakemap, 4.2);
    assert.ok(Math.abs(hsinchu.delta! - (4.2 - hsinchu.expected!)) < 1e-9);
    const strait = rows.find((r) => r.nodeId === 'taiwan-strait')!;
    assert.equal(strait.shakemap, null);
    assert.equal(strait.delta, null);
  });

  it('does not feed the node state', () => {
    const risk = readFileSync(new URL('../src/services/thesis/risk-chain.ts', import.meta.url), 'utf8');
    assert.equal(/shakemap/i.test(risk), false);
    assert.equal(buildChains(THESIS_NODES, [event], new Map()).length, THESIS_NODES.length);
  });
});
