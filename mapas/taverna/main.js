// A Tartaruga Celestial — taverna de aventureiros no casco de uma tartaruga que vaga por um oceano de nuvens.
// Cel shading em WebGPU puro (sem engines, sem bibliotecas).
const Q = new URLSearchParams(location.search);
const CAPTURE = Q.get('capture'); // 'shots' | 'orbit' | 'bench'
const canvas = document.getElementById('c');
const post = (name, body) => fetch('/save?dir=taverna&name=' + name, { method: 'POST', body });
const fail = (m) => { const e = document.getElementById('err'); e.style.display = 'grid'; e.textContent = m; if (CAPTURE) post('error.txt', m); throw new Error(m); };
addEventListener('error', (e) => CAPTURE && post('error.txt', String(e.message)));

// vértice: pos3 nrm3 col3 mat1. mat = id + fração (animação: >0.5 voo serpenteante, folhas balançam, nadadeiras remam, nuvens respiram)
const PLAIN = 0, LEAF = 1, EMIT = 2, GROUND = 3, ROCK = 4, STONE = 5, METAL = 6, WOOD = 7, CLOUD = 8, SHELL = 9, SKIN = 10, ROOF = 11;
const V = [], I = [], GLOW = [], SMOKE = [];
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
// referencial local: U é o "para cima" de quem mora ali (nas ilhas invertidas, U aponta para baixo)
function frame(o, U, yaw) {
  const X = [Math.cos(yaw), 0, Math.sin(yaw)], Z = cross(X, U);
  const P = (x, y, z) => add(add(add(o, scl(X, x)), scl(U, y)), scl(Z, z));
  return { o, U, X, Z, P };
}
const fbox = (F, x, y, z, hx, hy, hz, col, mat = PLAIN) => box(F.P(x, y, z), scl(F.X, hx), scl(F.U, hy), scl(F.Z, hz), col, mat);
const fcyl = (F, a, b, r, sides, col, mat = PLAIN) => cyl(F.P(...a), F.P(...b), r, sides, col, mat);
const fcone = (F, b, r, h, sides, col, mat = PLAIN) => spike(F.P(...b), F.P(b[0], b[1] + h, b[2]), r, sides, col, mat);
function blob(c, s, ico, col, mat, amp = 0, seed = 0, rot = ID) {
  const base = V.length / 10;
  for (const p of ico.P) {
    const d = 1 + amp * (noise3(p[0] * 1.9 + seed, p[1] * 1.9 + c[1] * 0.1, p[2] * 1.9 - seed) - 0.5) * 2;
    const wp = add(c, rot([p[0] * s[0] * d, p[1] * s[1] * d, p[2] * s[2] * d]));
    vert(wp, rot(norm([p[0] / s[0], p[1] / s[1], p[2] / s[2]])), colAt(col, wp), mat);
  }
  for (const f of ico.F) I.push(base + f[0], base + f[1], base + f[2]);
}
// sólido de revolução. prof: [r, y, amp, jag, cor]; normal aproximada pela tangente do perfil
function lathe(c, prof, NS, seed, rot, mat) {
  const v0 = V.length / 10, i0 = I.length, K = prof.length;
  for (let k = 0; k < K; k++) {
    const [r, y, amp, jag, col] = prof[k], a0 = prof[Math.max(k - 1, 0)], a1 = prof[Math.min(k + 1, K - 1)];
    const nr = a1[1] - a0[1], ny = -(a1[0] - a0[0]);
    for (let s = 0; s < NS; s++) {
      const a = (s / NS) * TAU, ca = Math.cos(a), sa = Math.sin(a);
      const n1 = noise3(ca * 1.5 + seed, k * 0.6 + seed * 0.3, sa * 1.5 - seed) - 0.5, n2 = noise3(ca * 4.1 - seed, k * 1.4, sa * 4.1 + seed) - 0.5;
      const rr = r * (1 + amp * (n1 * 1.7 + n2 * 0.9)), yy = y + jag * n2 * 2;
      vert(add(c, rot([ca * rr, yy, sa * rr])), rot(norm([ca * nr, ny, sa * nr])), col, mat);
    }
  }
  for (let k = 0; k < K - 1; k++) for (let s = 0; s < NS; s++) {
    const a = v0 + k * NS + s, b = v0 + k * NS + ((s + 1) % NS);
    I.push(a, a + NS, b, b, a + NS, b + NS);
  }
  smoothNormals(v0, i0);
}
const ICO3 = icosphere(3);
const UP = [0, 1, 0];
const ring = (c, n, R0, r, col, mat, seg = 24, sides = 6) => { // aro tubular no plano perpendicular a n
  n = norm(n); const a = norm(cross(Math.abs(n[1]) < 0.9 ? UP : [1, 0, 0], n)), b = cross(n, a), pts = [];
  for (let k = 0; k <= seg; k++) { const t = (k / seg) * TAU; pts.push(add(c, add(scl(a, Math.cos(t) * R0), scl(b, Math.sin(t) * R0)))); }
  tube(pts, pts.map(() => r), sides, col, mat, false);
};
const onE = (c, s, d) => { // ponto e normal na superfície de um elipsoide (coordenadas locais)
  d = norm(d); const t = 1 / Math.hypot(d[0] / s[0], d[1] / s[1], d[2] / s[2]), p = add(c, scl(d, t));
  return { p, n: norm([(p[0] - c[0]) / s[0] ** 2, (p[1] - c[1]) / s[1] ** 2, (p[2] - c[2]) / s[2] ** 2]) };
};
const faceYaw = (p, q) => Math.atan2(-(q[0] - p[0]), q[2] - p[2]); // yaw que faz o +Z do frame olhar de p para q
const at = (F, x, y, z, lx, lz) => { const p = F.P(x, y, z), q = F.P(lx, y, lz); return frame(p, UP, faceYaw(p, q)); };

// ---------------- paleta ----------------
const WOODC = [0.62, 0.43, 0.3], WOODD = [0.38, 0.25, 0.19], WOODL = [0.8, 0.62, 0.42], BARREL = [0.62, 0.38, 0.24];
const STONEC = [0.78, 0.74, 0.7], STONED = [0.6, 0.57, 0.58], PLASTER = [0.97, 0.91, 0.78], BEAM = [0.36, 0.23, 0.18];
const ROOFR = [0.84, 0.38, 0.3], ROOFB = [0.32, 0.46, 0.76], ROOFP = [0.58, 0.38, 0.74], VERM = [0.88, 0.28, 0.24], ROOFG = [0.4, 0.46, 0.54];
const GOLD = [0.99, 0.79, 0.36], BRASS = [0.9, 0.7, 0.34], IRON = [0.3, 0.3, 0.36], STEEL = [0.66, 0.7, 0.76], LEATHER = [0.5, 0.3, 0.2];
const WIN = [1.0, 0.84, 0.52], WARM = [1.0, 0.72, 0.4], DOOR = [0.45, 0.27, 0.2], SHUT = [0.3, 0.58, 0.56];
const GRASS = [0.52, 0.76, 0.44], GRASSD = [0.4, 0.64, 0.4], SHELLC = [0.26, 0.47, 0.64], SKINC = [0.56, 0.8, 0.7];
const CLOTH = [[0.78, 0.28, 0.28], [0.26, 0.44, 0.72], [0.88, 0.66, 0.26], [0.3, 0.62, 0.46], [0.58, 0.34, 0.64], [0.92, 0.88, 0.8], [0.9, 0.5, 0.3]];
const SKINS = [[0.96, 0.8, 0.66], [0.82, 0.6, 0.46], [0.6, 0.42, 0.3], [0.99, 0.86, 0.74]];
const HAIR = [[0.3, 0.2, 0.16], [0.86, 0.64, 0.3], [0.62, 0.3, 0.2], [0.18, 0.16, 0.2], [0.9, 0.88, 0.84]];
const PANTS = [[0.3, 0.26, 0.3], [0.36, 0.3, 0.24], [0.24, 0.3, 0.4]];
const PARCH = [[0.97, 0.9, 0.7], [0.93, 0.84, 0.64], [0.99, 0.95, 0.82]], INK = [0.25, 0.18, 0.16];
const PINK = [[1.0, 0.72, 0.82], [0.98, 0.62, 0.76], [1.0, 0.82, 0.88]];
const ROCKC = [[0.86, 0.66, 0.52], [0.8, 0.6, 0.56], [0.74, 0.62, 0.66]];
const LIGHTS = [[1.0, 0.86, 0.46], [1.0, 0.6, 0.66], [0.62, 0.92, 1.0], [0.8, 1.0, 0.6]];

// ---------------- tartaruga ----------------
const TS = (v) => [v[0], v[1], v[2] * 1.22];
const SHP = [[0.01, 8], [55, 10], [78, 18], [83, 22], [79, 27], [69, 35], [56, 41.5], [42, 45.5], [22, 47], [0.01, 47.4]];
const shellY = (r) => { const P = SHP.slice(3); for (let k = 0; k < P.length - 1; k++) { const [r0, y0] = P[k], [r1, y1] = P[k + 1]; if (r <= r0 && r >= r1) return mix(y0, y1, (r0 - r) / (r0 - r1)); } return r > 83 ? 22 : 47.4; };
const CAP = [[0.01, 47.75], [12, 47.62], [22, 47.32], [32, 46.75], [42, 45.85], [50, 44.55], [54, 43.4], [55.5, 41.2]];
const gy = (x, z) => { const r = Math.hypot(x, z / 1.22); for (let k = 0; k < CAP.length - 1; k++) if (r <= CAP[k + 1][0]) return mix(CAP[k][1], CAP[k + 1][1], (r - CAP[k][0]) / (CAP[k + 1][0] - CAP[k][0])); return 41; };
const gyP = (x, z) => [x, gy(x, z), z];

// ---------------- câmeras (definidas cedo: nuvens e detritos evitam a lente) ----------------
const FLY = [ // Nopoms em voo: posição, rumo, cores
  { p: [104, 63, -9], to: [190, 76, -40], col: [0.99, 0.62, 0.52], mane: [0.98, 0.9, 0.5], bl: [0.3, 0.5, 0.8] },
  { p: [62, 58, 104], to: [120, 56, 150], col: [0.64, 0.56, 1.0], mane: [0.98, 0.62, 0.74], bl: [0.85, 0.3, 0.3] },
  { p: [-104, 70, -60], to: [-200, 70, -40], col: [1.0, 0.8, 0.3], mane: [0.94, 0.46, 0.36], bl: [0.3, 0.62, 0.5] },
];
const LS = frame([-150, 63, 60], UP, faceYaw([-150, 0, 60], [0, 0, 0])); // ilha de poções (chegada)
FLY.push({ p: LS.P(2.5, 2.2, 21), to: LS.P(2.5, 2.2, 0), col: [0.46, 0.86, 0.72], mane: [1.0, 0.58, 0.66], bl: [0.86, 0.3, 0.3] });
FLY.forEach((f) => (f.yaw = Math.atan2(f.to[0] - f.p[0], f.to[2] - f.p[2])));
const F0 = FLY[0], fw0 = [Math.sin(F0.yaw), 0, Math.cos(F0.yaw)];
const sd0 = [Math.cos(F0.yaw), 0, -Math.sin(F0.yaw)];
const PRESETS = [
  { name: 'Chegada à ilha de poções', eye: LS.P(31, 8.6, 25), target: LS.P(0, 9.8, 11), fov: 56 },
  { name: 'Taverna', eye: [8, 55, 42], target: [-2, 54, -10], fov: 56 },
  { name: 'Bar', eye: [-3.2, 50.4, 3.6], target: [-10.5, 49.5, -3.2], fov: 60 },
  { name: 'Palco', eye: [11.5, 50.7, 7.8], target: [9.0, 50.3, -1.2], fov: 52 },
  { name: 'Quadro de missões', eye: [-16.2, 50.6, 6.0], target: [-24, 49.6, 1.9], fov: 58 },
  { name: 'Estábulo dos Nopoms', eye: [29, 52.4, -25], target: [44, 49.2, -6], fov: 58 },
];
function orbitPose(i, N) { // giro 360: passa perto das ilhas-loja; na frente mergulha até o gramado diante da taverna
  const a = (i / N) * TAU, da = Math.atan2(Math.sin(a), Math.cos(a)), wd = Math.exp(-(da * da) / 0.18);
  const rr = mix(238 + 14 * Math.sin(3 * a), 58, wd), y = mix(92 + 18 * Math.sin(2 * a + 0.5), 60, wd);
  return { eye: [Math.sin(a) * rr, y, Math.cos(a) * rr], target: lerp([0, 40, 0], [0, 51, -8], wd), fov: 58 };
}
const CAMSEG = [...PRESETS, ...Array.from({ length: 72 }, (_, i) => orbitPose(i, 72))].map((c) => { const d = sub(c.target, c.eye), L = len(d); return [c.eye, add(c.eye, scl(d, Math.min(260, L) / L))]; });
const segD = (p, a, b) => { const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1); return len(sub(p, add(a, scl(ab, t)))); };
const nearCam = (p, r) => CAMSEG.some(([a, b]) => segD(p, a, b) < r);

// casco: escudos hexagonais no shader; plastrão creme por baixo
lathe([0, 0, 0], SHP.map(([r, y], k) => [r, y, 0.004, 0, k < 2 ? [0.9, 0.84, 0.66] : SHELLC]), 72, 3.1, TS, SHELL);
{ const pts = []; for (let k = 0; k <= 72; k++) { const a = (k / 72) * TAU; pts.push([Math.cos(a) * 83.4, 22, Math.sin(a) * 83.4 * 1.22]); } tube(pts, pts.map(() => 1.9), 8, [0.2, 0.36, 0.52], SHELL, false); }
// gramado no topo do casco (perfil de fora para dentro)
lathe([0, 0, 0], [...CAP].reverse().map(([r, y], k) => [r, y, k < 3 ? 0.025 : 0.006, k < 3 ? 0.2 : 0.04, k < 2 ? GRASSD : GRASS]), 72, 7.7, TS, GROUND);
// corpo, pescoço, cabeça, nadadeiras e cauda
blob([0, 10, 0], [72, 16, 88], ICO3, SKINC, SKIN, 0.02, 1);
tube([[0, 12, 76], [0, 15.5, 97], [0, 20.5, 112]], [13, 11, 9.5], 22, SKINC, SKIN, false);
const HC = [0, 24, 124], HS = [15, 12, 17];
blob(HC, HS, ICO3, SKINC, SKIN, 0.012, 2);
function eyeAt(E, r, upv, mo = 0) { // olho fofo: esclera, pupila grande e brilho
  blob(add(E.p, scl(E.n, -r * 0.3)), [r, r * 1.12, r], ICO2, [0.99, 0.98, 0.96], PLAIN + mo);
  const pc = add(E.p, scl(E.n, r * 0.05));
  blob(pc, [r * 0.78, r * 0.86, r * 0.78], ICO2, [0.12, 0.1, 0.17], PLAIN + mo);
  const h = add(add(pc, scl(E.n, r * 0.7)), scl(upv, r * 0.32));
  blob(h, [r * 0.22, r * 0.24, r * 0.22], ICO1, [1, 1, 1], EMIT + mo);
  blob(add(add(pc, scl(E.n, r * 0.74)), scl(upv, -r * 0.3)), [r * 0.1, r * 0.1, r * 0.1], ICO1, [1, 1, 1], EMIT + mo);
}
for (const sg of [-1, 1]) {
  eyeAt(onE(HC, HS, [sg * 0.47, 0.4, 0.78]), 3.4, UP);
  const ck = onE(HC, HS, [sg * 0.66, -0.1, 0.72]); blob(add(ck.p, scl(ck.n, -0.7)), [2.3, 1.2, 2.3], ICO2, [0.99, 0.64, 0.68], PLAIN);
}
{ const pts = []; for (let k = 0; k <= 8; k++) { const a = -0.36 + (k / 8) * 0.72, E = onE(HC, HS, [a, -0.3 + a * a * 1.1, 0.93]); pts.push(add(E.p, scl(E.n, 0.1))); } tube(pts, pts.map(() => 0.5), 6, [0.24, 0.14, 0.16], PLAIN, true); }
{ const E = onE(HC, HS, [0, 0.8, 0.6]); blob(add(E.p, scl(E.n, 0.05)), [1.6, 0.5, 1.2], ICO1, GOLD, EMIT); glow(add(E.p, scl(E.n, 1.2)), 5, GOLD, 0.5); }
for (const sg of [-1, 1]) {
  blob([sg * 64, 12, 58], [36, 3.5, 13], ICO2, SKINC, SKIN + 0.4, 0.05, 3 + sg, rotXZ(0, sg * 0.15, sg * 0.5));
  blob([sg * 55, 8, -60], [24, 3.5, 10], ICO2, SKINC, SKIN + 0.4, 0.05, 5 + sg, rotXZ(0, sg * 0.12, -sg * 0.5));
}
spike([0, 9, -94], [0, 6, -114], 6, 10, SKINC, SKIN);
// cristais estelares crescendo na encosta do casco
for (let k = 0; k < 15; k++) {
  const a = 0.4 + (k / 15) * (TAU - 0.8) + (R() - 0.5) * 0.2, r = 60 + R() * 16, p = [Math.cos(a) * r, shellY(r) - 0.6, Math.sin(a) * r * 1.22];
  const out = norm([Math.cos(a), 1.1, Math.sin(a)]), c = k % 3 ? [1.0, 0.86, 0.46] : [0.6, 0.94, 1.0];
  for (let j = 0; j < 3; j++) { const d = norm(add(out, [(R() - 0.5) * 0.8, R() * 0.3, (R() - 0.5) * 0.8])), l = (j ? 2.6 : 4.2) + R(), m = add(p, scl(d, l * 0.4)), w = j ? 0.7 : 1.0; spike(m, add(p, scl(d, l * 1.5)), w * 1.5, 6, c, EMIT); spike(m, add(p, scl(d, -0.4)), w * 1.5, 6, c, EMIT); }
  glow(add(p, scl(out, 2.2)), 7, c, 0.55);
}

// ---------------- oceano de nuvens ----------------
const cloudH = (x, z) => { const n = fbm(x * 0.005 + 3, z * 0.005, 3), m = noise3(x * 0.018, 3.3, z * 0.018), rt = Math.hypot(x, (z - 10) / 1.25); return (n - 0.45) * 34 + m * m * 22 - 6 + 14 * Math.exp(-((rt / 110) ** 2)); };
{
  const N = 200, S = 1600, v0 = V.length / 10, mp = (u) => S * (0.33 * u + 0.67 * u * u * u);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = mp(-1 + (2 * i) / N), z = mp(-1 + (2 * j) / N), y = cloudH(x, z), e = 2;
    vert([x, y, z], norm([cloudH(x - e, z) - cloudH(x + e, z), 2 * e, cloudH(x, z - e) - cloudH(x, z + e)]), [1, 1, 1], CLOUD);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = v0 + j * (N + 1) + i; I.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
}
function billow(c, s, n, seed, ico = ICO2) { // cúmulo: bolhas achatadas que "respiram"
  for (let k = 0; k < n; k++) {
    const a = seed * 7.1 + k * 2.4, d = k ? s * (0.5 + 0.4 * R()) : 0, sz = s * (k ? 0.42 + 0.35 * R() : 0.72);
    const p = [c[0] + Math.cos(a) * d, c[1] + sz * 0.2, c[2] + Math.sin(a) * d];
    if (nearCam(p, sz + 8)) continue;
    blob(p, [sz, sz * 0.6, sz], ico, [1, 1, 1], CLOUD + 0.3, 0.12, seed + k);
  }
}
// nuvens abraçando o casco (a tartaruga nada afundada), onda de proa e esteira em V contínua
for (let k = 0; k < 34; k++) { const a = (k / 34) * TAU + R() * 0.12; if (Math.abs(a - Math.PI / 2) < 0.32 || R() < 0.2) continue; const o = (R() - 0.3) * 18, x = Math.cos(a) * (89 + o), z = Math.sin(a) * (110 + o * 1.2); billow([x, Math.max(cloudH(x, z), 16) - 2 + R() * 5, z], 9 + R() ** 2 * 18, 2 + ((R() * 3) | 0), k + 0.5); }
for (let k = 0; k < 170; k++) { const a = R() * TAU, r = 280 + R() ** 0.8 * 700, x = Math.cos(a) * r, z = Math.sin(a) * r; if (nearCam([x, 40, z], 50)) continue; billow([x, cloudH(x, z) - 6 + R() * 10, z], 16 + R() ** 2 * 40, 2 + ((R() * 3) | 0), k + 400.5, ICO1); }
for (let k = 0; k < 120; k++) { const a = R() * TAU, r = 140 + R() ** 1.4 * 420, x = Math.cos(a) * r, z = Math.sin(a) * r * 1.1; if (nearCam([x, 40, z], 40)) continue; billow([x, cloudH(x, z) - 5 + R() * 8, z], 8 + R() ** 2 * 30, 2 + ((R() * 4) | 0), k + 200.5, ICO1); }
for (let k = 0; k < 13; k++) { const t = k / 12 - 0.5, x = t * 80 + (R() - 0.5) * 6, z = 150 + Math.abs(t) * -40 + R() * 6; billow([x, cloudH(x, z) + 3, z], 14 + R() * 8, 4, k + 40.5); }
for (const sd of [-1, 1]) for (let k = 0; k < 30; k++) { const t = k / 29, z = -100 - t * 560 + (R() - 0.5) * 14, x = sd * (60 + t * 240 + (R() - 0.5) * 16); billow([x, cloudH(x, z) + 2 + (1 - t) * 4, z], 14 + t * 30 + R() * 6, 3 + ((R() * 3) | 0), k * 1.7 + sd * 21); }
for (let k = 0; k < 8; k++) { const z = -125 - k * 40, x = (R() - 0.5) * 50; billow([x, cloudH(x, z) - 4, z], 8 + R() * 8, 3, k + 70); }
for (let k = 0; k < 95; k++) { // cúmulos distantes
  const a = R() * TAU, r = 300 + R() ** 0.8 * 900, x = Math.cos(a) * r, z = Math.sin(a) * r;
  billow([x, cloudH(x, z) - 2, z], 18 + R() * 34, 4 + ((R() * 4) | 0), k + 3.3, r > 600 ? ICO1 : ICO2);
}

// ---------------- pessoas ----------------
function person(G, role = '', o = {}) {
  const sc = o.sc || 0.95 + R() * 0.12, cl = o.col || pick(CLOTH), sk = pick(SKINS), hr = pick(HAIR), pa = pick(PANTS), BOOT = [0.32, 0.22, 0.18];
  const sit = !!o.sit, dy = sit ? -0.2 : 0, hy = 1.68 + dy, hk = 1.25, sh = sc * hk, HT = hy - 0.22;
  const P = (x, y, z) => (y > HT ? G.P(x * hk * sc, (hy + (y - hy) * hk) * sc, z * hk * sc) : G.P(x * sc, y * sc, z * sc));
  const B = (x, y, z, hx, hy, hz, c, m = PLAIN) => box(P(x, y, z), scl(G.X, hx * sc), scl(G.U, hy * sc), scl(G.Z, hz * sc), c, m);
  const C = (a, b, r, c, m = PLAIN, s = 8) => cyl(P(...a), P(...b), r * (a[1] > HT ? sh : sc), s, c, m);
  const T = (pts, rr, c, m = PLAIN) => tube(pts.map((q) => P(...q)), rr.map((r) => r * (pts[0][1] > HT ? sh : sc)), 7, c, m, true);
  if (sit) for (const s of [-1, 1]) { B(s * 0.13, 0.62, 0.2, 0.1, 0.09, 0.23, pa); B(s * 0.13, 0.32, 0.42, 0.09, 0.3, 0.09, pa); B(s * 0.13, 0.08, 0.48, 0.1, 0.08, 0.15, BOOT); }
  else if (role !== 'mage') for (const s of [-1, 1]) { B(s * 0.13, 0.44, 0, 0.09, 0.4, 0.1, pa); B(s * 0.13, 0.08, 0.04, 0.11, 0.08, 0.15, BOOT); }
  const fat = role === 'barkeep' ? 1.25 : 1;
  T([[0, 0.78 + dy, 0], [0, 1.08 + dy, 0], [0, 1.38 + dy, 0]], [0.27 * fat, 0.27 * fat, 0.2], cl);
  C([0, 0.8 + dy, 0], [0, 0.9 + dy, 0], 0.28 * fat, [0.34, 0.22, 0.16]);
  const fwd = o.arms || role === 'bard' || role === 'drummer';
  for (const s of [-1, 1]) {
    if (fwd) { T([[s * 0.3, 1.3 + dy, 0], [s * 0.3, 1.05 + dy, 0.12], [s * 0.18, 1.0 + dy, 0.4]], [0.075, 0.07, 0.065], cl); blob(P(s * 0.17, 1.0 + dy, 0.44), [0.075 * sc, 0.075 * sc, 0.075 * sc], ICO1, sk, PLAIN); }
    else { B(s * 0.32 * fat, 1.08 + dy, 0, 0.07, 0.27, 0.08, cl); blob(P(s * 0.32 * fat, 0.78 + dy, 0), [0.075 * sc, 0.075 * sc, 0.075 * sc], ICO1, sk, PLAIN); }
  }
  blob(P(0, hy, 0), [0.24 * sh, 0.26 * sh, 0.24 * sh], ICO2, sk, PLAIN);
  for (const s of [-1, 1]) { blob(P(s * 0.09, hy + 0.0, 0.205), [0.05 * sh, 0.066 * sh, 0.04 * sh], ICO1, [0.12, 0.1, 0.14], PLAIN); blob(P(s * 0.08, hy + 0.025, 0.24), [0.017 * sh, 0.017 * sh, 0.012 * sh], ICO1, [1, 1, 1], EMIT); blob(P(s * 0.15, hy - 0.065, 0.175), [0.045 * sh, 0.028 * sh, 0.03 * sh], ICO1, [1.0, 0.62, 0.62], PLAIN); }
  blob(P(0, hy - 0.11, 0.215), [0.045 * sh, 0.016 * sh, 0.02 * sh], ICO1, [0.42, 0.16, 0.18], PLAIN);
  const hat = { warrior: 1, mage: 1, rogue: 1, bard: 1, keeper: 1, merchant: 1, ranger: 1 }[role];
  if (!hat || role === 'merchant' || role === 'bard') blob(P(0, hy + 0.08, -0.05), [0.262 * sh, 0.235 * sh, 0.255 * sh], ICO2, hr, PLAIN);
  if (role === 'warrior') {
    blob(P(0, hy + 0.08, -0.02), [0.275 * sh, 0.22 * sh, 0.27 * sh], ICO2, STEEL, METAL);
    for (const s of [-1, 1]) spike(P(s * 0.22, hy + 0.14, 0), P(s * 0.42, hy + 0.36, -0.05), 0.06 * sh, 6, [0.96, 0.92, 0.82]);
    C([0, 1.1 + dy, -0.24], [0, 1.1 + dy, -0.31], 0.36, pick([[0.78, 0.26, 0.26], [0.26, 0.44, 0.72]]), PLAIN, 14); C([0, 1.1 + dy, -0.3], [0, 1.1 + dy, -0.36], 0.1, GOLD, METAL);
    B(-0.36, 0.62 + dy, 0.02, 0.035, 0.36, 0.07, [0.4, 0.26, 0.2]); B(-0.36, 1.0 + dy, 0.02, 0.03, 0.06, 0.16, GOLD, METAL);
  } else if (role === 'mage') {
    T([[0, 0.02, 0], [0, 0.7, 0], [0, 1.22 + dy, 0]], [0.46, 0.34, 0.24], cl);
    T([[0, hy + 0.12, 0], [0.04, hy + 0.45, -0.06], [0.16, hy + 0.78, -0.22]], [0.3, 0.17, 0.02], cl);
    C([0, hy + 0.1, 0], [0, hy + 0.14, 0], 0.42, cl, PLAIN, 14);
    C([0.42, 0, 0.12], [0.42, 2.15, 0.12], 0.035, WOODD); blob(P(0.42, 2.25, 0.12), [0.12 * sc, 0.12 * sc, 0.12 * sc], ICO1, [0.6, 0.94, 1.0], EMIT); glow(P(0.42, 2.25, 0.12), 1.4, [0.6, 0.9, 1.0], 0.7);
  } else if (role === 'rogue') {
    blob(P(0, hy + 0.04, -0.07), [0.3 * sh, 0.31 * sh, 0.3 * sh], ICO2, [0.26, 0.3, 0.3], PLAIN);
    B(0, 0.98 + dy, -0.27, 0.3, 0.58, 0.03, [0.26, 0.3, 0.3]);
  } else if (role === 'ranger') {
    T([[0, hy + 0.12, -0.02], [0, hy + 0.3, -0.06], [0, hy + 0.5, -0.16]], [0.27, 0.16, 0.02], [0.3, 0.52, 0.3]);
    blob(P(0, hy + 0.05, -0.06), [0.26 * sh, 0.2 * sh, 0.26 * sh], ICO1, hr, PLAIN);
    C([-0.14, 0.95 + dy, -0.27], [0.08, 1.6 + dy, -0.3], 0.08, LEATHER);
    for (let k = 0; k < 3; k++) spike(P(0.03 + k * 0.03, 1.55 + dy, -0.3), P(0.06 + k * 0.05, 1.8 + dy, -0.32), 0.04 * sc, 4, [0.95, 0.95, 0.9]);
    const bw = []; for (let k = 0; k <= 8; k++) { const t = -1 + k / 4; bw.push([0.1 + t * 0.05, 1.1 + dy + t * 0.6, -0.33 - (1 - t * t) * 0.16]); } T(bw, bw.map(() => 0.025), WOODD);
  } else if (role === 'barkeep') {
    B(0, 0.9 + dy, 0.31, 0.24, 0.42, 0.02, [0.96, 0.94, 0.9]);
    blob(P(0, hy - 0.07, 0.21), [0.11 * sh, 0.035 * sh, 0.04 * sh], ICO1, hr, PLAIN);
  } else if (role === 'bard') {
    C([0, hy + 0.13, 0], [0, hy + 0.17, 0], 0.38, cl, PLAIN, 14); blob(P(0, hy + 0.2, 0), [0.22 * sh, 0.13 * sh, 0.22 * sh], ICO1, cl, PLAIN);
    T([[0.15, hy + 0.2, -0.05], [0.3, hy + 0.48, -0.2], [0.24, hy + 0.66, -0.42]], [0.05, 0.06, 0.02], [0.98, 0.42, 0.36]);
    blob(P(0.05, 1.0 + dy, 0.33), [0.2 * sc, 0.24 * sc, 0.07 * sc], ICO1, WOODL, WOOD); C([0.05, 1.08 + dy, 0.36], [-0.34, 1.42 + dy, 0.36], 0.035, WOODD);
  } else if (role === 'drummer') {
    C([0, 0.5, 0.48], [0, 0.95, 0.48], 0.3, [0.82, 0.26, 0.24], PLAIN, 12); C([0, 0.95, 0.48], [0, 0.98, 0.48], 0.3, [0.96, 0.92, 0.84], PLAIN, 12);
    blob(P(0, hy + 0.06, -0.03), [0.26 * sh, 0.2 * sh, 0.26 * sh], ICO1, [0.86, 0.3, 0.3], PLAIN);
  } else if (role === 'keeper') {
    blob(P(0, hy + 0.07, -0.03), [0.27 * sh, 0.22 * sh, 0.27 * sh], ICO2, LEATHER, PLAIN);
    for (const s of [-1, 1]) { cyl(P(s * 0.09, hy + 0.17, 0.19), P(s * 0.09, hy + 0.2, 0.25), 0.075 * sh, 10, BRASS, METAL); cyl(P(s * 0.09, hy + 0.18, 0.22), P(s * 0.09, hy + 0.21, 0.26), 0.05 * sh, 10, [0.7, 0.92, 1.0], EMIT); }
    C([0, 1.36 + dy, 0], [0, 1.44 + dy, 0], 0.22, [0.86, 0.26, 0.26]); B(0.12, 1.15 + dy, -0.22, 0.07, 0.22, 0.03, [0.86, 0.26, 0.26]);
  } else if (role === 'merchant') {
    T([[0, hy + 0.12, 0], [0, hy + 0.2, 0], [0, hy + 0.38, 0]], [0.55, 0.3, 0.04], [0.96, 0.84, 0.46]);
    B(0, 0.9 + dy, 0.29, 0.22, 0.4, 0.02, [0.62, 0.78, 0.5]);
  }
}
const tankard = (p) => { cyl(p, add(p, [0, 0.26, 0]), 0.1, 8, WOODL, WOOD); cyl(add(p, [0, 0.03, 0]), add(p, [0, 0.06, 0]), 0.11, 8, BRASS, METAL); blob(add(p, [0, 0.28, 0]), [0.1, 0.05, 0.1], ICO1, [1, 0.98, 0.92], PLAIN); };
const candle = (p, s = 1) => { cyl(p, add(p, [0, 0.28 * s, 0]), 0.06 * s, 6, [0.98, 0.94, 0.84]); blob(add(p, [0, 0.36 * s, 0]), [0.05 * s, 0.09 * s, 0.05 * s], ICO1, [1, 0.84, 0.46], EMIT); glow(add(p, [0, 0.38 * s, 0]), 1.1 * s, WARM, 0.55); };
function lantern(F, x, z, h = 2.6, y0 = 0) {
  fcyl(F, [x, y0 - 0.3, z], [x, y0 + h, z], 0.08, 6, IRON, METAL);
  fbox(F, x, y0 + h + 0.3, z, 0.22, 0.28, 0.22, WIN, EMIT); fbox(F, x, y0 + h + 0.64, z, 0.3, 0.07, 0.3, IRON, METAL);
  glow(F.P(x, y0 + h + 0.3, z), 2.6, WARM, 0.6);
}
function gableRoof(F, cx, cz, w, d, h, col, fill, over = 0.55) { // cumeeira ao longo de X, altura d/2
  for (const sg of [-1, 1]) {
    const E = F.P(cx, h - 0.1, cz + sg * (d / 2 + 0.7)), Tp = F.P(cx, h + d * 0.5, cz), sl = scl(sub(Tp, E), 0.5);
    box(lerp(E, Tp, 0.5), scl(F.X, w / 2 + over), sl, scl(norm(cross(sl, F.X)), 0.16), col, ROOF);
  }
  cyl(F.P(cx - w / 2 - over, h + d * 0.5 + 0.08, cz), F.P(cx + w / 2 + over, h + d * 0.5 + 0.08, cz), 0.26, 8, scl(col, 0.7), ROOF);
  if (fill) for (const sg of [-1, 1]) box(F.P(cx + sg * (w / 2 - 0.15), h, cz), scl(F.X, 0.15), scl(add(F.U, F.Z), d / 4), scl(sub(F.U, F.Z), d / 4), fill, PLAIN);
}
function win(F, x, y, z, o = {}) { // janela com vidro quente, caixilho, venezianas e floreira (frente +Z do frame)
  const hw = o.hw || 0.75, hh = o.hh || 1.0;
  fbox(F, x, y, z + 0.04, hw, hh, 0.06, WIN, EMIT);
  fbox(F, x, y, z + 0.12, 0.06, hh, 0.04, BEAM, WOOD); fbox(F, x, y + hh * 0.15, z + 0.12, hw, 0.05, 0.04, BEAM, WOOD);
  for (const s of [-1, 1]) { fbox(F, x + s * (hw + 0.1), y, z + 0.1, 0.1, hh + 0.12, 0.08, BEAM, WOOD); fbox(F, x, y + s * (hh + 0.06), z + 0.1, hw + 0.18, 0.1, 0.1, BEAM, WOOD); }
  glow(F.P(x, y, z + 0.7), 2.2 + hw, WARM, 0.32);
  if (o.shut !== false) for (const s of [-1, 1]) fbox(F, x + s * (hw + 0.62), y, z + 0.14, 0.42, hh, 0.05, o.sc || SHUT, WOOD);
  if (o.flowers !== false) {
    fbox(F, x, y - hh - 0.3, z + 0.32, hw + 0.2, 0.2, 0.24, WOODD, WOOD);
    for (let k = 0; k < 6; k++) { const fx = x - hw + (k / 5) * hw * 2; blob(F.P(fx, y - hh - 0.02, z + 0.36), [0.2, 0.16, 0.18], ICO1, k % 2 ? [0.4, 0.66, 0.36] : pick([[1, 0.5, 0.6], [0.98, 0.34, 0.36], [1, 0.84, 0.36]]), LEAF + 0.05, 0.3, k + x); }
  }
}

// ---------------- a taverna ----------------
const F = frame([0, gy(0, -14), -14], UP, 0);
const Fb = frame(F.o, UP, Math.PI), Fr = frame(F.o, UP, -Math.PI / 2), Fl = frame(F.o, UP, Math.PI / 2);
const fb = (x, y, z, hx, hy, hz, c, m = PLAIN) => fbox(F, x, y, z, hx, hy, hz, c, m);
fb(0, -0.9, 0, 13.6, 1.1, 8.6, STONED, STONE);
fb(0, 2.2, 0, 13, 2.2, 8, STONEC, STONE);
fb(0, 7.6, 0, 13.5, 3.15, 8.5, PLASTER);
for (const y of [4.55, 10.62]) { fb(0, y, 8.56, 13.62, 0.2, 0.09, BEAM, WOOD); fb(0, y, -8.56, 13.62, 0.2, 0.09, BEAM, WOOD); fb(13.56, y, 0, 0.09, 0.2, 8.62, BEAM, WOOD); fb(-13.56, y, 0, 0.09, 0.2, 8.62, BEAM, WOOD); }
for (const FF of [F, Fb]) {
  for (let k = 0; k <= 8; k++) fbox(FF, -13.5 + k * 3.375, 7.6, 8.55, 0.16, 3.0, 0.08, BEAM, WOOD);
  for (const k of [0, 2, 5, 7]) {
    const xm = -13.5 + (k + 0.5) * 3.375, dg = [1.6875, 2.85], L = Math.hypot(...dg);
    for (const s of k === 2 || k === 5 ? [-1, 1] : [k < 4 ? 1 : -1]) {
      const a1 = add(scl(FF.X, dg[0] * s), scl(FF.U, dg[1])), a2 = scl(norm(add(scl(FF.X, -dg[1] * s), scl(FF.U, dg[0]))), 0.13);
      box(FF.P(xm, 7.6, 8.55), a1, a2, scl(FF.Z, 0.075), BEAM, WOOD); void L;
    }
  }
}
for (const FF of [Fr, Fl]) { for (const x of [-8.5, -4.2, 0, 4.2, 8.5]) fbox(FF, x, 7.6, 13.55, 0.16, 3.0, 0.08, BEAM, WOOD); }
for (const x of [-8.44, -1.69, 1.69, 8.44]) win(F, x, 7.6, 8.5, { flowers: x !== 8.44 });
for (const x of [-8.44, 1.69, 8.44]) win(Fb, x, 7.6, 8.5, {});
for (const FF of [Fr, Fl]) { win(FF, -6.3, 7.6, 13.5, { hw: 0.65 }); win(FF, 6.3, 7.6, 13.5, { hw: 0.65 }); win(FF, 0, 2.4, 13.0, { hw: 0.6, hh: 0.75, shut: false, flowers: false }); }
gableRoof(F, 0, 0, 27, 17, 10.8, ROOFR, PLASTER);
for (const s of [-1, 1]) { fb(s * 13.62, 14.2, 0, 0.1, 3.4, 0.14, BEAM, WOOD); fb(s * 13.62, 12.8, 0, 0.1, 0.14, 3.6, BEAM, WOOD); }
for (const s of [-1, 1]) { // trapeiras
  fb(s * 6.5, 12.9, 5.0, 1.4, 2.1, 2.6, PLASTER);
  win(F, s * 6.5, 13.4, 7.6, { hw: 0.55, hh: 0.7, shut: false, flowers: false });
  gableRoof(frame(F.P(s * 6.5, 0, 5.0), UP, Math.PI / 2), 0, 0, 5.4, 3.0, 15.0, ROOFR, PLASTER, 0.3);
}
fb(7.5, 15, -3.5, 0.9, 6.5, 0.9, STONEC, STONE); fb(7.5, 21.6, -3.5, 1.15, 0.2, 1.15, STONED, STONE); smoke(F.P(7.5, 21.9, -3.5));
function smoke(p) { const sd = R() * 0.999; for (let k = 0; k < 10; k++) SMOKE.push(p[0], p[1], p[2], k + sd); }
// porta em arco, janelinhas, letreiro e lanternas
fb(0, 1.4, 8.06, 1.0, 1.4, 0.1, DOOR, WOOD); fcyl(F, [0, 2.8, 7.96], [0, 2.8, 8.16], 1.0, 16, DOOR, WOOD); fcyl(F, [0, 2.8, 7.92], [0, 2.8, 8.1], 1.35, 16, STONED, STONE);
for (const s of [-1, 1]) { fb(s * 1.18, 1.4, 8.1, 0.18, 1.4, 0.12, STONED, STONE); fcyl(F, [s * 0.5, 1.5, 8.15], [s * 0.5, 1.5, 8.25], 0.08, 6, BRASS, METAL); }
for (const s of [-1, 1]) win(F, s * 3.4, 2.4, 8.0, { hw: 0.6, hh: 0.75, shut: false, flowers: false });
fb(0, 3.72, 8.2, 2.3, 0.4, 0.06, WOODD, WOOD); fb(0, 3.72, 8.24, 2.0, 0.28, 0.04, GOLD, METAL);
fb(-0.1, 3.72, 8.3, 0.24, 0.28, 0.05, GOLD, METAL); fb(-0.1, 4.02, 8.32, 0.28, 0.07, 0.05, [1, 0.97, 0.9]); fb(0.2, 3.72, 8.3, 0.06, 0.16, 0.05, GOLD, METAL); for (const sx of [-1.4, 1.2]) fb(sx, 3.72, 8.3, 0.08, 0.08, 0.05, GOLD, METAL);
for (const s of [-1, 1]) { fb(s * 1.9, 3.0, 8.35, 0.05, 0.05, 0.3, IRON, METAL); fb(s * 1.9, 2.55, 8.62, 0.17, 0.25, 0.17, WIN, EMIT); fb(s * 1.9, 2.86, 8.62, 0.22, 0.05, 0.22, IRON, METAL); glow(F.P(s * 1.9, 2.55, 8.8), 2.4, WARM, 0.6); }
// placa pendurada com caneca
fb(14.8, 7.9, 8.75, 1.3, 0.07, 0.07, IRON, METAL); fb(13.66, 7.6, 8.75, 0.07, 0.4, 0.07, IRON, METAL);
for (const s of [-1, 1]) fb(15.0 + s * 0.7, 7.45, 8.75, 0.025, 0.45, 0.025, IRON, METAL);
fb(15.0, 6.3, 8.75, 0.98, 0.72, 0.08, WOODL, WOOD); fb(15.0, 6.3, 8.83, 0.85, 0.6, 0.02, [0.3, 0.2, 0.22]);
fb(15.0, 6.22, 8.88, 0.33, 0.4, 0.03, GOLD, METAL); fb(15.0, 6.7, 8.9, 0.4, 0.12, 0.035, [1, 0.97, 0.9]); fb(15.45, 6.27, 8.88, 0.1, 0.22, 0.03, GOLD, METAL);
// torre redonda
{
  const tx = -14, tz = -8.5, tr = 4.2;
  fcyl(F, [tx, -1, tz], [tx, 17, tz], tr, 22, STONEC, STONE);
  for (const y of [4.4, 10.6, 16.6]) fcyl(F, [tx, y, tz], [tx, y + 0.35, tz], tr + 0.15, 22, STONED, STONE);
  fcone(F, [tx, 16.9, tz], tr + 1.2, 8.8, 22, ROOFB, ROOF);
  fcyl(F, [tx, 25.4, tz], [tx, 28.4, tz], 0.08, 5, GOLD, METAL); blob(F.P(tx, 25.7, tz), [0.3, 0.3, 0.3], ICO1, GOLD, METAL);
  box(F.P(tx + 0.9, 27.8, tz), scl(F.X, 0.85), scl(F.U, 0.42), scl(F.Z, 0.03), [0.9, 0.3, 0.3], LEAF + 0.3);
  for (const [a, y] of [[Math.PI, 8], [Math.PI * 0.75, 13.4], [Math.PI * 1.25, 13.4], [Math.PI * 0.6, 8.2], [Math.PI * 1.45, 6.5]]) {
    const p = F.P(tx + Math.cos(a) * tr, 0, tz + Math.sin(a) * tr), Ft = frame(p, UP, faceYaw(F.P(tx, 0, tz), p));
    win(Ft, 0, y, -0.05, { hw: 0.5, hh: 0.8, shut: false, flowers: false });
  }
}
// fundos: porta, caixotes e barris
fbox(Fb, 6, 1.3, 8.06, 0.8, 1.3, 0.1, DOOR, WOOD);
for (const [x, z] of [[3.5, 9.4], [4.4, 10.3], [9, 9.3]]) fbox(Fb, x, 0.45, z, 0.45, 0.45, 0.45, WOODC, WOOD);
for (const [x, z] of [[8, 10.4], [10, 9.6]]) fcyl(Fb, [x, 0, z], [x, 1.1, z], 0.42, 10, BARREL, WOOD);

// ---------------- varanda: bar, palco, mesas e luzinhas ----------------
fb(0, 0.35, 18, 16, 0.35, 10, WOODL, WOOD);
fb(0, -0.45, 28.02, 16, 0.6, 0.08, WOODD, WOOD); for (const s of [-1, 1]) fb(s * 16.02, -0.45, 18, 0.08, 0.6, 10, WOODD, WOOD);
fb(0, 0.15, 28.8, 2.2, 0.15, 0.7, WOODL, WOOD); fb(0, -0.2, 29.6, 2.2, 0.15, 0.5, WOODL, WOOD);
for (let x = -15.8; x <= 15.9; x += 2.25) if (Math.abs(x) > 2.4) fcyl(F, [x, 0.7, 27.8], [x, 1.85, 27.8], 0.09, 6, WOODD, WOOD);
for (let z = 9.5; z < 28; z += 2.4) for (const s of [-1, 1]) fcyl(F, [s * 15.8, 0.7, z], [s * 15.8, 1.85, z], 0.09, 6, WOODD, WOOD);
for (const s of [-1, 1]) { fb(s * 9.1, 1.85, 27.8, 6.75, 0.08, 0.1, WOODD, WOOD); fb(s * 15.8, 1.85, 18, 0.1, 0.08, 9.9, WOODD, WOOD); }
const lp = [-12, -4, 4, 12].map((x) => { fcyl(F, [x, 0.7, 27.8], [x, 5.4, 27.8], 0.12, 6, WOODD, WOOD); return x; });
function lightString(a, b, sag) {
  const n = Math.max(4, Math.round(len(sub(b, a)) / 1.3)), pts = [];
  for (let k = 0; k <= n; k++) { const t = k / n; pts.push(add(lerp(a, b, t), [0, -sag * 4 * t * (1 - t), 0])); }
  tube(pts, pts.map(() => 0.03), 4, [0.22, 0.2, 0.22], PLAIN, false);
  for (let k = 1; k < n; k++) { const c = LIGHTS[k % 4], p = add(pts[k], [0, -0.14, 0]); blob(p, [0.08, 0.1, 0.08], ICO1, c, EMIT); glow(p, 0.65, c, 0.45); }
}
for (const x of [-12, -4]) lightString(F.P(x, 4.25, 8.62), F.P(x, 5.35, 27.8), 0.9);
lightString(F.P(-12, 5.35, 27.8), F.P(-4, 5.35, 27.8), 0.6); lightString(F.P(-4, 5.35, 27.8), F.P(4, 5.35, 27.8), 0.6); lightString(F.P(4, 5.35, 27.8), F.P(12, 5.35, 27.8), 0.6);
// bar: barris com torneiras, prateleira de garrafas e balcão
fb(-9.2, 0.95, 8.9, 5.2, 0.25, 0.75, WOODD, WOOD);
for (const [x, y, r] of [[-13, 1.92, 0.72], [-11, 1.92, 0.72], [-9, 1.92, 0.72], [-7, 1.92, 0.72], [-5, 1.92, 0.72], [-12, 3.36, 0.66], [-10, 3.36, 0.66], [-8, 3.36, 0.66], [-6, 3.36, 0.66]]) {
  fcyl(F, [x, y, 8.12], [x, y, 9.62], r, 12, BARREL, WOOD);
  for (const z of [8.4, 9.34]) fcyl(F, [x, y, z], [x, y, z + 0.12], r + 0.04, 12, IRON, METAL);
  fcyl(F, [x, y, 9.6], [x, y, 9.66], r * 0.55, 10, [0.78, 0.56, 0.36], WOOD);
  fcyl(F, [x, y - r * 0.55, 9.62], [x, y - r * 0.55, 9.98], 0.07, 6, BRASS, METAL); fcyl(F, [x, y - r * 0.55 - 0.02, 9.95], [x, y - r * 0.55 - 0.18, 9.95], 0.06, 6, BRASS, METAL);
}
for (const [x, c] of [[-12.2, [0.36, 0.7, 0.46]], [-11.8, [0.86, 0.56, 0.26]], [-6.4, [0.62, 0.36, 0.74]]]) { fcyl(F, [x, 1.93, 12.45], [x, 2.35, 12.45], 0.11, 8, c); fcyl(F, [x, 2.35, 12.45], [x, 2.55, 12.45], 0.045, 6, c); }
fb(-9.5, 1.25, 12.6, 5.1, 0.55, 0.42, WOODD, WOOD); fb(-9.5, 1.86, 12.6, 5.3, 0.07, 0.6, WOODL, WOOD);
fb(-14.6, 1.25, 10.7, 0.42, 0.55, 1.6, WOODD, WOOD); fb(-14.6, 1.86, 10.6, 0.6, 0.07, 1.8, WOODL, WOOD);
for (let k = 0; k < 4; k++) fb(-13.4 + k * 2.6, 1.25, 13.04, 0.9, 0.38, 0.03, [0.56, 0.36, 0.26], WOOD);
for (const x of [-13, -11.2, -7.4, -5.4]) tankard(F.P(x, 1.93, 12.7));
candle(F.P(-9.3, 1.93, 12.6)); fcyl(F, [-10.2, 1.93, 12.5], [-10.2, 2.4, 12.5], 0.12, 8, [0.4, 0.7, 0.46]);
fb(-9.5, 0.92, 11.35, 4.6, 0.22, 0.8, WOODD, WOOD); person(at(F, -9.5, 1.14, 11.5, -9.5, 14), 'barkeep');
for (const y of [2.68, 4.06]) fb(-9.2, y, 8.9, 5.2, 0.06, 0.8, WOODC, WOOD); for (const x of [-14.05, -4.1]) fb(x, 2.55, 9.6, 0.1, 1.6, 0.1, WOODD, WOOD);
for (const x of [-12.6, -6.6]) { fcyl(F, [x, 0.7, 14.2], [x, 1.55, 14.2], 0.06, 6, WOODD, WOOD); fcyl(F, [x, 1.55, 14.2], [x, 1.65, 14.2], 0.3, 10, WOODC, WOOD); }
person(at(F, -10.4, 0.7, 14.1, -10.4, 11), 'warrior'); person(at(F, -8.4, 0.7, 14.3, -8.6, 11), 'rogue');
// palco do bardo
fb(9.5, 1.05, 13.2, 5.6, 0.35, 3.9, WOODD, WOOD); fb(9.5, 1.42, 13.2, 5.5, 0.03, 3.8, WOODC, WOOD);
for (let k = 0; k < 3; k++) fb(3.4 - k * 0.0, 0.85 - k * 0.25, 15.6, 0.5 + k * 0.25, 0.12, 0.8, WOODC, WOOD);
for (let k = 0; k < 16; k++) { const x = 4.15 + k * 0.72; fcyl(F, [x, 1.4, 9.55], [x, 5.9, 9.55], k % 2 ? 0.4 : 0.44, 10, k % 2 ? [0.7, 0.16, 0.22] : [0.82, 0.22, 0.28]); }
fb(9.5, 5.95, 9.75, 5.75, 0.3, 0.22, GOLD, METAL);
for (let k = 0; k < 12; k++) blob(F.P(4.3 + k * 0.95, 5.62, 9.95), [0.48, 0.28, 0.12], ICO1, [0.82, 0.22, 0.28], PLAIN);
for (const s of [-1, 1]) { const x = 9.5 + s * 5.25; tube([F.P(x, 5.9, 9.9), F.P(x + s * 0.2, 3.8, 10.4), F.P(x, 1.45, 10.1)], [0.55, 0.22, 0.6], 10, [0.82, 0.22, 0.28], PLAIN, true); blob(F.P(x + s * 0.2, 3.8, 10.45), [0.25, 0.12, 0.25], ICO1, GOLD, METAL); }
for (const x of [4.2, 14.8]) fcyl(F, [x, 1.4, 16.9], [x, 6.0, 16.9], 0.14, 8, WOODD, WOOD);
{ // toldo listrado
  const E = F.P(0, 5.85, 17.4), Tp = F.P(0, 6.45, 8.7), sl = scl(sub(Tp, E), 0.5), nn = scl(norm(cross(F.X, sl)), 0.07);
  for (let k = 0; k < 8; k++) box(add(lerp(E, Tp, 0.5), scl(F.X, 4.3 + 0.7 + k * 1.4)), scl(F.X, 0.7), sl, nn, k % 2 ? [0.98, 0.94, 0.86] : [0.84, 0.26, 0.28], PLAIN);
  for (let k = 0; k < 15; k++) blob(F.P(4.4 + k * 0.72, 5.75, 17.45), [0.36, 0.18, 0.06], ICO1, k % 2 ? [0.98, 0.94, 0.86] : [0.84, 0.26, 0.28], PLAIN);
}
for (let k = 0; k < 7; k++) candle(F.P(4.8 + k * 1.55, 1.42, 16.85), 1.1);
person(at(F, 9.5, 1.42, 13.6, 9.5, 22), 'bard', { col: [0.3, 0.5, 0.82] });
person(at(F, 12.7, 1.42, 11.7, 9, 20), 'drummer', { col: [0.92, 0.66, 0.28] });
person(at(F, 6.4, 1.42, 12.0, 9, 22), 'mage', { col: [0.6, 0.36, 0.7], arms: true });
for (const [x, y, z, ph] of [[8.6, 4.3, 14.2, 0.11], [10.4, 4.9, 14.6, 0.37], [9.4, 5.4, 15.4, 0.63]]) { // notas musicais flutuantes
  blob(F.P(x, y, z), [0.2, 0.15, 0.08], ICO1, GOLD, EMIT + ph); fbox(F, x + 0.17, y + 0.38, z, 0.035, 0.38, 0.035, GOLD, EMIT + ph); fbox(F, x + 0.3, y + 0.7, z, 0.13, 0.05, 0.035, GOLD, EMIT + ph); glow(F.P(x, y + 0.3, z), 1.3, GOLD, 0.35);
}
// mesas redondas com aventureiros
function tavTable(x, z, nSeat, occ, a0 = 0.3) {
  fcyl(F, [x, 0.7, z], [x, 0.78, z], 0.45, 10, WOODD, WOOD); fcyl(F, [x, 0.78, z], [x, 1.6, z], 0.12, 8, WOODD, WOOD); fcyl(F, [x, 1.6, z], [x, 1.72, z], 1.05, 18, WOODL, WOOD);
  candle(F.P(x, 1.72, z), 0.9);
  for (let k = 0; k < nSeat; k++) {
    const a = a0 + (k / nSeat) * TAU, sx = x + Math.cos(a) * 1.55, sz = z + Math.sin(a) * 1.55;
    fcyl(F, [sx, 0.7, sz], [sx, 1.18, sz], 0.07, 6, WOODD, WOOD); fcyl(F, [sx, 1.18, sz], [sx, 1.27, sz], 0.3, 10, WOODC, WOOD);
    if (occ[k]) { person(at(F, sx, 0.7, sz, x, z), occ[k], { sit: true, arms: R() < 0.5 }); tankard(F.P(x + Math.cos(a) * 0.62, 1.72, z + Math.sin(a) * 0.62)); }
  }
}
tavTable(-10, 19, 4, ['warrior', 'mage', 0, 'ranger']); tavTable(-3, 22.5, 3, ['rogue', 0, 'merchant'], 1.0); tavTable(4.5, 21.5, 4, [0, 'ranger', 'warrior', 0], 0.9);
tavTable(-11, 25, 3, [0, 'mage', 0], 2); tavTable(2.5, 26.2, 3, ['warrior', 0, 0], 0.2); tavTable(12, 23.5, 4, ['mage', 'rogue', 0, 'ranger'], 0.5);
person(at(F, -14.4, 0.7, 17.2, 9, 13), 'ranger'); person(at(F, 0.5, 0.7, 17.5, 9, 13), '');

// ---------------- quadro de missões ----------------
{
  const QB = frame(gyP(-24, 2), UP, -Math.PI / 2);
  for (const s of [-1, 1]) fcyl(QB, [s * 2.35, -0.6, 0], [s * 2.35, 3.7, 0], 0.17, 8, WOODD, WOOD);
  fbox(QB, 0, 2.1, 0, 2.25, 1.35, 0.1, WOODL, WOOD); fbox(QB, 0, 2.1, 0.04, 2.1, 1.2, 0.08, [0.6, 0.42, 0.3], WOOD);
  for (const s of [-1, 1]) { fbox(QB, 0, 2.1 + s * 1.35, 0.06, 2.3, 0.08, 0.12, WOODD, WOOD); fbox(QB, s * 2.2, 2.1, 0.06, 0.08, 1.4, 0.12, WOODD, WOOD); }
  gableRoof(QB, 0, 0, 5.0, 1.0, 3.7, ROOFG, null, 0.3);
  const notes = [[-1.5, 2.7, 0.38, 0.46], [-0.75, 2.85, 0.32, 0.38], [0.1, 2.65, 0.36, 0.48], [1.5, 2.75, 0.34, 0.4], [-1.55, 1.55, 0.35, 0.42], [-0.6, 1.7, 0.4, 0.5], [0.55, 1.45, 0.34, 0.44], [1.55, 1.55, 0.36, 0.48], [-0.2, 1.05, 0.3, 0.3]];
  notes.forEach(([x, y, w, h], k) => {
    const a = (R() - 0.5) * 0.26, ax = add(scl(QB.X, Math.cos(a) * w), scl(QB.U, Math.sin(a) * w)), ay = add(scl(QB.X, -Math.sin(a) * h), scl(QB.U, Math.cos(a) * h));
    const c = QB.P(x, y, 0.16 + k * 0.004); box(c, ax, ay, scl(QB.Z, 0.01), pick(PARCH), PLAIN);
    for (let j = 0; j < 3; j++) box(add(add(c, scl(ay, 0.45 - j * 0.28)), scl(QB.Z, 0.015)), scl(ax, 0.7 - (j === 2 ? 0.25 : 0)), scl(ay, 0.035), scl(QB.Z, 0.005), INK, PLAIN);
    blob(add(add(c, scl(ay, 0.85)), scl(QB.Z, 0.04)), [0.055, 0.055, 0.055], ICO1, [0.88, 0.2, 0.2], PLAIN);
  });
  { // cartaz de procurado
    const c = QB.P(0.95, 2.15, 0.2); box(c, scl(QB.X, 0.42), scl(QB.U, 0.55), scl(QB.Z, 0.012), [0.98, 0.86, 0.6], PLAIN);
    box(add(add(c, scl(QB.U, 0.4)), scl(QB.Z, 0.02)), scl(QB.X, 0.34), scl(QB.U, 0.07), scl(QB.Z, 0.005), [0.62, 0.16, 0.14], PLAIN);
    blob(add(add(c, scl(QB.U, 0.0)), scl(QB.Z, 0.02)), [0.2, 0.24, 0.01], ICO1, [0.34, 0.24, 0.2], PLAIN);
    box(add(add(c, scl(QB.U, -0.4)), scl(QB.Z, 0.02)), scl(QB.X, 0.25), scl(QB.U, 0.05), scl(QB.Z, 0.005), INK, PLAIN);
    blob(add(add(c, scl(QB.U, 0.52)), scl(QB.Z, 0.04)), [0.06, 0.06, 0.06], ICO1, [0.88, 0.2, 0.2], PLAIN);
  }
  fbox(QB, 0, 5.1, 0.2, 0.15, 0.42, 0.15, GOLD, EMIT + 0.45); blob(QB.P(0, 4.45, 0.2), [0.17, 0.17, 0.17], ICO1, GOLD, EMIT + 0.45); glow(QB.P(0, 4.9, 0.4), 2.6, GOLD, 0.9);
  fbox(QB, 2.75, 3.3, 0, 0.45, 0.09, 0.09, IRON, METAL); fbox(QB, 3.05, 3.24, 0, 0.03, 0.06, 0.03, IRON, METAL); fbox(QB, 3.05, 3.16, 0, 0.25, 0.05, 0.25, IRON, METAL); fbox(QB, 3.05, 2.88, 0, 0.18, 0.24, 0.18, WIN, EMIT); fbox(QB, 3.05, 2.6, 0, 0.22, 0.04, 0.22, IRON, METAL); glow(QB.P(3.05, 2.95, 0), 2.2, WARM, 0.6);
  person(at(QB, -1.3, 0, 2.4, -1, 0), 'warrior'); person(at(QB, 0.4, 0, 2.8, 0.2, 0), 'mage'); person(at(QB, 1.9, 0, 2.3, 1.2, 0), 'ranger');
  fbox(QB, -3.2, 0.4, 0.8, 0.4, 0.4, 0.4, WOODC, WOOD); fcyl(QB, [-3.3, 0, -0.4], [-3.3, 1.0, -0.4], 0.4, 10, BARREL, WOOD);
}

// ---------------- jardim: cerejeiras, arbustos, lanternas, placa e mirante ----------------
function cherry(x, z, h, g0, cols = PINK) {
  const g = g0 || gyP(x, z), a = R() * TAU, top = add(g, [Math.cos(a) * 1.2, h, Math.sin(a) * 1.2]);
  tube([add(g, [0, -0.5, 0]), add(g, [0, h * 0.45, 0]), top], [0.6, 0.42, 0.28], 8, [0.42, 0.28, 0.24], PLAIN, true);
  for (let k = 0; k < 3; k++) { const b = (k / 3) * TAU + a, e = add(top, [Math.cos(b) * 2.6, 0.6 + R(), Math.sin(b) * 2.6]); tube([add(g, [0, h * 0.7, 0]), e], [0.24, 0.1], 6, [0.42, 0.28, 0.24], PLAIN, true); }
  const tones = [cols[0], cols[1], lerp(cols[1], [0.7, 0.36, 0.56], 0.3)];
  for (let k = 0; k < 13; k++) { const b = k * 2.4 + a, d = k ? 1.6 + (k % 3) * 0.9 : 0, s = 1.15 + R() * 0.7; blob(add(top, [Math.cos(b) * d, 0.6 + (k % 4) * 0.55 + R() * 0.4 - d * 0.18, Math.sin(b) * d]), [s, s * 0.78, s], ICO2, tones[k % 3], LEAF + 0.12, 0.3, k + x + h); }
}
[[-31, -12, 6.5], [25, -30, 6], [-27, 27, 6], [23, 25, 5.5], [-6, -39, 6]].forEach(([x, z, h]) => cherry(x, z, h));
for (let k = 0; k < 18; k++) { const a = (k / 18) * TAU + 0.2; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.45 || Math.abs(a - Math.PI / 2) < 0.18) continue; const r = 49 + R() * 3, x = Math.cos(a) * r, z = Math.sin(a) * r * 1.22, s = 1.6 + R() * 1.2; blob([x, gy(x, z) + s * 0.4, z], [s * 1.3, s, s * 1.2], ICO2, pick([[0.46, 0.74, 0.44], [0.54, 0.78, 0.4], [0.42, 0.7, 0.5]]), LEAF + 0.06, 0.25, k); const fc = pick([[1, 0.7, 0.8], [1, 0.95, 0.9], [1, 0.84, 0.4]]); for (let j = 0; j < 5; j++) { const b2 = R() * TAU; blob([x + Math.cos(b2) * s * 0.8, gy(x, z) + s * (0.9 + R() * 0.4), z + Math.sin(b2) * s * 0.7], [0.2, 0.16, 0.2], ICO1, fc, LEAF + 0.06); } }
const GF = frame([0, 0, 0], UP, 0), lanternAt = (x, z) => lantern(GF, x, z, 2.4, gy(x, z));
for (const z of [17, 25, 33, 41]) for (const s of [-1, 1]) lanternAt(s * 3.4, z);
for (const [x, z] of [[19, 7.5], [26, 4.5], [32, 2]]) lanternAt(x, z + 3);
{ // fogueira de acampamento com aventureiros sentados em troncos
  const C0 = frame(gyP(-15, 34), UP, 0);
  for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU; blob(C0.P(Math.cos(a) * 1.3, 0.15, Math.sin(a) * 1.3), [0.4, 0.28, 0.35], ICO1, STONED, PLAIN, 0.2, k); }
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; fcyl(C0, [Math.cos(a) * 0.9, 0.1, Math.sin(a) * 0.9], [Math.cos(a + 2.6) * 0.5, 0.55, Math.sin(a + 2.6) * 0.5], 0.14, 6, WOODD, WOOD); }
  for (const [h, r, c] of [[1.6, 0.55, [1.0, 0.5, 0.2]], [1.1, 0.4, [1.0, 0.78, 0.3]], [0.7, 0.22, [1.0, 0.95, 0.7]]]) spike(C0.P(0, 0.2, 0), C0.P(0, 0.2 + h, 0), r, 7, c, EMIT + 0.05);
  glow(C0.P(0, 0.9, 0), 5, [1.0, 0.6, 0.3], 0.9); smoke(C0.P(0, 1.8, 0));
  for (const a of [0.3, 2.4, 4.3]) { const lx = Math.cos(a) * 3.0, lz = Math.sin(a) * 3.0, Fl2 = frame(C0.P(lx, 0, lz), UP, faceYaw(C0.P(lx, 0, lz), C0.P(0, 0, 0)) + Math.PI / 2); fcyl(Fl2, [-1.1, 0.3, 0], [1.1, 0.3, 0], 0.3, 8, WOODC, WOOD); person(at(C0, lx * 0.88, 0.05, lz * 0.88, 0, 0), pick(['warrior', 'mage', 'rogue', 'ranger']), { sit: true, arms: true }); }
}
{ // área de treino: bonecos de palha e alvo de arco e flecha
  const T0 = frame(gyP(22, 38), UP, faceYaw(gyP(22, 38), gyP(10, 30)));
  for (const x of [-2.5, 0.5]) { fcyl(T0, [x, -0.3, 0], [x, 2.3, 0], 0.1, 6, WOODD, WOOD); fcyl(T0, [x - 0.8, 1.7, 0], [x + 0.8, 1.7, 0], 0.08, 6, WOODD, WOOD); blob(T0.P(x, 1.4, 0), [0.4, 0.55, 0.32], ICO1, [0.94, 0.82, 0.44], PLAIN); blob(T0.P(x, 2.2, 0), [0.28, 0.28, 0.28], ICO1, [0.94, 0.82, 0.44], PLAIN); fcyl(T0, [x, 1.15, 0], [x, 1.25, 0], 0.42, 8, [0.8, 0.3, 0.3]); }
  fcyl(T0, [3.6, -0.3, -0.3], [3.6, 1.8, 0.3], 0.07, 5, WOODD, WOOD);
  for (const [r, c, z] of [[0.95, [0.96, 0.94, 0.88], 0], [0.7, [0.86, 0.26, 0.26], 0.03], [0.45, [0.96, 0.94, 0.88], 0.06], [0.2, [0.86, 0.26, 0.26], 0.09]]) fcyl(T0, [3.6, 1.6, 0.1 + z], [3.6, 1.6, 0.16 + z], r, 18, c);
  spike(T0.P(3.3, 1.75, 1.4), T0.P(3.5, 1.65, 0.2), 0.03, 4, WOODL); person(at(T0, 3.2, 0, 7.5, 3.6, 0), 'ranger'); person(at(T0, -1, 0, 3.2, -1, 0), 'warrior');
}
for (const [cx, cz] of [[-8, 28], [8, 30], [-8, 39], [8, 41]]) { const g = gyP(cx, cz); blob(add(g, [0, -0.1, 0]), [2.6, 0.35, 1.8], ICO2, [0.5, 0.36, 0.28], PLAIN); for (let k = 0; k < 16; k++) { const a = R() * TAU, d = R() ** 0.5 * 2.1; blob(add(g, [Math.cos(a) * d, 0.35 + R() * 0.15, Math.sin(a) * d * 0.7]), [0.26, 0.22, 0.26], ICO1, k % 3 ? pick([[1, 0.5, 0.6], [1, 0.84, 0.36], [0.7, 0.6, 1.0], [1, 0.98, 0.94]]) : [0.42, 0.68, 0.38], LEAF + 0.06); } }
for (const [x, z, c] of [[-6, 31, [0.86, 0.3, 0.3]], [-6, 38, [0.3, 0.5, 0.82]], [-6, 45, [0.96, 0.76, 0.3]], [-13, 36, [0.4, 0.7, 0.46]]]) { const g = gyP(x, z); cyl(add(g, [0, -0.4, 0]), add(g, [0, 6.5, 0]), 0.1, 6, WOODD, WOOD); blob(add(g, [0, 6.6, 0]), [0.2, 0.2, 0.2], ICO1, GOLD, METAL); box(add(g, [0.8 * Math.sign(-x), 5.6, 0]), [0.8 * Math.sign(-x), 0, 0], [0, 0.85, 0], [0, 0, 0.03], c, LEAF + 0.3); blob(add(g, [0.8 * Math.sign(-x), 5.65, 0.05]), [0.32, 0.32, 0.03], ICO1, GOLD, LEAF + 0.3); blob(add(g, [0.8 * Math.sign(-x), 5.65, -0.05]), [0.32, 0.32, 0.03], ICO1, GOLD, LEAF + 0.3); }
{ // placa de direções apontando para as ilhas-loja
  const p = gyP(7, 19.5); cyl(add(p, [0, -0.5, 0]), add(p, [0, 3.6, 0]), 0.12, 6, WOODD, WOOD);
  [[-150, 60], [120, 150], [190, -40]].forEach(([tx, tz], k) => { const y = 3.1 - k * 0.55, d = norm([tx - p[0], 0, tz - p[2]]), Fa = frame(add(p, [0, y, 0]), UP, Math.atan2(d[2], d[0])); fbox(Fa, 0.85, 0, 0, 0.85, 0.2, 0.05, WOODL, WOOD); spike(Fa.P(1.7, 0, 0), Fa.P(2.1, 0, 0), 0.24, 4, WOODL, WOOD); });
}
{ // mirante na beira do casco, sobre a cabeça
  const M = frame(gyP(0, 50), UP, 0);
  fbox(M, 0, 0.2, 0, 4.2, 0.25, 2.6, WOODL, WOOD);
  for (let k = 0; k <= 8; k++) { const x = -4 + k; fcyl(M, [x, 0.4, 2.5], [x, 1.5, 2.5], 0.07, 5, WOODD, WOOD); } fbox(M, 0, 1.5, 2.5, 4.1, 0.07, 0.08, WOODD, WOOD);
  for (const a of [0, 2.1, 4.2]) fcyl(M, [1.6, 0.45, 0.6], [1.6 + Math.cos(a) * 0.5, -0.1 + 0.55, 0.6 + Math.sin(a) * 0.5], 0.05, 5, WOODD, WOOD);
  for (const a of [0, 2.1, 4.2]) fcyl(M, [1.6, 1.6, 0.6], [1.6 + Math.cos(a) * 0.55, 0.45, 0.6 + Math.sin(a) * 0.55], 0.05, 5, WOODD, WOOD);
  fcyl(M, [1.6, 1.65, 0.3], [1.6, 2.0, 1.6], 0.16, 10, BRASS, METAL); fcyl(M, [1.6, 2.0, 1.6], [1.6, 2.06, 1.82], 0.2, 10, IRON, METAL);
  fbox(M, -2, 0.75, 0.2, 1.3, 0.08, 0.35, WOODC, WOOD); for (const s of [-1, 1]) fbox(M, -2 + s * 1.1, 0.55, 0.2, 0.08, 0.2, 0.3, WOODD, WOOD);
  person(at(M, 0.4, 0.45, 1.2, 1, 6), 'ranger');
}

// ---------------- Nopoms ----------------
function nopom(o, yaw, op = {}) {
  const fly = !!op.fly, K = op.k || 1, col = op.col || [0.52, 0.84, 0.78], mane = op.mane || [0.98, 0.62, 0.52], M = (id) => (fly ? id + 0.99 : id);
  const Fw = [Math.sin(yaw), 0, Math.cos(yaw)], Rt = cross(UP, Fw), R3 = (v) => add(add(scl(Rt, v[0]), scl(UP, v[1])), scl(Fw, v[2]));
  const L = (v) => add(o, scl(R3(v), K)), lite = lerp(col, [1, 0.98, 0.92], 0.5), curl = op.curl ?? 1;
  const x0 = fly ? Math.sin(0.5) * 1.6 : 0;
  const P = fly ? (s) => [Math.sin(s * 5 + 0.5) * 1.6 - x0, 3.2 + Math.sin(s * 7) * 1.1, -s * 14]
    : (s) => [curl * 2.4 * Math.sin(s * 5.5) * Math.min(1, s * 3), 1.0 + 2.4 * Math.max(0, 1 - s / 0.2) ** 1.5 + 0.45 * Math.sin((s - 0.25) * Math.PI * 3) * sstep(0.22, 0.4, s) * (1 - s), -s * 12];
  const rad = (s) => (s < 0.08 ? 0.75 + s * 3 : 0.99 * (1 - sstep(0.35, 1, s) * 0.85));
  const Tn = (s) => norm(sub(P(Math.min(1, s + 0.01)), P(Math.max(0, s - 0.01))));
  const bl = (c, s, colr, m, amp = 0, ico = ICO2) => blob(L(c), scl(s, K), ico, colr, M(m), amp, c[0] + c[2], R3);
  const tb = (pts, rr, colr, m, sides = 7) => tube(pts.map(L), rr.map((r) => r * K), sides, colr, M(m), true);
  if (!op.headOnly) {
    const ss = Array.from({ length: 41 }, (_, k) => k / 40);
    tube(ss.map((s) => L(P(s))), ss.map((s) => rad(s) * K), 12, col, M(SKIN), true);
    for (let s = 0.02, j = 0; s < 0.36; s += 0.045, j++) { const c = P(s), r = rad(s), sd = j % 2 ? 1 : -1; bl(add(c, [sd * 0.22, r * 0.82, -0.35]), [0.34, 0.42, 0.78], mane, PLAIN, 0.25, ICO1); } // crina
    for (let s = 0.38; s < 0.95; s += 0.055) { const b0 = add(P(s), [0, rad(s) * 0.8, 0]); spike(L(b0), L(add(b0, [0, 0.55 * (1 - s * 0.5), -0.35])), 0.2 * (1 - s * 0.4) * K, 6, mane, M(PLAIN)); } // crista dorsal
    const te = P(1), td = Tn(0.99);
    for (const [aa, l] of [[-0.7, 1.6], [-0.25, 2.1], [0.25, 2.1], [0.7, 1.6], [0, 1.5]]) { const d = norm(add(td, [Math.sin(aa) * 0.8, aa === 0 ? 0.6 : 0.15, 0])); tube([L(te), L(add(te, scl(d, l * 0.5))), L(add(add(te, scl(d, l)), [0, 0.25, 0]))], [0.34 * K, 0.24 * K, 0.03 * K], 6, mane, M(PLAIN), true); }
    for (const s of [0.18, 0.62]) for (const sd of [-1, 1]) {
      const c = P(s), r = rad(s), hip = add(c, [sd * r * 0.65, -r * 0.25, 0]);
      const foot = fly ? add(hip, [sd * 0.45, -0.5, -1.0]) : [hip[0] + sd * 0.5, 0.16, hip[2] + 0.35];
      tb([hip, lerp(hip, foot, 0.5), foot], [0.34, 0.28, 0.25], col, SKIN); bl(add(foot, [0, -0.02, 0.12]), [0.34, 0.2, 0.42], lite, PLAIN);
      for (const cz of [-0.17, 0, 0.17]) spike(L(add(foot, [cz, -0.04, 0.42])), L(add(foot, [cz * 1.3, -0.1, 0.72])), 0.07 * K, 4, [0.99, 0.94, 0.84], M(PLAIN));
    }
  }
  const Hc = op.headOnly ? [0, 0, 0] : fly ? [0, 4.1, 1.8] : [0, 4.1, 1.45], hs = [1.35, 1.2, 1.5];
  bl(Hc, hs, col, SKIN, 0.03);
  const on = (d) => { const E = onE(Hc, hs, d); return { p: L(E.p), n: norm(R3(E.n)) }; };
  const Sc = add(Hc, [0, -0.45, 1.5]), Ss = [0.84, 0.58, 1.05]; bl(Sc, Ss, lite, SKIN);
  const onS = (d) => { const E = onE(Sc, Ss, d); return { p: L(E.p), n: norm(R3(E.n)) }; };
  spike(L(add(Hc, [0, -0.95, 0.45])), L(add(Hc, [0, -1.85, 0.15])), 0.28 * K, 6, [1.0, 0.95, 0.82], M(PLAIN)); // barbicha sob o queixo
  for (const sd of [-1, 1]) {
    const nE = onS([sd * 0.34, 0.66, 0.67]); blob(nE.p, [0.2 * K, 0.15 * K, 0.2 * K], ICO1, lite, M(SKIN)); blob(add(nE.p, scl(nE.n, 0.12 * K)), [0.09 * K, 0.07 * K, 0.09 * K], ICO1, [0.3, 0.2, 0.24], M(PLAIN));
    const eE = on([sd * 0.55, 0.32, 0.78]); eyeAt({ p: eE.p, n: eE.n }, 0.44 * K, UP, fly ? 0.99 : 0);
    const cE = on([sd * 0.8, -0.15, 0.58]); blob(add(cE.p, scl(cE.n, -0.06 * K)), [0.22 * K, 0.13 * K, 0.22 * K], ICO1, [1.0, 0.64, 0.72], M(PLAIN));
    const hb = on([sd * 0.4, 0.78, -0.35]).p, hm = add(hb, scl(R3([sd * 0.25, 0.6, -0.8]), K)), hm2 = add(hb, scl(R3([sd * 0.4, 0.95, -1.5]), K)); // chifres ramificados varridos para trás
    tube([hb, hm, hm2, add(hb, scl(R3([sd * 0.55, 1.05, -2.3]), K))], [0.18 * K, 0.14 * K, 0.09 * K, 0.025 * K], 6, [0.99, 0.93, 0.78], M(PLAIN), true);
    for (const q of [hm, hm2]) tube([q, add(q, scl(R3([sd * 0.3, 0.5, 0.1]), K))], [0.08 * K, 0.02 * K], 5, [0.99, 0.93, 0.78], M(PLAIN), true);
    const ef = on([sd * 0.95, 0.2, -0.35]).p; blob(ef, [0.12 * K, 0.34 * K, 0.5 * K], ICO1, mane, M(PLAIN), 0, 0, R3);
    const wb = onS([sd * 0.78, 0.3, 0.6]).p, wd = fly ? [[sd * 0.55, 0.05, 0.1], [sd * 1.1, -0.35, -0.3], [sd * 1.5, -0.1, -1.1], [sd * 1.9, -0.5, -1.9], [sd * 2.2, -0.2, -2.7], [sd * 2.5, -0.55, -3.4]]
      : [[sd * 0.5, 0.1, 0.1], [sd * 1.1, 0.0, -0.2], [sd * 1.6, 0.35, -0.7], [sd * 1.9, 0.2, -1.3], [sd * 2.3, 0.55, -1.8], [sd * 2.5, 0.95, -2.1]];
    tube([wb, ...wd.map((v) => add(wb, scl(R3(v), K)))], [0.065, 0.06, 0.052, 0.044, 0.034, 0.024, 0.008].map((r) => r * K), 5, mane, fly ? M(LEAF) : LEAF + 0.4, true);
  }
  { const pts = []; for (let k = 0; k <= 10; k++) { const a = -0.42 + (k / 10) * 0.84, E = onS([a, -0.3 + a * a * 1.3, 0.92]); pts.push(add(E.p, scl(E.n, 0.02 * K))); } tube(pts, pts.map(() => 0.055 * K), 5, [0.3, 0.16, 0.2], M(PLAIN), true); }
  if (op.goggles !== false) { // óculos de aviador apoiados na testa
    const e1 = [1, 0, 0], e2 = norm([0, 0.78, 0.62]), pts = [];
    for (let k = 0; k <= 28; k++) { const a = (k / 28) * TAU, E = on(add(scl(e1, Math.cos(a)), scl(e2, Math.sin(a)))); pts.push(add(E.p, scl(E.n, 0.05 * K))); }
    tube(pts, pts.map(() => 0.1 * K), 5, [0.44, 0.27, 0.19], M(PLAIN), false);
    const lens = [-1, 1].map((sd) => { const E = on([sd * 0.42, 0.74, 0.55]), c = add(E.p, scl(E.n, 0.1 * K)); cyl(add(c, scl(E.n, -0.08 * K)), add(c, scl(E.n, 0.14 * K)), 0.36 * K, 14, BRASS, M(METAL)); cyl(add(c, scl(E.n, 0.06 * K)), add(c, scl(E.n, 0.17 * K)), 0.26 * K, 14, [0.7, 0.92, 1.0], M(EMIT)); return add(c, scl(E.n, 0.05 * K)); });
    tube([lens[0], add(lerp(lens[0], lens[1], 0.5), scl(UP, 0.12 * K)), lens[1]], [0.07 * K, 0.07 * K, 0.07 * K], 5, BRASS, M(METAL), true);
  }
  if (op.headOnly) return;
  if (op.saddle !== false) { // manta, sela de couro, estribos e rédeas
    const s0 = 0.33, B0 = P(s0), r0 = rad(s0), blc = op.bl || [0.84, 0.26, 0.28];
    const LB = (c, hx, hy, hz, colr, m = PLAIN) => box(L(c), scl(Rt, hx * K), scl(UP, hy * K), scl(Fw, hz * K), colr, M(m));
    for (let j = -5; j <= 5; j++) { // manta curva acompanhando o corpo, com barra dourada
      const a = j * 0.33, rr = r0 + 0.06, c = add(B0, [Math.sin(a) * rr, Math.cos(a) * rr, 0]), e = Math.abs(j) === 5;
      box(L(c), scl(R3([Math.cos(a) * rr * 0.18, -Math.sin(a) * rr * 0.18, 0]), K), scl(R3([Math.sin(a) * 0.05, Math.cos(a) * 0.05, 0]), K), scl(Fw, (e ? 1.06 : 1.0) * K), e ? GOLD : blc, M(e ? METAL : PLAIN));
    }
    bl(add(B0, [0, r0 + 0.12, 0.05]), [0.6, 0.2, 0.72], LEATHER, PLAIN);
    tb([add(B0, [0, r0 + 0.15, 0.6]), add(B0, [0, r0 + 0.55, 0.72])], [0.11, 0.09], LEATHER, PLAIN);
    LB(add(B0, [0, r0 + 0.32, -0.6]), 0.5, 0.2, 0.08, LEATHER);
    const gp = []; for (let k = 0; k <= 16; k++) { const a = (k / 16) * TAU; gp.push(L(add(B0, [Math.cos(a) * (r0 + 0.05), Math.sin(a) * (r0 + 0.05), 0.55]))); } tube(gp, gp.map(() => 0.07 * K), 4, [0.36, 0.22, 0.16], M(PLAIN), false);
    for (const sd of [-1, 1]) { tb([add(B0, [sd * (r0 + 0.08), r0 * 0.3, 0.1]), add(B0, [sd * (r0 * 0.92 + 0.1), -r0 * 0.4, 0.1])], [0.04, 0.04], LEATHER, PLAIN); LB(add(B0, [sd * (r0 * 0.92 + 0.12), -r0 * 0.47, 0.1]), 0.05, 0.07, 0.14, BRASS, METAL); }
    for (const sd of [-1, 1]) { const a = onS([sd * 0.72, -0.3, 0.66]).p, b = L(add(B0, [0, r0 + 0.5, 0.72])); tube([a, add(lerp(a, b, 0.5), [0, -0.25 * K, 0]), b], [0.028 * K, 0.028 * K, 0.028 * K], 4, [0.36, 0.22, 0.16], M(PLAIN), true); }
    if (op.rider) { // cavaleiro com touca e óculos de aviador e cachecol ao vento
      const S = add(B0, [0, r0 + 0.32, 0]), cl = op.rider, sk = pick(SKINS), pa = pick(PANTS);
      tb([S, add(S, [0, 0.35, 0.02]), add(S, [0, 0.66, 0.06])], [0.27, 0.26, 0.2], cl, PLAIN);
      bl(add(S, [0, 0.93, 0.08]), [0.24, 0.26, 0.24], sk, PLAIN);
      bl(add(S, [0, 1.0, 0.04]), [0.27, 0.22, 0.27], LEATHER, PLAIN);
      for (const sd of [-1, 1]) { bl(add(S, [sd * 0.085, 0.94, 0.31]), [0.034, 0.046, 0.03], [0.12, 0.1, 0.14], PLAIN, 0, ICO1); const g = L(add(S, [sd * 0.1, 1.1, 0.27])); cyl(g, add(g, scl(Fw, 0.06 * K)), 0.08 * K, 10, BRASS, M(METAL)); cyl(add(g, scl(Fw, 0.02 * K)), add(g, scl(Fw, 0.08 * K)), 0.055 * K, 10, [0.7, 0.92, 1.0], M(EMIT)); }
      for (const sd of [-1, 1]) { tb([add(S, [sd * 0.2, 0.02, 0.05]), add(S, [sd * (r0 + 0.25), -0.5, 0.25]), add(S, [sd * (r0 + 0.14), -r0 - 0.15, 0.12])], [0.11, 0.1, 0.09], pa, PLAIN); tb([add(S, [sd * 0.28, 0.56, 0.06]), add(S, [sd * 0.3, 0.32, 0.3]), add(S, [sd * 0.14, 0.32, 0.62])], [0.075, 0.07, 0.065], cl, PLAIN); }
      const sc = [0.9, 0.24, 0.24]; tb([add(S, [-0.21, 0.72, 0.06]), add(S, [0, 0.74, 0.22]), add(S, [0.21, 0.72, 0.06]), add(S, [0, 0.72, -0.16]), add(S, [-0.21, 0.72, 0.06])], [0.07, 0.07, 0.07, 0.07, 0.07], sc, PLAIN);
      tb(fly ? [add(S, [0.05, 0.7, -0.2]), add(S, [0.2, 0.75, -0.8]), add(S, [0.05, 0.6, -1.4]), add(S, [0.25, 0.66, -1.9])] : [add(S, [0.05, 0.7, -0.2]), add(S, [0.1, 0.4, -0.3])], fly ? [0.08, 0.08, 0.07, 0.05] : [0.08, 0.06], sc, PLAIN);
    }
  }
}

// ---------------- estábulo de aluguel de Nopoms (píer sobre a encosta do casco) ----------------
{
  const SF = frame([48, 47.0, -2], UP, 0), fs = (x, y, z, hx, hy, hz, c, m = PLAIN) => fbox(SF, x, y, z, hx, hy, hz, c, m);
  fs(0, 0, 0, 14, 0.3, 14, WOODL, WOOD);
  for (const s of [-1, 1]) { fs(0, -0.55, s * 14.05, 14, 0.4, 0.08, WOODD, WOOD); fs(14.05, -0.55, s * 7, 0.08, 0.4, 7, WOODD, WOOD); }
  for (const x of [-12, -6, 0, 6, 12]) for (const z of [-12, -4, 4, 12]) { const w = SF.P(x, 0, z), yb = Math.min(gy(w[0], w[2]), shellY(Math.hypot(w[0], w[2] / 1.22))) - 1; cyl([w[0], yb, w[2]], [w[0], 46.8, w[2]], 0.35, 8, WOODD, WOOD); }
  for (const [x, z] of [[14, 14], [14, -14], [14, 0], [6, 14], [6, -14], [-2, 14], [-2, -14]]) fcyl(SF, [x, 0.3, z], [x, 1.5, z], 0.1, 6, VERM);
  for (const s of [-1, 1]) { fs(6, 1.5, s * 14, 8, 0.07, 0.08, VERM); } fs(14, 1.5, 0, 0.08, 0.07, 14, VERM);
  // pagode octogonal de dois andares em pilares vermelhos
  const cx = -2, R0 = 10;
  for (let k = 0; k < 8; k++) { const a = Math.PI / 8 + (k / 8) * TAU; fcyl(SF, [cx + Math.cos(a) * R0, 0.3, Math.sin(a) * R0], [cx + Math.cos(a) * R0, 8.4, Math.sin(a) * R0], 0.3, 8, VERM); fcyl(SF, [cx + Math.cos(a) * R0, 0.3, Math.sin(a) * R0], [cx + Math.cos(a) * R0, 0.8, Math.sin(a) * R0], 0.42, 8, STONED, STONE); }
  lathe(SF.P(cx, 2.8, 0), [[R0 - 1.2, 5.55, 0, 0, VERM], [R0 + 2.0, 5.5, 0, 0, VERM], [R0 + 1.2, 6.1, 0, 0, VERM], [R0 - 2.4, 7.6, 0, 0, VERM], [4.2, 8.0, 0, 0, VERM], [4.0, 8.1, 0, 0, [0.95, 0.88, 0.7]], [4.0, 9.4, 0, 0, [0.95, 0.88, 0.7]], [6.6, 9.3, 0, 0, VERM], [5.6, 9.9, 0, 0, VERM], [2.6, 11.6, 0, 0, VERM], [0.6, 12.6, 0, 0, VERM], [0.01, 12.8, 0, 0, VERM]], 8, 0, rotXZ(0, 0, Math.PI / 8), ROOF);
  fcyl(SF, [cx, 15.4, 0], [cx, 18.0, 0], 0.15, 6, GOLD, METAL); for (const [y, r] of [[16.1, 0.45], [16.9, 0.35], [17.6, 0.25]]) blob(SF.P(cx, y, 0), [r, r * 0.7, r], ICO1, GOLD, METAL);
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k / 8) * TAU, ca = Math.cos(a), sa = Math.sin(a), re = R0 + 2.0;
    spike(SF.P(cx + ca * re, 8.3, sa * re), SF.P(cx + ca * (re + 1.0), 9.1, sa * (re + 1.0)), 0.12, 5, GOLD, METAL);
    const lp2 = SF.P(cx + ca * (R0 + 1.2), 7.2, sa * (R0 + 1.2)); cyl(add(lp2, [0, 0.45, 0]), add(lp2, [0, 1.1, 0]), 0.03, 4, IRON, METAL);
    blob(lp2, [0.42, 0.52, 0.42], ICO1, [1.0, 0.42, 0.3], EMIT); cyl(add(lp2, [0, 0.45, 0]), add(lp2, [0, 0.58, 0]), 0.24, 8, GOLD, METAL); cyl(add(lp2, [0, -0.58, 0]), add(lp2, [0, -0.45, 0]), 0.24, 8, GOLD, METAL);
    glow(lp2, 3.2, [1.0, 0.5, 0.36], 0.6);
    const re2 = 6.6; spike(SF.P(cx + ca * re2, 12.1, sa * re2), SF.P(cx + ca * (re2 + 0.8), 12.7, sa * (re2 + 0.8)), 0.12, 5, GOLD, METAL);
  }
  // três Nopoms descansando, selados, olhando para a taverna
  nopom(SF.P(-6, 0.3, -12.3), -Math.PI / 2 + 0.25, { col: [0.52, 0.84, 0.78], mane: [0.98, 0.62, 0.52], bl: [0.84, 0.26, 0.28], curl: 0.35 });
  nopom(SF.P(-7.6, 0.3, -2.2), -Math.PI / 2 - 0.15, { col: [0.98, 0.76, 0.84], mane: [0.6, 0.5, 0.92], bl: [0.3, 0.52, 0.8], curl: 1 });
  nopom(SF.P(2.0, 0.3, 7.4), -Math.PI / 2 - 1.25, { col: [0.78, 0.9, 0.52], mane: [0.98, 0.78, 0.36], bl: [0.58, 0.36, 0.72], curl: -1 });
  // balcão de aluguel com toldo, tratador, placa com cabeça de Nopom
  const BK = frame(SF.P(-11.5, 0.3, -10.8), UP, faceYaw(SF.P(-11.5, 0, -10.8), SF.P(-24, 0, -2)));
  fbox(BK, 0, 0.6, 0.6, 1.6, 0.6, 0.4, WOODC, WOOD); fbox(BK, 0, 1.24, 0.65, 1.75, 0.06, 0.5, WOODL, WOOD);
  for (const s of [-1, 1]) fcyl(BK, [s * 1.6, 0, -0.6], [s * 1.6, 3.0, -0.6], 0.09, 6, WOODD, WOOD), fcyl(BK, [s * 1.6, 0, 0.9], [s * 1.6, 2.6, 0.9], 0.09, 6, WOODD, WOOD);
  for (let k = 0; k < 6; k++) { const E = BK.P(-1.5 + 0.25 + k * 0.5, 2.6, 1.0), Tp = BK.P(-1.5 + 0.25 + k * 0.5, 3.1, -0.7), sl = scl(sub(Tp, E), 0.5); box(lerp(E, Tp, 0.5), scl(BK.X, 0.25), sl, scl(norm(cross(BK.X, sl)), 0.05), k % 2 ? [0.98, 0.94, 0.86] : [0.2, 0.56, 0.6], PLAIN); }
  fbox(BK, 0.9, 1.6, 0.4, 0.35, 0.3, 0.03, [0.2, 0.24, 0.22]); for (let j = 0; j < 3; j++) fbox(BK, 0.9, 1.75 - j * 0.14, 0.44, 0.24 - j * 0.04, 0.02, 0.01, [0.96, 0.96, 0.9], EMIT);
  person(at(BK, 0, 0, -0.2, 0, 3), 'keeper');
  tankard(BK.P(-1.0, 1.3, 0.7)); fbox(BK, -0.3, 1.36, 0.7, 0.22, 0.06, 0.16, PARCH[0]);
  const SG = frame(SF.P(-13.6, 0.3, 11.5), UP, -Math.PI / 2);
  for (const s of [-1, 1]) fcyl(SG, [s * 1.3, -0.3, 0], [s * 1.3, 2.8, 0], 0.11, 6, VERM);
  fbox(SG, 0, 2.2, 0, 1.4, 0.55, 0.08, WOODL, WOOD); fbox(SG, 0, 2.2, 0.05, 1.25, 0.42, 0.05, [0.2, 0.52, 0.56]);
  nopom(SG.P(0, 3.35, 0.05), faceYaw(SG.P(0, 0, 0), SG.P(0, 0, 5)), { headOnly: true, k: 0.5, col: [0.52, 0.84, 0.78], mane: [0.98, 0.62, 0.52] });
  // feno, cochos, rack de selas e biruta
  for (const [x, z, r] of [[4, -11, 0], [6.2, -11.4, 0.3], [5, -11.2, 0]]) { const H = frame(SF.P(x, 0.3, z), UP, r); fbox(H, 0, 0.45, 0, 0.9, 0.45, 0.55, [0.94, 0.8, 0.42]); for (const s of [-1, 1]) fbox(H, s * 0.45, 0.45, 0, 0.04, 0.47, 0.57, [0.7, 0.5, 0.26]); }
  fbox(SF, 5.3, 1.32, -11.2, 0.9, 0.42, 0.55, [0.94, 0.8, 0.42]);
  for (const z of [-3, 3]) { fs(7.5, 0.7, z, 0.6, 0.4, 1.6, WOODC, WOOD); fs(7.5, 1.08, z, 0.48, 0.03, 1.48, [0.5, 0.76, 0.9]); }
  fcyl(SF, [9, 0.3, 9.5], [9, 1.8, 9.5], 0.1, 6, WOODD, WOOD); fcyl(SF, [12, 0.3, 9.5], [12, 1.8, 9.5], 0.1, 6, WOODD, WOOD); fcyl(SF, [8.8, 1.8, 9.5], [12.2, 1.8, 9.5], 0.12, 6, WOODD, WOOD);
  for (const [x, c] of [[9.8, [0.84, 0.26, 0.28]], [11.2, [0.3, 0.52, 0.8]]]) { fs(x, 1.55, 9.5, 0.45, 0.06, 0.55, c); for (const s of [-1, 1]) fs(x, 1.15, 9.5 + s * 0.55, 0.45, 0.4, 0.04, c); blob(SF.P(x, 1.95, 9.5), [0.38, 0.18, 0.44], ICO1, LEATHER, PLAIN); }
  fcyl(SF, [13, 0.3, -13], [13, 8.5, -13], 0.12, 6, IRON, METAL);
  { const pts = [], n = 7; for (let k = 0; k <= n; k++) { const t = k / n; pts.push(SF.P(13 + t * 3.4, 8.3 - t * 0.6, -13 + t * 1.4)); } tube(pts, pts.map((_, k) => 0.55 - (k / n) * 0.3), 10, (p, t) => (Math.floor(t * 5) % 2 ? [0.98, 0.96, 0.92] : [0.92, 0.32, 0.26]), LEAF + 0.25, true); }
  for (const [x, z] of [[-13.5, -8], [-13.5, 8]]) lantern(SF, x, z, 2.2, 0.3);
}

// ---------------- Nopoms em voo, com cavaleiros ----------------
FLY.forEach((f, k) => nopom(f.p, f.yaw, { fly: true, k: 1.3, col: f.col, mane: f.mane, bl: f.bl, rider: CLOTH[(k * 2 + 1) % CLOTH.length] }));

// ---------------- ilhas-loja ----------------
function isle(c, Rr, rc, seed) {
  lathe(c, [[0.01, -Rr * 1.7, 0, 0, rc], [Rr * 0.22, -Rr * 1.35, 0.3, 0.6, rc], [Rr * 0.46, -Rr * 0.95, 0.3, 1, rc], [Rr * 0.7, -Rr * 0.55, 0.25, 1, rc], [Rr * 0.92, -Rr * 0.22, 0.18, 0.8, rc], [Rr, -0.4, 0.12, 0.3, rc], [Rr * 0.97, 0.2, 0.04, 0.1, rc], [0.01, 0.3, 0, 0, rc]], 28, seed, ID, ROCK);
  lathe(c, [[Rr * 1.03, -0.9, 0.04, 0.3, GRASSD], [Rr * 1.01, 0.35, 0.03, 0.15, GRASS], [Rr * 0.75, 0.95, 0.01, 0.05, GRASS], [0.01, 1.05, 0, 0, GRASS]], 28, seed + 1, ID, GROUND);
  for (let k = 0; k < Rr * 0.6; k++) { // raízes penduradas
    const a = R() * TAU, rr = Rr * (0.3 + R() * 0.6), p = [c[0] + Math.cos(a) * rr, c[1] - Rr * 1.6 * (1 - rr / Rr) ** 0.9 * 0.85 + 0.5, c[2] + Math.sin(a) * rr], l = 3 + R() * 6, pts = [];
    for (let j = 0; j <= 5; j++) pts.push(add(p, [Math.sin(j + k) * 0.5, -l * (j / 5), Math.cos(j * 1.3 + k) * 0.5]));
    tube(pts, pts.map((_, j) => 0.3 * (1 - j / 6.5)), 5, [0.5, 0.62, 0.38], pts.map((_, j) => LEAF + 0.02 + 0.3 * j / 5), true);
  }
  for (let k = 0; k < 3; k++) { const a = R() * TAU, d = Rr * (1.25 + R() * 0.5), p = [c[0] + Math.cos(a) * d, c[1] - Rr * (0.4 + R() * 0.8), c[2] + Math.sin(a) * d]; if (!nearCam(p, 6)) rock(p, [1.4 + R() * 1.6, 1.2 + R(), 1.4 + R() * 1.2], rc); }
  billow([c[0], c[1] - Rr * 1.55, c[2]], Rr * 0.55, 3, seed);
}
const SHOPS = [
  { kind: 'pocao', c: [-150, 62, 60], R: 17 }, { kind: 'ferreiro', c: [-110, 40, -150], R: 18 }, { kind: 'frutas', c: [120, 55, 150], R: 16 },
  { kind: 'mapas', c: [190, 75, -40], R: 17 }, { kind: 'magia', c: [40, 85, -190], R: 16 }, { kind: 'armadura', c: [-200, 70, -40], R: 18 },
];
function dock(S, Rr) { // píer de madeira virado para a tartaruga
  fbox(S, 0, 1.0, Rr * 0.9 + 2.6, 1.5, 0.15, 3.4, WOODL, WOOD);
  for (const s of [-1, 1]) for (const z of [Rr * 0.9 + 1.2, Rr * 0.9 + 5.6]) fcyl(S, [s * 1.4, -1.5, z], [s * 1.4, 1.9, z], 0.16, 6, WOODD, WOOD);
  for (const s of [-1, 1]) fbox(S, s * 1.4, 1.9, Rr * 0.9 + 3.4, 0.06, 0.06, 2.4, WOODD, WOOD);
  lantern(S, 1.4, Rr * 0.9 + 6.0, 1.9, 1.1);
}
function shopSign(S, x, z, em) {
  fcyl(S, [x, 0.6, z], [x, 3.4, z], 0.12, 6, WOODD, WOOD); fbox(S, x, 3.0, z + 0.15, 0.85, 0.6, 0.07, WOODL, WOOD);
  const c = S.P(x, 3.0, z + 0.26);
  if (em === 'pocao') { blob(c, [0.32, 0.3, 0.06], ICO1, [0.5, 0.9, 0.5], EMIT); box(add(c, scl(S.U, 0.38)), scl(S.X, 0.1), scl(S.U, 0.14), scl(S.Z, 0.05), [0.9, 0.9, 0.86], PLAIN); }
  if (em === 'ferreiro') { box(c, scl(S.X, 0.42), scl(S.U, 0.12), scl(S.Z, 0.05), IRON, METAL); box(add(c, scl(S.U, -0.24)), scl(S.X, 0.18), scl(S.U, 0.14), scl(S.Z, 0.05), IRON, METAL); }
  if (em === 'frutas') { blob(c, [0.3, 0.28, 0.08], ICO1, [0.92, 0.26, 0.24], PLAIN); blob(add(c, add(scl(S.U, 0.3), scl(S.X, 0.1))), [0.14, 0.07, 0.04], ICO1, [0.3, 0.66, 0.3], PLAIN); }
  if (em === 'mapas') { cyl(add(c, scl(S.Z, -0.03)), add(c, scl(S.Z, 0.04)), 0.4, 16, GOLD, METAL); box(add(c, scl(S.Z, 0.06)), scl(add(S.X, S.U), 0.07), scl(sub(S.U, S.X), 0.28), scl(S.Z, 0.02), [0.84, 0.24, 0.24], PLAIN); }
  if (em === 'magia') { spike(add(c, scl(S.U, -0.35)), add(c, scl(S.U, 0.4)), 0.22, 4, [0.72, 0.5, 1.0], EMIT); }
  if (em === 'armadura') { blob(c, [0.32, 0.38, 0.06], ICO1, STEEL, METAL); box(add(c, scl(S.Z, 0.05)), scl(S.X, 0.05), scl(S.U, 0.3), scl(S.Z, 0.02), [0.84, 0.24, 0.24], PLAIN); }
}
SHOPS.forEach((H, i) => {
  const [x, y, z] = H.c, rc = ROCKC[i % 3]; isle(H.c, H.R, rc, i * 3.7 + 1);
  const S = frame([x, y + 1.0, z], UP, faceYaw([x, 0, z], [0, 0, 0])), fs = (a, b, cc, hx, hy, hz, col, m = PLAIN) => fbox(S, a, b, cc, hx, hy, hz, col, m);
  dock(S, H.R); shopSign(S, 3.2, H.R * 0.72, H.kind);
  { // emblema gigante flutuando sobre a ilha, legível de longe
    const k = 2.7, Q = (x, y, z = 0) => S.P(2 + x * k, 15.5 + y * k, 2 + z * k), sz = (v) => v.map((q) => q * k), hc = { pocao: [0.5, 1, 0.56], ferreiro: [1, 0.6, 0.25], frutas: [1, 0.5, 0.4], mapas: [1, 0.9, 0.6], magia: [0.75, 0.5, 1], armadura: [1, 0.85, 0.5] }[H.kind];
    glow(Q(0, 0, -0.4), 3.5 * k, hc, 0.45);
    if (H.kind === 'pocao') { blob(Q(0, -0.2), sz([1.2, 1.15, 1.2]), ICO2, [0.4, 1.0, 0.52], EMIT); blob(Q(-0.4, 0.2, 0.9), sz([0.25, 0.2, 0.1]), ICO1, [0.9, 1, 0.9], EMIT); cyl(Q(0, 0.8), Q(0, 1.9), 0.42 * k, 10, [0.86, 0.96, 0.92]); cyl(Q(0, 1.9), Q(0, 2.4), 0.5 * k, 10, WOODC, WOOD); }
    if (H.kind === 'ferreiro') { const st = [0.6, 0.64, 0.76]; box(Q(0, 0), scl(S.X, 1.4 * k), scl(S.U, 0.3 * k), scl(S.Z, 0.55 * k), st, METAL); box(Q(0, -0.62), scl(S.X, 0.5 * k), scl(S.U, 0.35 * k), scl(S.Z, 0.38 * k), st, METAL); box(Q(0, -1.1), scl(S.X, 0.95 * k), scl(S.U, 0.2 * k), scl(S.Z, 0.55 * k), st, METAL); spike(Q(-1.35, 0.05), Q(-2.6, 0.1), 0.32 * k, 8, st, METAL);
      cyl(Q(0.4, 0.3), Q(1.3, 1.9), 0.13 * k, 6, WOODC, WOOD); box(Q(1.35, 2.0), scl(norm(sub(Q(1.75, 1.8), Q(0.95, 2.2))), 0.55 * k), scl(norm(sub(Q(1.3, 1.9), Q(0.4, 0.3))), 0.25 * k), scl(S.Z, 0.25 * k), [0.36, 0.38, 0.46], METAL);
      for (let j = 0; j < 8; j++) blob(Q((R() - 0.5) * 2.2, 0.5 + R() * 1.2, 0.3), sz([0.1, 0.1, 0.1]), ICO1, [1.0, 0.72, 0.3], EMIT + 0.1 + j * 0.04); }
    if (H.kind === 'frutas') { blob(Q(0, 0), sz([1.35, 1.2, 1.35]), ICO2, [0.95, 0.2, 0.18], PLAIN); blob(Q(-0.45, 0.4, 0.95), sz([0.22, 0.18, 0.1]), ICO1, [1, 0.8, 0.8], EMIT); cyl(Q(0, 1.0), Q(0.15, 1.75), 0.12 * k, 6, [0.4, 0.28, 0.2]); blob(Q(0.65, 1.55), sz([0.6, 0.14, 0.3]), ICO1, [0.36, 0.76, 0.34], PLAIN); }
    if (H.kind === 'mapas') { cyl(Q(-1.6, 0.9), Q(1.6, 0.9), 0.42 * k, 14, PARCH[2]); for (const e of [-1, 1]) cyl(Q(e * 1.6, 0.9), Q(e * 1.85, 0.9), 0.52 * k, 12, WOODD, WOOD); cyl(Q(-0.15, 0.9), Q(0.15, 0.9), 0.46 * k, 14, [0.3, 0.5, 0.8]);
      box(Q(0, -0.35), scl(S.X, 1.45 * k), scl(S.U, 1.2 * k), scl(S.Z, 0.04 * k), [0.96, 0.88, 0.7], PLAIN); cyl(Q(-1.5, -1.55), Q(1.5, -1.55), 0.22 * k, 10, PARCH[2]);
      blob(Q(-0.6, -0.1, 0.06), sz([0.55, 0.4, 0.04]), ICO1, [0.5, 0.76, 0.42], PLAIN, 0.3, 3); blob(Q(0.55, -0.7, 0.06), sz([0.4, 0.3, 0.04]), ICO1, [0.5, 0.76, 0.42], PLAIN, 0.3, 5);
      for (let j = 0; j < 8; j++) { const a2 = j * Math.PI / 4, l = j % 2 ? 0.28 : 0.5; spike(Q(0.75, 0.15, 0.08), Q(0.75 + Math.cos(a2) * l, 0.15 + Math.sin(a2) * l, 0.08), 0.07 * k, 4, j % 2 ? [0.4, 0.3, 0.24] : GOLD, METAL); } }
    if (H.kind === 'magia') { const c = Q(0, 0); spike(c, Q(0, 1.4), 0.95 * k, 6, [0.74, 0.52, 1.0], EMIT + 0.3); spike(c, Q(0, -1.2), 0.95 * k, 6, [0.74, 0.52, 1.0], EMIT + 0.3); for (let j = 0; j < 3; j++) { const q = Q(Math.cos(j * 2.1) * 1.8, 0.3 * j - 0.3, Math.sin(j * 2.1) * 1.8); spike(q, add(q, scl(S.U, 0.7 * k)), 0.3 * k, 5, [0.5, 0.9, 1.0], EMIT + 0.12 + j * 0.1); spike(q, add(q, scl(S.U, -0.5 * k)), 0.3 * k, 5, [0.5, 0.9, 1.0], EMIT + 0.12 + j * 0.1); } }
    if (H.kind === 'armadura') { // escudo heráldico (topo reto, ponta embaixo) com brasão nas duas faces e espadas cruzadas
      const half = [[1.3, 0.95], [1.3, 0.0], [1.2, -0.6], [0.95, -1.1], [0.55, -1.55], [0, -1.95]], outl = [...half, ...half.slice(0, -1).reverse().map(([x, y]) => [-x, y])];
      const slab = (g, z0, z1, c, m) => { const P2 = outl.map(([x, y]) => [x * g, (y + 0.5) * g - 0.5]), ct = [0, -0.45];
        for (const [z, n] of [[z1, S.Z], [z0, scl(S.Z, -1)]]) { const c0 = vert(Q(ct[0], ct[1], z), n, c, m), ids = P2.map(([x, y]) => vert(Q(x, y, z), n, c, m)); for (let j = 0; j < ids.length; j++) I.push(c0, ids[j], ids[(j + 1) % ids.length]); }
        for (let j = 0; j < P2.length; j++) { const [x0, y0] = P2[j], [x1, y1] = P2[(j + 1) % P2.length]; let n = norm(add(scl(S.X, y1 - y0), scl(S.U, -(x1 - x0)))); if ((x0 + x1) * 0.5 * (y1 - y0) - ((y0 + y1) * 0.5 + 0.45) * (x1 - x0) < 0) n = scl(n, -1);
          const q = [Q(x0, y0, z0), Q(x1, y1, z0), Q(x1, y1, z1), Q(x0, y0, z1)].map((pp) => vert(pp, n, c, m)); I.push(q[0], q[1], q[2], q[0], q[2], q[3]); } };
      for (const e of [-1, 1]) { const d = norm(add(scl(S.X, e * 0.6), scl(S.U, 0.8))), pn = norm(cross(d, S.Z)), o = Q(0, 0, 0), A = (t) => add(o, scl(d, t * k));
        box(A(0), scl(d, 2.0 * k), scl(pn, 0.13 * k), scl(S.Z, 0.05 * k), [0.86, 0.9, 0.96], METAL); spike(A(2.0), A(2.35), 0.13 * k, 4, [0.86, 0.9, 0.96], METAL);
        box(A(-2.05), scl(pn, 0.55 * k), scl(d, 0.08 * k), scl(S.Z, 0.1 * k), GOLD, METAL); cyl(A(-2.1), A(-2.65), 0.1 * k, 6, [0.42, 0.26, 0.18]); blob(A(-2.75), sz([0.17, 0.17, 0.17]), ICO1, GOLD, METAL); }
      slab(1.12, -0.12, 0.12, GOLD, METAL); slab(1.0, 0.12, 0.2, [0.82, 0.2, 0.22], PLAIN); slab(1.0, -0.2, -0.12, [0.82, 0.2, 0.22], PLAIN);
      for (const z of [0.22, -0.22]) { box(Q(0, -0.35, z), scl(S.X, 0.16 * k), scl(S.U, 1.15 * k), scl(S.Z, 0.03 * k), GOLD, METAL); box(Q(0, 0.3, z), scl(S.X, 1.0 * k), scl(S.U, 0.16 * k), scl(S.Z, 0.03 * k), GOLD, METAL); } }
  }
  for (const [tx, tz] of [[-H.R * 0.58, -H.R * 0.42], [H.R * 0.55, -H.R * 0.5]]) cherry(0, 0, 4.5 + R() * 1.5, S.P(tx, -0.2, tz), i % 2 ? PINK : [[0.5, 0.78, 0.44], [0.42, 0.72, 0.5], [0.58, 0.8, 0.4]]);
  for (let k = 0; k < 3; k++) fbox(S, 4.5 + k * 0.5, 0.42 + (k === 2 ? 0.8 : 0), -1.5 + (k === 2 ? -0.25 : k * 0.95), 0.42, 0.42, 0.42, WOODC, WOOD);
  if (H.kind === 'pocao') { // cabana redonda lilás, telhado cônico roxo, caldeirão verde borbulhante
    fcyl(S, [0, -0.5, -2], [0, 4.6, -2], 3.8, 18, [0.82, 0.74, 0.92], STONE); fcone(S, [0, 4.4, -2], 5.0, 5.6, 18, ROOFP, ROOF);
    fcyl(S, [1.8, 6, -3], [1.8, 9.6, -3], 0.45, 10, [0.5, 0.84, 0.66]); blob(S.P(1.8, 9.9, -3), [0.6, 0.5, 0.6], ICO1, [0.6, 1.0, 0.6], EMIT); glow(S.P(1.8, 10.1, -3), 3, [0.6, 1.0, 0.6], 0.6); smoke(S.P(1.8, 10.3, -3));
    fs(0, 1.3, 1.82, 0.85, 1.3, 0.1, DOOR, WOOD); win(frame(S.P(-2.6, 0, 0.75), UP, faceYaw(S.P(0, 0, -2), S.P(-2.6, 0, 0.75))), 0, 2.4, 0, { hw: 0.55, hh: 0.6, shut: false, flowers: false });
    blob(S.P(-2.4, 0.7, 4.4), [1.0, 0.8, 1.0], ICO2, [0.22, 0.2, 0.26], METAL); fcyl(S, [-2.4, 1.3, 4.4], [-2.4, 1.42, 4.4], 0.86, 14, [0.4, 1.0, 0.5], EMIT); glow(S.P(-2.4, 1.7, 4.4), 3.4, [0.5, 1.0, 0.5], 0.8);
    for (let k = 0; k < 4; k++) blob(S.P(-2.6 + k * 0.2, 1.75 + k * 0.35, 4.3 + (k % 2) * 0.2), [0.15, 0.15, 0.15], ICO1, [0.7, 1.0, 0.7], EMIT + 0.1 + k * 0.1);
    fs(2.2, 1.0, 2.6, 1.3, 0.08, 0.4, WOODC, WOOD); for (let k = 0; k < 5; k++) { const bc = pick([[0.9, 0.36, 0.6], [0.4, 0.72, 1.0], [0.6, 1.0, 0.5], [1.0, 0.8, 0.3]]); fcyl(S, [1.2 + k * 0.5, 1.08, 2.6], [1.2 + k * 0.5, 1.45, 2.6], 0.15, 8, bc, EMIT); fcyl(S, [1.2 + k * 0.5, 1.45, 2.6], [1.2 + k * 0.5, 1.65, 2.6], 0.06, 6, [0.9, 0.86, 0.8]); }
    fs(2.2, 0.5, 2.6, 0.12, 0.5, 0.3, WOODD, WOOD); person(at(S, -0.9, 0, 4.2, 0, 12), 'mage', { col: [0.5, 0.3, 0.7] });
  } else if (H.kind === 'ferreiro') { // forja de pedra aberta, bigorna, armas e escudos
    fs(0, 2.3, -3, 4.6, 2.8, 2.6, STONEC, STONE); fs(0, 2.0, -0.3, 3.8, 2.0, 0.2, [0.16, 0.14, 0.16]);
    gableRoof(S, 0, -3, 9.6, 5.6, 5.1, ROOFG, STONEC);
    fs(-3.2, 4, -3.6, 0.8, 4.4, 0.8, STONED, STONE); smoke(S.P(-3.2, 8.6, -3.6));
    fs(-1.8, 0.9, 0.2, 1.3, 0.9, 1.0, STONED, STONE); fs(-1.8, 1.85, 0.2, 1.0, 0.08, 0.75, [1.0, 0.56, 0.22], EMIT); glow(S.P(-1.8, 2.3, 0.4), 4, [1.0, 0.5, 0.2], 0.9);
    fs(1.6, 0.45, 2.6, 0.3, 0.45, 0.3, IRON, METAL); fs(1.6, 1.0, 2.6, 0.85, 0.16, 0.35, IRON, METAL); spike(S.P(2.4, 1.0, 2.6), S.P(3.0, 1.0, 2.6), 0.15, 6, IRON, METAL);
    fs(3.6, 1.5, -0.1, 0.9, 0.06, 0.06, WOODD, WOOD); for (let k = 0; k < 4; k++) { fs(3.0 + k * 0.4, 1.2, 0.0, 0.04, 0.85, 0.09, STEEL, METAL); fs(3.0 + k * 0.4, 1.9, 0.0, 0.16, 0.04, 0.06, GOLD, METAL); }
    for (const [sx, sc] of [[-3.2, [0.8, 0.26, 0.26]], [0.2, [0.26, 0.44, 0.72]]]) { fcyl(S, [sx, 2.8, -0.38], [sx, 2.8, -0.2], 0.75, 16, sc); fcyl(S, [sx, 2.8, -0.2], [sx, 2.8, -0.12], 0.22, 10, GOLD, METAL); }
    person(at(S, 0.6, 0, 2.6, 1.6, 2.6), 'barkeep', { col: [0.5, 0.36, 0.3] });
  } else if (H.kind === 'frutas') { // barraca com toldo listrado, caixotes de frutas e abóbora
    fs(0, 0.9, 1.0, 2.8, 0.9, 1.0, WOODC, WOOD);
    for (const [a, b] of [[-2.7, 0.1], [2.7, 0.1], [-2.7, 2.1], [2.7, 2.1]]) fcyl(S, [a, 0, b], [a, b > 1 ? 3.6 : 4.4, b], 0.12, 6, WOODD, WOOD);
    for (let k = 0; k < 8; k++) { const E = S.P(-2.8 + 0.35 + k * 0.7, 3.5, 2.7), Tp = S.P(-2.8 + 0.35 + k * 0.7, 4.5, -0.2), sl = scl(sub(Tp, E), 0.5); box(lerp(E, Tp, 0.5), scl(S.X, 0.35), sl, scl(norm(cross(S.X, sl)), 0.06), k % 2 ? [0.98, 0.95, 0.86] : [0.3, 0.66, 0.42], PLAIN); }
    for (let k = 0; k < 4; k++) { const cx = -2.1 + k * 1.4; fs(cx, 1.95, 1.2, 0.6, 0.15, 0.55, WOODL, WOOD); const fc = [[0.94, 0.26, 0.24], [1.0, 0.6, 0.2], [0.98, 0.86, 0.3], [0.5, 0.76, 0.3]][k]; for (let j = 0; j < 6; j++) blob(S.P(cx - 0.35 + (j % 3) * 0.35, 2.2, 0.95 + Math.floor(j / 3) * 0.45), [0.19, 0.18, 0.19], ICO1, fc, PLAIN); }
    for (const [a, b] of [[3.8, 2.6], [4.4, 1.4]]) { fs(a, 0.4, b, 0.42, 0.4, 0.42, WOODC, WOOD); for (let j = 0; j < 4; j++) blob(S.P(a - 0.2 + (j % 2) * 0.4, 0.88, b - 0.2 + Math.floor(j / 2) * 0.4), [0.2, 0.18, 0.2], ICO1, j % 2 ? [0.94, 0.3, 0.26] : [0.98, 0.84, 0.3], PLAIN); }
    blob(S.P(-3.9, 0.7, 2.6), [0.9, 0.7, 0.9], ICO2, [1.0, 0.56, 0.2], PLAIN, 0.15); fcyl(S, [-3.9, 1.3, 2.6], [-3.85, 1.7, 2.6], 0.1, 5, [0.36, 0.5, 0.26]);
    fs(-3.8, 0.45, 0.4, 0.5, 0.45, 0.5, [0.86, 0.76, 0.56]); person(at(S, 0.3, 0, -0.6, 0, 6), 'merchant');
  } else if (H.kind === 'mapas') { // torre fina com plataforma e luneta, globo e pergaminhos
    fcyl(S, [-1.5, -0.5, -2.5], [-1.5, 9.5, -2.5], 2.6, 16, [0.92, 0.84, 0.7], STONE); fcone(S, [-1.5, 12.0, -2.5], 3.6, 4.2, 16, ROOFB, ROOF);
    fcyl(S, [-1.5, 9.5, -2.5], [-1.5, 9.9, -2.5], 3.6, 16, WOODL, WOOD); for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; fcyl(S, [-1.5 + Math.cos(a) * 3.4, 9.9, -2.5 + Math.sin(a) * 3.4], [-1.5 + Math.cos(a) * 3.4, 10.9, -2.5 + Math.sin(a) * 3.4], 0.06, 5, WOODD, WOOD); }
    for (const a of [0, 2.1, 4.2]) fcyl(S, [-1.5 + Math.cos(a) * 2.9, 9.9, -2.5 + Math.sin(a) * 2.9], [-1.5 + Math.cos(a) * 2.9, 12.1, -2.5 + Math.sin(a) * 2.9], 0.1, 5, WOODD, WOOD);
    fcyl(S, [-0.2, 10.8, -1.0], [1.0, 11.4, 0.6], 0.2, 10, BRASS, METAL); fcyl(S, [1.0, 11.4, 0.6], [1.2, 11.5, 0.85], 0.26, 10, IRON, METAL);
    fs(-1.5, 1.2, 0.1, 0.7, 1.2, 0.1, DOOR, WOOD); win(frame(S.P(-1.5, 0, 0.1), UP, faceYaw([x, 0, z], [0, 0, 0])), 0, 6.5, 0, { hw: 0.5, hh: 0.7, shut: false, flowers: false });
    fcyl(S, [2.5, 0, 1.6], [2.5, 1.0, 1.6], 0.1, 6, WOODD, WOOD); blob(S.P(2.5, 1.6, 1.6), [0.6, 0.6, 0.6], ICO2, [0.4, 0.66, 0.9], PLAIN); ring(S.P(2.5, 1.6, 1.6), [0.3, 0, 1], 0.7, 0.05, BRASS, METAL);
    for (let k = 0; k < 5; k++) fcyl(S, [3.6, 0.3 + k * 0.0, 0.2 + k * 0.32], [4.6, 0.3, 0.3 + k * 0.32], 0.14, 8, PARCH[k % 3]);
    person(at(S, 1.0, 0, 2.8, 0, 8), 'merchant', { col: [0.3, 0.5, 0.7] });
  } else if (H.kind === 'magia') { // pagode pequeno com cristais flutuantes e pedras rúnicas
    fs(0, 0.4, -2.5, 3.2, 0.4, 3.2, STONED, STONE); for (const [a, b] of [[-2.6, -5.1], [2.6, -5.1], [-2.6, 0.1], [2.6, 0.1]]) fcyl(S, [a, 0.8, b], [a, 4.6, b], 0.25, 8, [0.5, 0.36, 0.72]);
    fs(0, 2.6, -4.9, 2.6, 1.8, 0.2, [0.92, 0.88, 0.8]);
    lathe(S.P(0, 0, -2.5), [[2.6, 4.55, 0, 0, ROOFP], [5.0, 4.5, 0, 0, ROOFP], [4.2, 5.0, 0, 0, ROOFP], [1.6, 6.2, 0, 0, ROOFP], [1.5, 6.3, 0, 0, [0.95, 0.88, 0.7]], [1.5, 7.0, 0, 0, [0.95, 0.88, 0.7]], [3.0, 6.95, 0, 0, ROOFP], [2.4, 7.4, 0, 0, ROOFP], [0.4, 8.8, 0, 0, ROOFP], [0.01, 9.0, 0, 0, ROOFP]], 4, 0, rotXZ(0, 0, Math.PI / 4 + faceYaw([x, 0, z], [0, 0, 0])), ROOF);
    fcyl(S, [0, 8.8, -2.5], [0, 10.4, -2.5], 0.1, 5, GOLD, METAL);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU, p = S.P(Math.cos(a) * 1.4, 2.4 + (k % 2) * 0.6, -2.5 + Math.sin(a) * 1.4), cc = k % 2 ? [0.72, 0.5, 1.0] : [0.5, 0.9, 1.0]; spike(add(p, [0, -0.5, 0]), add(p, [0, 0.7, 0]), 0.3, 5, cc, EMIT + 0.1 + k * 0.08); spike(add(p, [0, -0.5, 0]), add(p, [0, -1.0, 0]), 0.3, 5, cc, EMIT + 0.1 + k * 0.08); glow(p, 2.6, cc, 0.6); }
    for (let k = 0; k < 4; k++) { const a = 0.6 + k * 0.8, p = S.P(Math.cos(a) * 6, 0, 2.6 + Math.sin(a) * 2.2); box(add(p, [0, 1.0, 0]), [0.45, 0, 0], [0, 1.0, 0], [0, 0, 0.35], [0.66, 0.64, 0.72], STONE); blob(add(p, [0, 1.3, 0.36]), [0.2, 0.2, 0.05], ICO1, [0.6, 0.94, 1.0], EMIT); }
    person(at(S, 0.8, 0.8, -1.0, 0, 6), 'mage', { col: [0.24, 0.3, 0.6] });
  } else if (H.kind === 'armadura') { // tenda listrada, manequins de armadura, couro
    fcyl(S, [0, 0, -2.2], [0, 3.0, -2.2], 3.9, 16, (p) => (Math.floor((Math.atan2(p[2] - S.P(0, 0, -2.2)[2], p[0] - S.P(0, 0, -2.2)[0]) / TAU) * 16 + 16) % 2 ? [0.98, 0.94, 0.86] : [0.82, 0.3, 0.3]), PLAIN);
    fcone(S, [0, 3.0, -2.2], 4.4, 3.6, 16, (p) => (Math.floor((Math.atan2(p[2] - S.P(0, 0, -2.2)[2], p[0] - S.P(0, 0, -2.2)[0]) / TAU) * 16 + 16) % 2 ? [0.98, 0.94, 0.86] : [0.82, 0.3, 0.3]), ROOF);
    fcyl(S, [0, 6.4, -2.2], [0, 8.0, -2.2], 0.07, 5, GOLD, METAL); box(S.P(0.6, 7.7, -2.2), scl(S.X, 0.55), scl(S.U, 0.3), scl(S.Z, 0.03), GOLD, LEAF + 0.3);
    fs(0, 1.25, 1.72, 1.0, 1.25, 0.04, [0.2, 0.16, 0.18]);
    for (const mx of [-2.8, 2.8]) { const Mq = at(S, mx, 0, 2.6, mx * 0.3, 8); fcyl(Mq, [0, 0, 0], [0, 0.9, 0], 0.08, 5, WOODD, WOOD); person(Mq, 'warrior', { col: STEEL, sc: 1.0 }); }
    fs(0, 0.6, 3.6, 1.6, 0.6, 0.5, WOODC, WOOD); for (let k = 0; k < 3; k++) blob(S.P(-1 + k, 1.35, 3.6), [0.42, 0.18, 0.32], ICO1, LEATHER, PLAIN);
    person(at(S, -1.0, 0, 2.6, 0, 9), 'warrior', { col: [0.6, 0.3, 0.3] });
  }
});
// ilhotas distantes (silhuetas) para dar profundidade
for (let k = 0; k < 5; k++) { const a = 0.4 + k * 1.25 + R() * 0.3, r = 520 + R() * 280, c = [Math.cos(a) * r, 70 + R() * 80, Math.sin(a) * r]; if (nearCam(c, 40)) continue; isle(c, 8 + R() * 7, [0.7, 0.64, 0.74], 40 + k); }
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
fn hash2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2f(1, 0)), s.x), mix(hash2(i + vec2f(0, 1)), hash2(i + vec2f(1, 1)), s.x), s.y);
}
// fim de tarde: horizonte pêssego do lado do sol, lavanda do lado oposto
fn fogCol(d: vec3f) -> vec3f {
  let s = max(dot(normalize(vec3f(d.x, 0.0, d.z) + vec3f(0.0001)), normalize(vec3f(u.sun.x, 0.0, u.sun.z))), 0.0);
  var c = mix(vec3f(0.86, 0.76, 0.9), vec3f(1.0, 0.8, 0.66), pow(s, 2.5));
  return mix(c, vec3f(0.8, 0.72, 0.9), smoothstep(0.0, -0.4, d.y));
}
fn fogF(dist: f32) -> f32 { return 1.0 - exp(-max(dist - 200.0, 0.0) * 0.0015); }
fn fogA(dist: f32, d: vec3f) -> f32 { return fogF(dist) * (1.0 - 0.45 * smoothstep(0.05, 0.7, d.y)); }
`;

const SCENE = COMMON + /* wgsl */ `
@group(0) @binding(1) var shT: texture_depth_2d;
@group(0) @binding(2) var shS: sampler_comparison;
struct VI { @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) m: f32 };
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) @interpolate(flat) m: f32 };
fn wind(p: vec3f, m: f32) -> vec3f {
  let id = floor(m + 0.001); let w = m - id; let t = u.cam.w;
  if (w > 0.5) { // Nopom em voo: onda serpenteante ao longo do corpo + flutuação
    let a = (w - 0.5) * 2.0;
    return p + vec3f(0.0, sin(t * 2.2 + (p.x + p.z) * 0.35) * 0.5 * a + sin(t * 0.9 + p.x * 0.01) * 1.0 * a, 0.0);
  }
  if (w < 0.01) { return p; }
  if (id == 1.0) { let ph = p.x * 0.3 + p.z * 0.25 + p.y * 0.2; return p + vec3f(sin(t * 1.1 + ph), sin(t * 1.7 + ph * 1.7) * 0.4, cos(t * 0.9 + ph * 1.3)) * w * 0.35; }
  if (id == 10.0) { let k = max(abs(p.x) - 50.0, 0.0) * 0.3 * w; let ph = select(0.0, 1.6, p.z < 0.0); return p + vec3f(0.0, sin(t * 0.7 + ph) * k, cos(t * 0.7 + ph) * k * 0.4); }
  if (id == 2.0) { return p + vec3f(0.0, sin(t * 1.4 + w * 25.0) * 0.22, 0.0); }
  return p + vec3f(0.0, sin(t * 0.5 + p.x * 0.013 + p.z * 0.017) * w * 3.0, 0.0);
}
@vertex fn vs(v: VI) -> VO {
  var o: VO; let p = wind(v.p, v.m);
  o.pos = u.vp * vec4f(p, 1.0); o.wp = p; o.n = v.n; o.c = v.c; o.m = v.m; return o;
}
@vertex fn vsShadow(v: VI) -> @builtin(position) vec4f { return u.lvp * vec4f(wind(v.p, v.m), 1.0); }
fn shadow(wp: vec3f, n: vec3f) -> f32 {
  let lp = u.lvp * vec4f(wp + n * 0.18, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || lp.z > 1.0) { return 1.0; }
  let tx = 0.5 / 4096.0; let z = lp.z - 0.0003;
  var s = textureSampleCompareLevel(shT, shS, uv + vec2f(-tx, -tx), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(tx, -tx), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(-tx, tx), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(tx, tx), z);
  return smoothstep(0.4, 0.6, s * 0.25);
}
fn segD(p: vec2f, a: vec2f, b: vec2f) -> f32 { let ab = b - a; let t = clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0); return length(p - a - ab * t); }
fn hexEdge(p: vec2f) -> vec3f { // distância à borda do hexágono (0.5 no centro) + id da célula
  let r = vec2f(1.0, 1.7320508); let h = r * 0.5;
  let a = p - r * floor(p / r) - h; let b = (p - h) - r * floor((p - h) / r) - h;
  let g = select(b, a, dot(a, a) < dot(b, b));
  let q = abs(g);
  return vec3f(0.5 - max(dot(q, normalize(vec2f(1.0, 1.7320508))), q.x), p - g);
}
struct FO { @location(0) c: vec4f, @location(1) n: vec4f };
@fragment fn fs(i: VO) -> FO {
  let id = floor(i.m + 0.001); let V = normalize(u.cam.xyz - i.wp);
  var N = normalize(i.n);
  if (id == 1.0 && dot(N, V) < 0.0) { N = -N; }
  var o: FO; o.n = vec4f(N, id);
  if (id == 2.0) { o.c = vec4f(i.c, 1.0); return o; }
  let L = u.sun.xyz; let ndl = dot(N, L); let t = u.cam.w;
  let dist = length(u.cam.xyz - i.wp);
  var lit = min(smoothstep(0.0, 0.05, ndl), shadow(i.wp, N));
  let sat = max(i.c.r, max(i.c.g, i.c.b)) - min(i.c.r, min(i.c.g, i.c.b));
  var litC = i.c; var shC = i.c * mix(vec3f(0.5, 0.48, 0.74), vec3f(0.68, 0.52, 0.6), smoothstep(0.2, 0.5, sat));
  var rimC = vec3f(1.0, 0.85, 0.72) * 0.2; var rimT = 0.72; var spec = 0.0;
  if (id == 3.0) { // grama: manchas de sol, trilhas de terra e florzinhas
    let g = smoothstep(0.52, 0.55, vnoise(i.wp.xz * 0.07) * 0.7 + vnoise(i.wp.xz * 0.23) * 0.3);
    litC = mix(i.c, i.c * vec3f(1.12, 1.08, 0.84), g);
    let q = i.wp.xz;
    let pd = min(min(segD(q, vec2f(0.0, 14.0), vec2f(0.0, 47.0)), segD(q, vec2f(16.0, 6.0), vec2f(35.0, 0.0))), min(segD(q, vec2f(-16.0, 6.0), vec2f(-21.5, 2.0)), segD(q, vec2f(0.0, 14.0), vec2f(16.0, 6.0))));
    let pw = 1.7 + (vnoise(q * 0.4) - 0.5) * 0.8;
    let path = 1.0 - smoothstep(pw - 0.1, pw, pd);
    let stn = step(0.42, vnoise(q * 1.2)) * path;
    litC = mix(litC, mix(vec3f(0.92, 0.8, 0.6), vec3f(0.84, 0.8, 0.76), stn), path);
    let cell = floor(q * 1.1); let h = hash2(cell);
    let fo = fract(q * 1.1) - 0.5 - (vec2f(hash2(cell + 3.1), hash2(cell + 7.7)) - 0.5) * 0.5;
    let fd = step(length(fo), 0.14) * step(0.88, h) * (1.0 - smoothstep(30.0, 70.0, dist)) * (1.0 - path);
    let fc = select(select(vec3f(1.0, 0.98, 0.94), vec3f(1.0, 0.7, 0.82), h > 0.94), vec3f(1.0, 0.86, 0.36), h > 0.975);
    litC = mix(litC, fc, fd);
    shC = litC * vec3f(0.52, 0.56, 0.76);
  } else if (id == 4.0) { // rocha das ilhas em faixas
    let side = 1.0 - smoothstep(0.72, 0.9, abs(N.y));
    let ph = i.wp.y * 0.16 + vnoise(i.wp.xz * 0.06) * 1.6;
    let band = step(0.62, fract(ph));
    let ln = 1.0 - smoothstep(0.0, 0.04, abs(fract(ph) - 0.62));
    litC = mix(i.c, i.c * vec3f(0.86, 0.8, 0.88), band * side);
    litC = mix(litC, litC * 0.64, ln * side * 0.8 * (1.0 - smoothstep(80.0, 240.0, dist)));
    shC = litC * vec3f(0.48, 0.44, 0.7);
  } else if (id == 5.0) { // tijolos
    var uv: vec2f;
    if (abs(N.y) > 0.7) { uv = i.wp.xz; } else { let tg = normalize(vec2f(-N.z, N.x)); uv = vec2f(dot(i.wp.xz, tg), i.wp.y); }
    let row = floor(uv.y / 0.6); let bx = (uv.x + row * 0.5) / 1.1;
    let fu = fract(bx); let fv = fract(uv.y / 0.6);
    let mortar = max(1.0 - smoothstep(0.03, 0.07, min(fu, 1.0 - fu) * 1.4), 1.0 - smoothstep(0.04, 0.1, min(fv, 1.0 - fv)));
    litC = i.c * (0.86 + 0.22 * hash2(vec2f(floor(bx), row)));
    litC = mix(litC, i.c * 0.55, mortar * (1.0 - smoothstep(40.0, 110.0, dist)));
    shC = litC * vec3f(0.5, 0.48, 0.72);
  } else if (id == 6.0) {
    spec = 1.0; rimC = vec3f(1.0, 0.95, 0.85) * 0.3; rimT = 0.62; shC = i.c * vec3f(0.42, 0.42, 0.64);
  } else if (id == 7.0) { // tábuas
    let hz = abs(N.y) > 0.7;
    var uv: vec2f;
    if (hz) { uv = i.wp.xz; } else { let tg = normalize(vec2f(-N.z, N.x)); uv = vec2f(dot(i.wp.xz, tg), i.wp.y); }
    let pw = select(uv.y, uv.x, hz) * 2.0; let pl = floor(pw); let f = fract(pw);
    let along = select(uv.x, uv.y, hz);
    let seam = max(1.0 - smoothstep(0.0, 0.07, min(f, 1.0 - f)), (1.0 - smoothstep(0.0, 0.04, abs(fract(along * 0.4 + hash2(vec2f(pl, 1.0))) - 0.5) - 0.46)) * 0.0);
    litC = i.c * (0.88 + 0.22 * hash2(vec2f(pl, floor(along * 0.4 + hash2(vec2f(pl, 1.0))))));
    litC = mix(litC, litC * 0.62, seam * (1.0 - smoothstep(30.0, 90.0, dist)));
    shC = litC * vec3f(0.52, 0.46, 0.68);
  } else if (id == 8.0) { // nuvens: branco, rosa e lavanda em três tons duros
    let sh = shadow(i.wp, N);
    let pf = i.wp.xz * 0.05; let h0 = vnoise(pf); let gx = vnoise(pf + vec2f(0.12, 0.0)) - h0; let gz = vnoise(pf + vec2f(0.0, 0.12)) - h0;
    let Nb = normalize(N + vec3f(-gx, 0.0, -gz) * 6.5 * (1.0 - smoothstep(100.0, 360.0, dist)));
    let l = dot(Nb, L) * sh;
    litC = mix(vec3f(0.99, 0.82, 0.86), vec3f(1.0, 0.97, 0.95), smoothstep(0.4, 0.44, l));
    shC = vec3f(0.72, 0.68, 0.92);
    lit = smoothstep(-0.02, 0.02, l);
    let q = vec2f(i.wp.x * 0.01, i.wp.z * 0.0035 - t * 0.012);
    let st = smoothstep(0.66, 0.7, vnoise(q * 3.0) * 0.7 + vnoise(q * 9.0) * 0.3);
    litC = mix(litC, vec3f(1.0, 1.0, 1.0), st * 0.7); shC = mix(shC, vec3f(0.8, 0.76, 0.96), st * 0.6);
    rimC = vec3f(1.0, 0.84, 0.76) * 0.3; rimT = 0.66;
  } else if (id == 9.0) { // casco: escudos hexagonais com juntas douradas e anéis de crescimento
    let hp = vec2f(i.wp.x, i.wp.z / 1.22) * 0.042;
    let he = hexEdge(hp);
    let cell = hash2(he.yz);
    litC = i.c * (0.88 + 0.24 * cell);
    let rg = 1.0 - smoothstep(0.0, 0.05, abs(fract(he.x * 7.0) - 0.5) - 0.38);
    litC = mix(litC, litC * vec3f(0.8, 0.86, 0.94), rg * step(0.07, he.x) * 0.6);
    let sm = 1.0 - smoothstep(0.025, 0.045, he.x);
    litC = mix(litC, vec3f(0.99, 0.82, 0.44), sm);
    shC = mix(litC * vec3f(0.46, 0.48, 0.74), vec3f(0.7, 0.48, 0.4), sm);
    spec = 0.6; rimC = vec3f(0.8, 0.95, 1.0) * 0.25;
  } else if (id == 10.0) { // pele: barriga clara e pintas
    let sp = smoothstep(0.64, 0.68, vnoise(i.wp.xz * 0.11 + vec2f(i.wp.y * 0.07, 0.0))) * step(i.wp.y, 40.0);
    litC = mix(i.c, i.c * vec3f(0.8, 0.9, 0.86), sp);
    litC = mix(litC, vec3f(0.98, 0.95, 0.84), smoothstep(-0.25, -0.6, N.y));
    shC = litC * vec3f(0.52, 0.54, 0.8); rimC = vec3f(1.0, 0.9, 0.8) * 0.3;
  } else if (id == 11.0) { // telhas
    let tg = normalize(vec2f(-N.z, N.x) + vec2f(0.0001, 0.0));
    let rv = i.wp.y * 2.2; let row = floor(rv);
    let along = dot(i.wp.xz, tg) * 1.4 + row * 0.5;
    let fv = fract(rv); let fu = fract(along);
    let ed = max(1.0 - smoothstep(0.0, 0.14, fv), 1.0 - smoothstep(0.0, 0.08, min(fu, 1.0 - fu)));
    litC = i.c * (0.86 + 0.24 * hash2(vec2f(floor(along), row)));
    litC = mix(litC, litC * 0.6, ed * (1.0 - smoothstep(40.0, 120.0, dist)) * step(-0.2, N.y));
    if (N.y < -0.2) { litC = i.c * 0.82; }
    shC = litC * vec3f(0.5, 0.46, 0.7);
  } else if (id == 1.0) {
    shC = i.c * vec3f(0.5, 0.5, 0.76); rimC = vec3f(1.0, 0.92, 0.85) * 0.25;
  }
  var c = mix(shC, litC, lit);
  if (id != 8.0) { let bo = smoothstep(-0.38, -0.46, N.y) * 0.55; c = mix(c, litC * vec3f(1.0, 0.86, 0.9), bo * (1.0 - lit)); } // luz rebatida das nuvens
  if (spec > 0.0) { let h = normalize(L + V); c += vec3f(1.0, 0.96, 0.88) * step(0.965, dot(N, h)) * lit * 0.5 * spec; }
  let rim = smoothstep(rimT, rimT + 0.04, 1.0 - max(dot(N, V), 0.0));
  c += rimC * rim * (0.3 + 0.7 * lit);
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
  let t = smoothstep(-0.02, 0.55, d.y);
  var c = mix(fogCol(d), vec3f(0.34, 0.38, 0.7), t);
  let s = max(dot(d, u.sun.xyz), 0.0);
  c += vec3f(1.0, 0.68, 0.44) * pow(s, 10.0) * 0.32;
  c = mix(c, vec3f(1.0, 0.96, 0.84), smoothstep(0.9986, 0.999, s));
  let pr = d.xz / max(d.y + 0.08, 0.04);
  let cl = vnoise(pr * vec2f(0.6, 1.6) + vec2f(u.cam.w * 0.004, 0.0)) * 0.6 + vnoise(pr * 2.3) * 0.4;
  let fw = max(fwidth(cl), 0.002);
  let hm = smoothstep(0.03, 0.12, d.y) * (1.0 - smoothstep(0.32, 0.58, d.y));
  let cm = smoothstep(0.62 - fw, 0.62 + fw, cl) * hm;
  let core = smoothstep(0.69 - fw, 0.69 + fw, cl);
  let lit = smoothstep(0.5 - fw, 0.5 + fw, vnoise(pr * 0.6 + vec2f(0.4, 0.3)));
  var cc = mix(vec3f(0.78, 0.6, 0.86), vec3f(0.98, 0.74, 0.84), lit);
  cc = mix(cc, mix(vec3f(0.98, 0.78, 0.86), vec3f(1.0, 0.9, 0.82), lit), core);
  let edge = (1.0 - smoothstep(fw * 0.5, fw * 2.0, abs(cl - 0.62))) * hm;
  c = mix(c, cc, cm);
  c = mix(c, vec3f(0.46, 0.34, 0.6), edge * 0.75);
  let st = step(0.997, hash2(floor(d.xz / max(d.y, 0.05) * 60.0))) * smoothstep(0.45, 0.8, d.y); // primeiras estrelas
  return c + vec3f(st * 0.5);
}
@fragment fn fsComp(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let p = vec2i(fp.xy);
  let d = ld(p);
  let ndc = vec2f(fp.x * u.scr.z * 2.0 - 1.0, 1.0 - fp.y * u.scr.w * 2.0);
  let h4 = u.ivp * vec4f(ndc, d, 1.0);
  let wp = h4.xyz / h4.w; let ro = u.cam.xyz; let dir = normalize(wp - ro);
  var c: vec3f;
  let skyC = sky(dir);
  if (d >= 1.0) { c = skyC; } else {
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
    if (abs(n0.w - 8.0) < 0.5) { e = max(smoothstep(0.05, 0.12, lap), me * 0.85) * 0.65; }
    let dist = length(wp - ro);
    e *= mix(1.0, 0.7, smoothstep(140.0, 500.0, dist));
    let fa = fogA(dist, dir);
    e *= 1.0 - smoothstep(0.6, 0.9, fa);
    let ink = c * vec3f(0.22, 0.18, 0.3) + vec3f(0.03, 0.02, 0.05);
    c = mix(c, ink, e);
    c = mix(c, fogCol(dir), fa);
  }
  let l = dot(c, vec3f(0.299, 0.587, 0.114));
  c = mix(vec3f(l), c, 1.1);
  let uv = fp.xy * u.scr.zw;
  c *= 1.0 - 0.28 * pow(length((uv - 0.5) * vec2f(1.0, 0.9)) * 1.35, 2.6);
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
  let a = col.a * (1.0 - smoothstep(90.0, 460.0, d)) * smoothstep(2.0, 12.0, d);
  o.col = vec4f(col.rgb * a, 1.0); o.kind = 0.0; return o;
}
@fragment fn fsGlow(i: GO) -> @location(0) vec4f {
  let r = length(i.uv); let g = pow(max(1.0 - r, 0.0), 2.4);
  return vec4f(i.col.rgb * g, 0.0);
}
// partículas: poeira dourada e pétalas de cerejeira caindo perto do casco
@vertex fn vsMote(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> GO {
  let f = f32(ii);
  let h = vec3f(fract(sin(f * 12.9898) * 43758.5453), fract(sin(f * 78.233) * 12543.123), fract(sin(f * 39.425) * 24634.633));
  let box = vec3f(80.0, 44.0, 80.0); let t = u.cam.w;
  let petal = h.x < 0.45;
  var p = h * box;
  if (petal) { p.y -= t * (0.7 + h.z * 0.8); p.x += t * 0.8 + sin(t * 0.8 + f) * 2.0; p.z += t * 0.5 + cos(t * 0.6 + f * 1.3) * 2.0; }
  else { p.y += t * 0.25; p.x += sin(t * 0.4 + f) * 1.4 + t * 0.3; p.z += cos(t * 0.33 + f * 1.3) * 1.4; }
  let rel = p - u.cam.xyz + box * 0.5;
  let wpos = u.cam.xyz + rel - box * floor(rel / box) - box * 0.5;
  var c = corner(vi);
  var kind = 0.0; var size = 0.03 + h.z * 0.035; var col = vec4f(1.0, 0.94, 0.82, 0.4);
  if (petal) {
    kind = 1.0; size = 0.09 + h.z * 0.07; col = vec4f(1.0, 0.74, 0.84, 0.95);
    let a = t * (1.0 + h.y * 2.0) + f; c = vec2f(c.x * cos(a) - c.y * sin(a), (c.x * sin(a) + c.y * cos(a)) * 0.6);
    col.a *= (1.0 - smoothstep(60.0, 110.0, length(wpos.xz))) * smoothstep(38.0, 46.0, wpos.y);
  }
  let wp = wpos + (rightV() * c.x + upV() * c.y) * size;
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0); o.uv = corner(vi); o.wp = wp;
  let d = length(wpos - u.cam.xyz);
  col.a *= smoothstep(3.0, 7.0, d) * (1.0 - smoothstep(26.0, 40.0, d));
  o.col = col; o.kind = kind; return o;
}
@fragment fn fsMote(i: GO) -> @location(0) vec4f {
  let r = length(i.uv);
  if (i.kind > 0.5) {
    let m = abs(i.uv.x) + abs(i.uv.y); if (m > 1.0 || i.col.a < 0.02) { discard; }
    var cc = i.col.rgb; if (i.uv.y > 0.2) { cc = vec3f(1.0, 0.88, 0.92); }
    return vec4f(cc * i.col.a, i.col.a);
  }
  let a = smoothstep(1.0, 0.8, r) * i.col.a; if (a < 0.01) { discard; }
  return vec4f(i.col.rgb * a, a);
}
// fumaça das chaminés: sobe, cresce e some em degraus
@vertex fn vsSmoke(@builtin(vertex_index) vi: u32, @location(0) e: vec4f) -> GO {
  let k = floor(e.w); let sd = fract(e.w); let t = u.cam.w;
  let life = fract(t * 0.09 + k / 10.0 + sd * 7.0 + fract(k * 0.618) * 0.05);
  let ctr = e.xyz + vec3f(-life * life * 4.0 + sin(life * 5.0 + k * 2.1) * 0.5 * life, life * 7.0, -life * life * 3.0 + cos(life * 4.0 + k * 1.7) * 0.5 * life);
  let c = corner(vi); let far = smoothstep(60.0, 260.0, length(ctr - u.cam.xyz)); let size = (0.55 + life * 2.4) * (1.0 + far * 0.9);
  let wp = ctr + (rightV() * c.x + upV() * c.y) * size;
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0); o.uv = c; o.wp = ctr;
  o.col = vec4f(1.0, 1.0, 1.0, 0.55 * (1.0 - far * 0.45) * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.35, 0.95, life))); o.kind = life; return o;
}
@fragment fn fsSmoke(i: GO) -> @location(0) vec4f {
  let r = length(i.uv) + (vnoise(i.uv * 2.3 + i.wp.xz * 0.37) - 0.5) * 0.45; if (r > 1.0) { discard; }
  let lt = step(-0.1, dot(i.uv, normalize(vec2f(0.6, 0.8))) + (vnoise(i.uv * 3.0 + i.wp.xy) - 0.5) * 0.3);
  var c = mix(vec3f(0.7, 0.66, 0.82), vec3f(0.98, 0.94, 0.92), lt);
  let dv = i.wp - u.cam.xyz; let dist = length(dv);
  c = mix(c, fogCol(dv / dist), fogA(dist, dv / dist));
  var a = i.col.a * (1.0 - smoothstep(0.85, 1.0, r)) * smoothstep(8.0, 22.0, dist);
  a = floor(a * 4.0 + 0.5) / 4.0;
  if (a < 0.01) { discard; }
  return vec4f(c * a, a);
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
const gbuf = mkBuf(new Float32Array(GLOW), GPUBufferUsage.VERTEX);
const sbuf = mkBuf(new Float32Array(SMOKE), GPUBufferUsage.VERTEX), NSMOKE = SMOKE.length / 4;
const ubuf = device.createBuffer({ size: 320, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

const VL = [{ arrayStride: 40, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x3' }, { shaderLocation: 3, offset: 36, format: 'float32' }] }];
const SH = 4096;
const shadowTex = device.createTexture({ size: [SH, SH], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING });
const GB = [{ format: 'rgba8unorm' }, { format: 'rgba16float' }], DEP = { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less' };
const pShadow = device.createRenderPipeline({ layout: 'auto', vertex: { module: mScene, entryPoint: 'vsShadow', buffers: VL }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 3, depthBiasSlopeScale: 2.5 } });
const pScene = device.createRenderPipeline({ layout: 'auto', vertex: { module: mScene, entryPoint: 'vs', buffers: VL }, fragment: { module: mScene, entryPoint: 'fs', targets: GB }, primitive: { topology: 'triangle-list', cullMode: 'none' }, depthStencil: DEP });
const pComp = device.createRenderPipeline({ layout: 'auto', vertex: { module: mComp, entryPoint: 'vsFull' }, fragment: { module: mComp, entryPoint: 'fsComp', targets: [{ format: FMT }] }, primitive: { topology: 'triangle-list' } });
const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
const PRE = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
const fxDepth = { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'less' };
const pGlow = device.createRenderPipeline({
  layout: 'auto', vertex: { module: mFx, entryPoint: 'vsGlow', buffers: [{ arrayStride: 32, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }] }] },
  fragment: { module: mFx, entryPoint: 'fsGlow', targets: [{ format: FMT, blend: ADD }] }, primitive: { topology: 'triangle-list' }, depthStencil: fxDepth,
});
const pMote = device.createRenderPipeline({ layout: 'auto', vertex: { module: mFx, entryPoint: 'vsMote' }, fragment: { module: mFx, entryPoint: 'fsMote', targets: [{ format: FMT, blend: PRE }] }, primitive: { topology: 'triangle-list' }, depthStencil: fxDepth });
const pSmoke = device.createRenderPipeline({
  layout: 'auto', vertex: { module: mFx, entryPoint: 'vsSmoke', buffers: [{ arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }] }] },
  fragment: { module: mFx, entryPoint: 'fsSmoke', targets: [{ format: FMT, blend: PRE }] }, primitive: { topology: 'triangle-list' }, depthStencil: fxDepth,
});
const shSampler = device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' });
const ub = { binding: 0, resource: { buffer: ubuf } };
const bgShadow = device.createBindGroup({ layout: pShadow.getBindGroupLayout(0), entries: [ub] });
const bgScene = device.createBindGroup({ layout: pScene.getBindGroupLayout(0), entries: [ub, { binding: 1, resource: shadowTex.createView() }, { binding: 2, resource: shSampler }] });
const bgGlow = device.createBindGroup({ layout: pGlow.getBindGroupLayout(0), entries: [ub] });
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
const SUN = norm([0.35, 0.55, 0.75]);
const NEAR = 0.3, FAR = 4000;
const view = { eye: [0, 0, 0], target: [0, 0, 0], fov: 60 };
const setView = (p) => { view.eye = [...p.eye]; view.target = [...p.target]; view.fov = p.fov; };
setView(PRESETS[0]);

function frameData(t, w, h) {
  const vw = lookAt(view.eye, view.target, [0, 1, 0]);
  const vp = mul4(perspective((view.fov * Math.PI) / 180, w / h, NEAR, FAR), vw);
  const lc = [0, 45, 10], le = add(lc, scl(SUN, 600));
  const lvp = mul4(ortho(-165, 165, -165, 165, 200, 1100), lookAt(le, lc, [0, 1, 0]));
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
  p.setPipeline(pScene); p.setBindGroup(0, bgScene); p.setVertexBuffer(0, vbuf); p.setIndexBuffer(ibuf, 'uint32'); p.drawIndexed(I.length); p.end();
  const out = ctx.getCurrentTexture().createView();
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
  p.setPipeline(pComp); p.setBindGroup(0, RT.bgComp); p.draw(3); p.end();
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' } });
  p.setPipeline(pGlow); p.setBindGroup(0, bgGlow); p.setVertexBuffer(0, gbuf); p.draw(6, GLOW.length / 8);
  p.setPipeline(pSmoke); p.setBindGroup(0, bgSmoke); p.setVertexBuffer(0, sbuf); p.draw(6, NSMOKE);
  p.setPipeline(pMote); p.setBindGroup(0, bgMote); p.draw(6, 3500); p.end();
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
    for (const k of [0, 1, 4, 5]) { setView(PRESETS[k]); const t0 = performance.now(); for (let i = 0; i < 40; i++) { render(i * 0.016); await device.queue.onSubmittedWorkDone(); } res.push(((performance.now() - t0) / 40).toFixed(2)); }
    await post('bench.txt', `${adapter.info?.vendor} ${adapter.info?.architecture} ms/frame(1600x900): ${res.join(' ')}`);
  }
  await post('done.txt', `ok verts=${V.length / 10} tris=${I.length / 3} glows=${GLOW.length / 8} fumaça=${NSMOKE}`);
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
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); stopTour(); const o = sub(view.eye, view.target), r = clamp(len(o) * Math.exp(e.deltaY * 0.001), 3, 600); view.eye = add(view.target, scl(norm(o), r)); }, { passive: false });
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
      const f = norm(sub(view.target, view.eye)), r = norm([-f[2], 0, f[0]]), sp = 30 * dt * (keys.has('shift') ? 3 : 1);
      let m = [0, 0, 0];
      if (keys.has('w')) m = add(m, f); if (keys.has('s')) m = sub(m, f); if (keys.has('d')) m = add(m, r); if (keys.has('a')) m = sub(m, r);
      if (keys.has('e')) m[1] += 1; if (keys.has('q')) m[1] -= 1;
      m = scl(m, sp); view.eye = add(view.eye, m); view.target = add(view.target, m);
    }
    // limites do mapa: não atravessar as nuvens nem o gramado
    const hr = Math.hypot(view.eye[0], view.eye[2]);
    if (hr > 600) { const k = 600 / hr, d = [view.eye[0] * (k - 1), 0, view.eye[2] * (k - 1)]; view.eye = add(view.eye, d); view.target = add(view.target, d); }
    const onTop = Math.hypot(view.eye[0], view.eye[2] / 1.22) < 55, gmin = onTop ? gy(view.eye[0], view.eye[2]) + 1.2 : cloudH(view.eye[0], view.eye[2]) + 4;
    if (view.eye[1] < gmin) view.eye[1] = gmin; if (view.eye[1] > 500) view.eye[1] = 500;
    render(now, (frameN++ & 1) === 0);
    if (CINE && frameN === 3) parent.postMessage('mapa-pronto', location.origin); // shaders prontos: a contagem pode mostrar
    fN++; fT += dt; if (fT > 0.5) { fpsEl.textContent = `${Math.round(fN / fT)} fps`; fN = 0; fT = 0; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
