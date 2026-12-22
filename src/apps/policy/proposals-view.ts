/** Policy workspace, "Proposte" tab: queue, decision buttons and draft for the register. */
import { escapeHtml } from '@/utils/sanitize';
import { CHANNEL_LABELS, type EuActLike, type PolicyEntryLike, shortTitle } from './model';
import { ACTION_LABELS, KIND_LABELS, type Decision, type DecisionRecord, type QueueItem, type QueueState, buildQueue, registryPatch } from './proposals';

type Entry = PolicyEntryLike & { reference?: string };

interface Options {
  /** null: the EU acts feed is not available. */
  acts: readonly EuActLike[] | null;
  /** false: the OJ C notices (reviews, expiries) could not be read. */
  noticesRead: boolean;
  entries: readonly Entry[];
  goodChip: (hs: string) => string;
  /** Called after each render with the number of proposals waiting; null when unknown. */
  onPending: (count: number | null) => void;
}

const FILTERS: [QueueState, string][] = [
  ['pending', 'Da decidere'],
  ['approvata', 'Approvate'],
  ['scartata', 'Scartate'],
];

const EMPTY: Record<QueueState, string> = {
  pending: 'Nessuna proposta da decidere.',
  approvata: 'Nessuna proposta approvata.',
  scartata: 'Nessuna proposta scartata.',
};

function details(item: QueueItem, entries: readonly Entry[]): string {
  const p = item.proposal;
  if (!p) return '<p class="rs-meta">L\'atto è già nel registro, oppure il cancelliere non lo propone più.</p>';
  const linked = p.matchedRegistryIds.map((id) => entries.find((e) => e.id === id)).filter((e): e is Entry => !!e);
  const parts: string[] = [];
  if (linked.length) {
    const label = p.matchBasis === 'citation' ? 'Voce citata nel titolo' : 'Voci con lo stesso bene (collegamento da controllare)';
    parts.push(`${label}: ${linked.map((e) => escapeHtml(shortTitle(e.title))).join('; ')}`);
  }
  else if (p.action === 'flag-expiry-review' || p.action === 'flag-expiry') parts.push('La misura non risulta nel registro');
  if (p.proposedStatusCode) parts.push(`Stato proposto: ${p.proposedStatusCode === 'in-riesame' ? 'in riesame' : 'da verificare'}`);
  if (p.action === 'add-draft') {
    parts.push(
      p.candidateKind
        ? `Suggeriti dal titolo, da confermare sul testo: misura ${KIND_LABELS[p.candidateKind]}; canali ${(p.candidateChannels ?? []).map((c) => CHANNEL_LABELS[c] ?? c).join(', ')}`
        : 'Tipo di misura non riconosciuto dal titolo',
    );
  }
  return parts.map((x) => `<span class="rs-meta">${x}</span>`).join('');
}

function draftBlock(item: QueueItem): string {
  if (item.state !== 'approvata' || !item.proposal) return '';
  const patch = registryPatch(item.proposal);
  return patch
    ? `<details class="rs-prop-draft"><summary>Bozza per il registro</summary>
        <pre>${escapeHtml(patch)}</pre>
        <button type="button" class="rs-chip-btn" data-act="copy">Copia</button></details>`
    : '<span class="rs-meta">La modifica alla voce va scritta leggendo l\'atto: il titolo non basta per una bozza.</span>';
}

function row(item: QueueItem, options: Options, canDecide: boolean, busy: boolean): string {
  const { act, proposal, record, state } = item;
  const buttons =
    state === 'pending'
      ? `<input class="rs-input rs-prop-note" type="text" maxlength="500" placeholder="Nota (facoltativa)" aria-label="Nota sulla decisione">
         <button type="button" class="rs-button" data-act="approvata">Approva</button>
         <button type="button" class="rs-chip-btn" data-act="scartata">Scarta</button>`
      : '<button type="button" class="rs-chip-btn" data-act="reopen">Riapri</button>';
  return `<li class="rs-act" data-celex="${escapeHtml(act.celex)}">
    <span class="rs-meta">${escapeHtml(act.date)} · ${escapeHtml(act.celex)}</span>
    <a class="rs-act-title" href="${escapeHtml(act.url)}" target="_blank" rel="noopener">${escapeHtml(act.title)}</a>
    <span class="rs-list-tags">${proposal ? `<span class="rs-chip rs-chip-review">${escapeHtml(ACTION_LABELS[proposal.action])}</span>` : ''}${act.goods
      .map((hs) => `<span class="rs-chip">${escapeHtml(options.goodChip(hs))}</span>`)
      .join('')}</span>
    ${act.goodMatches?.some((g) => g.match === 'keyword') ? '<span class="rs-meta">Bene riconosciuto da una parola chiave: il codice NC della misura può essere un altro.</span>' : ''}
    ${details(item, options.entries)}
    ${record && state !== 'pending' ? `<span class="rs-meta">${state === 'approvata' ? 'Approvata' : 'Scartata'} da ${escapeHtml(record.by)} il ${escapeHtml(new Date(record.at).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short' }))}${record.note ? `: ${escapeHtml(record.note)}` : ''}</span>` : ''}
    ${draftBlock(item)}
    ${canDecide ? `<fieldset class="rs-prop-actions"${busy ? ' disabled' : ''}>${buttons}</fieldset>` : ''}
  </li>`;
}

export async function mountProposals(root: HTMLElement, options: Options): Promise<void> {
  let decisions: Record<string, DecisionRecord> = {};
  let canDecide = false;
  let filter: QueueState = 'pending';
  let busy = '';
  let message = '';

  const render = (): void => {
    const queue = buildQueue(options.acts ?? [], options.entries, decisions);
    const count = (s: QueueState): number => queue.filter((q) => q.state === s).length;
    options.onPending(options.acts ? count('pending') : null);
    const shown = queue.filter((q) => q.state === filter);
    const empty = filter === 'pending' && !options.acts ? 'Atti UE non disponibili: le proposte non si possono calcolare.' : EMPTY[filter];
    root.innerHTML = `
      <div class="rs-chipbar">${FILTERS.map(
        ([s, label]) => `<button type="button" class="rs-chip-btn${filter === s ? ' active' : ''}" data-filter="${s}">${label}<span class="rs-chip-count">${count(s)}</span></button>`,
      ).join('')}</div>
      ${message ? `<p class="rs-ws-hint" role="alert">${escapeHtml(message)}</p>` : ''}
      ${options.acts && !options.noticesRead ? '<p class="rs-ws-hint">Avvisi della serie C (riesami e scadenze) non letti: l\'elenco copre solo regolamenti, decisioni e direttive.</p>' : ''}
      <ul class="rs-acts">${shown.length ? shown.map((q) => row(q, options, canDecide, busy === q.act.celex)).join('') : `<li class="rs-empty">${empty}</li>`}</ul>`;
  };

  const decide = async (celex: string, decision: Decision | null, note: string): Promise<void> => {
    busy = celex;
    message = '';
    render();
    try {
      const res = await fetch('/api/policy/proposals', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ celex, decision, note }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { record: DecisionRecord };
      decisions = { ...decisions, [celex.toUpperCase()]: body.record };
    } catch (error) {
      message = `Decisione non salvata: ${error instanceof Error ? error.message : String(error)}`;
    }
    busy = '';
    render();
  };

  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;
    const chip = target.closest<HTMLElement>('[data-filter]');
    if (chip) {
      filter = chip.dataset.filter as QueueState;
      render();
      return;
    }
    const button = target.closest<HTMLElement>('[data-act]');
    const item = button?.closest<HTMLElement>('[data-celex]');
    if (!button || !item || busy) return;
    if (button.dataset.act === 'copy') {
      void navigator.clipboard?.writeText(item.querySelector('pre')?.textContent ?? '').then(() => {
        button.textContent = 'Copiata';
      }, () => undefined);
      return;
    }
    const note = item.querySelector<HTMLInputElement>('.rs-prop-note')?.value ?? '';
    void decide(item.dataset.celex as string, button.dataset.act === 'reopen' ? null : (button.dataset.act as Decision), note);
  });

  render();
  try {
    const res = await fetch('/api/policy/proposals', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(res.status === 401 ? 'serve l\'accesso con un utente' : `HTTP ${res.status}`);
    const body = (await res.json()) as { decisions: Record<string, DecisionRecord>; canDecide: boolean };
    decisions = body.decisions ?? {};
    canDecide = body.canDecide === true;
  } catch (error) {
    message = `Decisioni già prese non disponibili (${error instanceof Error ? error.message : String(error)}): l'elenco può contenere proposte già decise.`;
  }
  render();
}
