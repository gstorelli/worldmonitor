import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { THESIS_NODES } from '../src/config/thesis-model.ts';
import { assessAt, type PartnerImports } from '../src/services/thesis/engine.ts';
import type { TriggerEvent } from '../src/services/thesis/risk-chain.ts';
import {
  HSINCHU_PCRA_REFERENCE,
  analyzeMonthlyTradeSeries,
  buildCustomsBriefing,
  compareShakeMapWithIpe,
  computeMirrorGap,
  computePcraExceedance,
  parseUsgsShakeMapSummary,
  robustZScore,
  verifyBriefingWithDevilsAdvocate,
} from '../src/services/thesis/agents/index.ts';

const node = (id: string) => THESIS_NODES.find((n) => n.id === id)!;
const T0 = Date.UTC(2024, 3, 2, 23, 58);

describe('RS4 Sentinella ShakeMap (#203)', () => {
  it('parses USGS ShakeMap GeoJSON product properties', () => {
    const summary = parseUsgsShakeMapSummary({
      id: 'us7000m9g4',
      properties: {
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000m9g4',
        products: {
          shakemap: [{ properties: { eventid: 'us7000m9g4', maxmmi: '7.62', maxpga: '42.1', maxpgv: '38.4', version: '8' } }],
        },
      },
    });
    assert.ok(summary);
    assert.equal(summary.eventId, 'us7000m9g4');
    assert.equal(summary.maxMmi, 7.62);
    assert.equal(summary.maxPga, 42.1);
    assert.equal(summary.version, '8');
    assert.equal(parseUsgsShakeMapSummary({ properties: {} }), null);
  });

  it('compares observed ShakeMap MMI with Allen et al. (2012) IPE and detects gate flip', () => {
    const event: TriggerEvent = {
      id: 'us7000m9g4',
      kind: 'earthquake',
      source: 'USGS',
      title: 'Hualien',
      lat: 23.8356,
      lon: 121.5976,
      time: T0,
      magnitude: 7.4,
      magnitudeType: 'Mw',
      depthKm: 40,
    };
    const hsinchu = node('hsinchu');
    const above = compareShakeMapWithIpe(hsinchu, event, 5.4);
    assert.equal(above.source, 'usgs-shakemap');
    assert.equal(above.predictedGate, true);
    assert.equal(above.effectiveGate, true);
    assert.equal(above.gateChanged, false);

    const attenuated = compareShakeMapWithIpe(hsinchu, event, 4.4);
    assert.equal(attenuated.predictedGate, true);
    assert.equal(attenuated.effectiveGate, false);
    assert.equal(attenuated.gateChanged, true);
  });
});

describe('RS4 Cartografo della Fornitura (#204)', () => {
  it('computes bilateral mirror gaps and flags asymmetric flows', () => {
    const under = computeMirrorGap(1_000_000, 650_000);
    assert.equal(under.direction, 'under-reported-import');
    assert.equal(under.suspicious, true);
    assert.ok(Math.abs(under.relativeGap! - 0.35) < 1e-9);

    const balanced = computeMirrorGap(1_000_000, 980_000);
    assert.equal(balanced.direction, 'balanced');
    assert.equal(balanced.suspicious, false);
  });

  it('detects monthly frontier anomalies on value and unit value using robust Z-score', () => {
    const baseline = Array.from({ length: 36 }, (_, idx) => ({
      month: `2021-${String((idx % 12) + 1).padStart(2, '0')}`,
      valueEur: 100_000 + (idx % 3) * 5_000,
      quantityKg: 10_000,
      originShare: 0.2 + (idx % 3) * 0.01,
    }));
    const series = [
      ...baseline,
      { month: '2024-05', valueEur: 280_000, quantityKg: 10_000, originShare: 0.48 },
    ];
    const analyzed = analyzeMonthlyTradeSeries(series, { baselineMonths: 36, robustZThreshold: 3.0 });
    const last = analyzed.at(-1)!;
    assert.equal(last.anyAnomalous, true);
    assert.ok(last.triggers.includes('value'));
    assert.ok(last.triggers.includes('unit-value'));
    assert.ok(last.triggers.includes('origin-share'));

    assert.equal(robustZScore(10, [], 3.0).z, null);
  });
});

describe('RS4 Analista Doganale & Avvocato del Diavolo (#206)', () => {
  const imports: PartnerImports = { hs: '8542', year: 2022, extraEuEur: 100, byPartner: { TW: 22, MY: 18, CN: 12 } };
  const customs = { hs: '8542', channels: ['origin', 'classification'], validFrom: 0 };
  const ev: TriggerEvent[] = [
    { id: 'emsc-hualien', kind: 'earthquake', source: 'EMSC', title: 'Hualien', lat: 23.8356, lon: 121.5976, time: T0, magnitude: 7.4, magnitudeType: 'Mw', depthKm: 40 },
    { id: 'usgs-hualien', kind: 'earthquake', source: 'USGS', title: 'Hualien', lat: 23.82, lon: 121.56, time: T0, magnitude: 7.4, magnitudeType: 'mww', depthKm: 40 },
  ];

  it('builds a PASS briefing when multi-catalogue evidence and CELEX citations are present', () => {
    const assessment = assessAt({ node: node('hsinchu'), hs: '8542', events: ev, imports, customs }, T0 + 2 * 3_600_000, 'EMSC');
    const briefing = buildCustomsBriefing({
      assessment,
      measures: [{ id: 'eu-chpl-2024', reference: 'EU CHPL Tier 1 (Feb 2024)', celex: null, statusCode: 'verificata', channels: ['origin', 'classification'] }],
      comextYear: 2022,
    });
    const verdict = verifyBriefingWithDevilsAdvocate(briefing);
    assert.equal(verdict.status, 'PASS');
    assert.equal(briefing.advisoryOnly, true);
    assert.equal(briefing.humanApprovalRequired, true);
    assert.equal(verdict.violations.length, 0);
  });

  it('downgrades single-catalogue or ShakeMap-attenuated alerts and rejects uncited claims', () => {
    const assessment = assessAt({ node: node('hsinchu'), hs: '8542', events: [ev[0]!], imports, customs }, T0 + 2 * 3_600_000, 'EMSC');
    const shakemap = compareShakeMapWithIpe(node('hsinchu'), ev[0]!, 4.2);
    const briefing = buildCustomsBriefing({
      assessment,
      shakemap,
      measures: [{ id: 'eu-chpl-2024', reference: 'EU CHPL Tier 1', celex: null, statusCode: 'verificata', channels: ['origin', 'classification'] }],
    });
    const downgraded = verifyBriefingWithDevilsAdvocate(briefing, { shakemap });
    assert.equal(downgraded.status, 'DOWNGRADED');
    assert.equal(downgraded.counterEvidence.length, 2);

    const uncited = { ...briefing, claims: [{ statement: 'Unsupported claim', evidence: [] }] };
    const rejected = verifyBriefingWithDevilsAdvocate(uncited);
    assert.equal(rejected.status, 'REJECTED');
  });
});

describe('RS4 Prototipo PCRA su Hsinchu (#207)', () => {
  it('computes annual alert rate, Poisson exceedance probability, and enforces boundary conditions', () => {
    const out = computePcraExceedance(HSINCHU_PCRA_REFERENCE);
    assert.ok(out.alertRatePerYear > 0.4 && out.alertRatePerYear < 0.45);
    assert.ok(out.pAtLeastOneAlert > 0.3 && out.pAtLeastOneAlert < 0.4);
    assert.ok(out.returnPeriodYears! > 2 && out.returnPeriodYears! < 3);

    const zeroLink = computePcraExceedance({ ...HSINCHU_PCRA_REFERENCE, link: 0 });
    assert.equal(zeroLink.alertRatePerYear, 0);
    assert.equal(zeroLink.returnPeriodYears, null);
  });
});
