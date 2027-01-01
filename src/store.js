// The site's own records: one small JSON file, written safely.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA, REPOS } from './git.js';

const FILE = path.join(DATA, 'site.json');
fs.mkdirSync(REPOS, { recursive: true, mode: 0o750 });

export const site = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {
  owner: { name: 'Charan Achanta', user: 'charan', about: '', links: [], email: undefined }, password: null, secret: crypto.randomBytes(32).toString('hex'), projects: [],
};
export const save = () => {
  fs.writeFileSync(FILE + '.new', JSON.stringify(site, null, 2), { mode: 0o600 });
  fs.renameSync(FILE + '.new', FILE);
};
export const find = slug => site.projects.find(p => p.slug === slug);

const RESERVED = new Set(['login', 'logout', 'new', 'settings', 'assets', 'health', 'order', 'favicon', 'robots', 'api', 'admin']);
export const goodSlug = s => /^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$/.test(s) && !RESERVED.has(s);
export const goodLink = s => { try { return ['https:', 'http:'].includes(new URL(s).protocol); } catch { return false; } };

const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(pw, salt, 32, { N: 16384, r: 8, p: 1 }, (e, k) => e ? no(e) : ok(k)));
export const setPassword = async pw => {
  const salt = crypto.randomBytes(16).toString('hex');
  site.password = { salt, hash: (await scrypt(pw, salt)).toString('hex') };
  site.secret = crypto.randomBytes(32).toString('hex'); // signs out every browser
  save();
};
const fails = new Map(), WINDOW = 15 * 60e3;
setInterval(() => { const t = Date.now(); for (const [k, v] of fails) if (v.until < t) fails.delete(k); }, 60e3).unref();
export const blocked = ip => { const f = fails.get(ip); return !!f && f.n >= 10 && f.until > Date.now(); };
let checking = 0;
export const checkPassword = async (user, pw, ip) => {
  if (!site.password || blocked(ip) || checking >= 4 || pw.length > 200) return false;
  checking++;
  try {
    const same = crypto.timingSafeEqual(await scrypt(pw, site.password.salt), Buffer.from(site.password.hash, 'hex')) && user === site.owner.user;
    if (same) { fails.delete(ip); return true; }
    const f = fails.get(ip); fails.set(ip, { n: (f && f.until > Date.now() ? f.n : 0) + 1, until: Date.now() + WINDOW });
    return false;
  } finally { checking--; }
};
const sign = v => crypto.createHmac('sha256', site.secret).update(v).digest('base64url');
export const newSession = () => { const v = String(Date.now() + 30 * 864e5); return `${v}.${sign(v)}`; };
export const validSession = c => {
  const [v, s] = String(c || '').split('.'); if (!v || !s) return false;
  const a = Buffer.from(s), b = Buffer.from(sign(v));
  return a.length === b.length && crypto.timingSafeEqual(a, b) && +v > Date.now();
};
