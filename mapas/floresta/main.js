// Floresta Áurea — cenário cel-shaded em WebGPU puro (sem engines, sem bibliotecas).
const Q = new URLSearchParams(location.search);
const CAPTURE = Q.get('capture'); // 'shots' | 'orbit' | 'all'
const canvas = document.getElementById('c');
const post = (name, body) => fetch('/save?name=' + name, { method: 'POST', body });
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
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const sstep = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t); };
const TAU = Math.PI * 2;
function rng(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261124);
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

// ---------------- geometry ----------------
// vertex: pos3 nrm3 col3 mat1. mat = id + sway weight (fração).
const PLAIN = 0, LEAF = 1, EMIT = 2, GROUND = 3, ROCK = 4, BARK = 5, DECK = 6;
const V = [], I = [], GLOW = [], LEAVES = [];
const vert = (p, n, c, m) => { V.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], m); return V.length / 10 - 1; };
const colAt = (col, p, t) => (typeof col === 'function' ? col(p, t) : col);
const glow = (p, size, c, k = 1) => GLOW.push(p[0], p[1], p[2], size, c[0], c[1], c[2], k);

function tube(pts, rad, sides, col, mat, caps = true) {
  const n = pts.length, base = V.length / 10, fr = [];
  let N = null;
  for (let k = 0; k < n; k++) {
    const t = norm(sub(pts[Math.min(k + 1, n - 1)], pts[Math.max(k - 1, 0)]));
    if (!N) { const a = Math.abs(t[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0]; N = norm(cross(a, t)); } else N = norm(sub(N, scl(t, dot(N, t))));
    const B = cross(t, N);
    fr.push([t, N, B]);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * TAU, d = add(scl(N, Math.cos(a)), scl(B, Math.sin(a))), p = add(pts[k], scl(d, rad[k]));
      vert(p, d, colAt(col, p, k / (n - 1)), mat);
    }
  }
  for (let k = 0; k < n - 1; k++) for (let s = 0; s < sides; s++) { const a = base + k * (sides + 1) + s, b = a + sides + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  if (caps) for (const k of [0, n - 1]) {
    const [t, Nn, B] = fr[k], nn = scl(t, k ? 1 : -1), c0 = V.length / 10, cc = colAt(col, pts[k], k ? 1 : 0);
    vert(pts[k], nn, cc, mat);
    for (let s = 0; s <= sides; s++) { const a = (s / sides) * TAU; vert(add(pts[k], scl(add(scl(Nn, Math.cos(a)), scl(B, Math.sin(a))), rad[k])), nn, cc, mat); }
    for (let s = 0; s < sides; s++) I.push(c0, c0 + 1 + s, c0 + 2 + s);
  }
  return base;
}
const cyl = (a, b, r, sides, col, mat = PLAIN) => tube([a, b], [r, r], sides, col, mat, true);

function box(c, ax, ay, az, col, mat = PLAIN) {
  const A = [ax, ay, az];
  for (let i = 0; i < 3; i++) for (const sg of [1, -1]) {
    const n = scl(A[i], sg), u = A[(i + 1) % 3], w = A[(i + 2) % 3], nn = norm(n), b = V.length / 10;
    for (const [su, sw] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) vert(add(add(add(c, n), scl(u, su)), scl(w, sw)), nn, col, mat);
    I.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
}
const boxA = (c, hx, hy, hz, col, mat) => box(c, [hx, 0, 0], [0, hy, 0], [0, 0, hz], col, mat);

function cone(base, rad, hgt, segs, col, mat = PLAIN) {
  const apex = add(base, [0, hgt, 0]), b = V.length / 10, sl = Math.hypot(rad, hgt);
  for (let s = 0; s <= segs; s++) {
    const a = (s / segs) * TAU, c = Math.cos(a), sn = Math.sin(a), n = [(c * hgt) / sl, rad / sl, (sn * hgt) / sl];
    vert([base[0] + c * rad, base[1], base[2] + sn * rad], n, col, mat); vert(apex, n, col, mat);
  }
  for (let s = 0; s < segs; s++) { const i = b + s * 2; I.push(i, i + 2, i + 1); }
  const cb = vert(base, [0, -1, 0], col, mat);
  for (let s = 0; s <= segs; s++) { const a = (s / segs) * TAU; vert([base[0] + Math.cos(a) * rad, base[1], base[2] + Math.sin(a) * rad], [0, -1, 0], col, mat); }
  for (let s = 0; s < segs; s++) I.push(cb, cb + 1 + s, cb + 2 + s);
}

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

// nuvem de folhas: esfera deformada; normal misturada com o centro da copa (sombreamento cel em grandes massas)
function blob(c, s, ico, col, mat, amp, nc, nk = 0.4) {
  const base = V.length / 10, sd = c[0] * 0.13 + c[2] * 0.07;
  for (const p of ico.P) {
    const d = 1 + amp * (noise3(p[0] * 1.7 + sd, p[1] * 1.7 + c[1] * 0.1, p[2] * 1.7 - sd) - 0.5) * 2;
    const wp = [c[0] + p[0] * s[0] * d, c[1] + p[1] * s[1] * d, c[2] + p[2] * s[2] * d];
    let n = norm([p[0] / s[0], p[1] / s[1], p[2] / s[2]]);
    if (nc) n = norm(add(scl(n, 1 - nk), scl(norm(sub(wp, nc)), nk)));
    vert(wp, n, colAt(col, wp), mat);
  }
  for (const f of ico.F) I.push(base + f[0], base + f[1], base + f[2]);
}
// folhas individuais espalhadas na superfície da massa (instanciadas: 16 floats cada)
// ponytail: quantidade fixa por massa e LOD por distância ao centro; sem culling por frustum
function leaves(c, s, amp, col, sway, nc, count, len) {
  const sd = c[0] * 0.13 + c[2] * 0.07;
  for (let k = 0; k < count; k++) {
    const u = norm([R() * 2 - 1, R() * 2 - 1.2, R() * 2 - 1]);
    const d = (1 + amp * (noise3(u[0] * 1.7 + sd, u[1] * 1.7 + c[1] * 0.1, u[2] * 1.7 - sd) - 0.5) * 2) * (0.93 + R() * 0.07);
    const p = [c[0] + u[0] * s[0] * d, c[1] + u[1] * s[1] * d, c[2] + u[2] * s[2] * d];
    const n = norm(add(scl(norm([u[0] / s[0], u[1] / s[1], u[2] / s[2]]), 0.6), scl(norm(sub(p, nc)), 0.4)));
    let t = cross(n, norm([R() - 0.5, R() - 0.5, R() - 0.5])); if (Math.hypot(...t) < 1e-3) t = cross(n, [1, 0, 0]);
    const ln = len * (0.9 + R() * 0.2), a = scl(norm(add(add(scl(n, 0.28), scl(norm(t), 0.9)), [0, -0.2, 0])), ln);
    let sdv = cross(a, n); if (Math.hypot(...sdv) < 1e-4) sdv = cross(a, [0, 1, 0]);
    const side = scl(norm(sdv), ln * (0.36 + R() * 0.06)), cc = colAt(col, p); cc[1] = R();
    LEAVES.push(p[0], p[1], p[2], cc[0], a[0], a[1], a[2], cc[1], side[0], side[1], side[2], sway, n[0], n[1], n[2], R());
  }
}
// rocha facetada (normais por face)
function rock(c, s, col) {
  const sd = c[0] + c[2];
  const P = ICO1.P.map((p) => { const d = 0.8 + 0.45 * noise3(p[0] * 2 + sd, p[1] * 2, p[2] * 2); return [c[0] + p[0] * s[0] * d, c[1] + p[1] * s[1] * d, c[2] + p[2] * s[2] * d]; });
  for (const [a, b, d] of ICO1.F) {
    const n = norm(cross(sub(P[b], P[a]), sub(P[d], P[a]))), o = norm(sub(P[a], c)), nn = dot(n, o) < 0 ? scl(n, -1) : n;
    const i = vert(P[a], nn, col, PLAIN); vert(P[b], nn, col, PLAIN); vert(P[d], nn, col, PLAIN); I.push(i, i + 1, i + 2);
  }
}

// ---------------- mundo ----------------
const groundH = (x, z) => (fbm(x * 0.01, z * 0.01, 3) - 0.45) * 7 + (noise3(x * 0.05, 3.3, z * 0.05) - 0.5) * 1.2;
const trunkR = (r, t) => r * (1 - 0.62 * t) * (1 + 0.75 * Math.exp(-t * 13)) * (1 - 0.6 * sstep(0.85, 1, t));
const WOOD = [0.95, 0.94, 0.9], ROPE = [0.33, 0.27, 0.24], DARK = [0.13, 0.12, 0.15], GOLDC = [0.95, 0.72, 0.26];
const WARM = [1.0, 0.72, 0.32];

const VILLAGE = [
  { x: 0, z: 0, r: 6.4, h: 124, crown: 29, plats: [{ y: 46, R: 15 }, { y: 60, R: 11.5 }], stairs: true },
  { x: -37, z: 15, r: 5.0, h: 106, crown: 24, plats: [{ y: 52, R: 12 }] },
  { x: 33, z: 20, r: 5.1, h: 110, crown: 25, plats: [{ y: 50, R: 12 }] },
  { x: -17, z: -39, r: 5.3, h: 112, crown: 25, plats: [{ y: 53, R: 12 }], ladder: true },
  { x: 31, z: -33, r: 4.9, h: 102, crown: 23, plats: [{ y: 51, R: 11 }] },
  { x: -57, z: -21, r: 4.7, h: 98, crown: 22, plats: [{ y: 48, R: 11 }] },
  { x: 59, z: -6, r: 4.7, h: 101, crown: 22, plats: [{ y: 52, R: 11 }] },
  { x: 6, z: 45, r: 4.9, h: 104, crown: 23, plats: [{ y: 49, R: 11 }], ladder: true },
];
const BRIDGES = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 7], [1, 5], [3, 5], [4, 6], [2, 6], [3, 4], [2, 7]];
const TREES = VILLAGE.map((t) => ({ ...t, village: true }));

// árvores da floresta (Poisson simples); corredor livre em -z para enxergar o rombo da montanha
const keepClear = (x, z) => (Math.abs(x) < 40 && z < -60) || Math.hypot(x, z) < 125 || Math.hypot(x - 10, z - 122) < 26 || Math.hypot(x + 96, z + 8) < 14 || Math.hypot(x - 62, z - 128) < 56;
for (let tries = 0; tries < 6000 && TREES.length < 104; tries++) {
  const a = R() * TAU, d = 120 + Math.sqrt(R()) * 190, x = Math.cos(a) * d, z = Math.sin(a) * d;
  if (keepClear(x, z) || TREES.some((t) => Math.hypot(t.x - x, t.z - z) < (t.village ? 40 : 31))) continue;
  TREES.push({ x, z, r: 3.6 + R() * 1.8, h: 84 + R() * 28, crown: 19 + R() * 6, lean: [(R() - 0.5) * 0.06, (R() - 0.5) * 0.06] });
}
const SMALL = [];
for (let tries = 0; tries < 6000 && SMALL.length < 90; tries++) {
  const a = R() * TAU, d = 20 + Math.sqrt(R()) * 290, x = Math.cos(a) * d, z = Math.sin(a) * d;
  if ((Math.abs(x) < 36 && z < -60 && z > -140) || Math.hypot(x, z) < 78 || Math.hypot(x - 10, z - 122) < 14 || TREES.some((t) => Math.hypot(t.x - x, t.z - z) < t.r * 2.6 + 6) || SMALL.some((t) => Math.hypot(t.x - x, t.z - z) < 12)) continue;
  SMALL.push({ x, z, r: 0.9 + R() * 0.8, h: 14 + R() * 10, crown: 7 + R() * 4, lean: [(R() - 0.5) * 0.2, (R() - 0.5) * 0.2], small: true });
}

function leafColor(C, crown) {
  const a = R() * TAU, dir = norm([Math.cos(a), R() * 2.1 - 1.05, Math.sin(a)]), var0 = R();
  return (p) => {
    const q = sub(p, C);
    const s = dot(q, dir) + (noise3(p[0] * 0.06, p[1] * 0.06, p[2] * 0.06) - 0.5) * crown * 0.55;
    return [s, clamp(var0 * 0.5 + noise3(p[0] * 0.05, p[1] * 0.05 + 7, p[2] * 0.05) * 0.6, 0, 1), 0];
  };
}

function buildTree(T) {
  const { x, z, r, h, crown } = T, gy = groundH(x, z), L = h * 0.8, lean = T.lean || [0, 0], wob = T.village ? 0.25 : 1;
  const pts = [], rad = [], NS = T.small ? 8 : 16;
  for (let k = 0; k <= NS; k++) {
    const t = k / NS;
    pts.push([x + lean[0] * t * L + wob * (noise3(x * 0.1, t * 2.5, z * 0.1) - 0.5) * r * 1.2, gy - 1.5 + t * L, z + lean[1] * t * L + wob * (noise3(z * 0.1, t * 2.5 + 5, x * 0.1) - 0.5) * r * 1.2]);
    rad.push(trunkR(r, t));
  }
  T.pts = pts; T.gy = gy;
  tube(pts, rad, T.small ? 9 : 16, WOOD, BARK, true);
  // raízes
  const nr = T.small ? 3 : 5 + ((R() * 3) | 0);
  for (let i = 0; i < nr; i++) {
    const a = (i / nr) * TAU + R() * 0.6, d = [Math.cos(a), 0, Math.sin(a)], rp = [], rr = [], ln = r * (2.0 + R() * 1.4);
    for (let k = 0; k <= 7; k++) { const t = k / 7, dd = r * 0.5 + t * ln; rp.push([x + d[0] * dd, gy + (1 - t) * (1 - t) * r * 1.5 - 0.5, z + d[2] * dd]); rr.push(r * 0.42 * (1 - t * 0.85)); }
    tube(rp, rr, 7, WOOD, BARK, true);
  }
  // copa
  const C = add(pts[NS], [0, crown * 0.1, 0]), col = leafColor(C, crown), sway = T.small ? 0.35 : 0.5;
  const nc = Math.round((T.small ? 8 : 11) + crown * 0.35);
  const clumps = [{ c: C, s: crown * 0.5 }];
  for (let i = 0; i < nc; i++) {
    const th = (i / nc) * TAU * 2.618 + R() * 0.8, yy = -0.5 + R() * 1.35, rr = Math.sqrt(Math.max(0, 1 - yy * yy));
    const dir = [Math.cos(th) * rr, yy, Math.sin(th) * rr];
    clumps.push({ c: add(C, [dir[0] * crown * 0.74, dir[1] * crown * 0.42, dir[2] * crown * 0.74]), s: crown * (0.27 + R() * 0.13), dir });
  }
  for (const k of clumps) {
    const far = Math.hypot(x, z) > 175, inner = far || T.small ? col : (p) => { const q = col(p); q[2] = -1; return q; };
    blob(k.c, [k.s * 0.92, k.s * 0.72, k.s * 0.92], T.small || far ? ICO1 : ICO2, inner, LEAF + sway, 0.2, C); // ponytail: LOD fixo por distância ao centro
    const len = T.small ? 1.1 : far ? 3.4 : 2.8;
    leaves(k.c, [k.s, k.s * 0.78, k.s], 0.2, col, sway, C, Math.min(Math.round((far || T.small ? 9 : 15) * (k.s / len) ** 2), T.small ? 30 : far ? 46 : 130), len);
    if (k.dir && k.dir[1] < 0.25 && !T.small) { // galho até a massa de folhas
      const t0 = (T.village ? 0.8 : 0.62) + R() * 0.16, S = pts[Math.round(t0 * NS)], E = add(k.c, [0, k.s * 0.1, 0]);
      const M = add(add(lerp(S, E, 0.35), [0, 7, 0]), scl([k.dir[0], 0, k.dir[2]], -3 + R() * 2)), bp = [], br = [], r0 = trunkR(r, t0) * 0.5;
      for (let j = 0; j <= 6; j++) { const t = j / 6; bp.push(add(lerp(lerp(S, M, t), lerp(M, E, t), t), [Math.sin(t * 6 + k.s) * 0.8 * t, 0, Math.cos(t * 5 + k.s) * 0.8 * t])); br.push(r0 * Math.pow(1 - t, 1.2) * 0.95 + 0.12); }
      tube(bp, br, 8, WOOD, BARK, true);
    }
  }
  T.C = C;
}
TREES.forEach(buildTree);
SMALL.forEach(buildTree);

// arbustos, pedras, troncos caídos
for (let i = 0; i < 70; i++) {
  const a = R() * TAU, d = 10 + Math.sqrt(R()) * 230, x = Math.cos(a) * d, z = Math.sin(a) * d;
  if (TREES.some((t) => Math.hypot(t.x - x, t.z - z) < t.r * 3) || Math.hypot(x - 10, z - 112) < 34) continue;
  const gy = groundH(x, z);
  if (R() < 0.55) {
    const C = [x, gy + 1, z], col = leafColor(C, 3);
    for (let k = 0; k < 3; k++) { const s = 1.4 + R() * 1.4; const bc = [x + (R() - 0.5) * 3, gy + s * 0.5, z + (R() - 0.5) * 3]; blob(bc, [s, s * 0.75, s], ICO1, col, LEAF + 0.15, 0.2, C, 0.3); leaves(bc, [s, s * 0.75, s], 0.2, col, 0.15, C, 12, 0.8); }
  } else {
    const s = 1 + R() * 2.5; rock([x, gy + s * 0.2, z], [s * 1.3, s * 0.7, s], [0.6, 0.62, 0.7]);
  }
}
for (let i = 0; i < 6; i++) {
  const a = R() * TAU, d = 30 + R() * 150, x = Math.cos(a) * d, z = Math.sin(a) * d;
  if (TREES.some((t) => Math.hypot(t.x - x, t.z - z) < 16) || (Math.abs(x) < 24 && z < -50)) continue;
  const b = R() * TAU, dl = [Math.cos(b), 0, Math.sin(b)], ln = 10 + R() * 8, rr = 0.9 + R() * 0.6, pts = [], rad = [];
  for (let k = 0; k <= 6; k++) { const p = add([x, 0, z], scl(dl, (k / 6 - 0.5) * ln)); p[1] = groundH(p[0], p[2]) + rr * 0.7; pts.push(p); rad.push(rr * (1 - k * 0.05)); }
  tube(pts, rad, 10, WOOD, BARK, true);
}

// ---------------- vila ----------------
const vt = (i) => VILLAGE[i];
const trunkCenterY = (T) => (y) => { const t = clamp((y - T.gy + 1.5) / (T.h * 0.8), 0, 1), k = t * (T.pts.length - 1), a = Math.floor(k), b = Math.min(a + 1, T.pts.length - 1); return lerp(T.pts[a], T.pts[b], k - a); };
VILLAGE.forEach((T, i) => { Object.assign(T, TREES[i]); T.at = trunkCenterY(T); T.rAt = (y) => trunkR(T.r, clamp((y - T.gy + 1.5) / (T.h * 0.8), 0, 1)); T.open = T.plats.map(() => []); });

function lantern(p, hang = 0) {
  if (hang) tube([add(p, [0, hang, 0]), add(p, [0, 0.35, 0])], [0.03, 0.03], 4, ROPE, PLAIN, false);
  boxA(add(p, [0, 0.42, 0]), 0.3, 0.07, 0.3, DARK);
  boxA(add(p, [0, 0.55, 0]), 0.16, 0.08, 0.16, DARK);
  boxA(p, 0.17, 0.3, 0.17, [1.0, 0.78, 0.4], EMIT);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) boxA(add(p, [a * 0.2, 0, b * 0.2]), 0.045, 0.36, 0.045, DARK);
  boxA(add(p, [0, -0.36, 0]), 0.18, 0.05, 0.18, DARK);
  glow(p, 2.2, WARM, 0.5);
}

function bridge(A, B, bunting) {
  const D = sub(B, A), L = len(D), side = norm([-D[2], 0, D[0]]), sag = L * 0.06;
  const P = (t, s = 0, up = 0, k = 1) => add(add(lerp(A, B, t), scl(side, s)), [0, up - sag * k * 4 * t * (1 - t), 0]);
  const nP = Math.max(4, Math.round(L / 0.62));
  for (let k = 0; k < nP; k++) {
    const t = (k + 0.5) / nP, p = P(t), tg = norm(sub(P(t + 0.01), P(t - 0.01))), up = norm(cross(side, tg)), v = R() * 0.06;
    box(p, scl(tg, 0.25), scl(up, 0.07), scl(side, 1.12 + v * 0.5), [0.93 - v, 0.9 - v, 0.84 - v], PLAIN);
  }
  for (const s of [-1.18, 1.18]) {
    const top = [], low = [];
    for (let k = 0; k <= 20; k++) { const t = k / 20; top.push(P(t, s, 1.2, 0.75)); low.push(P(t, s, 0.02, 1)); }
    tube(top, top.map(() => 0.07), 5, ROPE, PLAIN, false);
    tube(low, low.map(() => 0.05), 4, ROPE, PLAIN, false);
    const nh = Math.max(2, Math.round(L / 2.2));
    for (let k = 1; k < nh; k++) { const t = k / nh; tube([P(t, s, 1.2, 0.75), P(t, s, 0.02, 1)], [0.03, 0.03], 4, ROPE, PLAIN, false); }
    if (bunting && s > 0) {
      const C3 = [GOLDC, [0.62, 0.16, 0.2], [0.16, 0.42, 0.46], [0.95, 0.93, 0.88]], nb = Math.round(L / 1.1);
      for (let k = 1; k < nb; k++) {
        const t = k / nb, a = P(t, 0, 3.1, 1.3), b = P(t + 0.6 / L, 0, 3.1, 1.3), m = add(lerp(a, b, 0.5), [0, -0.75, 0]);
        const n = side, c = C3[k % 4];
        for (const sg of [1, -1]) { const nn = scl(n, sg), off = scl(n, sg * 0.01), i = vert(add(a, off), nn, c, PLAIN); vert(add(b, off), nn, c, PLAIN); vert(add(m, off), nn, c, PLAIN); I.push(i, i + 1, i + 2); }
      }
      const line = []; for (let k = 0; k <= 16; k++) line.push(P(k / 16, 0, 3.1, 1.3));
      tube(line, line.map(() => 0.03), 4, ROPE, PLAIN, false);
    }
  }
  if (L > 14) lantern(add(P(0.5, 0, 1.2, 0.75), [0, -0.2, 0]), 0.01);
}

// pontes: escolhe as plataformas com altura mais próxima
const BR = [];
for (const [a, b] of BRIDGES) {
  const TA = vt(a), TB = vt(b);
  let best = null;
  TA.plats.forEach((pa, ia) => TB.plats.forEach((pb, ib) => { const d = Math.abs(pa.y - pb.y); if (!best || d < best.d) best = { d, ia, ib }; }));
  const pa = TA.plats[best.ia], pb = TB.plats[best.ib];
  const ya = TA.gy + pa.y, yb = TB.gy + pb.y, ca = TA.at(ya), cb = TB.at(yb);
  const dir = norm([cb[0] - ca[0], 0, cb[2] - ca[2]]);
  const A = [ca[0] + dir[0] * (pa.R - 0.4), ya + 0.05, ca[2] + dir[2] * (pa.R - 0.4)];
  const B = [cb[0] - dir[0] * (pb.R - 0.4), yb + 0.05, cb[2] - dir[2] * (pb.R - 0.4)];
  TA.open[best.ia].push(Math.atan2(dir[2], dir[0])); TB.open[best.ib].push(Math.atan2(-dir[2], -dir[0]));
  BR.push({ A, B, a, b });
  bridge(A, B, BR.length % 3 === 1);
}

function deck(cx, cz, y, rIn, rOut, th) {
  const segs = 44;
  const strip = (r0, y0, r1, y1, nf, col, mat) => {
    const b = V.length / 10;
    for (let s = 0; s <= segs; s++) { const a = (s / segs) * TAU, c = Math.cos(a), sn = Math.sin(a), n = nf(c, sn); vert([cx + c * r0, y0, cz + sn * r0], n, col, mat); vert([cx + c * r1, y1, cz + sn * r1], n, col, mat); }
    for (let s = 0; s < segs; s++) { const i = b + s * 2; I.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
  };
  strip(rIn, y, rOut, y, () => [0, 1, 0], [0.94, 0.91, 0.85], DECK);
  strip(rIn, y - th, rOut, y - th, () => [0, -1, 0], [0.8, 0.78, 0.74], PLAIN);
  strip(rOut, y, rOut, y - th, (c, s) => [c, 0, s], [0.78, 0.6, 0.3], PLAIN);
  strip(rIn, y, rIn, y - th, (c, s) => [-c, 0, -s], [0.8, 0.78, 0.74], PLAIN);
}

const angDist = (a, b) => Math.abs(((a - b + Math.PI * 3) % TAU) - Math.PI);

function house(c, f, w, d, h, roof, kind) {
  const up = [0, 1, 0], s = norm(cross(f, up)), wall = [0.95, 0.93, 0.88];
  const at = (x, y, z) => add(add(add(c, scl(s, x)), scl(up, y)), scl(f, z));
  if (kind === 'hut') {
    cyl(c, at(0, h, 0), w * 0.5, 18, wall);
    cone(at(0, h - 0.2, 0), w * 0.66, h * 0.95, 18, roof);
    boxA(at(0, h + h * 0.95 - 0.3, 0), 0.12, 0.6, 0.12, GOLDC);
    box(at(0, 1.1, w * 0.5), scl(s, 0.55), [0, 1.1, 0], scl(f, 0.08), [0.2, 0.14, 0.13]);
    for (const a of [-1, 1]) { const q = at(a * w * 0.42, h * 0.6, w * 0.25); box(q, scl(s, 0.08), [0, 0.38, 0], scl(f, 0.32), [1, 0.8, 0.42], EMIT); glow(q, 1.6, WARM, 0.25); }
    box(at(0, h * 0.62, 0), scl(s, w * 0.51), [0, 0.1, 0], scl(f, w * 0.51), DARK);
    return;
  }
  if (kind === 'shop') {
    box(at(0, h / 2, -d / 2 + 0.2), scl(s, w / 2), [0, h / 2, 0], scl(f, 0.2), wall);
    for (const a of [-1, 1]) box(at(a * (w / 2 - 0.15), h / 2, 0), scl(s, 0.15), [0, h / 2, 0], scl(f, d / 2), wall);
    box(at(0, h + 0.1, 0), scl(s, w / 2 + 0.3), [0, 0.15, 0], scl(f, d / 2 + 0.3), roof);
    box(at(0, 0.5, d / 2 - 0.5), scl(s, w / 2 - 0.4), [0, 0.5, 0], scl(f, 0.4), [0.86, 0.66, 0.3]);
    // toldo listrado
    const n = 7, aw = w / 2 + 0.2;
    for (let i = 0; i < n; i++) {
      const x0 = -aw + ((i + 0.5) / n) * aw * 2, cA = AWN[shopN % 3][i % 2];
      const a = at(x0, h - 0.1, d / 2 + 0.1), b = at(x0, h - 1.0, d / 2 + 2.1), m = lerp(a, b, 0.5), sl = scl(sub(b, a), 0.5);
      box(m, scl(s, aw / n), sl, scl(norm(cross(sl, s)), 0.06), cA);
    }
    // placa
    tube([at(-w / 2 + 0.3, h + 0.9, d / 2 + 0.6), at(-w / 2 + 0.3, h + 0.9, d / 2 + 1.6)], [0.06, 0.06], 5, DARK, PLAIN, true);
    box(at(-w / 2 + 0.3, h + 0.3, d / 2 + 1.3), scl(s, 0.06), [0, 0.45, 0], scl(f, 0.55), GOLDC);
    for (const sg of [-1, 1]) box(at(-w / 2 + 0.3 + sg * 0.08, h + 0.3, d / 2 + 1.3), scl(s, 0.02), [0, 0.28, 0], scl(f, 0.28), AWN[shopN % 3][0]);
    // estandarte vertical
    box(at(w / 2 + 0.05, h * 0.55, d / 2 - 0.9), scl(s, 0.05), [0, h * 0.4, 0], scl(f, 0.4), AWN[shopN % 3][0]);
    box(at(w / 2 + 0.08, h * 0.62, d / 2 - 0.9), scl(s, 0.04), [0, 0.22, 0], scl(f, 0.22), GOLDC);
    // mercadorias
    const GOODS = [[0.95, 0.72, 0.26], [0.75, 0.18, 0.22], [0.35, 0.6, 0.3], [0.5, 0.3, 0.6], [0.95, 0.5, 0.2]];
    for (let i = 0; i < 4; i++) {
      const q = at(-w / 2 + 1 + i * (w - 2) / 3, 1.0, d / 2 - 0.5), gc = GOODS[(i + shopN * 2) % 5];
      boxA(add(q, [0, 0.08, 0]), 0.4, 0.08, 0.32, [0.45, 0.33, 0.27]);
      for (let k = 0; k < 5; k++) { const o = [(k % 3 - 1) * 0.22, 0.27 + (k > 2 ? 0.18 : 0), ((k % 2) - 0.5) * 0.18]; blob(add(q, o), [0.14, 0.14, 0.14], ICO1, gc, PLAIN, 0.1, null); }
    }
    shopN++;
    for (const a of [-1, 1]) { const q = at(a * (w / 2 + 0.9), 0, d / 2 - 0.6); cyl(q, add(q, [0, 1.3, 0]), 0.5, 10, [0.45, 0.33, 0.27]); cyl(add(q, [0, 0.55, 0]), add(q, [0, 0.72, 0]), 0.53, 10, GOLDC); }
    boxA(at(w / 2 + 0.9, 1.75, d / 2 - 0.6), 0.45, 0.45, 0.45, [0.82, 0.74, 0.6]);
    const lq = at(0, h - 0.5, d / 2 - 0.3); lantern(lq, 0.4);
    return;
  }
  // casa com telhado de duas águas
  box(at(0, h / 2, 0), scl(s, w / 2), [0, h / 2, 0], scl(f, d / 2), wall);
  for (const a of [-1, 1]) for (const b of [-1, 1]) box(at(a * w / 2, h / 2, b * d / 2), scl(s, 0.17), [0, h / 2, 0], scl(f, 0.17), DARK);
  box(at(0, h * 0.55, d / 2), scl(s, w / 2), [0, 0.12, 0], scl(f, 0.1), DARK);
  box(at(0, 0.15, 0), scl(s, w / 2 + 0.1), [0, 0.15, 0], scl(f, d / 2 + 0.1), DARK);
  const rh = d * 0.62, ridge = at(0, h + rh, 0);
  for (const b of [-1, 1]) {
    const E = at(0, h - 0.35, b * (d / 2 + 0.75)), m = lerp(E, ridge, 0.5), a = scl(sub(ridge, E), 0.5), nr = norm(cross(a, s));
    box(add(m, scl(nr, b * -0.05)), scl(s, w / 2 + 0.55), a, scl(nr, 0.16), roof);
  }
  box(ridge, scl(s, w / 2 + 0.7), [0, 0.14, 0], scl(f, 0.18), GOLDC);
  for (const a of [-1, 1]) { // empenas
    const n = scl(s, a), p0 = at(a * w / 2, h, -d / 2), p1 = at(a * w / 2, h, d / 2), p2 = at(a * w / 2, h + rh - 0.1, 0), i = vert(p0, n, wall, PLAIN);
    vert(p1, n, wall, PLAIN); vert(p2, n, wall, PLAIN); I.push(i, i + 1, i + 2);
    const q = at(a * (w / 2 + 0.05), h + rh * 0.4, 0); box(q, scl(s, 0.06), [0, 0.38, 0], scl(f, 0.38), [1, 0.8, 0.42], EMIT); glow(q, 1.5, WARM, 0.22);
  }
  box(at(0, 1.15, d / 2 + 0.06), scl(s, 0.6), [0, 1.15, 0], scl(f, 0.07), [0.2, 0.14, 0.13]);
  box(at(0, 2.42, d / 2 + 0.09), scl(s, 0.75), [0, 0.1, 0], scl(f, 0.08), GOLDC);
  for (const a of [-1, 1]) {
    const q = at(a * w * 0.3, h * 0.48, d / 2 + 0.05);
    box(q, scl(s, 0.5), [0, 0.5, 0], scl(f, 0.06), [1, 0.8, 0.42], EMIT); glow(add(q, scl(f, 0.3)), 1.9, WARM, 0.28);
    box(add(q, [0, -0.6, 0]), scl(s, 0.65), [0, 0.08, 0], scl(f, 0.2), DARK);
  }
  const ch = at(w * 0.28, h + rh * 0.7, -d * 0.2); boxA(ch, 0.4, rh * 0.5, 0.4, [0.55, 0.5, 0.52]); boxA(add(ch, [0, rh * 0.5, 0]), 0.5, 0.1, 0.5, DARK);
}

const ROOFS = [[0.17, 0.4, 0.44], [0.6, 0.17, 0.2], [0.34, 0.22, 0.42], [0.13, 0.32, 0.38], [0.72, 0.5, 0.18]];
const AWN = [[[0.66, 0.15, 0.2], [0.95, 0.92, 0.86]], [[0.16, 0.42, 0.46], [0.97, 0.8, 0.38]], [[0.36, 0.22, 0.46], [0.95, 0.92, 0.86]]];
let shopN = 0;
// casa curva que abraça o tronco
function arcHouse(c, rT, aMid, span, depth, h, roof) {
  const ri = rT + 0.2, ro = rT + depth, N = 9, wall = [0.95, 0.93, 0.88], up = [0, 1, 0];
  const dirA = (a) => [Math.cos(a), 0, Math.sin(a)];
  for (let j = 0; j < N; j++) {
    const a = aMid - span / 2 + ((j + 0.5) * span) / N, d = dirA(a), t = [-d[2], 0, d[0]], seg = (span / N) / 2;
    box(add(c, add(scl(d, ro), [0, h / 2, 0])), scl(t, ro * seg + 0.06), [0, h / 2, 0], scl(d, 0.18), wall);
    const E = add(c, add(scl(d, ro + 0.9), [0, h - 0.3, 0])), Tp = add(c, add(scl(d, ri), [0, h + 2.4, 0])), m = lerp(E, Tp, 0.5), sl = scl(sub(Tp, E), 0.5);
    box(m, scl(t, (ro + 0.9) * seg + 0.1), sl, scl(norm(cross(sl, t)), 0.16), roof);
    box(add(c, add(scl(d, ro + 0.12), [0, 0.18, 0])), scl(t, ro * seg + 0.08), [0, 0.18, 0], scl(d, 0.12), DARK);
    if (j === (N >> 1)) {
      box(add(c, add(scl(d, ro + 0.16), [0, 1.15, 0])), scl(t, 0.6), [0, 1.15, 0], scl(d, 0.07), [0.2, 0.14, 0.13]);
      box(add(c, add(scl(d, ro + 0.2), [0, 2.45, 0])), scl(t, 0.8), [0, 0.1, 0], scl(d, 0.08), GOLDC);
    } else if (j % 2 === 1) {
      const q = add(c, add(scl(d, ro + 0.14), [0, h * 0.52, 0]));
      box(q, scl(t, 0.42), [0, 0.5, 0], scl(d, 0.06), [1, 0.8, 0.42], EMIT); glow(add(q, scl(d, 0.3)), 1.7, WARM, 0.25);
      box(add(q, [0, -0.6, 0]), scl(t, 0.55), [0, 0.07, 0], scl(d, 0.2), DARK);
    }
    if (j > 0) { const ab = aMid - span / 2 + (j * span) / N, db = dirA(ab); box(add(c, add(scl(db, ro + 0.1), [0, h / 2, 0])), scl([-db[2], 0, db[0]], 0.15), [0, h / 2, 0], scl(db, 0.15), DARK); }
  }
  for (const sg of [-1, 1]) {
    const d = dirA(aMid + (sg * span) / 2), t = [-d[2], 0, d[0]];
    box(add(c, add(scl(d, (ri + ro) / 2), [0, h / 2 + 0.6, 0])), scl(d, (ro - ri) / 2), [0, h / 2 + 0.6, 0], scl(t, 0.17), DARK);
  }
  // chaminé + bandeirola
  const dc = dirA(aMid + span * 0.3), ch = add(c, add(scl(dc, ri + 1.4), [0, h + 2.2, 0]));
  boxA(ch, 0.4, 1.2, 0.4, [0.55, 0.5, 0.52]); boxA(add(ch, [0, 1.25, 0]), 0.52, 0.1, 0.52, DARK);
}
let kindN = 0;
VILLAGE.forEach((T, ti) => {
  T.plats.forEach((P, pi) => {
    const y = T.gy + P.y, c = T.at(y), rT = T.rAt(y), rIn = T.stairs ? rT + 3.2 : rT - 0.3;
    deck(c[0], c[2], y, rIn, P.R, 0.7);
    for (let k = 0; k < 12; k++) { // vigas radiais sob o deck
      const a = (k / 12) * TAU + 0.13, d = [Math.cos(a), 0, Math.sin(a)], r0 = rT, r1 = P.R - 0.3;
      box(add(c, add(scl(d, (r0 + r1) / 2), [0, -0.95, 0])), scl(d, (r1 - r0) / 2), [0, 0.25, 0], scl(cross(d, [0, 1, 0]), 0.18), [0.82, 0.78, 0.72]);
    }
    if (T.stairs) for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU + 0.3, d = [Math.cos(a), 0, Math.sin(a)]; box(add(c, add(scl(d, rT + 1.6), [0, -0.35, 0])), scl(d, 1.7), [0, 0.18, 0], scl(cross(d, [0, 1, 0]), 0.25), [0.85, 0.82, 0.76]); }
    // escoras
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * TAU + ti, d = [Math.cos(a), 0, Math.sin(a)], tc = T.at(y - 7);
      tube([add(tc, scl(d, T.rAt(y - 7) * 0.9)), add(add(c, scl(d, P.R * 0.85)), [0, -0.6, 0])], [0.32, 0.26], 6, [0.88, 0.85, 0.79], PLAIN, true);
    }
    // corrimão com aberturas
    const open = T.open[pi], gap = 1.6 / P.R, nPost = Math.round((TAU * P.R) / 2.2);
    const free = (a) => open.every((o) => angDist(a, o) > gap);
    for (let k = 0; k < nPost; k++) {
      const a = (k / nPost) * TAU; if (!free(a)) continue;
      const p = [c[0] + Math.cos(a) * (P.R - 0.25), y, c[2] + Math.sin(a) * (P.R - 0.25)];
      boxA(add(p, [0, 0.6, 0]), 0.1, 0.6, 0.1, [0.9, 0.87, 0.8]);
    }
    let arc = [];
    const flush = () => { if (arc.length > 1) tube(arc, arc.map(() => 0.09), 5, GOLDC, PLAIN, true); arc = []; };
    const NA = 96; let startK = 0;
    for (let k = 0; k < NA; k++) if (!free((k / NA) * TAU)) { startK = k; break; }
    for (let j = 0; j <= NA; j++) {
      const a = ((startK + j) / NA) * TAU;
      if (free(a)) arc.push([c[0] + Math.cos(a) * (P.R - 0.25), y + 1.2, c[2] + Math.sin(a) * (P.R - 0.25)]); else flush();
    }
    flush();
    for (const o of open) for (const sg of [-1, 1]) { const a = o + sg * gap * 1.05, p = [c[0] + Math.cos(a) * (P.R - 0.25), y, c[2] + Math.sin(a) * (P.R - 0.25)]; boxA(add(p, [0, 1.1, 0]), 0.16, 1.1, 0.16, [0.9, 0.87, 0.8]); if (sg > 0) lantern(add(p, [0, 2.6, 0])); }
    // adereços: caixotes, barris e varal
    {
      let pa = 0, pd = -1;
      for (let k = 0; k < 48; k++) { const a = (k / 48) * TAU, dd = Math.min(...open.map((u) => angDist(a, u)), 9); if (dd > pd && dd < 9) { pd = dd; pa = a; } }
      pa += 0.5;
      const d = [Math.cos(pa), 0, Math.sin(pa)], q = add(c, scl(d, P.R - 1.6));
      boxA(add(q, [0, 0.45, 0]), 0.45, 0.45, 0.45, [0.82, 0.74, 0.6]); boxA(add(q, [0.95, 0.35, 0.2]), 0.35, 0.35, 0.35, [0.74, 0.62, 0.48]);
      boxA(add(q, [0.3, 1.2, 0.1]), 0.3, 0.3, 0.3, [0.86, 0.66, 0.3]);
      const bq = add(q, [-0.9, 0, 0.6]); cyl(bq, add(bq, [0, 1.1, 0]), 0.42, 10, [0.45, 0.33, 0.27]); cyl(add(bq, [0, 0.45, 0]), add(bq, [0, 0.6, 0]), 0.45, 10, DARK);
      const a1 = pa + 0.75, a2 = pa + 1.35, p1 = add(c, [Math.cos(a1) * (P.R - 0.6), 0, Math.sin(a1) * (P.R - 0.6)]), p2 = add(c, [Math.cos(a2) * (P.R - 0.6), 0, Math.sin(a2) * (P.R - 0.6)]);
      if (open.every((o) => angDist(a1, o) > 0.3 && angDist(a2, o) > 0.3)) {
        for (const pp of [p1, p2]) boxA(add(pp, [0, 1.3, 0]), 0.08, 1.3, 0.08, [0.9, 0.87, 0.8]);
        const line = []; for (let k = 0; k <= 8; k++) { const t = k / 8; line.push(add(lerp(p1, p2, t), [0, 2.5 - Math.sin(t * Math.PI) * 0.35, 0])); }
        tube(line, line.map(() => 0.03), 4, ROPE, PLAIN, false);
        const CL = [[0.66, 0.15, 0.2], [0.95, 0.93, 0.88], [0.16, 0.42, 0.46], [0.36, 0.22, 0.46], [0.95, 0.72, 0.26]], sd = norm(sub(p2, p1)), nn = norm(cross(sd, [0, 1, 0]));
        for (let k = 1; k < 6; k++) { const t = k / 6, m = add(lerp(p1, p2, t), [0, 2.5 - Math.sin(t * Math.PI) * 0.35 - 0.45, 0]); box(m, scl(sd, 0.3), [0, 0.42, 0], scl(nn, 0.03), CL[(k + ti) % 5]); }
      }
    }
    // construções
    const used = [...open];
    const nb = P.R >= 14 ? 4 : P.R >= 12 ? 3 : 2;
    for (let b = 0; b < nb; b++) {
      let bestA = 0, bestD = -1;
      for (let k = 0; k < 36; k++) { const a = (k / 36) * TAU, dd = Math.min(...used.map((u) => angDist(a, u)), 9); if (dd > bestD) { bestD = dd; bestA = a; } }
      if (bestD < 0.55) break;
      used.push(bestA);
      let kind = ['arc', 'shop', 'house', 'hut', 'shop', 'arc', 'house'][kindN++ % 7];
      if (kind === 'arc' && (T.stairs || bestD < 1.0)) kind = 'house';
      const f = [Math.cos(bestA), 0, Math.sin(bestA)], room = P.R - rT;
      const w = kind === 'hut' ? 4.6 : Math.min(7, room * 1.05), d = kind === 'hut' ? 4.6 : Math.min(5.2, room - 1.6), hh = kind === 'shop' ? 3.2 : 3.6;
      const cc = add(add(c, scl(f, rT + (kind === 'hut' ? 3.0 : d / 2 + (T.stairs ? 3.6 : 1.8)))), [0, 0, 0]);
      if (kind === 'arc') used.push(bestA - Math.min(bestD * 0.65, 0.95), bestA + Math.min(bestD * 0.65, 0.95));
      if (kind === 'arc') arcHouse(c, rT, bestA, Math.min(bestD * 1.3, 1.9), Math.min(5, room - 1.4), 3.6, ROOFS[(ti + b) % 5]);
      else if (kind !== 'hut' || room > 6) house(cc, f, w, d, hh, ROOFS[(ti + b) % 5], kind);
    }
  });
  // escada em espiral (árvore central)
  if (T.stairs) {
    const top = T.plats[T.plats.length - 1].y, n = Math.round(top / 0.36), rail = [];
    for (let k = 0; k < n; k++) {
      const yk = T.gy + 0.4 + k * 0.36, a = 1.3 + k * 0.23, c = T.at(yk), rT = T.rAt(yk), d = [Math.cos(a), 0, Math.sin(a)], tg = [-d[2], 0, d[0]];
      box(add(c, add(scl(d, rT + 1.5), [0, 0, 0])), scl(d, 1.55), [0, 0.1, 0], scl(tg, 0.42), [0.93, 0.9, 0.84]);
      if (k % 3 === 0) boxA(add(add(c, scl(d, rT + 2.9)), [0, 0.6, 0]), 0.07, 0.6, 0.07, [0.9, 0.87, 0.8]);
      rail.push(add(add(c, scl(d, rT + 2.95)), [0, 1.2, 0]));
      if (k % 22 === 11) lantern(add(add(c, scl(d, rT + 2.95)), [0, 1.9, 0]));
    }
    tube(rail, rail.map(() => 0.07), 5, GOLDC, PLAIN, true);
  }
  // escada de corda
  if (T.ladder) {
    const P = T.plats[0], y = T.gy + P.y, c = T.at(y), a = Math.PI * 0.5 + 0.9, d = [Math.cos(a), 0, Math.sin(a)], s = [-d[2], 0, d[0]];
    const top = add(c, scl(d, P.R + 0.1)), bot = [top[0] + d[0] * 0.8, groundH(top[0], top[2]) + 0.2, top[2] + d[2] * 0.8];
    for (const sg of [-0.5, 0.5]) tube([add(top, scl(s, sg)), add(bot, scl(s, sg))], [0.05, 0.05], 4, ROPE, PLAIN, false);
    const n = Math.round((top[1] - bot[1]) / 0.45);
    for (let k = 1; k < n; k++) box(lerp(bot, top, k / n), scl(s, 0.55), [0, 0.04, 0], scl(d, 0.07), [0.9, 0.87, 0.8]);
  }
});

// trilha de pedras e lampiões até a escada
{
  const T = VILLAGE[0];
  for (let k = 0; k < 26; k++) {
    const t = k / 25, x = 12 + Math.sin(t * 3) * 5 + t * -4, z = 112 - t * 100;
    const gy = groundH(x, z); rock([x, gy, z], [1.1, 0.25, 0.8], [0.82, 0.83, 0.86]);
    if (k % 5 === 2) { const q = [x + 2.4, gy, z]; cyl(q, add(q, [0, 1.6, 0]), 0.09, 5, DARK); lantern(add(q, [0, 1.9, 0])); }
  }
}

// ---------------- terreno ----------------
{
  const N = 220, S = 1400, st = S / N, b = V.length / 10;
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = -S / 2 + i * st, z = -S / 2 + j * st, y = groundH(x, z), e = 0.8;
    const n = norm([groundH(x - e, z) - groundH(x + e, z), 2 * e, groundH(x, z - e) - groundH(x, z + e)]);
    let m = 0; for (const t of TREES) { const d = Math.hypot(t.x - x, t.z - z); m = Math.max(m, 1 - sstep(t.r * 2, t.r * 5.5, d)); }
    vert([x, y, z], n, [m, 0, 0], GROUND);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = b + j * (N + 1) + i; I.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
}
const WORLD_COUNT = I.length;

// ---------------- montanhas com o rombo ----------------
const HOLE = [0, 118, -470];
{
  const g = (x, z, px, pz, sx, sz, a) => a * Math.exp(-((x - px) ** 2) / (sx * sx) - ((z - pz) ** 2) / (sz * sz));
  const mh = (x, z) => {
    let h = g(x, z, -175, -480, 150, 110, 310) + g(x, z, 180, -470, 140, 105, 290) + g(x, z, -440, -520, 170, 130, 230) + g(x, z, 450, -540, 170, 130, 250);
    h += g(x, z, -60, -640, 260, 90, 120) + g(x, z, 120, -660, 260, 90, 110);
    h += (fbm(x * 0.012, z * 0.012, 3) - 0.45) * 90 * sstep(-330, -430, z);
    h += Math.pow(1 - Math.abs(2 * fbm(x * 0.007 + 5, z * 0.007, 3) - 1), 2.5) * 150 * sstep(-350, -470, z);
    h *= 1 - 0.74 * (1 - sstep(30, 80, Math.abs(x + (noise3(z * 0.02, 1.7, x * 0.01) - 0.5) * 50))); // vale em U sob o arco
    h *= sstep(-330, -400, z);
    return h - 8 + 140 * sstep(-760, -900, z) * (0.6 + 0.6 * fbm(x * 0.005, 3, 4));
  };
  const NX = 320, NZ = 100, x0 = -900, x1 = 900, z0 = -330, z1 = -1000, b = V.length / 10;
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) {
    const x = x0 + ((x1 - x0) * i) / NX, z = z0 + ((z1 - z0) * j) / NZ, y = mh(x, z), e = 2;
    vert([x, y, z], norm([mh(x - e, z) - mh(x + e, z), 2 * e, mh(x, z - e) - mh(x, z + e)]), [0, 0, 0], ROCK);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const a = b + j * (NX + 1) + i; I.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2); }
  // arco de rocha que liga as duas montanhas — o rombo fica por baixo
  const pts = [], rad = [];
  for (let k = 0; k <= 40; k++) { const th = Math.PI + 0.32 - (k / 40) * (Math.PI + 0.64); pts.push([Math.cos(th) * 92, 112 + Math.sin(th) * 96, -470 + Math.sin(k * 0.4) * 6]); rad.push(30 + 8 * Math.abs(Math.cos(th)) + 22 * Math.pow(Math.abs(Math.cos(th)), 6)); }
  const s0 = V.length / 10, i0 = I.length;
  tube(pts, rad, 28, [0, 0, 0], ROCK, true);
  for (let i = s0; i < V.length / 10; i++) {
    const o = i * 10, p = [V[o], V[o + 1], V[o + 2]], n = [V[o + 3], V[o + 4], V[o + 5]];
    const dsp = (noise3(p[0] * 0.025, p[1] * 0.025, p[2] * 0.025) - 0.5) * 34 + (noise3(p[0] * 0.08, p[1] * 0.08, p[2] * 0.08) - 0.5) * 12;
    V[o] += n[0] * dsp; V[o + 1] += n[1] * dsp; V[o + 2] += n[2] * dsp;
  }
  // normais refeitas após o deslocamento (rocha com facetas largas)
  const N0 = [];
  for (let i = s0; i < V.length / 10; i++) { N0.push([V[i * 10 + 3], V[i * 10 + 4], V[i * 10 + 5]]); V[i * 10 + 3] = V[i * 10 + 4] = V[i * 10 + 5] = 0; }
  for (let k = i0; k < I.length; k += 3) {
    const [a, b, c] = [I[k], I[k + 1], I[k + 2]], P = (j) => [V[j * 10], V[j * 10 + 1], V[j * 10 + 2]], n = cross(sub(P(b), P(a)), sub(P(c), P(a)));
    for (const j of [a, b, c]) { V[j * 10 + 3] += n[0]; V[j * 10 + 4] += n[1]; V[j * 10 + 5] += n[2]; }
  }
  for (let i = s0; i < V.length / 10; i++) { const n = norm([V[i * 10 + 3], V[i * 10 + 4], V[i * 10 + 5]]), o = i * 10, sg = dot(n, N0[i - s0]) < 0 ? -1 : 1; V[o + 3] = n[0] * sg; V[o + 4] = n[1] * sg; V[o + 5] = n[2] * sg; }
}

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
fn hash2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn hash3(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(127.1, 311.7, 74.7))) * 43758.5453); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2f(1, 0)), s.x), mix(hash2(i + vec2f(0, 1)), hash2(i + vec2f(1, 1)), s.x), s.y);
}
const HOLE = vec3f(${HOLE.join(',')});
fn fogCol(d: vec3f) -> vec3f {
  let s = max(dot(d, u.sun.xyz), 0.0);
  let hd = normalize(HOLE - vec3f(0.0, 30.0, 0.0));
  let hg = pow(max(dot(d, hd), 0.0), 90.0);
  var c = mix(vec3f(0.87, 0.9, 0.95), vec3f(1.0, 0.92, 0.8), pow(s, 5.0) * 0.7);
  return c + vec3f(1.0, 0.82, 0.55) * hg * 0.22;
}
`;

const SCENE = COMMON + /* wgsl */ `
@group(0) @binding(1) var shT: texture_depth_2d;
@group(0) @binding(2) var shS: sampler_comparison;
struct VI { @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) m: f32 };
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) @interpolate(flat) m: f32 };
fn wind(p: vec3f, m: f32) -> vec3f {
  let id = floor(m + 0.001); let w = m - id;
  if (id == 1.0 && w > 0.01) {
    let t = u.cam.w; let ph = p.x * 0.05 + p.z * 0.04 + p.y * 0.03;
    return p + vec3f(sin(t * 0.8 + ph), sin(t * 1.3 + ph * 1.7) * 0.4, cos(t * 0.6 + ph * 1.3)) * w * 0.55;
  }
  return p;
}
@vertex fn vs(v: VI) -> VO {
  var o: VO; let p = wind(v.p, v.m);
  o.pos = u.vp * vec4f(p, 1.0); o.wp = p; o.n = v.n; o.c = v.c; o.m = v.m; return o;
}
struct LI { @location(0) p: vec4f, @location(1) a: vec4f, @location(2) s: vec4f, @location(3) n: vec4f };
@vertex fn vsLeaf(@builtin(vertex_index) vi: u32, l: LI) -> VO {
  // folha: base, lados, ponta e nervura central levantada (dobra)
  var sh = array<vec3f, 7>(vec3f(0.0, 0.0, 0.0), vec3f(-0.85, 0.3, 0.0), vec3f(-0.7, 0.68, 0.0), vec3f(0.0, 1.0, 0.0), vec3f(0.7, 0.68, 0.0), vec3f(0.85, 0.3, 0.0), vec3f(0.0, 0.45, 1.0));
  let q = sh[vi]; // índices no buffer lidx: 7 vértices por folha, reaproveitados pelo cache
  let len = length(l.a.xyz); let fv = normalize(cross(l.s.xyz, l.a.xyz));
  let t = u.cam.w;
  var wp = l.p.xyz + l.s.xyz * q.x + l.a.xyz * q.y + fv * (q.z * 0.14 * len + sin(t * 2.6 + l.n.w * 40.0) * 0.07 * len * q.y);
  let m = 1.0 + l.s.w;
  wp = wind(wp, m);
  var o: VO; o.pos = u.vp * vec4f(wp, 1.0); o.wp = wp;
  // folhas do lado de trás da massa (escondidas por ela) ou muito longe: triângulo degenerado
  let tc = u.cam.xyz - l.p.xyz; let dc = length(tc);
  if (dot(l.n.xyz, tc) < -0.35 * dc || dc > 320.0) { o.pos = vec4f(0.0, 0.0, -2.0, 1.0); }
  o.n = normalize(l.n.xyz + normalize(l.s.xyz) * q.x * 0.35);
  o.c = vec3f(l.p.w, l.a.w, 1.5 + q.x * 0.5); o.m = m; return o;
}
@vertex fn vsShadow(v: VI) -> @builtin(position) vec4f { return u.lvp * vec4f(wind(v.p, v.m), 1.0); }

fn shadow(wp: vec3f, n: vec3f) -> f32 {
  let lp = u.lvp * vec4f(wp + n * 0.35, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || lp.z > 1.0) { return 1.0; }
  let t = 0.6 / 2048.0; let z = lp.z - 0.0012;
  var s = textureSampleCompareLevel(shT, shS, uv + vec2f(-t, -t), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(t, -t), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(-t, t), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(t, t), z);
  return smoothstep(0.3, 0.7, s * 0.25);
}

struct FO { @location(0) c: vec4f, @location(1) n: vec4f };
@fragment fn fs(i: VO) -> FO {
  let N = normalize(i.n); let L = u.sun.xyz; let V = normalize(u.cam.xyz - i.wp);
  let id = floor(i.m + 0.001);
  var o: FO; o.n = vec4f(N, id);
  if (id == 2.0) { o.c = vec4f(i.c, 1.0); return o; }
  let ndl = dot(N, L);
  let sh = shadow(i.wp, N);
  let lit = min(smoothstep(0.0, 0.05, ndl), sh);
  let sat = max(i.c.r, max(i.c.g, i.c.b)) - min(i.c.r, min(i.c.g, i.c.b));
  var litC = i.c; var shC = i.c * mix(vec3f(0.48, 0.54, 0.74), vec3f(0.7, 0.54, 0.44), smoothstep(0.2, 0.5, sat));
  var rimC = vec3f(1.0, 0.9, 0.72) * 0.22; var spec = 0.0; var rimT = 0.7;
  if (id == 1.0) {
    let v = i.c.g;
    if (i.c.r > 0.0) {
      litC = mix(vec3f(0.96, 0.72, 0.22), vec3f(1.0, 0.8, 0.3), v);
      shC = mix(vec3f(0.8, 0.55, 0.16), vec3f(0.86, 0.62, 0.2), v);
      rimC = vec3f(0.3, 0.12, 0.0); spec = 1.0;
    } else {
      litC = mix(vec3f(0.19, 0.18, 0.21), vec3f(0.23, 0.22, 0.25), v);
      shC = vec3f(0.07, 0.06, 0.1);
      rimC = vec3f(0.52, 0.5, 0.6) * 0.5; rimT = 0.58;
    }
  } else if (id == 3.0) {
    let m = i.c.r;
    let n1 = vnoise(i.wp.xz * 0.06);
    let snow = smoothstep(0.49, 0.51, 0.62 + n1 * 0.3 - m * 0.95);
    let cell = floor(i.wp.xz * 1.4); let h = hash2(cell); let fr = fract(i.wp.xz * 1.4) - 0.5;
    let dm = step(length(fr), 0.3) * step(0.5, h);
    var earth = vec3f(0.4, 0.35, 0.33);
    earth = mix(earth, vec3f(0.8, 0.6, 0.28), dm * step(0.9, h) * 0.7);
    litC = mix(earth, vec3f(0.94, 0.96, 0.99), snow);
    shC = mix(earth * vec3f(0.6, 0.62, 0.74), vec3f(0.72, 0.77, 0.88), snow);
  } else if (id == 4.0) {
    let line = 88.0 + vnoise(i.wp.xz * 0.012) * 55.0;
    let snow = step(line, i.wp.y) * step(0.5, N.y + (vnoise(i.wp.xz * 0.05) - 0.5) * 0.25);
    litC = mix(vec3f(0.5, 0.52, 0.62), vec3f(0.97, 0.98, 1.0), snow);
    shC = mix(vec3f(0.18, 0.19, 0.3), vec3f(0.58, 0.64, 0.83), snow);
  } else if (id == 5.0) {
    let sc = i.wp * vec3f(0.75, 2.2, 0.75);
    let q = floor(sc); let fr = fract(sc) - 0.5; let hh = hash3(q);
    let shape = length(fr * vec3f(1.0, 2.2, 1.0)) + (vnoise(i.wp.xz * 3.0 + i.wp.y * 2.0) - 0.5) * 0.25;
    let fade = 1.0 - smoothstep(70.0, 170.0, length(u.cam.xyz - i.wp));
    let mk = step(0.82, hh) * step(shape, 0.22 + 0.18 * hash3(q + 7.0)) * fade * 0.85;
    litC = mix(vec3f(0.97, 0.96, 0.94), vec3f(0.24, 0.22, 0.26), mk);
    shC = mix(vec3f(0.67, 0.7, 0.8), vec3f(0.14, 0.13, 0.17), mk);
  } else if (id == 6.0) {
    let s = fract(i.wp.x * 1.25);
    let ln = step(s, 0.08) + step(0.86, hash2(vec2f(floor(i.wp.x * 1.25), floor(i.wp.z * 0.5)))) * 0.4;
    litC = i.c * (1.0 - 0.28 * min(ln, 1.0)); shC = litC * vec3f(0.48, 0.54, 0.74);
  }
  if (id == 1.0) {
    if (i.c.b < -0.5) { litC = shC * 0.9; shC = litC; rimC = vec3f(0.0); }
    else if (i.c.b > 0.5) {
      let sx = abs(i.c.b - 1.5) * 2.0;
      let vein = 1.0 - smoothstep(0.035, 0.07, sx);
      let edge = smoothstep(0.55, 0.85, sx);
      let vc = select(vec3f(0.42, 0.4, 0.5), vec3f(0.62, 0.36, 0.1), i.c.r > 0.0);
      litC = mix(mix(litC, litC * 0.86, edge), vc, vein * 0.85);
      shC = mix(mix(shC, shC * 0.86, edge), vc * 0.6, vein * 0.7);
    }
  }
  var band = lit;
  if (id == 4.0) { band = 0.55 * smoothstep(0.0, 0.04, ndl) + 0.45 * smoothstep(0.42, 0.46, ndl); }
  var c = mix(shC, litC, band);
    let rim = smoothstep(rimT, rimT + 0.04, 1.0 - max(dot(N, V), 0.0));
  c += rimC * rim * (0.3 + 0.7 * lit);
  o.c = vec4f(c, 1.0);
  return o;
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
  let t = smoothstep(-0.02, 0.55, d.y);
  var c = mix(fogCol(d), vec3f(0.46, 0.57, 0.75), t);
  let s = max(dot(d, u.sun.xyz), 0.0);
  c += vec3f(1.0, 0.86, 0.62) * pow(s, 28.0) * 0.35;
  c = mix(c, vec3f(1.0, 0.97, 0.9), smoothstep(0.9993, 0.9996, s));
  // faixas de nuvens estilizadas
  let pr = d.xz / max(d.y + 0.12, 0.05);
  let cl = vnoise(pr * 1.3 + vec2f(u.cam.w * 0.01, 0.0)) * 0.6 + vnoise(pr * 3.1) * 0.4;
  let cm = smoothstep(0.62, 0.64, cl) * smoothstep(0.03, 0.2, d.y) * (1.0 - smoothstep(0.5, 0.8, d.y));
  return c;
}
fn fogAmt(ro: vec3f, rd: vec3f, dist: f32, wp: vec3f, id: f32) -> f32 {
  let dd = max(dist - 18.0, 0.0);
  let a = u.prm.z; let b = 0.03;
  let ry = rd.y * b * dd;
  var fh = a * exp(-ro.y * b) * dd;
  if (abs(ry) > 1e-3) { fh = a * exp(-ro.y * b) * (1.0 - exp(-ry)) / (rd.y * b); }
  let t = u.cam.w;
  let nz = 0.55 + 0.9 * vnoise(wp.xz * 0.012 + vec2f(t * 0.03, t * 0.017)) * vnoise(wp.xz * 0.031 - vec2f(t * 0.02, 0.0)) * 2.0;
  var f = 1.0 - exp(-(fh * nz + dd * 0.0013));
  if (id > 3.5 && id < 4.5) {
    // ponytail: névoa da montanha em degraus (cel) — só distância + faixa de base, sem gradiente de altura
    f = 0.34 + 0.12 * step(620.0, dist);
    let mb = 38.0 + 26.0 * vnoise(wp.xz * vec2f(0.011, 0.02) + vec2f(t * 0.004, 0.0));
    f = max(f, 0.92 * (1.0 - smoothstep(mb, mb + 6.0, wp.y)));
  }
  if (id > 0.5 && id < 1.5) { f *= 0.8; }
  return f;
}
@fragment fn fsComp(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let p = vec2i(fp.xy);
  let d = ld(p);
  let ndc = vec2f(fp.x * u.scr.z * 2.0 - 1.0, 1.0 - fp.y * u.scr.w * 2.0);
  let h4 = u.ivp * vec4f(ndc, d, 1.0);
  let wp = h4.xyz / h4.w; let ro = u.cam.xyz; let dir = normalize(wp - ro);
  var c: vec3f;
  if (d >= 1.0) { c = sky(dir); }
  else {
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
    if (abs(n0.w - 4.0) < 0.5) { e = max(e, smoothstep(0.08, 0.18, ne)); }
    if (abs(n0.w - 2.0) < 0.5) { e *= 0.3; }
    let dist = length(wp - ro);
    if (abs(n0.w - 4.0) > 0.5) { e *= mix(1.0, 0.75, smoothstep(140.0, 450.0, dist)); }
    let ink = c * vec3f(0.2, 0.18, 0.28) + vec3f(0.025, 0.02, 0.04);
    let fa = fogAmt(ro, dir, dist, wp, n0.w);
    e *= 1.0 - smoothstep(0.6, 0.88, fa);
    if (abs(n0.w - 4.0) < 0.5) { c = mix(c, fogCol(dir), fa); c = mix(c, c * vec3f(0.42, 0.42, 0.52), e); }
    else { c = mix(c, ink, e); c = mix(c, fogCol(dir), fa); }
  }
  let l = dot(c, vec3f(0.299, 0.587, 0.114));
  c = mix(vec3f(l), c, 1.1);
  let uv = fp.xy * u.scr.zw;
  c *= 1.0 - 0.3 * pow(length((uv - 0.5) * vec2f(1.0, 0.9)) * 1.35, 2.6);
  return vec4f(clamp(c, vec3f(0.0), vec3f(1.0)), 1.0);
}
`;

const FX = COMMON + /* wgsl */ `
struct GO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec4f, @location(2) @interpolate(flat) kind: f32 };
fn corner(vi: u32) -> vec2f { var q = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1)); return q[vi]; }
fn rightV() -> vec3f { return vec3f(u.view[0][0], u.view[1][0], u.view[2][0]); }
fn upV() -> vec3f { return vec3f(u.view[0][1], u.view[1][1], u.view[2][1]); }
@vertex fn vsGlow(@builtin(vertex_index) vi: u32, @location(0) ps: vec4f, @location(1) col: vec4f) -> GO {
  let c = corner(vi);
  let toCam = normalize(u.cam.xyz - ps.xyz);
  let wp = ps.xyz + toCam * ps.w * 0.4 + (rightV() * c.x + upV() * c.y) * ps.w;
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0); o.uv = c;
  let d = length(ps.xyz - u.cam.xyz);
  o.col = vec4f(col.rgb * col.a * (1.0 - smoothstep(50.0, 240.0, d)), 1.0); o.kind = 0.0; return o;
}
@fragment fn fsGlow(i: GO) -> @location(0) vec4f {
  let r = length(i.uv); let g = pow(max(1.0 - r, 0.0), 2.4);
  return vec4f(i.col.rgb * g, 0.0);
}
@vertex fn vsSnow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> GO {
  let f = f32(ii);
  let h = vec3f(fract(sin(f * 12.9898) * 43758.5453), fract(sin(f * 78.233) * 12543.123), fract(sin(f * 39.425) * 24634.633));
  let leaf = fract(f * 0.6180339) < 0.05;
  let box = vec3f(84.0, 56.0, 84.0);
  let t = u.cam.w;
  var p = h * box;
  p.y -= t * select(2.0 + h.x * 1.4, 1.3 + h.y * 0.7, leaf);
  p.x += sin(t * 0.5 + f) * 1.2 + t * 0.9;
  p.z += cos(t * 0.37 + f * 1.3) * 1.2;
  let rel = p - u.cam.xyz + box * 0.5;
  let wpos = u.cam.xyz + rel - box * floor(rel / box) - box * 0.5;
  var c = corner(vi);
  var size = 0.04 + h.z * 0.05;
  var col = vec4f(1.0, 1.0, 1.0, 0.7);
  var kind = 0.0;
  if (leaf) {
    let a = t * (1.5 + h.x * 2.0) + f;
    c = vec2f(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a));
    size = 0.13;
    col = select(vec4f(0.2, 0.18, 0.23, 1.0), vec4f(0.98, 0.74, 0.24, 1.0), h.y > 0.3);
    kind = 1.0;
  }
  let wp = wpos + (rightV() * c.x + upV() * c.y) * size;
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0);
  o.uv = corner(vi);
  let d = length(wpos - u.cam.xyz);
  col.a *= smoothstep(select(8.0, 6.0, leaf), select(12.0, 10.0, leaf), d) * (1.0 - smoothstep(26.0, 41.0, d));
  o.col = col; o.kind = kind; return o;
}
@fragment fn fsSnow(i: GO) -> @location(0) vec4f {
  if (i.kind > 0.5) {
    let q = vec2f(i.uv.x, i.uv.y * 1.8);
    let w = 1.0 - abs(q.x) * 0.9;
    let r = abs(q.y) / max(w, 0.01);
    if (abs(q.x) > 1.0 || r > 1.0) { discard; }
    var c = i.col.rgb * select(0.8, 1.0, i.uv.y > 0.0);
    if (r > 0.72) { c = select(vec3f(0.95, 0.72, 0.3), vec3f(0.3, 0.17, 0.08), i.col.r > 0.5); }
    return vec4f(c * i.col.a, i.col.a);
  }
  let a = smoothstep(1.0, 0.8, length(i.uv)) * i.col.a;
  return vec4f(i.col.rgb * a, a);
}
`;

function shaderModule(code, label) {
  const m = device.createShaderModule({ code, label });
  m.getCompilationInfo().then((info) => { for (const msg of info.messages) if (msg.type === 'error') { const s = `${label}:${msg.lineNum}:${msg.linePos} ${msg.message}`; console.error(s); if (CAPTURE) post('error.txt', s); } });
  return m;
}
const mScene = shaderModule(SCENE, 'scene'), mComp = shaderModule(COMP, 'comp'), mFx = shaderModule(FX, 'fx');

const vData = new Float32Array(V), iData = new Uint32Array(I);
const vbuf = device.createBuffer({ size: vData.byteLength, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
device.queue.writeBuffer(vbuf, 0, vData);
const ibuf = device.createBuffer({ size: iData.byteLength, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
device.queue.writeBuffer(ibuf, 0, iData);
const gData = new Float32Array(GLOW);
const gbuf = device.createBuffer({ size: Math.max(16, gData.byteLength), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
device.queue.writeBuffer(gbuf, 0, gData);
const lData = new Float32Array(LEAVES), NLEAF = LEAVES.length / 16;
const lbuf = device.createBuffer({ size: Math.max(64, lData.byteLength), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
device.queue.writeBuffer(lbuf, 0, lData);
const lidx = device.createBuffer({ size: 36, usage: GPUBufferUsage.INDEX | GPUBufferUsage.COPY_DST });
device.queue.writeBuffer(lidx, 0, new Uint16Array([0, 1, 6, 1, 2, 6, 2, 3, 6, 3, 4, 6, 4, 5, 6, 5, 0, 6]));
const ubuf = device.createBuffer({ size: 320, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

const VL = [{ arrayStride: 40, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x3' }, { shaderLocation: 3, offset: 36, format: 'float32' }] }];
const SH = 2048;
const shadowTex = device.createTexture({ size: [SH, SH], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
const pShadow = device.createRenderPipeline({ layout: 'auto', vertex: { module: mScene, entryPoint: 'vsShadow', buffers: VL }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 3, depthBiasSlopeScale: 2.5 } });
const pScene = device.createRenderPipeline({
  layout: 'auto', vertex: { module: mScene, entryPoint: 'vs', buffers: VL },
  fragment: { module: mScene, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }, { format: 'rgba16float' }] },
  primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
});
const pLeaf = device.createRenderPipeline({
  layout: 'auto', vertex: { module: mScene, entryPoint: 'vsLeaf', buffers: [{ arrayStride: 64, stepMode: 'instance', attributes: [0, 1, 2, 3].map((k) => ({ shaderLocation: k, offset: k * 16, format: 'float32x4' })) }] },
  fragment: { module: mScene, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }, { format: 'rgba16float' }] },
  primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' },
});
const pComp = device.createRenderPipeline({ layout: 'auto', vertex: { module: mComp, entryPoint: 'vsFull' }, fragment: { module: mComp, entryPoint: 'fsComp', targets: [{ format: FMT }] }, primitive: { topology: 'triangle-list' } });
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
const PRE = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
const fxDepth = { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' };
const pGlow = device.createRenderPipeline({
  layout: 'auto', vertex: { module: mFx, entryPoint: 'vsGlow', buffers: [{ arrayStride: 32, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }] }] },
  fragment: { module: mFx, entryPoint: 'fsGlow', targets: [{ format: FMT, blend: ADD }] }, primitive: { topology: 'triangle-list' }, depthStencil: fxDepth,
});
const pSnow = device.createRenderPipeline({ layout: 'auto', vertex: { module: mFx, entryPoint: 'vsSnow' }, fragment: { module: mFx, entryPoint: 'fsSnow', targets: [{ format: FMT, blend: PRE }] }, primitive: { topology: 'triangle-list' }, depthStencil: fxDepth });

const shSampler = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
const bgShadow = device.createBindGroup({ layout: pShadow.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
const bgScene = device.createBindGroup({ layout: pScene.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: shadowTex.createView() }, { binding: 2, resource: shSampler }] });
const bgLeaf = device.createBindGroup({ layout: pLeaf.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: shadowTex.createView() }, { binding: 2, resource: shSampler }] });
const bgGlow = device.createBindGroup({ layout: pGlow.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });
const bgSnow = device.createBindGroup({ layout: pSnow.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }] });

let RT = null;
function targets(w, h) {
  if (RT && RT.w === w && RT.h === h) return;
  RT?.tex.forEach((t) => t.destroy());
  const mk = (format) => device.createTexture({ size: [w, h], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
  const col = mk('rgba8unorm'), nrm = mk('rgba16float'), dep = mk('depth32float');
  RT = { w, h, tex: [col, nrm, dep], col: col.createView(), nrm: nrm.createView(), dep: dep.createView() };
  RT.bgComp = device.createBindGroup({ layout: pComp.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: RT.col }, { binding: 2, resource: RT.nrm }, { binding: 3, resource: RT.dep }] });
}

// ---------------- câmera ----------------
const SUN = norm([-0.62, 0.55, 0.36]);
const NEAR = 0.3, FAR = 2600;
const view = { eye: [0, 0, 0], target: [0, 0, 0], fov: 60 };
const bA = BR[1]; // ponte entre a árvore central e a vizinha
const bridgeDir = norm(sub(bA.B, bA.A));
const PRESETS = [
  { name: 'Vale', eye: [12, 9, 124], target: [-4, 58, -60], fov: 62 },
  { name: 'Ponte', eye: add(add(bA.A, scl(bridgeDir, 2.2)), [0, 1.75, 0]), target: add(bA.B, [0, 3.2, 0]), fov: 66 },
  { name: 'Raízes', eye: [17, 2.2, 31], target: [-1, 42, 0], fov: 74 },
  { name: 'Céu', eye: [62, 100, 128], target: [0, 50, 0], fov: 50 },
  { name: 'Vila', eye: [-96, 62, -8], target: [10, 50, 6], fov: 60 },
  { name: 'Rombo', eye: add(VILLAGE[3].at(VILLAGE[3].gy + 53), [3, 2.0, -9.2]), target: [0, 82, -470], fov: 64 },
];
const setView = (p) => { view.eye = [...p.eye]; view.target = [...p.target]; view.fov = p.fov; };
setView(PRESETS[0]);

function frameData(t, w, h) {
  const asp = w / h;
  const vw = lookAt(view.eye, view.target, [0, 1, 0]);
  const vp = mul4(perspective((view.fov * Math.PI) / 180, asp, NEAR, FAR), vw);
  const lc = [0, 40, -10], le = add(lc, scl(SUN, 420));
  const lvp = mul4(ortho(-255, 255, -255, 255, 50, 900), lookAt(le, lc, [0, 1, 0]));
  const U = new Float32Array(80);
  U.set(vp, 0); U.set(inv4(vp), 16); U.set(lvp, 32); U.set(vw, 48);
  U.set([...view.eye, t], 64); U.set([...SUN, 0], 68); U.set([w, h, 1 / w, 1 / h], 72); U.set([NEAR, FAR, 0.011, 0], 76);
  device.queue.writeBuffer(ubuf, 0, U);
}

function render(t, doShadow = true) {
  const w = canvas.width, h = canvas.height;
  targets(w, h);
  frameData(t, w, h);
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
  p.setPipeline(pLeaf); p.setBindGroup(0, bgLeaf); p.setVertexBuffer(0, lbuf); p.setIndexBuffer(lidx, 'uint16'); p.drawIndexed(18, NLEAF); p.end();
  const out = ctx.getCurrentTexture().createView();
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
  p.setPipeline(pComp); p.setBindGroup(0, RT.bgComp); p.draw(3); p.end();
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' } });
  p.setPipeline(pGlow); p.setBindGroup(0, bgGlow); p.setVertexBuffer(0, gbuf); p.draw(6, GLOW.length / 8);
  p.setPipeline(pSnow); p.setBindGroup(0, bgSnow); p.draw(6, 9000); p.end();
  device.queue.submit([enc.finish()]);
}

// ---------------- captura (prints + órbita 360) ----------------
if (CAPTURE) {
  const W = +(Q.get('w') || 1600), H = +(Q.get('h') || 900);
  canvas.width = W; canvas.height = H; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  document.getElementById('hud').style.display = 'none';
  await device.queue.onSubmittedWorkDone();
  if (CAPTURE === 'shots' || CAPTURE === 'all') for (let k = 0; k < PRESETS.length; k++) {
    setView(PRESETS[k]); render(10 + k * 2.5); await post(`shot_${k + 1}.png`, canvas.toDataURL('image/png'));
  }
  if (CAPTURE === 'orbit' || CAPTURE === 'all') {
    const N = +(Q.get('n') || 48);
    for (let i = 0; i < N; i++) {
      // giro em volta da vila; do lado da montanha a câmera vira e encara o rombo pelo corredor
      const a = (i / N) * TAU, c2 = Math.cos(2 * a);
      const da = a - Math.PI, w = Math.exp(-(da * da) / 0.3), wn = Math.exp(-(da * da) / 0.8);
      const rr = 104 + Math.sin(a * 3) * 5 - 18 * wn, eye = [Math.sin(a) * rr, 54 + 8 * c2 - 12 * wn, Math.cos(a) * rr];
      const d1 = norm(sub([0, 53, 0], eye)), d2 = norm(sub([0, 120, -470], eye));
      const y1 = Math.atan2(d1[0], d1[2]), y2 = Math.atan2(d2[0], d2[2]), dy = ((y2 - y1) % TAU + TAU) % TAU; // vira sempre para o mesmo lado
      const yaw = y1 + dy * w, pit = Math.asin(d1[1]) * (1 - w) + Math.asin(d2[1]) * w;
      view.eye = eye; view.target = add(eye, [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)]); view.fov = 64;
      render(20 + i * 0.3); await post(`orbit_${String(i).padStart(3, '0')}.jpg`, canvas.toDataURL('image/jpeg', 0.9));
    }
  }
  if (CAPTURE === 'bench') {
    setView(PRESETS[0]); render(0); await device.queue.onSubmittedWorkDone();
    const res = [];
    for (const k of [0, 2, 3, 4]) { setView(PRESETS[k]); const t0 = performance.now(); for (let i = 0; i < 40; i++) { render(i * 0.016); await device.queue.onSubmittedWorkDone(); } res.push(((performance.now() - t0) / 40).toFixed(2)); }
    await post('bench.txt', `${adapter.info?.vendor} ${adapter.info?.architecture} ms/frame(1600x900): ${res.join(' ')}`);
  }
  await post('done.txt', `ok verts=${V.length / 10} tris=${I.length / 3} folhas=${NLEAF} glows=${GLOW.length / 8}`);
} else {
  // ---------------- interação ----------------
  let tour = true, tourK = 0, tourT0 = 0, anim = null;
  // ?cine: só o passeio de câmera, sem HUD (usado pela contagem em /elysium/). ?k=N escolhe a primeira tomada.
  const CINE = Q.has('cine'); if (CINE) { document.getElementById('hud').style.display = 'none'; tourK = (+Q.get('k') || 0) % PRESETS.length; }
  const ease = (x) => x * x * (3 - 2 * x);
  const goTo = (k, now) => { anim = { from: { eye: [...view.eye], target: [...view.target], fov: view.fov }, to: PRESETS[k], t0: now, dur: CINE ? 4.5 : 2.2 }; };
  const keys = new Set();
  let drag = null;
  const stopTour = () => { tour = false; anim = null; };
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); stopTour(); });
  canvas.addEventListener('pointerup', () => (drag = null));
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = (e.clientX - drag.x) * 0.005, dy = (e.clientY - drag.y) * 0.005; drag = { x: e.clientX, y: e.clientY };
    const o = sub(view.eye, view.target), r = len(o); let yaw = Math.atan2(o[0], o[2]), pit = Math.asin(clamp(o[1] / r, -1, 1));
    yaw -= dx; pit = clamp(pit + dy, -0.6, 1.45);
    view.eye = add(view.target, [Math.sin(yaw) * Math.cos(pit) * r, Math.sin(pit) * r, Math.cos(yaw) * Math.cos(pit) * r]);
  });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); stopTour(); const o = sub(view.eye, view.target), r = clamp(len(o) * Math.exp(e.deltaY * 0.001), 4, 260); view.eye = add(view.target, scl(norm(o), r)); }, { passive: false });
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
      else if (!anim) { const o = sub(view.eye, view.target), a = dt * 0.035, c = Math.cos(a), s = Math.sin(a); view.eye = add(view.target, [o[0] * c - o[2] * s, o[1], o[0] * s + o[2] * c]); }
    }
    if (anim) {
      const k = ease(clamp((now - anim.t0) / anim.dur, 0, 1));
      view.eye = lerp(anim.from.eye, anim.to.eye, k); view.target = lerp(anim.from.target, anim.to.target, k); view.fov = anim.from.fov + (anim.to.fov - anim.from.fov) * k;
      if (k >= 1) anim = null;
    }
    if (keys.size) {
      const f = norm([view.target[0] - view.eye[0], 0, view.target[2] - view.eye[2]]), r = [-f[2], 0, f[0]], sp = 30 * dt * (keys.has('shift') ? 3 : 1);
      let m = [0, 0, 0];
      if (keys.has('w')) m = add(m, f); if (keys.has('s')) m = sub(m, f); if (keys.has('d')) m = add(m, r); if (keys.has('a')) m = sub(m, r);
      if (keys.has('e')) m[1] += 1; if (keys.has('q')) m[1] -= 1;
      m = scl(m, sp); view.eye = add(view.eye, m); view.target = add(view.target, m);
    }
    // limites do mapa
    const hr = Math.hypot(view.eye[0], view.eye[2]);
    if (hr > 160) { const k = 160 / hr, d = [view.eye[0] * (k - 1), 0, view.eye[2] * (k - 1)]; view.eye = add(view.eye, d); view.target = add(view.target, d); }
    const gmin = groundH(view.eye[0], view.eye[2]) + 1.2; if (view.eye[1] < gmin) view.eye[1] = gmin; if (view.eye[1] > 220) view.eye[1] = 220;
    render(now, (frameN++ & 1) === 0); // sombra a cada 2 quadros (o balanço do vento é lento)
    if (CINE && frameN === 3) parent.postMessage('mapa-pronto', location.origin); // shaders prontos: a contagem pode mostrar
    fN++; fT += dt; if (fT > 0.5) { fpsEl.textContent = `${Math.round(fN / fT)} fps`; fN = 0; fT = 0; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
