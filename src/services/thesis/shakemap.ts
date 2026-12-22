/**
 * Pairs a trigger event (EMSC catalogue) with its USGS ShakeMap and compares
 * the intensity at the nodes with the expected one. Pure logic, no fetch.
 *
 * Shown side by side only: the comparison never changes the state of a node,
 * which keeps following the expected intensity (Allen et al. 2012) and the gate
 * rule of risk-chain.ts.
 */
import type { ThesisNode } from '@/config/thesis-model';
import { PROTOCOL_V1_0 } from '@/config/thesis-protocol';
import { compareShakeMapWithIpe } from './agents/shakemap-sentinel';
import { haversineKm, type TriggerEvent } from './risk-chain';

export interface ShakeMapRecord {
  usgsId: string;
  time: number;
  lat: number;
  lon: number;
  mag: number | null;
  url: string | null;
  version: string | null;
  /** As written by USGS in the grid (for example AUTOMATIC, REVIEWED, RELEASED). */
  mapStatus: string | null;
  processedAt: string | null;
  /** Intensity interpolated at the node; null = node outside the map. */
  nodes: Array<{ id: string; mmi: number | null }>;
  /** Set when the map exists but could not be read. */
  error?: string;
}

export interface ShakeMapFeed {
  status: 'ok' | 'stale' | 'unavailable';
  generatedAt: string | null;
  events: ShakeMapRecord[];
}

export const SHAKEMAP_UNAVAILABLE: ShakeMapFeed = { status: 'unavailable', generatedAt: null, events: [] };

/** Same event in two catalogues: working tolerances on origin time and epicentre. */
export const SAME_EVENT = { seconds: 30, km: 100 } as const;

/** The ShakeMap of an event, or null when none or more than one could be it. */
export function findShakeMap(event: TriggerEvent, records: readonly ShakeMapRecord[]): ShakeMapRecord | null {
  if (event.kind !== 'earthquake') return null;
  const sameId = records.find((r) => event.id === `usgs-${r.usgsId}`);
  if (sameId) return sameId;
  const near = records.filter(
    (r) => Math.abs(r.time - event.time) <= SAME_EVENT.seconds * 1000 && haversineKm(r.lat, r.lon, event.lat, event.lon) <= SAME_EVENT.km,
  );
  return near.length === 1 ? near[0]! : null;
}

export interface NodeIntensity {
  nodeId: string;
  distanceKm: number;
  /** Expected intensity, Allen et al. (2012). */
  expected: number | null;
  /** ShakeMap intensity at the node; null without a readable map covering it. */
  shakemap: number | null;
  delta: number | null;
}

/** Expected and ShakeMap intensity of one earthquake at every node in the working radius, nearest first. */
export function intensitiesAtNodes(event: TriggerEvent, nodes: readonly ThesisNode[], record: ShakeMapRecord | null): NodeIntensity[] {
  if (event.kind !== 'earthquake') return [];
  return nodes
    .map((node) => compareShakeMapWithIpe(node, event, record?.nodes.find((n) => n.id === node.id)?.mmi ?? null))
    .filter((c) => c.distanceKm <= PROTOCOL_V1_0.radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .map((c) => ({ nodeId: c.nodeId, distanceKm: c.distanceKm, expected: c.predictedMmi, shakemap: c.observedMmi, delta: c.deltaMmi }));
}
