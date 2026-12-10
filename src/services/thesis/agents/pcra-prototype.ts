/**
 * Risk Sentinel 4.0 — Probabilistic Customs Risk Assessment (`#187`, `#207`):
 *
 * Translates Poisson hazard exceedance rates (lambda * P(I >= threshold)) at a
 * supply node into expected annual border-alert frequencies and return periods
 * decomposed transparently across L, S, and C (prototype calibrated on Hsinchu).
 */

export interface PcraInput {
  nodeId: string;
  hs: string;
  /** Node-good structural link (0 excludes induced risk). */
  link: 0 | 1;
  /** Annual declustered trigger rate (events/year within 300 km). */
  lambdaPerYear: number;
  /** Conditional probability P(MMI >= theta_H | trigger occurs). */
  pIntensityExceedsThreshold: number;
  /** Supply vulnerability S in [0, 1]. */
  supplyVulnerability: number;
  /** Customs vulnerability C in [0, 1]. */
  customsVulnerability: number;
  /** Evaluation horizon in years (default 1). */
  horizonYears?: number;
}

export interface PcraResult {
  nodeId: string;
  hs: string;
  horizonYears: number;
  alertRatePerYear: number;
  expectedAlerts: number;
  pAtLeastOneAlert: number;
  returnPeriodYears: number | null;
  /** Decomposed workload indicator = alertRatePerYear * sqrt(S * C), never a weighted risk score. */
  expectedAlertLoadIndex: number;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export function computePcraExceedance(input: PcraInput): PcraResult {
  const horizonYears = input.horizonYears ?? 1;
  if (
    input.link === 0 ||
    input.lambdaPerYear <= 0 ||
    input.pIntensityExceedsThreshold <= 0 ||
    input.supplyVulnerability <= 0 ||
    input.customsVulnerability <= 0 ||
    horizonYears <= 0
  ) {
    return {
      nodeId: input.nodeId,
      hs: input.hs,
      horizonYears: Math.max(0, horizonYears),
      alertRatePerYear: 0,
      expectedAlerts: 0,
      pAtLeastOneAlert: 0,
      returnPeriodYears: null,
      expectedAlertLoadIndex: 0,
    };
  }

  const pCond = clamp01(input.pIntensityExceedsThreshold);
  const s = clamp01(input.supplyVulnerability);
  const c = clamp01(input.customsVulnerability);
  const alertRatePerYear = input.lambdaPerYear * pCond;
  const expectedAlerts = alertRatePerYear * horizonYears;
  const pAtLeastOneAlert = 1 - Math.exp(-expectedAlerts);
  const returnPeriodYears = 1 / alertRatePerYear;
  const expectedAlertLoadIndex = alertRatePerYear * Math.sqrt(s * c);

  return {
    nodeId: input.nodeId,
    hs: input.hs,
    horizonYears,
    alertRatePerYear,
    expectedAlerts,
    pAtLeastOneAlert,
    returnPeriodYears,
    expectedAlertLoadIndex,
  };
}

/**
 * Reference Hsinchu semiconductor prototype fixture grounded in Chapter 3
 * verified ISC-GEM/GSA Hsinchu parameters (300 km radius, Mw >= 5.6 complete
 * 1964-2021, chips threshold MMI >= V, Comext 2024 HS 8542, CHPL customs layer).
 */
export const HSINCHU_PCRA_REFERENCE: Readonly<PcraInput> = {
  nodeId: 'hsinchu',
  hs: '8542',
  link: 1,
  lambdaPerYear: 0.92,
  pIntensityExceedsThreshold: 0.46,
  supplyVulnerability: 0.16,
  customsVulnerability: 2 / 3,
  horizonYears: 1,
};
