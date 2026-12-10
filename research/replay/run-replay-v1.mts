/**
 * Year-2 Full Historical Replay & GSA Runner (Protocol v1.0, 2019-2024).
 *
 * Fetches strictly public data with SHA-256 provenance digests:
 *  - IMF PortWatch Daily_Chokepoints_Data (2019-01-01 to 2024-12-31) across all 7 straits
 *  - USGS FDSN ComCat detail + ShakeMap product for Hualien Mw 7.4 (us7000m9g4)
 *  - Eurostat Comext DS-045409 annual imports for HS 8542 (2022 as-of Hualien) +
 *    2024 extra-EU verification on nickel (7502, 720260, 7501) and Panama goods (7403, 1001, 2711)
 *
 * Usage: npx tsx research/replay/run-replay-v1.mts <outDir>
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import policyRegistry from '../../data/policy-registry.json' with { type: 'json' };
import { comextUrl, comextValuesByPartner, EU27, supplyIndicators } from '../../scripts/_eu-trade.mjs';
import { THESIS_NODES } from '../../src/config/thesis-model.ts';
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
import type { TriggerEvent } from '../../src/services/thesis/risk-chain.ts';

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

const SCENARIOS = [
  { id: 'ever-given', nodes: ['suez'], start: '2021-03-01', end: '2021-05-31', onset: 'sudden' },
  { id: 'panama', nodes: ['panama'], start: '2023-03-01', end: '2024-09-30', onset: 'slow' },
  { id: 'red-sea', nodes: ['bab-el-mandeb', 'suez', 'gibraltar'], start: '2023-10-01', end: '2024-09-30', onset: 'sudden' },
] as const;

const outDir = process.argv[2];
if (!outDir) {
  console.error('Usage: npx tsx research/replay/run-replay-v1.mts <outDir>');
  process.exit(2);
}
mkdirSync(outDir, { recursive: true });

interface ProvenanceRecord {
  label: string;
  url: string;
  retrievedAt: string;
  sha256: string;
  bytes: number;
}
const manifest: ProvenanceRecord[] = [];

async function fetchJsonTracked(label: string, url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'RiskSentinel-Replay/1.0' },
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`${label}: HTTP ${res.status}`);
  const text = await res.text();
  manifest.push({
    label,
    url,
    retrievedAt: new Date().toISOString(),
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

async function main() {
  console.log('1/4 Fetching IMF PortWatch 2019-2024 daily series across 7 straits...');
  const straitSummaries: Record<string, unknown> = {};
  const disruptionCsv = ['node_id,delta,episode_idx,start_date,end_date,duration_days,baseline_at_onset,min_value,peak_drop_pct,scenarios_hit'];

  for (const [nodeId, portname] of Object.entries(STRAIT_PORTWATCH_NAMES)) {
    const series = await fetchPortWatchSeries(nodeId, portname);
    const sensitivity = runDeltaSensitivity(series, [0.15, 0.25, 0.35]);
    const primary = sensitivity.find((s) => s.delta === 0.25)!;

    for (const s of sensitivity) {
      s.episodes.forEach((ep, idx) => {
        const hits = SCENARIOS.filter(
          (sc) => sc.nodes.includes(nodeId as never) && ep.startDate <= sc.end && ep.endDate >= sc.start,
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

  console.log('2/4 Fetching USGS Hualien ShakeMap (us7000m9g4) & Comext 2022 HS 8542...');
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
  const shakemapComparison = {
    summary: shakemapSummary,
    nodes: [
      compareShakeMapWithIpe(hsinchu, hualienEvent, shakemapSummary?.maxMmi ?? null),
      compareShakeMapWithIpe(tainan, hualienEvent, shakemapSummary?.maxMmi ?? null),
    ],
  };

  const comext8542Raw = await fetchJsonTracked('comext-8542-2022', comextUrl('EU27_2020', '8542', 2022));
  const values8542 = comextValuesByPartner(comext8542Raw) as Record<string, number>;
  const byPartner8542 = Object.fromEntries(Object.entries(values8542).filter(([c]) => /^[A-Z]{2}$/.test(c) && !EU27.has(c)));
  const imports8542: PartnerImports = { hs: '8542', year: 2022, extraEuEur: values8542.EXT_EU27_2020 ?? 0, byPartner: byPartner8542 };

  console.log('3/4 Running protocol v1.0 GSA sensitivity (Hualien, Straits Strict vs Corridor)...');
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

  console.log('4/4 Querying Comext 2024 nickel companion codes (7502, 720260, 7501) and Panama goods...');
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

  const summary = {
    generatedAt: new Date().toISOString(),
    protocolVersion: '1.0',
    period: { start: '2019-01-01', end: '2024-12-31' },
    straits: straitSummaries,
    panamaScenarioCheck: {
      window: ['2023-03-01', '2024-09-30'],
      matchingEpisodes: panamaEpisodes.filter((ep) => ep.startDate <= '2024-09-30' && ep.endDate >= '2023-03-01'),
    },
    hualienShakeMap: shakemapComparison,
    hualienGsaSummary: gsaSummary,
    comext2024Verification: comextVerification,
  };

  writeFileSync(join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  writeFileSync(join(outDir, 'disruptions-2019-2024.csv'), `${disruptionCsv.join('\n')}\n`);
  writeFileSync(join(outDir, 'gsa-sensitivity.csv'), `${gsaCsv.join('\n')}\n`);
  writeFileSync(join(outDir, 'shakemap-hualien.json'), `${JSON.stringify(shakemapComparison, null, 2)}\n`);
  writeFileSync(join(outDir, 'inputs-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Replay complete -> ${outDir} (${manifest.length} tracked public queries)`);
}

main().catch((err) => {
  console.error('FATAL replay error:', err);
  process.exit(1);
});
