// The thread through the home page: thousands of characters that build each picture, then fly on to build the next.
// Runs on the graphics chip. If that isn't available, film() returns null and the page works without it.
const VS = `#version 300 es
precision highp float;
in vec2 g; in float ca; in float cb;
uniform vec3 A[8]; uniform vec3 B[8]; uniform vec4 ua, ub, W[4]; uniform vec2 split, cell0, cell1, res, grid; uniform sampler2D ta, tb;
uniform float t, time, dpr, lift, cols[18], colsOn, glow, edge, lines; uniform vec3 mouse, ink0, ink1;
out vec4 tint; flat out float glyph; out float block;
vec2 at(vec3 q[8], vec2 l, int k) { vec3 p = mix(mix(q[k], q[k + 1], l.x), mix(q[k + 2], q[k + 3], l.x), l.y); return p.xy / p.z; }
// The lines of code pass behind the words: they fade out softly around them.
float behind(vec2 p, vec4 w) { if (w.z <= w.x) return 1.; vec2 d = max(w.xy - p, p - w.zw); return smoothstep(6., 110., max(d.x, d.y)); }
void main() {
  int k = g.x >= .5 ? 4 : 0; vec2 h = vec2(fract(g.x * 2.), g.y), la = split.x > .5 ? h : g, lb = split.y > .5 ? h : g;
  float gone = 1.; vec2 lc = lb; if (colsOn > .5) { lc.y += cols[int(min(17., g.x * 18.))]; gone = step(lc.y, 1.); }
  vec2 a = at(A, la, split.x > .5 ? k : 0), b = at(B, lc, split.y > .5 ? k : 0);
  vec4 c0 = textureLod(ta, ua.xy + g * ua.zw, 0.), c1 = textureLod(tb, ub.xy + g * ub.zw, 0.); c0.a = min(1., c0.a * lift); c1.a *= gone;

  // Halfway, every few rows of the picture become one long line of code that waves across the whole window.
  float row = floor(g.y * grid.y), skip = ceil(grid.y / lines), line = floor(row / skip), count = ceil(grid.y / skip), seed = fract(sin(line * 12.9898) * 43758.5453);
  float u = (line + .5) / count, pitch = res.x < 900. ? 9.5 : 11., way = mod(line, 2.) < .5 ? 1. : -1.;
  float x = (g.x - .5) * grid.x * pitch + res.x * .5 + way * (t - .5) * res.x * (.35 + .5 * seed);
  float y = (u * 1.16 - .08) * res.y + sin(x / res.x * 5. + line * .1 + time * .5 + t * 5.) * res.y * .026 + sin(x / res.x * 2. - line * .07 - time * .28) * res.y * .05;
  vec2 m = vec2(x, y);

  float late = (1. - u) * .55 + g.x * .45, q = clamp((t - late * .24) / .76, 0., 1.);
  float e0 = smoothstep(.0, .3, q), e1 = smoothstep(.5, .9, q), mid = e0 * (1. - e1);
  vec2 p = mix(mix(a, m, e0), b, e1);
  vec2 off = p - mouse.xy; float ml = length(off); if (mouse.z > 0. && ml < 120.) p += off / max(ml, 1.) * (120. - ml) * .6 * mouse.z * mid;

  vec3 ink = p.y < edge ? ink0 : ink1; float keep = mod(row, skip) < .5 ? 1. : 1. - smoothstep(.15, .7, mid);
  vec4 c = mix(c0, c1, step(.5, q)); tint = vec4(mix(c.rgb, ink, smoothstep(.25, .8, mid)), mix(c.a, 1., smoothstep(.2, .8, mid)) * keep * glow * mix(1., .3, smoothstep(.3, .9, mid)) * (p.y < edge ? behind(p, W[0]) * behind(p, W[1]) : 1.) * behind(p, W[2]) * behind(p, W[3]));
  glyph = q < .5 ? ca : cb; block = lift > 1. && q < .5 ? 0. : 1. - smoothstep(.0, .1, mid);
  float s0 = max(cell0.x / .62, cell0.y), s1 = max(cell1.x / .62, cell1.y), sm = pitch / .6;
  gl_PointSize = clamp(mix(mix(s0, sm, e0), s1, e1) * 1.32, 3., 48.) * dpr; gl_Position = vec4(p / res * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); if (tint.a < .02) gl_Position = vec4(2., 2., 2., 1.);
}`;
const FS = `#version 300 es
precision mediump float; in vec4 tint; flat in float glyph; in float block; uniform sampler2D atlas; out vec4 o;
void main() { float i = floor(glyph + .5); vec2 c = vec2(mod(i, 10.), floor(i / 10.)); float a = max(texture(atlas, (c + gl_PointCoord) / 10.).a, block * .82 * step(abs(gl_PointCoord.x - .5), .3)) * tint.a; o = vec4(tint.rgb * a, a); }`;

export const film = code => {
  const canvas = document.createElement('canvas'); canvas.className = 'film'; canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'high-performance' }); if (!gl || gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 2) return null;
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(prog)); return null; }
  gl.useProgram(prog); const at = new Map(), U = n => { if (!at.has(n)) at.set(n, gl.getUniformLocation(prog, n)); return at.get(n); };
  const phone = innerWidth < 901, ROWS = phone ? 52 : 84, COLS = phone ? 136 : 220, N = ROWS * COLS;
  const attr = (name, data, n, type = gl.FLOAT) => { const b = gl.createBuffer(), l = gl.getAttribLocation(prog, name); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, type, false, 0, 0); };
  const grid = new Float32Array(N * 2); for (let i = 0; i < N; i++) { grid[i * 2] = (i % COLS + 0.5) / COLS; grid[i * 2 + 1] = ((i / COLS | 0) + 0.5) / ROWS; }
  attr('g', grid, 2);
  const tidy = s => s.replace(/([^\w\s])\1{3,}/g, '$1$1'), all = tidy(Object.values(code).map(t => t.slice(0, 900)).join(' ')) || 'const code = true; ', letters = new Map();
  /** One character per point, in reading order, from that project's own code. */
  const words = slug => { if (!letters.has(slug)) { const s = tidy(code[slug] || '') || all, d = new Uint8Array(N); for (let i = 0; i < N; i++) { const k = s.charCodeAt(i % s.length); d[i] = k === 32 ? 94 : k - 33; } const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); letters.set(slug, b); } return letters.get(slug); };
  const la = gl.getAttribLocation(prog, 'ca'), lb = gl.getAttribLocation(prog, 'cb'); gl.enableVertexAttribArray(la); gl.enableVertexAttribArray(lb);
  const texture = (src, mip) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); return x; };
  const sheet = document.createElement('canvas'); sheet.width = sheet.height = 640; const c = sheet.getContext('2d'); c.font = '700 50px Mono, monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
  for (let i = 0; i < 94; i++) c.fillText(String.fromCharCode(33 + i), i % 10 * 64 + 32, (i / 10 | 0) * 64 + 32);
  const atlas = texture(sheet, true); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  for (const [n, i] of [['ta', 0], ['tb', 1], ['atlas', 2]]) gl.uniform1i(U(n), i);
  /** A small copy of what a stop shows, used for the characters' colours. Two pictures share one copy, side by side. */
  const paint = sources => { const k = document.createElement('canvas'); k.width = 320; k.height = 200; const x = k.getContext('2d'); x.imageSmoothingQuality = 'high'; sources.forEach((s, i) => x.drawImage(s, i * 320 / sources.length, 0, 320 / sources.length, 200)); return texture(k); };
  let w = 0, h = 0, dpr = 1, blank = true, lost = false; canvas.addEventListener('webglcontextlost', () => { lost = true; canvas.remove(); });
  const size = () => { const W = document.documentElement.clientWidth, H = innerHeight, d = Math.min(2, devicePixelRatio || 1); if (W === w && H === h && d === dpr) return; w = W; h = H; dpr = d; canvas.width = W * d; canvas.height = H * d; canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; gl.viewport(0, 0, canvas.width, canvas.height); };
  const flat = (quads, n) => { const o = new Float32Array(24); for (let i = 0; i < 2; i++) (quads[i] || quads[0]).forEach((p, j) => o.set([p[0] * p[2], p[1] * p[2], p[2]], i * 12 + j * 3)); return o; };
  const cellOf = s => { const q = s.quads[0], n = s.quads.length; return [Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) * n / COLS, Math.hypot(q[2][0] - q[0][0], q[2][1] - q[0][1]) / ROWS]; };
  const nothing = [0, 0, 0, 0, 0, 0, 0, 0];
  return {
    canvas, paint, get dead() { return lost; },
    clear() { if (!blank && !lost) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); blank = true; } },
    /** from and to: { slug, tex, quads, uv, words, lift }. t: how far between them, 0 to 1. */
    draw(from, to, t, time, mouse, glow) {
      if (lost) return; size(); blank = false; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.bindBuffer(gl.ARRAY_BUFFER, words(from.slug)); gl.vertexAttribPointer(la, 1, gl.UNSIGNED_BYTE, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, words(to.slug)); gl.vertexAttribPointer(lb, 1, gl.UNSIGNED_BYTE, false, 0, 0);
      [from.tex, to.tex, atlas].forEach((x, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); });
      gl.uniform3fv(U('A'), flat(from.quads)); gl.uniform3fv(U('B'), flat(to.quads)); gl.uniform4fv(U('ua'), from.uv); gl.uniform4fv(U('ub'), to.uv); gl.uniform4fv(U('W'), [...(from.words || nothing), ...(to.words || nothing)]);
      gl.uniform2f(U('split'), +(from.quads.length > 1), +(to.quads.length > 1)); gl.uniform2fv(U('cell0'), cellOf(from)); gl.uniform2fv(U('cell1'), cellOf(to)); gl.uniform2f(U('res'), w, h); gl.uniform2f(U('grid'), COLS, ROWS); gl.uniform1f(U('lines'), Math.max(8, Math.round(h / (phone ? 62 : 60)))); gl.uniform1f(U('edge'), to.edge); gl.uniform3fv(U('ink0'), from.ink); gl.uniform3fv(U('ink1'), to.ink);
      gl.uniform1f(U('t'), t); gl.uniform1f(U('time'), time); gl.uniform1f(U('dpr'), dpr); gl.uniform1f(U('lift'), from.lift || 1); gl.uniform1f(U('glow'), glow); gl.uniform1f(U('colsOn'), to.cols ? 1 : 0); gl.uniform1fv(U('cols'), to.cols || new Float32Array(18)); gl.uniform3fv(U('mouse'), mouse);
      gl.drawArrays(gl.POINTS, 0, N);
    },
  };
};
