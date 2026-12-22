// USGS ShakeMap at the critical nodes: catalogue listing, grid.xml parsing and
// interpolation at the node coordinates. Used by scripts/seed-thesis-shakemap.mjs;
// read by api/thesis/shakemap.js; compared with the expected intensity in
// src/services/thesis/shakemap.ts.
//
// The value of interest is the intensity AT THE NODE, read from the grid. The
// `maxmmi` of the product is the maximum of the whole map (near the epicentre)
// and says nothing about a node 100 km away: it is never used here.
//
// A ShakeMap is itself an estimate: it combines ground-motion models with the
// station records and felt reports available, so it is not "observed" shaking
// wherever no instrument is close to the node.

export const SHAKEMAP_REDIS_KEY = 'thesis:shakemap:v1';
export const SHAKEMAP_WINDOW_DAYS = 30;
export const SHAKEMAP_MIN_MAG = 4.5;
/** Working radius around a node; equal to PROTOCOL_V1_0.radiusKm (tested). */
export const SHAKEMAP_RADIUS_KM = 300;
/** Extra margin: the EMSC and USGS epicentres of one event can differ by tens of km. */
const RADIUS_MARGIN_KM = 50;
const USGS_EVENT_URL = 'https://earthquake.usgs.gov/fdsnws/event/1/query';
const USER_AGENT = 'RiskSentinel/1.0 (+https://risksentinel.opencyber.org; PhD research, UniBA)';

function num(v) {
  if (typeof v === 'string' && v.trim() === '') return null;
  const n = typeof v === 'string' ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(lat2 - lat1) / 2) ** 2
    + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Earthquakes with a ShakeMap product in the window (USGS FDSN event service). */
export function shakemapListUrl(nowMs) {
  const q = new URLSearchParams({
    format: 'geojson',
    producttype: 'shakemap',
    minmagnitude: String(SHAKEMAP_MIN_MAG),
    starttime: new Date(nowMs - SHAKEMAP_WINDOW_DAYS * 86_400_000).toISOString().slice(0, 19),
    orderby: 'time',
    limit: '3000',
  });
  return `${USGS_EVENT_URL}?${q}`;
}

export function shakemapDetailUrl(usgsId) {
  return `${USGS_EVENT_URL}?${new URLSearchParams({ format: 'geojson', eventid: usgsId })}`;
}

/** Nodes whose working zone may contain the epicentre. */
export function nodesNear(lat, lon, nodes) {
  return nodes.filter((n) => distanceKm(lat, lon, n.lat, n.lon) <= SHAKEMAP_RADIUS_KM + RADIUS_MARGIN_KM);
}

/** URL of grid.xml in the preferred ShakeMap product of an event detail, or null. */
export function gridUrlFromDetail(detail) {
  const product = detail?.properties?.products?.shakemap?.[0];
  if (!product || String(product.status || '').toUpperCase() === 'DELETE') return null;
  const url = product.contents?.['download/grid.xml']?.url;
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'earthquake.usgs.gov' ? url : null;
  } catch {
    return null;
  }
}

function attributes(xml, tag) {
  const open = new RegExp(`<${tag}\\b([^>]*)>`).exec(xml);
  const out = {};
  if (open) for (const m of open[1].matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = m[2];
  return out;
}

/** USGS writes process_timestamp in UTC without a zone ("2026-12-20T09:43:52"). */
function utcTimestamp(raw) {
  if (!raw) return null;
  const ms = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(raw) ? raw : `${raw}Z`);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/**
 * Parses a ShakeMap grid.xml: header metadata and the regular LON/LAT/MMI grid.
 * Throws when the layout is not the documented one, rather than guess a value.
 */
export function parseShakeMapGrid(xml) {
  const root = attributes(xml, 'shakemap_grid');
  const spec = attributes(xml, 'grid_specification');
  const nlon = num(spec.nlon);
  const nlat = num(spec.nlat);
  if (!Number.isInteger(nlon) || !Number.isInteger(nlat) || nlon < 2 || nlat < 2) throw new Error('grid specification missing');

  const columns = {};
  for (const m of xml.matchAll(/<grid_field\b([^>]*)>/g)) {
    const name = /\bname\s*=\s*"([^"]*)"/.exec(m[1])?.[1];
    const index = num(/\bindex\s*=\s*"([^"]*)"/.exec(m[1])?.[1]);
    if (name && index !== null) columns[name.toUpperCase()] = index - 1;
  }
  const { LON: iLon, LAT: iLat, MMI: iMmi } = columns;
  if (iLon === undefined || iLat === undefined || iMmi === undefined) throw new Error('LON/LAT/MMI field missing');

  const start = xml.indexOf('<grid_data>');
  const end = xml.indexOf('</grid_data>');
  if (start < 0 || end < start) throw new Error('grid data missing');
  const rows = xml.slice(start + '<grid_data>'.length, end).trim().split(/\r?\n/);
  if (rows.length !== nlon * nlat) throw new Error(`grid has ${rows.length} rows, expected ${nlon * nlat}`);

  const point = (i) => {
    const f = rows[i].trim().split(/\s+/);
    return { lon: num(f[iLon]), lat: num(f[iLat]), mmi: num(f[iMmi]) };
  };
  const first = point(0);
  const rowEnd = point(nlon - 1);
  const last = point(rows.length - 1);
  // Row-major order: longitude varies along a row, latitude between rows.
  if (first.lat !== rowEnd.lat || first.lon === rowEnd.lon || first.lat === last.lat || last.lon !== rowEnd.lon) {
    throw new Error('unexpected grid order');
  }
  return {
    eventId: root.event_id || null,
    version: root.shakemap_version || null,
    mapStatus: root.map_status || null,
    processedAt: utcTimestamp(root.process_timestamp),
    eventType: root.shakemap_event_type || null,
    nlon, nlat, first, last, point,
  };
}

/** Bilinear MMI at a point; null when the point is outside the map or has no value. */
export function sampleMmi(grid, lat, lon) {
  const { first, last, nlon, nlat, point } = grid;
  const x = ((lon - first.lon) / (last.lon - first.lon)) * (nlon - 1);
  const y = ((lat - first.lat) / (last.lat - first.lat)) * (nlat - 1);
  if (!(x >= 0 && x <= nlon - 1 && y >= 0 && y <= nlat - 1)) return null;
  const x0 = Math.min(Math.floor(x), nlon - 2);
  const y0 = Math.min(Math.floor(y), nlat - 2);
  const fx = x - x0;
  const fy = y - y0;
  const at = (dx, dy) => point((y0 + dy) * nlon + x0 + dx).mmi;
  const corners = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
  if (corners.some((v) => v === null)) return null;
  const mmi = corners[0] * (1 - fx) * (1 - fy) + corners[1] * fx * (1 - fy) + corners[2] * (1 - fx) * fy + corners[3] * fx * fy;
  return Math.round(mmi * 100) / 100;
}

async function get(fetchFn, url, accept, timeoutMs) {
  const res = await fetchFn(url, {
    headers: { Accept: accept, 'User-Agent': USER_AGENT },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res;
}

/**
 * ShakeMap intensity at the nodes for every recent event near one of them.
 * Unchanged events (same USGS `updated`) are taken from `previous` without
 * downloading the grid again. An event that cannot be read stays in the payload
 * with `error` and no node values: never replaced by a guess.
 */
export async function fetchNodeShakeMaps({
  nodes,
  previous = null,
  nowMs = Date.now(),
  fetchFn = (...args) => globalThis.fetch(...args),
  timeoutMs = 30_000,
  budgetMs = 90_000,
}) {
  const startedAt = Date.now();
  const list = await (await get(fetchFn, shakemapListUrl(nowMs), 'application/json', timeoutMs)).json();
  if (!Array.isArray(list?.features)) throw new Error('USGS listing without features');
  const known = new Map((previous?.events || []).filter((e) => !e.error).map((e) => [e.usgsId, e]));
  const events = [];
  for (const f of list.features) {
    const p = f?.properties || {};
    const [lon, lat, depth] = (f?.geometry?.coordinates || []).map(num);
    const time = num(p.time);
    if (!f?.id || lat == null || lon == null || time === null) continue;
    const near = nodesNear(lat, lon, nodes);
    if (!near.length) continue;
    const usgsId = String(f.id);
    const updated = num(p.updated);
    const cached = known.get(usgsId);
    if (cached && updated !== null && cached.updated === updated) {
      events.push(cached);
      continue;
    }
    const base = { usgsId, time, updated, lat, lon, depthKm: depth ?? null, mag: num(p.mag), url: p.url || null };
    try {
      if (Date.now() - startedAt > budgetMs) throw new Error('time budget exhausted, retried at the next run');
      const detail = await (await get(fetchFn, shakemapDetailUrl(usgsId), 'application/json', timeoutMs)).json();
      const gridUrl = gridUrlFromDetail(detail);
      if (!gridUrl) throw new Error('no grid.xml in the ShakeMap product');
      const grid = parseShakeMapGrid(await (await get(fetchFn, gridUrl, 'application/xml', timeoutMs)).text());
      if (grid.eventType && grid.eventType.toUpperCase() !== 'ACTUAL') throw new Error(`not an actual event: ${grid.eventType}`);
      events.push({
        ...base,
        version: grid.version,
        mapStatus: grid.mapStatus,
        processedAt: grid.processedAt,
        nodes: near.map((n) => ({ id: n.id, mmi: sampleMmi(grid, n.lat, n.lon) })),
      });
    } catch (err) {
      events.push({ ...base, version: null, mapStatus: null, processedAt: null, nodes: [], error: err.message });
    }
  }
  return {
    generatedAt: new Date(nowMs).toISOString(),
    source: 'USGS ShakeMap',
    windowDays: SHAKEMAP_WINDOW_DAYS,
    minMagnitude: SHAKEMAP_MIN_MAG,
    /** ShakeMaps in the USGS catalogue for the window, worldwide. */
    catalogueCount: list.features.length,
    events,
  };
}
