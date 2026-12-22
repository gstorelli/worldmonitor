// Shared request identity and refusal diagnosis for api.eia.gov.
//
// Since 18/12/2026 the EIA seeders got HTTP 403 on every series while the same
// key, on the same host, worked with curl. Two different layers answer 403: the
// API itself (JSON with an error code, e.g. API_KEY_INVALID) and the edge in
// front of it (an HTML "Access Denied" page, which refuses some clients). The
// status alone cannot tell a bad key from a refused client, so say which it was.

// Identify as what we are: the browser string of CHROME_UA is false here.
export const EIA_HEADERS = Object.freeze({
  Accept: 'application/json',
  'User-Agent': 'worldmonitor-seeder/1.0',
});

/** Short reason for a non-OK EIA response. Never includes the URL or the key. */
export async function describeEiaRefusal(resp) {
  const body = await resp.text().catch(() => '');
  try {
    const code = JSON.parse(body)?.error?.code;
    if (typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code)) return `HTTP ${resp.status} ${code}`;
  } catch { /* not the API's own JSON */ }
  return /access denied/i.test(body)
    ? `HTTP ${resp.status} (refused by the EIA edge, not by the key check)`
    : `HTTP ${resp.status}`;
}
