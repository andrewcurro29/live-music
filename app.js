// Shows: live music near Albany, ranked by Spotify taste.
const CFG = window.APP_CONFIG || {};
const $ = s => document.querySelector(s);
const store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};
const norm = s => (s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/^the /, '').replace(/[^a-z0-9]+/g, ' ').trim();
const REDIRECT = location.origin + location.pathname;
const SCOPES = 'user-top-read user-follow-read user-read-recently-played';

const state = {
  tab: 'foryou', data: { events: [], home: { lat: 42.6527, lon: -73.7752 } },
  taste: store.get('taste') || baseTaste(), trips: store.get('trips', { at: 0, events: [] }),
  saved: new Set(store.get('saved', [])),
};

// Taste from the artist list in config.js, used until/unless Spotify login is set up.
function baseTaste() {
  const list = CFG.favoriteArtists || [];
  if (!list.length) return null;
  const artists = {};
  list.forEach((name, i) => { artists[norm(name)] = { name, w: 6 - (5 * i) / list.length }; });
  return { at: 0, artists, genres: {}, base: true };
}

// ---------- settings ----------
const settings = () => ({
  clientId: store.get('spotifyClientId') || CFG.spotifyClientId || '',
  tmKey: store.get('tmKey') || '',
  tripMiles: store.get('tripMiles') || CFG.roadTripMiles || 400,
  walkMiles: CFG.walkMiles || 1.5,
  extra: store.get('extraArtists', []),
  genres: store.get('likedGenres', CFG.likedGenres || []),
});

// ---------- Spotify (Authorization Code + PKCE, no server) ----------
const b64url = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
async function spotifyLogin() {
  const { clientId } = settings();
  if (!clientId) { toast('Add your Spotify Client ID first.'); return; }
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem('pkce', verifier);
  const u = new URL('https://accounts.spotify.com/authorize');
  Object.entries({ response_type: 'code', client_id: clientId, scope: SCOPES, redirect_uri: REDIRECT,
    code_challenge_method: 'S256', code_challenge: challenge }).forEach(([k, v]) => u.searchParams.set(k, v));
  location.assign(u);
}

async function tokenRequest(params) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: settings().clientId, ...params }),
  });
  if (!res.ok) throw new Error('Spotify sign-in failed (' + res.status + ')');
  const t = await res.json();
  const prev = store.get('spotifyToken') || {};
  const tok = { access: t.access_token, refresh: t.refresh_token || prev.refresh, exp: Date.now() + (t.expires_in - 60) * 1000 };
  store.set('spotifyToken', tok);
  return tok;
}

async function handleRedirect() {
  const p = new URLSearchParams(location.search);
  if (!p.has('code') && !p.has('error')) return false;
  history.replaceState(null, '', REDIRECT);
  if (p.has('error')) { toast('Spotify: ' + p.get('error')); return false; }
  await tokenRequest({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: REDIRECT,
    code_verifier: sessionStorage.getItem('pkce') || '' });
  return true;
}

async function accessToken() {
  let tok = store.get('spotifyToken');
  if (!tok) return null;
  if (Date.now() > tok.exp) {
    try { tok = await tokenRequest({ grant_type: 'refresh_token', refresh_token: tok.refresh }); }
    catch { store.del('spotifyToken'); return null; }
  }
  return tok.access;
}

async function sp(path) {
  const t = await accessToken();
  if (!t) throw new Error('not signed in');
  const res = await fetch('https://api.spotify.com/v1' + path, { headers: { authorization: 'Bearer ' + t } });
  if (!res.ok) throw new Error('Spotify ' + res.status);
  return res.json();
}

// Builds { artists: {norm: {name, w, img}}, genres: {genre: w} }
async function loadTaste() {
  const artists = {}, genres = {};
  const add = (a, w) => {
    const k = norm(a.name);
    const cur = artists[k] || (artists[k] = { name: a.name, w: 0, img: a.images?.at(-1)?.url });
    cur.w += w;
    for (const g of a.genres || []) genres[g] = (genres[g] || 0) + w;
  };
  const ranges = [['short_term', 3], ['medium_term', 2], ['long_term', 1.5]];
  const results = await Promise.allSettled([
    ...ranges.map(([r]) => sp(`/me/top/artists?time_range=${r}&limit=50`)),
    sp('/me/following?type=artist&limit=50'),
    sp('/me/player/recently-played?limit=50'),
  ]);
  results.slice(0, 3).forEach((r, i) => {
    if (r.status !== 'fulfilled') return;
    const w = ranges[i][1];
    r.value.items.forEach((a, rank) => add(a, w * (1 - rank / 100)));
  });
  if (results[3].status === 'fulfilled') results[3].value.artists.items.forEach(a => add(a, 1));
  if (results[4].status === 'fulfilled') results[4].value.items.forEach(it => it.track.artists.forEach(a => add(a, 0.3)));
  if (!Object.keys(artists).length) throw new Error('Spotify returned no artists');
  for (const [k, a] of Object.entries(baseTaste()?.artists || {})) if (!artists[k]) artists[k] = a;
  const taste = { at: Date.now(), artists, genres };
  store.set('taste', taste);
  return taste;
}

// ---------- Road trips: tour dates for top artists via Ticketmaster ----------
async function loadTrips(force = false) {
  const { tmKey, tripMiles } = settings();
  if (!tmKey || !favoriteNames().length) return;
  if (!force && Date.now() - state.trips.at < 12 * 3600e3) return;
  const home = state.data.home, found = [];
  for (const name of favoriteNames().slice(0, 30)) {
    const u = new URL('https://app.ticketmaster.com/discovery/v2/events.json');
    Object.entries({ apikey: tmKey, keyword: name, classificationName: 'music', latlong: `${home.lat},${home.lon}`,
      radius: String(tripMiles), unit: 'miles', size: '20', sort: 'date,asc' }).forEach(([k, v]) => u.searchParams.set(k, v));
    try {
      const res = await fetch(u);
      if (res.status === 429) { await sleep(1500); continue; }
      if (!res.ok) continue;
      const j = await res.json();
      for (const ev of j._embedded?.events || []) {
        const attractions = (ev._embedded?.attractions || []).map(a => a.name);
        if (!attractions.some(a => norm(a) === norm(name))) continue; // keyword search is fuzzy
        const v = ev._embedded?.venues?.[0] || {};
        found.push({
          id: `${norm(name)}|${(ev.dates?.start?.localDate || '')}|${norm(v.name)}`,
          name: ev.name, artists: attractions, venue: v.name || '', url: ev.url,
          city: [v.city?.name, v.state?.stateCode || v.country?.countryCode].filter(Boolean).join(', '),
          lat: v.location ? +v.location.latitude : null, lon: v.location ? +v.location.longitude : null,
          date: ev.dates?.start?.dateTime || ev.dates?.start?.localDate, genres: [], source: 'Ticketmaster', trip: true,
        });
      }
    } catch {}
    await sleep(250); // Ticketmaster allows 5 requests per second
  }
  found.forEach(e => { if (e.lat != null) e.miles = Math.round(miles(home, e) * 10) / 10; });
  state.trips = { at: Date.now(), events: found };
  store.set('trips', state.trips);
}

// ---------- scoring ----------
function favoriteNames() {
  const extra = settings().extra;
  const fromSpotify = state.taste ? Object.values(state.taste.artists).sort((a, b) => b.w - a.w).map(a => a.name) : [];
  return [...new Set([...extra, ...fromSpotify])];
}

// Words that signal a liked genre in feed genres, event names or artist names.
const GENRE_WORDS = {
  'funk': ['funk', 'soul', 'r and b', 'groove', 'brass band', 'afrobeat'],
  'bluegrass': ['bluegrass', 'newgrass', 'string band', 'banjo', 'old time'],
  'jam band': ['jam', 'grateful dead', 'dead and', 'phish', 'allman', 'widespread panic', 'string cheese', 'goose', 'umphrey', 'moe', 'billy strings', 'dark star', 'garcia'],
  'rock': ['rock', 'alternative', 'indie'],
  'folk': ['folk', 'americana', 'singer songwriter', 'acoustic', 'roots'],
};
function likedGenreMatch(e) {
  const hay = ' ' + norm([...(e.genres || []), e.name, ...(e.artists || [])].join(' ')) + ' ';
  for (const g of settings().genres) {
    const words = GENRE_WORDS[g.toLowerCase()] || [norm(g)];
    if (words.some(w => hay.includes(' ' + norm(w) + ' '))) return g.toLowerCase();
  }
  return null;
}

function score(e) {
  const { walkMiles, extra } = settings();
  const extraSet = new Set(extra.map(norm));
  let s = 0, why = '';
  const artists = state.taste?.artists || {};
  for (const a of e.artists?.length ? e.artists : [e.name]) {
    const k = norm(a);
    if (extraSet.has(k)) { s = Math.max(s, 150); why = `On your watch list`; }
    if (artists[k]) {
      const v = 100 + Math.min(artists[k].w, 10) * 10;
      if (v > s) { s = v; why = `You listen to ${artists[k].name}`; }
    }
  }
  if (!s && state.taste && e.genres?.length) {
    let best = 0, label = '';
    for (const g of e.genres) {
      const gn = g.toLowerCase();
      for (const [tg, w] of Object.entries(state.taste.genres)) {
        if (tg.includes(gn) || gn.includes(tg)) { if (w > best) { best = w; label = g; } }
      }
    }
    if (best) { s = Math.min(60, 10 + best); why = `Fits your ${label.toLowerCase()} listening`; }
  }
  if (!s) {
    const g = likedGenreMatch(e);
    if (g) { s = 45; why = `${g[0].toUpperCase() + g.slice(1)}, a genre you like`; }
  }
  if (e.favVenue) {
    if (!s) { s = 20; why = `At ${e.venue}, one of your venues`; }
    else if (s < 100) { s += 10; why += ` · at ${e.venue}`; }
  }
  if (e.miles != null && e.miles <= walkMiles) s += 8;
  return { s, why };
}

// ---------- rendering ----------
function allEvents() {
  const seen = new Set(), out = [];
  for (const e of [...state.data.events, ...state.trips.events]) {
    if (seen.has(e.id)) continue; seen.add(e.id);
    if (Date.parse(e.date) < Date.now() - 6 * 3600e3) continue;
    out.push({ ...e, ...score(e) });
  }
  return out;
}

function inWindow(e, when) {
  const d = new Date(e.date), now = new Date();
  const days = (d - now) / 864e5;
  if (when === 'tonight') return d.toDateString() === now.toDateString();
  if (when === 'week') return days <= 7;
  if (when === 'month') return days <= 30;
  if (when === 'weekend') {
    const fri = new Date(now); fri.setDate(now.getDate() + ((5 - now.getDay() + 7) % 7)); fri.setHours(0, 0, 0, 0);
    if (now.getDay() === 6 || now.getDay() === 0) fri.setDate(fri.getDate() - 7);
    const mon = new Date(fri); mon.setDate(fri.getDate() + 3);
    return d >= Math.min(fri, now) && d < mon;
  }
  return true;
}

function render() {
  const { walkMiles, tripMiles } = settings();
  const when = $('#when').value, q = norm($('#q').value);
  let list = allEvents().filter(e => inWindow(e, when));
  if (q) list = list.filter(e => norm([e.name, ...(e.artists || []), e.venue, e.city].join(' ')).includes(q));
  const byDate = (a, b) => Date.parse(a.date) - Date.parse(b.date);
  const local = e => !e.trip || (e.miles != null && e.miles <= 60);
  let empty = '';
  switch (state.tab) {
    case 'foryou':
      list = list.filter(e => e.s > 8).sort((a, b) => b.s - a.s || byDate(a, b));
      empty = state.taste ? 'Nothing matches your taste in this window yet. Check Nearby for everything.' : 'Connect Spotify in Settings to see shows picked for you.';
      break;
    case 'walk':
      list = list.filter(e => e.miles != null && e.miles <= walkMiles).sort(byDate);
      empty = 'No walkable shows in this window.'; break;
    case 'near':
      list = list.filter(local).sort(byDate);
      empty = 'No shows found nearby in this window.'; break;
    case 'trips':
      list = list.filter(e => e.s >= 100 && e.miles != null && e.miles > 60 && e.miles <= tripMiles).sort(byDate);
      empty = settings().tmKey ? 'None of your favorites are touring within range right now.' : 'Add a Ticketmaster key in Settings to find tour dates for your favorites.'; break;
    case 'saved':
      list = list.filter(e => state.saved.has(e.id)).sort(byDate);
      empty = 'Tap Save on a show to keep it here.'; break;
  }
  const main = $('#list'); main.replaceChildren();
  if (!list.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = empty; main.append(p); return; }
  let lastMonth = '';
  for (const e of list.slice(0, 200)) {
    const d = new Date(e.date);
    const month = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (state.tab !== 'foryou' && month !== lastMonth) {
      const h = document.createElement('h2'); h.className = 'month'; h.textContent = month; main.append(h); lastMonth = month;
    }
    main.append(card(e));
  }
}

function card(e) {
  const n = $('#cardTpl').content.firstElementChild.cloneNode(true);
  const d = new Date(e.date), hasTime = /T\d\d:/.test(e.date);
  n.querySelector('.dow').textContent = d.toLocaleDateString(undefined, { weekday: 'short' });
  n.querySelector('.day').textContent = d.getDate();
  n.querySelector('.mon').textContent = d.toLocaleDateString(undefined, { month: 'short' });
  n.querySelector('.title').textContent = e.artists?.length && e.artists.length <= 3 && !e.name.includes(e.artists[0]) ? e.artists.join(', ') : e.name;
  const dist = e.miles == null ? '' : e.miles <= settings().walkMiles ? `${Math.max(3, Math.round(e.miles * 25))} min walk` : `${Math.round(e.miles)} mi`;
  const time = hasTime ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
  n.querySelector('.where').textContent = [e.venue, e.trip ? e.city : '', time, dist].filter(Boolean).join(' · ');
  const why = n.querySelector('.why');
  if (e.why) why.textContent = e.why; else why.remove();
  if (e.s >= 100) n.classList.add('fav');
  const t = n.querySelector('.tickets');
  if (e.url) t.href = e.url; else t.remove();
  n.querySelector('.cal').onclick = () => downloadIcs(e);
  const sv = n.querySelector('.save');
  const sync = () => { const on = state.saved.has(e.id); sv.setAttribute('aria-pressed', on); sv.textContent = on ? 'Saved' : 'Save'; };
  sv.onclick = () => { state.saved.has(e.id) ? state.saved.delete(e.id) : state.saved.add(e.id); store.set('saved', [...state.saved]); sync(); if (state.tab === 'saved') render(); };
  sync();
  return n;
}

function downloadIcs(e) {
  const d = new Date(e.date), hasTime = /T\d\d:/.test(e.date);
  const fmt = x => x.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const day = x => x.toISOString().slice(0, 10).replace(/-/g, '');
  const esc = s => (s || '').replace(/[,;\\]/g, m => '\\' + m);
  const start = hasTime ? `DTSTART:${fmt(d)}` : `DTSTART;VALUE=DATE:${day(d)}`;
  const end = hasTime ? `DTEND:${fmt(new Date(+d + 3 * 3600e3))}` : `DTEND;VALUE=DATE:${day(new Date(+d + 864e5))}`;
  const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Shows//EN', 'BEGIN:VEVENT', `UID:${encodeURIComponent(e.id)}@shows`,
    `DTSTAMP:${fmt(new Date())}`, start, end, `SUMMARY:${esc(e.name)}`, `LOCATION:${esc([e.venue, e.city].filter(Boolean).join(', '))}`,
    e.url ? `URL:${e.url}` : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = (e.name || 'show').replace(/[^\w]+/g, '-').slice(0, 40) + '.ics';
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ---------- helpers ----------
const sleep = ms => new Promise(r => setTimeout(r, ms));
function miles(a, b) {
  const R = 3958.8, rad = x => (x * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
let toastTimer;
function toast(msg) { const b = $('#banner'); b.textContent = msg; b.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (b.hidden = true), 6000); }
function subtitle() {
  const parts = [];
  if (state.data.updated) parts.push('Updated ' + new Date(state.data.updated).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }));
  parts.push(state.taste ? `Tuned to ${Object.keys(state.taste.artists).length} artists` : 'Spotify not connected');
  $('#subtitle').textContent = parts.join(' · ');
  const on = !!store.get('spotifyToken');
  $('#spotifyConnect').hidden = on; $('#spotifyRefresh').hidden = $('#spotifyDisconnect').hidden = !on;
  $('#spotifyStatus').textContent = on
    ? `Connected. Using ${state.taste ? Object.keys(state.taste.artists).length : 0} artists from your listening.` : 'Not connected.';
}

// ---------- wiring ----------
function wire() {
  document.querySelectorAll('[role=tab]').forEach(b => b.onclick = () => {
    state.tab = b.dataset.tab; store.set('tab', state.tab);
    document.querySelectorAll('[role=tab]').forEach(x => x.setAttribute('aria-selected', x === b));
    render();
  });
  const saved = store.get('tab'); if (saved) document.querySelector(`[data-tab="${saved}"]`)?.click();
  $('#when').onchange = render; $('#q').oninput = render;
  const s = settings();
  $('#redirectUri').textContent = REDIRECT;
  $('#spotifyClientId').value = s.clientId; $('#tmKey').value = s.tmKey; $('#tripMiles').value = s.tripMiles;
  $('#extraArtists').value = s.extra.join('\n');
  $('#likedGenres').value = s.genres.join(', ');
  $('#likedGenres').onchange = e => store.set('likedGenres', e.target.value.split(',').map(x => x.trim()).filter(Boolean));
  $('#spotifyClientId').onchange = e => store.set('spotifyClientId', e.target.value.trim());
  $('#tmKey').onchange = e => { store.set('tmKey', e.target.value.trim()); state.trips.at = 0; };
  $('#tripMiles').onchange = e => { store.set('tripMiles', +e.target.value || 400); state.trips.at = 0; };
  $('#extraArtists').onchange = e => { store.set('extraArtists', e.target.value.split('\n').map(x => x.trim()).filter(Boolean)); state.trips.at = 0; };
  $('#settingsBtn').onclick = () => $('#settings').showModal();
  $('#settings').addEventListener('close', async () => { render(); await loadTrips(); render(); });
  $('#spotifyConnect').onclick = spotifyLogin;
  $('#spotifyRefresh').onclick = async () => {
    try { state.taste = await loadTaste(); await loadTrips(true); subtitle(); render(); toast('Taste refreshed.'); }
    catch (err) { toast(err.message); }
  };
  $('#spotifyDisconnect').onclick = () => { ['spotifyToken', 'taste'].forEach(store.del); state.taste = baseTaste(); subtitle(); render(); };
}

async function init() {
  wire();
  try {
    const res = await fetch('data/events.json', { cache: 'no-cache' });
    if (res.ok) state.data = await res.json();
  } catch { toast('Offline: showing saved listings.'); }
  render(); subtitle();
  try {
    const fresh = await handleRedirect();
    if (fresh || (store.get('spotifyToken') && (!state.taste || state.taste.base || Date.now() - state.taste.at > 7 * 864e5))) {
      state.taste = await loadTaste(); subtitle(); render();
      if (fresh) toast(`Spotify connected. Tuned to ${Object.keys(state.taste.artists).length} artists.`);
    }
  } catch (err) { toast(err.message); }
  await loadTrips(); render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
init();
