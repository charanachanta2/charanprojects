// Looks for each project's newest GitHub release, so its download link appears and stays current by itself.
import { site, save } from './store.js';
import { GITHUB } from './git.js';

export const inStore = p => /^https:\/\/apps\.microsoft\.com\//.test(p.link || '');
const look = async p => {
  const r = await fetch(`https://api.github.com/repos/${p.source.slice('https://github.com/'.length)}/releases/latest`, { headers: { 'user-agent': 'charanprojects', accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10e3) });
  if (r.status === 404) return null; // no release, or only test versions
  if (!r.ok) throw new Error('GitHub answered ' + r.status);
  const d = await r.json(), prefix = p.source.toLowerCase() + '/releases/';
  if (typeof d.html_url !== 'string' || !d.html_url.toLowerCase().startsWith(prefix)) throw new Error('unexpected address');
  return { url: d.html_url, tag: String(d.tag_name).slice(0, 40), time: Date.parse(d.published_at) / 1000 || 0 };
};
export const checkReleases = async () => {
  let changed = false;
  for (const p of [...site.projects]) {
    if (!p.source || !GITHUB.test(p.source) || inStore(p)) { if (p.release) { delete p.release; changed = true; } continue; }
    try { const was = JSON.stringify(p.release), now = await look(p); if (now) p.release = now; else delete p.release; changed ||= was !== JSON.stringify(p.release); }
    catch (e) { console.error('release', p.slug, e.message); } // keep the last one that worked
  }
  if (changed) save();
};
