// A small stand-in for Firebase (Realtime Database REST + streaming, and anonymous sign-in),
// so sync and its security can be tested without the internet.
// Requests without a sign-in token follow the older open rules; requests with one follow the
// member-only rules in firebase/database.rules.json (re-implemented here in plain code).
import { createServer } from 'node:http';

const port = Number(process.env.PORT || 47910);
const data = {};
const subs = new Map();   // room -> Set of { res, uid }
let users = 0;

const resolveServerValues = (v) => {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    if (v['.sv'] === 'timestamp' && Object.keys(v).length === 1) return Date.now();
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveServerValues(x)]));
  }
  return v;
};
const getPath = (parts) => parts.reduce((cur, p) => (cur && typeof cur === 'object' && p in cur ? cur[p] : null), data);
const setPath = (parts, v) => {
  let cur = data;
  for (const p of parts.slice(0, -1)) cur = (cur[p] && typeof cur[p] === 'object') ? cur[p] : (cur[p] = {});
  if (v === null || v === undefined) delete cur[parts.at(-1)]; else cur[parts.at(-1)] = v;
};
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,PUT,PATCH,POST,DELETE,OPTIONS', 'Access-Control-Allow-Headers': '*' };
const send = (res, code, obj) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const notify = (room, event, payload) => { for (const s of subs.get(room) || []) s.res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`); };
const isMember = (room, uid) => !!getPath(['rooms', room, 'members', uid]);
const CODE_TTL = 30 * 60000;

// ---- rules ----
function canRead(parts, uid) {
  if (parts[0] === '__all') return true;   // test-only: inspect stored data
  if (uid === undefined) return (parts[0] === 'rooms' && parts[1]?.length >= 12) || (parts[0] === 'codes' && parts[1]?.length === 6);
  if (parts[0] === 'codes') return parts[1]?.length === 6;
  if (parts[0] === 'rooms') return parts[1]?.length >= 12 && isMember(parts[1], uid);
  return false;
}
function canWrite(parts, uid, value, method) {
  if (uid === undefined) return canRead(parts, undefined);
  if (parts[0] === 'rooms') {
    const room = parts[1];
    if (!room || room.length < 12) return false;
    if (isMember(room, uid)) return true;
    if (parts[2] === 'members' && parts[3] === uid && parts.length === 4 && typeof value === 'string') {
      const c = getPath(['codes', value]);
      return !!c && c.room === room && c.at > Date.now() - CODE_TTL;
    }
    const exists = getPath(['rooms', room]) != null;
    return !exists && parts.length === 2 && method === 'PUT' && value && value.owner === uid && value.members && value.members[uid] === true;
  }
  if (parts[0] === 'errors') return parts.length === 2 && getPath(parts) == null && value && typeof value.message === 'string' && value.message.length <= 400;
  if (parts[0] === 'codes' && parts[1]?.length === 6) {
    const cur = getPath(['codes', parts[1]]);
    if (cur && cur.by !== uid && !(cur.at < Date.now() - CODE_TTL)) return false;
    if (value === null) return true;
    return value && value.by === uid && typeof value.room === 'string' && isMember(value.room, uid);
  }
  return false;
}
const uidOf = (url) => { const t = url.searchParams.get('auth'); return t ? t.replace(/^tok-/, '') : undefined; };

createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(200, cors); return res.end(); }
  const url = new URL(req.url, 'http://x');
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    // ---- anonymous sign-in (stands in for identitytoolkit / securetoken) ----
    if (url.pathname === '/v1/accounts:signUp') {
      if (!url.searchParams.get('key')) return send(res, 400, { error: { message: 'API key not valid' } });
      const uid = 'u' + (++users);
      return send(res, 200, { localId: uid, idToken: 'tok-' + uid, refreshToken: 'ref-' + uid, expiresIn: '3600' });
    }
    if (url.pathname === '/v1/token') {
      const r = new URLSearchParams(body).get('refresh_token') || '';
      const uid = r.replace(/^ref-/, '');
      return send(res, 200, { user_id: uid, id_token: 'tok-' + uid, refresh_token: r, expires_in: '3600' });
    }
    if (url.pathname === '/__reset.json') { for (const k of Object.keys(data)) delete data[k]; return send(res, 200, true); }
    if (!url.pathname.endsWith('.json')) return send(res, 404, null);
    const parts = url.pathname.slice(0, -5).split('/').filter(Boolean);
    const uid = uidOf(url);
    if (req.method === 'GET') {
      if (!canRead(parts, uid)) return send(res, 401, { error: 'Permission denied' });
      if (parts[0] === '__all') return send(res, 200, getPath(parts.slice(1)));
      if (!(req.headers.accept || '').includes('text/event-stream')) return send(res, 200, getPath(parts));
      const room = parts[1];
      res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
      res.write(`event: put\ndata: ${JSON.stringify({ path: '/', data: getPath(['rooms', room]) })}\n\n`);
      if (!subs.has(room)) subs.set(room, new Set());
      const s = { res, uid }; subs.get(room).add(s);
      const ka = setInterval(() => res.write('event: keep-alive\ndata: null\n\n'), 10000);
      res.on('close', () => { clearInterval(ka); subs.get(room).delete(s); });
      return;
    }
    let v;
    try { v = resolveServerValues(body ? JSON.parse(body) : null); } catch { return send(res, 400, { error: 'Invalid data; couldn\'t parse JSON object' }); }
    const room = parts[1];
    if (req.method === 'PUT' || req.method === 'DELETE') {
      const value = req.method === 'DELETE' ? null : v;
      if (!canWrite(parts, uid, value, req.method)) return send(res, 401, { error: 'Permission denied' });
      setPath(parts, value);
      if (parts[0] === 'rooms') notify(room, 'put', { path: '/' + parts.slice(2).join('/'), data: value });
      return send(res, 200, value);
    }
    if (req.method === 'POST') {   // add to a list with a generated key
      const id = '-e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      if (!canWrite([...parts, id], uid, v, 'POST')) return send(res, 401, { error: 'Permission denied' });
      setPath([...parts, id], v);
      return send(res, 200, { name: id });
    }
    if (req.method === 'PATCH') {
      for (const k of Object.keys(v)) if (!canWrite([...parts, ...k.split('/').filter(Boolean)], uid, v[k], 'PATCH')) return send(res, 401, { error: 'Permission denied' });
      for (const [k, x] of Object.entries(v)) setPath([...parts, ...k.split('/').filter(Boolean)], x);
      if (parts[0] === 'rooms') notify(room, 'patch', { path: '/' + parts.slice(2).join('/'), data: v });
      return send(res, 200, v);
    }
    send(res, 405, null);
  });
}).listen(port, '127.0.0.1', () => console.log('mock firebase on', port));
