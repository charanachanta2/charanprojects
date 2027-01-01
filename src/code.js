// Turning files into something readable: languages, highlighting, Markdown.
import hljs from 'highlight.js/lib/common';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import powershell from 'highlight.js/lib/languages/powershell';
import dos from 'highlight.js/lib/languages/dos';
import { Marked } from 'marked';
import sanitize from 'sanitize-html';
hljs.registerLanguage('dockerfile', dockerfile); hljs.registerLanguage('powershell', powershell); hljs.registerLanguage('dos', dos);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// extension: [language, highlighter]
const LANG = {};
const add = (name, hl, ...exts) => exts.forEach(e => { LANG[e] = [name, hl]; });
add('TypeScript', 'typescript', 'ts', 'tsx', 'mts', 'cts'); add('JavaScript', 'javascript', 'js', 'jsx', 'mjs', 'cjs'); add('Python', 'python', 'py', 'pyw');
add('CSS', 'css', 'css'); add('SCSS', 'scss', 'scss'); add('HTML', 'xml', 'html', 'htm'); add('Java', 'java', 'java'); add('Kotlin', 'kotlin', 'kt'); add('C', 'c', 'c', 'h');
add('C++', 'cpp', 'cpp', 'cc', 'hpp'); add('C#', 'csharp', 'cs'); add('Go', 'go', 'go'); add('Rust', 'rust', 'rs'); add('Shell', 'bash', 'sh', 'bash'); add('PowerShell', 'powershell', 'ps1');
add('Batch', 'dos', 'bat', 'cmd'); add('SQL', 'sql', 'sql'); add('Swift', 'swift', 'swift'); add('PHP', 'php', 'php'); add('Ruby', 'ruby', 'rb');
const PLAIN = { json: 'json', yml: 'yaml', yaml: 'yaml', xml: 'xml', svg: 'xml', plist: 'xml', toml: 'ini', ini: 'ini', md: 'markdown', http: 'http', diff: 'diff' };
const ext = p => p.split('/').pop().toLowerCase().split('.').pop();
export const langOf = p => LANG[ext(p)]?.[0] || null;
const hlOf = p => LANG[ext(p)]?.[1] || PLAIN[ext(p)] || (/(^|\/)(dockerfile)$/i.test(p) ? 'dockerfile' : /(^|\/)makefile$/i.test(p) ? 'makefile' : null);
const SKIP = /(^|\/)\.[^/]+\/|(^|\/)(node_modules|vendor|dist|build|\.venv|venv|__pycache__|third_party|\.expo|site-packages)\/|\.min\.(js|css)$/;

/** Language totals, and the largest source files in folder order for the outline drawing. */
export const outline = (files, count = 96) => {
  const code = files.filter(f => f.type === 'blob' && f.size > 0 && langOf(f.path) && !SKIP.test(f.path));
  const sums = {}; for (const f of code) sums[langOf(f.path)] = (sums[langOf(f.path)] || 0) + f.size;
  const total = Object.values(sums).reduce((a, b) => a + b, 0);
  const langs = Object.entries(sums).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, share: n / total }));
  const keep = new Set([...code].sort((a, b) => b.size - a.size).slice(0, count));
  const bars = code.filter(f => keep.has(f)), top = Math.max(1, ...bars.map(f => f.size));
  return { langs, files: code.length, bars: bars.map(f => ({ path: f.path, lang: langOf(f.path), size: f.size, h: Math.max(6, Math.round(100 * Math.sqrt(f.size / top))) })) };
};

/** Highlights a whole file, then cuts it into lines without breaking the coloured parts. */
export const lines = (src, p) => {
  const hl = src.length < 400e3 && hlOf(p);
  let html; try { html = hl ? hljs.highlight(src, { language: hl, ignoreIllegals: true }).value : esc(src); } catch { html = esc(src); }
  const open = [], out = [];
  for (const line of html.replace(/\r\n?/g, '\n').replace(/\n$/, '').split('\n')) {
    const before = open.join('');
    for (const t of line.match(/<span[^>]*>|<\/span>/g) || []) t[1] === '/' ? open.pop() : open.push(t);
    out.push(before + line + '</span>'.repeat(open.length));
  }
  return out;
};
export const isBinary = buf => buf.subarray(0, 8000).includes(0);

const slugify = s => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
/** Markdown to safe HTML. Relative links and pictures are pointed at this project's own files. */
export const markdown = (src, { fileBase, rawBase, dir }) => {
  const seen = {};
  const md = new Marked({ gfm: true, renderer: {
    code({ text: t, lang }) {
      const l = (lang || '').split(/\s/)[0].toLowerCase();
      if (l === 'mermaid') return `<pre class="mermaid">${esc(t)}</pre>`;
      const known = hljs.getLanguage(l);
      return `<pre><code>${known && t.length < 60e3 ? hljs.highlight(t, { language: l, ignoreIllegals: true }).value : esc(t)}</code></pre>`;
    },
    heading({ tokens, depth }) {
      const inner = this.parser.parseInline(tokens); let id = slugify(inner) || 'section';
      seen[id] = (seen[id] ?? -1) + 1; if (seen[id]) id += '-' + seen[id];
      return `<h${depth} id="${id}">${inner}</h${depth}>`;
    },
  } });
  const point = (url, base) => {
    if (!url || /^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(url)) return url;
    const [, p, tail] = url.match(/^([^?#]*)(.*)$/s), parts = url[0] === '/' ? [] : dir ? dir.split('/') : [];
    for (const s of p.split('/')) { if (s === '..') parts.pop(); else if (s && s !== '.') parts.push(s); }
    return base + parts.map(s => { try { return encodeURIComponent(decodeURIComponent(s)); } catch { return encodeURIComponent(s); } }).join('/') + (tail.startsWith('#') ? tail : '');
  };
  return sanitize(md.parse(src), {
    allowedTags: [...sanitize.defaults.allowedTags, 'img', 'h1', 'h2', 'del', 'ins', 'details', 'summary', 'input', 'picture', 'samp', 'kbd', 'center'],
    allowedAttributes: { a: ['href', 'title', 'rel'], img: ['src', 'alt', 'title', 'width', 'height', 'align', 'loading'], input: ['type', 'checked', 'disabled'], span: ['class'], pre: ['class'],
      '*': ['align'], h1: ['id'], h2: ['id'], h3: ['id'], h4: ['id'], h5: ['id'], h6: ['id'], td: ['colspan', 'rowspan', 'align'], th: ['colspan', 'rowspan', 'align'], details: ['open'] },
    allowedClasses: { span: ['hljs-*'], pre: ['mermaid'] }, allowedSchemes: ['http', 'https', 'mailto'], allowProtocolRelative: false,
    transformTags: {
      a: (t, a) => ({ tagName: t, attribs: { ...a, href: point(a.href, fileBase), rel: 'nofollow noopener' } }),
      img: (t, a) => ({ tagName: t, attribs: { ...a, src: point(a.src, rawBase), loading: 'lazy' } }),
      input: (t, a) => ({ tagName: t, attribs: { type: 'checkbox', disabled: '', ...('checked' in a ? { checked: '' } : {}) } }),
    },
  });
};

/** Reads a git patch into files and rows. */
export const parsePatch = patch => {
  const files = []; let f, a = 0, b = 0, inHunk = false;
  for (const l of patch.split('\n')) {
    if (l.startsWith('diff --git ')) { const m = l.match(/ b\/(.*)$/); f = { path: m ? m[1] : l.slice(11), rows: [], add: 0, del: 0, note: '' }; files.push(f); inHunk = false; continue; }
    if (!f) continue;
    if (l.startsWith('@@')) { const m = l.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)/); if (m) { a = +m[1]; b = +m[2]; f.rows.push({ k: 'h', t: m[3].trim() }); inHunk = true; } continue; }
    if (!inHunk) {
      if (l.startsWith('new file')) f.note = 'added'; else if (l.startsWith('deleted file')) f.note = 'deleted';
      else if (l.startsWith('rename from ')) f.note = 'renamed from ' + l.slice(12); else if (l.startsWith('Binary')) f.binary = true;
      continue;
    }
    if (l[0] === '+') { f.add++; f.rows.push({ k: 'a', b: b++, t: l.slice(1) }); }
    else if (l[0] === '-') { f.del++; f.rows.push({ k: 'd', a: a++, t: l.slice(1) }); }
    else if (l[0] === ' ') f.rows.push({ k: 'c', a: a++, b: b++, t: l.slice(1) });
  }
  return files;
};
