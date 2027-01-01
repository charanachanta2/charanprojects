import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as git from './git.js';
import * as view from './views.js';
import { site, save, find, goodSlug, goodLink, setPassword, checkPassword, blocked, newSession, validSession } from './store.js';
import { checkReleases } from './releases.js';
import { outline, lines, markdown, isBinary, parsePatch } from './code.js';

const PORT = +process.env.PORT || 3100, BASE = (process.env.PUBLIC_URL || `http://localhost:${PORT}`).replace(/\/$/, '');
const SECURE = BASE.startsWith('https:'), COOKIE = SECURE ? '__Host-owner' : 'owner';
const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'assets');
const VERSION = process.env.BUILD_ID || (fs.existsSync(ASSETS) ? Math.round(fs.statSync(path.join(ASSETS, 'style.css')).mtimeMs).toString(36) : 'dev');
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' https: data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const TYPES = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.webp': 'image/webp' };
const IMAGES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', ico: 'image/x-icon', svg: 'image/svg+xml', avif: 'image/avif' };

class Stop extends Error { constructor(code, title, text) { super(title); Object.assign(this, { code, title, text }); } }
const missing = () => new Stop(404, 'Page not found', "There is nothing at this address. It may have been moved or removed.");
const ipOf = req => String(req.headers['x-forwarded-for'] || '').split(',').pop().trim() || req.socket.remoteAddress;
const send = (res, code, body, headers = {}) => { res.writeHead(code, headers); res.end(body); };
const html = (ctx, title, body, { code = 200, ...o } = {}) => send(ctx.res, code, view.page({ title, body, owner: ctx.owner, v: VERSION, ...o }), { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-cache' });
const go = (res, to) => send(res, 303, '', { location: to });
const form = req => new Promise((ok, no) => {
  let s = ''; req.setEncoding('utf8');
  req.on('data', d => { s += d; if (s.length > 20000) { no(new Stop(413, 'Too much text', 'Shorten it and try again.')); req.destroy(); } });
  req.on('end', () => ok(Object.fromEntries(new URLSearchParams(s)))); req.on('error', no);
});

// ---------- git push and clone ----------
const basic = async req => {
  const m = /^Basic (.+)$/i.exec(req.headers.authorization || ''); if (!m) return false;
  const s = Buffer.from(m[1], 'base64').toString('utf8'), i = s.indexOf(':');
  return i > 0 && checkPassword(s.slice(0, i), s.slice(i + 1), ipOf(req));
};
const SERVICE = /^git-(upload|receive)-pack$/;
const gitHttp = async (req, res, slug, rest, url) => {
  const p = find(slug), service = rest === 'info/refs' ? url.searchParams.get('service') : rest;
  if (!SERVICE.test(service || '') || req.method !== (rest === 'info/refs' ? 'GET' : 'POST')) return send(res, 403, 'Use git to open this address.\n', { 'content-type': 'text/plain' });
  const write = service === 'git-receive-pack';
  if (write || !p?.public) {
    if (blocked(ipOf(req))) return send(res, 429, 'Too many wrong passwords. Wait 15 minutes.\n', { 'content-type': 'text/plain' });
    if (!await basic(req)) return send(res, 401, 'Only the owner can do this.\n', { 'www-authenticate': 'Basic realm="Owner only", charset="UTF-8"', 'content-type': 'text/plain' });
  }
  if (!p || p.busy || !fs.existsSync(git.dirOf(slug))) return send(res, 404, 'No such project.\n', { 'content-type': 'text/plain' });
  const noCache = { 'cache-control': 'no-cache, max-age=0, must-revalidate' };
  const protocol = /^version=[012]$/.test(req.headers['git-protocol'] || '') && !write ? { GIT_PROTOCOL: req.headers['git-protocol'] } : {};
  const cmd = service.slice(4), info = rest === 'info/refs';
  if (!info && req.headers['content-type'] !== `application/x-${service}-request`) return send(res, 415, 'Wrong type.\n');
  const child = await git.start([cmd, '--stateless-rpc', ...(info ? ['--http-backend-info-refs'] : []), git.dirOf(slug)], { big: !info, timeout: info ? 20e3 : 30 * 60e3, extraEnv: protocol });
  if (res.destroyed) return child.kill('SIGKILL');
  res.on('close', () => { if (!res.writableFinished && !write) child.kill('SIGKILL'); });
  res.writeHead(200, { ...noCache, 'content-type': `application/x-${service}-${info ? 'advertisement' : 'result'}` });
  if (info) { const s = `# service=${service}\n`; res.write((s.length + 4).toString(16).padStart(4, '0') + s + '0000'); child.stdin.end(); }
  else {
    const body = req.headers['content-encoding'] === 'gzip' ? req.pipe(zlib.createGunzip()) : req;
    body.on('error', () => child.kill('SIGKILL')); req.on('aborted', () => child.kill('SIGKILL')); body.pipe(child.stdin);
  }
  child.stdout.pipe(res, { end: false });
  const code = await child.finished;
  try {
    // After the first push, show whichever branch arrived. Done before git hears the push is over.
    if (!info && write && code === 0) { const refs = await git.refs(slug), h = await git.head(slug, refs); if (h) await git.setHead(slug, h.name); }
  } catch (e) { console.error('after push', slug, e.message); }
  // A command that broke off must not look like a finished one.
  if (code === 0) res.end(); else { if (child.err) console.error(cmd, slug, child.err.trim()); res.destroy(); }
};

// ---------- pages ----------
const ready = async p => {
  if (p.busy || p.problem || !fs.existsSync(git.dirOf(p.slug))) return { refs: [], top: null };
  const refs = await git.refs(p.slug); return { refs, top: refs.length ? await git.head(p.slug, refs) : null };
};
const home = async ctx => {
  const rows = await Promise.all(site.projects.filter(p => p.public || ctx.owner).map(async p => {
    try {
      const { top } = await ready(p); if (!top) return { p };
      const [files, [last], count] = await Promise.all([git.allFiles(p.slug, top.sha), git.commits(p.slug, top.sha, { count: 1 }), git.countCommits(p.slug, top.sha)]);
      return { p, ref: top.name, o: outline(files), last, count };
    } catch (e) { if (e instanceof git.Busy) throw e; console.error(p.slug, e.message); return { p }; }
  }));
  const totals = { files: rows.reduce((n, r) => n + (r.o?.files || 0), 0), commits: rows.reduce((n, r) => n + (r.count || 0), 0) };
  html(ctx, site.owner.name, view.home({ rows, owner: ctx.owner, totals }), { desc: site.owner.about, front: true });
};
/** A stretch of each public project's own code, for the drawing at the top of the home page. */
const samples = async ctx => {
  const out = {};
  for (const p of site.projects.filter(p => p.public).slice(0, 12)) {
    const { top } = await ready(p); if (!top) continue;
    out[p.slug] = await git.remember(`sample ${p.slug} ${top.sha}`, async () => {
      const files = await git.allFiles(p.slug, top.sha), o = outline(files), main = o.langs[0]?.name;
      const pick = o.bars.filter(b => b.lang === main && b.size < 120e3).sort((a, b) => b.size - a.size)[0] || o.bars[0]; if (!pick) return '';
      const buf = await git.blob(p.slug, files.find(f => f.path === pick.path).sha, 130e3);
      return buf.toString('utf8').replace(/[^\x21-\x7e]+/g, ' ').slice(0, 6000);
    });
  }
  send(ctx.res, 200, JSON.stringify(out), { 'content-type': 'application/json', 'cache-control': 'public, max-age=300' });
};
const README = /^readme(\.(md|markdown|txt))?$/i;
const asMarkdown = async (c, item, dir) => {
  const buf = await git.blob(c.p.slug, item.sha, 600e3); if (buf.cut || isBinary(buf)) return null;
  const at = k => `/${c.p.slug}/${k}/${view.enc(c.ref)}/`;
  return markdown(buf.toString('utf8'), { fileBase: at('file'), rawBase: at('raw'), dir });
};
const project = async (ctx, p, kind, segs) => {
  const { req, res, url, owner } = ctx, c = { p, owner, refs: [], ref: null }, title = t => `${t ? t + ' in ' : ''}${p.name}, ${site.owner.name}`;
  if (p.busy || p.problem) { if (!(owner && kind === 'settings')) return html(ctx, title(), view.message(p.name, p.busy ? 'The code is being copied from GitHub. Reload in a minute.' : owner ? p.problem : 'This project will be here soon.'), { code: 503 }); }
  const r = await ready(p); c.refs = r.refs; c.ref = r.top?.name; c.sha = r.top?.sha;
  if (kind === 'settings') return owner ? projectSettings(ctx, c) : go(res, '/login');
  if (req.method !== 'GET' && req.method !== 'HEAD') throw new Stop(405, 'Not allowed', 'This page can only be read.');
  if (!c.ref) { if (kind) throw missing(); return html(ctx, title(), view.empty(c, BASE), { desc: p.description }); }
  const opts = { index: !kind, wide: true };

  if (kind === 'branches' && !segs.length) return html(ctx, title('Branches'), view.branches(c), opts);
  if (kind === 'search') {
    c.q = (url.searchParams.get('q') || '').trim().slice(0, 100); if (c.q.length < 2 || /[\0\n]/.test(c.q)) return go(res, '/' + p.slug);
    return html(ctx, title(c.q), view.search(c, await git.search(p.slug, c.sha, c.q)), opts);
  }
  if (kind && !['tree', 'file', 'raw', 'commits', 'commit', 'zip'].includes(kind)) throw missing();
  let at = { ref: c.ref, sha: c.sha, path: '' };
  if (segs.length) { at = await git.locate(p.slug, c.refs, segs); if (!at) throw missing(); }
  Object.assign(c, { ref: at.ref, sha: at.sha });

  if (kind === 'zip') {
    const child = await git.start(['archive', '--format=zip', `--prefix=${p.slug}/`, at.sha], { slug: p.slug, big: true, timeout: 5 * 60e3 }); child.stdin.end();
    res.on('close', () => child.kill('SIGKILL'));
    res.writeHead(200, { 'content-type': 'application/zip', 'content-disposition': `attachment; filename="${p.slug}.zip"` }); child.stdout.pipe(res); return;
  }
  if (kind === 'commit') { const k = await git.commit(p.slug, at.sha); c.ref = r.top.name; return html(ctx, title(k.subject), view.commit(c, k, parsePatch(k.patch)), opts); }
  if (kind === 'commits') {
    const n = Math.min(500, Math.max(1, parseInt(url.searchParams.get('page')) || 1)), items = await git.commits(p.slug, at.sha, { skip: (n - 1) * 40, count: 41, path: at.path });
    if (!items.length) throw missing();
    return html(ctx, title('Commits'), view.commits(c, { path: at.path, items: items.slice(0, 40), page: n, more: items.length > 40 }), opts);
  }
  const item = await git.entry(p.slug, at.sha, at.path); if (!item || item.type === 'commit') throw missing();
  if (item.type === 'tree') {
    if (kind === 'raw') throw missing(); if (kind === 'file') return go(res, `/${p.slug}/tree/${view.enc(at.ref)}/${view.enc(at.path)}`);
    const items = await git.list(p.slug, at.sha, at.path), rd = items.filter(i => i.type === 'blob' && README.test(i.path.split('/').pop())).sort((a, b) => /\.md$/i.test(b.path) - /\.md$/i.test(a.path))[0];
    const [last, readme, files, count, [tip]] = await Promise.all([git.lastChanges(p.slug, at.sha, at.path, items), rd && asMarkdown(c, rd, at.path), git.allFiles(p.slug, at.sha), git.countCommits(p.slug, at.sha), git.commits(p.slug, at.sha, { count: 1, path: at.path })]);
    return html(ctx, title(at.path), view.folder(c, { path: at.path, items, last, readme, outline: outline(files), count, tip, base: BASE }), { ...opts, desc: p.description });
  }
  if (kind === 'tree' || !kind) return go(res, `/${p.slug}/file/${view.enc(at.ref)}/${view.enc(at.path)}`);
  const ext = at.path.split('.').pop().toLowerCase();
  if (kind === 'raw') {
    // Files from a project are never allowed to act as pages of this site.
    const child = await git.start(['cat-file', 'blob', item.sha], { slug: p.slug, big: item.size > 2e6, timeout: 5 * 60e3 }); child.stdin.end(); res.on('close', () => child.kill('SIGKILL'));
    const base = { 'content-length': item.size, 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox", 'cache-control': p.public ? 'public, max-age=300' : 'private, no-cache' };
    let begun = false; child.stdout.on('data', d => {
      if (!begun) { begun = true; res.writeHead(200, { ...base, 'content-type': IMAGES[ext] || (isBinary(d) ? 'application/octet-stream' : 'text/plain; charset=utf-8') }); }
      if (!res.write(d)) { child.stdout.pause(); res.once('drain', () => child.stdout.resume()); }
    });
    child.stdout.on('end', () => { if (!begun) res.writeHead(200, { ...base, 'content-type': 'text/plain; charset=utf-8' }); res.end(); }); return;
  }
  const o = outline(await git.allFiles(p.slug, at.sha)), base = { path: at.path, item, outline: o }, show = x => html(ctx, title(at.path), view.file(c, { ...base, ...x }), opts);
  if (IMAGES[ext] && !(ext === 'svg' && url.searchParams.has('plain'))) return show({ image: true });
  if (item.size > 1.2e6) return show({ note: 'This file is too large to show here.' });
  const buf = await git.blob(p.slug, item.sha, 2e6); if (isBinary(buf)) return show({ note: "This isn't a text file, so it can't be shown here." });
  const md = /\.(md|markdown)$/i.test(at.path);
  if (md && !url.searchParams.has('plain')) { const x = await asMarkdown(c, item, at.path.includes('/') ? at.path.slice(0, at.path.lastIndexOf('/')) : ''); if (x != null) return show({ html: x }); }
  show({ rows: lines(buf.toString('utf8'), at.path), plain: md });
};

// ---------- owner only ----------
const read = f => ({ name: (f.name || '').trim().slice(0, 60), description: (f.description || '').replace(/\s+/g, ' ').trim().slice(0, 300), tags: (f.tags || '').split(',').map(s => s.trim().slice(0, 30)).filter(Boolean).slice(0, 8),
  link: (f.link || '').trim(), colour: /^#[0-9a-f]{6}$/i.test(f.colour || '') ? f.colour.toLowerCase() : '#2f57ff', pictures: (f.pictures || '').split('\n').map(s => s.trim()).filter(Boolean).slice(0, 2), source: (f.source || '').trim().replace(/(\.git)?\/?$/, ''), public: f.public === 'on' });
const goodPicture = s => s.length < 300 && (/^https:\/\/\S+$/.test(s) ? goodLink(s) : /^\/assets\/[a-z0-9-]+\.webp$/.test(s) || /^[^/:][^:?#]*\.(png|jpe?g|webp|gif|avif|svg)$/i.test(s));
const wrong = d => d.pictures.some(s => !goodPicture(s)) ? 'Each picture should be a file in the project, such as docs/screen.png, or an address that starts with https://.' : !d.name ? 'Give the project a name.' : d.link && !goodLink(d.link) ? 'The link needs to start with https://.' : d.source && !git.GITHUB.test(d.source) ? 'The GitHub address should look like https://github.com/you/project.' : null;
const copyIn = async (p, branch) => {
  p.busy = true; delete p.problem; save();
  try { await git.copyFrom(p.slug, p.source, branch); }
  catch (e) { console.error('copy', p.slug, e.message); p.problem = "The code couldn't be copied from GitHub. Check that the address is right and the project is public, then delete this and add it again."; }
  delete p.busy; save();
};
const create = async ctx => {
  if (ctx.req.method !== 'POST') return html(ctx, 'Add project', view.create());
  const f = await form(ctx.req), d = read(f), slug = (f.slug || '').trim().toLowerCase();
  const error = wrong(d) || (!goodSlug(slug) ? 'That web address can\'t be used. Try small letters, numbers and dashes.' : find(slug) ? 'Another project already uses that web address.' : null);
  if (error) return html(ctx, 'Add project', view.create({ ...f, public: d.public }, error), { code: 400 });
  const p = { slug, ...d, added: Date.now() }; site.projects.push(p); save();
  if (p.source) copyIn(p); else await git.create(slug);
  go(ctx.res, '/' + slug);
};
const projectSettings = async (ctx, c) => {
  const p = c.p, show = (o, code) => html(ctx, `Settings for ${p.name}`, view.settings(c, o), { code });
  if (ctx.req.method !== 'POST') return show();
  const f = await form(ctx.req);
  if (p.busy) return show({ error: 'Wait until the code has been copied.' }, 409);
  if (f.do === 'delete') {
    if ((f.confirm || '').trim() !== p.slug) return show({ error: `Nothing was deleted. Type ${p.slug} exactly to confirm.` }, 400);
    git.remove(p.slug); site.projects = site.projects.filter(x => x !== p); save(); return go(ctx.res, '/');
  }
  if (f.do === 'pull' && p.source) {
    try { await git.pullFrom(p.slug, p.source); return show({ done: 'This project now has the newest commits from GitHub.' }); }
    catch (e) { console.error('pull', p.slug, e.message); return show({ error: /rejected/.test(e.message) ? 'Some branches have different commits here and on GitHub, so those were left alone.' : "GitHub couldn't be reached, or the project there isn't public." }, 502); }
  }
  const d = read(f), error = wrong(d); if (error) return show({ error }, 400);
  if (p.source !== d.source) delete p.release;
  Object.assign(p, d); save(); if (process.env.NODE_ENV === 'production') checkReleases();
  if (f.branch && c.refs.some(r => !r.tag && r.name === f.branch)) { await git.setHead(p.slug, f.branch); c.ref = f.branch; }
  show({ done: 'Changes saved.' });
};
const profile = async ctx => {
  const show = (o, code) => html(ctx, 'Settings', view.profile(o), { code });
  if (ctx.req.method !== 'POST') return show();
  const f = await form(ctx.req);
  if (f.do === 'password') {
    if ((f.next || '').length < 12 || f.next.length > 200) return show({ error: 'The new password needs at least 12 characters.' }, 400);
    if (!await checkPassword(site.owner.user, f.old || '', ctx.ip)) return show({ error: "The current password isn't right." }, 400);
    await setPassword(f.next); return go(ctx.res, '/login');
  }
  const links = (f.links || '').split('\n').map(l => l.trim()).filter(Boolean).slice(0, 8).map(l => { const i = l.lastIndexOf(' '); return { name: l.slice(0, i).trim().slice(0, 30), url: l.slice(i + 1) }; });
  if (!(f.name || '').trim()) return show({ error: 'Add your name.' }, 400);
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return show({ error: "That email address doesn't look right." }, 400);
  if (links.some(l => !l.name || !goodLink(l.url))) return show({ error: 'Each link needs a name, a space, then an address that starts with https://.' }, 400);
  Object.assign(site.owner, { name: f.name.trim().slice(0, 60), about: (f.about || '').replace(/\s+/g, ' ').trim().slice(0, 400), links, email: (f.email || '').trim().slice(0, 120) }); save(); show({ done: 'Changes saved.' });
};
const signIn = async ctx => {
  if (ctx.req.method !== 'POST') return ctx.owner ? go(ctx.res, '/') : html(ctx, 'Owner sign in', view.login(), { index: false });
  const f = await form(ctx.req);
  if (blocked(ctx.ip)) return html(ctx, 'Owner sign in', view.login('Too many wrong tries. Wait 15 minutes, then try again.', f.user), { code: 429 });
  if (!await checkPassword((f.user || '').trim(), f.password || '', ctx.ip)) return html(ctx, 'Owner sign in', view.login("That username and password don't match.", f.user), { code: 401 });
  ctx.res.setHeader('set-cookie', `${COOKIE}=${newSession()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000${SECURE ? '; Secure' : ''}`); go(ctx.res, '/');
};

const handle = async (req, res) => {
  res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'strict-origin-when-cross-origin'); res.setHeader('content-security-policy', CSP);
  if (SECURE) res.setHeader('strict-transport-security', 'max-age=31536000');
  let url, segs; try { url = new URL(req.url, 'http://x'); segs = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { throw missing(); }
  if (segs.some(s => s.includes('\0') || s === '..' || s === '.')) throw missing();
  const [a, b, ...rest] = segs;
  if (a?.endsWith('.git') && b) return gitHttp(req, res, a.slice(0, -4), [b, ...rest].join('/'), url);
  if (a === 'health') return send(res, 200, 'ok\n', { 'content-type': 'text/plain' });
  if (a === 'robots.txt') return send(res, 200, 'User-agent: *\n' + ['tree', 'file', 'raw', 'commit', 'commits', 'zip', 'search', 'branches'].map(k => `Disallow: /*/${k}`).join('\n') + '\n', { 'content-type': 'text/plain' });
  if (a === 'assets') {
    const f = path.join(ASSETS, path.basename(b || '')); if (!b || rest.length || !fs.existsSync(f)) throw missing();
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream', 'cache-control': url.search || f.endsWith('.woff2') ? 'public, max-age=31536000, immutable' : 'public, max-age=86400' }); return fs.createReadStream(f).pipe(res);
  }
  if (!['GET', 'HEAD', 'POST'].includes(req.method)) throw new Stop(405, 'Not allowed', 'This page can only be read.');
  // Forms only count when they were sent from this site's own pages.
  if (req.method === 'POST' && req.headers.origin !== new URL(BASE).origin) throw new Stop(403, 'Not sent', 'Open this site directly and try again.');
  const cookie = (req.headers.cookie || '').split(/; */).find(c => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  const ctx = { req, res, url, ip: ipOf(req), owner: validSession(cookie) };
  if (!a) return home(ctx);
  if (a === 'samples.json' && !b) return samples(ctx);
  if (a === 'login' && !b) return signIn(ctx);
  if (['logout', 'new', 'settings', 'order'].includes(a) && !b) {
    if (!ctx.owner) return go(res, '/login');
    if (a === 'new') return create(ctx); if (a === 'settings') return profile(ctx);
    if (req.method !== 'POST') return go(res, '/');
    if (a === 'logout') { res.setHeader('set-cookie', `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${SECURE ? '; Secure' : ''}`); return go(res, '/'); }
    const f = await form(req), i = site.projects.findIndex(p => p.slug === f.slug), j = i + (f.by === '-1' ? -1 : 1);
    if (i >= 0 && j >= 0 && j < site.projects.length) { [site.projects[i], site.projects[j]] = [site.projects[j], site.projects[i]]; save(); } return go(res, '/');
  }
  const p = find(a.replace(/\.git$/, '')); if (!p || !(p.public || ctx.owner)) throw missing();
  if (a.endsWith('.git')) return go(res, '/' + p.slug);
  return project(ctx, p, b, rest);
};

const serve = () => {
  for (const p of site.projects) if (p.busy) { if (p.source) copyIn(p); else delete p.busy; }
  if (process.env.NODE_ENV === 'production') { checkReleases(); setInterval(checkReleases, 3 * 3600e3).unref(); }
  const server = http.createServer((req, res) => handle(req, res).catch(e => {
    if (!(e instanceof Stop) && !(e instanceof git.Busy)) console.error(req.method, req.url.split('?')[0], e.message);
    if (res.headersSent) return res.destroy();
    const s = e instanceof Stop ? e : e instanceof git.Busy ? new Stop(503, 'Busy right now', 'Many people are looking at once. Try again in a few seconds.') : new Stop(500, 'Something went wrong', "This page couldn't be made. Try again, and check the server's log if it keeps happening.");
    html({ res, owner: false }, s.title, view.message(s.title, s.text), { code: s.code, index: false });
  }));
  server.requestTimeout = 30 * 60e3; server.headersTimeout = 20e3; server.maxConnections = 400;
  server.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log(`Ready on ${PORT} for ${BASE}`));
  const stop = () => { server.close(() => process.exit(0)); server.closeIdleConnections(); setTimeout(() => process.exit(0), 20e3).unref(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
};
const stdin = async () => { let s = ''; for await (const d of process.stdin) s += d; return s.replace(/\r?\n$/, ''); };
const cmd = process.argv[2];
if (cmd === 'password') {
  const pw = await stdin(); if (pw.length < 12 || pw.length > 200) { console.error('The password needs 12 to 200 characters.'); process.exit(1); }
  await setPassword(pw); console.log('Password saved.');
} else if (cmd === 'seed') {
  const seed = JSON.parse(fs.readFileSync(process.argv[3], 'utf8')); let failed = 0;
  if (!site.projects.length) { Object.assign(site.owner, seed.owner); save(); }
  if (site.owner.email === undefined) { site.owner.email = seed.owner.email; save(); }
  for (const { branch, oldLink, ...s } of seed.projects) {
    let p = find(s.slug);
    // Projects added by an older version get the new settings. Anything the owner has chosen stays.
    if (p) { for (const k of ['colour', 'pictures', 'demo']) if (p[k] === undefined && s[k] !== undefined) p[k] = s[k]; if (oldLink && p.link === oldLink) p.link = s.link; save(); }
    if (p && !p.problem && !p.busy && fs.existsSync(git.dirOf(p.slug))) continue;
    if (!p) { if (site.seeded?.includes(s.slug)) continue; p = { public: true, tags: [], added: Date.now(), ...s }; site.projects.push(p); }
    process.stdout.write(`  ${p.name} ... `); await copyIn(p, branch); if (p.problem) failed++; else (site.seeded ??= []).push(p.slug); save(); console.log(p.problem ? 'could not be copied' : 'done');
  }
  process.exit(failed ? 2 : 0);
} else serve();
