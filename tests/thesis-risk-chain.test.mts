import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  buildChains,
  buildNodeChain,
  expectedIntensityAllen2012,
  gdacsAlertFromTitle,
  haversineKm,
  isMomentMagnitude,
  matchEventsToNode,
  naturalEventsToTriggers,
  quakesToTriggers,
  type TriggerEvent,
} from '../src/services/thesis/risk-chain.ts';
import { NICKEL_COMPANION_HS, STRATEGIC_GOODS, THESIS_NODES, TRIGGER_WORKING_RULES, nodeIntensityThreshold } from '../src/config/thesis-model.ts';
import { NODE_HAZARDS } from '../src/config/node-hazards.ts';
import { emscQueryUrl, fetchSeismicTriggers, parseEmsc, parseUsgs, usgsQueryUrl } from '../api/thesis/_catalogue.js';

const node = (id: string) => {
  const n = THESIS_NODES.find((x) => x.id === id);
  assert.ok(n, `node ${id} must exist`);
  return n;
};

const quake = (over: Partial<TriggerEvent>): TriggerEvent => ({
  id: 'q', kind: 'earthquake', source: 'EMSC', title: 't', lat: 0, lon: 0, time: 1, magnitude: 5, ...over,
});

describe('thesis registry', () => {
  it('covers the twelve nodes of the perimeter, Bab el-Mandeb as its own node', () => {
    assert.equal(THESIS_NODES.length, NODE_HAZARDS.length);
    assert.equal(THESIS_NODES.length, 12);
    assert.equal(node('bab-el-mandeb').chokepointId, 'bab_el_mandeb');
    assert.notEqual(node('bab-el-mandeb').chokepointId, node('suez').chokepointId);
  });

  it('maps every strait to a chokepoint and every production area to a strategic good', () => {
    for (const n of THESIS_NODES) {
      if (n.kind === 'strait') assert.ok(n.chokepointId, `${n.id} needs a chokepoint id`);
      else assert.ok(n.goods.length > 0, `${n.id} needs at least one HS heading`);
      for (const hs of n.goods) {
        assert.ok(
          STRATEGIC_GOODS.some((g) => g.hs === hs) || (NICKEL_COMPANION_HS as readonly string[]).includes(hs),
          `HS ${hs} must be a strategic good or companion code`,
        );
      }
    }
  });

  it('keeps the eight strategic goods and only sourced facts marked verified', () => {
    assert.deepEqual(STRATEGIC_GOODS.map((g) => g.hs), ['8542', '7403', '7502', '7601', '2709', '2711', '1001', '3105']);
    for (const g of STRATEGIC_GOODS) {
      for (const f of [...g.criticality, ...g.supply, ...g.modulators]) {
        if (f.status === 'verified') assert.ok(f.source, `${g.hs}: a verified fact needs a source (${f.text.en})`);
      }
    }
    assert.deepEqual(STRATEGIC_GOODS.filter((g) => g.pilot).map((g) => g.hs), ['1001', '3105']);
  });
});

describe('trigger matching and gate rule', () => {
  it('computes great-circle distances', () => {
    assert.ok(Math.abs(haversineKm(0, 0, 0, 1) - 111.19) < 0.1);
    assert.equal(haversineKm(10, 10, 10, 10), 0);
  });

  it('matches only events inside the working radius', () => {
    const tainan = node('tainan');
    const near = quake({ id: 'near', lat: tainan.lat + 1, lon: tainan.lon }); // ~111 km
    const far = quake({ id: 'far', lat: tainan.lat + 4, lon: tainan.lon }); // ~445 km
    assert.deepEqual(matchEventsToNode(tainan, [near, far]).map((m) => m.event.id), ['near']);
  });

  it('gives no induced risk without a trigger', () => {
    const chain = buildNodeChain(node('suez'), [], null);
    assert.equal(chain.state, 'none');
    assert.deepEqual(chain.reasons, ['no-trigger']);
  });

  it('keeps minor triggers at monitor and escalates significant ones to assess', () => {
    const hs = node('hsinchu');
    const minor = quake({ lat: hs.lat + 1, lon: hs.lon, magnitude: 5.5, depthKm: 15 }); // ~111 km: weak shaking
    const major = quake({ id: 'big', lat: hs.lat + 0.5, lon: hs.lon, magnitude: 6.5, depthKm: 15 }); // ~56 km
    assert.equal(buildNodeChain(hs, [minor], null).state, 'monitor');
    const chain = buildNodeChain(hs, [minor, major], null);
    assert.equal(chain.state, 'assess');
    assert.equal(chain.matches[0].event.id, 'big');
  });

  it('reproduces the intensity equation of the analysis scripts (Allen et al. 2012, Rhyp form)', () => {
    // reference values from research/hazard-stats/hazard_lib.py
    assert.ok(Math.abs(expectedIntensityAllen2012(7.0, 50) - 6.5369) < 1e-3);
    assert.ok(Math.abs(expectedIntensityAllen2012(6.0, 20) - 6.4047) < 1e-3);
  });

  it('uses a lower intensity threshold for chip fabs than for straits', () => {
    assert.equal(nodeIntensityThreshold(node('hsinchu')), TRIGGER_WORKING_RULES.intensityThreshold.chips);
    assert.equal(nodeIntensityThreshold(node('suez')), TRIGGER_WORKING_RULES.intensityThreshold.default);
    assert.ok(TRIGGER_WORKING_RULES.intensityThreshold.chips < TRIGGER_WORKING_RULES.intensityThreshold.default);
  });

  it('flags Hualien 2024 for the chip parks through expected intensity, not magnitude alone', () => {
    const hualien = quake({ id: 'hualien', lat: 23.819, lon: 121.562, depthKm: 34.8, magnitude: 7.4 });
    const [m] = matchEventsToNode(node('hsinchu'), [hualien]);
    assert.ok(m.expectedIntensity !== undefined && Math.abs(m.expectedIntensity - 5.93) < 0.02);
    assert.equal(buildNodeChain(node('hsinchu'), [hualien], null).state, 'assess');
    assert.equal(buildNodeChain(node('tainan'), [hualien], null).state, 'assess');
  });

  it('does not escalate a deep earthquake that the old radius rule counted (Spain 1954)', () => {
    const deep = quake({ id: 'deep', lat: 36.95, lon: -3.6, depthKm: 626, magnitude: 7.8 });
    const [m] = matchEventsToNode(node('gibraltar'), [deep]);
    assert.ok(m.distanceKm < TRIGGER_WORKING_RULES.radiusKm);
    assert.ok(m.expectedIntensity !== undefined && m.expectedIntensity < 5);
    assert.equal(buildNodeChain(node('gibraltar'), [deep], null).state, 'monitor');
  });

  it('requires moment magnitude (Mw/mww/mwb) to escalate to assess (#143)', () => {
    const hs = node('hsinchu');
    assert.equal(isMomentMagnitude('Mw'), true);
    assert.equal(isMomentMagnitude('mww'), true);
    assert.equal(isMomentMagnitude('mb'), false);
    assert.equal(isMomentMagnitude('ML'), false);
    assert.equal(isMomentMagnitude(undefined), true);

    const mbQuake = quake({ id: 'mb1', lat: hs.lat + 0.1, lon: hs.lon, depthKm: 10, magnitude: 6.2, magnitudeType: 'mb' });
    const [mMb] = matchEventsToNode(hs, [mbQuake]);
    assert.ok((mMb?.expectedIntensity ?? 0) >= TRIGGER_WORKING_RULES.intensityThreshold.chips);
    assert.equal(mMb?.significant, false);
    assert.equal(buildNodeChain(hs, [mbQuake], null).state, 'monitor');

    const mwQuake = quake({ id: 'mw1', lat: hs.lat + 0.1, lon: hs.lon, depthKm: 10, magnitude: 6.2, magnitudeType: 'mww' });
    assert.equal(buildNodeChain(hs, [mwQuake], null).state, 'assess');
  });

  it('treats GDACS orange/red alerts as significant non-seismic triggers', () => {
    const bm = node('bab-el-mandeb');
    const events = naturalEventsToTriggers([
      { id: 'v1', title: '\u{1F7E0} Volcano X', category: 'volcanoes', lat: bm.lat, lon: bm.lon + 0.5, date: new Date(5) },
      { id: 'e1', title: 'quake', category: 'earthquakes', lat: bm.lat, lon: bm.lon, date: new Date(5) },
    ]);
    assert.equal(events.length, 1, 'earthquakes come from the catalogue, not from natural events');
    assert.equal(events[0].kind, 'volcano');
    assert.equal(events[0].alertLevel, 'orange');
    assert.equal(events[0].title, 'Volcano X');
    assert.equal(buildNodeChain(bm, events, null).state, 'assess');
    assert.equal(gdacsAlertFromTitle('plain'), null);
  });

  it('attaches PortWatch transit status to straits only', () => {
    const transit = new Map([['bab_el_mandeb', { dataAvailable: true, todayTotal: 30, wowChangePct: -12 }]]);
    const chains = buildChains(THESIS_NODES, [], transit);
    assert.equal(chains.find((c) => c.node.id === 'bab-el-mandeb')?.transit?.todayTotal, 30);
    assert.equal(chains.find((c) => c.node.id === 'tainan')?.transit, null);
  });
});

describe('earthquake catalogue normalisation', () => {
  it('parses EMSC FDSN JSON', () => {
    const quakes = parseEmsc({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: '20261001_0000001', geometry: { type: 'Point', coordinates: [121.6, 23.8, -35] },
          properties: { unid: '20261001_0000001', time: '2026-10-01T10:00:00.0Z', lat: 23.8, lon: 121.6, depth: 35, mag: 6.1, magtype: 'mw', flynn_region: 'TAIWAN' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0, 0] }, properties: { time: 'bad', mag: 5 } },
      ],
    });
    assert.equal(quakes.length, 1);
    assert.deepEqual(
      { lat: quakes[0].lat, lon: quakes[0].lon, depth: quakes[0].depthKm, mag: quakes[0].mag, src: quakes[0].source, place: quakes[0].place },
      { lat: 23.8, lon: 121.6, depth: 35, mag: 6.1, src: 'EMSC', place: 'TAIWAN' },
    );
    const triggers = quakesToTriggers(quakes);
    // Mw 6.1 at ~120 km and 35 km depth: expected intensity ~4 at Hsinchu, below the chip threshold
    assert.equal(buildNodeChain(node('hsinchu'), triggers, null).state, 'monitor');
  });

  it('parses USGS FDSN GeoJSON', () => {
    const quakes = parseUsgs({
      features: [{ id: 'us7000m9g4', geometry: { coordinates: [121.56, 23.82, 34.8] },
        properties: { mag: 7.4, magType: 'mww', place: '15 km S of Hualien City, Taiwan', time: 1712102292173, url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000m9g4' } }],
    });
    assert.equal(quakes[0].mag, 7.4);
    assert.equal(quakes[0].depthKm, 34.8);
    assert.equal(quakes[0].source, 'USGS');
  });

  it('builds 30-day catalogue queries', () => {
    const now = Date.parse('2026-10-08T12:00:00Z');
    assert.match(emscQueryUrl(now, 30, 4.5), /seismicportal\.eu.*minmag=4\.5.*starttime=2026-09-08T12%3A00%3A00/);
    assert.match(usgsQueryUrl(now, 30, 4.5), /earthquake\.usgs\.gov.*minmagnitude=4\.5/);
  });
});

describe('seismic trigger fetch (endpoint and seeder)', () => {
  const now = Date.parse('2026-10-08T12:00:00Z');
  const emscBody = { features: [{ geometry: { coordinates: [121.6, 23.8, -35] },
    properties: { unid: 'x1', time: '2026-10-01T10:00:00.0Z', lat: 23.8, lon: 121.6, depth: 35, mag: 6.1, magtype: 'mw', flynn_region: 'TAIWAN' } }] };
  const usgsBody = { features: [{ id: 'us1', geometry: { coordinates: [121.56, 23.82, 34.8] },
    properties: { mag: 7.4, magType: 'mww', place: 'Hualien', time: 1712102292173 } }] };
  const reply = (status: number, body: unknown) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

  it('uses EMSC when it answers', async () => {
    const calls: string[] = [];
    const out = await fetchSeismicTriggers({ nowMs: now, fetchFn: async (url: string) => { calls.push(url); return reply(200, emscBody); } });
    assert.equal(out.source, 'EMSC');
    assert.equal(out.quakes.length, 1);
    assert.equal(calls.length, 1);
    assert.match(calls[0]!, /seismicportal\.eu/);
    assert.deepEqual({ w: out.windowDays, m: out.minMagnitude, s: out.status }, { w: 30, m: 4.5, s: { emsc: 'ok' } });
  });

  it('falls back to USGS when EMSC fails', async () => {
    const out = await fetchSeismicTriggers({ nowMs: now, fetchFn: async (url: string) => (/seismicportal/.test(url) ? reply(503, null) : reply(200, usgsBody)) });
    assert.equal(out.source, 'USGS');
    assert.equal(out.quakes[0]?.source, 'USGS');
    assert.deepEqual(out.status, { emsc: 'error: HTTP 503', usgs: 'ok' });
  });

  it('returns no source when both catalogues fail', async () => {
    const out = await fetchSeismicTriggers({ nowMs: now, fetchFn: async () => { throw new Error('offline'); } });
    assert.equal(out.source, null);
    assert.deepEqual(out.quakes, []);
    assert.deepEqual(out.status, { emsc: 'error: offline', usgs: 'error: offline' });
  });

  it('treats EMSC 204 (no events) as an empty answer, not a failure', async () => {
    const out = await fetchSeismicTriggers({ nowMs: now, fetchFn: async () => reply(204, null) });
    assert.equal(out.source, 'EMSC');
    assert.deepEqual(out.quakes, []);
  });
});

describe('trigger catalogue mirror for the seeder', () => {
  it('scripts/_thesis-catalogue.mjs is api/thesis/_catalogue.js plus its header', () => {
    const api = readFileSync(new URL('../api/thesis/_catalogue.js', import.meta.url), 'utf8');
    const mirror = readFileSync(new URL('../scripts/_thesis-catalogue.mjs', import.meta.url), 'utf8');
    const body = mirror.split('\n').slice(4).join('\n');
    assert.equal(body, api, 'copy api/thesis/_catalogue.js into scripts/_thesis-catalogue.mjs after the 4-line header');
  });
});
