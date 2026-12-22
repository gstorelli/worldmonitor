import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { jsonStatCells, monthlyOriginSeries, parseGdacsArchive } from '../research/replay/replay-inputs.mts';
import { THESIS_NODES } from '../src/config/thesis-model.ts';
import { detectDisruptions } from '../src/services/thesis/agents/index.ts';
import { assessAt, type PartnerImports } from '../src/services/thesis/engine.ts';
import {
  alarmsAtLevel,
  calibrateAlertLevel,
  frontierLeadTime,
  matchAlarms,
  scoreTimeline,
  summariseDetection,
  type DisruptionOnset,
  type MatchingParams,
  type NodeReplay,
  type ScoreSegment,
} from '../src/services/thesis/replay-evaluation.ts';
import type { TriggerEvent } from '../src/services/thesis/risk-chain.ts';

const yaml = parse(readFileSync(new URL('../research/replay/protocol.yaml', import.meta.url), 'utf8'));
const M: MatchingParams = {
  targetPerNodeYear: yaml.matching.alert_level.target_per_node_year,
  preDays: yaml.matching.delta_pre_days,
  postDays: yaml.matching.delta_post_days,
};
const DAY = 86_400_000;
const T = Date.UTC(2020, 0, 1);
const day = (n: number) => T + n * DAY;
const node = (id: string) => THESIS_NODES.find((n) => n.id === id)!;

/** Segments from [day, score] change points; score null = not computable. */
function segs(points: [number, number | null][], end: number): ScoreSegment[] {
  return points.map(([d, v], i) => ({ from: day(d), to: day(points[i + 1]?.[0] ?? end), r0: v, f1: v, f2: v, hs: 'x', eventId: null, missing: v === null ? ['customs'] : [] }));
}
const onset = (d: number, extra: Partial<DisruptionOnset> = {}): DisruptionOnset => ({ time: day(d), onsetType: 'sudden', scenario: null, control: false, ...extra });
const nodeReplay = (segments: ScoreSegment[], onsets: DisruptionOnset[], days: number): NodeReplay => ({ nodeId: 'n', segments, onsets, observed: { from: day(0), to: day(days) } });

describe('replay protocol values used by the evaluation', () => {
  it('matching, frontier and corridor values are the frozen ones', () => {
    assert.deepEqual(M, { targetPerNodeYear: 1, preDays: { sudden: 30, slow: 90 }, postDays: 7 });
    assert.deepEqual([yaml.frontier_lead_time.baseline_months, yaml.frontier_lead_time.robust_z, yaml.availability.comext_monthly_lag_months], [36, 3, 2]);
    assert.deepEqual([yaml.strait_corridors.default_mode, yaml.strait_corridors.sensitivity_mode], ['strict', 'corridor']);
  });
});

describe('matching (P3-18)', () => {
  it('an episode is matched when it overlaps [onset - 30 d, onset + 7 d]', () => {
    // One-day episodes: [alarm, alarm + 1).
    for (const [alarm, hit] of [[70, true], [69, false], [107, true], [108, false]] as const) {
      const r = matchAlarms([nodeReplay(segs([[0, 0], [alarm, 0.5], [alarm + 1, 0]], 400), [onset(100)], 400)], 'f1', 0.5, M);
      assert.equal(r.hits, hit ? 1 : 0, `alarm at day ${alarm}`);
      assert.equal(r.falseAlarms, hit ? 0 : 1);
      assert.equal(r.onsets[0]!.outcome, hit ? 'detected' : 'missed');
      if (hit) assert.equal(r.onsets[0]!.leadDays, 100 - alarm);
    }
    const long = matchAlarms([nodeReplay(segs([[0, 0], [20, 0.5], [80, 0]], 400), [onset(100)], 400)], 'f1', 0.5, M);
    assert.equal(long.onsets[0]!.leadDays, 80, 'an episode that starts earlier and reaches the window is matched from its start');
  });

  it('slow onsets use the 90-day window', () => {
    const r = matchAlarms([nodeReplay(segs([[0, 0], [100, 0.5], [101, 0]], 400), [onset(185, { onsetType: 'slow' })], 400)], 'f1', 0.5, M);
    assert.equal(r.onsets[0]!.leadDays, 85);
  });

  it('null scores are not exposure and the onsets inside them are not misses', () => {
    const r = matchAlarms([nodeReplay(segs([[0, null], [200, 0]], 400), [onset(100), onset(300)], 400)], 'f1', 0.5, M);
    assert.deepEqual(r.onsets.map((o) => o.outcome), ['not-evaluable', 'missed']);
    assert.ok(Math.abs(r.nodeYears - 170 / 365.25) < 1e-9, 'days 200-370: the last 30 cannot be judged');
  });

  it('alarms that cannot be judged at the ends of the series are not false alarms', () => {
    const r = matchAlarms([nodeReplay(segs([[0, 0], [390, 0.5], [391, 0]], 400), [], 400)], 'f1', 0.5, M);
    assert.deepEqual([r.alarms, r.falseAlarms, r.unjudged], [0, 0, 1]);
  });

  it('merges contiguous segments above the level into one alarm', () => {
    const s = segs([[0, 0], [10, 0.4], [12, 0.6], [14, 0.4], [16, 0]], 30);
    assert.equal(alarmsAtLevel(s, 'f1', 0.4).length, 1);
    assert.equal(alarmsAtLevel(s, 'f1', 0.4)[0]!.peak, 0.6);
    assert.equal(alarmsAtLevel(s, 'f1', 0.5).length, 1);
    assert.equal(alarmsAtLevel(s, 'f1', 0).length, 1, 'a zero score is never an alarm');
  });

  it('calibrates at the lowest level within 1 false alarm per node-year', () => {
    // About one judgeable year: one alarm at 0.8, two more at 0.4.
    const points: [number, number][] = [[0, 0], [50, 0.8], [51, 0], [150, 0.4], [151, 0], [250, 0.4], [251, 0]];
    const c = calibrateAlertLevel([nodeReplay(segs(points, 405), [], 405)], 'f2', M);
    assert.equal(c.status, 'matched');
    assert.equal(c.result!.level, 0.8);
    assert.ok(c.result!.falseAlarmsPerNodeYear! <= 1);
  });

  it('says when the target does not bind, when there is no alarm and when nothing is computable', () => {
    const at = (points: [number, number | null][]) => calibrateAlertLevel([nodeReplay(segs(points, 2000), [], 2000)], 'f1', M);
    assert.equal(at([[0, 0], [50, 0.8], [51, 0]]).status, 'target-not-reached');
    assert.equal(at([[0, 0]]).status, 'no-alarm');
    assert.equal(at([[0, null]]).status, 'not-evaluable');
  });

  it('keeps control onsets out of the detection rate', () => {
    const r = matchAlarms([nodeReplay(segs([[0, 0], [90, 0.5], [91, 0]], 400), [onset(100, { control: true }), onset(200)], 400)], 'f1', 0.5, M);
    const s = summariseDetection(r.onsets);
    assert.deepEqual([s.evaluable, s.detected, s.medianLeadDays], [1, 0, null]);
    assert.deepEqual(s.controls, { evaluable: 1, alarmed: 1, notEvaluable: 0 });
  });
});

describe('score timeline and strict/corridor comparison', () => {
  const quake: TriggerEvent = { id: 'q', kind: 'earthquake', source: 'EMSC', title: 'Hualien', lat: 23.8356, lon: 121.5976, time: Date.UTC(2024, 3, 2, 23, 58), magnitude: 7.4, magnitudeType: 'mw', depthKm: 40 };
  const imports = (hs: string): PartnerImports => ({ hs, year: 2022, extraEuEur: 100, byPartner: { TW: 22, MY: 18, CN: 12, US: 20 } });
  const customs = (hs: string) => ({ hs, channels: ['origin', 'classification'], validFrom: 0 });
  const start = Date.UTC(2024, 2, 1);
  const end = Date.UTC(2024, 4, 1);

  it('equals the engine on every hour of the period', () => {
    const n = node('hsinchu');
    const tl = scoreTimeline({ node: n, goods: ['8542'], events: [quake], importsAt: imports, customsAt: customs, breakpoints: [], mode: 'strict' }, start, end);
    for (let t = start; t < end; t += 3_600_000) {
      const a = assessAt({ node: n, hs: '8542', events: [quake], imports: imports('8542'), customs: customs('8542') }, t, 'EMSC');
      const s = tl.find((x) => t >= x.from && t < x.to)!;
      assert.deepEqual([s.r0, s.f1, s.f2], [a.r0, a.f1, a.f2], new Date(t).toISOString());
    }
    const alarms = alarmsAtLevel(tl, 'f1', 0);
    assert.equal(alarms.length, 1);
    assert.equal(alarms[0]!.start, quake.time + 3_600_000);
  });

  it('a strait is not computable in strict mode and computable in corridor mode', () => {
    const drought: TriggerEvent = { id: 'd', kind: 'drought', source: 'GDACS', title: 'Drought', lat: 9, lon: -80, time: Date.UTC(2024, 2, 10), endTime: Date.UTC(2024, 2, 20), alertLevel: 'orange' };
    const run = (mode: 'strict' | 'corridor') => scoreTimeline({ node: node('panama'), goods: ['2711'], events: [drought], importsAt: imports, customsAt: customs, breakpoints: [], mode }, start, end);
    assert.ok(run('strict').every((s) => s.f1 === null && s.f2 === null && s.missing.includes('link')));
    assert.deepEqual(run('corridor').map((s) => s.f1! > 0), [false, true, false]);
  });
});

describe('frontier lead time (issue #72)', () => {
  const P = { baselineMonths: 36, robustZ: 3, publicationLagMonths: 2 };
  const month = (i: number) => new Date(Date.UTC(2021, i, 1)).toISOString().slice(0, 7);
  const series = (n: number, spikeAt = -1) => Array.from({ length: n }, (_, i) => ({ month: month(i), valueEur: i === spikeAt ? 900 : 100 + (i % 5), quantityKg: i === spikeAt ? 90 : 10 + (i % 3) / 10, originShare: 0.2 + (i % 4) / 100 }));
  const alarm = Date.UTC(2024, 3, 3);
  const until = Date.UTC(2024, 6, 31);

  it('gives the lead to the anomalous month and to its publication', () => {
    const r = frontierLeadTime(series(43, 40), alarm, until, P); // index 40 = May 2024
    assert.equal(r.status, 'anomaly');
    assert.equal(r.month, '2024-05');
    assert.deepEqual(r.indicators, ['value']);
    assert.equal(r.leadMonths, 1);
    assert.equal(r.leadToPublicationMonths, 3);
    assert.equal(r.backgroundRate, 0);
  });

  it('separates no anomaly from an incomplete 36-month baseline', () => {
    assert.equal(frontierLeadTime(series(43), alarm, until, P).status, 'no-anomaly');
    assert.equal(frontierLeadTime(series(43).slice(10), alarm, until, P).status, 'insufficient-baseline');
  });
});

describe('disruption dating: same-weeks baseline (protocol sensitivity)', () => {
  it('dates nothing before two full years and finds a drop after them', () => {
    const series = Array.from({ length: 900 }, (_, i) => ({ date: new Date(day(i)).toISOString().slice(0, 10), total: (i >= 300 && i < 320) || (i >= 800 && i < 820) ? 10 : 50 }));
    const eps = detectDisruptions(series, { baselineKind: 'same-weeks-previous-years', baselineYears: 2 });
    assert.equal(eps.length, 1);
    assert.ok(eps[0]!.startDate >= series[800]!.date);
  });
});

describe('replay input parsers', () => {
  const stat = {
    id: ['partner', 'indicators', 'time'],
    size: [2, 2, 2],
    dimension: {
      partner: { category: { index: { EXT_EU27_2020: 0, TW: 1 } } },
      indicators: { category: { index: { VALUE_IN_EUROS: 0, QUANTITY_IN_100KG: 1 } } },
      time: { category: { index: { '2024-01': 0, '2024-02': 1 } } },
    },
    value: { 0: 1000, 1: 2000, 4: 250, 6: 5 },
  };

  it('decodes JSON-stat cells and builds the monthly series of an origin', () => {
    assert.equal(jsonStatCells(stat).length, 4);
    assert.deepEqual(monthlyOriginSeries(stat, 'TW'), [
      { month: '2024-01', valueEur: 250, quantityKg: 500, originShare: 0.25 },
      { month: '2024-02', valueEur: 0, quantityKg: null, originShare: 0 },
    ]);
  });

  it('keeps orange and red non-seismic GDACS events, with UTC dates', () => {
    const f = (eventtype: string, alertlevel: string) => ({ geometry: { type: 'Point', coordinates: [-80, 9] }, properties: { eventtype, eventid: 1, alertlevel, name: 'x', fromdate: '2023-05-01T00:00:00', todate: '2023-06-01T00:00:00' } });
    const out = parseGdacsArchive({ features: [f('DR', 'Orange'), f('FL', 'Green'), f('EQ', 'Red')] });
    assert.equal(out.length, 1);
    assert.deepEqual([out[0]!.kind, out[0]!.time, out[0]!.endTime], ['drought', Date.UTC(2023, 4, 1), Date.UTC(2023, 5, 1)]);
  });
});
