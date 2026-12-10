import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NODE_HAZARDS, NODE_HAZARD_RADIUS_KM } from '../src/config/node-hazards.ts';
import { CLIMATE_ZONES } from '../scripts/_climate-zones.mjs';
import { haversineKm } from '../src/services/thesis/risk-chain.ts';

describe('ERA5 climate zones node coverage (#148, #139)', () => {
  it('places every thesis critical node within 300 km of at least one CLIMATE_ZONES point', () => {
    for (const node of NODE_HAZARDS) {
      let minKm = Infinity;
      let nearestZone = '';
      for (const z of CLIMATE_ZONES) {
        const d = haversineKm(node.lat, node.lon, z.lat, z.lon);
        if (d < minKm) {
          minKm = d;
          nearestZone = z.name;
        }
      }
      assert.ok(
        minKm <= NODE_HAZARD_RADIUS_KM,
        `${node.id} nearest climate zone (${nearestZone}) is ${minKm.toFixed(1)} km away (> ${NODE_HAZARD_RADIUS_KM} km)`,
      );
    }
  });
});
