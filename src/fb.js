// Talking to the Firebase Realtime Database over its REST API.
//
// When a Firebase "Web API key" is set, every device signs in automatically as an anonymous user
// (no account, no password; Firebase gives the device an id and a token that lasts an hour).
// The database rules then only let members of a tournament read or change it. Without a key the
// app still works with the older, simpler rules.
import { app } from './state.js';
import { syncDb } from './sync.js';

export const DEFAULT_KEY = 'AIzaSyCkCG3veSMbe21HlYm7e9Kuhzs39TB8SNs';   // the organizer's public Web API key (safe to publish; the rules do the protecting)
const ls = { get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
export const apiKey = () => (app.DB.sync && app.DB.sync.key) || ls.get('ytm-key') || DEFAULT_KEY;
export function setApiKey(k) { app.DB.sync = { ...(app.DB.sync || {}), key: k }; ls.set('ytm-key', k); }
// the sign-in service addresses can be pointed at a local stand-in for the automated tests
const authHost = () => ls.get('ytm-auth-host') || 'https://identitytoolkit.googleapis.com';
const tokenHost = () => ls.get('ytm-auth-host') || 'https://securetoken.googleapis.com';

let session = (() => { try { return JSON.parse(ls.get('ytm-auth') || 'null'); } catch { return null; } })();
const keep = (s) => { session = s; ls.set('ytm-auth', JSON.stringify(s)); return s.idToken; };
export const uid = () => (session && session.key === apiKey() ? session.uid : null);

/** A valid sign-in token, or null when no API key is set. Signs in or refreshes when needed. */
export async function token(force = false) {
  const key = apiKey();
  if (!key) return null;
  if (session && session.key === key && !force && session.exp - 60000 > Date.now()) return session.idToken;
  if (session && session.key === key && session.refreshToken) {
    const r = await fetch(`${tokenHost()}/v1/token?key=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(session.refreshToken) });
    if (r.ok) { const j = await r.json(); return keep({ key, uid: j.user_id, idToken: j.id_token, refreshToken: j.refresh_token, exp: Date.now() + Number(j.expires_in) * 1000 }); }
  }
  const r = await fetch(`${authHost()}/v1/accounts:signUp?key=${encodeURIComponent(key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' });
  if (!r.ok) throw 'signin';
  const j = await r.json();
  return keep({ key, uid: j.localId, idToken: j.idToken, refreshToken: j.refreshToken, exp: Date.now() + Number(j.expiresIn) * 1000 });
}

/** Full address of a database path, with the sign-in token attached when there is one. */
export async function fbUrl(path) {
  const t = await token();
  return `${syncDb()}${path}.json${t ? '?auth=' + encodeURIComponent(t) : ''}`;
}

/** One database request. Throws the HTTP status (401 = refused by the rules) or 'net' when offline. */
export async function fb(method, path, body) {
  const go = async () => {
    try { return await fetch(await fbUrl(path), { method, body: body === undefined ? undefined : JSON.stringify(body) }); }
    catch { throw 'net'; }
  };
  let r = await go();
  if (r.status === 401 && apiKey()) { await token(true); r = await go(); }   // token expired: sign in again once
  if (!r.ok) throw r.status;
  return r.json();
}
