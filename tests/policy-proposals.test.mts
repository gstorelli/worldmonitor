import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildQueue, registryPatch, type DecisionRecord } from '../src/apps/policy/proposals.ts';
import type { EuActLike, PolicyEntryLike } from '../src/apps/policy/model.ts';
import { citesCelex, draftRegistryEntry, proposePolicyUpdates } from '../src/services/thesis/agents/legal-clerk.ts';
import { citesCelex as seederCites } from '../scripts/_policy-eu-acts.mjs';
import { customsAsOf } from '../src/services/thesis/customs-registry.ts';

const registry = JSON.parse(readFileSync(new URL('../data/policy-registry.json', import.meta.url), 'utf8'));
const entries = registry.entries as PolicyEntryLike[];
// Synthetic acts: titles in the style of the Official Journal, not real CELEX numbers.
const act = (celex: string, title: string, goods: string[] = [], measures: string[] = [], date = '2026-12-10'): EuActLike => ({
  celex, date, title, url: `https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:${celex}`, goods, measures,
});
const one = (a: EuActLike) => {
  const out = proposePolicyUpdates([a], entries.map((e) => ({ id: e.id, celex: e.celex ?? null, goods: e.goods ?? [], statusCode: e.statusCode ?? '', reference: '', role: e.role })));
  assert.ok(out.length <= 1);
  return out[0] ?? null;
};

describe('legal clerk: what each act asks for', () => {
  it('recognises a citation of a register entry in both numbering styles', () => {
    assert.ok(citesCelex('che modifica il regolamento di esecuzione (UE) 2021/2012', '32021R2012'));
    assert.ok(citesCelex('che modifica il regolamento (UE) n. 833/2014 concernente', '32014R0833'));
    assert.equal(citesCelex('regolamento (UE) 2021/20123', '32021R2012'), false);
    assert.equal(citesCelex('regolamento (UE) 12021/2012', '32021R2012'), false);
    assert.equal(citesCelex('qualunque titolo', null), false);
    for (const [title, celex] of [['(UE) 2021/2012', '32021R2012'], ['n. 833/2014', '32014R0833'], ['1833/2014', '32014R0833'], ['x', null]] as const) {
      assert.equal(seederCites(title, celex), citesCelex(title, celex), `seeder copy differs on ${title}`);
    }
  });

  it('links an act to the entry it cites, even without a thesis good', () => {
    const p = one(act('32026R9001', 'Regolamento di esecuzione (UE) 2026/9001 che modifica il regolamento di esecuzione (UE) 2021/2012', [], ['antidumping']))!;
    assert.equal(p.action, 'update-entry');
    assert.equal(p.proposedStatusCode, null);
    assert.deepEqual(p.matchedRegistryIds, ['eu-reg-2021-2012-inox']);
    assert.equal(p.matchBasis, 'citation');
  });

  it('proposes "in riesame" only when a review is opened', () => {
    const opened = one(act('52026XC09001', 'Avviso di apertura di un riesame in previsione della scadenza delle misure antidumping applicabili alle importazioni di alluminio', ['7601'], ['antidumping']))!;
    assert.equal(opened.action, 'flag-expiry-review');
    // The only aluminium entry is a sanction on Russian metal: not the reviewed measure.
    assert.deepEqual(opened.matchedRegistryIds, []);
    assert.equal(opened.proposedStatusCode, null);
    const cited = one(act('52026XC09009', 'Avviso di apertura di un riesame del regolamento di esecuzione (UE) 2021/2012'))!;
    assert.equal(cited.proposedStatusCode, 'in-riesame');

    const concluded = one(act('32026R9002', 'Regolamento che istituisce un dazio antidumping definitivo sulle importazioni di alluminio in seguito a un riesame in previsione della scadenza', ['7601'], ['antidumping', 'dazi']))!;
    assert.equal(concluded.action, 'add-draft', 'a concluded review is a new act, not an open review');

    const investigation = one(act('52026XC09003', 'Avviso di apertura di un procedimento antidumping relativo alle importazioni di rame', ['7403'], ['antidumping']))!;
    assert.equal(investigation.action, 'watch-proceeding');
    assert.equal(investigation.proposedStatusCode, null);
    assert.deepEqual(investigation.matchedRegistryIds, []);
  });

  it('ignores acts outside the thesis goods and the register, and acts already in it', () => {
    assert.equal(one(act('32026R9004', 'Regolamento che istituisce un dazio antidumping sulle biciclette', [], ['antidumping'])), null);
    assert.equal(one(act('32021R2012', 'già nel registro', ['7502'], ['antidumping'])), null);
    assert.equal(one(act('52026XC09005', 'Comunicazione sul rame', ['7403'])), null, 'a notice is not a measure');
  });
});

describe('draft entry', () => {
  const p = one(act('32026R9006', 'Regolamento che istituisce un dazio antidumping sul rame', ['7403'], ['antidumping']))!;
  const draft = draftRegistryEntry(p);

  it('has every field of the register schema', () => {
    for (const key of Object.keys(entries[0]!)) assert.ok(key in draft, key);
    assert.equal(draft.statusCode, 'da-verificare');
    assert.equal(draft.inForceFrom, null);
    assert.equal(entries.some((e) => e.id === draft.id), false);
  });

  it('never enters customs layer C, even if pasted into the register as it is', () => {
    const t = Date.parse('2027-01-15');
    const withDraft = { entries: [...entries, draft] } as unknown as Parameters<typeof customsAsOf>[0];
    assert.deepEqual(customsAsOf(withDraft, '7403', t), customsAsOf(registry, '7403', t));
  });
});

describe('proposal queue', () => {
  const recent = act('32026R9006', 'Regolamento che istituisce un dazio antidumping sul rame', ['7403'], ['antidumping']);
  const old = act('32026R8000', 'Regolamento sul dazio per il nichel', ['7502'], ['dazi'], '2026-09-01');
  const record = (a: EuActLike, decision: DecisionRecord['decision']): DecisionRecord => ({ decision, note: '', by: 'anna', at: '2026-12-11T10:00:00Z', act: a });

  it('starts pending, follows the decision and keeps decided acts after the window', () => {
    assert.deepEqual(buildQueue([recent], entries, {}).map((q) => q.state), ['pending']);
    const queue = buildQueue([recent], entries, { '32026R9006': record(recent, 'scartata'), '32026R8000': record(old, 'approvata') });
    assert.deepEqual(queue.map((q) => [q.act.celex, q.state]), [['32026R9006', 'scartata'], ['32026R8000', 'approvata']]);
  });

  it('returns a reopened act to pending, or drops it when it is out of the window', () => {
    assert.deepEqual(buildQueue([recent], entries, { '32026R9006': record(recent, null) }).map((q) => q.state), ['pending']);
    assert.deepEqual(buildQueue([], entries, { '32026R8000': record(old, null) }), []);
  });

  it('keeps an approved act visible once its entry is in the register', () => {
    const [item] = buildQueue([], [...entries, { id: 'x', title: 'x', celex: old.celex }], { '32026R8000': record(old, 'approvata') });
    assert.equal(item!.proposal, null);
    assert.equal(item!.state, 'approvata');
  });

  it('drafts a change only when the title is enough', () => {
    const cited = one(act('52026XC09007', 'Avviso di apertura di un riesame relativo al regolamento di esecuzione (UE) 2021/2012'))!;
    assert.deepEqual(JSON.parse(registryPatch(cited)!), [{ id: 'eu-reg-2021-2012-inox', statusCode: 'in-riesame' }]);
    const loose = one(act('52026XC09008', "Avviso di apertura di un riesame sull'alluminio", ['7601'], ['antidumping']))!;
    assert.equal(registryPatch(loose), null, 'a shared good does not identify the entry');
  });
});
