// O Impasse — campo de gravidade invertida, cel-shaded em WebGPU puro (sem engines, sem bibliotecas).
// Milhares de rochas "caíram para cima"; vilas de pedra e metal vivem penduradas sob elas.
// No meio, uma ravina enorme com uma caverna submersa (corais, peixes e plantas fantásticas).
const Q = new URLSearchParams(location.search);
const CAPTURE = Q.get('capture'); // 'shots' | 'orbit' | 'bench'
const canvas = document.getElementById('c');
const post = (name, body) => fetch('/save?dir=impasse&name=' + name, { method: 'POST', body });
const fail = (m) => { const e = document.getElementById('err'); e.style.display = 'grid'; e.textContent = m; if (CAPTURE) post('error.txt', m); throw new Error(m); };
addEventListener('error', (e) => CAPTURE && post('error.txt', String(e.message)));

// ---------------- math ----------------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
function rng(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(77031);
const pick = (a) => a[(R() * a.length) | 0];
function ih(x, y, z) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  let u = x - X, v = y - Y, w = z - Z; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(ih(X, Y, Z), ih(X + 1, Y, Z), u), L(ih(X, Y + 1, Z), ih(X + 1, Y + 1, Z), u), v),
           L(L(ih(X, Y, Z + 1), ih(X + 1, Y, Z + 1), u), L(ih(X, Y + 1, Z + 1), ih(X + 1, Y + 1, Z + 1), u), v), w);
}
const fbm = (x, z, o = 4) => { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * noise3(x * f, 0.37 * i, z * f); a *= 0.5; f *= 2.03; } return s; };
function perspective(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2), nf = 1 / (n - f); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, f * nf, -1, 0, 0, f * n * nf, 0]); }
function ortho(l, r, b, t, n, f) { return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, 1 / (n - f), 0, (l + r) / (l - r), (t + b) / (b - t), n / (n - f), 1]); }
function lookAt(e, c, up) {
  const z = norm(sub(e, c)), x = norm(cross(up, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
}
function mul4(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
function inv4(a) {
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12, b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  return new Float32Array([
    (a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
    (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
    (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
    (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d]);
}
const rotXZ = (rx, rz, ry = 0) => { // rotação rígida (tilt em x/z, giro em y)
  const cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz), cy = Math.cos(ry), sy = Math.sin(ry);
  return (v) => { let [x, y, z] = v; [x, z] = [x * cy - z * sy, x * sy + z * cy]; [y, z] = [y * cx - z * sx, y * sx + z * cx]; [x, y] = [x * cz - y * sz, x * sz + y * cz]; return [x, y, z]; };
};
const ID = (v) => v;

// ---------------- geometria ----------------
// vértice: pos3 nrm3 col3 mat1. mat = id + fração (balanço da folhagem / fase da flutuação).
const PLAIN = 0, LEAF = 1, EMIT = 2, GROUND = 3, ROCK = 4, STONE = 5, METAL = 6, FLOAT = 7, FALLS = 8, SAND = 9;
const V = [], I = [], GLOW = [], FISH = [], SMOKE = [];
const vert = (p, n, c, m) => { V.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], m); return V.length / 10 - 1; };
const colAt = (col, p, t) => (typeof col === 'function' ? col(p, t) : col);
const glow = (p, size, c, k = 1) => GLOW.push(p[0], p[1], p[2], size, c[0], c[1], c[2], k);

function tube(pts, rad, sides, col, mat, caps = true) {
  const n = pts.length, base = V.length / 10, fr = [];
  let N = null;
  const mt = (k) => (Array.isArray(mat) ? mat[k] : mat);
  for (let k = 0; k < n; k++) {
    const t = norm(sub(pts[Math.min(k + 1, n - 1)], pts[Math.max(k - 1, 0)]));
    if (!N) { const a = Math.abs(t[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0]; N = norm(cross(a, t)); } else N = norm(sub(N, scl(t, dot(N, t))));
    const B = cross(t, N);
    fr.push([t, N, B]);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * TAU, d = add(scl(N, Math.cos(a)), scl(B, Math.sin(a))), p = add(pts[k], scl(d, rad[k]));
      vert(p, d, colAt(col, p, k / (n - 1)), mt(k));
    }
  }
  for (let k = 0; k < n - 1; k++) for (let s = 0; s < sides; s++) { const a = base + k * (sides + 1) + s, b = a + sides + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  if (caps) for (const k of [0, n - 1]) {
    const [t, Nn, B] = fr[k], nn = scl(t, k ? 1 : -1), c0 = V.length / 10, cc = colAt(col, pts[k], k ? 1 : 0);
    vert(pts[k], nn, cc, mt(k));
    for (let s = 0; s <= sides; s++) { const a = (s / sides) * TAU; vert(add(pts[k], scl(add(scl(Nn, Math.cos(a)), scl(B, Math.sin(a))), rad[k])), nn, cc, mt(k)); }
    for (let s = 0; s < sides; s++) I.push(c0, c0 + 1 + s, c0 + 2 + s);
  }
  return base;
}
const cyl = (a, b, r, sides, col, mat = PLAIN) => tube([a, b], [r, r], sides, col, mat, true);
const spike = (a, b, r, sides, col, mat = PLAIN) => tube([a, b], [r, 0.03], sides, col, mat, true);
function box(c, ax, ay, az, col, mat = PLAIN) {
  const A = [ax, ay, az];
  for (let i = 0; i < 3; i++) for (const sg of [1, -1]) {
    const n = scl(A[i], sg), u = A[(i + 1) % 3], w = A[(i + 2) % 3], nn = norm(n), b = V.length / 10;
    for (const [su, sw] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) vert(add(add(add(c, n), scl(u, su)), scl(w, sw)), nn, col, mat);
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
}
const boxA = (c, hx, hy, hz, col, mat) => box(c, [hx, 0, 0], [0, hy, 0], [0, 0, hz], col, mat);
function icosphere(sub) {
  const t = (1 + Math.sqrt(5)) / 2;
  const P = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm);
  let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  for (let s = 0; s < sub; s++) {
    const cache = new Map();
    const mid = (a, b) => { const k = a < b ? a * 1e5 + b : b * 1e5 + a; if (!cache.has(k)) { cache.set(k, P.length); P.push(norm(lerp(P[a], P[b], 0.5))); } return cache.get(k); };
    F = F.flatMap(([a, b, c]) => { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; });
  }
  return { P, F };
}
const ICO1 = icosphere(1), ICO2 = icosphere(2);
function blob(c, s, ico, col, mat, amp = 0, seed = 0) {
  const base = V.length / 10;
  for (const p of ico.P) {
    const d = 1 + amp * (noise3(p[0] * 1.9 + seed, p[1] * 1.9 + c[1] * 0.1, p[2] * 1.9 - seed) - 0.5) * 2;
    const wp = [c[0] + p[0] * s[0] * d, c[1] + p[1] * s[1] * d, c[2] + p[2] * s[2] * d];
    vert(wp, norm([p[0] / s[0], p[1] / s[1], p[2] / s[2]]), colAt(col, wp), mat);
  }
  for (const f of ico.F) I.push(base + f[0], base + f[1], base + f[2]);
}
function rock(c, s, col) { // rocha facetada (normais por face)
  const sd = c[0] + c[2];
  const P = ICO1.P.map((p) => { const d = 0.8 + 0.45 * noise3(p[0] * 2 + sd, p[1] * 2, p[2] * 2); return [c[0] + p[0] * s[0] * d, c[1] + p[1] * s[1] * d, c[2] + p[2] * s[2] * d]; });
  for (const [a, b, d] of ICO1.F) {
    const n = norm(cross(sub(P[b], P[a]), sub(P[d], P[a]))), o = norm(sub(P[a], c)), nn = dot(n, o) < 0 ? scl(n, -1) : n;
    const i = vert(P[a], nn, col, ROCK); vert(P[b], nn, col, ROCK); vert(P[d], nn, col, ROCK); I.push(i, i + 1, i + 2);
  }
}
// normais suaves refeitas a partir das faces; o sentido segue a normal aproximada que já estava no vértice
function smoothNormals(v0, i0) {
  const n = V.length / 10 - v0, N0 = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const o = (v0 + i) * 10; N0[i * 3] = V[o + 3]; N0[i * 3 + 1] = V[o + 4]; N0[i * 3 + 2] = V[o + 5]; V[o + 3] = V[o + 4] = V[o + 5] = 0; }
  for (let k = i0; k < I.length; k += 3) {
    const a = I[k], b = I[k + 1], c = I[k + 2], P = (j) => [V[j * 10], V[j * 10 + 1], V[j * 10 + 2]], f = cross(sub(P(b), P(a)), sub(P(c), P(a)));
    for (const j of [a, b, c]) { V[j * 10 + 3] += f[0]; V[j * 10 + 4] += f[1]; V[j * 10 + 5] += f[2]; }
  }
  for (let i = 0; i < n; i++) {
    const o = (v0 + i) * 10, r = [N0[i * 3], N0[i * 3 + 1], N0[i * 3 + 2]], m = [V[o + 3], V[o + 4], V[o + 5]], l = len(m);
    const fin = l < 1e-9 ? r : scl(m, (dot(m, r) < 0 ? -1 : 1) / l);
    V[o + 3] = fin[0]; V[o + 4] = fin[1]; V[o + 5] = fin[2];
  }
}
// sólido de revolução com recortes de ruído (ilhas e rochas flutuantes). prof: [r, y, amp, jag, cor]
function lathe(c, prof, NS, seed, rot, mat) {
  const v0 = V.length / 10, i0 = I.length, K = prof.length;
  for (let k = 0; k < K; k++) {
    const [r, y, amp, jag, col] = prof[k];
    for (let s = 0; s < NS; s++) {
      const a = (s / NS) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const n1 = noise3(ca * 1.5 + seed, k * 0.6 + seed * 0.3, sa * 1.5 - seed) - 0.5, n2 = noise3(ca * 4.1 - seed, k * 1.4, sa * 4.1 + seed) - 0.5;
      const rr = r * (1 + amp * (n1 * 1.7 + n2 * 0.9)), yy = y + jag * n2 * 2;
      const ni = k === 0 ? [0, -1, 0] : k === K - 1 ? [0, 1, 0] : norm([ca, y > 0 ? 0.5 : -0.8, sa]);
      vert(add(c, rot([ca * rr, yy, sa * rr])), rot(ni), col, mat);
    }
  }
  for (let k = 0; k < K - 1; k++) for (let s = 0; s < NS; s++) {
    const a = v0 + k * NS + s, b = v0 + k * NS + ((s + 1) % NS);
    I.push(a, a + NS, b, b, a + NS, b + NS);
  }
  smoothNormals(v0, i0);
}
// referencial local: U é o "para cima" de quem mora ali (nas ilhas invertidas, U aponta para baixo)
function frame(o, U, yaw) {
  const X = [Math.cos(yaw), 0, Math.sin(yaw)], Z = cross(X, U);
  const P = (x, y, z) => add(add(add(o, scl(X, x)), scl(U, y)), scl(Z, z));
  return { o, U, X, Z, P };
}
const fbox = (F, x, y, z, hx, hy, hz, col, mat = PLAIN) => box(F.P(x, y, z), scl(F.X, hx), scl(F.U, hy), scl(F.Z, hz), col, mat);
const fcyl = (F, a, b, r, sides, col, mat = PLAIN) => cyl(F.P(...a), F.P(...b), r, sides, col, mat);
const fcone = (F, b, r, h, sides, col, mat = PLAIN) => spike(F.P(...b), F.P(b[0], b[1] + h, b[2]), r, sides, col, mat);

// ---------------- paleta ----------------
const MOSS = [0.34, 0.58, 0.5], MOSS2 = [0.44, 0.6, 0.5];
const ROCKS = [[0.78, 0.52, 0.42], [0.8, 0.66, 0.5], [0.6, 0.52, 0.62], [0.72, 0.58, 0.5]];
const STONES = [[0.66, 0.64, 0.62], [0.58, 0.6, 0.66], [0.72, 0.68, 0.62], [0.62, 0.58, 0.56]];
const COPPER = [0.8, 0.46, 0.26], VERDI = [0.32, 0.64, 0.56], BRASS = [0.88, 0.7, 0.32], IRON = [0.3, 0.3, 0.36], STEEL = [0.56, 0.6, 0.66];
const METALS = [COPPER, VERDI, BRASS, STEEL, VERDI];
const WIN = [1.0, 0.8, 0.46], WARM = [1.0, 0.72, 0.38], DOOR = [0.32, 0.22, 0.2], WOOD = [0.56, 0.4, 0.3];
const CLOTH = [[0.75, 0.25, 0.25], [0.24, 0.42, 0.7], [0.85, 0.65, 0.25], [0.3, 0.6, 0.45], [0.55, 0.32, 0.6], [0.88, 0.86, 0.8]];
const SKIN = [[0.95, 0.78, 0.64], [0.78, 0.56, 0.42], [0.55, 0.38, 0.28], [0.98, 0.84, 0.72]];

// ---------------- chão do platô e ravina (uma única superfície paramétrica: permite a caverna "escavada") ----------------
const WL = -95, FLOOR = -180;
const groundH = (x, z) => (fbm(x * 0.006, z * 0.006, 3) - 0.45) * 14 + (noise3(x * 0.03, 1.1, z * 0.03) - 0.5) * 3 + 70 * sstep(480, 1050, Math.abs(z)) * fbm(x * 0.004, 7, 3);
function Wprof(x, y, s) { // meia-largura da ravina na altura y (lado s=±1); abaixo d'água ela se alarga: a caverna
  const t = -y;
  const top = 128 + 18 * Math.sin(x * 0.007 + 1 + s) + (noise3(x * 0.015, 5.5, s * 3) - 0.5) * 26;
  const cave = 66 * (0.55 + 0.8 * noise3(x * 0.009, 2.2, s * 7));
  const q = sstep(0, 95, t) * 4, st = (Math.floor(q) + sstep(0.55, 1, q - Math.floor(q))) / 4; // terraços
  let w = t < 95 ? top + (92 - top) * st : 92 + cave * sstep(95, 126, t) - (cave + 14) * sstep(136, 180, t);
  w += (noise3(x * 0.03, y * 0.035, s * 5.1) - 0.5) * 22 + (noise3(x * 0.1, y * 0.1, s * 2.3) - 0.5) * 7;
  return Math.max(w, 55);
}
const floorY = (x, z) => FLOOR + (noise3(x * 0.02, z * 0.03, 9) - 0.5) * 10 + Math.sin(x * 0.09 + z * 0.05) * 0.8;
{
  const NX = 290, X0 = -1150, X1 = 1150, NG = 34, NW = 66, NF = 22, v0 = V.length / 10, i0 = I.length;
  const ROCKC = (y) => lerp([0.76, 0.52, 0.42], [0.5, 0.44, 0.56], sstep(-30, -120, y));
  let NU = 0;
  for (let i = 0; i < NX; i++) {
    const x = X0 + ((X1 - X0) * i) / (NX - 1), col = [];
    for (const s of [-1, 1]) {
      const lip = Wprof(x, 0, s), side = [];
      for (let g = 0; g < NG; g++) { const t = g / (NG - 1), z = s * (lip + 1150 * (1 - t) ** 2); side.push([[x, groundH(x, z), z], [0, 1, 0], [0.74, 0.62, 0.52], GROUND]); }
      const yl = groundH(x, s * lip);
      for (let j = 1; j <= NW; j++) { const y = mix(yl, FLOOR, j / NW), z = s * Wprof(x, y, s); side.push([[x, y, z], [0, 0, -s], ROCKC(y), ROCK]); }
      col.push(side);
    }
    const left = col[0], right = col[1].reverse(), wl = Wprof(x, FLOOR, -1), wr = Wprof(x, FLOOR, 1), fl = [];
    for (let f = 1; f <= NF; f++) { const z = mix(-wl, wr, f / (NF + 1)); fl.push([[x, floorY(x, z), z], [0, 1, 0], [0.86, 0.78, 0.62], SAND]); }
    const all = [...left, ...fl, ...right];
    NU = all.length;
    for (const [p, n, c, m] of all) vert(p, n, c, m);
  }
  for (let i = 0; i < NX - 1; i++) for (let j = 0; j < NU - 1; j++) { const a = v0 + i * NU + j, a2 = a + NU; I.push(a, a + 1, a2, a2, a + 1, a2 + 1); }
  smoothNormals(v0, i0);
}

// ---------------- ilhas (gravidade invertida: a face plana de baixo é o "chão" dos moradores) ----------------
const HEROES = [];
const under = (H, rr) => H.y - H.b * (1 - (rr / H.R) ** 2);
function island(H) {
  const { x, y, z, R: Rr, hf } = H, b = (H.b = Rr * 0.12), rc = H.rock, sd = x * 0.013 + z * 0.007;
  lathe([x, y, z], [
    [0.01, -b, 0, 0, MOSS], [Rr * 0.3, -b * 0.91, 0.02, 0.3, MOSS], [Rr * 0.55, -b * 0.7, 0.03, 0.45, MOSS], [Rr * 0.78, -b * 0.4, 0.05, 0.6, MOSS2],
    [Rr * 0.94, -b * 0.12, 0.14, 1.0, MOSS2], [Rr, Rr * 0.06, 0.2, 2.0, rc],
    ...(H.kind === 1
      ? [[Rr * 0.96, Rr * 0.3 * hf, 0.15, 1.5, rc], [Rr * 0.9, Rr * 0.55 * hf, 0.15, 1.5, rc], [Rr * 0.82, Rr * 0.64 * hf, 0.2, 0.6, rc], [Rr * 0.45, Rr * 0.7 * hf, 0.15, 0.5, rc], [0.01, Rr * 0.72 * hf, 0, 0, rc]]
      : [[Rr * 0.93, 0.22, 0.25, 1.5], [Rr * 0.78, 0.45, 0.35, 2], [Rr * 0.6, 0.75 * hf, 0.4, 3], [Rr * 0.42, 1.05 * hf, 0.45, 3], [Rr * 0.25, 1.4 * hf, 0.5, 3], [Rr * 0.1, 1.75 * hf, 0.5, 2], [0.01, 2.0 * hf, 0, 0]].map(([r, yy, am, jg]) => [r, Rr * yy * (H.kind === 2 ? 0.6 : 1), am, jg, rc])),
  ], 30, sd, ID, ROCK);
  // agulhas secundárias no topo (gêmeas: duas grandes inclinadas; platô: uma pequena)
  const ns = H.kind === 2 ? 2 : H.kind === 1 ? (R() < 0.5 ? 1 : 0) : 2 + ((R() * 3) | 0), a0 = R() * TAU;
  for (let k = 0; k < ns; k++) {
    const big = H.kind === 2, a = big ? a0 + k * Math.PI + (R() - 0.5) * 0.6 : R() * TAU, d = Rr * (big ? 0.42 : 0.35 + R() * 0.3);
    const r2 = Rr * (big ? 0.38 + R() * 0.1 : H.kind === 1 ? 0.15 : 0.22 + R() * 0.15), c2 = [x + Math.cos(a) * d, y + Rr * (H.kind === 1 ? 0.6 * hf : 0.25), z + Math.sin(a) * d];
    const tl = big ? 0.35 : 0.25;
    lathe(c2, [[0.01, 0, 0, 0, rc], [r2, Rr * 0.08, 0.3, 1, rc], [r2 * 0.6, r2 * 1.6, 0.4, 1.5, rc], [r2 * 0.25, r2 * 2.8, 0.45, 1.5, rc], [0.01, r2 * 3.6, 0, 0, rc]], 10, sd + k * 3.1, rotXZ(big ? Math.sin(a) * tl : (R() - 0.5) * 0.5, big ? -Math.cos(a) * tl : (R() - 0.5) * 0.5), ROCK);
  }
  // relevo do "chão" invertido: pingentes de rocha e cipós na borda
  const drip = (p, l, r) => lathe(p, [[0.01, 0, 0, 0, rc], [r, 0.15 * r, 0.3, 0.2, rc], [r * 0.7, l * 0.35, 0.35, 0.3, rc], [r * 0.35, l * 0.7, 0.35, 0.3, rc], [0.01, l, 0, 0, rc]], 7, p[0] * 0.1 + p[2] * 0.07, rotXZ(Math.PI, 0, R() * TAU), ROCK);
  for (let k = 0; k < Rr / 6; k++) { // cachos de pingentes de rocha
    const a = R() * TAU, rr = Rr * (0.72 + R() * 0.22), cx = x + Math.cos(a) * rr, cz = z + Math.sin(a) * rr, n = 2 + ((R() * 3) | 0);
    for (let j = 0; j < n; j++) { const ox = j ? (R() - 0.5) * 5 : 0, oz = j ? (R() - 0.5) * 5 : 0, rj = Math.hypot(cx + ox - x, cz + oz - z); drip([cx + ox, under(H, Math.min(rj, Rr)) + 1.2, cz + oz], (j ? 2.5 : 5) + R() * (j ? 4 : 8), (j ? 0.9 : 1.6) + R() * 1.4); }
  }
  for (let k = 0; k < Rr / 2.5; k++) { // rocha exposta quebrando a borda
    const a = R() * TAU, rr = Rr * (0.88 + R() * 0.16), sz = Rr * (0.045 + R() * 0.055);
    rock([x + Math.cos(a) * rr, under(H, Math.min(rr, Rr)) + sz * 0.2, z + Math.sin(a) * rr], [sz * 1.3, sz * 0.8, sz * 1.1], rc);
  }
  for (let k = 0; k < Rr / 3.5; k++) {
    const a = R() * TAU, rr = Rr * (0.82 + R() * 0.12), p = [x + Math.cos(a) * rr, under(H, rr) + 0.3, z + Math.sin(a) * rr], l = 4 + R() * 10, pts = [];
    for (let j = 0; j <= 6; j++) pts.push(add(p, [Math.sin(j * 0.9 + a) * 0.5, -(l * j) / 6, Math.cos(j * 0.8) * 0.5]));
    const vc = pick([[0.3, 0.6, 0.42], [0.42, 0.66, 0.36], [0.26, 0.55, 0.55]]);
    tube(pts, pts.map((_, j) => 0.42 * (1 - j / 9)), 6, vc, pts.map((_, j) => LEAF + 0.02 + 0.5 * j / 6), true);
    for (let j = 1; j <= 6; j++) { const sg = j % 2 ? 1 : -1; blob(add(pts[j], [sg * 0.55, 0, -sg * 0.3]), [0.75, 0.3, 0.5], ICO1, lerp(vc, [0.6, 0.8, 0.4], 0.3), LEAF + 0.02 + 0.5 * j / 6, 0.2, j + k); }
  }
  HEROES.push(H);
}
const FALLS_ISL = [{ x: -150, y: 150, z: 4, R: 34, hf: 1, falls: true }, { x: 95, y: 182, z: -8, R: 40, hf: 1.1, falls: true }, { x: 250, y: 140, z: 12, R: 30, hf: 0.9, falls: true }];
const HUB = { x: 20, y: 122, z: 150, R: 52, hf: 1.15, hub: true };
const ISL = [HUB, ...FALLS_ISL];
for (let tries = 0; tries < 6000 && ISL.length < 44; tries++) {
  const a = R() * TAU, d = 70 + Math.sqrt(R()) * 360, Rr = 16 + R() ** 1.5 * 30, y = 95 + R() * 240, near = R() < 0.55;
  const x = near ? (R() - 0.5) * 900 : Math.cos(a) * d, z = near ? (R() < 0.5 ? -1 : 1) * (40 + R() * 190) : Math.sin(a) * d;
  if (Math.hypot(x, z) > 150 && Math.hypot(x, z) < 255 && y < 160) continue; // corredor do giro 360
  if (ISL.some((o) => Math.hypot(o.x - x, (o.y - y) * 1.4, o.z - z) < (o.R + Rr) * 1.5 + 12)) continue;
  ISL.push({ x, y, z, R: Rr, hf: 0.8 + R() * 0.5 });
}
ISL.forEach((H, i) => { H.rock = pick(ROCKS); H.kind = H.hub ? 0 : i % 3; island(H); });

// ---------------- câmeras (definidas aqui para as rochas evitarem a lente) ----------------
const H0 = HUB;
const PRESETS = [
  { name: 'Ravina', eye: [-70, 22, 92], target: [80, 60, -20], fov: 64 },
  { name: 'Vila suspensa', eye: [H0.x + 74, H0.y - 40, H0.z + 62], target: [H0.x, H0.y - 12, H0.z], fov: 60 },
  { name: 'Do chão', eye: [-20, groundH(-20, 215) + 3, 215], target: [10, 160, 140], fov: 76 },
  { name: 'Caverna', eye: [-60, -150, 10], target: [40, -162, -5], fov: 68 },
  { name: 'Panorama', eye: [350, 270, 270], target: [-10, 60, 10], fov: 52 },
  { name: 'Cascata', eye: [-238, -86, 16], target: [-148, -10, 2], fov: 72 },
];
// giro 360: volta em torno do campo de ilhas; sobre a ravina a câmera mergulha até a caverna e volta
function orbitPose(i, N) {
  const a = (i / N) * TAU, da = a - Math.PI / 2, wd = Math.exp(-(da * da) / 0.22), rr = 228 + Math.sin(a * 3) * 10;
  return { eye: [Math.sin(a) * rr, mix(78 + 26 * Math.sin(2 * a + 1), -138, wd), Math.cos(a) * rr * (1 - 0.9 * wd)], target: lerp([0, 105, 30], [0, -150, 0], wd), fov: 66 };
}
const CAMSEG = [...PRESETS, ...Array.from({ length: 72 }, (_, i) => orbitPose(i, 72))].map((c) => { const d = sub(c.target, c.eye), L = len(d); return [c.eye, add(c.eye, scl(d, Math.min(260, L) / L))]; });
const segD = (p, a, b) => { const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1); return len(sub(p, add(a, scl(ab, t)))); };
const nearCam = (p, r) => CAMSEG.some(([a, b]) => segD(p, a, b) < r);
const CAMCONE = PRESETS.map((c) => ({ e: c.eye, d: norm(sub(c.target, c.eye)), k: Math.cos(Math.atan(Math.tan((c.fov * Math.PI) / 360) * 1.9)) }));
const inShot = (p) => CAMCONE.some(({ e, d, k }) => { const v = sub(p, e), L = len(v); return L < 170 && dot(v, d) / L > k; }); // primeiro plano das câmeras fixas limpo


// ---------------- moradias de pedra e metal ----------------
function lantern(F, x, z, h = 2.6) {
  fcyl(F, [x, -0.3, z], [x, h, z], 0.08, 6, IRON, METAL);
  fbox(F, x, h + 0.3, z, 0.24, 0.3, 0.24, WIN, EMIT); fbox(F, x, h + 0.66, z, 0.32, 0.07, 0.32, IRON, METAL);
  glow(F.P(x, h + 0.3, z), 2.4, WARM, 0.6);
}
function porthole(F, p, outDir, r = 0.55) { // janela redonda com aro de ferro
  const a = F.P(...p), o = add(a, scl(outDir, 0.16)), i = add(a, scl(outDir, -0.12));
  cyl(i, add(a, scl(outDir, 0.1)), r + 0.18, 12, IRON, METAL); cyl(i, o, r, 12, WIN, EMIT); glow(add(o, scl(outDir, 0.3)), 1.9, WARM, 0.32);
}
function person(F, x, z, sc = 1.75) {
  const col = pick(CLOTH), sk = pick(SKIN), q = (y) => F.P(x, y * sc, z);
  for (const sg of [-1, 1]) fbox(F, x + sg * 0.12 * sc, 0.45 * sc, z, 0.08 * sc, 0.45 * sc, 0.09 * sc, [0.25, 0.22, 0.26]);
  tube([q(0.78), q(1.5)], [0.34 * sc, 0.22 * sc], 8, col, PLAIN, true);
  for (const sg of [-1, 1]) fbox(F, x + sg * 0.3 * sc, 1.18 * sc, z, 0.07 * sc, 0.3 * sc, 0.08 * sc, col);
  blob(q(1.72), [0.2 * sc, 0.23 * sc, 0.2 * sc], ICO1, sk, PLAIN);
  if (R() < 0.6) fcone(F, [x, 1.86 * sc, z], 0.32 * sc, 0.4 * sc, 8, pick([BRASS, COPPER, IRON]), METAL);
}
function smoke(F, x, y, z) { // a fumaça sobe para "cima" dos moradores, ou seja, desce em direção ao chão
  const p = F.P(x, y + 0.3, z), sd = R() * 0.999; for (let k = 0; k < 10; k++) SMOKE.push(p[0], p[1], p[2], k + sd);
}
function tower(F, r, h, st, mt) {
  fcyl(F, [0, -1.2, 0], [0, h, 0], r, 16, st, STONE);
  for (const yy of [h * 0.34, h - 0.5]) fcyl(F, [0, yy, 0], [0, yy + 0.35, 0], r + 0.12, 16, IRON, METAL);
  if (R() < 0.5) { fcone(F, [0, h, 0], r + 0.9, r * 1.2 + 1.8, 16, mt, METAL); fcyl(F, [0, h + r * 1.2 + 1.6, 0], [0, h + r * 1.2 + 2.6, 0], 0.09, 5, BRASS, METAL); }
  else { blob(F.P(0, h, 0), [r + 0.45, (r + 0.45) * 0.85, r + 0.45], ICO2, mt, METAL); fcyl(F, [0, h + r * 0.8, 0], [0, h + r * 0.8 + 1.4, 0], 0.12, 6, BRASS, METAL); }
  const nw = 4, a0 = R() * TAU;
  for (let k = 0; k < nw; k++) {
    const a = a0 + (k / nw) * TAU, d = add(scl(F.X, Math.cos(a)), scl(F.Z, Math.sin(a)));
    porthole(F, [Math.cos(a) * r, h * (k % 2 ? 0.62 : 0.78), Math.sin(a) * r], d, 0.5);
  }
  const ad = add(scl(F.X, Math.cos(a0 + 0.8)), scl(F.Z, Math.sin(a0 + 0.8))), tg = cross(F.U, ad);
  box(add(F.P(Math.cos(a0 + 0.8) * r, 1.1, Math.sin(a0 + 0.8) * r), scl(ad, 0.1)), scl(tg, 0.6), scl(F.U, 1.1), scl(ad, 0.14), DOOR);
  if (R() < 0.6) { // varanda de metal
    const yb = h * 0.46, pts = [];
    for (let k = 0; k <= 20; k++) { const a = (k / 20) * TAU; pts.push(F.P(Math.cos(a) * (r + 1.3), yb + 1.0, Math.sin(a) * (r + 1.3))); }
    tube(pts, pts.map(() => 0.06), 5, BRASS, METAL, false);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU, d = add(scl(F.X, Math.cos(a)), scl(F.Z, Math.sin(a)));
      box(F.P(Math.cos(a) * (r + 0.7), yb, Math.sin(a) * (r + 0.7)), scl(d, 0.75), scl(F.U, 0.08), scl(cross(F.U, d), 0.45 + r * 0.2), IRON, METAL);
      fcyl(F, [Math.cos(a) * (r + 1.3), yb, Math.sin(a) * (r + 1.3)], [Math.cos(a) * (r + 1.3), yb + 1.0, Math.sin(a) * (r + 1.3)], 0.05, 4, BRASS, METAL);
    }
  }
  fcyl(F, [r * 0.45, h + 0.5, r * 0.3], [r * 0.45, h + r * 1.1 + 3.0, r * 0.3], 0.28, 8, IRON, METAL);
  fcyl(F, [r * 0.45, h + r * 1.1 + 3.0, r * 0.3], [r * 0.45, h + r * 1.1 + 3.3, r * 0.3], 0.45, 8, IRON, METAL);
  smoke(F, r * 0.45, h + r * 1.1 + 3.3, r * 0.3);
}
function blockHouse(F, w, d, h, st, mt, gear) {
  fbox(F, 0, -1.4, 0, w / 2 + 0.4, 1.5, d / 2 + 0.4, st, STONE); // fundação cravada na rocha
  fbox(F, 0, h / 2, 0, w / 2, h / 2, d / 2, st, STONE);
  for (const sg of [-1, 1]) { // telhado de chapas metálicas
    const E = F.P(0, h - 0.1, sg * (d / 2 + 0.7)), Tp = F.P(0, h + d * 0.5, 0), m = lerp(E, Tp, 0.5), sl = scl(sub(Tp, E), 0.5);
    box(m, scl(F.X, w / 2 + 0.55), sl, scl(norm(cross(sl, F.X)), 0.16), mt, METAL);
    for (let k = -2; k <= 2; k++) box(add(lerp(E, Tp, 0.5), scl(F.X, (k * w) / 5.5)), scl(F.X, 0.07), scl(sl, 1.02), scl(norm(cross(sl, F.X)), 0.24), IRON, METAL);
  }
  for (const sg of [-1, 1]) box(F.P(sg * (w / 2 - 0.15), h, 0), scl(F.X, 0.15), scl(add(F.U, F.Z), d / 4), scl(sub(F.U, F.Z), d / 4), st, STONE);
  porthole(F, [w * 0.18, h * 0.58, d / 2], F.Z, 0.6);
  porthole(F, [-w * 0.25, h * 0.6, -d / 2], scl(F.Z, -1), 0.5);
  fbox(F, -w * 0.22, 1.1, d / 2 + 0.06, 0.55, 1.1, 0.08, DOOR); fbox(F, -w * 0.22, 2.3, d / 2 + 0.1, 0.75, 0.12, 0.12, mt, METAL);
  // canos pela parede
  const px = w / 2 + 0.25;
  fcyl(F, [px, 0.3, -d * 0.3], [px, h + 0.8, -d * 0.3], 0.18, 8, COPPER, METAL); fcyl(F, [px, h + 0.8, -d * 0.3], [px - 1.2, h + 0.8, -d * 0.3], 0.18, 8, COPPER, METAL);
  fcyl(F, [px, 1.4, -d * 0.3 - 0.3], [px, 1.4, -d * 0.3 + 0.3], 0.3, 10, BRASS, METAL);
  fbox(F, w * 0.3, h + d * 0.35, -d * 0.15, 0.45, d * 0.35, 0.45, st, STONE); fbox(F, w * 0.3, h + d * 0.72, -d * 0.15, 0.6, 0.1, 0.6, IRON, METAL); smoke(F, w * 0.3, h + d * 0.72, -d * 0.15);
  if (gear) { // engrenagem de oficina
    const gy = h * 0.55, gx = -w / 2 - 0.2;
    fcyl(F, [gx, gy, 0], [gx - 0.35, gy, 0], 1.7, 18, BRASS, METAL); fcyl(F, [gx - 0.3, gy, 0], [gx - 0.55, gy, 0], 0.5, 10, IRON, METAL);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU, rd = add(scl(F.U, Math.sin(a)), scl(F.Z, Math.cos(a)));
      box(F.P(gx - 0.17, gy + Math.sin(a) * 1.85, Math.cos(a) * 1.85), scl(F.X, 0.17), scl(rd, 0.32), scl(cross(F.X, rd), 0.26), BRASS, METAL);
    }
    fcyl(F, [-w / 2 + 0.6, h, d * 0.2], [-w / 2 + 0.6, h + d + 3.5, d * 0.2], 0.42, 10, IRON, METAL);
  }
  // caixotes e barril na porta
  fbox(F, w * 0.1, 0.4, d / 2 + 1.2, 0.4, 0.4, 0.4, WOOD); fcyl(F, [w * 0.1 + 1.0, 0, d / 2 + 1.0], [w * 0.1 + 1.0, 1.0, d / 2 + 1.0], 0.38, 9, [0.45, 0.3, 0.24]);
}
function hangingTree(F, x, z) {
  const h = 5 + R() * 5, cl = pick([[0.28, 0.66, 0.58], [0.6, 0.38, 0.74], [0.9, 0.62, 0.3], [0.36, 0.6, 0.78]]), pts = [];
  for (let k = 0; k <= 4; k++) pts.push(F.P(x + Math.sin(k * 1.3) * 0.5 * k * 0.3, (k / 4) * h - 0.5, z + Math.cos(k * 1.1) * 0.4 * k * 0.3));
  tube(pts, pts.map((_, k) => 0.55 * (1 - k * 0.15)), 7, [0.5, 0.36, 0.32], PLAIN, true);
  for (let k = 0; k < 4; k++) { const s = 1.6 + R() * 1.4; blob(F.P(x + (R() - 0.5) * 3, h + (R() - 0.2) * 2, z + (R() - 0.5) * 3), [s, s * 0.8, s], ICO1, cl, LEAF + 0.4, 0.2, x + k); }
}
const SHOW = []; // pontos de interesse para as câmeras
for (const H of HEROES) {
  const nb = clamp(Math.round(H.R / 8.5) + (H.hub ? 2 : 0), 2, 8), placed = [];
  for (let t = 0; t < 300 && placed.length < nb; t++) {
    const a = R() * TAU, rr = H.R * (0.26 + R() * 0.44), x = H.x + Math.cos(a) * rr, z = H.z + Math.sin(a) * rr;
    if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 12.5)) continue;
    if (H.falls && Math.hypot(x - H.x, z - H.z) < 16) continue; // a cachoeira chega no centro
    placed.push([x, z]);
    const F = frame([x, under(H, rr) + 0.25, z], [0, -1, 0], a + Math.PI / 2 + (R() - 0.5) * 0.6), st = pick(STONES), mt = pick(METALS), k = placed.length;
    if (k % 3 === 1) tower(F, 2.6 + R() * 1.2, 7 + R() * 4, st, mt); else blockHouse(F, 5 + R() * 2, 4.6 + R() * 1.4, 4.2 + R() * 1.3, st, mt, k % 3 === 0);
    lantern(F, 4.2, 3.2);
    person(F, 2.5 + R() * 1.5, -4.5 - R() * 2);
    if (R() < 0.85) person(F, -3 - R() * 2, 4.5 + R());
    if (R() < 0.5) person(F, 5 + R(), 1 + R() * 2);
  }
  const nt = 1 + ((R() * 3) | 0);
  for (let k = 0; k < nt; k++) { const a = R() * TAU, rr = H.R * (0.72 + R() * 0.12), x = H.x + Math.cos(a) * rr, z = H.z + Math.sin(a) * rr; if (!placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 7)) hangingTree(frame([x, under(H, rr) + 0.4, z], [0, -1, 0], a), 0, 0); }
  H.houses = placed;
  for (let k = 0, n = 0; k < 60 && n < 3 + H.R / 8; k++) { // montes de musgo e rocha exposta pendendo do "chão"
    const a = R() * TAU, rr = H.R * (0.15 + R() * 0.6), x = H.x + Math.cos(a) * rr, z = H.z + Math.sin(a) * rr;
    if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 10) || (H.falls && Math.hypot(x - H.x, z - H.z) < 14)) continue;
    n++; const sz = 2.2 + R() * 2.6, uy = under(H, rr);
    if (R() < 0.5) blob([x, uy - sz * 0.2, z], [sz, sz * 0.6, sz * 0.9], ICO2, lerp(MOSS, MOSS2, R()), PLAIN, 0.3, k);
    else rock([x, uy - sz * 0.3, z], [sz * 0.9, sz * 0.75, sz * 0.8], H.rock);
  }
  for (let k = 1; k < placed.length; k++) { // caminhos de pedra e varais de bandeirinhas entre as casas
    const [ax, az] = placed[k - 1], [bx, bz] = placed[k], L = Math.hypot(bx - ax, bz - az), d = [(bx - ax) / L, 0, (bz - az) / L], sd = [-d[2], 0, d[0]];
    if (L > 30) continue;
    for (let j = 1; j < L / 1.7 - 1; j++) { const t = (j * 1.7) / L, px = mix(ax, bx, t), pz = mix(az, bz, t), rr = Math.hypot(px - H.x, pz - H.z); box([px, under(H, rr) - 0.05, pz], scl(d, 0.62), [0, 0.12, 0], scl(sd, 0.85 + R() * 0.2), [0.7, 0.66, 0.64], STONE); }
    const cab = [];
    for (let j = 0; j <= 16; j++) { const t = j / 16, px = mix(ax, bx, t), pz = mix(az, bz, t); cab.push([px, under(H, Math.hypot(px - H.x, pz - H.z)) - 7.5 + 2.2 * 4 * t * (1 - t), pz]); }
    tube(cab, cab.map(() => 0.06), 4, IRON, METAL, false);
    for (let j = 1; j < 16; j++) spike(cab[j], add(cab[j], [0, 1.1, 0]), 0.45, 3, pick(CLOTH), LEAF + 0.3);
  }
}
// pontes entre ilhas: a "barriga" da corda curva para cima (a gravidade puxa para o céu)
function bridge(A, B) {
  const L = len(sub(B, A)), n = Math.ceil(L / 1.25), P = (t) => add(lerp(A, B, t), [0, L * 0.07 * 4 * t * (1 - t), 0]), cab = [[], []];
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n, p = P(t), d = norm(sub(P(t + 0.01), P(t - 0.01))), sd = norm(cross(d, [0, 1, 0])), th = norm(cross(sd, d));
    box(p, scl(d, 0.55), scl(th, 0.12), scl(sd, 1.8), k % 4 === 0 ? IRON : WOOD, k % 4 === 0 ? METAL : PLAIN);
    if (k % 3 === 0) for (const sg of [-1, 1]) cyl(add(p, scl(sd, sg * 1.3)), add(add(p, scl(sd, sg * 1.3)), [0, -1.25, 0]), 0.05, 4, IRON, METAL);
  }
  for (let k = 0; k <= 24; k++) { const t = k / 24, p = P(t), d = norm(sub(P(t + 0.01), P(Math.max(t - 0.01, 0)))), sd = norm(cross(d, [0, 1, 0])); cab[0].push(add(add(p, scl(sd, 1.3)), [0, -1.25, 0])); cab[1].push(add(add(p, scl(sd, -1.3)), [0, -1.25, 0])); }
  for (const c of cab) tube(c, c.map(() => 0.15), 5, BRASS, METAL, false);
  for (const t of [0.28, 0.6, 0.78].slice(0, 2 + (R() < 0.5 ? 1 : 0))) person(frame(add(P(t), [0, -0.12, 0]), [0, -1, 0], R() * TAU), (R() - 0.5) * 1.6, 0);
  const m = P(0.5); glow(add(m, [0, -1.8, 0]), 2.2, WARM, 0.5); boxA(add(m, [0, -1.6, 0]), 0.22, 0.3, 0.22, WIN, EMIT);
}
{
  const done = new Set();
  for (let i = 0; i < HEROES.length; i++) {
    const A = HEROES[i];
    let best = -1, bd = 1e9;
    for (let j = 0; j < HEROES.length; j++) { if (j === i) continue; const B = HEROES[j], d = Math.hypot(A.x - B.x, A.z - B.z); if (d < bd && Math.abs(A.y - B.y) < 45 && d < 175) { bd = d; best = j; } }
    if (best < 0) continue;
    const key = Math.min(i, best) + ':' + Math.max(i, best); if (done.has(key)) continue; done.add(key);
    const B = HEROES[best], dAB = norm([B.x - A.x, 0, B.z - A.z]);
    const pA = [A.x + dAB[0] * A.R * 0.82, under(A, A.R * 0.82) + 0.2, A.z + dAB[2] * A.R * 0.82], pB = [B.x - dAB[0] * B.R * 0.82, under(B, B.R * 0.82) + 0.2, B.z - dAB[2] * B.R * 0.82];
    bridge(pA, pB);
  }
}
// correntes de ancoragem: seguram as ilhas que querem "cair" para o céu
for (const H of HEROES.filter((h) => !h.falls && Math.abs(h.z) > 215 && h.y < 210).slice(0, 6)) {
  const ca = R() * TAU, cr = H.R * 0.5, top = [H.x + Math.cos(ca) * cr, under(H, cr) + 1, H.z + Math.sin(ca) * cr], g = [top[0] + Math.cos(ca) * 14, 0, top[2] + Math.sin(ca) * 14]; g[1] = groundH(g[0], g[2]);
  if ([0.2, 0.4, 0.6, 0.8].some((t) => nearCam(lerp(g, top, t), 14))) continue;
  const ce = PRESETS[5].eye, brg = (q) => Math.atan2(q[2] - ce[2], q[0] - ce[0]);
  if (HEROES.some((f) => f.falls && [top, g].some((q) => Math.abs(brg(q) - brg([f.x, 0, f.z])) < 0.15))) continue; // não alinhar com a cachoeira
  const L = len(sub(top, g)), d = norm(sub(top, g)), s1 = norm(cross(d, [1, 0, 0])), s2 = cross(d, s1), n = Math.floor(L / 2.1);
  for (let k = 0; k < n; k++) { const p = add(g, scl(d, (k + 0.5) * 2.1)), sd = k % 2 ? s1 : s2; box(p, scl(d, 1.25), scl(sd, 0.55), scl(cross(d, sd), 0.16), IRON, METAL); }
  boxA(add(g, [0, 1.2, 0]), 3.2, 2.0, 3.2, [0.6, 0.58, 0.6], STONE); cyl(add(g, [0, 3.2, 0]), add(g, [0, 4.2, 0]), 1.2, 12, IRON, METAL);
  fbox(frame([top[0], top[1] - 0.8, top[2]], [0, -1, 0], 0), 0, 0.4, 0, 1.8, 0.5, 1.8, IRON, METAL);
}
// cachoeiras que sobem da ravina até as ilhas
for (const H of HEROES.filter((h) => h.falls)) {
  const top = under(H, 0), pts = [], rad = [];
  const fp = (t) => [H.x + 3 * (1 - t) + Math.sin(t * 9) * 1.2, mix(WL + 0.6, top + 1, t), H.z + Math.cos(t * 7) * 1.2];
  for (let k = 0; k <= 30; k++) { const t = k / 30; pts.push(fp(t)); rad.push(mix(9, 2.8, t ** 0.8) * (1 + 0.1 * Math.sin(t * 40))); }
  tube(pts, rad, 20, [0.5, 0.85, 0.95], FALLS, false);
  for (let f = 0; f < 8; f++) { // fios que se soltam perto da ilha
    const a = (f / 8) * TAU + R(), t0 = 0.4 + R() * 0.15, pp = [], rr = [];
    for (let k = 0; k <= 10; k++) { const t = mix(t0, 1, k / 10), o = mix(2.5, 6 + R() * 4, k / 10); pp.push(add(fp(t), [Math.cos(a) * o, 0, Math.sin(a) * o])); rr.push(mix(1.0, 0.35, k / 10)); }
    tube(pp, rr, 6, [0.5, 0.85, 0.95], FALLS, true);
  }
  const SPR = [0.94, 0.98, 1.0];
  blob([H.x + 3, WL + 2.4, H.z], [12, 2.4, 12], ICO2, [0.8, 0.95, 1], FALLS, 0.25, 3);
  for (let k = 0; k < 0; k++) { const a = (k / 12) * TAU + R() * 0.4, d = 8 + R() * 6, sz = 2 + R() * 2.5; blob([H.x + 3 + Math.cos(a) * d, WL + 1.2 + R() * 1.2, H.z + Math.sin(a) * d], [sz * 1.3, sz * 0.35, sz * 1.3], ICO1, SPR, PLAIN, 0.3, k); }
  for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU + R() * 0.4, d = 4 + R() * 5, sz = 1.3 + R() * 1.6; blob([H.x + Math.cos(a) * d, top - 2 - R() * 4, H.z + Math.sin(a) * d], [sz, sz * 0.8, sz], ICO1, SPR, PLAIN, 0.3, k + 20); }
  const ring = (r, dy, rad, col, mat) => { const c = []; for (let k = 0; k <= 28; k++) { const a = (k / 28) * TAU; c.push([H.x + Math.cos(a) * r, under(H, r) - dy, H.z + Math.sin(a) * r]); } tube(c, c.map(() => rad), 8, col, mat, false); };
  ring(11, 0.6, 1.3, [0.68, 0.66, 0.66], STONE); ring(11, 1.7, 0.4, BRASS, METAL); ring(7.5, 0.3, 0.9, [0.62, 0.6, 0.62], STONE);
  glow([H.x + 3, WL + 5, H.z], 18, [0.7, 0.92, 1.0], 0.2); glow([H.x, top - 3, H.z], 12, [0.7, 0.92, 1.0], 0.2);
}

// ---------------- detalhes do platô ----------------
for (let i = 0; i < 90; i++) {
  const x = (R() - 0.5) * 900, z = (R() < 0.5 ? -1 : 1) * (150 + R() * 380);
  if (Math.abs(z) < Wprof(x, 0, Math.sign(z)) + 8) continue;
  const s = 1 + R() * 3.5; rock([x, groundH(x, z) + s * 0.2, z], [s * 1.3, s * 0.7, s], pick(ROCKS));
}
for (let i = 0; i < 26; i++) { // cristais no chão
  const x = (R() - 0.5) * 700, z = (R() < 0.5 ? -1 : 1) * (150 + R() * 300); if (Math.abs(z) < Wprof(x, 0, Math.sign(z)) + 6) continue;
  const g = groundH(x, z), nc = 3 + ((R() * 4) | 0);
  for (let k = 0; k < nc; k++) { const h = 1.5 + R() * 3.5, p = [x + (R() - 0.5) * 2.5, g - 0.3, z + (R() - 0.5) * 2.5], d = norm([(R() - 0.5) * 0.8, 1, (R() - 0.5) * 0.8]); tube([p, add(p, scl(d, h)), add(p, scl(d, h + 1.2))], [0.45, 0.45, 0.02], 6, [0.55, 0.85, 0.95], PLAIN, true); }
  glow([x, g + 2.5, z], 4, [0.5, 0.85, 1.0], 0.3);
}

// ---------------- caverna submersa ----------------
function displaceRock(v0, amp) {
  for (let i = v0; i < V.length / 10; i++) {
    const o = i * 10, p = [V[o], V[o + 1], V[o + 2]], n = [V[o + 3], V[o + 4], V[o + 5]];
    const d = (noise3(p[0] * 0.07, p[1] * 0.07, p[2] * 0.07) - 0.5) * amp + (noise3(p[0] * 0.2, p[1] * 0.2, p[2] * 0.2) - 0.5) * amp * 0.35;
    V[o] += n[0] * d; V[o + 1] += n[1] * d; V[o + 2] += n[2] * d;
  }
}
const CAVE_X = [-230, -110, 20, 150, 275];
for (const x0 of CAVE_X) { // arcos de rocha sob a água: o teto da caverna
  const W = Math.min(Wprof(x0, -140, -1), Wprof(x0, -140, 1)) + 6, pts = [], rad = [];
  for (let k = 0; k <= 26; k++) { const th = Math.PI + 0.2 - (k / 26) * (Math.PI + 0.4); pts.push([x0 + Math.sin(k * 0.5) * 5, -168 + Math.sin(th) * 52, Math.cos(th) * W]); rad.push(7 + 6 * Math.abs(Math.cos(th))); }
  const v0 = V.length / 10, i0 = I.length;
  tube(pts, rad, 14, (p) => lerp([0.52, 0.45, 0.56], [0.62, 0.5, 0.5], sstep(-150, -110, p[1])), ROCK, true);
  displaceRock(v0, 9); smoothNormals(v0, i0);
  for (let k = 4; k <= 22; k += 2) { const p = pts[k], l = 4 + R() * 10; spike(add(p, [0, -rad[k] * 0.6, 0]), add(p, [(R() - 0.5) * 2, -rad[k] * 0.6 - l, (R() - 0.5) * 2]), 1.2 + R() * 1.4, 7, [0.55, 0.48, 0.58], ROCK); }
}
for (let x = -320; x <= 320; x += 9 + R() * 8) for (const s of [-1, 1]) { // estalactites sob as bordas escavadas
  const y = -100 - R() * 18, w = Wprof(x, y, s), l = 4 + R() * 12;
  spike([x, y + 1.5, s * (w + 1.5)], [x + (R() - 0.5) * 2, y - l, s * (w - 1)], 1.2 + R() * 1.6, 7, [0.55, 0.47, 0.58], ROCK);
}
// pontos no fundo / na encosta de baixo da caverna
const floorPt = () => { const x = (R() - 0.5) * 600, z = (R() - 0.5) * 130; return [x, floorY(x, z), z]; };
const slopePt = () => { const x = (R() - 0.5) * 600, s = R() < 0.5 ? -1 : 1, y = -172 + R() * 30; return [x, y, s * (Wprof(x, y, s) - 0.8)]; };
const CORAL = [[0.95, 0.32, 0.55], [1.0, 0.56, 0.26], [0.62, 0.36, 0.92], [1.0, 0.85, 0.36], [0.3, 0.86, 0.9], [0.92, 0.28, 0.3]];
const glowCol = (c) => [Math.min(1, c[0] * 0.6 + 0.4), Math.min(1, c[1] * 0.6 + 0.4), Math.min(1, c[2] * 0.6 + 0.4)];
function branchCoral(p, dir, l, r, depth, col) {
  const e = add(p, scl(dir, l)), m = add(lerp(p, e, 0.5), [(R() - 0.5) * l * 0.25, 0, (R() - 0.5) * l * 0.25]);
  tube([p, m, e], [r, r * 0.85, r * 0.7], 6, col, PLAIN, depth === 0);
  if (depth === 0) { blob(e, [r * 1.4, r * 1.4, r * 1.4], ICO1, glowCol(col), EMIT); if (R() < 0.25) glow(e, 1.6, glowCol(col), 0.35); return; }
  const nb = 2 + (R() < 0.4 ? 1 : 0);
  for (let k = 0; k < nb; k++) branchCoral(e, norm(add(dir, [(R() - 0.5) * 1.3, 0.15, (R() - 0.5) * 1.3])), l * 0.72, r * 0.68, depth - 1, col);
}
function fanCoral(p, s, col) {
  const a = R() * TAU, u = [Math.cos(a), 0, Math.sin(a)];
  for (let k = 0; k < 9; k++) { const t = (k / 8 - 0.5) * 2.2, d = norm(add(scl(u, Math.sin(t)), [0, Math.cos(t) * 1.1, 0])), e = add(p, scl(d, s)); tube([p, add(lerp(p, e, 0.55), scl(u, 0.3)), e], [0.18, 0.14, 0.08], 4, col, LEAF + 0.15, false); }
  for (let r = 1; r <= 2; r++) { const pts = []; for (let k = 0; k <= 10; k++) { const t = (k / 10 - 0.5) * 2.2; pts.push(add(p, scl(norm(add(scl(u, Math.sin(t)), [0, Math.cos(t) * 1.1, 0])), (s * r) / 2.6))); } tube(pts, pts.map(() => 0.1), 4, col, LEAF + 0.15, false); }
}
function tubeCoral(p, col) {
  const n = 4 + ((R() * 5) | 0);
  for (let k = 0; k < n; k++) {
    const h = 1.2 + R() * 3.5, r = 0.35 + R() * 0.4, b = add(p, [(R() - 0.5) * 2.6, -0.3, (R() - 0.5) * 2.6]);
    cyl(b, add(b, [0, h, 0]), r, 9, col, PLAIN); cyl(add(b, [0, h - 0.05, 0]), add(b, [0, h + 0.04, 0]), r * 0.72, 9, glowCol(col), EMIT);
  }
  if (R() < 0.4) glow(add(p, [0, 3, 0]), 3, glowCol(col), 0.3);
}
function kelp(p, h, col) {
  const pts = [], n = 14, ph = R() * TAU, mats = [];
  for (let k = 0; k <= n; k++) { const t = k / n; pts.push(add(p, [Math.sin(t * 6 + ph) * 4 * t, t * h, Math.cos(t * 4.5 + ph) * 4 * t])); mats.push(LEAF + 0.02 + 0.9 * t); }
  tube(pts, pts.map((_, k) => 0.42 * (1 - (k / n) * 0.6)), 5, col, mats, true);
  for (let k = 2; k < n; k += 1) { // lâminas alternadas
    const q = pts[k], sg = k % 2 ? 1 : -1, d = norm([sg * Math.cos(ph + k), 0.6, sg * Math.sin(ph + k)]), sd = norm(cross(d, [0, 1, 0]));
    box(add(q, scl(d, 1.2)), scl(d, 1.3), scl(sd, 0.45), scl(norm(cross(d, sd)), 0.04), col, LEAF + 0.02 + (0.9 * k) / n);
  }
}
function bulbPlant(p, col) {
  const n = 3 + ((R() * 3) | 0);
  for (let k = 0; k < n; k++) {
    const h = 2.5 + R() * 4.5, a = R() * TAU, e = add(p, [Math.cos(a) * h * 0.3, h, Math.sin(a) * h * 0.3]), m = add(lerp(p, e, 0.5), [Math.cos(a) * -0.6, 0, Math.sin(a) * -0.6]);
    tube([p, m, e], [0.18, 0.15, 0.1], 5, [0.25, 0.5, 0.45], [LEAF + 0.02, LEAF + 0.3, LEAF + 0.5], false);
    const r = 0.45 + R() * 0.5; blob(e, [r, r * 1.1, r], ICO1, glowCol(col), EMIT); glow(e, 2.2 + r * 2, glowCol(col), 0.45);
  }
}
function spiralFern(p, col) {
  const pts = [], n = 22, h = 3 + R() * 4, ph = R() * TAU;
  for (let k = 0; k <= n; k++) { const t = k / n, a = ph + t * TAU * 1.6, rr = 1.6 * (1 - t) + 0.25; pts.push(add(p, [Math.cos(a) * rr, t * h, Math.sin(a) * rr])); }
  tube(pts, pts.map((_, k) => 0.22 * (1 - k / (n + 4))), 5, col, pts.map((_, k) => LEAF + 0.02 + (0.4 * k) / n), true);
}
function anemone(p, col) {
  const h = 1.5 + R() * 2;
  cyl(p, add(p, [0, h, 0]), 0.8, 10, col, PLAIN); blob(add(p, [0, h, 0]), [1.5, 0.45, 1.5], ICO1, col, PLAIN);
  for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU, b = add(p, [Math.cos(a) * 1.2, h + 0.2, Math.sin(a) * 1.2]), e = add(b, [Math.cos(a) * 1.0, 1.6 + R(), Math.sin(a) * 1.0]); tube([b, e], [0.13, 0.05], 4, glowCol(col), [LEAF + 0.05, LEAF + 0.5], false); }
}
function crystal(p, col) {
  const n = 3 + ((R() * 4) | 0);
  for (let k = 0; k < n; k++) { const h = 2 + R() * 6, d = norm([(R() - 0.5), 1, (R() - 0.5)]), b = add(p, [(R() - 0.5) * 2, -0.5, (R() - 0.5) * 2]); tube([b, add(b, scl(d, h)), add(b, scl(d, h + 1.6))], [0.6, 0.6, 0.02], 6, col, PLAIN, true); }
  glow(add(p, [0, 3, 0]), 6, col, 0.45);
}
for (let i = 0; i < 115; i++) { const p = R() < 0.7 ? floorPt() : slopePt(), c = pick(CORAL); branchCoral(add(p, [0, -0.3, 0]), [0, 1, 0], 1.5 + R() * 1.5, 0.35 + R() * 0.2, 2, c); }
for (let i = 0; i < 85; i++) { const p = R() < 0.6 ? floorPt() : slopePt(), s = 1.4 + R() * 2.2; blob(add(p, [0, s * 0.35, 0]), [s, s * 0.7, s], ICO2, pick(CORAL), PLAIN, 0.3, i); }
for (let i = 0; i < 70; i++) fanCoral(add(R() < 0.5 ? floorPt() : slopePt(), [0, -0.2, 0]), 2.5 + R() * 2.5, pick(CORAL));
for (let i = 0; i < 70; i++) tubeCoral(R() < 0.6 ? floorPt() : slopePt(), pick(CORAL));
for (let i = 0; i < 150; i++) kelp(((q) => (nearCam(add(q, [0, 10, 0]), 9) ? [q[0], q[1] - 400, q[2]] : q))(floorPt()), 10 + R() * 30, pick([[0.2, 0.62, 0.52], [0.42, 0.7, 0.3], [0.5, 0.32, 0.72], [0.18, 0.5, 0.62]]));
for (let i = 0; i < 105; i++) bulbPlant(R() < 0.6 ? floorPt() : slopePt(), pick([[0.4, 1.0, 0.9], [1.0, 0.5, 0.85], [0.75, 1.0, 0.4], [0.55, 0.7, 1.0]]));
for (let i = 0; i < 65; i++) spiralFern(floorPt(), pick([[0.3, 0.75, 0.55], [0.7, 0.4, 0.85], [0.9, 0.6, 0.3]]));
for (let i = 0; i < 60; i++) anemone(R() < 0.5 ? floorPt() : slopePt(), pick(CORAL));
for (let i = 0; i < 38; i++) crystal(R() < 0.5 ? floorPt() : slopePt(), pick([[0.45, 0.9, 1.0], [0.8, 0.55, 1.0], [0.5, 1.0, 0.75]]));
for (let i = 0; i < 40; i++) { const p = floorPt(), s = 1.5 + R() * 4; rock(add(p, [0, s * 0.2, 0]), [s * 1.3, s * 0.7, s], [0.5, 0.45, 0.55]); }
// cardumes (animados no shader): centro, tamanho | raio, fase, velocidade, ondulação | cor, sentido
const FISH_COL = [[1.0, 0.82, 0.25], [1.0, 0.5, 0.2], [0.3, 0.62, 1.0], [0.95, 0.35, 0.6], [0.4, 0.95, 0.8], [0.95, 0.95, 0.9], [0.7, 0.45, 1.0]];
for (let s = 0; s < 32; s++) {
  const c = [(R() - 0.5) * 560, -165 + R() * 55, (R() - 0.5) * 100], n = 18 + ((R() * 44) | 0), sz = 0.5 + R() * 0.9, rad = 6 + R() * 18, sp = 3 + R() * 4, col = pick(FISH_COL), dir = R() < 0.5 ? -1 : 1;
  if (nearCam(c, rad + 18)) continue; // cardume longe da lente
  for (let k = 0; k < n; k++) FISH.push(c[0] + (R() - 0.5) * 4, c[1] + (R() - 0.5) * 5, c[2] + (R() - 0.5) * 4, sz * (0.8 + R() * 0.4), rad + (R() - 0.5) * 5, (k / n) * TAU * 0.35 + R() * 0.6, sp * (0.9 + R() * 0.2), 1 + R() * 2, ...col.map((v) => v * (0.9 + R() * 0.15)), dir);
}
for (let s = 0; s < 7; s++) { const c = [(R() - 0.5) * 500, -140 + R() * 30, (R() - 0.5) * 70]; FISH.push(...c, 3.2 + R() * 2, 25 + R() * 20, R() * TAU, 3.5, 4, ...pick([[0.35, 0.45, 0.75], [0.6, 0.4, 0.7], [0.3, 0.6, 0.6]]), R() < 0.5 ? -1 : 1); }

// ---------------- milhares de rochas flutuantes ----------------
let NROCK = 0;
const smallRock = (c, s, phase) => {
  const kind = R(), hf = kind > 0.75 ? 0.35 + R() * 0.2 : 0.6 + R() * 0.6, rc = pick(ROCKS), NS = 8, top = R() < 0.25 ? MOSS2 : rc;
  lathe(c, [[0.01, -0.35 * s, 0, 0, top], [0.75 * s, -0.15 * s, 0.45, 0.2 * s, top], [s, 0.05 * s, 0.5, 0.25 * s, rc], [0.7 * s, 0.55 * s * hf, 0.55, 0.3 * s, rc], [0.35 * s, 0.95 * s * hf, 0.55, 0.3 * s, rc], [0.01, 1.15 * s * hf, 0, 0, rc]],
    NS, c[0] * 0.07 + c[2] * 0.05, rotXZ((R() - 0.5) * 0.7, (R() - 0.5) * 0.7, R() * TAU), FLOAT + 0.01 + phase * 0.98);
  NROCK++;
};
for (let tries = 0; tries < 30000 && NROCK < 280; tries++) {
  const a = R() * TAU, d = Math.sqrt(R()) * 660;
  let x = Math.cos(a) * d, z = Math.sin(a) * d, s = 2.5 + R() ** 1.6 * 15, y = 18 + R() ** 1.15 * 500;
  if (R() < 0.8) { const h = pick(HEROES), b = R() * TAU, e = h.R * (1.5 + R() * 1.3); x = h.x + Math.cos(b) * e; z = h.z + Math.sin(b) * e; y = h.y + (R() - 0.4) * h.R * 1.4; s *= 0.7; } // anéis em volta das ilhas
  else if (R() < 0.1) { y = -80 + R() * 85; if (Math.abs(z) > 80) continue; } // pedras subindo de dentro da ravina
  if (nearCam([x, y, z], s * 1.8 + 10) || inShot([x, y, z])) continue;
  if (HEROES.some((h) => Math.hypot(h.x - x, h.y - 10 - y, h.z - z) < h.R * 1.15 + 10 + s * 1.5)) continue; // longe das vilas
  if (HEROES.some((h) => Math.hypot(h.x - x, (h.y + h.R * 0.5 - y) * 0.9, h.z - z) < h.R * 1.45 + s * 1.5)) continue;
  if (Math.hypot(x, z) > 165 && Math.hypot(x, z) < 240 && y > 25 && y < 140 && s > 3) continue; // corredor do giro
  smallRock([x, y, z], s, R());
}
for (let i = 0; i < 50; i++) { // seixos levantando do chão, perto da ravina
  const x = (R() - 0.5) * 700, z = (R() < 0.5 ? -1 : 1) * (150 + R() * 140);
  if (nearCam([x, groundH(x, z) + 8, z], 12)) continue;
  smallRock([x, groundH(x, z) + 2 + R() ** 2 * 18, z], 0.5 + R() * 1.8, R());
}
const WORLD_COUNT = I.length;

// ---------------- WebGPU ----------------
if (!navigator.gpu) fail('WebGPU não está disponível neste navegador.');
const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
if (!adapter) fail('Nenhum adaptador WebGPU encontrado.');
const device = await adapter.requestDevice();
device.addEventListener('uncapturederror', (e) => { console.error(e.error.message); if (CAPTURE) post('error.txt', e.error.message); });
const ctx = canvas.getContext('webgpu');
const FMT = navigator.gpu.getPreferredCanvasFormat();
ctx.configure({ device, format: FMT, alphaMode: 'opaque' });

const COMMON = /* wgsl */ `
struct U { vp: mat4x4f, ivp: mat4x4f, lvp: mat4x4f, view: mat4x4f, cam: vec4f, sun: vec4f, scr: vec4f, prm: vec4f };
@group(0) @binding(0) var<uniform> u: U;
const WL = ${WL.toFixed(1)};
fn hash2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2f(1, 0)), s.x), mix(hash2(i + vec2f(0, 1)), hash2(i + vec2f(1, 1)), s.x), s.y);
}
fn fogCol(d: vec3f) -> vec3f {
  let s = max(dot(d, u.sun.xyz), 0.0);
  var c = mix(vec3f(0.8, 0.76, 0.86), vec3f(1.0, 0.85, 0.7), pow(s, 4.0) * 0.8);
  return mix(c, vec3f(0.6, 0.64, 0.8), smoothstep(0.0, -0.45, d.y));
}
fn fogF(dist: f32) -> f32 { return 1.0 - exp(-max(dist - 110.0, 0.0) * 0.0021); }
fn fogA(dist: f32, d: vec3f) -> f32 { return fogF(dist) * (1.0 - 0.5 * smoothstep(0.05, 0.7, d.y)) * (1.0 - 0.35 * smoothstep(-0.1, -0.6, d.y)); }
fn uwCol(d: vec3f) -> vec3f { return mix(vec3f(0.02, 0.1, 0.17), vec3f(0.12, 0.44, 0.52), smoothstep(-0.6, 0.8, d.y)); }
fn uwF(dist: f32) -> f32 { return 1.0 - exp(-dist * 0.0075); }
`;

const SCENE = COMMON + /* wgsl */ `
@group(0) @binding(1) var shT: texture_depth_2d;
@group(0) @binding(2) var shS: sampler_comparison;
struct VI { @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) m: f32 };
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) @interpolate(flat) m: f32 };
fn wind(p: vec3f, m: f32) -> vec3f {
  let id = floor(m + 0.001); let w = m - id; let t = u.cam.w;
  if (id == 1.0 && w > 0.01) {
    let ph = p.x * 0.05 + p.z * 0.04 + p.y * 0.03;
    var a = 0.55; if (p.y < WL) { a = 1.4; }
    return p + vec3f(sin(t * 0.8 + ph), sin(t * 1.3 + ph * 1.7) * 0.3, cos(t * 0.6 + ph * 1.3)) * w * a;
  }
  if (id == 7.0) { return p + vec3f(sin(t * 0.3 + w * 19.0) * 0.4, sin(t * 0.45 + w * 6.283) * 1.1, 0.0); }
  return p;
}
@vertex fn vs(v: VI) -> VO {
  var o: VO; let p = wind(v.p, v.m);
  o.pos = u.vp * vec4f(p, 1.0); o.wp = p; o.n = v.n; o.c = v.c; o.m = v.m; return o;
}
@vertex fn vsShadow(v: VI) -> @builtin(position) vec4f { return u.lvp * vec4f(wind(v.p, v.m), 1.0); }
struct FI { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
@vertex fn vsFish(@builtin(vertex_index) vi: u32, f: FI) -> VO {
  var sh = array<vec3f, 9>(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.4, 0.0), vec3f(0.0, -0.32, 0.0), vec3f(0.0, 0.0, 0.27), vec3f(0.0, 0.0, -0.27), vec3f(-0.75, 0.0, 0.0), vec3f(-1.2, 0.38, 0.0), vec3f(-1.2, -0.38, 0.0), vec3f(-0.45, 0.72, 0.0));
  let q0 = sh[vi]; let t = u.cam.w; let sg = f.c.w;
  let th = f.b.y + t * f.b.z / max(f.b.x, 1.0) * sg;
  let pos = f.a.xyz + vec3f(cos(th) * f.b.x, sin(th * 2.0 + f.b.y) * f.b.w, sin(th) * f.b.x);
  let fw = normalize(vec3f(-sin(th) * f.b.x, 2.0 * cos(th * 2.0 + f.b.y) * f.b.w * 0.3, cos(th) * f.b.x) * sg);
  var q = q0;
  if (q.x < 0.0) { q.z += sin(t * 8.0 + f.b.y * 13.0) * 0.25 * (-q.x); }
  q *= f.a.w;
  let rt = normalize(cross(fw, vec3f(0.0, 1.0, 0.0))); let up = cross(rt, fw);
  let wp = pos + fw * q.x + up * q.y + rt * q.z;
  var nl = normalize(vec3f(q0.x * 0.3, q0.y, q0.z * 2.4) + vec3f(0.0, 0.0, 0.0001));
  if (vi >= 6u) { nl = vec3f(0.0, 0.0, 1.0); }
  var o: VO; o.pos = u.vp * vec4f(wp, 1.0); o.wp = wp; o.n = fw * nl.x + up * nl.y + rt * nl.z; o.c = f.c.rgb; o.m = 10.0; return o;
}
fn shadow(wp: vec3f, n: vec3f) -> f32 {
  let lp = u.lvp * vec4f(wp + n * 1.1, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || lp.z > 1.0) { return 1.0; }
  let tx = 0.6 / 2048.0; let z = lp.z - 0.0007;
  var s = textureSampleCompareLevel(shT, shS, uv + vec2f(-tx, -tx), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(tx, -tx), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(-tx, tx), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(tx, tx), z);
  return smoothstep(0.3, 0.7, s * 0.25);
}
struct FO { @location(0) c: vec4f, @location(1) n: vec4f };
@fragment fn fs(i: VO) -> FO {
  let id = floor(i.m + 0.001); let V = normalize(u.cam.xyz - i.wp);
  var N = normalize(i.n);
  if ((id == 1.0 || id == 10.0) && dot(N, V) < 0.0) { N = -N; }
  var o: FO; o.n = vec4f(N, id);
  if (id == 2.0) { o.c = vec4f(i.c, 1.0); return o; }
  let L = u.sun.xyz; let ndl = dot(N, L); let t = u.cam.w;
  var lit = min(smoothstep(0.0, 0.05, ndl), shadow(i.wp, N));
  let sat = max(i.c.r, max(i.c.g, i.c.b)) - min(i.c.r, min(i.c.g, i.c.b));
  var litC = i.c; var shC = i.c * mix(vec3f(0.46, 0.46, 0.7), vec3f(0.66, 0.5, 0.52), smoothstep(0.2, 0.5, sat));
  var rimC = vec3f(1.0, 0.85, 0.7) * 0.18; var rimT = 0.72; var spec = 0.0;
  if (id == 3.0) {
    let g = smoothstep(0.52, 0.54, vnoise(i.wp.xz * 0.05) * 0.7 + vnoise(i.wp.xz * 0.19) * 0.3);
    litC = mix(i.c, vec3f(0.46, 0.62, 0.5), g);
    let crack = 1.0 - smoothstep(0.015, 0.04, abs(vnoise(i.wp.xz * 0.35) - 0.5));
    litC = mix(litC, litC * 0.6, crack * (1.0 - g) * (1.0 - smoothstep(60.0, 160.0, length(u.cam.xyz - i.wp))));
    shC = litC * vec3f(0.5, 0.5, 0.72);
  } else if (id == 4.0 || id == 7.0) {
    let side = 1.0 - smoothstep(0.72, 0.9, abs(N.y));
    let ph = i.wp.y * 0.11 + vnoise(i.wp.xz * 0.04) * 1.6;
    let band = step(0.62, fract(ph));
    let ln = 1.0 - smoothstep(0.0, 0.035, abs(fract(ph) - 0.62));
    litC = mix(i.c, i.c * vec3f(0.84, 0.8, 0.88), band * side);
    litC = mix(litC, litC * 0.62, ln * side * 0.8 * (1.0 - smoothstep(80.0, 240.0, length(u.cam.xyz - i.wp))));
    shC = litC * vec3f(0.44, 0.42, 0.66);
    if (N.y < -0.5 && i.wp.y > WL) { // musgo do "chão" invertido: manchas em dois tons
      let g = smoothstep(0.5, 0.53, vnoise(i.wp.xz * 0.09) * 0.7 + vnoise(i.wp.xz * 0.31) * 0.3);
      let g2 = step(0.6, vnoise(i.wp.xz * 0.045 + vec2f(7.0, 3.0)));
      litC = mix(mix(litC, litC * vec3f(0.78, 0.92, 0.86), g), litC * vec3f(1.12, 1.08, 0.9), g2 * (1.0 - g)); shC = litC * vec3f(0.44, 0.46, 0.66);
    }
  } else if (id == 5.0) {
    var uv: vec2f;
    if (abs(N.y) > 0.7) { uv = i.wp.xz; } else { let tg = normalize(vec2f(-N.z, N.x)); uv = vec2f(dot(i.wp.xz, tg), i.wp.y); }
    let row = floor(uv.y / 0.75); let bx = (uv.x + row * 0.6) / 1.4;
    let fu = fract(bx); let fv = fract(uv.y / 0.75);
    let mortar = max(1.0 - smoothstep(0.03, 0.07, min(fu, 1.0 - fu) * 1.4), 1.0 - smoothstep(0.04, 0.1, min(fv, 1.0 - fv)));
    litC = i.c * (0.86 + 0.22 * hash2(vec2f(floor(bx), row)));
    litC = mix(litC, i.c * 0.5, mortar * (1.0 - smoothstep(50.0, 130.0, length(u.cam.xyz - i.wp))));
    shC = litC * vec3f(0.48, 0.48, 0.68);
  } else if (id == 6.0) {
    spec = 1.0; rimC = vec3f(1.0, 0.95, 0.85) * 0.3; rimT = 0.62; shC = i.c * vec3f(0.4, 0.42, 0.62);
  } else if (id == 8.0) {
    let q = vec2f((i.wp.x + i.wp.z) * 0.75, i.wp.y * 0.03 - t * 0.9); // listras verticais de velocidade
    let fm = smoothstep(0.56, 0.6, vnoise(q) * 0.65 + vnoise(q * vec2f(2.3, 3.1)) * 0.35);
    litC = mix(vec3f(0.32, 0.72, 0.86), vec3f(0.94, 0.98, 1.0), fm);
    shC = mix(vec3f(0.24, 0.54, 0.74), vec3f(0.76, 0.87, 0.96), fm);
    lit = max(lit, 0.0); rimC = vec3f(0.8, 0.95, 1.0) * 0.4; rimT = 0.6;
  } else if (id == 9.0) {
    let rp = fract(i.wp.x * 0.35 + vnoise(i.wp.xz * 0.08) * 2.0);
    litC = i.c * (1.0 - 0.1 * step(0.7, rp)); shC = litC * vec3f(0.46, 0.52, 0.72);
  } else if (id == 10.0) {
    litC = mix(i.c, vec3f(0.95, 0.93, 0.86), smoothstep(-0.15, -0.55, N.y));
    shC = litC * vec3f(0.5, 0.55, 0.78); rimC = vec3f(0.7, 0.95, 1.0) * 0.35;
  } else if (id == 1.0) {
    shC = i.c * vec3f(0.42, 0.5, 0.72); rimC = vec3f(1.0, 0.95, 0.8) * 0.2;
  }
  var c = mix(shC, litC, lit);
  if (i.wp.y > WL && id != 2.0) { let bo = smoothstep(-0.38, -0.46, N.y) * 0.62; c = mix(c, litC * vec3f(1.0, 0.9, 0.84), bo * (1.0 - lit)); }
  if (spec > 0.0) { let h = normalize(L + V); c += vec3f(1.0, 0.96, 0.88) * step(0.96, dot(N, h)) * lit * 0.55; }
  let rim = smoothstep(rimT, rimT + 0.04, 1.0 - max(dot(N, V), 0.0));
  c += rimC * rim * (0.3 + 0.7 * lit);
  if (i.wp.y < WL) { // debaixo d'água: azul com profundidade + cáusticas dançando
    let dep = WL - i.wp.y;
    c *= mix(vec3f(0.82, 0.96, 1.0), vec3f(0.55, 0.78, 0.95), smoothstep(0.0, 80.0, dep));
    let q = i.wp.xz * 0.16 + vec2f(t * 0.25, t * 0.18);
    let ca = abs(sin(q.x + sin(q.y * 1.3 + t * 0.7)) * sin(q.y * 0.9 + sin(q.x * 1.2 - t * 0.5)));
    c += vec3f(0.3, 0.62, 0.68) * smoothstep(0.86, 0.9, ca) * (0.3 + 0.7 * lit) * max(N.y, 0.15) * (1.0 - smoothstep(30.0, 110.0, dep));
  }
  o.c = vec4f(c, 1.0); return o;
}
`;

const COMP = COMMON + /* wgsl */ `
@group(0) @binding(1) var colT: texture_2d<f32>;
@group(0) @binding(2) var nrmT: texture_2d<f32>;
@group(0) @binding(3) var depT: texture_depth_2d;
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
fn ld(p: vec2i) -> f32 { return textureLoad(depT, clamp(p, vec2i(0), vec2i(textureDimensions(depT)) - 1), 0); }
fn ln(p: vec2i) -> vec4f { return textureLoad(nrmT, clamp(p, vec2i(0), vec2i(textureDimensions(nrmT)) - 1), 0); }
fn linZ(d: f32) -> f32 { let n = u.prm.x; let f = u.prm.y; return n * f / (f - d * (f - n)); }
fn sky(d: vec3f) -> vec3f {
  let t = smoothstep(-0.02, 0.6, d.y);
  var c = mix(fogCol(d), vec3f(0.24, 0.38, 0.66), t);
  let s = max(dot(d, u.sun.xyz), 0.0);
  c += vec3f(1.0, 0.82, 0.6) * pow(s, 24.0) * 0.35;
  c = mix(c, vec3f(1.0, 0.97, 0.9), smoothstep(0.9992, 0.9995, s));
  let pr = d.xz / max(d.y + 0.1, 0.04);
  let cl = vnoise(pr * 1.1 + vec2f(u.cam.w * 0.01, 0.0)) * 0.6 + vnoise(pr * 2.7) * 0.4;
  let cm = smoothstep(0.6, 0.62, cl) * smoothstep(0.02, 0.12, d.y) * (1.0 - smoothstep(0.35, 0.6, d.y));
  let lit = smoothstep(0.5, 0.52, vnoise(pr * 1.1 + vec2f(0.4, 0.3)));
  return mix(c, mix(vec3f(0.84, 0.78, 0.9), vec3f(1.0, 0.94, 0.88), lit), cm * 0.85);
}
@fragment fn fsComp(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let p = vec2i(fp.xy);
  let d = ld(p);
  let ndc = vec2f(fp.x * u.scr.z * 2.0 - 1.0, 1.0 - fp.y * u.scr.w * 2.0);
  let h4 = u.ivp * vec4f(ndc, d, 1.0);
  let wp = h4.xyz / h4.w; let ro = u.cam.xyz; let dir = normalize(wp - ro);
  let uwCam = ro.y < WL;
  var c: vec3f;
  if (d >= 1.0) {
    if (uwCam) { c = uwCol(dir); } else { c = sky(dir); }
  } else {
    c = textureLoad(colT, p, 0).rgb;
    let n0 = ln(p);
    let k = i32(max(1.0, round(u.scr.y / 1000.0)));
    var o = array<vec2i, 4>(vec2i(k, 0), vec2i(-k, 0), vec2i(0, k), vec2i(0, -k));
    var iz: array<f32, 4>;
    let z0 = 1.0 / linZ(d);
    var ne = 0.0; var me = 0.0;
    for (var j = 0; j < 4; j++) {
      iz[j] = 1.0 / linZ(ld(p + o[j]));
      let nn = ln(p + o[j]);
      ne = max(ne, 1.0 - dot(n0.xyz, nn.xyz));
      me = max(me, select(0.0, 1.0, abs(nn.w - n0.w) > 0.5));
    }
    let lap = (abs(iz[0] + iz[1] - 2.0 * z0) + abs(iz[2] + iz[3] - 2.0 * z0)) / z0;
    var e = max(smoothstep(0.035, 0.09, lap), smoothstep(0.32, 0.55, ne));
    e = max(e, me * 0.85);
    if (abs(n0.w - 2.0) < 0.5) { e *= 0.3; }
    if (abs(n0.w - 8.0) < 0.5) { e *= 0.6; }
    let dist = length(wp - ro);
    e *= mix(1.0, 0.7, smoothstep(140.0, 500.0, dist));
    var fa = 0.0;
    if (uwCam) { fa = uwF(dist); } else { fa = fogA(dist, dir); }
    e *= 1.0 - smoothstep(0.6, 0.9, fa);
    let ink = c * vec3f(0.2, 0.18, 0.28) + vec3f(0.025, 0.02, 0.04);
    c = mix(c, ink, e);
    if (uwCam) { c = mix(c, uwCol(dir), fa); }
    else {
      if (wp.y < WL) { let lw = min(dist, (WL - wp.y) / max(-dir.y, 0.03)); c = mix(c, vec3f(0.05, 0.3, 0.38), 1.0 - exp(-lw * 0.022)); }
      c = mix(c, fogCol(dir), fa);
    }
  }
  let l = dot(c, vec3f(0.299, 0.587, 0.114));
  c = mix(vec3f(l), c, 1.1);
  let uv = fp.xy * u.scr.zw;
  c *= 1.0 - 0.3 * pow(length((uv - 0.5) * vec2f(1.0, 0.9)) * 1.35, 2.6);
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

const FX = COMMON + /* wgsl */ `
struct GO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec4f, @location(2) @interpolate(flat) kind: f32, @location(3) wp: vec3f };
fn corner(vi: u32) -> vec2f { var q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1)); return q[vi]; }
fn rightV() -> vec3f { return vec3f(u.view[0][0], u.view[1][0], u.view[2][0]); }
fn upV() -> vec3f { return vec3f(u.view[0][1], u.view[1][1], u.view[2][1]); }
@vertex fn vsGlow(@builtin(vertex_index) vi: u32, @location(0) ps: vec4f, @location(1) col: vec4f) -> GO {
  let c = corner(vi);
  let toCam = normalize(u.cam.xyz - ps.xyz);
  let wp = ps.xyz + toCam * ps.w * 0.4 + (rightV() * c.x + upV() * c.y) * ps.w;
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0); o.uv = c; o.wp = wp;
  let d = length(ps.xyz - u.cam.xyz);
  var a = col.a * (1.0 - smoothstep(80.0, 420.0, d));
  if ((ps.y < WL) != (u.cam.y < WL)) { a *= 0.35; }
  o.col = vec4f(col.rgb * a, 1.0); o.kind = 0.0; return o;
}
@fragment fn fsGlow(i: GO) -> @location(0) vec4f {
  let r = length(i.uv); let g = pow(max(1.0 - r, 0.0), 2.4);
  return vec4f(i.col.rgb * g, 0.0);
}
// partículas: poeira e seixos subindo (gravidade invertida); debaixo d'água viram bolhas
@vertex fn vsMote(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> GO {
  let f = f32(ii);
  let h = vec3f(fract(sin(f * 12.9898) * 43758.5453), fract(sin(f * 78.233) * 12543.123), fract(sin(f * 39.425) * 24634.633));
  let uw = u.cam.y < WL;
  let box = vec3f(90.0, 60.0, 90.0);
  let t = u.cam.w;
  var p = h * box;
  p.y += t * select(0.7 + h.x * 1.1, 2.5 + h.x * 2.5, uw);
  p.x += sin(t * 0.4 + f) * 1.4 + t * 0.3;
  p.z += cos(t * 0.33 + f * 1.3) * 1.4;
  let rel = p - u.cam.xyz + box * 0.5;
  let wpos = u.cam.xyz + rel - box * floor(rel / box) - box * 0.5;
  var c = corner(vi);
  var kind = 0.0; var size = 0.03 + h.z * 0.035; var col = vec4f(1.0, 0.95, 0.86, 0.4);
  if (uw) { kind = 2.0; size = 0.05 + h.z * 0.13; col = vec4f(0.8, 0.96, 1.0, 0.75); }
  else if (false) {
    kind = 1.0; size = 0.08 + h.z * 0.12; col = vec4f(0.42, 0.32, 0.3, 1.0);
    let a = t * (0.6 + h.x) + f; c = vec2f(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a));
  }
  let wp = wpos + (rightV() * c.x + upV() * c.y) * size;
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0); o.uv = corner(vi); o.wp = wp;
  let d = length(wpos - u.cam.xyz);
  col.a *= smoothstep(4.0, 8.0, d) * (1.0 - smoothstep(26.0, 42.0, d));
  if ((wpos.y < WL) != uw) { col.a = 0.0; }
  o.col = col; o.kind = kind; return o;
}
@fragment fn fsMote(i: GO) -> @location(0) vec4f {
  let r = length(i.uv);
  if (i.kind > 1.5) { // bolha: anel com brilho
    let ring = smoothstep(0.62, 0.74, r) * (1.0 - smoothstep(0.9, 1.0, r));
    let hl = 1.0 - smoothstep(0.0, 0.25, length(i.uv - vec2f(-0.35, 0.35)));
    let a = max(ring, hl) * i.col.a; if (a < 0.01) { discard; }
    return vec4f(i.col.rgb * a, a);
  }
  if (i.kind > 0.5) { // seixo: losango escuro com aresta clara
    let m = abs(i.uv.x) + abs(i.uv.y); if (m > 1.0) { discard; }
    var cc = i.col.rgb; if (i.uv.y > 0.25) { cc = cc * 1.6; }
    return vec4f(cc * i.col.a, i.col.a);
  }
  let a = smoothstep(1.0, 0.8, r) * i.col.a; if (a < 0.01) { discard; }
  return vec4f(i.col.rgb * a, a);
}
// fumaça das chaminés: cai em direção ao chão (gravidade invertida), cresce e some em degraus
@vertex fn vsSmoke(@builtin(vertex_index) vi: u32, @location(0) e: vec4f) -> GO {
  let k = floor(e.w); let sd = fract(e.w); let t = u.cam.w;
  let life = fract(t * 0.09 + k / 10.0 + sd * 7.0 + fract(k * 0.618) * 0.05);
  let ctr = e.xyz + vec3f(life * life * 4.0 + sin(life * 5.0 + k * 2.1) * 0.5 * life, -life * 7.0, cos(life * 4.0 + k * 1.7) * 0.5 * life);
  let c = corner(vi); let far = smoothstep(60.0, 260.0, length(ctr - u.cam.xyz)); let size = (0.55 + life * 2.4) * (1.0 + far * 0.9);
  let wp = ctr + (rightV() * c.x + upV() * c.y) * size;
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0); o.uv = c; o.wp = ctr;
  o.col = vec4f(1.0, 1.0, 1.0, 0.55 * (1.0 - far * 0.45) * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.35, 0.95, life))); o.kind = life; return o;
}
@fragment fn fsSmoke(i: GO) -> @location(0) vec4f {
  let r = length(i.uv) + (vnoise(i.uv * 2.3 + i.wp.xz * 0.37) - 0.5) * 0.45; if (r > 1.0) { discard; }
  let lt = step(-0.1, dot(i.uv, normalize(vec2f(-0.6, 0.8))) + (vnoise(i.uv * 3.0 + i.wp.xy) - 0.5) * 0.3);
  var c = mix(vec3f(0.62, 0.62, 0.74), vec3f(0.95, 0.93, 0.92), lt);
  let dv = i.wp - u.cam.xyz; let dist = length(dv);
  c = mix(c, fogCol(dv / dist), fogA(dist, dv / dist));
  var a = i.col.a * (1.0 - smoothstep(0.85, 1.0, r)) * smoothstep(22.0, 55.0, dist);
  a = floor(a * 4.0 + 0.5) / 4.0;
  if (a < 0.01) { discard; }
  return vec4f(c * a, a);
}
// superfície da água da ravina
@vertex fn vsWater(@builtin(vertex_index) vi: u32) -> GO {
  let c = corner(vi); let wp = vec3f(c.x * 1200.0, WL, c.y * 300.0);
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0); o.uv = c; o.wp = wp; o.col = vec4f(0.0); o.kind = 0.0; return o;
}
@fragment fn fsWater(i: GO) -> @location(0) vec4f {
  let ro = u.cam.xyz; let dv = i.wp - ro; let dist = length(dv); let dir = dv / dist; let t = u.cam.w;
  let rp = vnoise(i.wp.xz * 0.08 + vec2f(t * 0.3, t * 0.17)) + vnoise(i.wp.xz * 0.21 - vec2f(t * 0.2, 0.0)) * 0.5;
  var col: vec3f; var a: f32;
  if (ro.y >= WL) {
    let fr = pow(1.0 - abs(dir.y), 4.0);
    col = mix(vec3f(0.1, 0.42, 0.48), vec3f(0.72, 0.8, 0.9), fr * 0.85);
    col += vec3f(0.55, 0.8, 0.8) * step(1.02, rp) * 0.35;
    a = 0.3 + 0.6 * fr;
    let fa = fogA(dist, dir); col = mix(col, fogCol(dir), fa); a = mix(a, 1.0, fa);
  } else {
    col = vec3f(0.42, 0.8, 0.86) + vec3f(0.3, 0.3, 0.25) * step(0.98, rp);
    let fa = uwF(dist); col = mix(col, uwCol(dir), fa); a = 0.85;
  }
  return vec4f(col * a, a);
}
`;

function shaderModule(code, label) {
  const m = device.createShaderModule({ code, label });
  m.getCompilationInfo().then((info) => { for (const msg of info.messages) if (msg.type === 'error') { const s = `${label}:${msg.lineNum}:${msg.linePos} ${msg.message}`; console.error(s); if (CAPTURE) post('error.txt', s); } });
  return m;
}
const mScene = shaderModule(SCENE, 'scene'), mComp = shaderModule(COMP, 'comp'), mFx = shaderModule(FX, 'fx');
const mkBuf = (data, usage) => { const b = device.createBuffer({ size: Math.max(64, data.byteLength), usage: usage | GPUBufferUsage.COPY_DST }); device.queue.writeBuffer(b, 0, data); return b; };
const vbuf = mkBuf(new Float32Array(V), GPUBufferUsage.VERTEX), ibuf = mkBuf(new Uint32Array(I), GPUBufferUsage.INDEX);
const gbuf = mkBuf(new Float32Array(GLOW), GPUBufferUsage.VERTEX), fbuf = mkBuf(new Float32Array(FISH), GPUBufferUsage.VERTEX), NFISH = FISH.length / 12;
const sbuf = mkBuf(new Float32Array(SMOKE), GPUBufferUsage.VERTEX), NSMOKE = SMOKE.length / 4;
const fidx = mkBuf(new Uint16Array([0, 1, 3, 0, 3, 2, 0, 2, 4, 0, 4, 1, 5, 3, 1, 5, 2, 3, 5, 4, 2, 5, 1, 4, 5, 6, 7, 1, 8, 5]), GPUBufferUsage.INDEX);
const ubuf = device.createBuffer({ size: 320, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

const VL = [{ arrayStride: 40, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x3' }, { shaderLocation: 3, offset: 36, format: 'float32' }] }];
const SH = 2048;
const shadowTex = device.createTexture({ size: [SH, SH], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
const GB = [{ format: 'rgba8unorm' }, { format: 'rgba16float' }], DEP = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' };
const pShadow = device.createRenderPipeline({ layout: 'auto', vertex: { module: mScene, entryPoint: 'vsShadow', buffers: VL }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 3, depthBiasSlopeScale: 2.5 } });
const pScene = device.createRenderPipeline({ layout: 'auto', vertex: { module: mScene, entryPoint: 'vs', buffers: VL }, fragment: { module: mScene, entryPoint: 'fs', targets: GB }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: DEP });
const pFish = device.createRenderPipeline({
  layout: 'auto', vertex: { module: mScene, entryPoint: 'vsFish', buffers: [{ arrayStride: 48, stepMode: 'instance', attributes: [0, 1, 2].map((k) => ({ shaderLocation: k, offset: k * 16, format: 'float32x4' })) }] },
  fragment: { module: mScene, entryPoint: 'fs', targets: GB }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: DEP,
});
const pComp = device.createRenderPipeline({ layout: 'auto', vertex: { module: mComp, entryPoint: 'vsFull' }, fragment: { module: mComp, entryPoint: 'fsComp', targets: [{ format: FMT }] }, primitive: { topology: 'triangle-list' } });
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
const PRE = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
const fxDepth = { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' };
const pGlow = device.createRenderPipeline({
  layout: 'auto', vertex: { module: mFx, entryPoint: 'vsGlow', buffers: [{ arrayStride: 32, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }] }] },
  fragment: { module: mFx, entryPoint: 'fsGlow', targets: [{ format: FMT, blend: ADD }] }, primitive: { topology: 'triangle-list' }, depthStencil: fxDepth,
});
const pWater = device.createRenderPipeline({ layout: 'auto', vertex: { module: mFx, entryPoint: 'vsWater' }, fragment: { module: mFx, entryPoint: 'fsWater', targets: [{ format: FMT, blend: PRE }] }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: fxDepth });
const pMote = device.createRenderPipeline({ layout: 'auto', vertex: { module: mFx, entryPoint: 'vsMote' }, fragment: { module: mFx, entryPoint: 'fsMote', targets: [{ format: FMT, blend: PRE }] }, primitive: { topology: 'triangle-list' }, depthStencil: fxDepth });

const pSmoke = device.createRenderPipeline({
  layout: 'auto', vertex: { module: mFx, entryPoint: 'vsSmoke', buffers: [{ arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }] }] },
  fragment: { module: mFx, entryPoint: 'fsSmoke', targets: [{ format: FMT, blend: PRE }] }, primitive: { topology: 'triangle-list' }, depthStencil: fxDepth,
});
const shSampler = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
const ub = { binding: 0, resource: { buffer: ubuf } };
const bgShadow = device.createBindGroup({ layout: pShadow.getBindGroupLayout(0), entries: [ub] });
const sceneEntries = [ub, { binding: 1, resource: shadowTex.createView() }, { binding: 2, resource: shSampler }];
const bgScene = device.createBindGroup({ layout: pScene.getBindGroupLayout(0), entries: sceneEntries });
const bgFish = device.createBindGroup({ layout: pFish.getBindGroupLayout(0), entries: sceneEntries });
const bgGlow = device.createBindGroup({ layout: pGlow.getBindGroupLayout(0), entries: [ub] });
const bgWater = device.createBindGroup({ layout: pWater.getBindGroupLayout(0), entries: [ub] });
const bgSmoke = device.createBindGroup({ layout: pSmoke.getBindGroupLayout(0), entries: [ub] });
const bgMote = device.createBindGroup({ layout: pMote.getBindGroupLayout(0), entries: [ub] });

let RT = null;
function targets(w, h) {
  if (RT && RT.w === w && RT.h === h) return;
  RT?.tex.forEach((t) => t.destroy());
  const mk = (format) => device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  const col = mk('rgba8unorm'), nrm = mk('rgba16float'), dep = mk('depth32float');
  RT = { w, h, tex: [col, nrm, dep], col: col.createView(), nrm: nrm.createView(), dep: dep.createView() };
  RT.bgComp = device.createBindGroup({ layout: pComp.getBindGroupLayout(0), entries: [ub, { binding: 1, resource: RT.col }, { binding: 2, resource: RT.nrm }, { binding: 3, resource: RT.dep }] });
}

// ---------------- câmera ----------------
const SUN = norm([-0.42, 0.78, 0.32]);
const NEAR = 0.5, FAR = 4000;
const view = { eye: [0, 0, 0], target: [0, 0, 0], fov: 60 };
const setView = (p) => { view.eye = [...p.eye]; view.target = [...p.target]; view.fov = p.fov; };
setView(PRESETS[0]);

function frameData(t, w, h) {
  const vw = lookAt(view.eye, view.target, [0, 1, 0]);
  const vp = mul4(perspective((view.fov * Math.PI) / 180, w / h, NEAR, FAR), vw);
  const lc = [0, 60, 20], le = add(lc, scl(SUN, 800));
  const lvp = mul4(ortho(-430, 430, -430, 430, 80, 1700), lookAt(le, lc, [0, 1, 0]));
  const U = new Float32Array(80);
  U.set(vp, 0); U.set(inv4(vp), 16); U.set(lvp, 32); U.set(vw, 48);
  U.set([...view.eye, t], 64); U.set([...SUN, 0], 68); U.set([w, h, 1 / w, 1 / h], 72); U.set([NEAR, FAR, 0, 0], 76);
  device.queue.writeBuffer(ubuf, 0, U);
}
function render(t, doShadow = true) {
  const w = canvas.width, h = canvas.height;
  targets(w, h); frameData(t, w, h);
  const enc = device.createCommandEncoder();
  let p;
  if (doShadow) {
    p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadowTex.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    p.setPipeline(pShadow); p.setBindGroup(0, bgShadow); p.setVertexBuffer(0, vbuf); p.setIndexBuffer(ibuf, 'uint32'); p.drawIndexed(WORLD_COUNT); p.end();
  }
  p = enc.beginRenderPass({
    colorAttachments: [{ view: RT.col, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }, { view: RT.nrm, clearValue: [0, 0, 0, -1], loadOp: 'clear', storeOp: 'store' }],
    depthStencilAttachment: { view: RT.dep, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
  });
  p.setPipeline(pScene); p.setBindGroup(0, bgScene); p.setVertexBuffer(0, vbuf); p.setIndexBuffer(ibuf, 'uint32'); p.drawIndexed(I.length);
  p.setPipeline(pFish); p.setBindGroup(0, bgFish); p.setVertexBuffer(0, fbuf); p.setIndexBuffer(fidx, 'uint16'); p.drawIndexed(30, NFISH); p.end();
  const out = ctx.getCurrentTexture().createView();
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
  p.setPipeline(pComp); p.setBindGroup(0, RT.bgComp); p.draw(3); p.end();
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' } });
  p.setPipeline(pGlow); p.setBindGroup(0, bgGlow); p.setVertexBuffer(0, gbuf); p.draw(6, GLOW.length / 8);
  p.setPipeline(pWater); p.setBindGroup(0, bgWater); p.draw(6);
  p.setPipeline(pSmoke); p.setBindGroup(0, bgSmoke); p.setVertexBuffer(0, sbuf); p.draw(6, NSMOKE);
  p.setPipeline(pMote); p.setBindGroup(0, bgMote); p.draw(6, 4500); p.end();
  device.queue.submit([enc.finish()]);
}

const orbitView = (i, N) => setView(orbitPose(i, N));

// ---------------- captura (prints + órbita 360) ----------------
if (CAPTURE) {
  const W = +(Q.get('w') || 1600), H = +(Q.get('h') || 900);
  canvas.width = W; canvas.height = H; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  document.getElementById('hud').style.display = 'none';
  await device.queue.onSubmittedWorkDone();
  if (CAPTURE === 'shots') for (let k = 0; k < PRESETS.length; k++) { setView(PRESETS[k]); render(10 + k * 2.5); await post(`shot_${k + 1}.png`, canvas.toDataURL('image/png')); }
  if (CAPTURE === 'orbit') { const N = +(Q.get('n') || 72); for (let i = 0; i < N; i++) { orbitView(i, N); render(20 + i * 0.3); await post(`orbit_${String(i).padStart(3, '0')}.jpg`, canvas.toDataURL('image/jpeg', 0.9)); } }
  if (CAPTURE === 'bench') {
    setView(PRESETS[0]); render(0); await device.queue.onSubmittedWorkDone();
    const res = [];
    for (const k of [0, 2, 3, 4]) { setView(PRESETS[k]); const t0 = performance.now(); for (let i = 0; i < 40; i++) { render(i * 0.016); await device.queue.onSubmittedWorkDone(); } res.push(((performance.now() - t0) / 40).toFixed(2)); }
    await post('bench.txt', `${adapter.info?.vendor} ${adapter.info?.architecture} ms/frame(1600x900): ${res.join(' ')}`);
  }
  await post('done.txt', `ok verts=${V.length / 10} tris=${I.length / 3} ilhas=${HEROES.length} rochas=${NROCK} peixes=${NFISH} glows=${GLOW.length / 8}`);
} else {
  // ---------------- interação ----------------
  let tour = true, tourK = 0, tourT0 = 0, anim = null;
  // ?cine: só o passeio de câmera, sem HUD (usado pela contagem em /elysium/). ?k=N escolhe a primeira tomada.
  const CINE = Q.has('cine'); if (CINE) { document.getElementById('hud').style.display = 'none'; tourK = (+Q.get('k') || 0) % PRESETS.length; }
  const ease = (x) => x * x * (3 - 2 * x);
  const goTo = (k, now) => { anim = { from: { eye: [...view.eye], target: [...view.target], fov: view.fov }, to: PRESETS[k], t0: now, dur: CINE ? 4.5 : 2.4 }; };
  const keys = new Set();
  let drag = null;
  const stopTour = () => { tour = false; anim = null; };
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); stopTour(); });
  canvas.addEventListener('pointerup', () => (drag = null));
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.x) * 0.005, dy = (e.clientY - drag.y) * 0.005; drag = { x: e.clientX, y: e.clientY };
    const o = sub(view.eye, view.target), r = len(o); let yaw = Math.atan2(o[0], o[2]), pit = Math.asin(clamp(o[1] / r, -1, 1));
    yaw -= dx; pit = clamp(pit + dy, -1.45, 1.45);
    view.eye = add(view.target, [Math.sin(yaw) * Math.cos(pit) * r, Math.sin(pit) * r, Math.cos(yaw) * Math.cos(pit) * r]);
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); stopTour(); const o = sub(view.eye, view.target), r = clamp(len(o) * Math.exp(e.deltaY * 0.001), 4, 420); view.eye = add(view.target, scl(norm(o), r)); }, { passive: false });
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '6') { tour = false; goTo(+k - 1, performance.now() / 1000); return; }
    if (k === 't') { tour = !tour; tourT0 = 0; return; }
    if (k === 'h') { const hd = document.getElementById('hud'); hd.style.display = hd.style.display === 'none' ? '' : 'none'; return; }
    keys.add(k); if ('wasdqe'.includes(k)) stopTour();
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  const resize = () => { const d = Math.min(devicePixelRatio || 1, 1.5); canvas.width = Math.round(canvas.clientWidth * d); canvas.height = Math.round(canvas.clientHeight * d); };
  addEventListener('resize', resize); resize();
  const fpsEl = document.getElementById('fps'); let last = performance.now() / 1000, fN = 0, fT = 0, frameN = 0;
  const loop = () => {
    const now = performance.now() / 1000, dt = Math.min(now - last, 0.1); last = now;
    if (tour) {
      if (!tourT0 || now - tourT0 > (CINE ? 8 : 9)) { tourT0 = now; goTo(tourK, now); tourK = (tourK + 1) % PRESETS.length; }
      else if (!anim) { const o = sub(view.eye, view.target), a = dt * 0.03, c = Math.cos(a), s = Math.sin(a); view.eye = add(view.target, [o[0] * c - o[2] * s, o[1], o[0] * s + o[2] * c]); }
    }
    if (anim) {
      const k = ease(clamp((now - anim.t0) / anim.dur, 0, 1));
      view.eye = lerp(anim.from.eye, anim.to.eye, k); view.target = lerp(anim.from.target, anim.to.target, k); view.fov = anim.from.fov + (anim.to.fov - anim.from.fov) * k;
      if (k >= 1) anim = null;
    }
    if (keys.size) {
      const f = norm(sub(view.target, view.eye)), r = norm([-f[2], 0, f[0]]), sp = 40 * dt * (keys.has('shift') ? 3 : 1);
      let m = [0, 0, 0];
      if (keys.has('w')) m = add(m, f); if (keys.has('s')) m = sub(m, f); if (keys.has('d')) m = add(m, r); if (keys.has('a')) m = sub(m, r);
      if (keys.has('e')) m[1] += 1; if (keys.has('q')) m[1] -= 1;
      m = scl(m, sp); view.eye = add(view.eye, m); view.target = add(view.target, m);
    }
    // limites do mapa
    const hr = Math.hypot(view.eye[0], view.eye[2]);
    if (hr > 650) { const k = 650 / hr, d = [view.eye[0] * (k - 1), 0, view.eye[2] * (k - 1)]; view.eye = add(view.eye, d); view.target = add(view.target, d); }
    const inRav = Math.abs(view.eye[2]) < 85, gmin = inRav ? floorY(view.eye[0], view.eye[2]) + 2 : groundH(view.eye[0], view.eye[2]) + 1.5;
    if (view.eye[1] < gmin) view.eye[1] = gmin; if (view.eye[1] > 600) view.eye[1] = 600;
    render(now, (frameN++ & 1) === 0); // sombra a cada 2 quadros
    if (CINE && frameN === 3) parent.postMessage('mapa-pronto', location.origin); // shaders prontos: a contagem pode mostrar
    fN++; fT += dt; if (fT > 0.5) { fpsEl.textContent = `${Math.round(fN / fT)} fps`; fN = 0; fT = 0; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
