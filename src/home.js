// The home page: a portrait made of real code that turns into each project, sheets that stack, and the live junction.
(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const whenSeen = (el, f) => new IntersectionObserver(es => f(es.at(-1).isIntersecting), { threshold: 0.05 }).observe(el);
  const holdButton = (b, f) => { let on = true; b.onclick = () => { on = !on; b.textContent = on ? 'Pause' : 'Play'; f(on); }; };

  // ---------- shapes, each drawn once in a 100 by 100 box ----------
  const line = (c, w, pts, close) => { c.lineWidth = w; c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (close) c.closePath(); c.stroke(); };
  const cut = (c, f) => { c.globalCompositeOperation = 'destination-out'; f(); c.globalCompositeOperation = 'source-over'; };
  const SHAPES = {
    ryn: c => { line(c, 11, [[30, 22], [7, 50], [30, 78]]); line(c, 11, [[70, 22], [93, 50], [70, 78]]); line(c, 11, [[59, 12], [41, 88]]); },
    'lifelink-ai': c => { c.beginPath(); c.moveTo(50, 92); c.bezierCurveTo(-22, 46, 12, -8, 50, 24); c.bezierCurveTo(88, -8, 122, 46, 50, 92); c.fill(); cut(c, () => line(c, 5, [[0, 50], [30, 50], [39, 32], [52, 70], [61, 50], [100, 50]])); },
    hush: c => { c.beginPath(); c.roundRect(4, 12, 92, 62, 26); c.fill(); c.beginPath(); c.moveTo(20, 62); c.lineTo(16, 94); c.lineTo(50, 70); c.fill(); cut(c, () => [[28, 12], [39, 26], [50, 38], [61, 26], [72, 12]].forEach(([x, l]) => line(c, 5.5, [[x, 43 - l / 2], [x, 43 + l / 2]]))); },
    'write-it': c => { c.beginPath(); c.moveTo(14, 4); c.lineTo(64, 4); c.lineTo(86, 26); c.lineTo(86, 96); c.lineTo(14, 96); c.fill(); cut(c, () => { line(c, 3.5, [[63, 4], [63, 27], [86, 27]]); [[42, 74], [55, 74], [68, 74], [81, 52]].forEach(([y, x]) => line(c, 5, [[26, y], [x, y]])); }); },
    'quantum-portfolio': c => { [0, 60, 120].forEach(a => { c.save(); c.translate(50, 50); c.rotate(a * Math.PI / 180); c.beginPath(); c.ellipse(0, 0, 47, 17, 0, 0, 7); c.lineWidth = 6; c.stroke(); c.restore(); }); c.beginPath(); c.arc(50, 50, 10, 0, 7); c.fill(); },
    'analytics-platform': c => { [[6, 62], [30, 44], [54, 52], [78, 20]].forEach(([x, y]) => c.fillRect(x, y, 17, 94 - y)); line(c, 5, [[8, 46], [38, 26], [62, 34], [90, 5]]); },
    'adaptive-signals': c => { c.beginPath(); c.roundRect(27, 2, 46, 96, 13); c.fill(); cut(c, () => [21, 50].forEach(y => { c.beginPath(); c.arc(50, y, 11.5, 0, 7); c.fill(); })); cut(c, () => { c.lineWidth = 3; c.beginPath(); c.arc(50, 79, 12, 0, 7); c.stroke(); }); },
    groundwork: c => { const r = (x, y, w) => { c.beginPath(); c.roundRect(x, y, w, 20, 3); c.fill(); }; r(4, 76, 44); r(52, 76, 44); r(4, 52, 28); r(36, 52, 44); r(20, 28, 44); r(36, 4, 28); },
  };
  const initials = name => c => { c.font = '800 70px Grotesk, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase(), 50, 54, 100); };

  // ---------- the drawing ----------
  const hero = $('[data-hero]');
  const stage = async () => {
    const canvas = $('.stage canvas', hero), cap = $('.cap span', hero), g = canvas.getContext('2d'), list = JSON.parse(hero.dataset.hero);
    const load = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = '/assets/portrait.webp'; });
    const [face, code] = await Promise.all([load, fetch('/samples.json').then(r => r.json()).catch(() => ({})), document.fonts.load('400 10px Mono').catch(() => {}), document.fonts.load('800 70px Grotesk').catch(() => {})]);
    const everyone = (Object.values(code).map(t => t.slice(0, 700)).join(' ') || 'const hello = "world"; ').replace(/ /g, '');
    let W, H, dpr, N, parts = [], now = null, seen = true, raf = 0, last = 0, ink, mouse = null, calm = 0;
    const scratch = document.createElement('canvas'), sg = scratch.getContext('2d', { willReadFrequently: true });
    const lum = h => { const [r, k, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * k + 0.0722 * b; };
    const isDark = () => getComputedStyle(document.body).backgroundColor === 'rgb(0, 0, 0)';
    /** A project's colour, moved towards the text colour until it can be seen on this background. */
    const visible = hex => {
      const d = isDark(), ok = l => d ? (l + 0.05) / 0.05 >= 7 : 1.05 / (l + 0.05) >= 3; let c = hex;
      for (let i = 0; i < 12 && !ok(lum(c)); i++) c = '#' + [1, 3, 5].map(k => Math.round(parseInt(c.slice(k, k + 2), 16) * 0.85 + (d ? 255 : 0) * 0.15).toString(16).padStart(2, '0')).join('');
      return c;
    };
    // Each character is drawn once per colour, then copied, which keeps thousands of them fast.
    const sheets = new Map(); let cw, ch;
    const glyphs = colour => {
      const key = colour + cw; if (sheets.has(key)) return sheets.get(key);
      const s = document.createElement('canvas'), w = Math.ceil(cw * 1.3 * dpr), h = Math.ceil(ch * 1.15 * dpr); s.width = w * 94; s.height = h;
      const c = s.getContext('2d'); c.fillStyle = colour; c.font = `700 ${ch * 1.02 * dpr}px Mono, monospace`; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let i = 0; i < 94; i++) c.fillText(String.fromCharCode(33 + i), w * (i + 0.5), h / 2);
      const o = { s, w, h }; sheets.set(key, o); return o;
    };
    /** Places for the characters: row by row, so the drawing really reads as code. */
    const places = (paintShape, box, tone) => {
      const k = 2, w = Math.round(box.w * k), h = Math.round(box.h * k); scratch.width = w; scratch.height = h; sg.save(); paintShape(sg, w, h); sg.restore();
      const d = sg.getImageData(0, 0, w, h).data; let area = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 110) area++; area /= k * k;
      let cell = Math.sqrt(area / N / 1.55), out;
      for (let tries = 0; tries < 7; tries++) {
        out = []; const ph = cell * 1.55;
        for (let y = ph / 2; y < box.h; y += ph) for (let x = cell / 2; x < box.w; x += cell) { const i = (Math.floor(y * k) * w + Math.floor(x * k)) * 4; if (d[i + 3] > 110) out.push([box.x + x, box.y + y, tone ? tone(d[i] / 255) : 1]); }
        if (Math.abs(out.length - N) / N < 0.03) break; cell *= Math.sqrt(out.length / N);
      }
      return { out, scale: cell / cw };
    };
    const faceBox = () => { const h = Math.min(H, W * 1.13), w = h / 1.13; return { x: (W - w) / 2, y: H - h, w, h }; };
    const made = new Map();
    const target = item => {
      const key = item ? item.slug : ''; if (made.has(key)) return made.get(key);
      let t;
      if (!item) { const dark = isDark(); t = { ...places((c, w, h) => c.drawImage(face, 0, 0, w, h), faceBox(), v => Math.max(0.05, Math.min(1, dark ? 1.15 * v ** 1.4 : 1.15 * (1 - v) ** 1.25 + 0.03))), text: everyone, colour: ink }; }
      else {
        const s = Math.min(W * 0.86, H * 0.78);
        t = { ...places((c, w) => { c.scale(w / 100, w / 100); c.lineCap = c.lineJoin = 'round'; (SHAPES[item.slug] || initials(item.name))(c); }, { x: (W - s) / 2, y: (H - s) / 2, w: s, h: s }), text: (code[item.slug] || '').replace(/ /g, '') || everyone, colour: visible(item.colour) };
      }
      made.set(key, t); return t;
    };
    const go = (item, at) => {
      if (now !== null && now === (item || '')) return; now = item || '';
      const t = target(item), n = t.out.length, order = at ? null : shuffled;
      parts.forEach((p, i) => {
        const k = (order ? order[i] : i) % n, [x, y, a] = t.out[k]; p.tx = x; p.ty = y; p.ta = i < n || n >= N ? a : a * 0.5;
        p.next = { ch: (item ? t.text.charCodeAt(k % t.text.length) : byWeight(a, k)) - 33, colour: t.colour, size: t.scale }; p.wait = at ? 0 : Math.random() * 16;
        if (still || at) { p.x = x; p.y = y; p.a = p.ta; Object.assign(p, p.next); p.next = null; }
      });
      cap.textContent = item ? `${item.name}, drawn in its own code` : "Drawn with characters from these projects' code";
      for (const a of $$('[data-pick]', hero)) a.classList.toggle('on', a.dataset.pick === item?.slug);
      wake();
    };
    let shuffled = [];
    /** For the portrait: a character from the code whose weight suits that spot. */
    const INK = ".`',-:_;~\"^!/\\|*+=<>()[]{}?ilrtjcvszxfyLJTI1uonekahC7w23YFVZ5SpgqbdmPEX4U69OKA80RDHGNQ$&B%#MW@", bands = [[], [], [], [], [], []];
    for (const c of everyone) { const i = INK.indexOf(c); if (i >= 0) bands[Math.min(5, i / INK.length * 6 | 0)].push(c.charCodeAt(0)); }
    const byWeight = (a, k) => { const b = bands[Math.min(5, Math.max(0, a * 6 | 0))]; return b.length ? b[k * 7 % b.length] : 35; };
    const size = () => {
      const r = canvas.getBoundingClientRect(); if (!r.width || (r.width === W && r.height === H)) return;
      W = r.width; H = r.height; dpr = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      N = W < 480 ? 5200 : 9200; cw = Math.sqrt(faceBox().w * faceBox().h * 0.62 / N / 1.55); ch = cw * 1.62;
      made.clear(); sheets.clear(); ink = getComputedStyle(document.body).color;
      if (parts.length !== N) { parts = Array.from({ length: N }, () => ({ x: Math.random() * W, y: H + Math.random() * H * 0.6, vx: 0, vy: 0, a: 0, ta: 0, k: 0.018 + Math.random() * 0.022, ch: Math.random() * 94 | 0, colour: ink, size: 1, wait: 0, next: null })); shuffled = [...Array(N).keys()]; for (let i = N - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]; } }
      const keep = now; now = null; go(keep || null, !!keep || still);
    };
    const frame = t => {
      raf = 0; if (!seen) return; const step = Math.min(2.2, last ? (t - last) / 16.7 : 1); last = t; let energy = 0;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
      const R = Math.min(84, W * 0.17), R2 = R * R, drag = Math.pow(0.83, step);
      for (const p of parts) {
        if (p.wait > 0) p.wait -= step;
        else {
          if (p.next) { p.ch = p.next.ch; p.colour = p.next.colour; p.goal = p.next.size; p.next = null; }
          p.vx += (p.tx - p.x) * p.k * step; p.vy += (p.ty - p.y) * p.k * step;
          if (p.goal) p.size += (p.goal - p.size) * 0.12 * step;
        }
        if (mouse) { const dx = p.x - mouse.x, dy = p.y - mouse.y, d2 = dx * dx + dy * dy; if (d2 < R2 && d2 > 0.01) { const d = Math.sqrt(d2), f = (1 - d / R) * 2.6 * step; p.vx += dx / d * f; p.vy += dy / d * f; } }
        p.vx *= drag; p.vy *= drag; p.x += p.vx * step; p.y += p.vy * step; p.a += (p.ta - p.a) * 0.1 * step;
        energy += Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(p.ta - p.a) + (p.wait > 0 ? 1 : 0);
        const s = glyphs(p.colour), w = s.w * p.size, h = s.h * p.size; g.globalAlpha = p.a < 0 ? 0 : p.a > 1 ? 1 : p.a; g.drawImage(s.s, p.ch * s.w, 0, s.w, s.h, p.x * dpr - w / 2, p.y * dpr - h / 2, w, h);
      }
      calm = energy / parts.length < 0.006 ? calm + 1 : 0; if (calm < 8) wake();
    };
    const wake = () => { if (!raf) { if (calm >= 8) { last = 0; calm = 0; } raf = requestAnimationFrame(frame); } };

    size(); new ResizeObserver(size).observe(canvas);
    whenSeen(canvas, v => { seen = v; if (v) wake(); });
    const repaint = () => { if (getComputedStyle(document.body).color === ink) return; W = 0; size(); };
    new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);

    // It shows each project in turn until the visitor takes over.
    let turn = 0, playing = !still, rest = 0; const tour = [null]; list.forEach((p, i) => { tour.push(p); if (i % 3 === 2 && i < list.length - 1) tour.push(null); });
    const tick = () => { if (playing && seen && !document.hidden && Date.now() > rest) { turn = (turn + 1) % tour.length; go(tour[turn]); rest = Date.now() + (tour[turn] ? 3000 : 5200); } };
    rest = Date.now() + 5200; if (!still) setInterval(tick, 200);
    const b = $('.stage .hold', hero); if (still) b.remove(); else holdButton(b, on => { playing = on; rest = 0; });
    for (const a of $$('[data-pick]', hero)) {
      const item = list.find(p => p.slug === a.dataset.pick); if (!item) continue;
      const show = () => { go(item); rest = Date.now() + 9000; }; a.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show(); }); a.addEventListener('focus', show);
    }
    if (!still) {
      canvas.addEventListener('pointermove', e => { const r = canvas.getBoundingClientRect(); mouse = { x: e.clientX - r.left, y: e.clientY - r.top }; wake(); });
      for (const k of ['pointerleave', 'pointercancel', 'pointerup']) canvas.addEventListener(k, e => { if (k !== 'pointerup' || e.pointerType !== 'mouse') { mouse = null; wake(); } });
    }
    canvas.addEventListener('click', () => { turn = (turn + 1) % tour.length; go(tour[turn]); rest = Date.now() + 6000; });
  };
  if (hero) stage().catch(() => { const i = new Image(); i.src = '/assets/portrait.webp'; i.alt = ''; $('.stage canvas', hero).replaceWith(i); $('.cap', hero).remove(); });

  // ---------- scenes: scrolling moves each project's picture in its own way ----------
  const pile = $('.sheets'), sheets = $$('.sheet'), rail = $('.rail');
  if (pile) {
    const small = matchMedia('(max-width: 900px)'), ease = t => t * t * (3 - 2 * t), clamp = t => Math.max(0, Math.min(1, t));
    // "slices": the picture is cut into columns as tall as this project's own files, which then grow into the whole picture.
    for (const s of $$('.slices')) {
      const pics = $('.pics', s), img = $('img', pics), bars = $$('.bars i', s).map(i => parseFloat(i.style.height)), N = 18;
      if (still) continue;
      const cut = document.createElement('div'); cut.className = 'cut';
      for (let i = 0; i < N; i++) { const d = document.createElement('div'), h = bars.length ? bars[Math.floor(i * bars.length / N)] : 30 + (i * 37) % 60; d.style.cssText = `left:${i * 100 / N}%;width:${100 / N + 0.1}%;--away:${100 - h * 0.62}%`; const k = new Image(); k.src = img.src; k.alt = ''; k.style.cssText = `width:${N * 100}%;left:${-i * 100}%`; d.append(k); cut.append(d); }
      pics.append(cut); pics.classList.add('ready');
    }
    if (!still) pile.classList.add('live');
    let marks = [], vh = innerHeight, raf = 0; const state = new Map(sheets.map(s => [s, { e: -1, p: -1 }]));
    const measure = () => {
      vh = innerHeight; for (const s of sheets) s.style.top = Math.min(0, vh - s.offsetHeight) + 'px';
      let y = pile.getBoundingClientRect().top + scrollY; marks = [];
      for (const c of pile.children) { if (c.classList.contains('sheet')) marks.push({ s: c, y, h: c.offsetHeight, gap: c.nextElementSibling?.offsetHeight || 0 }); y += c.offsetHeight; }
      move();
    };
    const aim = m => {
      if (small.matches) { const b = ($('.pics', m.s) || m.s).getBoundingClientRect(); return { e: 1, p: clamp((vh * 0.98 - b.top) / (vh * 0.72)) }; }
      const top = m.y + Math.max(0, m.h - vh); return { e: clamp((scrollY - m.y + vh) / vh), p: m.gap ? clamp((scrollY - top + vh * 0.12) / (m.gap * 0.86 + vh * 0.12)) : 1 };
    };
    const frame = () => {
      raf = 0; let busy = false, here = null;
      for (const m of marks) {
        if (scrollY > m.y - vh * 0.5) here = m;
        const near = scrollY > m.y - vh * 1.3 && scrollY < m.y + m.h + m.gap + vh * 1.3, v = state.get(m.s), t = aim(m);
        // The picture follows the scroll with a little weight, which hides the steps of a mouse wheel.
        for (const k of ['e', 'p']) { const d = t[k] - v[k]; if (Math.abs(d) < 0.0006) { if (d === 0) continue; v[k] = t[k]; } else if (!near || v[k] < 0) v[k] = t[k]; else { v[k] += d * 0.16; busy = true; } m.s.style.setProperty('--' + k, (k === 'p' ? ease(v[k]) : v[k]).toFixed(4)); }
      }
      if (rail) { rail.classList.toggle('on', !!here && scrollY < marks.at(-1).y + marks.at(-1).gap + vh * 0.5); if (here) { rail.style.cssText = here.s.style.cssText.replace(/top:[^;]+;?/, ''); for (const a of rail.children) a.toggleAttribute('aria-current', a.dataset.go === here.s.id); } }
      if (busy) move();
    };
    const move = () => { if (!raf) raf = requestAnimationFrame(frame); };
    const startOf = s => marks.find(m => m.s === s)?.y ?? 0;
    // A jump lands where the scene has finished, so the visitor sees the project and not its first frame.
    const jump = s => { const m = marks.find(x => x.s === s), y = startOf(s) + (small.matches ? 0 : Math.max(0, m.h - vh) + m.gap * 0.84); scrollTo({ top: y + 1, behavior: still ? 'auto' : 'smooth' }); };
    for (const a of $$('[data-pick], [data-go]')) a.onclick = e => { const s = document.getElementById(a.dataset.pick || a.dataset.go); if (!s || e.ctrlKey || e.metaKey) return; e.preventDefault(); jump(s); history.replaceState(null, '', '#' + s.id); };
    for (const m of sheets) m.addEventListener('focusin', e => { const k = marks.find(x => x.s === m); if (e.target.matches(':focus-visible') && !small.matches && (scrollY < k.y - 4 || scrollY > k.y + k.h - vh + k.gap + vh * 0.3)) scrollTo({ top: k.y + Math.max(0, k.h - vh) + k.gap * 0.84 }); });
    addEventListener('scroll', move, { passive: true }); addEventListener('resize', measure); addEventListener('load', measure); new ResizeObserver(measure).observe(pile); document.fonts.ready.then(measure); measure();
    const wanted = location.hash.length > 1 && document.getElementById(decodeURIComponent(location.hash.slice(1))); if (wanted && wanted.matches('.sheet')) addEventListener('load', () => setTimeout(() => jump(wanted), 60));
  }

  // ---------- the junction: Adaptive Priority Cycle Scheduling, as in APCS_algorithm.py ----------
  for (const box of $$('[data-signals]')) {
    const canvas = $('canvas', box), g = canvas.getContext('2d'), rows = $$('tbody tr', box), W = 720, H = 560, X = W / 2, Y = H / 2, ROAD = 62, LEN = 30, GAP = 11, STOP = ROAD + 20;
    const PAINT = ['#ffc926', '#ff78b0', '#6fb3ff', '#ffffff', '#ff7a5c', '#8fe0b0'], MIN = 10, MAX = 40;
    const roads = [0, 1, 2, 3].map(() => []), waiting = [0, 0, 0, 0]; let priority = [0, 0, 0, 0], green = [0, 0, 0, 0], order = [], at = -1, left = 0, amber = 0, on = !still, seen = false, last = 0, raf = 0, spawn = 0;
    const room = [Y - STOP, Y - STOP, X - STOP, X - STOP];
    const queued = r => r.filter(c => c.p >= 0).length;
    const add = (d, n = 1) => { for (let i = 0; i < n && queued(roads[d]) < 24; i++) { const r = roads[d], tail = r.length ? r.at(-1).p : 0; r.push({ p: Math.max(room[d] + 40, tail + LEN + GAP), v: 0, c: PAINT[Math.random() * PAINT.length | 0] }); } };
    const plan = () => {
      const cars = roads.map(queued), total = cars.reduce((a, b) => a + b, 0);
      priority = cars.map((v, i) => 0.5 * v + 0.3 * (total ? v / total * 100 : 0) + 0.2 * waiting[i]); const sum = priority.reduce((a, b) => a + b, 0);
      green = priority.map(p => sum ? Math.max(MIN, Math.min(MAX, p / sum * 60)) : MIN); order = [0, 1, 2, 3].sort((a, b) => priority[b] - priority[a]);
      waiting.forEach((_, i) => { waiting[i] = i === order[0] ? 0 : waiting[i] + 10; }); at = 0; left = green[order[0]];
      rows.forEach((r, i) => { r.cells[2].textContent = priority[i].toFixed(1); });
    };
    const step = dt => {
      const SPEED = 5; // five seconds of traffic for each real second
      spawn -= dt; if (spawn <= 0) { add([0, 0, 1, 2, 2, 2, 3][Math.random() * 7 | 0]); spawn = 0.35 + Math.random() * 0.5; }
      if (at < 0) plan(); else if (amber > 0) { amber -= dt; if (amber <= 0 && !roads[order[at]].every(c => c.p >= 0 || c.p < -STOP * 2 - 6)) amber = 0.05; if (amber <= 0) { at++; if (at > 3) plan(); else left = green[order[at]]; } } else { left -= dt * SPEED; if (left <= 0 || (left < green[order[at]] - MIN && !queued(roads[order[at]]))) { left = 0; amber = 0.7; } }
      roads.forEach((r, d) => {
        const go = at >= 0 && order[at] === d && amber <= 0; let ahead = -1e9;
        for (const c of r) { const limit = c.p >= 0 && !go ? Math.max(0, ahead + LEN + GAP) : ahead + LEN + GAP, space = c.p - limit, want = Math.min(190, Math.max(0, space * 5)); c.v += (want - c.v) * Math.min(1, dt * (want > c.v ? 2.6 : 9)); c.p -= c.v * dt; if (c.p < limit) { c.p = limit; c.v = 0; } ahead = c.p; }
        while (r.length && r[0].p < -(d < 2 ? Y : X) - STOP - 60) r.shift();
      });
      rows.forEach((r, i) => { const live = order[at] === i; r.classList.toggle('live', live && amber <= 0); r.cells[1].textContent = queued(roads[i]); r.cells[3].textContent = Math.round(live ? left : green[i]) + 's'; });
    };
    const draw = () => {
      const k = canvas.width / W; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H);
      g.fillStyle = '#3a3f47'; g.fillRect(X - ROAD, 0, ROAD * 2, H); g.fillRect(0, Y - ROAD, W, ROAD * 2);
      g.strokeStyle = '#8b929c'; g.lineWidth = 3; g.setLineDash([16, 14]); g.beginPath(); g.moveTo(X, 0); g.lineTo(X, Y - STOP); g.moveTo(X, Y + STOP); g.lineTo(X, H); g.moveTo(0, Y); g.lineTo(X - STOP, Y); g.moveTo(X + STOP, Y); g.lineTo(W, Y); g.stroke(); g.setLineDash([]);
      // North comes from the top, South from the bottom, East from the right, West from the left. Traffic keeps left, as in India.
      roads.forEach((r, d) => {
        g.save(); g.translate(X, Y); g.rotate([0, Math.PI, Math.PI / 2, -Math.PI / 2][d]);
        const live = order[at] === d, colour = live && amber > 0 ? '#ffb82e' : live ? '#3ddc84' : '#ff5444';
        g.fillStyle = '#fff'; g.fillRect(3, -STOP, ROAD - 6, 5); g.fillStyle = colour; g.beginPath(); g.arc(ROAD + 20, -STOP - 2, 11, 0, 7); g.fill();
        for (const c of r) { g.fillStyle = c.c; g.beginPath(); g.roundRect(ROAD / 2 - 10, -STOP - c.p - LEN - 6, 20, LEN, 6); g.fill(); g.fillStyle = '#23262b'; g.fillRect(ROAD / 2 - 7, -STOP - c.p - 17, 14, 6); }
        g.restore();
      });
    };
    const loop = t => { raf = 0; if (!on || !seen) { last = 0; return; } step(Math.min(0.05, last ? (t - last) / 1000 : 0.016)); last = t; draw(); raf = requestAnimationFrame(loop); };
    const run = () => { if (!raf) raf = requestAnimationFrame(loop); };
    box.inside = () => roads.map(r => r.filter(c => c.p < -4 && c.p > -STOP * 2 + 6).length);
    const fitCanvas = () => { canvas.width = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio || 1)) || W; canvas.height = canvas.width * H / W; draw(); };
    [5, 3, 8, 2].forEach((n, d) => { roads[d] = Array.from({ length: n }, (_, i) => ({ p: 0.5 + i * (LEN + GAP), v: 0, c: PAINT[(i + d) % PAINT.length] })); }); step(0.001);
    fitCanvas(); new ResizeObserver(fitCanvas).observe(canvas); whenSeen(box, v => { seen = v; run(); });
    rows.forEach((r, d) => { $('button', r).onclick = () => { add(d, 4); if (!on) { rows[d].cells[1].textContent = queued(roads[d]); } }; });
    const b = $('.hold', box); if (still) b.textContent = 'Play'; b.onclick = () => { on = !on; b.textContent = on ? 'Pause' : 'Play'; run(); };
  }
})();
