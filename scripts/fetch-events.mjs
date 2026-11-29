// Builds data/events.json: upcoming music events around Albany.
// Runs daily in GitHub Actions. Needs Node 18+ (built-in fetch), no packages.
//   TM_API_KEY  Ticketmaster Discovery API key (optional but recommended)
import { writeFile, readFile } from 'node:fs/promises';
import { HOME, VENUES, matchVenue, SCRAPE_SOURCES } from './venues.mjs';

const OUT = new URL('../data/events.json', import.meta.url);
const UA = 'Mozilla/5.0 (compatible; personal-live-music-app/1.0)';
const now = Date.now();
const log = (...a) => console.log('[events]', ...a);

function milesBetween(a, b) {
  const R = 3958.8, rad = d => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const norm = s => (s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();

function finish(e) {
  const known = matchVenue(e.venue);
  if (known) Object.assign(e, { venue: known.name, city: e.city || known.city, lat: known.lat, lon: known.lon, favVenue: !!known.fav });
  if (e.lat != null && e.lon != null) e.miles = Math.round(milesBetween(HOME, e) * 10) / 10;
  e.id = `${norm(e.artists[0] || e.name)}|${(e.date || '').slice(0, 10)}|${norm(e.venue)}`;
  return e;
}

// ---------- Ticketmaster ----------
async function ticketmaster(key) {
  if (!key) { log('TM_API_KEY not set, skipping Ticketmaster'); return []; }
  const out = [];
  for (let page = 0; page < 5; page++) {
    const u = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
    Object.entries({
      apikey: key, classificationName: 'music', latlong: `${HOME.lat},${HOME.lon}`,
      radius: '60', unit: 'miles', size: '200', page: String(page), sort: 'date,asc',
    }).forEach(([k, v]) => u.searchParams.set(k, v));
    const res = await fetch(u);
    if (!res.ok) { log('Ticketmaster HTTP', res.status); break; }
    const j = await res.json();
    for (const ev of j._embedded?.events || []) {
      const v = ev._embedded?.venues?.[0] || {};
      const cls = ev.classifications?.[0] || {};
      out.push(finish({
        name: ev.name,
        artists: (ev._embedded?.attractions || []).map(a => a.name),
        venue: v.name || '', city: [v.city?.name, v.state?.stateCode].filter(Boolean).join(', '),
        lat: v.location ? +v.location.latitude : null, lon: v.location ? +v.location.longitude : null,
        date: ev.dates?.start?.dateTime || ev.dates?.start?.localDate,
        url: ev.url, image: ev.images?.find(i => i.ratio === '16_9' && i.width < 800)?.url,
        genres: [cls.genre?.name, cls.subGenre?.name].filter(g => g && g !== 'Undefined' && g !== 'Other'),
        price: ev.priceRanges?.[0] ? Math.round(ev.priceRanges[0].min) : null,
        source: 'Ticketmaster',
      }));
    }
    if (page + 1 >= (j.page?.totalPages || 0)) break;
    await new Promise(r => setTimeout(r, 300));
  }
  log('Ticketmaster events:', out.length);
  return out;
}

// ---------- Bandsintown: tour dates for favorite artists (road trips) ----------
async function loadConfig() {
  const window = {};
  new Function('window', await readFile(new URL('../config.js', import.meta.url), 'utf8'))(window);
  return window.APP_CONFIG || {};
}

async function bandsintown(artists, maxMiles) {
  const appId = process.env.BIT_APP_ID || 'live-music-albany';
  const out = [];
  for (const name of artists) {
    try {
      const u = `https://rest.bandsintown.com/artists/${encodeURIComponent(name).replace(/%2F/g, '%252F')}/events?app_id=${appId}`;
      const res = await fetch(u, { headers: { accept: 'application/json', 'user-agent': UA } });
      if (!res.ok) { log('Bandsintown', name, 'HTTP', res.status); continue; }
      const list = await res.json();
      if (!Array.isArray(list)) continue;
      for (const ev of list) {
        const v = ev.venue || {};
        const e = finish({
          name: ev.title || `${name} at ${v.name}`, artists: [name, ...(ev.lineup || []).filter(x => x !== name)],
          venue: v.name || '', city: [v.city, v.region || v.country].filter(Boolean).join(', '),
          lat: v.latitude ? +v.latitude : null, lon: v.longitude ? +v.longitude : null,
          date: ev.datetime, url: ev.offers?.[0]?.url || ev.url, genres: [], price: null,
          source: 'Bandsintown', trip: true,
        });
        if (e.miles != null && e.miles <= maxMiles) out.push(e);
      }
    } catch (err) { log('Bandsintown', name, 'failed:', err.message); }
    await new Promise(r => setTimeout(r, 200));
  }
  log('Bandsintown tour dates in range:', out.length);
  return out;
}

// ---------- schema.org JSON-LD scraping ----------
function* walk(node) {
  if (Array.isArray(node)) { for (const n of node) yield* walk(n); return; }
  if (!node || typeof node !== 'object') return;
  const t = [].concat(node['@type'] || []).join(' ');
  if (/Event/.test(t)) yield node;
  if (node['@graph']) yield* walk(node['@graph']);
  if (node.itemListElement) yield* walk(node.itemListElement.map(i => i.item || i));
}

async function scrape(src) {
  try {
    const res = await fetch(src.url, { headers: { 'user-agent': UA, accept: 'text/html' }, redirect: 'follow' });
    if (!res.ok) { log(src.label, 'HTTP', res.status); return []; }
    const html = await res.text();
    const blocks = [...html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
    const out = [];
    for (const b of blocks) {
      let data; try { data = JSON.parse(b.trim()); } catch { continue; }
      for (const ev of walk(data)) {
        const loc = [].concat(ev.location || [])[0] || {};
        const addr = loc.address || {};
        const performers = [].concat(ev.performer || []).map(p => (typeof p === 'string' ? p : p.name)).filter(Boolean);
        const geo = loc.geo || {};
        out.push(finish({
          name: ev.name, artists: performers.length ? performers : [ev.name],
          venue: loc.name || src.venue || '',
          city: typeof addr === 'string' ? addr : [addr.addressLocality, addr.addressRegion].filter(Boolean).join(', '),
          lat: geo.latitude ? +geo.latitude : null, lon: geo.longitude ? +geo.longitude : null,
          date: ev.startDate, url: ev.url || [].concat(ev.offers || [])[0]?.url || src.url,
          image: [].concat(ev.image || [])[0]?.url || [].concat(ev.image || [])[0] || null,
          genres: [], price: null, source: src.label,
        }));
      }
    }
    log(src.label, 'events:', out.length);
    return out;
  } catch (err) { log(src.label, 'failed:', err.message); return []; }
}

// ---------- main ----------
const sources = process.env.SOURCES_JSON ? JSON.parse(process.env.SOURCES_JSON) : SCRAPE_SOURCES; // override for testing
const cfg = await loadConfig();
const lists = await Promise.all([
  ticketmaster(process.env.TM_API_KEY),
  bandsintown(cfg.favoriteArtists || [], cfg.roadTripMiles || 400),
  ...sources.map(scrape),
]);
const byId = new Map();
for (const e of lists.flat()) {
  if (!e.date || isNaN(Date.parse(e.date)) || Date.parse(e.date) < now - 6 * 3600e3) continue;
  if (!e.trip && e.miles != null && e.miles > 80) continue;
  const prev = byId.get(e.id);
  // Prefer the record with more detail (Ticketmaster usually has genres + price).
  if (!prev || (e.genres.length && !prev.genres.length)) byId.set(e.id, { ...prev, ...e });
}
const events = [...byId.values()].sort((a, b) => Date.parse(a.date) - Date.parse(b.date));

if (!events.length) {
  // Keep yesterday's data rather than blanking the app if every source failed.
  try { JSON.parse(await readFile(OUT, 'utf8')); log('no events fetched; keeping previous file'); process.exit(0); } catch {}
}
await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString(), home: HOME, venues: VENUES.map(({ aliases, ...v }) => v), events }, null, 1));
log('wrote', events.length, 'events');
