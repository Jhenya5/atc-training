// VATRUS UZTT training progress API: VATSIM Connect login + cards + ATC hours from VATSIM statistics.
// Runs on Cloudflare Workers with a D1 database (binding DB). Settings: see wrangler.toml and README.md.

const AUTH = (env) => env.VATSIM_AUTH_URL || 'https://auth.vatsim.net';
const VATRUS = (env) => (env.VATRUS_API || 'https://backend.new.vatrus.info/vatrus_api/v1').replace(/\/+$/, '');
const STATS = 'https://api.vatsim.net/v2/members/';
const SESSION_DAYS = 30;
const SYNC_MIN_GAP = 15 * 60; // seconds between syncs of one member

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    try {
      const r = await route(req, env, ctx, url);
      for (const [k, v] of Object.entries(cors)) r.headers.set(k, v);
      return r;
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e && e.stack || e);
      return json({ error: e.code || 'server', message: status === 500 ? 'Internal error' : e.message }, status, cors);
    }
  },
  // Daily refresh of everyone's ATC hours (cron in wrangler.toml).
  async scheduled(ev, env, ctx) {
    const { results } = await env.DB.prepare('SELECT cid FROM cards ORDER BY synced ASC LIMIT 40').all();
    for (const r of results) { try { await syncAtc(env, r.cid, true); } catch (e) { console.error('sync', r.cid, e.message); } }
  }
};

async function route(req, env, ctx, url) {
  const p = url.pathname.replace(/\/+$/, '') || '/';
  const m = req.method;
  if (p === '/' ) return json({ ok: true, service: 'vatrus-uztt-progress' });
  if (p === '/auth/device/start' && m === 'POST') return deviceStart(env);
  if (p === '/auth/device/poll' && m === 'POST') return devicePoll(env, await body(req));
  if (p === '/auth/login' && m === 'GET') return login(env, url);
  if (p === '/auth/callback' && m === 'GET') return callback(env, url);
  if (p === '/auth/logout' && m === 'POST') { const s = await session(req, env); await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(s.th).run(); return json({ ok: true }); }

  if (p === '/taf' && m === 'GET') return taf(url, ctx, env);

  const s = await session(req, env);
  if (p === '/api/me' && m === 'GET') {
    const instr = isInstr(env, s.cid);
    if (!instr) await ensureCard(env, s.cid, s.name);
    const q = url.searchParams.get('sync');
    if (q !== '0' && !instr) { try { await syncAtc(env, s.cid, q === 'force'); } catch (e) { console.error('sync', e.message); } }
    return json({ cid: s.cid, name: s.name, role: instr ? 'instructor' : 'student', card: await getCard(env, s.cid, instr) });
  }
  if (p.startsWith('/api/students')) {
    if (!isInstr(env, s.cid)) throw err(403, 'forbidden', 'Instructor only');
    const rest = p.slice('/api/students'.length).split('/').filter(Boolean);
    if (!rest.length && m === 'GET') {
      const { results } = await env.DB.prepare('SELECT cid, name, updated, synced, data FROM cards ORDER BY name COLLATE NOCASE').all();
      return json({ students: results.map(r => ({ cid: r.cid, name: r.name, updated: r.updated, synced: r.synced, summary: brief(r.data) })) });
    }
    if (!rest.length && m === 'POST') {
      const b = await body(req); const cid = cidOf(b.cid);
      await ensureCard(env, cid, String(b.name || '').slice(0, 80));
      try { await syncAtc(env, cid, true); } catch (e) { console.error('sync', e.message); }
      return json({ card: await getCard(env, cid, true) }, 201);
    }
    const cid = cidOf(rest[0]);
    if (rest.length === 1 && m === 'GET') { const c = await getCard(env, cid, true); if (!c) throw err(404, 'not_found', 'No card'); return json({ card: c }); }
    if (rest.length === 1 && m === 'PUT') {
      const b = await body(req); if (!b || typeof b.data !== 'object') throw err(400, 'bad', 'data required');
      const d = JSON.stringify(b.data); if (d.length > 200000) throw err(413, 'too_big', 'Card too large');
      const now = nowS();
      const r = await env.DB.prepare('UPDATE cards SET data=?, name=COALESCE(?, name), updated=?, updated_by=? WHERE cid=?')
        .bind(d, b.name ? String(b.name).slice(0, 80) : null, now, s.cid, cid).run();
      if (!r.meta.changes) throw err(404, 'not_found', 'No card');
      return json({ card: await getCard(env, cid, true) });
    }
    if (rest.length === 1 && m === 'DELETE') {
      await env.DB.batch([env.DB.prepare('DELETE FROM cards WHERE cid=?').bind(cid), env.DB.prepare('DELETE FROM atc WHERE cid=?').bind(cid)]);
      return json({ ok: true });
    }
    if (rest.length === 2 && rest[1] === 'sync' && m === 'POST') { await syncAtc(env, cid, true); return json({ card: await getCard(env, cid, true) }); }
  }
  throw err(404, 'not_found', 'Unknown route');
}

// ---------- login through the VATRUS API device flow (VATRUS's own VATSIM Connect client) ----------
// The student opens the VATRUS sign-in page, signs in with VATSIM and types the code shown on our page.
// We get a VATRUS token once, read the CID from /users/me, revoke the VATRUS token and issue our own session.
async function vatrus(env, path, init) {
  const r = await fetch(VATRUS(env) + path, { ...init, headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(init && init.headers || {}) } });
  let j = {}; try { j = await r.json(); } catch (e) {}
  return { status: r.status, data: j.data, error: j.error };
}
async function deviceStart(env) {
  const r = await vatrus(env, '/auth/vatsim-device/init', { method: 'POST', body: JSON.stringify({ client: 'uztt-progress', version: '1' }) });
  if (r.status !== 200 || !r.data || !r.data.session_id) throw err(502, 'vatrus', r.error || 'VATRUS sign-in is unavailable');
  const sid = rand(24), ttl = Math.min(900, r.data.expires_in || 600);
  await env.DB.prepare('INSERT INTO oauth_state (state, ret, expires) VALUES (?,?,?)').bind('d:' + sid, r.data.session_id, nowS() + ttl).run();
  return json({ sid, user_code: r.data.user_code, url: r.data.url, interval: Math.max(3, r.data.interval || 2), expires_in: ttl });
}
async function devicePoll(env, b) {
  const sid = String(b && b.sid || '');
  if (!/^[0-9a-f]{48}$/.test(sid)) throw err(400, 'bad', 'sid required');
  const row = await env.DB.prepare('SELECT ret, expires FROM oauth_state WHERE state=?').bind('d:' + sid).first();
  if (!row || row.expires < nowS()) throw err(410, 'expired', 'Sign-in expired, start again');
  const r = await vatrus(env, '/auth/vatsim-device/poll', { method: 'POST', body: JSON.stringify({ session_id: row.ret }) });
  if (r.status === 202) return json({ status: 'pending' });
  await env.DB.prepare('DELETE FROM oauth_state WHERE state=? OR expires<?').bind('d:' + sid, nowS()).run();
  if (r.status !== 200 || !r.data || !r.data.access_token) throw err(r.status === 403 ? 403 : 410, 'denied', r.error || 'Sign-in failed, start again');
  const me = await vatrus(env, '/users/me', { headers: { Authorization: 'Bearer ' + r.data.access_token } });
  if (r.data.refresh_token) await vatrus(env, '/auth/logout', { method: 'POST', body: JSON.stringify({ refresh_token: r.data.refresh_token }) }).catch(() => {});
  const u = me.data || {};
  const cid = cidOf(u.login);
  const name = ([u.name || u.first_name || u.firstname, u.lastname || u.last_name].filter(Boolean).join(' ') || u.full_name || u.fullname || ('CID ' + cid)).slice(0, 80);
  const token = rand(32);
  await env.DB.prepare('INSERT INTO sessions (token_hash, cid, name, expires) VALUES (?,?,?,?)').bind(await sha(token), cid, name, nowS() + SESSION_DAYS * 86400).run();
  await env.DB.prepare('DELETE FROM sessions WHERE expires<?').bind(nowS()).run();
  return json({ status: 'ok', token });
}

// ---------- VATSIM Connect with an own OAuth client (alternative; needs VATSIM_CLIENT_ID/SECRET) ----------
async function login(env, url) {
  const ret = safeReturn(env, url.searchParams.get('return'));
  const state = rand(24);
  await env.DB.prepare('INSERT INTO oauth_state (state, ret, expires) VALUES (?,?,?)').bind(state, ret, nowS() + 600).run();
  const q = new URLSearchParams({ client_id: env.VATSIM_CLIENT_ID, redirect_uri: redirectUri(env, url), response_type: 'code', scope: 'full_name vatsim_details', state });
  return Response.redirect(AUTH(env) + '/oauth/authorize?' + q, 302);
}

async function callback(env, url) {
  const state = url.searchParams.get('state') || '', code = url.searchParams.get('code') || '';
  const row = await env.DB.prepare('SELECT ret, expires FROM oauth_state WHERE state=?').bind(state).first();
  await env.DB.prepare('DELETE FROM oauth_state WHERE state=? OR expires<?').bind(state, nowS()).run();
  if (!row || row.expires < nowS()) throw err(400, 'state', 'Login expired, try again');
  if (!code) return Response.redirect(row.ret + '#login=denied', 302);
  const tr = await fetch(AUTH(env) + '/oauth/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: env.VATSIM_CLIENT_ID, client_secret: env.VATSIM_CLIENT_SECRET, redirect_uri: redirectUri(env, url), code })
  });
  if (!tr.ok) throw err(502, 'vatsim', 'VATSIM token exchange failed');
  const tok = await tr.json();
  const ur = await fetch(AUTH(env) + '/api/user', { headers: { Authorization: 'Bearer ' + tok.access_token, Accept: 'application/json' } });
  if (!ur.ok) throw err(502, 'vatsim', 'VATSIM user request failed');
  const u = (await ur.json()).data || {};
  const cid = cidOf(u.cid);
  const pn = u.personal || {};
  const name = (pn.name_full || [pn.name_first, pn.name_last].filter(Boolean).join(' ') || ('CID ' + cid)).slice(0, 80);
  const token = rand(32);
  await env.DB.prepare('INSERT INTO sessions (token_hash, cid, name, expires) VALUES (?,?,?,?)').bind(await sha(token), cid, name, nowS() + SESSION_DAYS * 86400).run();
  await env.DB.prepare('DELETE FROM sessions WHERE expires<?').bind(nowS()).run();
  // The token goes back in the URL fragment: never sent to any server, the page moves it into localStorage.
  return Response.redirect(row.ret + '#token=' + token, 302);
}

async function session(req, env) {
  const h = req.headers.get('Authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!t) throw err(401, 'login', 'Login required');
  const th = await sha(t);
  const r = await env.DB.prepare('SELECT cid, name, expires FROM sessions WHERE token_hash=?').bind(th).first();
  if (!r || r.expires < nowS()) throw err(401, 'login', 'Session expired');
  return { cid: r.cid, name: r.name, th };
}

// ---------- cards ----------
async function ensureCard(env, cid, name) {
  const now = nowS();
  await env.DB.prepare('INSERT INTO cards (cid, name, data, updated, synced) VALUES (?,?,?,?,0) ON CONFLICT(cid) DO UPDATE SET name=CASE WHEN ?<>\'\' THEN ? ELSE cards.name END')
    .bind(cid, name || '', '{}', now, name || '', name || '').run();
}

async function getCard(env, cid, instr) {
  const c = await env.DB.prepare('SELECT cid, name, data, updated, updated_by, synced FROM cards WHERE cid=?').bind(cid).first();
  if (!c) return null;
  const { results } = await env.DB.prepare('SELECT conn_id, callsign, start, end, minutes FROM atc WHERE cid=? ORDER BY start DESC LIMIT 2000').bind(cid).all();
  let data = {}; try { data = JSON.parse(c.data || '{}'); } catch (e) {}
  let vr = null;
  try { await ensureVatrusTable(env); const v = await env.DB.prepare('SELECT data, fetched FROM vatrus WHERE cid=?').bind(cid).first();
    if (v) { vr = JSON.parse(v.data); vr.fetched = v.fetched; if (!instr) delete vr.comments; } } catch (e) {}
  return { cid: c.cid, name: c.name, data, updated: c.updated, updated_by: c.updated_by, synced: c.synced, vatrus: vr,
    atc: results.map(r => ({ id: String(r.conn_id), cs: r.callsign, start: r.start, end: r.end, min: r.minutes })) };
}

function brief(raw) {
  try { const d = JSON.parse(raw || '{}'); const ev = d.ev || {}; return { done: Object.keys(ev).filter(k => ev[k] && ev[k].done) }; } catch (e) { return { done: [] }; }
}

// ---------- ATC hours from VATSIM statistics ----------
async function syncAtc(env, cid, force) {
  const c = await env.DB.prepare('SELECT synced FROM cards WHERE cid=?').bind(cid).first();
  if (!c) return;
  if (nowS() - (c.synced || 0) < (force ? 60 : SYNC_MIN_GAP)) return;
  const prefixes = (env.ATC_PREFIXES || 'UZTT_,UZTR_').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
  const since = env.ATC_SINCE || '2020-01-01';
  const known = new Set((await env.DB.prepare('SELECT conn_id FROM atc WHERE cid=?').bind(cid).all()).results.map(r => String(r.conn_id)));
  const add = [];
  const headers = { Accept: 'application/json', 'User-Agent': 'vatrus-uztt-progress' };
  if (env.VATSIM_API_KEY) headers['X-API-Key'] = env.VATSIM_API_KEY;
  outer: for (let page = 0; page < 20; page++) {
    const r = await fetch(STATS + cid + '/atc?limit=100&offset=' + page * 100, { headers });
    if (r.status === 404) break;
    if (!r.ok) throw err(502, 'stats', 'VATSIM statistics unavailable (' + r.status + ')');
    const j = await r.json();
    const items = j.items || j.data || [];
    if (!items.length) break;
    let sawKnown = false;
    for (const it of items) {
      const c2 = it.connection_id && typeof it.connection_id === 'object' ? it.connection_id : it;
      const id = String(c2.id ?? it.id ?? '');
      const cs = String(c2.callsign || it.callsign || '').toUpperCase();
      const start = c2.start || it.start, end = c2.end || it.end;
      if (!id || !start) continue;
      if (start.slice(0, 10) < since) break outer;
      if (known.has(id)) { sawKnown = true; continue; }
      if (!end) continue; // still online: picked up next time
      if (!prefixes.some(pr => cs.startsWith(pr))) continue;
      const min = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60000));
      add.push(env.DB.prepare('INSERT OR IGNORE INTO atc (cid, conn_id, callsign, start, end, minutes) VALUES (?,?,?,?,?,?)').bind(cid, id, cs, start, end, min));
    }
    if (sawKnown || items.length < 100) break; // list is newest first: older pages are already stored
  }
  add.push(env.DB.prepare('UPDATE cards SET synced=? WHERE cid=?').bind(nowS(), cid));
  await env.DB.batch(add);
  try { await syncVatrus(env, cid); } catch (e) { console.error('vatrus', cid, e.message); }
}

// ---------- student data from the VATRUS API (external key, sector "students"; roster is public) ----------
let vatrusTable = false;
async function ensureVatrusTable(env) {
  if (vatrusTable) return;
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS vatrus (cid INTEGER PRIMARY KEY, data TEXT NOT NULL, fetched INTEGER NOT NULL)').run();
  vatrusTable = true;
}
function rosterItem(x) {
  return { positions: (x.positions || []).map(p => String(p && p.code || p || '')).filter(Boolean), solo: !!x.is_solo, guest: !!x.is_guest,
    active: x.active !== false, from: x.active_from || null, to: x.active_to || null };
}
async function syncVatrus(env, cid) {
  await ensureVatrusTable(env);
  let d = null;
  if (env.VATRUS_API_KEY) {
    const actor = String(env.VATRUS_ACTOR || (env.INSTRUCTOR_CIDS || '').split(',')[0] || '').trim();
    const r = await vatrus(env, '/students/' + cid + '?actor=' + encodeURIComponent(actor), { headers: { 'X-Api-Key': env.VATRUS_API_KEY } });
    if (r.status === 200 && r.data) {
      const s = r.data;
      d = { src: 'students', fullName: [s.name, s.lastname].filter(Boolean).join(' '), rating: s.atc_rating || '', last: s.last_atctr_activity || null, solo: s.solo || null,
        fir: s.fir && s.fir.code || '', airport: s.airport && s.airport.code || '',
        roster: (s.atc_roster || []).map(rosterItem),
        exams: (s.exams || []).map(e => ({ name: e.type && (typeof e.type.name === 'object' ? e.type.name : { ru: e.type.name }) || {}, kind: e.type && e.type.session_type || '',
          created: e.create_date || null, closed: e.closed_date || null, status: e.pass_status || '', mark: e.mark || '' })),
        comments: (s.comments || []).map(c => ({ date: c.comment_date || null, by: c.comment_by ? [c.comment_by.name, c.comment_by.lastname].filter(Boolean).join(' ') || String(c.comment_by.login || '') : '',
          text: String(c.text || '').slice(0, 2000), alert: !!c.is_alert })) };
    } else if (r.status !== 404) console.error('vatrus students', cid, r.status, r.error);
  }
  if (!d) { // not on the VATRUS student list (or no key): public roster only
    const r = await vatrus(env, '/roster/' + cid);
    if (r.status === 200) d = { src: 'roster', roster: (Array.isArray(r.data) ? r.data : (r.data && r.data.items) || []).map(rosterItem) };
    else if (r.status !== 404) console.error('vatrus roster', cid, r.status, r.error);
  }
  if (d && d.src === 'students' && d.fullName) {
    await env.DB.prepare("UPDATE cards SET name=? WHERE cid=? AND (name='' OR name LIKE 'CID %')").bind(d.fullName.slice(0, 80), cid).run();
  }
  if (d) delete d.fullName;
  if (d) await env.DB.prepare('INSERT INTO vatrus (cid, data, fetched) VALUES (?,?,?) ON CONFLICT(cid) DO UPDATE SET data=excluded.data, fetched=excluded.fetched')
    .bind(cid, JSON.stringify(d), nowS()).run();
}

// ---------- helpers ----------
function isInstr(env, cid) { return (env.INSTRUCTOR_CIDS || '').split(',').map(s => s.trim()).includes(String(cid)); }
function cidOf(v) { const s = String(v ?? '').trim(); if (!/^\d{6,8}$/.test(s)) throw err(400, 'cid', 'Bad CID'); return Number(s); }
function redirectUri(env, url) { return env.REDIRECT_URI || (url.origin + '/auth/callback'); }
function safeReturn(env, r) {
  const allowed = (env.SITE_ORIGINS || 'https://jhenya5.github.io').split(',').map(s => s.trim());
  try { const u = new URL(r); if (allowed.includes(u.origin)) return u.origin + u.pathname + u.search; } catch (e) {}
  return allowed[0] + '/atc-training/progress/';
}
function corsHeaders(req, env) {
  const o = req.headers.get('Origin') || '';
  const allowed = (env.SITE_ORIGINS || 'https://jhenya5.github.io').split(',').map(s => s.trim());
  if (!allowed.includes(o)) return {};
  return { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS', 'Access-Control-Allow-Headers': 'Authorization,Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' };
}
async function body(req) { try { return await req.json(); } catch (e) { throw err(400, 'bad', 'JSON body required'); } }
function json(o, status = 200, h = {}) { return new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...h } }); }
function err(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }
function nowS() { return Math.floor(Date.now() / 1000); }
function rand(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
async function sha(s) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join(''); }

// Public: raw TAF for the course weather block. The browser cannot call the sources directly (no CORS / paid key),
// so the page asks us. Source 1: metar-taf.com API (key kept as the secret METAR_TAF_KEY); source 2: aviationweather.gov (free).
// Cached for 30 minutes, so the paid API costs at most ~48 calls a day.
const TAF_ALIAS = { UZTT: ['UZTT', 'UTTT'], UTTT: ['UTTT', 'UZTT'] };
function findTaf(o, d) {
  if (d > 6 || o == null) return '';
  if (typeof o === 'string') return /^\s*TAF\s/.test(o) ? o.trim() : '';
  if (typeof o === 'object') for (const k of Object.keys(o)) { const r = findTaf(o[k], d + 1); if (r) return r; }
  return '';
}
async function taf(url, ctx, env) {
  const icao = (url.searchParams.get('icao') || 'UZTT').toUpperCase();
  if (!/^[A-Z]{4}$/.test(icao)) throw err(400, 'bad_icao', 'Bad ICAO');
  const ids = TAF_ALIAS[icao] || [icao];
  const key = new Request('https://taf.cache/' + icao);
  const hit = await caches.default.match(key);
  const H = { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' };
  if (hit) return new Response(hit.body, { headers: H });
  let text = '', src = '';
  if (env.METAR_TAF_KEY) {
    for (const id of ids) {
      try {
        const r = await fetch('https://api.metar-taf.com/taf?api_key=' + encodeURIComponent(env.METAR_TAF_KEY) + '&v=2.3&locale=en-US&id=' + id);
        if (r.ok) { text = findTaf(await r.json(), 0); if (text) { src = 'metar-taf.com'; break; } }
        else console.error('metar-taf status', r.status);
      } catch (e) { console.error('metar-taf', e.message); }
    }
  }
  if (!text) {
    for (const id of ids) {
      try {
        const r = await fetch('https://aviationweather.gov/api/data/taf?format=raw&ids=' + id, { headers: { 'User-Agent': 'vatrus-uztt-training' } });
        if (r.ok) { text = (await r.text()).trim(); if (text) { src = 'aviationweather.gov'; break; } }
      } catch (e) { console.error('awc', e.message); }
    }
  }
  const res = new Response(JSON.stringify({ icao, taf: text, source: src }), { headers: H });
  ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
