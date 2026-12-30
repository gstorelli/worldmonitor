import { strict as assert } from 'node:assert';
import { beforeEach, describe, it } from 'node:test';

process.env.UPSTASH_REDIS_REST_URL = 'https://fake-redis.example';
process.env.UPSTASH_REDIS_REST_TOKEN = 'fake-token';
process.env.WM_SESSION_SECRET = 'test-session-secret';
process.env.AUTH_REQUIRED = 'true';

const KEY = 'rs:policy:proposal-decisions';
const ACT = { celex: '32026R9006', date: '2026-12-10', title: 'Titolo dal seeder', url: 'https://eur-lex.europa.eu/x', goods: ['7403'], measures: ['dazi'] };
const store = new Map();
let failKey = null;
globalThis.fetch = async (_url, opts) => {
  const [verb, key, value] = JSON.parse(opts.body || '[]');
  if (key === failKey) return new Response('', { status: 500 });
  if (verb === 'SET') store.set(key, value);
  return new Response(JSON.stringify({ result: verb === 'GET' ? store.get(key) ?? null : 'OK' }));
};

const users = await import('../api/_users.js');
const { default: login } = await import('../api/auth/login.js');
const { default: handler } = await import('../api/policy/proposals.js');

await users.createUser({ username: 'capo', password: 'password-1', role: 'admin' });
await users.createUser({ username: 'lettore', password: 'password-2', role: 'user' });
async function cookie(username, password) {
  const res = await login(new Request('https://rs.example/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) }));
  return `rs_session=${/rs_session=([^;]*)/.exec(res.headers.get('set-cookie') || '')[1]}`;
}
const admin = await cookie('capo', 'password-1');
const reader = await cookie('lettore', 'password-2');
const call = (method, who, body) =>
  handler(new Request('https://rs.example/api/policy/proposals', { method, headers: { ...(who ? { Cookie: who } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }));

describe('/api/policy/proposals', () => {
  beforeEach(() => {
    failKey = null;
    store.delete(KEY);
    store.set('policy:eu-acts:v1', JSON.stringify({ _seed: { fetchedAt: 1, recordCount: 1, sourceVersion: 'x', schemaVersion: 1, state: 'OK' }, data: { acts: [ACT] } }));
  });

  it('is closed to anonymous callers and read-only for non-admins', async () => {
    assert.equal((await call('GET')).status, 401);
    assert.equal((await call('PUT', null, { celex: ACT.celex, decision: 'approvata' })).status, 401);
    assert.equal((await call('PUT', reader, { celex: ACT.celex, decision: 'approvata' })).status, 403);
    assert.deepEqual(await (await call('GET', reader)).json(), { decisions: {}, canDecide: false });
    assert.equal(store.has(KEY), false);
  });

  it('records who decided, with the act taken from the seeded data', async () => {
    const res = await call('PUT', admin, { celex: ACT.celex, decision: 'approvata', note: ' ok ', act: { title: 'forged' } });
    assert.equal(res.status, 200);
    const { decisions, canDecide } = await (await call('GET', admin)).json();
    assert.equal(canDecide, true);
    const r = decisions[ACT.celex];
    assert.deepEqual([r.decision, r.by, r.note, r.act.title], ['approvata', 'capo', 'ok', 'Titolo dal seeder']);
  });

  it('reopens with its history, also after the act left the window', async () => {
    await call('PUT', admin, { celex: ACT.celex, decision: 'scartata' });
    store.delete('policy:eu-acts:v1');
    assert.equal((await call('PUT', admin, { celex: ACT.celex, decision: null })).status, 200);
    const r = JSON.parse(store.get(KEY))[ACT.celex];
    assert.equal(r.decision, null);
    assert.deepEqual(r.history.map((h) => h.decision), ['scartata', null]);
  });

  it('rejects unknown acts and invalid input', async () => {
    assert.equal((await call('PUT', admin, { celex: '32026R0001', decision: 'approvata' })).status, 404);
    assert.equal((await call('PUT', admin, { celex: '__proto__', decision: 'approvata' })).status, 400);
    assert.equal((await call('PUT', admin, { celex: ACT.celex, decision: 'forse' })).status, 400);
    assert.equal((await call('PUT', admin, { celex: ACT.celex, decision: 'approvata', note: 'x'.repeat(501) })).status, 400);
  });

  it('never overwrites decisions it could not read', async () => {
    await call('PUT', admin, { celex: ACT.celex, decision: 'approvata' });
    const before = store.get(KEY);
    failKey = KEY;
    assert.equal((await call('PUT', admin, { celex: ACT.celex, decision: 'scartata' })).status, 503);
    assert.equal((await call('GET', admin)).status, 503);
    assert.equal(store.get(KEY), before);
  });
});
