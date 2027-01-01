// End to end: real server, real git.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'site-')), PORT = 3977, B = `http://localhost:${PORT}`, PW = 'a long test password', env = { ...process.env, DATA_DIR: T + '/data', PORT, PUBLIC_URL: B };
const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@t', NO_PROXY: 'localhost', no_proxy: 'localhost' };
const git = (cwd, ...a) => execFileSync('git', a, { cwd, env: gitEnv, encoding: 'utf8', stdio: 'pipe' });
const auth = `http://charan:${encodeURIComponent(PW)}@localhost:${PORT}`;
let server, cookie;
const get = (p, o = {}) => fetch(B + p, { redirect: 'manual', ...o, headers: { ...(o.in ? { cookie } : {}), ...o.headers } });
const post = (p, data, o = {}) => fetch(B + p, { method: 'POST', redirect: 'manual', body: new URLSearchParams(data), headers: { origin: B, ...(o.out ? {} : { cookie }), 'x-forwarded-for': o.ip || '9.9.9.9', ...o.headers } });
before(async () => {
  execFileSync('node', ['dist/server.mjs', 'password'], { env, input: PW });
  server = spawn('node', ['dist/server.mjs'], { env, stdio: 'inherit' });
  for (let i = 0; i < 50; i++) { try { if ((await get('/health')).ok) break; } catch {} await new Promise(r => setTimeout(r, 100)); }
  const r = await post('/login', { user: 'charan', password: PW }, { out: true }); assert.equal(r.status, 303); cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => { server.kill(); fs.rmSync(T, { recursive: true, force: true }); });

test('strangers cannot change anything', async () => {
  for (const p of ['/new', '/settings', '/order']) assert.equal((await post(p, { name: 'x', slug: 'x' }, { out: true })).headers.get('location'), '/login');
  assert.equal((await post('/new', { name: 'x', slug: 'x' }, { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await get('/settings', { headers: { cookie: 'owner=9999999999999.forged' } })).status, 303);
});
test('push, browse and clone', async () => {
  assert.equal((await post('/new', { name: 'Demo <b>', slug: 'demo', public: 'on', link: 'javascript:alert(1)' })).status, 400);
  assert.equal((await post('/new', { name: 'Bad', slug: 'login', public: 'on' })).status, 400);
  assert.equal((await post('/new', { name: 'Bad', slug: 'bad', public: 'on', source: 'https://github.com/a/b --upload-pack=x' })).status, 400);
  assert.equal((await post('/new', { name: 'Demo <b>', slug: 'demo', public: 'on', description: 'D' })).status, 303);
  const w = T + '/work'; fs.mkdirSync(w + '/src/deep dir', { recursive: true }); git(w, 'init', '-q', '-b', 'master');
  fs.writeFileSync(w + '/README.md', '# Hi\n<script>alert(1)</script><img src=x onerror=alert(1)>\n\n[c](src/a.js) ![p](./p.png) [j](javascript:alert(1))\n\n```mermaid\nflowchart TD\n  A["<b>x</b>"] --> B\n```\n');
  fs.writeFileSync(w + '/src/a.js', '/* one\ntwo */\nconst needle = "<img onerror=1>";\n'); fs.writeFileSync(w + '/src/deep dir/ü#?.py', 'x = 1\n'); fs.writeFileSync(w + '/page.html', '<script>alert(1)</script>'); fs.writeFileSync(w + '/big.bin', Buffer.alloc(3e6, 7).fill(0, 0, 10));
  git(w, 'add', '.'); git(w, 'commit', '-qm', 'First <i>'); git(w, 'branch', 'feature/x');
  assert.throws(() => git(w, 'push', B + '/demo.git', 'master')); assert.throws(() => git(w, 'push', `http://charan:wrong@localhost:${PORT}/demo.git`, 'master'));
  git(w, 'push', '-q', auth + '/demo.git', 'master', 'feature/x');
  git(T, 'clone', '-q', B + '/demo.git', 'copy'); assert.equal(fs.readFileSync(T + '/copy/src/a.js', 'utf8'), fs.readFileSync(w + '/src/a.js', 'utf8'));
  const page = await (await get('/demo')).text();
  assert.ok(!/<script>alert|onerror=alert|href="javascript/.test(page)); assert.ok(page.includes('Demo &lt;b&gt;') && page.includes('First &lt;i&gt;') && page.includes('href="/demo/file/master/src/a.js"') && page.includes('src="/demo/raw/master/p.png"') && page.includes('class="mermaid"'));
  for (const p of ['/', '/demo/tree/feature/x/src', '/demo/file/feature/x/src/a.js', '/demo/file/master/src/deep%20dir/%C3%BC%23%3F.py', '/demo/commits/master', '/demo/commits/master/src/a.js', '/demo/branches', '/demo/file/master/big.bin', '/demo/search?q=NEEDLE']) { const r = await get(p), t = await r.text(); assert.equal(r.status, 200, p); assert.ok(!t.includes('<img onerror') && !t.includes('undefined') && !t.includes('[object'), p); }
  assert.ok((await (await get('/demo/search?q=NEEDLE')).text()).includes('<mark>needle</mark>'));
  const sha = git(w, 'rev-parse', 'HEAD').trim(); assert.equal((await get('/demo/commit/' + sha)).status, 200);
  const r = await get('/demo/raw/master/page.html'); assert.match(r.headers.get('content-type'), /text\/plain/); assert.match(r.headers.get('content-security-policy'), /sandbox/);
  assert.equal((await (await get('/demo/raw/master/big.bin')).arrayBuffer()).byteLength, 3e6);
  assert.equal(Buffer.from(await (await get('/demo/zip/master')).arrayBuffer()).subarray(0, 2).toString(), 'PK');
  for (const p of ['/demo/file/master/nope', '/demo/tree/--output=x', '/demo/commit/--help', '/demo/raw/master/%2e%2e/%2e%2e/site.json', '/assets/%2e%2e%2fserver.mjs', '/demo/file/master/a%00b', '/%ff', '/nope']) assert.equal((await get(p)).status, 404, p);
  assert.equal((await get('/demo/search?q=--open-files-in-pager=id')).status, 200);
});
test('pictures, colours and code samples are safe', async () => {
  for (const pictures of ['javascript:alert(1)', '//evil.example/a.png', 'data:image/png;base64,AA', 'http://x.example/a.png', '/login', 'a".png\nb.exe']) assert.equal((await post('/demo/settings', { do: 'save', name: 'Demo <b>', public: 'on', pictures })).status, 400, pictures);
  assert.equal((await post('/demo/settings', { do: 'save', name: 'Demo <b>', public: 'on', pictures: 'docs/a b.png\nhttps://x.example/b.png', colour: 'red;background:url(x)' })).status, 200);
  const t = await (await get('/')).text(); assert.ok(t.includes('/demo/raw/master/docs/a%20b.png') && t.includes('--c:#2f57ff') && !t.includes('background:url(x)') && !t.includes('undefined'));
  assert.ok((await (await get('/samples.json')).json()).demo.includes('needle'));
});
test('a hidden project is invisible, and indistinguishable from a missing one', async () => {
  await post('/demo/settings', { do: 'save', name: 'Demo' });
  for (const p of ['/demo', '/demo/raw/master/README.md', '/demo/zip/master']) assert.equal((await get(p)).status, 404);
  assert.ok(!(await (await get('/')).text()).includes('Demo')); assert.deepEqual(await (await get('/samples.json')).json(), {}); assert.equal((await get('/demo', { in: true })).status, 200);
  assert.throws(() => git(T, 'clone', '-q', B + '/demo.git', 'no')); git(T, 'clone', '-q', auth + '/demo.git', 'yes');
  const s = async n => (await get(`/${n}.git/info/refs?service=git-upload-pack`)).status; assert.equal(await s('demo'), 401); assert.equal(await s('never-existed'), 401);
});
test('wrong passwords are slowed down per visitor, and deleting needs the name', async () => {
  for (let i = 0; i < 10; i++) assert.equal((await post('/login', { user: 'charan', password: 'no' + i }, { out: true, ip: '6.6.6.6' })).status, 401);
  assert.equal((await post('/login', { user: 'charan', password: PW }, { out: true, ip: '6.6.6.6' })).status, 429);
  assert.equal((await post('/login', { user: 'charan', password: PW }, { out: true, ip: '7.7.7.7' })).status, 303);
  assert.equal((await post('/demo/settings', { do: 'delete', confirm: 'x' })).status, 400); assert.ok(fs.existsSync(T + '/data/repos/demo.git'));
  assert.equal((await post('/demo/settings', { do: 'delete', confirm: 'demo' })).status, 303); assert.ok(!fs.existsSync(T + '/data/repos/demo.git'));
});
