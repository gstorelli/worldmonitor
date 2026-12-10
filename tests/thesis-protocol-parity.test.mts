import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';
import { PROTOCOL_V0_1, PROTOCOL_V1_0, nodeActiveDays, nodeThreshold } from '../src/config/thesis-protocol.ts';
import { NODE_HAZARD_RADIUS_KM } from '../src/config/node-hazards.ts';
import { STRAIT_CORRIDOR_EXPOSURE, THESIS_NODES, TRIGGER_WORKING_RULES, nodeIntensityThreshold } from '../src/config/thesis-model.ts';
import * as engine from '../src/services/thesis/engine.ts';

const yaml = parse(readFileSync(new URL('../research/replay/protocol.yaml', import.meta.url), 'utf8'));

describe('thesis protocol: PROTOCOL_V1_0 mirrors research/replay/protocol.yaml', () => {
  it('hazard and availability parameters', () => {
    assert.equal(yaml.hazard.radius_km, PROTOCOL_V1_0.radiusKm);
    assert.equal(yaml.hazard.intensity_threshold.default, PROTOCOL_V1_0.intensityThreshold.default);
    assert.equal(yaml.hazard.intensity_threshold.chips, PROTOCOL_V1_0.intensityThreshold.chips);
    assert.equal(yaml.hazard.intensity_to_unit.zero_at, PROTOCOL_V1_0.intensityToUnit.zeroAt);
    assert.equal(yaml.hazard.intensity_to_unit.one_at, PROTOCOL_V1_0.intensityToUnit.oneAt);
    assert.deepEqual(yaml.hazard.gdacs_to_unit, PROTOCOL_V1_0.gdacsToUnit);
    assert.equal(yaml.availability.earthquake_latency_hours, PROTOCOL_V1_0.earthquakeLatencyHours);
    assert.equal(yaml.hazard.active_days.primary, PROTOCOL_V1_0.activeDays);
    assert.equal(yaml.hazard.active_days.default, PROTOCOL_V1_0.activeDaysByNodeType.default);
    assert.equal(yaml.hazard.active_days.chips, PROTOCOL_V1_0.activeDaysByNodeType.chips);
  });

  it('is frozen as v1.0', () => {
    assert.equal(yaml.status, 'frozen');
    assert.equal(yaml.version, '1.0');
  });
});

describe('thesis protocol: one source for the platform and the engine', () => {
  it('engine re-exports the same objects', () => {
    assert.equal(engine.PROTOCOL_V1_0, PROTOCOL_V1_0);
    assert.equal(engine.PROTOCOL_V0_1, PROTOCOL_V0_1);
    assert.equal(PROTOCOL_V0_1, PROTOCOL_V1_0);
  });

  it('trigger working rules derive from the protocol', () => {
    assert.equal(TRIGGER_WORKING_RULES.radiusKm, PROTOCOL_V1_0.radiusKm);
    assert.deepEqual(TRIGGER_WORKING_RULES.intensityThreshold, PROTOCOL_V1_0.intensityThreshold);
    assert.equal(NODE_HAZARD_RADIUS_KM, PROTOCOL_V1_0.radiusKm);
  });

  it('nodeThreshold & nodeActiveDays: chips threshold (5) and 3-day window for HS 8542 nodes', () => {
    for (const n of THESIS_NODES) {
      const isChip = n.goods.includes('8542');
      const expectedTh = isChip ? 5 : 6;
      const expectedDays = isChip ? 3 : 7;
      assert.equal(nodeThreshold(n), expectedTh, n.id);
      assert.equal(nodeIntensityThreshold(n), expectedTh, n.id);
      assert.equal(nodeThreshold(n, TRIGGER_WORKING_RULES), expectedTh, n.id);
      assert.equal(nodeActiveDays(n), expectedDays, n.id);
    }
    assert.equal(nodeThreshold({}), PROTOCOL_V1_0.intensityThreshold.default);
    assert.equal(nodeActiveDays({}), PROTOCOL_V1_0.activeDaysByNodeType.default);
    assert.equal(nodeThreshold({ goods: ['8542'] }, { intensityThreshold: { default: 7, chips: 4 } }), 4);
  });

  it('every strait in THESIS_NODES has a sourced STRAIT_CORRIDOR_EXPOSURE entry (#175)', () => {
    for (const n of THESIS_NODES.filter((x) => x.kind !== 'production')) {
      const entry = STRAIT_CORRIDOR_EXPOSURE[n.id];
      assert.ok(entry, `missing strait exposure for ${n.id}`);
      assert.ok(entry.goods.length > 0 && entry.origins.length > 0 && entry.source.length > 0);
    }
  });

  it('supplyFromIndicators is the mean used by supplyTerm', () => {
    assert.equal(engine.supplyFromIndicators(0.4, 0.2), (0.4 + 0.2) / 2);
    const imports = { hs: '8542', year: 2022, extraEuEur: 100, byPartner: { TW: 20, MY: 20, CN: 10 } };
    const s = engine.supplyTerm(imports, ['TW']);
    assert.equal(s.s, engine.supplyFromIndicators(s.share!, s.hhi!));
  });
});
