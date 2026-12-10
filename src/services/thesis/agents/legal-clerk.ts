/**
 * Risk Sentinel 4.0 — Cancelliere Giuridico (`#205`):
 *
 * Monitors EUR-Lex / CELLAR acts (OJ L regulations/decisions and OJ C expiry
 * or proceeding notices) and generates structured update proposals for
 * `data/policy-registry.json` queued strictly behind human four-eyes approval.
 * Nothing produced here enters customs layer C automatically.
 */

export interface EuActCandidate {
  celex: string;
  date: string;
  title: string;
  url: string;
  goods: readonly string[];
  measures: readonly string[];
}

export interface RegistrySnapshotEntry {
  id: string;
  celex: string | null;
  goods: readonly string[];
  statusCode: string;
  reference: string;
}

export type ProposalAction = 'add-draft' | 'flag-expiry-review';
export type CandidateKind = 'origin-specific' | 'erga-omnes-duty' | 'export-restriction' | null;

export interface PolicyUpdateProposal {
  celex: string;
  documentDate: string;
  title: string;
  url: string;
  action: ProposalAction;
  fourEyesStatus: 'pending-human-review';
  proposedStatusCode: 'da-verificare' | 'in-riesame';
  goods: readonly string[];
  candidateKind: CandidateKind;
  candidateChannels: readonly string[] | null;
  matchedRegistryIds: readonly string[];
}

const EXPIRY_OR_REVIEW_RE =
  /riesame|in previsione della scadenza|imminente scadenza|apertura di un procedimento/i;

function inferKind(measures: readonly string[]): CandidateKind {
  if (measures.includes('antidumping') || measures.includes('compensativo') || measures.includes('sanzioni')) {
    return 'origin-specific';
  }
  if (measures.includes('dazi') || measures.includes('classificazione')) {
    return 'erga-omnes-duty';
  }
  return null;
}

function inferChannels(kind: CandidateKind): readonly string[] | null {
  switch (kind) {
    case 'origin-specific':
      return ['origin', 'classification'];
    case 'erga-omnes-duty':
      return ['value', 'classification'];
    case 'export-restriction':
      return ['classification'];
    default:
      return null;
  }
}

/**
 * Generates four-eyes-gated proposals for `data/policy-registry.json` from
 * classified EUR-Lex / CELLAR acts. Existing CELEX numbers are skipped.
 */
export function proposePolicyUpdates(
  acts: readonly EuActCandidate[],
  registryEntries: readonly RegistrySnapshotEntry[],
): PolicyUpdateProposal[] {
  const knownCelex = new Set(
    registryEntries
      .map((e) => e.celex?.trim().toUpperCase())
      .filter((c): c is string => Boolean(c)),
  );
  const proposals: PolicyUpdateProposal[] = [];

  for (const act of acts) {
    const celexNorm = act.celex.trim().toUpperCase();
    if (!celexNorm || knownCelex.has(celexNorm)) continue;

    const isOjCNotice = /^5\d{4}XC/i.test(celexNorm) || EXPIRY_OR_REVIEW_RE.test(act.title);
    const isOjLRule = /^3\d{4}[RDL]/i.test(celexNorm);

    if (isOjCNotice) {
      const matchedIds = registryEntries
        .filter((e) => e.goods.some((g) => act.goods.includes(g)))
        .map((e) => e.id);
      if (matchedIds.length === 0 && act.goods.length === 0) continue;
      proposals.push({
        celex: act.celex,
        documentDate: act.date,
        title: act.title,
        url: act.url,
        action: 'flag-expiry-review',
        fourEyesStatus: 'pending-human-review',
        proposedStatusCode: 'in-riesame',
        goods: [...act.goods],
        candidateKind: inferKind(act.measures),
        candidateChannels: inferChannels(inferKind(act.measures)),
        matchedRegistryIds: matchedIds,
      });
      continue;
    }

    if (isOjLRule && act.goods.length > 0) {
      const candidateKind = inferKind(act.measures);
      proposals.push({
        celex: act.celex,
        documentDate: act.date,
        title: act.title,
        url: act.url,
        action: 'add-draft',
        fourEyesStatus: 'pending-human-review',
        proposedStatusCode: 'da-verificare',
        goods: [...act.goods],
        candidateKind,
        candidateChannels: inferChannels(candidateKind),
        matchedRegistryIds: [],
      });
    }
  }

  return proposals;
}
