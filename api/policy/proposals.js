/**
 * Human decisions on the register updates proposed by the legal clerk
 * (src/services/thesis/agents/legal-clerk.ts, shown in the Policy workspace).
 *
 *   GET /api/policy/proposals → { decisions: { [celex]: Decision }, canDecide: boolean }
 *   PUT /api/policy/proposals → admin only; { celex, decision: 'approvata' | 'scartata' | null, note? }
 *                               (null reopens the proposal)
 *
 * A decision is a record of who decided what and when. It never edits the
 * register: data/policy-registry.json changes only through a commit.
 */
import { getPublicCorsHeaders } from '../_cors.js';
import { redisGetJson, redisSetJson } from '../_redis.js';
import { unwrapEnvelope } from '../_seed-envelope.js';
import { getRequestUser } from '../_users.js';

const DECISIONS_KEY = 'rs:policy:proposal-decisions';
const EU_ACTS_KEY = 'policy:eu-acts:v1';
const DECISIONS = ['approvata', 'scartata'];
const MAX_NOTE = 500;
const MAX_HISTORY = 20;

const asMap = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

export default async function handler(request) {
  const corsHeaders = getPublicCorsHeaders('GET, PUT, OPTIONS');
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== 'GET' && request.method !== 'PUT') return json({ error: 'Method not allowed' }, 405);

  let user;
  try {
    user = await getRequestUser(request);
  } catch {
    return json({ error: 'User store unavailable' }, 503);
  }
  if (!user) return json({ error: 'Unauthorized' }, 401);

  if (request.method === 'GET') {
    try {
      return json({ decisions: asMap(await redisGetJson(DECISIONS_KEY)), canDecide: user.role === 'admin' });
    } catch {
      return json({ error: 'Decisions unavailable' }, 503);
    }
  }

  if (user.role !== 'admin') return json({ error: 'Forbidden' }, 403);

  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }
  const celex = typeof body?.celex === 'string' ? body.celex.trim().toUpperCase() : '';
  if (!/^[0-9][0-9A-Z()_-]{5,30}$/.test(celex)) return json({ error: 'invalid celex' }, 400);
  const decision = body.decision ?? null;
  if (decision !== null && !DECISIONS.includes(decision)) return json({ error: 'invalid decision' }, 400);
  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (note.length > MAX_NOTE) return json({ error: `note is longer than ${MAX_NOTE} characters` }, 400);

  try {
    // A failed read throws: the stored decisions are never overwritten blindly.
    const decisions = asMap(await redisGetJson(DECISIONS_KEY));
    const previous = Object.hasOwn(decisions, celex) ? decisions[celex] : null;
    // The act is copied from the seeded data, not from the request, so a decided
    // proposal stays readable after the act leaves the 30-day window.
    const stored = unwrapEnvelope(await redisGetJson(EU_ACTS_KEY)).data;
    const act = [...(stored?.acts ?? []), ...(stored?.clerkActs ?? [])].find((a) => String(a?.celex).toUpperCase() === celex) ?? previous?.act;
    if (!act) return json({ error: 'unknown act' }, 404);

    const step = { decision, note, by: user.username, at: new Date().toISOString() };
    const record = { ...step, act, history: [...(previous?.history ?? []), step].slice(-MAX_HISTORY) };
    await redisSetJson(DECISIONS_KEY, { ...decisions, [celex]: record });
    return json({ ok: true, record });
  } catch {
    return json({ error: 'Failed to persist the decision' }, 503);
  }
}
