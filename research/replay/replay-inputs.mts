/** Pure parsers of the public answers used by run-replay-v1.mts (no I/O). */
import type { MonthlyTradePoint } from '../../src/services/thesis/agents/mirror-gap.ts';
import type { TriggerEvent, TriggerKind } from '../../src/services/thesis/risk-chain.ts';

interface JsonStat {
  id?: string[];
  size?: number[];
  value?: Record<string, number | null>;
  dimension?: Record<string, { category?: { index?: Record<string, number> } }>;
}

/** Cells of a JSON-stat answer as { dimension: code } + value. */
export function jsonStatCells(json: unknown): { at: Record<string, string>; value: number }[] {
  const j = json as JsonStat;
  if (!j?.id || !j.size || !j.value) return [];
  const codes = j.id.map((d) => {
    const byPos: string[] = [];
    for (const [code, i] of Object.entries(j.dimension?.[d]?.category?.index ?? {})) byPos[i] = code;
    return byPos;
  });
  return Object.entries(j.value).flatMap(([k, value]) => {
    if (typeof value !== 'number') return [];
    let rest = Number(k);
    const at: Record<string, string> = {};
    for (let i = j.id!.length - 1; i >= 0; i--) {
      at[j.id![i]!] = codes[i]![rest % j.size![i]!]!;
      rest = Math.floor(rest / j.size![i]!);
    }
    return [{ at, value }];
  });
}

/**
 * Monthly extra-EU import series of one origin. A month in which the EU imports
 * the good from outside but reports nothing from this origin is a zero; a month
 * without the extra-EU total is absent from the series.
 */
export function monthlyOriginSeries(json: unknown, origin: string): MonthlyTradePoint[] {
  const get = new Map<string, number>();
  const months = new Set<string>();
  for (const c of jsonStatCells(json)) {
    get.set(`${c.at.partner}|${c.at.indicators}|${c.at.time}`, c.value);
    if (c.at.partner === 'EXT_EU27_2020' && c.at.indicators === 'VALUE_IN_EUROS' && c.value > 0) months.add(c.at.time!);
  }
  return [...months].sort().map((month) => {
    const valueEur = get.get(`${origin}|VALUE_IN_EUROS|${month}`) ?? 0;
    const q = get.get(`${origin}|QUANTITY_IN_100KG|${month}`);
    return { month, valueEur, quantityKg: q === undefined ? null : q * 100, originShare: valueEur / get.get(`EXT_EU27_2020|VALUE_IN_EUROS|${month}`)! };
  });
}

const GDACS_KINDS: Record<string, TriggerKind> = { FL: 'flood', TC: 'cyclone', DR: 'drought', VO: 'volcano', WF: 'wildfire' };

/** Non-seismic GDACS events (orange/red) from an archive answer; earthquakes come from the catalogues. */
export function parseGdacsArchive(json: unknown): TriggerEvent[] {
  const out = new Map<string, TriggerEvent>();
  const features = (json as { features?: { geometry?: { type?: string; coordinates?: number[] }; properties?: Record<string, unknown> }[] })?.features ?? [];
  for (const f of features) {
    const p = f.properties ?? {};
    const kind = GDACS_KINDS[String(p.eventtype)];
    const level = String(p.alertlevel).toLowerCase();
    const utc = (v: unknown) => Date.parse(/Z$/.test(String(v)) ? String(v) : `${v}Z`);
    const time = utc(p.fromdate);
    const endTime = utc(p.todate);
    if (!kind || (level !== 'orange' && level !== 'red') || f.geometry?.type !== 'Point' || !Number.isFinite(time)) continue;
    const [lon, lat] = f.geometry.coordinates ?? [];
    if (typeof lat !== 'number' || typeof lon !== 'number') continue;
    const id = `gdacs-${p.eventtype}-${p.eventid}`;
    out.set(id, { id, kind, source: 'GDACS', title: String(p.name ?? ''), lat, lon, time, endTime: Number.isFinite(endTime) ? endTime : time, alertLevel: level });
  }
  return [...out.values()];
}
