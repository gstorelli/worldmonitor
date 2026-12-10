/**
 * Risk Sentinel 4.0 — Supply Cartographer (`#204`, `#72`):
 *
 * Computes bilateral Comext mirror gaps (partner-reported exports to the EU vs
 * EU-reported imports from the partner) and robust MAD Z-scores on monthly
 * trade value, origin share, and unit value (`EUR / kg`) using public data only.
 */

export type MirrorDirection = 'under-reported-import' | 'over-reported-import' | 'balanced' | 'unavailable';

export interface MirrorGapResult {
  partnerExportEur: number;
  euImportEur: number;
  gapEur: number | null;
  relativeGap: number | null;
  direction: MirrorDirection;
  suspicious: boolean;
}

export interface RobustZResult {
  median: number | null;
  mad: number | null;
  z: number | null;
  anomalous: boolean;
}

export interface MonthlyTradePoint {
  /** YYYY-MM */
  month: string;
  valueEur: number;
  quantityKg: number | null;
  /** Origin share in extra-EU imports `[0, 1]`. */
  originShare: number | null;
}

export interface MonthlyTradeAnomaly {
  month: string;
  unitValueEurPerKg: number | null;
  valueZ: RobustZResult;
  originShareZ: RobustZResult;
  unitValueZ: RobustZResult;
  anyAnomalous: boolean;
  triggers: Array<'value' | 'origin-share' | 'unit-value'>;
}

/** Normalised MAD scale factor matching a normal distribution's standard deviation. */
const MAD_SCALE = 1.4826;

export function computeMirrorGap(
  partnerExportEur: number,
  euImportEur: number,
  thresholdRatio = 0.15,
): MirrorGapResult {
  if (!Number.isFinite(partnerExportEur) || !Number.isFinite(euImportEur) || partnerExportEur < 0 || euImportEur < 0) {
    return {
      partnerExportEur,
      euImportEur,
      gapEur: null,
      relativeGap: null,
      direction: 'unavailable',
      suspicious: false,
    };
  }
  const denom = Math.max(partnerExportEur, euImportEur);
  if (denom === 0) {
    return { partnerExportEur, euImportEur, gapEur: 0, relativeGap: 0, direction: 'balanced', suspicious: false };
  }
  const gapEur = partnerExportEur - euImportEur;
  const relativeGap = gapEur / denom;
  const absRatio = Math.abs(relativeGap);
  const direction: MirrorDirection =
    absRatio < 0.05 ? 'balanced' : gapEur > 0 ? 'under-reported-import' : 'over-reported-import';
  return {
    partnerExportEur,
    euImportEur,
    gapEur,
    relativeGap,
    direction,
    suspicious: absRatio >= thresholdRatio,
  };
}

function medianOf(sorted: readonly number[]): number {
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Robust Z-score (`0.6745 * (x - median) / MAD`, equivalently `(x - median) / (1.4826 * MAD)`).
 * Returns `anomalous = false` and `z = null` when the baseline is empty or degenerate (`MAD === 0` and `x === median`).
 */
export function robustZScore(value: number | null, baselineSeries: readonly number[], threshold = 3.0): RobustZResult {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { median: null, mad: null, z: null, anomalous: false };
  }
  const clean = baselineSeries.filter((v) => Number.isFinite(v));
  if (clean.length === 0) {
    return { median: null, mad: null, z: null, anomalous: false };
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const median = medianOf(sorted);
  const absDevs = clean.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = medianOf(absDevs);
  if (mad === 0) {
    return { median, mad: 0, z: value === median ? 0 : null, anomalous: value !== median };
  }
  const z = (value - median) / (MAD_SCALE * mad);
  return { median, mad, z, anomalous: Math.abs(z) >= threshold };
}

/**
 * Evaluates a chronologically ordered monthly Comext series for frontier
 * lead-time anomalies (`value`, `originShare`, `unitValue`) using a trailing
 * `baselineMonths` window (default 36 months, `robustZ >= 3.0`, per `protocol.yaml`).
 */
export function analyzeMonthlyTradeSeries(
  points: readonly MonthlyTradePoint[],
  opts: { baselineMonths?: number; robustZThreshold?: number } = {},
): MonthlyTradeAnomaly[] {
  const baselineMonths = opts.baselineMonths ?? 36;
  const threshold = opts.robustZThreshold ?? 3.0;
  const out: MonthlyTradeAnomaly[] = [];

  for (let i = 0; i < points.length; i++) {
    const cur = points[i]!;
    const unitValue =
      typeof cur.quantityKg === 'number' && cur.quantityKg > 0 && Number.isFinite(cur.valueEur)
        ? cur.valueEur / cur.quantityKg
        : null;
    const windowStart = Math.max(0, i - baselineMonths);
    const prev = points.slice(windowStart, i);

    const valueZ = robustZScore(cur.valueEur, prev.map((p) => p.valueEur), threshold);
    const originShareZ = robustZScore(
      cur.originShare,
      prev.map((p) => p.originShare).filter((x): x is number => typeof x === 'number'),
      threshold,
    );
    const unitBaselines = prev
      .map((p) => (typeof p.quantityKg === 'number' && p.quantityKg > 0 ? p.valueEur / p.quantityKg : null))
      .filter((x): x is number => typeof x === 'number');
    const unitValueZ = robustZScore(unitValue, unitBaselines, threshold);

    const triggers: Array<'value' | 'origin-share' | 'unit-value'> = [];
    if (valueZ.anomalous) triggers.push('value');
    if (originShareZ.anomalous) triggers.push('origin-share');
    if (unitValueZ.anomalous) triggers.push('unit-value');

    out.push({
      month: cur.month,
      unitValueEurPerKg: unitValue,
      valueZ,
      originShareZ,
      unitValueZ,
      anyAnomalous: triggers.length > 0,
      triggers,
    });
  }
  return out;
}
