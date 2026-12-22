/**
 * `rs-core` — Independent Risk Sentinel Deterministic Core (`#116`).
 *
 * Exposes all pure, platform-agnostic Risk Sentinel modules (hazard catalogues,
 * six-layer engine, frozen Year-2 protocol v1.0, dated policy modulators, and
 * Risk Sentinel 4.0 deterministic agents) with zero dependencies on WorldMonitor
 * UI components, Clerk auth, Convex, or paywall gates (`tests/rs-core-isolation.test.mts`).
 */
export * from '@/config/node-hazards';
export * from '@/config/thesis-model';
export * from '@/config/thesis-protocol';
export * from '@/config/thesis-layers';
export * from '@/config/thesis-response';
export * from './risk-chain';
export * from './shakemap';
export {
  type AssessInputs,
  type Assessment,
  type CustomsAsOf,
  type HazardTerm,
  type PartnerImports,
  type TriggerSequence,
  assessAt,
  availableAt,
  customsTerm,
  evidenceCount,
  hazardOfSequence,
  intensityToUnit,
  originShare,
  sequencesGardnerKnopoff,
  supplierHhi,
  supplyFromIndicators,
  supplyTerm,
  windowGardnerKnopoff,
} from './engine';
export * from './customs-registry';
export * from './modulators';
export {
  type ChainResponse,
  type Direction,
  type GoodResponse,
  type IncentiveEffect,
  type ScenarioOutcome,
  channelsForGood,
  hypotheticalChain,
  hypotheticalTrigger,
  incentiveEffect,
  responsesForChain,
  scenarioOutcome,
} from './response';
export * from './agents/index';
export * from './replay-evaluation';
