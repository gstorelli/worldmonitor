/**
 * Risk Sentinel 4.0 — Cancelliere Giuridico (`#205`):
 *
 * Reads recent EUR-Lex / CELLAR acts (OJ L regulations/decisions and OJ C
 * expiry, review or proceeding notices) and proposes updates to
 * `data/policy-registry.json`. Every proposal waits for a person: nothing
 * produced here changes the register or enters customs layer C by itself.
 *
 * Only the title of the act is read, so everything beyond CELEX, date and link
 * is a suggestion to check on the official text.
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
  title?: string;
  role?: string | null;
}

/**
 * What a person is asked to do:
 *  - `add-draft`: new act on a thesis good, draft a register entry;
 *  - `update-entry`: the act cites an entry already in the register;
 *  - `flag-expiry-review`: a review was opened, the measure stays in force
 *    pending its outcome (Reg. (EU) 2016/1036 art. 11(2));
 *  - `flag-expiry`: notice of impending expiry, no review opened yet;
 *  - `watch-proceeding`: new investigation, no measure exists yet.
 */
export type ProposalAction = 'add-draft' | 'update-entry' | 'flag-expiry-review' | 'flag-expiry' | 'watch-proceeding';
export type CandidateKind = 'origin-specific' | 'erga-omnes-duty' | 'export-restriction' | null;
/** `citation`: the title cites the entry's act; `good`: only the HS heading in common. */
export type MatchBasis = 'citation' | 'good' | null;

export interface PolicyUpdateProposal {
  celex: string;
  documentDate: string;
  title: string;
  url: string;
  action: ProposalAction;
  fourEyesStatus: 'pending-human-review';
  /** Status suggested for the entry; null when the act alone does not justify one. */
  proposedStatusCode: 'da-verificare' | 'in-riesame' | null;
  goods: readonly string[];
  candidateKind: CandidateKind;
  candidateChannels: readonly string[] | null;
  matchedRegistryIds: readonly string[];
  matchBasis: MatchBasis;
}

const TRADE_DEFENCE_RE = /dumping|sovvenzion|compensativ/i;
const OPENS_REVIEW_RE = /(?:apertura|avvio) di (?:un |una )?(?:[\p{L}]+ ){0,3}riesam[ei]|avvia un riesame/iu;
const IMPENDING_EXPIRY_RE = /imminente scadenza/i;
const OPENS_PROCEEDING_RE = /(?:apertura|avvio) di un(?:a)? (?:procedimento|inchiesta)/i;

/** Whether a title cites the act with this CELEX, e.g. "(UE) 2021/2012" or "(UE) n. 833/2014". */
export function citesCelex(title: string, celex: string | null): boolean {
  const m = /^3(\d{4})[RDL](\d{4})$/i.exec(celex?.trim() ?? '');
  if (!m) return false;
  const year = m[1]!;
  const number = String(Number(m[2]));
  return new RegExp(`(?<!\\d)(?:${year}/${number}|${number}/${year})(?!\\d)`).test(title);
}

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

function actionFor(title: string, cited: boolean): ProposalAction {
  if (OPENS_REVIEW_RE.test(title)) return 'flag-expiry-review';
  if (IMPENDING_EXPIRY_RE.test(title)) return 'flag-expiry';
  if (OPENS_PROCEEDING_RE.test(title)) return 'watch-proceeding';
  return cited ? 'update-entry' : 'add-draft';
}

const STATUS_FOR: Record<ProposalAction, PolicyUpdateProposal['proposedStatusCode']> = {
  'add-draft': 'da-verificare',
  'update-entry': null,
  'flag-expiry-review': 'in-riesame',
  'flag-expiry': null,
  'watch-proceeding': null,
};

/**
 * Proposals for `data/policy-registry.json` from classified EUR-Lex / CELLAR
 * acts, each pending human review. Acts already in the register are skipped,
 * as are acts that neither name a thesis good nor cite a register entry.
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
    const celex = act.celex.trim().toUpperCase();
    if (!celex || knownCelex.has(celex)) continue;

    const cited = registryEntries.filter((e) => citesCelex(act.title, e.celex)).map((e) => e.id);
    if (!cited.length && !act.goods.length) continue;
    const action = actionFor(act.title, cited.length > 0);
    // Only legal acts become entries: an OJ C notice is not a measure.
    if (action === 'add-draft' && !/^3\d{4}[RDL]/.test(celex)) continue;

    // Without a citation, a shared good only says where to look, and only among
    // trade-defence measures: sanctions on the same good have no expiry review.
    const sameGood =
      cited.length || (action !== 'flag-expiry-review' && action !== 'flag-expiry')
        ? []
        : registryEntries.filter((e) => e.role !== 'quadro' && TRADE_DEFENCE_RE.test(`${e.title ?? ''} ${e.reference}`) && e.goods.some((g) => act.goods.includes(g))).map((e) => e.id);
    const candidateKind = inferKind(act.measures);
    proposals.push({
      celex: act.celex,
      documentDate: act.date,
      title: act.title,
      url: act.url,
      action,
      fourEyesStatus: 'pending-human-review',
      // No entry to act on, no status to propose.
      proposedStatusCode: action === 'add-draft' || cited.length || sameGood.length ? STATUS_FOR[action] : null,
      goods: [...act.goods],
      candidateKind,
      candidateChannels: inferChannels(candidateKind),
      matchedRegistryIds: cited.length ? cited : sameGood,
      matchBasis: cited.length ? 'citation' : sameGood.length ? 'good' : null,
    });
  }

  return proposals;
}

/**
 * Register entry (schema v3) drafted from an approved `add-draft` proposal, to
 * be completed on the official text and added to `data/policy-registry.json`
 * by hand. Unknown fields stay null; `da-verificare` never counts in layer C.
 */
export function draftRegistryEntry(p: PolicyUpdateProposal) {
  return {
    id: `eu-${p.celex.trim().toLowerCase()}`,
    title: p.title,
    jurisdiction: 'eu',
    topic: '',
    reference: `CELEX ${p.celex}`,
    url: p.url,
    riskCategories: [] as string[],
    chokepoints: [] as string[],
    summary: '',
    gap: '',
    customsImplication: '',
    status: `da verificare: bozza dal solo titolo (atto del ${p.documentDate})`,
    role: 'modulatore',
    goods: [...p.goods],
    thesisKey: null,
    celex: p.celex,
    inForceFrom: null,
    expiresOn: null,
    origins: null,
    cn: null,
    channels: p.candidateChannels ? [...p.candidateChannels] : null,
    kind: p.candidateKind,
    statusCode: 'da-verificare',
    verifiedOn: null,
    datesNote: 'Tipo e canali suggeriti da parole chiave del titolo: da confermare sul testo ufficiale.',
  };
}
