(() => {
  const root = document.documentElement, store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const dark = () => (root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';
  const saved = store.get('theme'); if (saved === 'dark' || saved === 'light') root.dataset.theme = saved;
  addEventListener('DOMContentLoaded', () => {
    const sw = document.querySelector('[data-theme-switch]'), name = () => { sw.textContent = dark() ? 'Light' : 'Dark'; sw.setAttribute('aria-label', `Switch to ${dark() ? 'light' : 'dark'} colours`); };
    name(); sw.onclick = () => { root.dataset.theme = dark() ? 'light' : 'dark'; store.set('theme', root.dataset.theme); name(); };

    for (const box of document.querySelectorAll('[data-files]')) {
      const tip = box.querySelector('.tip'), here = box.querySelector('.here');
      const say = a => { tip.textContent = a ? `${a.dataset.f}  ${a.dataset.s}` : ''; };
      say(here);
      box.addEventListener('pointerover', e => { const a = e.target.closest('a'); if (a) say(a); });
      box.addEventListener('pointerleave', () => say(here));
    }
    for (const b of document.querySelectorAll('[data-copy]')) b.onclick = async () => {
      const i = document.getElementById(b.dataset.copy); i.select();
      try { await navigator.clipboard.writeText(i.value); } catch { document.execCommand('copy'); }
      b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1600);
    };
    document.addEventListener('click', e => { for (const d of document.querySelectorAll('details.menu[open]')) if (!d.contains(e.target)) d.open = false; });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') for (const d of document.querySelectorAll('details.menu[open]')) { d.open = false; d.querySelector('summary').focus(); } });

    const draw = document.querySelectorAll('pre.mermaid');
    if (draw.length) {
      const s = document.createElement('script'); s.src = '/assets/mermaid.js';
      s.onload = async () => {
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark() ? 'dark' : 'neutral', fontFamily: 'inherit' });
        for (const n of draw) { const src = n.textContent; try { await mermaid.run({ nodes: [n] }); } catch { n.textContent = src; n.className = ''; } }
      };
      document.head.append(s);
    }
  });
})();
