// Pages. h`` escapes every value; raw() marks HTML that is already safe.
import { esc } from './code.js';
import { site } from './store.js';
import { inStore } from './releases.js';
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(s);
const put = v => v == null || v === false ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : esc(v);
export const h = (s, ...v) => raw(s.reduce((a, x, i) => a + x + (i < v.length ? put(v[i]) : ''), ''));

export const enc = p => p.split('/').map(encodeURIComponent).join('/');
const fmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
export const date = t => t ? h`<time datetime="${new Date(t * 1000).toISOString()}">${fmt.format(t * 1000)}</time>` : '';
export const size = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
const plural = (n, w) => `${n.toLocaleString('en-IN')} ${w}${n === 1 ? '' : 's'}`;
const cls = lang => 'l-' + lang.toLowerCase().replace(/\+/g, 'p').replace(/#/g, 'sharp');

export const page = ({ title, body, owner, v, desc, index = true, wide, front }) => '<!doctype html>' + h`<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>${desc && h`<meta name="description" content="${desc}"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}">`}${!index && h`<meta name="robots" content="noindex">`}
<meta name="color-scheme" content="light dark"><link rel="icon" href="/assets/icon.svg" type="image/svg+xml"><link rel="stylesheet" href="/assets/style.css?${v}"><script src="/assets/client.js?${v}"></script>${front && h`<script src="/assets/home.js?${v}" defer></script>`}</head>
<body class="${front ? 'front' : wide ? 'wide' : ''}"><a class="skip" href="#main">Skip to content</a>
<header class="top"><a class="mark" href="/">${site.owner.title || site.owner.name}</a><nav aria-label="Site">${owner ? h`<a href="/new">Add project</a><a href="/settings">Settings</a><form method="post" action="/logout"><button class="plain">Sign out</button></form>` : h`<a href="/login">Owner sign in</a>`}<button class="plain" data-theme-switch>Dark</button></nav></header>
<main id="main">${body}</main></body></html>`;

/** The drawing on every project: one bar per source file, as tall as the file is big. */
const drawing = (p, ref, o, here) => o?.bars.length > 0 && h`<div class="files" data-files><div class="bars">${o.bars.map(b =>
  h`<a tabindex="-1" href="/${p.slug}/file/${enc(ref)}/${enc(b.path)}" class="${cls(b.lang)}${b.path === here ? ' here' : ''}" data-f="${b.path}" data-s="${size(b.size)}"><i style="height:${b.h}%"></i></a>`)}</div><p class="tip" aria-hidden="true"></p></div>`;
const legend = o => o?.langs.length > 0 && h`<ul class="langs">${o.langs.slice(0, 4).filter(l => l.share >= 0.005).map(l => h`<li class="${cls(l.name)}"><i></i>${l.name} <span>${l.share > 0.995 ? 100 : (l.share * 100).toFixed(l.share < 0.1 ? 1 : 0)}%</span></li>`)}</ul>`;

/** Black or white, whichever reads better on a colour. */
const inkOn = hex => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.24 ? '#000' : '#fff'; };
const colourOf = p => p.colour || '#2f57ff';
const paint = p => `--c:${colourOf(p)};--on:${inkOn(colourOf(p))}`;
const pictureUrl = (p, ref, s) => /^(https:|\/assets\/)/.test(s) ? s : `/${p.slug}/raw/${enc(ref || 'main')}/${enc(s)}`;

const signals = h`<div class="signals" data-signals><canvas width="720" height="560" role="img" aria-label="A road junction seen from above, with cars waiting at four sets of lights"></canvas>
<div class="readout"><table><thead><tr><th>Road</th><th>Cars</th><th>Priority</th><th>Green</th></tr></thead><tbody>${['North', 'South', 'East', 'West'].map(d => h`<tr><th scope="row"><button type="button">${d}</button></th><td>0</td><td>0</td><td>0s</td></tr>`)}</tbody></table>
<p>This is the real formula, running live. Press a road to send it more cars.</p><button type="button" class="hold">Pause</button></div></div>`;

/** Each project with a wide picture gets a different scene, in turn, so no two neighbours move alike. */
const SCENES = ['open', 'stand', 'slices', 'name', 'tour', 'rise'];
const withScenes = rows => { let n = 0; return rows.map(r => ({ ...r, scene: r.p.demo === 'signals' ? 'demo' : r.p.pictures?.length > 1 ? 'pair' : r.p.pictures?.length ? SCENES[n++ % SCENES.length] : 'none' })); };

export const home = ({ rows, owner, totals }) => h`<section class="hero" data-hero="${JSON.stringify(rows.filter(r => r.p.public && r.ref).slice(0, 12).map(({ p }) => ({ slug: p.slug, name: p.name, colour: colourOf(p) })))}">
<div class="hello"><h1>${site.owner.name}</h1>${site.owner.about && h`<p>${site.owner.about}</p>`}
${rows.length > 0 && h`<ul class="pick" aria-label="Projects">${rows.map(({ p }) => h`<li><a href="#${p.slug}" data-pick="${p.slug}" style="${paint(p)}">${p.name}</a></li>`)}</ul>`}</div>
<div class="stage"><canvas role="img" aria-label="A portrait of ${site.owner.name}, drawn with characters from the code of these projects"></canvas><noscript><img src="/assets/portrait.webp" alt=""></noscript><p class="cap"><span aria-hidden="true"></span><button type="button" class="hold">Pause</button></p></div></section>
${rows.length ? h`<nav class="rail" aria-label="Jump to a project">${rows.map(({ p }) => h`<a href="#${p.slug}" data-go="${p.slug}"><span>${p.name}</span></a>`)}</nav><div class="sheets">${withScenes(rows).map(({ p, ref, o, last, scene }, i) => h`<section id="${p.slug}" aria-label="${p.name}" class="sheet ${scene}" style="${paint(p)}">${scene === 'name' && h`<p class="big" aria-hidden="true">${p.name}</p>`}<div class="say"><h2><a href="/${p.slug}">${p.name}</a></h2><p>${p.description}</p>${!p.public && h`<p class="hidden">Hidden. Only you can see this.</p>`}
${p.tags.length > 0 && h`<ul class="made">${p.tags.map(t => h`<li>${t}</li>`)}</ul>`}
<p class="do"><a class="main" href="/${p.slug}">See the code</a>${p.link && h`<a href="${p.link}" rel="noopener">${inStore(p) ? 'Get it from Microsoft Store' : 'Try it'}</a>`}${p.release && h`<a href="${p.release.url}" rel="noopener">Download latest release</a>`}</p>
${p.busy ? h`<p class="note">Copying from GitHub. Reload in a minute.</p>` : p.problem ? h`<p class="note">${owner ? p.problem : 'Coming soon.'}</p>` : !ref ? h`<p class="note">No code yet.</p>` : last && h`<p class="note">Updated ${date(last.time)}</p>`}
${owner && h`<form class="move" method="post" action="/order"><input type="hidden" name="slug" value="${p.slug}"><button name="by" value="-1" ${i === 0 && raw('disabled')} aria-label="Move ${p.name} up">Up</button><button name="by" value="1" ${i === rows.length - 1 && raw('disabled')} aria-label="Move ${p.name} down">Down</button><a href="/${p.slug}/settings">Settings</a></form>`}</div>
${p.demo === 'signals' ? signals : p.pictures?.length > 0 && h`<a class="pics" href="/${p.slug}" tabindex="-1" aria-hidden="true">${p.pictures.map(s => h`<img src="${pictureUrl(p, ref, s)}" alt="" ${i > 0 && raw('loading="lazy"')} decoding="async">`)}</a>`}
${ref && drawing(p, ref, o)}</section><div class="gap"></div>`)}${footer(rows, totals)}</div>`
  : h`<p class="empty">${owner ? h`No projects yet. <a href="/new">Add the first one</a>.` : 'No projects here yet.'}</p>${footer(rows, totals)}`}`;

const footer = (rows, totals) => h`<footer class="end">${site.owner.email && h`<h2>Say hello</h2><p class="mail"><a href="mailto:${site.owner.email}">${site.owner.email}</a><input id="mail" class="sr" readonly tabindex="-1" aria-hidden="true" value="${site.owner.email}"><button type="button" data-copy="mail">Copy</button></p>`}
${site.owner.links.length > 0 && h`<ul class="links">${site.owner.links.map(l => h`<li><a href="${l.url}" rel="me noopener">${l.name}</a></li>`)}</ul>`}
${totals.files > 0 && h`<p class="sum">${plural(rows.length, 'project')}, ${plural(totals.files, 'source file')} and ${plural(totals.commits, 'commit')}, served from my own git server.</p>`}</footer>`;

const frame = (c, tab, inner) => {
  const { p, ref, owner } = c, t = (id, href, name) => h`<a href="${href}" ${id === tab && raw('aria-current="page"')}>${name}</a>`;
  return h`<section class="project" style="${paint(p)}"><h1><a href="/${p.slug}">${p.name}</a></h1><p class="what">${p.description}</p>
<div class="tools"><nav aria-label="Project">${t('code', '/' + p.slug, 'Code')}${ref && t('commits', `/${p.slug}/commits/${enc(ref)}`, 'Commits')}${ref && t('branches', `/${p.slug}/branches`, 'Branches')}${owner && t('settings', `/${p.slug}/settings`, 'Settings')}</nav>
${ref && h`<form class="find" action="/${p.slug}/search" role="search"><input type="search" name="q" value="${c.q || ''}" placeholder="Search this code" aria-label="Search this code" minlength="2" maxlength="100" required></form>`}</div></section>${inner}`;
};
const crumbs = (c, p, isFile) => {
  if (!p) return h`<span class="crumbs"></span>`;
  const parts = p.split('/');
  return h`<nav class="crumbs" aria-label="Folder"><a href="/${c.p.slug}/tree/${enc(c.ref)}">${c.p.slug}</a>${parts.map((s, i) => h`<b>/</b>${i === parts.length - 1 ? h`<span aria-current="page">${s}</span>` : h`<a href="/${c.p.slug}/tree/${enc(c.ref)}/${enc(parts.slice(0, i + 1).join('/'))}">${s}</a>`}`)}${parts.length && !isFile ? h`<b>/</b>` : ''}</nav>`;
};
const branchMenu = (c, kind, path = '') => h`<details class="menu"><summary>${c.ref}</summary><ul>${c.refs.slice(0, 40).map(r => h`<li><a href="/${c.p.slug}/${kind}/${enc(r.name)}${path && '/' + enc(path)}" ${r.name === c.ref && raw('aria-current="true"')}>${r.name}${r.tag && h` <small>tag</small>`}</a></li>`)}</ul></details>`;

export const empty = (c, base) => frame(c, 'code', c.owner ? h`<section class="setup"><h2>Push your code here</h2><p>In your project's folder, run these. Sign in as <b>${site.owner.user}</b> with your site password when git asks.</p>
<pre class="cmd"><code>git remote add showcase ${base}/${c.p.slug}.git
git push showcase HEAD:main</code></pre></section>` : h`<p class="empty">The code for this project hasn't been added yet.</p>`);

export const folder = (c, { path, items, last, readme, outline, count, base, tip }) => frame(c, 'code', h`${!path && drawing(c.p, c.ref, outline)}
<div class="bar">${branchMenu(c, 'tree', path)}${crumbs(c, path)}<details class="menu right"><summary>Get the code</summary><div class="box"><label for="clone">Clone with git</label><div class="copy"><input id="clone" readonly value="git clone ${base}/${c.p.slug}.git"><button type="button" data-copy="clone">Copy</button></div><a href="/${c.p.slug}/zip/${enc(c.ref)}">Download as a ZIP file</a></div></details></div>
<div class="${path ? '' : 'split'}"><div class="list">${tip && h`<p class="latest"><a href="/${c.p.slug}/commit/${tip.sha}">${tip.subject}</a><span>${date(tip.time)}</span></p>`}
<table><thead class="sr"><tr><th>Name</th><th>Last change</th><th>Date</th></tr></thead><tbody>${path && h`<tr><td colspan="3"><a class="dir" href="/${c.p.slug}/tree/${enc(c.ref)}${path.includes('/') ? '/' + enc(path.slice(0, path.lastIndexOf('/'))) : ''}">..</a></td></tr>`}
${items.map(i => { const l = last[i.path], name = i.path.split('/').pop(); return h`<tr><td>${i.type === 'commit' ? h`<span>${name}</span>` : h`<a class="${i.type === 'tree' ? 'dir' : ''}" href="/${c.p.slug}/${i.type === 'tree' ? 'tree' : 'file'}/${enc(c.ref)}/${enc(i.path)}">${name}${i.type === 'tree' && '/'}</a>`}</td><td>${l && h`<a href="/${c.p.slug}/commit/${l.sha}">${l.subject}</a>`}</td><td>${l && date(l.time)}</td></tr>`; })}</tbody></table></div>
${!path && h`<aside aria-label="About this project">${legend(outline)}<dl><div><dt>Commits</dt><dd><a href="/${c.p.slug}/commits/${enc(c.ref)}">${count.toLocaleString('en-IN')}</a></dd></div><div><dt>Source files</dt><dd>${outline.files.toLocaleString('en-IN')}</dd></div>${c.p.link && h`<div><dt>${inStore(c.p) ? 'Get it' : 'Try it'}</dt><dd><a href="${c.p.link}" rel="noopener">${inStore(c.p) ? 'Microsoft Store' : new URL(c.p.link).hostname.replace(/^www\./, '')}</a></dd></div>`}${c.p.release && h`<div><dt>Download</dt><dd><a href="${c.p.release.url}" rel="noopener">Latest release</a><br>${date(c.p.release.time)}</dd></div>`}${c.p.source && h`<div><dt>Also on</dt><dd><a href="${c.p.source}" rel="noopener">GitHub</a></dd></div>`}</dl>${c.p.tags.length > 0 && h`<ul class="tags">${c.p.tags.map(t => h`<li>${t}</li>`)}</ul>`}</aside>`}</div>
${readme && h`<article class="readme">${raw(readme)}</article>`}`);

export const file = (c, { path, item, rows, html, image, note, outline, plain }) => frame(c, 'code', h`${drawing(c.p, c.ref, outline, path)}
<div class="bar">${branchMenu(c, 'file', path)}${crumbs(c, path, true)}<span class="acts">${html ? h`<a href="?plain=1">Show source</a>` : plain && h`<a href="?">Show formatted</a>`}<a href="/${c.p.slug}/commits/${enc(c.ref)}/${enc(path)}">History</a><a href="/${c.p.slug}/raw/${enc(c.ref)}/${enc(path)}">Raw</a></span></div>
<p class="facts">${rows && h`<span>${plural(rows.length, 'line')}</span>`}<span>${size(item.size)}</span></p>
${note ? h`<p class="empty">${note} <a href="/${c.p.slug}/raw/${enc(c.ref)}/${enc(path)}" download>Download it</a>.</p>` : image ? h`<div class="image"><img src="/${c.p.slug}/raw/${enc(c.ref)}/${enc(path)}" alt="${path.split('/').pop()}"></div>` : html ? h`<article class="readme">${raw(html)}</article>`
  : h`<div class="code" role="region" aria-label="File contents" tabindex="0"><table><tbody>${raw(rows.map((l, i) => `<tr id="L${i + 1}"><td><a href="#L${i + 1}" data-n="${i + 1}" aria-label="Line ${i + 1}"></a></td><td>${l || '\n'}</td></tr>`).join(''))}</tbody></table></div>`}`);

export const commits = (c, { path, items, page: n, more }) => {
  const days = []; for (const i of items) { const d = fmt.format(i.time * 1000); if (days.at(-1)?.d !== d) days.push({ d, items: [] }); days.at(-1).items.push(i); }
  return frame(c, 'commits', h`<div class="bar">${branchMenu(c, 'commits', path)}${path && crumbs(c, path, true)}</div>
${days.map(g => h`<section class="day"><h2>${g.d}</h2><ul>${g.items.map(i => h`<li><a href="/${c.p.slug}/commit/${i.sha}">${i.subject || 'No message'}</a><span>${i.author}</span><code>${i.sha.slice(0, 7)}</code></li>`)}</ul></section>`)}
<nav class="pages" aria-label="Pages">${n > 1 && h`<a href="?page=${n - 1}">Newer</a>`}${more && h`<a href="?page=${n + 1}">Older</a>`}</nav>`);
};
export const commit = (c, k, files) => frame(c, 'commits', h`<section class="message"><h2>${k.subject}</h2>${k.body && h`<pre>${k.body}</pre>`}<p class="facts"><span>${k.author}</span><span>${date(k.time)}</span><code>${k.sha.slice(0, 10)}</code><a href="/${c.p.slug}/tree/${k.sha}">See the project at this point</a></p></section>
${k.cut && h`<p class="quiet">This commit is very large, so only the first part is shown.</p>`}
${files.map((f, i) => h`<details class="diff" ${i < 12 && f.rows.length < 600 && raw('open')}><summary><span>${f.path}</span>${f.note && h`<small>${f.note}</small>`}<b class="add">+${f.add}</b><b class="del">-${f.del}</b></summary>
${f.binary ? h`<p class="quiet">This is not a text file.</p>` : h`<div class="code" tabindex="0" role="region" aria-label="Changes in ${f.path}"><table><tbody>${f.rows.map(r => r.k === 'h' ? h`<tr class="h"><td></td><td></td><td>${r.t}</td></tr>` : h`<tr class="${r.k}"><td data-n="${r.a ?? ''}"></td><td data-n="${r.b ?? ''}"></td><td>${r.k === 'a' ? '+' : r.k === 'd' ? '-' : ' '}${r.t}</td></tr>`)}</tbody></table></div>`}</details>`)}`);
export const branches = c => frame(c, 'branches', h`<div class="list"><table><thead><tr><th>Name</th><th>Latest commit</th><th>Date</th></tr></thead><tbody>${c.refs.map(r => h`<tr><td><a href="/${c.p.slug}/tree/${enc(r.name)}">${r.name}</a>${r.tag && h` <small>tag</small>`}</td><td><a href="/${c.p.slug}/commit/${r.sha}">${r.subject}</a></td><td>${date(r.time)}</td></tr>`)}</tbody></table></div>`);
const marked = (t, q) => { const i = t.toLowerCase().indexOf(q.toLowerCase()); return i < 0 ? t : h`${t.slice(0, i)}<mark>${t.slice(i, i + q.length)}</mark>${t.slice(i + q.length)}`; };
export const search = (c, results) => frame(c, 'search', results.length ? h`<p class="facts"><span>${results.length >= 50 ? 'First 50 files' : plural(results.length, 'file')} with “${c.q}”</span></p>${results.map(r => h`<section class="hit"><h2><a href="/${c.p.slug}/file/${enc(c.ref)}/${enc(r.path)}">${r.path}</a></h2><ul>${r.hits.map(x => h`<li><a href="/${c.p.slug}/file/${enc(c.ref)}/${enc(r.path)}?plain=1#L${x.line}"><span>${x.line}</span><code>${marked(x.text.trim(), c.q)}</code></a></li>`)}</ul></section>`)}`
  : h`<p class="empty">Nothing in this project contains “${c.q}”.</p>`);

export const login = (error, user = '') => h`<section class="form"><h1>Owner sign in</h1><p>Only the owner of this site has an account. You can read everything without one.</p>${error && h`<p class="error" role="alert">${error}</p>`}
<form method="post" action="/login"><label>Username<input name="user" value="${user}" autocomplete="username" autocapitalize="none" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button>Sign in</button></form></section>`;
const fields = (f, fresh) => h`<label>Name<input name="name" value="${f.name || ''}" maxlength="60" required></label>${fresh && h`<label>Web address<small>Small letters, numbers and dashes. This can't be changed later.</small><input name="slug" value="${f.slug || ''}" pattern="[a-z0-9]([a-z0-9\\-]*[a-z0-9])?" maxlength="50" autocapitalize="none" required></label>`}
<label>What it does, in a sentence<textarea name="description" rows="3" maxlength="300">${f.description || ''}</textarea></label><label>Topics<small>Separate them with commas.</small><input name="tags" value="${f.tags || ''}" maxlength="200"></label><label>Link to try it<input name="link" type="url" value="${f.link || ''}" maxlength="300" placeholder="https://"></label>
<label>Colour<small>Used for this project's part of the home page.</small><input name="colour" type="color" value="${f.colour || '#2f57ff'}"></label><label>Pictures<small>One on each line, two at most. Use a file in the project, such as docs/screen.png, or an address that starts with https://. Two tall phone pictures sit side by side.</small><textarea name="pictures" rows="2">${Array.isArray(f.pictures) ? f.pictures.join('\n') : f.pictures || ''}</textarea></label>
<label>GitHub copy<small>${fresh ? 'Fill this in to copy the code from a public GitHub project. Leave it empty to push from your computer.' : 'Used by “Get new commits from GitHub”.'}</small><input name="source" value="${f.source || ''}" maxlength="200" placeholder="https://github.com/you/project"></label>
<label class="tick"><input type="checkbox" name="public" ${(f.public ?? true) && raw('checked')}>Show this project to everyone</label>`;
export const create = (f = {}, error) => h`<section class="form"><h1>Add project</h1>${error && h`<p class="error" role="alert">${error}</p>`}<form method="post" action="/new">${fields(f, true)}<button>Add project</button></form></section>`;
export const settings = (c, { error, done } = {}) => frame(c, 'settings', h`<section class="form">${error && h`<p class="error" role="alert">${error}</p>`}${done && h`<p class="done" role="status">${done}</p>`}
<form method="post">${fields({ ...c.p, tags: c.p.tags.join(', ') })}${c.refs.length > 0 && h`<label>Branch people see first<select name="branch">${c.refs.filter(r => !r.tag).map(r => h`<option ${r.name === c.ref && raw('selected')}>${r.name}</option>`)}</select></label>`}<button name="do" value="save">Save changes</button></form>
${c.p.source && h`<form method="post"><h2>Get new commits from GitHub</h2><p>Adds commits that are on GitHub but not here. If the two have gone different ways, nothing is changed.</p><button name="do" value="pull">Get new commits</button></form>`}
<form method="post"><h2>Delete this project</h2><p>This removes the code and its whole history from this server. It can't be undone. Copies on GitHub or your computer stay.</p><label>Type <b>${c.p.slug}</b> to confirm<input name="confirm" autocomplete="off" required></label><button class="danger" name="do" value="delete">Delete project</button></form></section>`);
export const profile = ({ error, done } = {}) => h`<section class="form"><h1>Settings</h1>${error && h`<p class="error" role="alert">${error}</p>`}${done && h`<p class="done" role="status">${done}</p>`}
<form method="post"><label>Your name<input name="name" value="${site.owner.name}" maxlength="60" required></label><label>About you<textarea name="about" rows="4" maxlength="400">${site.owner.about}</textarea></label><label>Email<small>Shown at the bottom of the home page. Leave it empty to hide it.</small><input name="email" type="email" value="${site.owner.email || ''}" maxlength="120"></label><label>Links<small>One on each line: a name, a space, then the address.</small><textarea name="links" rows="5">${site.owner.links.map(l => `${l.name} ${l.url}`).join('\n')}</textarea></label><button name="do" value="save">Save changes</button></form>
<form method="post"><h2>Change password</h2><p>This signs you out everywhere, and git will ask for the new password.</p><label>Current password<input type="password" name="old" autocomplete="current-password" required></label><label>New password<small>At least 12 characters.</small><input type="password" name="next" minlength="12" maxlength="200" autocomplete="new-password" required></label><button name="do" value="password">Change password</button></form></section>`;
export const message = (title, text) => h`<section class="form"><h1>${title}</h1><p>${text}</p><p><a href="/">All projects</a></p></section>`;
