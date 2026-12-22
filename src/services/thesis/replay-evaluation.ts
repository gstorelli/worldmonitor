/**
 * Evaluation layer of the Year-2 retrospective replay (protocol v1.0, sections
 * `matching`, `frontier_lead_time` and `strait_corridors`). Pure: no I/O.
 *
 * Every protocol VALUE is passed in by the caller, which reads it from
 * research/replay/protocol.yaml. The YAML fixes values, not every operational
 * definition; the definitions are those of the thesis (Chapter 3, "Evaluation
 * protocol for Year 2", Metrics; docs/protocollo-anno2.md, sections 6 and 8):
 *
 *  - an ALARM (alert episode) is a maximal run of time in which the score of the
 *    node (highest computable good) is positive and at or above the alert level;
 *  - an alarm is matched to a disruption with onset o if it OVERLAPS
 *    [o - pre, o + post]; an unmatched alarm is a FALSE ALARM;
 *  - the lead time is o minus the start of the first matched alarm;
 *  - the alert level is chosen per formulation, pooled over nodes, as the lowest
 *    level such that no level at or above it exceeds the target number of false
 *    alarms per node-year. Formulations are thus compared at a matched rate;
 *  - a disruption, or a stretch of time, for which the score is null is NOT
 *    EVALUABLE: it is counted apart, never as a miss and never as exposure.
 */
import type { ThesisNode } from '@/config/thesis-model';
import { nodeActiveDays, PROTOCOL_V1_0, type EngineParams } from '@/config/thesis-protocol';
import { analyzeMonthlyTradeSeries, type MonthlyTradePoint } from './agents/mirror-gap';
import { assessAt, intensityToUnit, type CustomsAsOf, type PartnerImports } from './engine';
import { expectedIntensityAt, haversineKm, type TriggerEvent } from './risk-chain';

export const DAY_MS = 86_400_000;
const YEAR_DAYS = 365.25;

export type Formulation = 'r0' | 'f1' | 'f2';
export const FORMULATIONS: readonly Formulation[] = ['r0', 'f1', 'f2'];
export type CorridorMode = 'strict' | 'corridor';

// ------------------------------------------------------------------ timeline

/** Score of one node, constant on [from, to). Null = not computable. */
export interface ScoreSegment {
  from: number;
  to: number;
  r0: number | null;
  f1: number | null;
  f2: number | null;
  /** Good that gives the highest F2 (then R0) on the segment. */
  hs: string | null;
  eventId: string | null;
  missing: string[];
}

export interface TimelineInputs {
  node: ThesisNode;
  goods: readonly string[];
  /** Triggers of one reference catalogue plus the non-seismic ones. */
  events: readonly TriggerEvent[];
  importsAt: (hs: string, t: number) => PartnerImports | null;
  customsAt: (hs: string, t: number) => CustomsAsOf | null;
  /** Instants at which imports or customs may change (epoch ms). */
  breakpoints: readonly number[];
  mode: CorridorMode;
  params?: EngineParams;
}

/**
 * Exact timeline of a node over [start, end): the inputs are piecewise constant,
 * so the engine is evaluated only where one of them can change instead of on an
 * hourly grid. Earthquakes that give h = 0 at the node move neither the hazard
 * nor the gate and open no breakpoint.
 */
export function scoreTimeline(inputs: TimelineInputs, start: number, end: number): ScoreSegment[] {
  const p = inputs.params ?? PROTOCOL_V1_0;
  const activeMs = nodeActiveDays(inputs.node, p) * DAY_MS;
  const cuts = new Set<number>([start]);
  const cut = (t: number) => {
    if (t > start && t < end) cuts.add(t);
  };
  for (const b of inputs.breakpoints) cut(b);
  // Seismic and non-seismic triggers are merged under one source name: the
  // engine keeps only the events of the reference catalogue.
  const events = inputs.events.map((e) => ({ ...e, source: 'replay' }));
  for (const e of events) {
    const d = haversineKm(inputs.node.lat, inputs.node.lon, e.lat, e.lon);
    if (d > p.radiusKm) continue;
    if (e.kind === 'earthquake') {
      const i = expectedIntensityAt(e, d);
      if (typeof i !== 'number' || intensityToUnit(i, p) <= 0) continue;
      cut(e.time + p.earthquakeLatencyHours * 3_600_000);
      cut(e.time + activeMs + 1);
    } else {
      cut(e.time);
      cut((e.endTime ?? e.time) + 1);
    }
  }
  const times = [...cuts].sort((a, b) => a - b);
  return times.map((t, i) => {
    const seg: ScoreSegment = { from: t, to: times[i + 1] ?? end, r0: null, f1: null, f2: null, hs: null, eventId: null, missing: [] };
    const missing = new Set<string>();
    let best = -Infinity;
    for (const hs of inputs.goods) {
      const a = assessAt(
        { node: inputs.node, hs, events, imports: inputs.importsAt(hs, t), customs: inputs.customsAt(hs, t), params: p, straitCorridorMode: inputs.mode },
        t,
        'replay',
      );
      if (a.r0 === null || a.f1 === null || a.f2 === null) {
        for (const m of a.missing) missing.add(m);
        continue;
      }
      seg.r0 = Math.max(seg.r0 ?? 0, a.r0);
      seg.f1 = Math.max(seg.f1 ?? 0, a.f1);
      seg.f2 = Math.max(seg.f2 ?? 0, a.f2);
      const rank = a.f2 + a.r0 * 1e-6;
      if (rank > best) {
        best = rank;
        seg.hs = hs;
        seg.eventId = a.hazard?.eventId ?? null;
      }
    }
    // Reasons are kept only when no good of the node is computable.
    if (seg.r0 === null) seg.missing = [...missing];
    return seg;
  });
}

// ------------------------------------------------------------------ alarms

export interface Alarm {
  start: number;
  /** End of the run (exclusive). */
  end: number;
  peak: number;
  hs: string | null;
  eventId: string | null;
}

export function alarmsAtLevel(segments: readonly ScoreSegment[], f: Formulation, level: number): Alarm[] {
  const out: Alarm[] = [];
  let cur: Alarm | null = null;
  for (const s of segments) {
    const v = s[f];
    if (v !== null && v > 0 && v >= level) {
      if (cur && cur.end === s.from) {
        cur.end = s.to;
        if (v > cur.peak) { cur.peak = v; cur.hs = s.hs; cur.eventId = s.eventId; }
      } else {
        cur = { start: s.from, end: s.to, peak: v, hs: s.hs, eventId: s.eventId };
        out.push(cur);
      }
    } else {
      cur = null;
    }
  }
  return out;
}

// ------------------------------------------------------------------ matching

export interface MatchingParams {
  targetPerNodeYear: number;
  preDays: { sudden: number; slow: number };
  postDays: number;
}

export interface DisruptionOnset {
  /** Epoch ms, 00:00 UTC of the onset day. */
  time: number;
  onsetType: 'sudden' | 'slow';
  scenario: string | null;
  /** Control scenario (no natural trigger expected): kept out of the detection rate. */
  control: boolean;
}

export interface NodeReplay {
  nodeId: string;
  segments: readonly ScoreSegment[];
  onsets: readonly DisruptionOnset[];
  /** Period in which an onset could have been dated from the activity series. */
  observed: { from: number; to: number };
}

export interface OnsetOutcome extends DisruptionOnset {
  nodeId: string;
  outcome: 'detected' | 'missed' | 'not-evaluable';
  /** Days from the first matching alarm to the onset (negative = alarm after the onset). */
  leadDays: number | null;
  alarm: Alarm | null;
}

export interface MatchResult {
  level: number;
  nodeYears: number;
  alarms: number;
  hits: number;
  falseAlarms: number;
  /** Unmatched alarms entirely outside the judgeable period (start or end of the activity series). */
  unjudged: number;
  falseAlarmsPerNodeYear: number | null;
  /** Share of the exposure spent above the alert level. */
  alarmTimeShare: number | null;
  onsets: OnsetOutcome[];
}

const matches = (a: Alarm, o: DisruptionOnset, m: MatchingParams) =>
  a.end > o.time - m.preDays[o.onsetType] * DAY_MS && a.start <= o.time + m.postDays * DAY_MS;

/** Exposure of a node: computable score, and enough series on both sides to judge an alarm. */
function judgeable(n: NodeReplay, m: MatchingParams): { from: number; to: number } {
  // The onsets outside the scenarios are read as sudden, hence the sudden pre-onset days.
  return { from: n.observed.from + m.postDays * DAY_MS, to: n.observed.to - m.preDays.sudden * DAY_MS };
}

const overlap = (a: { from: number; to: number }, b: { from: number; to: number }) =>
  Math.max(0, Math.min(a.to, b.to) - Math.max(a.from, b.from));

export function matchAlarms(nodes: readonly NodeReplay[], f: Formulation, level: number, m: MatchingParams): MatchResult {
  const r: MatchResult = {
    level, nodeYears: 0, alarms: 0, hits: 0, falseAlarms: 0, unjudged: 0, falseAlarmsPerNodeYear: null, alarmTimeShare: null, onsets: [],
  };
  let exposure = 0;
  let above = 0;
  for (const n of nodes) {
    const period = judgeable(n, m);
    const alarms = alarmsAtLevel(n.segments, f, level);
    for (const s of n.segments) if (s[f] !== null) exposure += overlap(s, period);
    for (const a of alarms) {
      above += overlap({ from: a.start, to: a.end }, period);
      const hit = n.onsets.some((o) => matches(a, o, m));
      if (!hit && overlap({ from: a.start, to: a.end }, period) === 0) { r.unjudged++; continue; }
      r.alarms++;
      if (hit) r.hits++;
      else r.falseAlarms++;
    }
    for (const o of n.onsets) {
      const win = { from: o.time - m.preDays[o.onsetType] * DAY_MS, to: o.time + m.postDays * DAY_MS };
      const first = alarms.find((a) => matches(a, o, m)) ?? null;
      let known = 0;
      for (const s of n.segments) if (s[f] !== null) known += overlap(s, win);
      const outcome = first ? 'detected' : known >= win.to - win.from ? 'missed' : 'not-evaluable';
      r.onsets.push({ ...o, nodeId: n.nodeId, outcome, leadDays: first ? (o.time - first.start) / DAY_MS : null, alarm: first });
    }
  }
  r.nodeYears = exposure / DAY_MS / YEAR_DAYS;
  if (exposure > 0) {
    r.falseAlarmsPerNodeYear = r.falseAlarms / r.nodeYears;
    r.alarmTimeShare = above / exposure;
  }
  return r;
}

export type CalibrationStatus =
  /** A lower level would exceed the target rate. */
  | 'matched'
  /** Even the lowest positive score stays within the target: the rate does not bind. */
  | 'target-not-reached'
  /** Even the highest score exceeds the target. */
  | 'above-target'
  /** The score is computable but never positive. */
  | 'no-alarm'
  /** No node has both a computable score and an activity series. */
  | 'not-evaluable';

export interface Calibration {
  status: CalibrationStatus;
  /** Null when there is no alert level to report. */
  result: MatchResult | null;
}

/** Results at every alert level, highest first (Chapter 3: comparison over the whole range of thresholds). */
export function sweepAlertLevels(nodes: readonly NodeReplay[], f: Formulation, m: MatchingParams): MatchResult[] {
  const levels = new Set(nodes.flatMap((n) => n.segments.map((s) => s[f])).filter((v): v is number => v !== null && v > 0));
  return [...levels].sort((a, b) => b - a).map((level) => matchAlarms(nodes, f, level, m));
}

/** Alert level at the matched false-alarm rate (P3-18), scanning levels from the highest down. */
export function calibrateAlertLevel(nodes: readonly NodeReplay[], f: Formulation, m: MatchingParams): Calibration {
  const base = matchAlarms(nodes, f, Infinity, m);
  if (!(base.nodeYears > 0)) return { status: 'not-evaluable', result: null };
  const sweep = sweepAlertLevels(nodes, f, m);
  if (!sweep.length) return { status: 'no-alarm', result: base };
  let kept: MatchResult | null = null;
  for (const r of sweep) {
    if (r.falseAlarmsPerNodeYear! > m.targetPerNodeYear) return { status: kept ? 'matched' : 'above-target', result: kept ?? r };
    kept = r;
  }
  return { status: 'target-not-reached', result: kept };
}

export interface DetectionSummary {
  evaluable: number;
  detected: number;
  notEvaluable: number;
  medianLeadDays: number | null;
  controls: { evaluable: number; alarmed: number; notEvaluable: number };
}

export function summariseDetection(onsets: readonly OnsetOutcome[]): DetectionSummary {
  const main = onsets.filter((o) => !o.control);
  const control = onsets.filter((o) => o.control);
  const count = (xs: readonly OnsetOutcome[], k: OnsetOutcome['outcome']) => xs.filter((x) => x.outcome === k).length;
  const leads = main.map((o) => o.leadDays).filter((x): x is number => x !== null).sort((a, b) => a - b);
  const mid = leads.length >> 1;
  return {
    evaluable: main.length - count(main, 'not-evaluable'),
    detected: count(main, 'detected'),
    notEvaluable: count(main, 'not-evaluable'),
    medianLeadDays: leads.length ? (leads.length % 2 ? leads[mid]! : (leads[mid - 1]! + leads[mid]!) / 2) : null,
    controls: { evaluable: control.length - count(control, 'not-evaluable'), alarmed: count(control, 'detected'), notEvaluable: count(control, 'not-evaluable') },
  };
}

// ------------------------------------------------------------------ frontier

export interface FrontierParams {
  baselineMonths: number;
  robustZ: number;
  publicationLagMonths: number;
}

export interface FrontierLead {
  status: 'anomaly' | 'no-anomaly' | 'insufficient-baseline';
  month: string | null;
  indicators: string[];
  /** LT_f = t_f - t_a in months, the resolution of Comext (0 = month of the alarm). */
  leadMonths: number | null;
  /** Months from the alarm to the publication of the anomalous month (lead + publication lag). */
  leadToPublicationMonths: number | null;
  /** Months tested, and share of anomalous months BEFORE the alarm (background rate). */
  monthsTested: number;
  backgroundRate: number | null;
}

const monthIndex = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
const monthStart = (i: number) => Date.UTC(Math.floor(i / 12), i % 12, 1);

/**
 * Second lead time: from the alarm to the first anomalous month of the extra-EU
 * import series of one origin, from the month of the alarm to `until` included.
 * Only months with a complete baseline of consecutive months are tested.
 */
export function frontierLeadTime(points: readonly MonthlyTradePoint[], alarm: number, until: number, p: FrontierParams): FrontierLead {
  const sorted = [...points].sort((a, b) => a.month.localeCompare(b.month));
  const analysed = analyzeMonthlyTradeSeries(sorted, { baselineMonths: p.baselineMonths, robustZThreshold: p.robustZ });
  const tested = analysed.filter(
    (_, i) => i >= p.baselineMonths && monthIndex(sorted[i]!.month) - monthIndex(sorted[i - p.baselineMonths]!.month) === p.baselineMonths,
  );
  const d = new Date(alarm);
  const alarmMonth = d.getUTCFullYear() * 12 + d.getUTCMonth();
  const before = tested.filter((a) => monthIndex(a.month) < alarmMonth);
  const after = tested.filter((a) => monthIndex(a.month) >= alarmMonth && monthStart(monthIndex(a.month)) <= until);
  const base = {
    monthsTested: after.length,
    backgroundRate: before.length ? before.filter((a) => a.anyAnomalous).length / before.length : null,
  };
  const none = { month: null, indicators: [], leadMonths: null, leadToPublicationMonths: null };
  if (!after.length) return { status: 'insufficient-baseline', ...none, ...base };
  const first = after.find((a) => a.anyAnomalous);
  if (!first) return { status: 'no-anomaly', ...none, ...base };
  const mi = monthIndex(first.month);
  return {
    status: 'anomaly',
    month: first.month,
    indicators: [...first.triggers],
    leadMonths: mi - alarmMonth,
    leadToPublicationMonths: mi - alarmMonth + p.publicationLagMonths,
    ...base,
  };
}
