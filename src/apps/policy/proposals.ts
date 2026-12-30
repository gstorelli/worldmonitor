/**
 * Policy workspace, "Proposte" tab: register updates proposed by the legal
 * clerk and the decision a person took on each. Pure, unit-tested in
 * tests/policy-proposals.test.mts.
 */
import { draftRegistryEntry, proposePolicyUpdates, type PolicyUpdateProposal, type ProposalAction } from '@/services/thesis/agents/legal-clerk';
import type { EuActLike, PolicyEntryLike } from './model';

export type Decision = 'approvata' | 'scartata';

export interface DecisionRecord {
  /** null: reopened. */
  decision: Decision | null;
  note: string;
  by: string;
  at: string;
  act: EuActLike;
}

export type QueueState = 'pending' | Decision;

export interface QueueItem {
  act: EuActLike;
  /** null when the clerk no longer proposes it, e.g. its entry is in the register. */
  proposal: PolicyUpdateProposal | null;
  state: QueueState;
  record: DecisionRecord | null;
}

/** Proposals from recent acts plus every decided act, newest first. */
export function buildQueue(
  acts: readonly EuActLike[],
  entries: readonly (PolicyEntryLike & { reference?: string })[],
  decisions: Readonly<Record<string, DecisionRecord>>,
): QueueItem[] {
  const byCelex = new Map<string, EuActLike>();
  for (const r of Object.values(decisions)) if (r.decision) byCelex.set(r.act.celex, r.act);
  for (const a of acts) byCelex.set(a.celex, a);
  const proposals = new Map(
    proposePolicyUpdates(
      [...byCelex.values()],
      entries.map((e) => ({
        id: e.id,
        celex: e.celex ?? null,
        goods: e.goods ?? [],
        statusCode: e.statusCode ?? 'da-verificare',
        reference: e.reference ?? '',
        title: e.title,
        role: e.role,
      })),
    ).map((p) => [p.celex, p]),
  );
  const out: QueueItem[] = [];
  for (const act of byCelex.values()) {
    const proposal = proposals.get(act.celex) ?? null;
    const record = decisions[act.celex.toUpperCase()] ?? null;
    if (!proposal && !record?.decision) continue;
    out.push({ act, proposal, state: record?.decision ?? 'pending', record });
  }
  return out.sort((a, b) => (a.act.date < b.act.date ? 1 : a.act.date > b.act.date ? -1 : 0));
}

export const ACTION_LABELS: Record<ProposalAction, string> = {
  'add-draft': 'nuova voce da redigere',
  'update-entry': 'voce esistente da aggiornare',
  'flag-expiry-review': 'riesame aperto',
  'flag-expiry': 'scadenza imminente',
  'watch-proceeding': 'indagine aperta, nessuna misura ancora',
};

export const KIND_LABELS: Record<string, string> = {
  'origin-specific': 'per origine',
  'erga-omnes-duty': 'per tutte le origini',
  'export-restriction': "restrizione all'export",
};

/**
 * JSON to carry into data/policy-registry.json once approved: a full draft for
 * a new entry, a status change for a reviewed entry the act cites. Otherwise
 * null: the change has to be written by reading the act.
 */
export function registryPatch(p: PolicyUpdateProposal): string | null {
  if (p.action === 'add-draft') return JSON.stringify(draftRegistryEntry(p), null, 2);
  if (p.proposedStatusCode && p.matchBasis === 'citation') {
    return JSON.stringify(p.matchedRegistryIds.map((id) => ({ id, statusCode: p.proposedStatusCode })), null, 2);
  }
  return null;
}
