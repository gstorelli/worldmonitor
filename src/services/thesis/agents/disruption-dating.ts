/**
 * PortWatch Chokepoint Disruption Dating & Delta Sensitivity (`protocol.yaml` v1.0, #202).
 *
 * Implements the exact deterministic disruption-dating algorithm frozen in
 * Year-2 protocol §3:
 *  - 7-day trailing average `x_n(t)` (removes weekly port-call cycle);
 *  - trailing median baseline `b_n(t)` over `[t - 70, t - 14]`;
 *  - onset when `x_n(t) < (1 - delta) * b_n(t)` for 3 consecutive days;
 *  - hysteresis recovery when `x_n(t) >= (1 - delta / 2) * b_n(t)` for 3 consecutive days.
 */

export interface DailyTransitPoint {
  /** ISO date YYYY-MM-DD */
  date: string;
  total: number;
}

export interface DisruptionDatingOptions {
  smoothingDays?: number;
  baselineFromDays?: number;
  baselineToDays?: number;
  delta?: number;
  persistenceDays?: number;
  recoveryFraction?: number;
  recoveryDays?: number;
  /**
   * `trailing-median` (default, primary) or `same-weeks-previous-years` (protocol
   * sensitivity): median of x_n over the 7 days centred on the same weekday 52 and
   * 104 weeks before (for `baselineYears` = 2). The days without the full number
   * of previous years have no baseline and are not dated.
   */
  baselineKind?: 'trailing-median' | 'same-weeks-previous-years';
  baselineYears?: number;
}

export interface DisruptionEpisode {
  startDate: string;
  endDate: string;
  durationDays: number;
  baselineAtOnset: number;
  minValue: number;
  minRatio: number;
  peakDropPct: number;
}

export interface DeltaSensitivitySummary {
  delta: number;
  episodeCount: number;
  totalDisruptedDays: number;
  episodes: DisruptionEpisode[];
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Detects sustained transit-activity drops from a daily PortWatch series ordered
 * chronologically (YYYY-MM-DD). Missing/non-finite entries are ignored safely.
 */
export function detectDisruptions(
  rawSeries: readonly DailyTransitPoint[],
  opts: DisruptionDatingOptions = {},
): DisruptionEpisode[] {
  const smoothingDays = opts.smoothingDays ?? 7;
  const fromDays = opts.baselineFromDays ?? 70;
  const toDays = opts.baselineToDays ?? 14;
  const delta = opts.delta ?? 0.25;
  const persistenceDays = opts.persistenceDays ?? 3;
  const recoveryFraction = opts.recoveryFraction ?? 0.5;
  const recoveryDays = opts.recoveryDays ?? 3;
  const sameWeeks = opts.baselineKind === 'same-weeks-previous-years';
  const baselineYears = opts.baselineYears ?? 2;

  const series = rawSeries
    .filter((p) => typeof p.date === 'string' && Number.isFinite(p.total) && p.total >= 0)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (series.length < fromDays + 1) return [];

  const smoothed: (number | null)[] = series.map((_, i) => {
    if (i + 1 < smoothingDays) return null;
    let sum = 0;
    for (let k = i - smoothingDays + 1; k <= i; k++) sum += series[k]!.total;
    return sum / smoothingDays;
  });

  const episodes: DisruptionEpisode[] = [];
  let inEpisode = false;
  let epStartIdx = -1;
  let epBaseline = 0;
  let epMinVal = Infinity;
  let epMinRatio = Infinity;
  let consecBelow = 0;
  let consecAbove = 0;

  for (let i = fromDays; i < series.length; i++) {
    const x = smoothed[i];
    if (x === null || x === undefined) continue;

    const baseSlice: number[] = [];
    const addBaseline = (from: number, to: number) => {
      for (let k = from; k <= to; k++) {
        const bVal = smoothed[k];
        if (bVal !== null && bVal !== undefined && Number.isFinite(bVal)) baseSlice.push(bVal);
      }
    };
    if (sameWeeks) {
      if (i - 364 * baselineYears - 3 < 0) continue;
      for (let y = 1; y <= baselineYears; y++) addBaseline(i - 364 * y - 3, i - 364 * y + 3);
    } else {
      addBaseline(i - fromDays, i - toDays);
    }
    if (baseSlice.length < (sameWeeks ? 7 * baselineYears : 14)) continue;
    const b = median(baseSlice);
    if (!(b > 0)) continue;

    const onsetCut = (1 - delta) * b;
    const recoverCut = (1 - delta * recoveryFraction) * b;
    const ratio = x / b;

    if (!inEpisode) {
      if (x < onsetCut) {
        consecBelow++;
        if (consecBelow >= persistenceDays) {
          inEpisode = true;
          epStartIdx = i - persistenceDays + 1;
          epBaseline = b;
          epMinVal = Math.min(
            ...Array.from({ length: persistenceDays }, (_, idx) => smoothed[epStartIdx + idx] ?? x),
          );
          epMinRatio = Math.min(ratio, epMinVal / b);
          consecAbove = 0;
        }
      } else {
        consecBelow = 0;
      }
    } else {
      epMinVal = Math.min(epMinVal, x);
      epMinRatio = Math.min(epMinRatio, ratio);
      if (x >= recoverCut) {
        consecAbove++;
        if (consecAbove >= recoveryDays) {
          const epEndIdx = i - recoveryDays + 1;
          episodes.push({
            startDate: series[epStartIdx]!.date,
            endDate: series[Math.max(epStartIdx, epEndIdx)]!.date,
            durationDays: Math.max(1, epEndIdx - epStartIdx + 1),
            baselineAtOnset: epBaseline,
            minValue: epMinVal,
            minRatio: epMinRatio,
            peakDropPct: (1 - epMinRatio) * 100,
          });
          inEpisode = false;
          consecBelow = 0;
          consecAbove = 0;
        }
      } else {
        consecAbove = 0;
      }
    }
  }

  if (inEpisode && epStartIdx >= 0) {
    const endIdx = series.length - 1;
    episodes.push({
      startDate: series[epStartIdx]!.date,
      endDate: series[endIdx]!.date,
      durationDays: endIdx - epStartIdx + 1,
      baselineAtOnset: epBaseline,
      minValue: epMinVal,
      minRatio: epMinRatio,
      peakDropPct: (1 - epMinRatio) * 100,
    });
  }

  return episodes;
}

export function runDeltaSensitivity(
  series: readonly DailyTransitPoint[],
  deltas: readonly number[] = [0.15, 0.25, 0.35],
  opts: Omit<DisruptionDatingOptions, 'delta'> = {},
): DeltaSensitivitySummary[] {
  return deltas.map((delta) => {
    const episodes = detectDisruptions(series, { ...opts, delta });
    return {
      delta,
      episodeCount: episodes.length,
      totalDisruptedDays: episodes.reduce((acc, ep) => acc + ep.durationDays, 0),
      episodes,
    };
  });
}
