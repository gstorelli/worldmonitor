/**
 * Risk Sentinel 4.0 — Seismic Sentinel + USGS ShakeMap integration (#203, P3-07).
 *
 * Replaces or corroborates the Allen, Wald & Worden (2012) empirical intensity
 * prediction equation with observed USGS ShakeMap Macroseismic Intensity (MMI)
 * when available for an earthquake event near a critical node.
 */
import type { ThesisNode } from '@/config/thesis-model';
import { nodeThreshold, PROTOCOL_V1_0, type EngineParams } from '@/config/thesis-protocol';
import { expectedIntensityAt, haversineKm, isMomentMagnitude, type TriggerEvent } from '../risk-chain';

export interface ShakeMapSummary {
  eventId: string;
  maxMmi: number;
  maxPga: number | null;
  maxPgv: number | null;
  version: string | null;
  url: string | null;
}

export interface ShakeMapComparison {
  nodeId: string;
  eventId: string;
  distanceKm: number;
  threshold: number;
  predictedMmi: number | null;
  observedMmi: number | null;
  effectiveMmi: number | null;
  deltaMmi: number | null;
  source: 'usgs-shakemap' | 'ipe-allen-2012' | 'unavailable';
  predictedGate: boolean;
  effectiveGate: boolean;
  gateChanged: boolean;
}

function toFiniteNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/**
 * Extracts ShakeMap summary metrics from a USGS ComCat GeoJSON event detail
 * payload (`properties.products.shakemap[0]`). Returns null when no ShakeMap
 * product with a valid `maxmmi` is present.
 */
export function parseUsgsShakeMapSummary(detailGeoJson: unknown): ShakeMapSummary | null {
  if (!detailGeoJson || typeof detailGeoJson !== 'object') return null;
  const record = detailGeoJson as { id?: unknown; properties?: { products?: { shakemap?: unknown[] }; url?: unknown } };
  const products = record.properties?.products?.shakemap;
  if (!Array.isArray(products) || products.length === 0) return null;

  const first = products[0] as { properties?: Record<string, unknown>; contents?: Record<string, { url?: unknown }> } | undefined;
  const props = first?.properties;
  if (!props || typeof props !== 'object') return null;

  const maxMmi = toFiniteNumber(props.maxmmi);
  if (maxMmi === null) return null;

  const eventId =
    (typeof props.eventid === 'string' && props.eventid) ||
    (typeof record.id === 'string' && record.id) ||
    'unknown';

  return {
    eventId,
    maxMmi,
    maxPga: toFiniteNumber(props.maxpga),
    maxPgv: toFiniteNumber(props.maxpgv),
    version: typeof props.version === 'string' ? props.version : typeof props.version === 'number' ? String(props.version) : null,
    url: typeof props['shakemap-url'] === 'string'
      ? props['shakemap-url']
      : typeof record.properties?.url === 'string'
        ? record.properties.url
        : null,
  };
}

/**
 * Compares the ShakeMap MMI at the node against the Allen et al. (2012) IPE
 * prediction and reports whether switching to it would flip the node gate.
 * `observedMmi` must be sampled from the grid at the node coordinates
 * (scripts/_shakemap.mjs): the event-wide `maxMmi` is the maximum of the map,
 * near the epicentre, and is not comparable with the intensity at a node.
 */
export function compareShakeMapWithIpe(
  node: Pick<ThesisNode, 'id' | 'lat' | 'lon'> & { goods?: readonly string[] },
  event: TriggerEvent,
  observedMmi: number | null,
  params: EngineParams = PROTOCOL_V1_0,
): ShakeMapComparison {
  const distanceKm = haversineKm(node.lat, node.lon, event.lat, event.lon);
  const threshold = nodeThreshold(node, params);
  const predicted = expectedIntensityAt(event, distanceKm);
  const predictedMmi = typeof predicted === 'number' && Number.isFinite(predicted) ? predicted : null;
  const validObserved = typeof observedMmi === 'number' && Number.isFinite(observedMmi) ? observedMmi : null;
  const effectiveMmi = validObserved ?? predictedMmi;

  const isMw = isMomentMagnitude(event.magnitudeType);
  const inRadius = distanceKm <= params.radiusKm;
  const predictedGate = isMw && inRadius && predictedMmi !== null && predictedMmi >= threshold;
  const effectiveGate = isMw && inRadius && effectiveMmi !== null && effectiveMmi >= threshold;

  return {
    nodeId: node.id,
    eventId: event.id,
    distanceKm,
    threshold,
    predictedMmi,
    observedMmi: validObserved,
    effectiveMmi,
    deltaMmi: validObserved !== null && predictedMmi !== null ? validObserved - predictedMmi : null,
    source: validObserved !== null ? 'usgs-shakemap' : predictedMmi !== null ? 'ipe-allen-2012' : 'unavailable',
    predictedGate,
    effectiveGate,
    gateChanged: predictedGate !== effectiveGate,
  };
}
