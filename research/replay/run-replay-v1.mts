/**
 * Year-2 Full Historical Replay & GSA Runner (Protocol v1.0, 2019-2024).
 *
 * Fetches strictly public data with SHA-256 provenance digests:
 *  - IMF PortWatch Daily_Chokepoints_Data (2019-01-01 to 2024-12-31) across all 7 straits
 *  - USGS FDSN ComCat detail + ShakeMap product for Hualien Mw 7.4 (us7000m9g4)
 *  - Eurostat Comext DS-045409 annual imports for HS 8542 (2022 as-of Hualien) +
 *    2024 extra-EU verification on nickel (7502, 720260, 7501) and Panama goods (7403, 1001, 2711)
 *
 *  - EMSC and USGS FDSN catalogues (M >= 4.5) around the 12 nodes and the GDACS
 *    archive of orange/red floods, cyclones, droughts and eruptions
 *  - Eurostat Comext DS-045409 annual imports as of year(t) - 2 and monthly
 *    imports by origin for the frontier lead time
 *
 * Then evaluates R0, F1 and F2 at a matched false-alarm rate, in strict and in
 * corridor mode, with one-at-a-time sensitivities (evaluation.json, matching.csv,
 * levels.csv, onsets.csv, frontier.csv). All values come from protocol.yaml.
 *
 * Usage: npx tsx research/replay/run-replay-v1.mts <outDir> [archivedDisruptionsCsv]
 * With the optional disruptions CSV of an earlier run, PortWatch is not queried:
 * the strait episodes come from that file, the Taiwanese nodes and the
 * same-weeks baseline are left out (declared as `disruptionSource: archived`).
 * Raw answers are saved in <outDir>/inputs and reused by a second run.
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { EMSC_URL, parseEmsc, parseUsgs, USGS_URL } from '../../api/thesis/_catalogue.js';
import policyRegistry from '../../data/policy-registry.json' with { type: 'json' };
import { COMEXT_BASE, comextUrl, comextValuesByPartner, EU27, supplyIndicators } from '../../scripts/_eu-trade.mjs';
import { NODE_ORIGINS, STRAIT_CORRIDOR_EXPOSURE, THESIS_NODES } from '../../src/config/thesis-model.ts';
import { PROTOCOL_V1_0 } from '../../src/config/thesis-protocol.ts';
import { customsAsOf, toEngineCustoms } from '../../src/services/thesis/customs-registry.ts';
import { assessAt, type PartnerImports } from '../../src/services/thesis/engine.ts';
import {
  compareShakeMapWithIpe,
  detectDisruptions,
  parseUsgsShakeMapSummary,
  runDeltaSensitivity,
  type DailyTransitPoint,
} from '../../src/services/thesis/agents/index.ts';
import {
  alarmsAtLevel,
  calibrateAlertLevel,
  DAY_MS,
  FORMULATIONS,
  frontierLeadTime,
  scoreTimeline,
  summariseDetection,
  type Calibration,
  type CorridorMode,
  type DisruptionOnset,
  type Formulation,
  type MatchingParams,
  type NodeReplay,
  type ScoreSegment,
  sweepAlertLevels,
} from '../../src/services/thesis/replay-evaluation.ts';
import { quakesToTriggers, type TriggerEvent } from '../../src/services/thesis/risk-chain.ts';
import { monthlyOriginSeries, parseGdacsArchive } from './replay-inputs.mts';

const PORTWATCH_URL =
  'https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services/Daily_Chokepoints_Data/FeatureServer/0/query';

const STRAIT_PORTWATCH_NAMES: Readonly<Record<string, string>> = {
  suez: 'Suez Canal',
  'bab-el-mandeb': 'Bab el-Mandeb Strait',
  hormuz: 'Strait of Hormuz',
  malacca: 'Malacca Strait',
  'taiwan-strait': 'Taiwan Strait',
  panama: 'Panama Canal',
  gibraltar: 'Gibraltar Strait',
};

interface ProtocolYaml {
  version: string;
  replay: { period: { start: string; end: string } };
  scenarios: Record<string, { nodes: string[]; window: [string, string]; onset: 'sudden' | 'slow'; control?: boolean }>;
  dating: { baseline: { primary: { from_days: number }; sensitivity: { years: number }[] }; delta: { primary: number; sensitivity: number[] } };
  hazard: { intensity_threshold: { sensitivity: number[] }; active_days: { sensitivity: { default: number[]; chips: number[] } } };
  supply: { as_of_annual_year_lag: { primary: number; sensitivity: number[] } };
  matching: { alert_level: { target_per_node_year: number }; delta_pre_days: { sudden: number; slow: number }; delta_post_days: number };
  availability: { comext_monthly_lag_months: number };
  frontier_lead_time: { baseline_months: number; robust_z: number };
}
const PROTOCOL = parseYaml(readFileSync(new URL('./protocol.yaml', import.meta.url), 'utf8')) as ProtocolYaml;
const PERIOD = PROTOCOL.replay.period;
const SCENARIOS = Object.entries(PROTOCOL.scenarios).map(([id, s]) => ({
  id, nodes: s.nodes, start: s.window[0], end: s.window[1], onset: s.onset, control: s.control ?? false,
}));

const outDir = process.argv[2] ?? '';
const archivedCsv = process.argv[3];
if (!outDir) {
  console.error('Usage: npx tsx research/replay/run-replay-v1.mts <outDir>');
  process.exit(2);
}
mkdirSync(join(outDir, 'inputs'), { recursive: true });

interface ProvenanceRecord {
  label: string;
  url: string;
  retrievedAt: string;
  sha256: string;
  bytes: number;
}
const manifest: ProvenanceRecord[] = [];

/** GET with retries (ArcGIS sends its quota error with HTTP 200); an FDSN or GDACS 204 (no event) is an empty collection. */
async function fetchText(label: string, url: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'RiskSentinel-Replay/1.0' },
        signal: AbortSignal.timeout(90_000),
      });
      if (res.status === 204) return '{"features":[]}';
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const body = JSON.parse(text) as { error?: { code?: number; message?: string } };
      if (body.error) throw new Error(`error ${body.error.code ?? ''} ${body.error.message ?? ''}`.trim());
      return text;
    } catch (err) {
      const message = (err as Error).message;
      // The PortWatch quota is shared by all its users: a refused query is retried for up to 20 minutes.
      const quota = /\b429\b/.test(message);
      if (attempt >= (quota ? 60 : 6)) throw new Error(`${label}: ${message}`);
      await new Promise((ok) => setTimeout(ok, quota ? 20_000 : Math.min(attempt, 5) * 3_000));
    }
  }
}

async function fetchJsonTracked(label: string, url: string): Promise<unknown> {
  const file = join(outDir, 'inputs', `${label}.json`);
  const metaFile = join(outDir, 'inputs', `${label}.meta`);
  let text: string;
  let retrievedAt: string;
  const saved = existsSync(file) && existsSync(metaFile) ? (JSON.parse(readFileSync(metaFile, 'utf8')) as { url: string; retrievedAt: string }) : null;
  if (saved?.url === url) {
    text = readFileSync(file, 'utf8');
    retrievedAt = saved.retrievedAt;
  } else {
    text = await fetchText(label, url);
    retrievedAt = new Date().toISOString();
    writeFileSync(file, text);
    writeFileSync(metaFile, JSON.stringify({ url, retrievedAt }));
  }
  manifest.push({
    label,
    url,
    retrievedAt,
    sha256: createHash('sha256').update(text).digest('hex'),
    bytes: Buffer.byteLength(text, 'utf8'),
  });
  return JSON.parse(text);
}

function toIsoDay(rawDate: unknown): string | null {
  if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(rawDate)) return rawDate.slice(0, 10);
  if (typeof rawDate === 'number' && Number.isFinite(rawDate)) return new Date(rawDate).toISOString().slice(0, 10);
  return null;
}

async function fetchPortWatchSeries(nodeId: string, portname: string): Promise<DailyTransitPoint[]> {
  const all: DailyTransitPoint[] = [];
  let offset = 0;
  let page = 0;
  for (;;) {
    const params = new URLSearchParams({
      where: `portname='${portname.replace(/'/g, "''")}' AND date >= timestamp '2019-01-01 00:00:00' AND date <= timestamp '2024-12-31 23:59:59'`,
      outFields: 'date,n_total',
      orderByFields: 'date ASC',
      f: 'json',
      resultOffset: String(offset),
      resultRecordCount: '2000',
    });
    const body = (await fetchJsonTracked(`portwatch-${nodeId}-p${page}`, `${PORTWATCH_URL}?${params}`)) as {
      error?: { message?: string };
      exceededTransferLimit?: boolean;
      features?: Array<{ attributes?: { date?: unknown; n_total?: unknown } }>;
    };
    if (body.error) throw new Error(`PortWatch ${portname}: ${body.error.message}`);
    const features = body.features ?? [];
    for (const f of features) {
      const d = toIsoDay(f.attributes?.date);
      const total = Number(f.attributes?.n_total);
      if (d && Number.isFinite(total)) all.push({ date: d, total });
    }
    if (!body.exceededTransferLimit || features.length === 0) break;
    offset += features.length;
    page++;
  }
  return all;
}

// ------------------------------------------------------------------ evaluation

const MATCHING: MatchingParams = {
  targetPerNodeYear: PROTOCOL.matching.alert_level.target_per_node_year,
  preDays: PROTOCOL.matching.delta_pre_days,
  postDays: PROTOCOL.matching.delta_post_days,
};
const LAGS = [PROTOCOL.supply.as_of_annual_year_lag.primary, ...PROTOCOL.supply.as_of_annual_year_lag.sensitivity];
/** Wider than the 300 km screening radius, so that sequences keep a mainshock just outside it. */
const CATALOGUE_RADIUS_KM = 400;
const CATALOGUE_LIMIT = 10_000;
const KM_PER_DEG = 111.19;
/** Triggers and alarms may precede the first datable disruption: start the catalogues before the series. */
const CATALOGUE_START = '2018-12-01';

/** Goods examined at the frontier per scenario: Chapter 3, Table of the historical scenarios. */
const SCENARIO_GOODS: Readonly<Record<string, readonly string[]>> = {
  'ever-given': ['8542'],
  hualien: ['8542'],
  panama: ['1001', '2711'],
  'red-sea': ['2709', '2711', '3105'],
};
const TAIWAN_NODES = ['hsinchu', 'tainan'];

type Catalogue = 'EMSC' | 'USGS';

async function fetchTriggers(): Promise<Record<Catalogue, Map<string, TriggerEvent[]>> & { gdacs: TriggerEvent[] }> {
  const out = { EMSC: new Map<string, TriggerEvent[]>(), USGS: new Map<string, TriggerEvent[]>(), gdacs: [] as TriggerEvent[] };
  for (const n of THESIS_NODES) {
    const emsc = new URLSearchParams({ format: 'json', starttime: CATALOGUE_START, endtime: `${PERIOD.end}T23:59:59`, minmag: '4.5', lat: String(n.lat), lon: String(n.lon), maxradius: (CATALOGUE_RADIUS_KM / KM_PER_DEG).toFixed(4), limit: String(CATALOGUE_LIMIT) });
    const usgs = new URLSearchParams({ format: 'geojson', starttime: CATALOGUE_START, endtime: `${PERIOD.end}T23:59:59`, minmagnitude: '4.5', latitude: String(n.lat), longitude: String(n.lon), maxradiuskm: String(CATALOGUE_RADIUS_KM), limit: String(CATALOGUE_LIMIT) });
    const e = parseEmsc(await fetchJsonTracked(`emsc-${n.id}`, `${EMSC_URL}?${emsc}`));
    const u = parseUsgs(await fetchJsonTracked(`usgs-${n.id}`, `${USGS_URL}?${usgs}`));
    if (e.length >= CATALOGUE_LIMIT || u.length >= CATALOGUE_LIMIT) throw new Error(`catalogue truncated at ${n.id}`);
    out.EMSC.set(n.id, quakesToTriggers(e));
    out.USGS.set(n.id, quakesToTriggers(u));
  }
  const gdacs = new Map<string, TriggerEvent>();
  // One request per type and quarter keeps every answer under the 100-record page of the archive.
  for (const type of ['FL', 'TC', 'DR', 'VO']) {
    for (let y = 2018; y <= Number(PERIOD.end.slice(0, 4)); y++) {
      for (let q = 0; q < 4; q++) {
        const from = new Date(Date.UTC(y, q * 3, 1)).toISOString().slice(0, 10);
        const to = new Date(Date.UTC(y, q * 3 + 3, 0)).toISOString().slice(0, 10);
        const params = new URLSearchParams({ eventlist: type, fromDate: from, toDate: to, alertlevel: 'orange;red' });
        const raw = await fetchJsonTracked(`gdacs-${type}-${y}q${q + 1}`, `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?${params}`);
        if (((raw as { features?: unknown[] }).features ?? []).length >= 100) throw new Error(`GDACS ${type} ${y}q${q + 1}: page full, split the request`);
        for (const e of parseGdacsArchive(raw)) gdacs.set(e.id, e);
      }
    }
  }
  out.gdacs = [...gdacs.values()];
  return out;
}

const goodsOf = (nodeId: string) => {
  const n = THESIS_NODES.find((x) => x.id === nodeId)!;
  return n.kind === 'production' ? n.goods : [...(STRAIT_CORRIDOR_EXPOSURE[nodeId]?.goods ?? [])];
};
const originsOf = (nodeId: string) => NODE_ORIGINS[nodeId] ?? STRAIT_CORRIDOR_EXPOSURE[nodeId]?.origins ?? [];

async function fetchAnnualImports(): Promise<Map<string, PartnerImports>> {
  const years = Array.from({ length: 6 + LAGS.length - 1 }, (_, i) => 2019 - Math.max(...LAGS) + i);
  const out = new Map<string, PartnerImports>();
  for (const hs of new Set(THESIS_NODES.flatMap((n) => goodsOf(n.id)))) {
    for (const year of years) {
      const values = comextValuesByPartner(await fetchJsonTracked(`comext-annual-${hs}-${year}`, comextUrl('EU27_2020', hs, year))) as Record<string, number>;
      const byPartner = Object.fromEntries(Object.entries(values).filter(([c]) => /^[A-Z]{2}$/.test(c) && !EU27.has(c)));
      out.set(`${hs}|${year}`, { hs, year, extraEuEur: values.EXT_EU27_2020 ?? 0, byPartner });
    }
  }
  return out;
}

interface Variant {
  id: string;
  delta: number;
  sameWeeks: boolean;
  params: typeof PROTOCOL_V1_0;
  lag: number;
  catalogue: Catalogue;
}

const utcDay = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

async function evaluateReplay(series: ReadonlyMap<string, DailyTransitPoint[]>) {
  if (!archivedOnsets) {
    const taiwan = await fetchTaiwanPortCalls();
    series = new Map([...series, ...TAIWAN_NODES.map((id) => [id, taiwan] as const)]);
  }
  const triggers = await fetchTriggers();
  const imports = await fetchAnnualImports();
  const start = utcDay(PERIOD.start);
  const end = utcDay(PERIOD.end) + DAY_MS;
  const breakpoints = [
    ...[2020, 2021, 2022, 2023, 2024].map((y) => Date.UTC(y, 0, 1)),
    ...policyRegistry.entries.flatMap((e) => [e.inForceFrom, e.expiresOn]).filter((d): d is string => !!d).map((d) => Date.parse(d)),
  ];

  const base: Variant = { id: 'primary', delta: PROTOCOL.dating.delta.primary, sameWeeks: false, params: PROTOCOL_V1_0, lag: LAGS[0]!, catalogue: 'EMSC' };
  const active = PROTOCOL.hazard.active_days.sensitivity;
  const variants: Variant[] = [
    base,
    ...PROTOCOL.dating.delta.sensitivity.map((delta) => ({ ...base, id: `delta-${delta}`, delta })),
    ...(archivedOnsets ? [] : [{ ...base, id: 'baseline-same-weeks', sameWeeks: true }]),
    ...PROTOCOL.hazard.intensity_threshold.sensitivity.map((th) => ({ ...base, id: `threshold-${th}`, params: { ...PROTOCOL_V1_0, intensityThreshold: { default: th, chips: th } } })),
    ...active.default.map((d, i) => ({ ...base, id: `active-days-${d}-chips-${active.chips[i]}`, params: { ...PROTOCOL_V1_0, activeDaysByNodeType: { default: d, chips: active.chips[i]! } } })),
    ...LAGS.slice(1).map((lag) => ({ ...base, id: `comext-lag-${lag}`, lag })),
    { ...base, id: 'catalogue-usgs', catalogue: 'USGS' as const },
  ];

  const timelineOf = (nodeId: string, mode: CorridorMode, v: Variant): ScoreSegment[] =>
    scoreTimeline(
      {
        node: THESIS_NODES.find((n) => n.id === nodeId)!,
        goods: goodsOf(nodeId),
        events: [...triggers[v.catalogue].get(nodeId)!, ...triggers.gdacs],
        importsAt: (hs, t) => imports.get(`${hs}|${new Date(t).getUTCFullYear() - v.lag}`) ?? null,
        customsAt: (hs, t) => toEngineCustoms(customsAsOf(policyRegistry, hs, t), hs, { fallback: 'none' }),
        breakpoints,
        mode,
        params: v.params,
      },
      start,
      end,
    );

  const episodeStarts = (nodeId: string, v: Variant): { startDate: string }[] =>
    archivedOnsets?.filter((o) => o.nodeId === nodeId && o.delta === v.delta) ??
    detectDisruptions(series.get(nodeId) ?? [], { delta: v.delta, ...(v.sameWeeks ? { baselineKind: 'same-weeks-previous-years' as const, baselineYears: PROTOCOL.dating.baseline.sensitivity[0]!.years } : {}) });
  const onsetsOf = (nodeId: string, v: Variant): DisruptionOnset[] =>
    episodeStarts(nodeId, v).map((ep) => {
      const sc = SCENARIOS.find((s) => s.nodes.includes(nodeId) && ep.startDate >= s.start && ep.startDate <= s.end);
      return { time: utcDay(ep.startDate), onsetType: sc?.onset ?? 'sudden', scenario: sc?.id ?? null, control: sc?.control ?? false };
    });

  const matchingCsv = ['variant,mode,formulation,status,alert_level,node_years,alarms,hits,false_alarms,unjudged,false_alarms_per_node_year,alarm_time_share,onsets_evaluable,onsets_detected,onsets_not_evaluable,median_lead_days,control_evaluable,control_alarmed,control_not_evaluable'];
  const onsetCsv = ['mode,formulation,node_id,onset,onset_type,scenario,control,outcome,lead_days,alarm_start,alarm_peak,hs,event_id'];
  const results: Record<string, unknown>[] = [];
  const num = (x: number | null | undefined, d = 4) => (x === null || x === undefined ? '' : x.toFixed(d));
  const iso = (t: number) => new Date(t).toISOString();
  const levels = new Map<string, Calibration>();
  const timelines = new Map<string, ScoreSegment[]>();
  const straits = Object.keys(STRAIT_PORTWATCH_NAMES);
  // Protocol, section 3: a production area has no daily activity series; for the
  // Taiwanese nodes the port calls of Taiwan stand in. The other three production
  // nodes have no proxy: their alarms are listed below, not judged.
  const dated = archivedOnsets ? straits : [...straits, ...TAIWAN_NODES];
  const levelCsv = ['mode,formulation,alert_level,node_years,alarms,hits,false_alarms,false_alarms_per_node_year,alarm_time_share,onsets_evaluable,onsets_detected,precision,recall'];

  for (const v of variants) {
    for (const mode of ['strict', 'corridor'] as const) {
      const nodes: NodeReplay[] = dated.map((nodeId) => {
        const s = series.get(nodeId) ?? [{ date: PERIOD.start }, { date: PERIOD.end }];
        const segments = timelineOf(nodeId, mode, v);
        if (v === base) timelines.set(`${mode}|${nodeId}`, segments);
        const lead = v.sameWeeks ? 364 * PROTOCOL.dating.baseline.sensitivity[0]!.years + 3 : PROTOCOL.dating.baseline.primary.from_days * -1;
        return { nodeId, segments, onsets: onsetsOf(nodeId, v), observed: { from: utcDay(s[0]!.date) + lead * DAY_MS, to: utcDay(s.at(-1)!.date) + DAY_MS } };
      });
      for (const f of FORMULATIONS) {
        const c = calibrateAlertLevel(nodes, f, MATCHING);
        if (v === base) {
          for (const x of sweepAlertLevels(nodes, f, MATCHING)) {
            const q = summariseDetection(x.onsets);
            levelCsv.push([mode, f, num(x.level, 6), num(x.nodeYears, 2), x.alarms, x.hits, x.falseAlarms, num(x.falseAlarmsPerNodeYear, 3), num(x.alarmTimeShare), q.evaluable, q.detected, num(x.alarms ? x.hits / x.alarms : null, 3), num(q.evaluable ? q.detected / q.evaluable : null, 3)].join(','));
          }
        }
        const r = c.result;
        const d = r ? summariseDetection(r.onsets) : null;
        const lvl = r && Number.isFinite(r.level) ? r.level : null;
        matchingCsv.push([v.id, mode, f, c.status, num(lvl), num(r?.nodeYears, 2), r?.alarms ?? '', r?.hits ?? '', r?.falseAlarms ?? '', r?.unjudged ?? '', num(r?.falseAlarmsPerNodeYear, 3), num(r?.alarmTimeShare), d?.evaluable ?? '', d?.detected ?? '', d?.notEvaluable ?? '', num(d?.medianLeadDays, 1), d?.controls.evaluable ?? '', d?.controls.alarmed ?? '', d?.controls.notEvaluable ?? ''].join(','));
        if (v !== base) continue;
        levels.set(`${mode}|${f}`, c);
        results.push({ mode, formulation: f, status: c.status, alertLevel: lvl, ...(r ? { nodeYears: r.nodeYears, alarms: r.alarms, hits: r.hits, falseAlarms: r.falseAlarms, falseAlarmsPerNodeYear: r.falseAlarmsPerNodeYear, alarmTimeShare: r.alarmTimeShare } : {}), detection: d });
        for (const o of r?.onsets ?? []) {
          onsetCsv.push([mode, f, o.nodeId, iso(o.time).slice(0, 10), o.onsetType, o.scenario ?? '', o.control ? 1 : 0, o.outcome, num(o.leadDays, 2), o.alarm ? iso(o.alarm.start) : '', num(o.alarm?.peak), o.alarm?.hs ?? '', o.alarm?.eventId ?? ''].join(','));
        }
      }
    }
  }

  // Every positive alarm of the production nodes, whatever the alert level.
  const production: Record<string, unknown>[] = [];
  for (const n of THESIS_NODES.filter((x) => x.kind === 'production')) {
    const segments = timelineOf(n.id, 'strict', base);
    timelines.set(`strict|${n.id}`, segments);
    timelines.set(`corridor|${n.id}`, segments);
    const computable = segments.reduce((sum, s) => sum + (s.f1 === null ? 0 : s.to - s.from), 0) / DAY_MS / 365.25;
    const list = (f: Formulation) => alarmsAtLevel(segments, f, 0).map((a) => ({ start: iso(a.start), end: iso(a.end), peak: a.peak, hs: a.hs, eventId: a.eventId }));
    production.push({ nodeId: n.id, computableYears: computable, missing: [...new Set(segments.flatMap((s) => s.missing))], f1Alarms: list('f1'), f2Alarms: list('f2') });
  }

  // Second lead time, per scenario node: from the first alarm that starts in the
  // scenario period, for the goods of the scenario (Chapter 3, Table of the
  // historical scenarios). The matched alert level applies when it exists; when the
  // target rate does not bind, or the node could not be calibrated, every positive
  // score is an alert. The protocol sets no horizon for t_f: the search runs to the
  // end of the replay, and `in_window` says whether the month lies in W_j.
  const frontierCsv = ['scenario,mode,formulation,node_id,alarm_start,hs,origin,status,month,in_window,indicators,lead_months,lead_to_publication_months,months_tested,background_rate'];
  const frontierCases: Record<string, unknown>[] = [];
  for (const sc of SCENARIOS) {
    for (const nodeId of sc.nodes) {
      for (const mode of ['strict', 'corridor'] as const) {
        for (const f of ['f1', 'f2'] as const) {
          const segments = timelines.get(`${mode}|${nodeId}`)!;
          const from = utcDay(sc.start);
          const to = utcDay(sc.end) + DAY_MS;
          const computable = segments.some((s) => s[f] !== null && s.to > from && s.from < to);
          const calibration = levels.get(`${mode}|${f}`);
          const level = calibration?.status === 'matched' && dated.includes(nodeId) ? calibration.result!.level : 0;
          const alarm = alarmsAtLevel(segments, f, level).find((a) => a.start >= from && a.start < to);
          if (!alarm) {
            frontierCases.push({ scenario: sc.id, mode, formulation: f, nodeId, status: computable ? 'no-alarm' : 'not-evaluable' });
            frontierCsv.push([sc.id, mode, f, nodeId, '', '', '', computable ? 'no-alarm' : 'not-evaluable', '', '', '', '', '', '', ''].join(','));
            continue;
          }
          for (const hs of SCENARIO_GOODS[sc.id]!.filter((g) => goodsOf(nodeId).includes(g))) {
            const params = new URLSearchParams({ format: 'JSON', lang: 'en', reporter: 'EU27_2020', product: hs, flow: '1', freq: 'M', sinceTimePeriod: '2018-01', untilTimePeriod: PERIOD.end.slice(0, 7) });
            for (const i of ['VALUE_IN_EUROS', 'QUANTITY_IN_100KG']) params.append('indicators', i);
            for (const p of ['EXT_EU27_2020', ...originsOf(nodeId)]) params.append('partner', p);
            const raw = await fetchJsonTracked(`comext-monthly-${nodeId}-${hs}`, `${COMEXT_BASE}?${params}`);
            for (const origin of originsOf(nodeId)) {
              const lead = frontierLeadTime(monthlyOriginSeries(raw, origin), alarm.start, end, { baselineMonths: PROTOCOL.frontier_lead_time.baseline_months, robustZ: PROTOCOL.frontier_lead_time.robust_z, publicationLagMonths: PROTOCOL.availability.comext_monthly_lag_months });
              const inWindow = lead.month ? lead.month <= sc.end.slice(0, 7) : null;
              frontierCases.push({ scenario: sc.id, mode, formulation: f, nodeId, inWindow, alarm: iso(alarm.start), hs, origin, ...lead });
              frontierCsv.push([sc.id, mode, f, nodeId, iso(alarm.start), hs, origin, lead.status, lead.month ?? '', inWindow === null ? '' : inWindow ? 1 : 0, lead.indicators.join('|'), lead.leadMonths ?? '', lead.leadToPublicationMonths ?? '', lead.monthsTested, num(lead.backgroundRate, 3)].join(','));
            }
          }
        }
      }
    }
  }

  // Years of computable score per strait and mode, with the missing layers.
  const computability = straits.flatMap((nodeId) =>
    (['strict', 'corridor'] as const).map((mode) => {
      const segments = timelines.get(`${mode}|${nodeId}`)!;
      return { nodeId, mode, computableYears: segments.reduce((sum, s) => sum + (s.f1 === null ? 0 : s.to - s.from), 0) / DAY_MS / 365.25, missing: [...new Set(segments.flatMap((s) => s.missing))] };
    }),
  );

  const primary = { disruptionSource: archivedOnsets ? 'archived' : 'live', matching: MATCHING, catalogue: base.catalogue, results, computability, production, gdacsEvents: triggers.gdacs.length };
  writeFileSync(join(outDir, 'matching.csv'), `${matchingCsv.join('\n')}\n`);
  writeFileSync(join(outDir, 'levels.csv'), `${levelCsv.join('\n')}\n`);
  writeFileSync(join(outDir, 'onsets.csv'), `${onsetCsv.join('\n')}\n`);
  writeFileSync(join(outDir, 'frontier.csv'), `${frontierCsv.join('\n')}\n`);
  writeFileSync(join(outDir, 'evaluation.json'), `${JSON.stringify({ ...primary, frontier: frontierCases }, null, 2)}\n`);
  return { primary };
}

/** Daily port calls of all the ports of Taiwan in PortWatch, summed. */
async function fetchTaiwanPortCalls(): Promise<DailyTransitPoint[]> {
  const out: DailyTransitPoint[] = [];
  for (let y = Number(PERIOD.start.slice(0, 4)); y <= Number(PERIOD.end.slice(0, 4)); y++) {
    const params = new URLSearchParams({
      where: `ISO3='TWN' AND date >= timestamp '${y}-01-01 00:00:00' AND date <= timestamp '${y}-12-31 23:59:59'`,
      groupByFieldsForStatistics: 'date',
      outStatistics: JSON.stringify([{ statisticType: 'sum', onStatisticField: 'portcalls', outStatisticFieldName: 'calls' }]),
      orderByFields: 'date ASC',
      f: 'json',
    });
    const body = (await fetchJsonTracked(`portwatch-taiwan-ports-${y}`, `${PORTWATCH_URL.replace('Daily_Chokepoints_Data', 'Daily_Ports_Data')}?${params}`)) as {
      error?: { message?: string };
      features?: { attributes?: { date?: unknown; calls?: unknown } }[];
    };
    if (body.error) throw new Error(`PortWatch Taiwan ports: ${body.error.message}`);
    for (const f of body.features ?? []) {
      const d = toIsoDay(f.attributes?.date);
      const total = Number(f.attributes?.calls);
      if (d && Number.isFinite(total)) out.push({ date: d, total });
    }
  }
  return out;
}

/** Onset days of an archived disruptions CSV (columns node_id, delta, episode_idx, start_date, ...). */
const archivedOnsets: { nodeId: string; delta: number; startDate: string }[] | null = archivedCsv
  ? readFileSync(archivedCsv, 'utf8').trim().split('\n').slice(1).map((l) => l.split(',')).map((c) => ({ nodeId: c[0]!, delta: Number(c[1]), startDate: c[3]! }))
  : null;

async function main() {
  console.log(archivedOnsets ? '1/5 Strait disruptions read from the archived CSV' : '1/5 Fetching IMF PortWatch 2019-2024 daily series across 7 straits...');
  const straitSummaries: Record<string, unknown> = {};
  const transitSeries = new Map<string, DailyTransitPoint[]>();
  const disruptionCsv = ['node_id,delta,episode_idx,start_date,end_date,duration_days,baseline_at_onset,min_value,peak_drop_pct,scenarios_hit'];

  for (const [nodeId, portname] of archivedOnsets ? [] : Object.entries(STRAIT_PORTWATCH_NAMES)) {
    const series = await fetchPortWatchSeries(nodeId, portname);
    transitSeries.set(nodeId, series);
    const sensitivity = runDeltaSensitivity(series, [0.15, 0.25, 0.35]);
    const primary = sensitivity.find((s) => s.delta === 0.25)!;

    for (const s of sensitivity) {
      s.episodes.forEach((ep, idx) => {
        const hits = SCENARIOS.filter(
          (sc) => sc.nodes.includes(nodeId) && ep.startDate <= sc.end && ep.endDate >= sc.start,
        ).map((sc) => sc.id);
        disruptionCsv.push(
          [
            nodeId,
            s.delta.toFixed(2),
            idx + 1,
            ep.startDate,
            ep.endDate,
            ep.durationDays,
            ep.baselineAtOnset.toFixed(2),
            ep.minValue.toFixed(2),
            ep.peakDropPct.toFixed(2),
            hits.join('|'),
          ].join(','),
        );
      });
    }

    straitSummaries[nodeId] = {
      portname,
      observations: series.length,
      firstDate: series[0]?.date ?? null,
      lastDate: series.at(-1)?.date ?? null,
      primaryDelta: 0.25,
      episodeCount: primary.episodeCount,
      totalDisruptedDays: primary.totalDisruptedDays,
      episodes: primary.episodes,
      sensitivity: sensitivity.map((s) => ({
        delta: s.delta,
        episodeCount: s.episodeCount,
        totalDisruptedDays: s.totalDisruptedDays,
      })),
    };
  }

  console.log('2/5 Fetching USGS Hualien ShakeMap (us7000m9g4) & Comext 2022 HS 8542...');
  const hualienDetail = await fetchJsonTracked(
    'usgs-us7000m9g4',
    'https://earthquake.usgs.gov/fdsnws/event/1/query?eventid=us7000m9g4&format=geojson',
  );
  const shakemapSummary = parseUsgsShakeMapSummary(hualienDetail);
  const hualienEvent: TriggerEvent = {
    id: 'us7000m9g4',
    kind: 'earthquake',
    source: 'USGS',
    title: 'Hualien Mw 7.4 (2024-04-02)',
    lat: 23.8356,
    lon: 121.5976,
    time: Date.UTC(2024, 3, 2, 23, 58, 12),
    magnitude: 7.4,
    magnitudeType: 'mww',
    depthKm: 40,
  };
  const hsinchu = THESIS_NODES.find((n) => n.id === 'hsinchu')!;
  const tainan = THESIS_NODES.find((n) => n.id === 'tainan')!;
  // `maxMmi` is the maximum of the whole map, near the epicentre: it is NOT the
  // intensity at the nodes, which has to be sampled from the ShakeMap grid. Until
  // then the node comparison carries the predicted intensity only.
  const shakemapComparison = {
    summary: shakemapSummary,
    nodeIntensityObserved: false,
    nodes: [compareShakeMapWithIpe(hsinchu, hualienEvent, null), compareShakeMapWithIpe(tainan, hualienEvent, null)],
  };

  const comext8542Raw = await fetchJsonTracked('comext-8542-2022', comextUrl('EU27_2020', '8542', 2022));
  const values8542 = comextValuesByPartner(comext8542Raw) as Record<string, number>;
  const byPartner8542 = Object.fromEntries(Object.entries(values8542).filter(([c]) => /^[A-Z]{2}$/.test(c) && !EU27.has(c)));
  const imports8542: PartnerImports = { hs: '8542', year: 2022, extraEuEur: values8542.EXT_EU27_2020 ?? 0, byPartner: byPartner8542 };

  console.log('3/5 Running protocol v1.0 GSA sensitivity (Hualien)...');
  const gsaCsv = ['scenario,node_id,hs,threshold,active_days,corridor_mode,t_iso,link,h,s,c,r0,f1,f2,gate'];
  const tHualienCheck = Date.UTC(2024, 3, 3, 2, 0); // +2h after origin
  const cHualien = toEngineCustoms(customsAsOf(policyRegistry, '8542', tHualienCheck), '8542', { fallback: 'none' });
  const gsaSummary: Record<string, unknown>[] = [];

  for (const node of [hsinchu, tainan]) {
    for (const threshold of [5, 6, 7]) {
      for (const chipsDays of [1, 3, 7]) {
        const p = {
          ...PROTOCOL_V1_0,
          intensityThreshold: { ...PROTOCOL_V1_0.intensityThreshold, chips: threshold },
          activeDaysByNodeType: { ...PROTOCOL_V1_0.activeDaysByNodeType, chips: chipsDays },
        };
        const a = assessAt({ node, hs: '8542', events: [hualienEvent], imports: imports8542, customs: cHualien, params: p }, tHualienCheck, 'USGS');
        gsaCsv.push(
          [
            'hualien-2024',
            node.id,
            '8542',
            threshold,
            chipsDays,
            'strict',
            new Date(tHualienCheck).toISOString(),
            a.link ?? '',
            a.hazard?.h.toFixed(4) ?? '0',
            a.supply.s?.toFixed(4) ?? '',
            a.customs?.toFixed(4) ?? '',
            a.r0?.toFixed(4) ?? '',
            a.f1?.toFixed(4) ?? '',
            a.f2?.toFixed(4) ?? '',
            a.hazard?.gate ? 1 : 0,
          ].join(','),
        );
        if (chipsDays === 3) {
          gsaSummary.push({
            nodeId: node.id,
            threshold,
            h: a.hazard?.h ?? 0,
            s: a.supply.s,
            c: a.customs,
            r0: a.r0,
            f1: a.f1,
            f2: a.f2,
            gate: a.hazard?.gate ?? false,
          });
        }
      }
    }
  }

  console.log('4/5 Querying Comext 2024 nickel companion codes (7502, 720260, 7501) and Panama goods...');
  const comextVerification: Record<string, unknown> = {};
  for (const [hs, origins] of [
    ['7502', ['ID']],
    ['720260', ['ID']],
    ['7501', ['RU', 'ID']],
    ['7403', ['CL']],
    ['1001', ['US', 'CA']],
    ['2711', ['US', 'QA', 'DZ']],
  ] as const) {
    const raw = await fetchJsonTracked(`comext-${hs}-2024`, comextUrl('EU27_2020', hs, 2024));
    const vals = comextValuesByPartner(raw) as Record<string, number>;
    const ind = supplyIndicators(vals, origins);
    comextVerification[hs] = { year: 2024, extraEuEur: vals.EXT_EU27_2020 ?? null, indicators: ind };
  }

  const panamaEpisodes = (straitSummaries.panama as { episodes?: ReturnType<typeof detectDisruptions> } | undefined)?.episodes ?? [];

  console.log('5/5 Matching, strict/corridor comparison and frontier lead time...');
  const evaluation = await evaluateReplay(transitSeries);

  const summary = {
    generatedAt: new Date().toISOString(),
    protocolVersion: PROTOCOL.version,
    period: PERIOD,
    straits: straitSummaries,
    panamaScenarioCheck: {
      window: ['2023-03-01', '2024-09-30'],
      matchingEpisodes: panamaEpisodes.filter((ep) => ep.startDate <= '2024-09-30' && ep.endDate >= '2023-03-01'),
    },
    hualienShakeMap: shakemapComparison,
    hualienGsaSummary: gsaSummary,
    comext2024Verification: comextVerification,
    evaluation: evaluation.primary,
  };

  writeFileSync(join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  if (!archivedOnsets) writeFileSync(join(outDir, 'disruptions-2019-2024.csv'), `${disruptionCsv.join('\n')}\n`);
  writeFileSync(join(outDir, 'gsa-sensitivity.csv'), `${gsaCsv.join('\n')}\n`);
  writeFileSync(join(outDir, 'shakemap-hualien.json'), `${JSON.stringify(shakemapComparison, null, 2)}\n`);
  writeFileSync(join(outDir, 'inputs-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Replay complete -> ${outDir} (${manifest.length} tracked public queries)`);
}

main().catch((err) => {
  console.error('FATAL replay error:', err);
  process.exit(1);
});
