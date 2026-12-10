/**
 * Risk Sentinel 4.0 — Evidence-Gated Customs Analyst & Devil's Advocate (`#206`).
 *
 * Enforces the two non-negotiable 4.0 invariants:
 *   1. AI never measures hazard or makes clearance decisions (`advisoryOnly: true`, `humanApprovalRequired: true`).
 *   2. Every statement cites at least one verifiable record (`EvidenceRef`), audited before release.
 */
import type { Assessment } from '../engine';
import type { MirrorGapResult } from './mirror-gap';
import type { ShakeMapComparison } from './shakemap-sentinel';

export type EvidenceKind = 'event' | 'shakemap' | 'comext' | 'portwatch' | 'policy_celex' | 'protocol';

export interface EvidenceRef {
  kind: EvidenceKind;
  id: string;
  source: string;
  timestamp?: string;
}

export interface CitedClaim {
  statement: string;
  evidence: EvidenceRef[];
}

export interface PolicyMeasureCite {
  id: string;
  reference: string;
  celex: string | null;
  statusCode: string;
  channels: readonly string[];
}

export interface CustomsBriefing {
  briefingId: string;
  generatedAt: string;
  office: string;
  protocolVersion: string;
  advisoryOnly: true;
  humanApprovalRequired: true;
  nodeId: string;
  hs: string;
  assessment: Assessment;
  recommendedChannels: readonly string[];
  claims: CitedClaim[];
  auditTrail: {
    deterministicInputsOnly: true;
    evidenceCount: number;
    shakemapSource?: ShakeMapComparison['source'];
    mirrorGapDirection?: MirrorGapResult['direction'];
  };
}

export interface DevilsAdvocateVerdict {
  status: 'PASS' | 'DOWNGRADED' | 'REJECTED';
  violations: string[];
  counterEvidence: string[];
  checkedAt: string;
}

export interface BuildBriefingInput {
  office?: string;
  generatedAt?: string;
  protocolVersion?: string;
  assessment: Assessment;
  measures: readonly PolicyMeasureCite[];
  shakemap?: ShakeMapComparison;
  mirrorGap?: MirrorGapResult;
  comextYear?: number;
}

/**
 * Deterministically builds an evidence-grounded morning customs briefing from
 * the `assessAt` output and supporting 4.0 verification artefacts.
 */
export function buildCustomsBriefing(input: BuildBriefingInput): CustomsBriefing {
  const { assessment, measures, shakemap, mirrorGap } = input;
  const generatedAt = input.generatedAt ?? new Date(assessment.t).toISOString();
  const office = input.office ?? 'Ufficio delle Dogane di Bari';
  const protocolVersion = input.protocolVersion ?? '1.0';
  const claims: CitedClaim[] = [];

  if (assessment.hazard && assessment.hazard.gate) {
    const evRefs: EvidenceRef[] = [
      { kind: 'event', id: assessment.hazard.eventId, source: 'EMSC/USGS', timestamp: new Date(assessment.t).toISOString() },
      { kind: 'protocol', id: `protocollo-anno2-v${protocolVersion}`, source: 'research/replay/protocol.yaml' },
    ];
    if (shakemap && shakemap.source === 'usgs-shakemap') {
      evRefs.push({ kind: 'shakemap', id: shakemap.eventId, source: 'USGS ShakeMap' });
    }
    const iVal = shakemap?.effectiveMmi ?? assessment.hazard.intensity;
    claims.push({
      statement: `Trigger active on node ${assessment.nodeId} (event ${assessment.hazard.eventId}, intensity ${iVal !== null ? iVal.toFixed(1) : 'N/A'}, H=${assessment.hazard.h.toFixed(3)}).`,
      evidence: evRefs,
    });
  }

  if (assessment.supply.s !== null) {
    claims.push({
      statement: `EU27 supply vulnerability S=${assessment.supply.s.toFixed(3)} for HS ${assessment.hs} (node share=${(assessment.supply.share ?? 0).toFixed(3)}, HHI=${(assessment.supply.hhi ?? 0).toFixed(3)}).`,
      evidence: [{ kind: 'comext', id: `${assessment.hs}-${input.comextYear ?? 'latest'}`, source: 'Eurostat Comext DS-045409' }],
    });
  }

  const activeMeasures = measures.filter((m) => m.channels.length > 0 && (m.statusCode === 'verificata' || m.statusCode === 'in-riesame'));
  if (assessment.customs !== null && activeMeasures.length > 0) {
    claims.push({
      statement: `Dated customs vulnerability C=${assessment.customs.toFixed(3)} driven by ${activeMeasures.length} active or under-review measure(s).`,
      evidence: activeMeasures.map((m) => ({
        kind: 'policy_celex' as const,
        id: m.celex ?? m.id,
        source: m.reference,
      })),
    });
  }

  if (mirrorGap?.suspicious) {
    claims.push({
      statement: `Bilateral trade mirror asymmetry detected (${mirrorGap.direction}, relative gap ${((mirrorGap.relativeGap ?? 0) * 100).toFixed(1)}%).`,
      evidence: [{ kind: 'comext', id: `${assessment.hs}-mirror`, source: 'Comext / UN Comtrade Mirror Statistics' }],
    });
  }

  const recommendedChannels = [...new Set(activeMeasures.flatMap((m) => m.channels))];

  return {
    briefingId: `rs4-${assessment.nodeId}-${assessment.hs}-${assessment.t}`,
    generatedAt,
    office,
    protocolVersion,
    advisoryOnly: true,
    humanApprovalRequired: true,
    nodeId: assessment.nodeId,
    hs: assessment.hs,
    assessment,
    recommendedChannels,
    claims,
    auditTrail: {
      deterministicInputsOnly: true,
      evidenceCount: assessment.evidence,
      ...(shakemap ? { shakemapSource: shakemap.source } : {}),
      ...(mirrorGap ? { mirrorGapDirection: mirrorGap.direction } : {}),
    },
  };
}

/**
 * Second-stage auditor ("Avvocato del Diavolo"): rejects briefings lacking
 * per-claim citations or violating boundary/AI-Act invariants, and downgrades
 * alerts contradicted by ShakeMap or confirmed by a single seismic catalogue only.
 */
export function verifyBriefingWithDevilsAdvocate(
  briefing: CustomsBriefing,
  context: { shakemap?: ShakeMapComparison; checkedAt?: string } = {},
): DevilsAdvocateVerdict {
  const violations: string[] = [];
  const counterEvidence: string[] = [];

  if (briefing.advisoryOnly !== true || briefing.humanApprovalRequired !== true) {
    violations.push('AI Act guardrail violated: briefing must remain advisoryOnly with humanApprovalRequired.');
  }

  for (let i = 0; i < briefing.claims.length; i++) {
    const c = briefing.claims[i]!;
    if (!Array.isArray(c.evidence) || c.evidence.length === 0) {
      violations.push(`Claim #${i + 1} has no supporting evidence ("no claim without proof").`);
      continue;
    }
    for (const ref of c.evidence) {
      if (!ref.id?.trim() || !ref.source?.trim()) {
        violations.push(`Claim #${i + 1} contains incomplete evidence citation.`);
      }
    }
  }

  if (briefing.claims.length > 0) {
    const a = briefing.assessment;
    if (a.hazard?.gate !== true) {
      violations.push('Boundary violation: active customs briefing emitted without a gated trigger.');
    }
    if (a.link === 0 || a.link === null) {
      violations.push('Boundary violation: strategic good is unlinked from target node.');
    }
    if (a.customs === null) {
      violations.push('Missing customs layer: C is non-computable at assessment timestamp.');
    }
  }

  const sm = context.shakemap;
  if (sm && sm.source === 'usgs-shakemap' && sm.predictedGate && !sm.effectiveGate) {
    counterEvidence.push(
      `USGS ShakeMap observed MMI (${sm.observedMmi?.toFixed(1)}) is below threshold ${sm.threshold} despite IPE prediction (${sm.predictedMmi?.toFixed(1)}).`,
    );
  }
  if (briefing.assessment.hazard?.gate && briefing.assessment.evidence < 2) {
    counterEvidence.push(`Single-catalogue confirmation only (evidence=${briefing.assessment.evidence}; multi-agency corroboration pending).`);
  }

  const status: DevilsAdvocateVerdict['status'] =
    violations.length > 0 ? 'REJECTED' : counterEvidence.length > 0 ? 'DOWNGRADED' : 'PASS';

  return {
    status,
    violations,
    counterEvidence,
    checkedAt: context.checkedAt ?? briefing.generatedAt,
  };
}
