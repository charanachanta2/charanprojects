// Everything that runs git. Names from visitors are never passed to git until they have been
// matched against the real list of branches and tags; after that only commit ids are used.
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';

export const DATA = path.resolve(process.env.DATA_DIR || './data');
export const REPOS = path.join(DATA, 'repos');
export const dirOf = slug => path.join(REPOS, slug + '.git');

const env = {
  PATH: process.env.PATH, HOME: DATA, LANG: 'C.UTF-8', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', GIT_LITERAL_PATHSPECS: '1',
  ...Object.fromEntries(['HTTPS_PROXY', 'https_proxy', 'SSL_CERT_FILE', 'GIT_SSL_CAINFO'].filter(k => process.env[k]).map(k => [k, process.env[k]])),
};
// Small limits, because this shares a small server with other apps.
const LIMITS = ['core.quotePath=false', 'core.hooksPath=/dev/null', 'pack.threads=1', 'index.threads=1', 'grep.threads=1', 'pack.windowMemory=24m', 'pack.deltaCacheSize=16m',
  'core.packedGitLimit=96m', 'core.packedGitWindowSize=8m', 'core.deltaBaseCacheLimit=16m', 'core.bigFileThreshold=8m', 'gc.autoDetach=true',
  'receive.maxInputSize=600m', 'receive.denyDeleteCurrent=refuse', 'uploadpack.allowFilter=true', 'protocol.allow=never', 'protocol.https.allow=always'].flatMap(c => ['-c', c]);

export class Busy extends Error {}
const lane = (max, maxWaiting) => {
  let running = 0; const waiting = [];
  const release = () => { running--; waiting.shift()?.(); };
  return async () => {
    if (running >= max) {
      if (waiting.length >= maxWaiting) throw new Busy('busy');
      await new Promise(r => waiting.push(r));
    }
    running++; let done = false;
    return () => { if (!done) { done = true; release(); } };
  };
};
const quick = lane(4, 80), heavy = lane(2, 12);

/** Starts git with a place in a queue, so a burst of visitors can't use up the server. */
export const start = async (args, { slug, big = false, timeout = 15000, extraEnv } = {}) => {
  const release = await (big ? heavy : quick)();
  const child = spawn('git', [...LIMITS, ...(slug ? ['--git-dir', dirOf(slug)] : []), ...args], { env: { ...env, ...extraEnv }, stdio: ['pipe', 'pipe', 'pipe'] });
  const timer = setTimeout(() => child.kill('SIGKILL'), timeout);
  child.err = '';
  child.stderr.on('data', d => { if (child.err.length < 4000) child.err += d; });
  child.stdin.on('error', () => {});
  child.finished = new Promise(r => {
    const end = code => { clearTimeout(timer); release(); r(code); };
    child.on('close', end); child.on('error', () => end(-1));
  });
  return child;
};

/** Runs git and returns its output. `cap` stops it once that many bytes have arrived. */
export const run = async (slug, args, { cap = 24e6, ok = [0], ...opts } = {}) => {
  const child = await start(args, { slug, ...opts });
  child.stdin.end();
  const parts = []; let size = 0, cut = false;
  child.stdout.on('data', d => {
    if (cut) return;
    parts.push(d); size += d.length;
    if (size > cap) { cut = true; child.kill('SIGKILL'); }
  });
  const code = await child.finished;
  if (!cut && !ok.includes(code)) throw Object.assign(new Error(child.err.trim() || 'git failed'), { git: true });
  const out = Buffer.concat(parts); out.cut = cut; return out;
};
const text = async (...a) => (await run(...a)).toString('utf8');

const cache = new Map();
/** Remembers results that can't change, because their key holds a commit id. */
export const remember = async (key, make) => {
  if (cache.has(key)) { const v = cache.get(key); cache.delete(key); cache.set(key, v); return v; }
  const p = make(); cache.set(key, p);
  if (cache.size > 160) cache.delete(cache.keys().next().value);
  try { return await p; } catch (e) { cache.delete(key); throw e; }
};

export const refs = async slug => {
  const out = await text(slug, ['for-each-ref', '--sort=-creatordate', '--count=500', '--format=%(refname)%00%(objectname)%00%(*objectname)%00%(creatordate:unix)%00%(subject)', 'refs/heads', 'refs/tags']);
  return out.split('\n').filter(Boolean).map(l => {
    const [ref, sha, peeled, time, subject] = l.split('\0');
    const tag = ref.startsWith('refs/tags/');
    return { name: ref.slice(tag ? 10 : 11), tag, sha: peeled || sha, time: +time, subject };
  });
};
export const head = async (slug, list) => {
  const name = (await text(slug, ['symbolic-ref', '--short', 'HEAD'])).trim();
  const branches = list.filter(r => !r.tag);
  return branches.find(r => r.name === name) || branches.find(r => r.name === 'main') || branches.find(r => r.name === 'master') || branches[0] || null;
};
export const setHead = (slug, branch) => run(slug, ['symbolic-ref', 'HEAD', 'refs/heads/' + branch]);

/** Splits "feature/login/src/app.js" into a real branch, tag or commit and the path after it. */
export const locate = async (slug, list, segments) => {
  for (let n = Math.min(segments.length, 12); n > 0; n--) {
    const name = segments.slice(0, n).join('/');
    const hit = list.find(r => r.name === name && !r.tag) || list.find(r => r.name === name);
    if (hit) return { ref: name, sha: hit.sha, path: segments.slice(n).join('/') };
  }
  if (/^[0-9a-f]{7,40}$/.test(segments[0] || '')) {
    const sha = (await text(slug, ['rev-parse', '--verify', '--quiet', '--end-of-options', segments[0] + '^{commit}'], { ok: [0, 1, 128] })).trim();
    if (/^[0-9a-f]{40}$/.test(sha)) return { ref: sha.slice(0, 10), sha, path: segments.slice(1).join('/') };
  }
  return null;
};

const parseTree = out => out.toString('utf8').split('\0').filter(Boolean).map(l => {
  const tab = l.indexOf('\t'); const [mode, type, sha, size] = l.slice(0, tab).split(/ +/);
  return { mode, type, sha, size: +size || 0, path: l.slice(tab + 1) };
});
export const allFiles = (slug, sha) => remember(`all ${slug} ${sha}`, async () => parseTree(await run(slug, ['ls-tree', '-r', '-l', '-z', sha])));
export const entry = async (slug, sha, p) => p ? parseTree(await run(slug, ['ls-tree', '-l', '-z', sha, '--', p]))[0] || null : { type: 'tree', path: '' };
export const list = (slug, sha, p) => remember(`ls ${slug} ${sha} ${p}`, async () => {
  const items = parseTree(await run(slug, ['ls-tree', '-l', '-z', sha, ...(p ? ['--', p + '/'] : [])]));
  return items.sort((a, b) => (b.type === 'tree') - (a.type === 'tree') || a.path.localeCompare(b.path));
});
/** The newest commit that touched each item of a folder. */
export const lastChanges = (slug, sha, p, items) => remember(`last ${slug} ${sha} ${p}`, async () => {
  const found = {}, wanted = new Set(items.map(i => i.path)), base = p ? p + '/' : '';
  const out = (await run(slug, ['log', '-n', '3000', '--format=%x01%H%x00%ct%x00%s', '--name-only', '--no-renames', sha, ...(p ? ['--', p] : [])], { cap: 12e6 })).toString('utf8');
  for (const block of out.split('\x01').slice(1)) {
    const lines = block.split('\n'), [id, time, subject] = lines[0].split('\0');
    for (const f of lines.slice(2)) {
      if (!f.startsWith(base)) continue;
      const name = base + f.slice(base.length).split('/')[0];
      if (wanted.delete(name)) found[name] = { sha: id, time: +time, subject };
    }
    if (!wanted.size) break;
  }
  return found;
}).catch(() => ({}));

export const blob = (slug, sha, cap) => run(slug, ['cat-file', 'blob', sha], { cap });
export const commits = async (slug, sha, { skip = 0, count = 40, path: p } = {}) =>
  (await text(slug, ['log', `--skip=${skip}`, '-n', String(count), '--format=%H%x00%ct%x00%an%x00%s', sha, ...(p ? ['--', p] : [])]))
    .split('\n').filter(Boolean).map(l => { const [id, time, author, subject] = l.split('\0'); return { sha: id, time: +time, author, subject }; });
export const countCommits = (slug, sha) => remember(`count ${slug} ${sha}`, async () => +(await text(slug, ['rev-list', '--count', sha])));
export const commit = async (slug, sha) => {
  const [id, time, author, parents, subject, body] = (await text(slug, ['show', '-s', '--format=%H%x00%ct%x00%an%x00%P%x00%s%x00%b', sha])).split('\0');
  const patch = await run(slug, ['show', '--format=', '--patch', '--first-parent', '-m', '-M', '--no-ext-diff', '--no-textconv', '--no-color', sha], { cap: 500e3 });
  return { sha: id, time: +time, author, parents: parents.split(' ').filter(Boolean), subject, body: body.trim(), patch: patch.toString('utf8'), cut: patch.cut };
};
export const search = async (slug, sha, q) => {
  const out = await run(slug, ['grep', '-n', '-I', '-i', '-F', '-z', '--max-count=4', '-e', q, sha], { cap: 600e3, ok: [0, 1], timeout: 8000, big: true });
  const files = new Map();
  for (const l of out.toString('utf8').split('\n')) {
    const [where, line, ...rest] = l.split('\0'); if (!rest.length) continue;
    const p = where.slice(sha.length + 1);
    if (!files.has(p)) { if (files.size >= 50) break; files.set(p, []); }
    files.get(p).push({ line: +line, text: rest.join('\0').slice(0, 240) });
  }
  return [...files].map(([p, hits]) => ({ path: p, hits }));
};

export const create = async slug => { await run(null, ['init', '-q', '--bare', '-b', 'main', dirOf(slug)]); };
export const GITHUB = /^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
export const copyFrom = async (slug, url, branch) => {
  if (!GITHUB.test(url)) throw new Error('Not a GitHub address');
  const tmp = dirOf(slug) + '.part';
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    await run(null, ['clone', '-q', '--bare', ...(branch ? ['--branch=' + branch] : []), '--', url, tmp], { big: true, timeout: 15 * 60e3 });
    fs.rmSync(dirOf(slug), { recursive: true, force: true });
    fs.renameSync(tmp, dirOf(slug));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
};
/** Brings in new commits from GitHub. Never overwrites work that exists only here. */
export const pullFrom = (slug, url) => {
  if (!GITHUB.test(url)) throw new Error('Not a GitHub address');
  return run(slug, ['fetch', '-q', '--', url, 'refs/heads/*:refs/heads/*', 'refs/tags/*:refs/tags/*'], { big: true, timeout: 10 * 60e3 });
};
export const remove = slug => fs.rmSync(dirOf(slug), { recursive: true, force: true });
