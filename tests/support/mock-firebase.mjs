// A small stand-in for the Firebase Realtime Database REST + streaming API, so sync can be tested offline.
// It follows the same rules as the real database: rooms need codes of 12+ characters, join codes are 6 characters.
import { createServer } from 'node:http';

const port = Number(process.env.PORT || 47910);
const data = {};
const subs = new Map(); // room -> Set of response streams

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
const allowed = (parts) => parts.length >= 2 && ((parts[0] === 'rooms' && parts[1].length >= 12) || (parts[0] === 'codes' && parts[1].length === 6));
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,PUT,PATCH,DELETE,OPTIONS', 'Access-Control-Allow-Headers': '*' };
const send = (res, code, obj) => { res.writeHead(code, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const notify = (room, event, payload) => { for (const r of subs.get(room) || []) r.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`); };

createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(200, cors); return res.end(); }
  const url = new URL(req.url, 'http://x');
  if (!url.pathname.endsWith('.json')) return send(res, 404, null);
  const parts = url.pathname.slice(0, -5).split('/').filter(Boolean);
  if (url.pathname === '/__reset.json') { for (const k of Object.keys(data)) delete data[k]; return send(res, 200, true); }
  if (!allowed(parts)) return send(res, 401, { error: 'Permission denied' });
  if (req.method === 'GET') {
    if (!(req.headers.accept || '').includes('text/event-stream')) return send(res, 200, getPath(parts));
    const room = parts[1];
    res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    res.write(`event: put\ndata: ${JSON.stringify({ path: '/', data: getPath(['rooms', room]) })}\n\n`);
    if (!subs.has(room)) subs.set(room, new Set());
    subs.get(room).add(res);
    const ka = setInterval(() => res.write('event: keep-alive\ndata: null\n\n'), 10000);
    req.on('close', () => { clearInterval(ka); subs.get(room).delete(res); });
    return;
  }
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const v = resolveServerValues(body ? JSON.parse(body) : null);
    const room = parts[1];
    if (req.method === 'PUT' || req.method === 'DELETE') {
      setPath(parts, req.method === 'DELETE' ? null : v);
      if (parts[0] === 'rooms') notify(room, 'put', { path: '/' + parts.slice(2).join('/'), data: req.method === 'DELETE' ? null : v });
      return send(res, 200, req.method === 'DELETE' ? null : v);
    }
    if (req.method === 'PATCH') {
      for (const [k, x] of Object.entries(v)) setPath([...parts, ...k.split('/').filter(Boolean)], x);
      if (parts[0] === 'rooms') notify(room, 'patch', { path: '/' + parts.slice(2).join('/'), data: v });
      return send(res, 200, v);
    }
    send(res, 405, null);
  });
}).listen(port, '127.0.0.1', () => console.log('mock firebase on', port));
