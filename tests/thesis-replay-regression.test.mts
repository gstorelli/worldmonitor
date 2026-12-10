import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import policyRegistry from '../data/policy-registry.json' with { type: 'json' };
import { THESIS_NODES } from '../src/config/thesis-model.ts';
import { PROTOCOL_V1_0, assessAt, nodeActiveDays, type PartnerImports } from '../src/services/thesis/engine.ts';
import { customsAsOf, toEngineCustoms } from '../src/services/thesis/customs-registry.ts';
import type { TriggerEvent } from '../src/services/thesis/risk-chain.ts';

const node = (id: string) => THESIS_NODES.find((n) => n.id === id)!;
const DAY_MS = 86_400_000;

describe('CI replay regression gate (#207): protocollo-anno2-v1 invariants', () => {
  const T_APR2 = Date.UTC(2024, 3, 2, 23, 58);
  const imports8542: PartnerImports = {
    hs: '8542',
    year: 2022,
    extraEuEur: 37_600_000_000,
    byPartner: { TW: 8_196_800_000, MY: 6_580_000_000, CN: 4_399_200_000 },
  };
  const hualienEvents: TriggerEvent[] = [
    {
      id: 'hualien-mw-74',
      kind: 'earthquake',
      source: 'EMSC',
      title: 'Hualien Mw 7.4',
      lat: 23.8356,
      lon: 121.5976,
      time: T_APR2,
      magnitude: 7.4,
      magnitudeType: 'Mw',
      depthKm: 40,
    },
    {
      id: 'hualien-mb-non-gating',
      kind: 'earthquake',
      source: 'EMSC',
      title: 'Hsinchu local mb 6.2 (non-Mw)',
      lat: 24.78,
      lon: 121.0,
      time: T_APR2 + 4 * 3_600_000,
      magnitude: 6.2,
      magnitudeType: 'mb',
      depthKm: 10,
    },
  ];

  it('Hualien April 2024 replay keeps Mw-only gate, 3-day chips window, and dated CHPL customs layer', () => {
    const tAssess = T_APR2 + 2 * 3_600_000;
    const customs = toEngineCustoms(customsAsOf(policyRegistry, '8542', tAssess), '8542', { fallback: 'none' });
    const active = assessAt({ node: node('hsinchu'), hs: '8542', events: hualienEvents, imports: imports8542, customs }, tAssess, 'EMSC');
    assert.equal(active.link, 1);
    assert.equal(active.hazard?.gate, true);
    assert.equal(active.hazard?.eventId, 'hualien-mw-74', 'non-Mw mb event must not override gating Mw event');
    assert.ok(active.f1! > 0 && active.f2! > 0 && active.r0! > 0);
    assert.equal(active.missing.length, 0);

    // Chip fab activeDays = 3 (#174): closed at +4 days (vs 7 days for non-chips nodes)
    assert.equal(nodeActiveDays(node('hsinchu'), PROTOCOL_V1_0), 3);
    assert.equal(nodeActiveDays(node('morowali'), PROTOCOL_V1_0), 7);
    const closed = assessAt({ node: node('hsinchu'), hs: '8542', events: hualienEvents, imports: imports8542, customs }, T_APR2 + 4 * DAY_MS, 'EMSC');
    assert.equal(closed.f1, 0);
    assert.equal(closed.f2, 0);
    assert.ok(closed.r0! > 0, 'R0 remains positive with zero hazard (documented flaw)');
  });

  it('non-production straits are not computable in strict mode and computable in corridor mode (#175)', () => {
    const suez = node('suez');
    const tSuez = Date.UTC(2024, 5, 1);
    const imports2709: PartnerImports = {
      hs: '2709',
      year: 2022,
      extraEuEur: 1_000,
      byPartner: { SA: 250, IQ: 150, NO: 300 },
    };
    const customs = toEngineCustoms(customsAsOf(policyRegistry, '2709', tSuez), '2709', { fallback: 'none' });

    const strict = assessAt({ node: suez, hs: '2709', events: [], imports: imports2709, customs, straitCorridorMode: 'strict' }, tSuez, 'EMSC');
    assert.equal(strict.link, null);
    assert.equal(strict.f1, null);
    assert.ok(strict.missing.includes('link') && strict.missing.includes('supply'));

    const corridor = assessAt({ node: suez, hs: '2709', events: [], imports: imports2709, customs, straitCorridorMode: 'corridor' }, tSuez, 'EMSC');
    assert.equal(corridor.link, 1);
    assert.ok(corridor.supply.s !== null && corridor.supply.share! > 0.35);
    assert.equal(corridor.f1, 0, 'without a trigger even corridor mode yields zero F1');
    assert.ok(corridor.r0! > 0);
  });

  it('keeps all 23 policy-registry entries verified (0 da-verificare remaining)', () => {
    const unverified = policyRegistry.entries.filter((e) => e.statusCode === 'da-verificare');
    assert.deepEqual(unverified.map((e) => e.id), []);
  });
});
