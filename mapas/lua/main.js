// A Meia-Lua dos Rhems — vila de casas-ninho penduradas por cordas numa meia-lua gigante no céu noturno.
// Cel shading em WebGPU puro (sem engines, sem bibliotecas).
const Q = new URLSearchParams(location.search);
const CAPTURE = Q.get('capture'); // 'shots' | 'orbit' | 'bench'
const canvas = document.getElementById('c');
const post = (name, body) => fetch('/save?dir=lua&name=' + name, { method: 'POST', body });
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

// ---------------- paleta noturna ----------------
const MOON = SHELL, WEAVE = 12;
const MOONC = [1.0, 0.93, 0.7], TWIG = [0.72, 0.55, 0.37], TWIGD = [0.5, 0.36, 0.25], ROPE = [0.86, 0.76, 0.58];
const HUTC = [[0.78, 0.74, 1.0], [0.62, 0.9, 0.86], [1.0, 0.8, 0.72], [1.0, 0.92, 0.7], [0.86, 0.7, 0.96]];
const ROOFC = [[0.36, 0.4, 0.78], [0.26, 0.6, 0.66], [0.6, 0.36, 0.68], [0.86, 0.42, 0.52], [0.3, 0.36, 0.62]];
const FUR = [[0.68, 0.74, 1.0], [0.62, 0.92, 0.88], [0.88, 0.74, 1.0], [1.0, 0.82, 0.9], [0.78, 0.9, 1.0]];
const GLOWC = [[1.0, 0.86, 0.4], [0.56, 0.96, 1.0], [0.8, 1.0, 0.56], [1.0, 0.62, 0.86]];
const LANT = [[1.0, 0.78, 0.4], [0.6, 0.94, 1.0], [1.0, 0.62, 0.72], [0.84, 1.0, 0.6]];
const faceRot = (n) => { const X = norm(cross(Math.abs(n[1]) > 0.95 ? [1, 0, 0] : UP, n)), Y = cross(n, X); return (v) => add(add(scl(X, v[0]), scl(Y, v[1])), scl(n, v[2])); };
function smoke(p) { const sd = R() * 0.999; for (let k = 0; k < 10; k++) SMOKE.push(p[0], p[1], p[2], k + sd); }

// ---------------- a meia-lua: arco em "C" no plano XY, gordo no meio e afinando nas pontas ----------------
const C0 = [0, 230, 0], RC = 110, PHI = 2.45;
const mR = (f) => 40 * Math.max(0, 1 - (Math.abs(f) / 2.55) ** 2) ** 0.8 + 0.8;
const mP = (f) => [-RC * Math.cos(f), C0[1] + RC * Math.sin(f), 0];
const mOut = (f) => [-Math.cos(f), Math.sin(f), 0];
const mS = (f, a, e = 0) => { const o = mOut(f), r = mR(f) + e; return add(mP(f), add(scl(o, Math.cos(a) * r), [0, 0, Math.sin(a) * r])); };
const mN = (f, a) => norm(add(scl(mOut(f), Math.cos(a)), [0, 0, Math.sin(a)]));
const inMoon = (p, m = 1) => { const dx = p[0] - C0[0], dy = p[1] - C0[1], f = Math.atan2(dy, -dx); if (Math.abs(f) > PHI) return false; return Math.hypot(Math.hypot(dx, dy) - RC, p[2]) < mR(f) + m; };

// pontos especiais (as câmeras dependem deles)
const HERO_TOP = (() => { const p = mS(1.25, Math.PI, -0.3); for (let y = p[1] - 12; y < p[1] + 30; y += 0.5) if (inMoon([p[0], y, 0], 0)) return [p[0], y + 0.5, 0]; return p; })(), HERO_C = add(HERO_TOP, [0, -36, 0]);
const TOPC = mS(Math.PI / 2, 0, -0.2);
const FISH = mS(-2.2, Math.PI, -0.1);
const FTIP = add(mP(-2.545), [-0.3, 0.6, 0]); // pontinha do chifre de baixo
const EL = { f: 2.3 }; EL.top = mS(EL.f, Math.PI, -0.3);

// ---------------- câmeras ----------------
const PRESETS = [
  { name: 'A Meia-Lua', eye: [150, 95, 300], target: [5, 205, 0], fov: 55 },
  { name: 'Vila dos ninhos', eye: [12, 262, 118], target: [-17, 254, 0], fov: 56 },
  { name: 'Varanda de um ninho', eye: add(HERO_C, [11, 4.5, 21]), target: add(HERO_C, [0, 2, 0]), fov: 46 },
  { name: 'Pescador de estrelas', eye: add(FTIP, [7, 4, 25]), target: add(FTIP, [4, -4, 3]), fov: 56 },
  { name: 'Debaixo da lua', eye: [-40, 30, 120], target: [-30, 120, 0], fov: 62 },
  { name: 'Mirante no topo', eye: add(TOPC, [21, 4.5, 13]), target: add(TOPC, [-4, 3.2, -2.5]), fov: 52 },
];
function orbitPose(i, N) {
  const a = (i / N) * TAU, rr = 345 + 35 * Math.sin(2 * a), y = 115 + 45 * Math.sin(a + 0.8);
  return { eye: [Math.sin(a) * rr, y, Math.cos(a) * rr], target: [10, 192, 0], fov: 62 };
}
const CAMSEG = [...PRESETS, ...Array.from({ length: 72 }, (_, i) => orbitPose(i, 72))].map((c) => { const d = sub(c.target, c.eye), L = len(d); return [c.eye, add(c.eye, scl(d, Math.min(300, L) / L))]; });
const segD = (p, a, b) => { const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1); return len(sub(p, add(a, scl(ab, t)))); };
const nearCam = (p, r) => CAMSEG.some(([a, b]) => segD(p, a, b) < r);

function eyeAt(E, r, upv, mo = 0) { // olho fofo: esclera, pupila grande e brilho
  blob(add(E.p, scl(E.n, -r * 0.3)), [r, r * 1.12, r], ICO2, [0.99, 0.98, 0.96], PLAIN + mo);
  const pc = add(E.p, scl(E.n, r * 0.05));
  blob(pc, [r * 0.78, r * 0.86, r * 0.78], ICO2, [0.12, 0.1, 0.2], PLAIN + mo);
  const h = add(add(pc, scl(E.n, r * 0.7)), scl(upv, r * 0.32));
  blob(h, [r * 0.24, r * 0.26, r * 0.24], ICO1, [1, 1, 1], EMIT + mo);
  blob(add(add(pc, scl(E.n, r * 0.74)), scl(upv, -r * 0.3)), [r * 0.1, r * 0.1, r * 0.1], ICO1, [1, 1, 1], EMIT + mo);
}

// ---------------- mar de nuvens noturno ----------------
const cloudH = (x, z) => { const n = fbm(x * 0.005 + 3, z * 0.005, 3), m = noise3(x * 0.018, 3.3, z * 0.018); return (n - 0.45) * 34 + m * m * 22 - 450; };
{
  const N = 200, S = 2600, v0 = V.length / 10, mp = (u) => S * (0.33 * u + 0.67 * u * u * u);
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const x = mp(-1 + (2 * i) / N), z = mp(-1 + (2 * j) / N), y = cloudH(x, z), e = 2;
    vert([x, y, z], norm([cloudH(x - e, z) - cloudH(x + e, z), 2 * e, cloudH(x, z - e) - cloudH(x, z + e)]), [1, 1, 1], CLOUD);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = v0 + j * (N + 1) + i; I.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); }
}
function billow(c, s, n, seed, ico = ICO2) {
  for (let k = 0; k < n; k++) {
    const a = seed * 7.1 + k * 2.4, d = k ? s * (0.5 + 0.4 * R()) : 0, sz = s * (k ? 0.42 + 0.35 * R() : 0.72);
    const p = [c[0] + Math.cos(a) * d, c[1] + sz * 0.2, c[2] + Math.sin(a) * d];
    if (nearCam(p, sz + 8)) continue;
    blob(p, [sz, sz * 0.6, sz], ico, [1, 1, 1], CLOUD + 0.3, 0.12, seed + k);
  }
}
for (let k = 0; k < 140; k++) { const a = R() * TAU, r = 120 + R() ** 0.8 * 1100, x = Math.cos(a) * r, z = Math.sin(a) * r; const sz = 30 + R() ** 2 * 90; billow([x, cloudH(x, z) - 6 + R() * 10, z], sz, 2 + ((R() * 3) | 0), k + 50.5, sz > 70 ? ICO2 : ICO1); }

// ---------------- a lua ----------------
{ const pts = [], rr = []; for (let k = 0; k <= 150; k++) { const f = -2.56 + (5.12 * k) / 150; pts.push(mP(f)); rr.push(mR(f)); } tube(pts, rr, 56, MOONC, MOON, true); }
// flores-lunares brilhando no dorso
for (let k = 0; k < 46; k++) {
  const f = (R() < 0.6 ? 0.2 + R() * 2.0 : -0.2 - R() * 0.4), a = (R() - 0.5) * 1.6, p = mS(f, a, -0.15), n = mN(f, a);
  if (n[1] < 0.25) continue;
  const h = 0.8 + R() * 1.4, c = pick([[0.6, 0.96, 1.0], [0.86, 0.78, 1.0], [1.0, 0.94, 0.7]]), tp = add(p, scl(n, h));
  cyl(p, tp, 0.09, 4, [0.6, 0.66, 0.78]); blob(tp, [0.34, 0.24, 0.34], ICO1, c, EMIT, 0, 0, faceRot(n)); glow(add(tp, scl(n, 0.2)), 2.2, c, 0.45);
}

// ---------------- estrela de 5 pontas ----------------
function star(c, n, R1, col, th = 0.32) {
  const X = norm(cross(Math.abs(n[1]) < 0.9 ? UP : [1, 0, 0], n)), Y = cross(n, X), pts = [];
  for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + Math.PI / 2, r = k % 2 ? R1 * 0.45 : R1; pts.push(add(c, add(scl(X, Math.cos(a) * r), scl(Y, Math.sin(a) * r)))); }
  for (const sg of [1, -1]) { const nn = scl(n, sg), i0 = vert(add(c, scl(n, sg * th * R1)), nn, col, EMIT), ids = pts.map((p) => vert(p, nn, col, EMIT)); for (let k = 0; k < 10; k++) I.push(i0, ids[k], ids[(k + 1) % 10]); }
}
function rope(a, b, r = 0.16, sag = 0) { const pts = []; for (let k = 0; k <= 6; k++) { const t = k / 6; pts.push(add(lerp(a, b, t), [0, -sag * 4 * t * (1 - t), 0])); } tube(pts, pts.map(() => r), 5, ROPE, PLAIN, false); }
function paperLantern(p, s, c) {
  blob(p, [0.6 * s, 0.75 * s, 0.6 * s], ICO2, c, EMIT); cyl(add(p, [0, 0.62 * s, 0]), add(p, [0, 0.85 * s, 0]), 0.36 * s, 8, WOODD, WOOD); cyl(add(p, [0, -0.85 * s, 0]), add(p, [0, -0.62 * s, 0]), 0.36 * s, 8, WOODD, WOOD);
  glow(p, 3.2 * s, c, 0.55);
}
function rwin(p, n, r, gc = WIN) {
  const fr = faceRot(n), X = norm(cross(Math.abs(n[1]) > 0.95 ? [1, 0, 0] : UP, n)), Y = cross(n, X);
  blob(add(p, scl(n, 0.02)), [r, r, 0.14], ICO1, gc, EMIT, 0, 0, fr); ring(add(p, scl(n, 0.1)), n, r, 0.13, WOODD, WOOD, 16, 5);
  box(add(p, scl(n, 0.12)), scl(X, r), scl(Y, 0.05), scl(n, 0.04), WOODD, WOOD); box(add(p, scl(n, 0.12)), scl(X, 0.05), scl(Y, r), scl(n, 0.04), WOODD, WOOD);
  glow(add(p, scl(n, 0.6)), r * 3.2, gc === WIN ? WARM : gc, 0.5);
}
function zzz(p, F, s) { // letras Z grossas amarelas com brilho
  const col = [1.0, 0.92, 0.55], Zd = scl(F.Z, 0.05 * s);
  for (let k = 0; k < 2; k++) { const c = add(p, scl(add(scl(F.X, 0.45 * k), scl(UP, 0.55 * k)), s)), z = (0.14 + k * 0.07) * s, X = scl(F.X, z), Y = scl(UP, z), th = 0.055 * s;
    box(add(c, Y), X, scl(UP, th), Zd, col, EMIT); box(sub(c, Y), X, scl(UP, th), Zd, col, EMIT); box(c, scl(norm(add(X, Y)), z * 1.3), scl(norm(sub(X, Y)), th), Zd, col, EMIT); glow(c, z * 4, col, 0.35); } }

// ---------------- Rhems: corpinho redondo de pelúcia, orelhas longas com ponta luminosa, olhos sonolentos ----------------
function lrot(F, rz = 0, rx = 0) { const cz = Math.cos(rz), sz = Math.sin(rz), cx = Math.cos(rx), sx = Math.sin(rx); return (v) => { let [x, y, z] = v; [y, z] = [y * cx - z * sx, y * sx + z * cx]; [x, y] = [x * cz - y * sz, x * sz + y * cz]; return add(add(scl(F.X, x), scl(F.U, y)), scl(F.Z, z)); }; }
function rhem(p, yaw, op = {}) {
  const s = op.s || 1.25, F = frame(p, UP, yaw), fur = op.fur || pick(FUR), cream = lerp(fur, [1, 0.97, 0.92], 0.72), gc = op.glow || pick(GLOWC);
  const L = (x, y, z) => F.P(x * s, y * s, z * s), D = (x, y, z) => norm(add(add(scl(F.X, x), scl(F.U, y)), scl(F.Z, z))), V3 = (x, y, z) => add(add(scl(F.X, x * s), scl(F.U, y * s)), scl(F.Z, z * s));
  const sit = !!op.sit, by = sit ? 0.8 : 0.96;
  const B = L(0, by, 0), Bs = [0.84 * s, 0.94 * s, 0.84 * s], on = (d) => onE(B, Bs, d);
  blob(B, Bs, ICO2, fur, PLAIN, 0.03, p[0] + p[2]);
  { const E = on(D(0, -0.08, 1)); blob(add(E.p, scl(E.n, -0.37 * s)), [0.6 * s, 0.62 * s, 0.42 * s], ICO3, cream, PLAIN, 0, 0, faceRot(E.n)); }
  for (const sd of [-1, 1]) {
    const E = on(D(sd * 0.32, 0.2, 0.9));
    if (op.sleep) { const pts = []; for (let k = 0; k <= 6; k++) { const a = -1 + k / 3; pts.push(add(add(E.p, scl(E.n, 0.03 * s)), V3(sd * 0.0 + a * 0.13, -Math.abs(a) * 0.05 + 0.02, 0))); } tube(pts, pts.map(() => 0.028 * s), 4, [0.2, 0.14, 0.26], PLAIN, true); }
    else { eyeAt({ p: add(E.p, scl(E.n, 0.02 * s)), n: E.n }, 0.26 * s, UP); if (!op.awake) blob(add(add(E.p, scl(E.n, 0.06 * s)), scl(UP, 0.15 * s)), [0.3 * s, 0.15 * s, 0.24 * s], ICO1, cream, PLAIN, 0, 0, lrot(F, 0, 0)); }
    const base = on(op.hat ? D(sd * 0.66, 0.62, -0.05) : D(sd * 0.4, 0.86, -0.05)).p, t1 = op.earsUp ? 0.35 : 1.0, t2 = op.earsUp ? 1.0 : 2.35;
    const d1 = V3(sd * Math.sin(t1), Math.cos(t1), 0), d2 = V3(sd * Math.sin(t2), Math.cos(t2), 0);
    const c1 = add(base, scl(d1, 0.42)), top1 = add(base, scl(d1, 0.86)), c2 = add(top1, scl(d2, 0.36)), tipP = add(top1, scl(d2, 0.78));
    const pinkIn = lerp(fur, [1.0, 0.66, 0.8], 0.55);
    blob(c1, [0.26 * s, 0.5 * s, 0.08 * s], ICO2, fur, PLAIN, 0, 0, lrot(F, -sd * t1, 0));
    blob(add(c1, V3(0, 0, 0.05)), [0.13 * s, 0.38 * s, 0.05 * s], ICO1, pinkIn, PLAIN, 0, 0, lrot(F, -sd * t1, 0));
    blob(c2, [0.24 * s, 0.44 * s, 0.075 * s], ICO2, fur, PLAIN, 0, 0, lrot(F, -sd * t2, 0));
    blob(add(c2, V3(0, 0, 0.045)), [0.11 * s, 0.32 * s, 0.045 * s], ICO1, pinkIn, PLAIN, 0, 0, lrot(F, -sd * t2, 0));
    blob(tipP, [0.15 * s, 0.15 * s, 0.15 * s], ICO1, gc, EMIT); glow(tipP, 1.3 * s, gc, 0.6);
    blob(L(sd * 0.8, by - 0.12, 0.16), [0.17 * s, 0.26 * s, 0.17 * s], ICO1, fur, PLAIN);
    blob(sit ? L(sd * 0.32, by - 0.68, 0.62) : L(sd * 0.36, 0.08, 0.3), [0.22 * s, 0.12 * s, 0.3 * s], ICO1, cream, PLAIN);
  }
    { const pts = []; for (let k = 0; k <= 6; k++) { const a = -1 + k / 3, E = on(D(a * 0.1, -0.06 + a * a * 0.03, 1)); pts.push(add(E.p, scl(E.n, 0.012 * s))); } tube(pts, pts.map(() => 0.014 * s), 4, [0.36, 0.2, 0.3], PLAIN, true); }
  for (let k = 0; k < 3; k++) { const b = on(D((k - 1) * 0.12, 1, 0.05)).p; spike(b, add(b, V3((k - 1) * 0.18, 0.3 - Math.abs(k - 1) * 0.08, 0.05)), 0.09 * s, 5, fur, PLAIN); }
  blob(L(0, by - 0.5, -0.78), [0.27 * s, 0.27 * s, 0.27 * s], ICO1, cream, PLAIN);
  if (false) { ring(L(0, by + 0.18, 0), UP, 0.8 * s, 0.13 * s, op.scarf, PLAIN, 18, 6); box(L(0.35, by - 0.15, 0.72), scl(F.X, 0.1 * s), scl(UP, 0.3 * s), scl(F.Z, 0.05 * s), op.scarf, PLAIN); }
  if (op.hat) {
    const hc = op.hat, cp = [L(0, by + 0.7, 0), L(0.08, by + 1.35, -0.05), L(0.4, by + 1.7, -0.25), L(0.66, by + 1.62, -0.42)], pts = [], hr = [];
    for (let k = 0; k <= 12; k++) { const t = k / 12, u = 1 - t; pts.push(add(add(scl(cp[0], u * u * u), scl(cp[1], 3 * u * u * t)), add(scl(cp[2], 3 * u * t * t), scl(cp[3], t * t * t)))); hr.push((0.62 * Math.pow(u, 1.15) + 0.05 * t) * s); }
    tube(pts, hr, 18, (pp, t) => (Math.floor(t * 6) % 2 ? [1, 0.96, 0.9] : hc), PLAIN, true);
    ring(L(0, by + 0.7, 0), UP, 0.6 * s, 0.1 * s, [1, 0.96, 0.9], PLAIN, 28, 6); blob(L(0.7, by + 1.55, -0.44), [0.15 * s, 0.15 * s, 0.15 * s], ICO2, [1, 0.97, 0.92], PLAIN);
  }
  if (op.wings) for (const sd of [-1, 1]) {
    const wc = lerp(gc, [1, 1, 1], 0.55);
    blob(L(sd * 0.85, by + 0.55, -0.62), [0.05 * s, 0.85 * s, 0.6 * s], ICO2, wc, PLAIN, 0, 0, lrot(F, -sd * 0.7, -0.25));
    blob(L(sd * 0.7, by - 0.2, -0.62), [0.05 * s, 0.5 * s, 0.38 * s], ICO2, wc, PLAIN, 0, 0, lrot(F, -sd * 1.2, 0.2));
    blob(L(sd * 1.05, by + 0.75, -0.6), [0.07 * s, 0.2 * s, 0.16 * s], ICO1, gc, EMIT, 0, 0, lrot(F, -sd * 0.7, -0.25));
  }
  if (op.lantern) {
    const h = L(0.82, by - 0.1, -0.1), tp = L(1.95, by + 0.45, -0.7), lp = L(1.95, by + 0.13, -0.7), lc = op.lantern === true ? pick(LANT) : op.lantern;
    tube([h, tp], [0.04 * s, 0.035 * s], 4, WOODD, WOOD, true); cyl(tp, lp, 0.012 * s, 3, IRON);
    blob(lp, [0.19 * s, 0.24 * s, 0.19 * s], ICO1, lc, EMIT); cyl(add(lp, [0, 0.2 * s, 0]), add(lp, [0, 0.27 * s, 0]), 0.14 * s, 6, IRON, METAL); glow(lp, 2.6 * s, lc, 0.6);
  }
  if (op.sleep) zzz(L(0.55, by + 1.25, 0.2), F, s);
  return { F, L, s, by };
}

// ---------------- casas-ninho penduradas por cordas ----------------
const NEST = [];
// ponto de amarração: sobe na vertical a partir de y0 até tocar a parte de baixo da lua
const under = (x, z, y0, y1) => { if (inMoon([x, y0, z], 0)) return null; for (let y = y0; y < y1; y += 0.5) if (inMoon([x, y, z], 0)) return [x, y + 0.5, z]; return null; };
const ecOf = (c, kind) => (kind === 1 ? add(c, [0, 8, 0]) : c);
const nestFree = (c, L, top, kind = 0) => {
  const ec = ecOf(c, kind);
  if (c[1] - 18 < 35) return false;
  for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; for (const dy of [-6, -2, 2, 7, 11]) if (inMoon(add(ec, [Math.cos(a) * 8.5, dy, Math.sin(a) * 8.5]), 1)) return false; }
  for (let y = top[1] - 2; y > ec[1] + 12; y -= 2) if (inMoon([top[0], y, top[2]], 0.3)) return false;
  if (Math.abs(c[0] - EL.top[0]) < 11 && Math.abs(c[2]) < 11) return false;
  if (Math.hypot(c[0] - FISH[0], c[1] - FISH[1]) < 34) return false;
  if (nearCam(ec, 16) || NEST.some((n) => len(sub(n.ec, ec)) < 30)) return false;
  if (NEST.some((n) => Math.hypot(n.ec[0] - ec[0], n.ec[2] - ec[2]) < 25 && ((n.ec[1] > ec[1] && n.ec[1] - 10 < top[1]) || (ec[1] > n.ec[1] && ec[1] - 10 < n.top[1])))) return false;
  return true;
};
NEST.push({ top: HERO_TOP, c: HERO_C, ec: HERO_C, L: 17, kind: 0, hero: true, yaw: faceYaw(HERO_C, add(HERO_C, [0.42, 0, 1])) });
for (let k = 0, n = 0; k < 2500 && n < 16; k++) { const x = -96 + R() * 176, z = (R() - 0.5) * 50, top = under(x, z, 232, 390); if (!top) continue; const L = 4 + R() * 44, c = add(top, [0, -L - 19, 0]), kind = pick([0, 0, 1, 2]); if (nestFree(c, L, top, kind)) { NEST.push({ top, c, ec: ecOf(c, kind), L, kind, yaw: (R() - 0.5) * 1.6 }); n++; } }
for (let k = 0, n = 0; k < 2500 && n < 15; k++) { const x = -98 + R() * 162, z = (R() - 0.5) * 50, top = under(x, z, 40, 228); if (!top) continue; const L = 3 + R() * 28, c = add(top, [0, -L - 19, 0]), kind = pick([0, 1, 1, 2]); if (nestFree(c, L, top, kind)) { NEST.push({ top, c, ec: ecOf(c, kind), L, kind, yaw: (R() - 0.5) * 1.6 }); n++; } }
// ninhos nas costas da lua: braços de madeira saindo do lado de fora do arco
const ARMS = [];
for (const [f, za] of [[-0.75, 0.35], [-0.4, -0.3], [0.0, 0.3], [0.35, -0.35], [0.7, 0.3], [-0.05, -0.45], [0.95, -0.2], [-1.0, -0.2], [0.2, 0.55], [-0.55, 0.6], [0.55, -0.6], [1.1, 0.4], [-0.25, -0.62], [0.45, 0.62], [-0.3, 0.5], [0.15, -0.6]]) {
  const p0 = mS(f, za, -1.0), o = mOut(f), dir = norm([o[0], 0.22, Math.sin(za) * 0.5]), T = add(p0, scl(dir, 26)), L = 4 + R() * 5, c = add(T, [0, -L - 19, 0]), kind = pick([0, 2, 0]);
  if (!nestFree(c, L, T, kind)) continue;
  ARMS.push([p0, T]); NEST.push({ top: T, c, ec: ecOf(c, kind), L, kind, yaw: faceYaw(c, add(c, [o[0], 0, 0.6])) + (R() - 0.5) * 0.5 });
}
for (const [p0, T] of ARMS) {
  tube([p0, lerp(p0, T, 0.5), T], [0.75, 0.6, 0.48], 7, WOODD, WOOD, true);
  const pb = add(p0, [0, -9, 0]); let q = pb; for (let k = 0; k < 20 && !inMoon(q, 0); k++) q = add(q, scl(norm(sub(p0, T)), 1)); tube([q, lerp(p0, T, 0.55)], [0.42, 0.36], 6, WOODD, WOOD, true);
  for (const t of [0.3, 0.7]) ring(lerp(p0, T, t), sub(T, p0), 0.68, 0.12, ROPE, PLAIN, 12, 4);
  blob(T, [0.7, 0.7, 0.7], ICO1, WOODD, WOOD); paperLantern(add(lerp(p0, T, 0.75), [0, -1.6, 0]), 0.7, pick(LANT));
}

function nestHouse(N, seed) {
  const { top, c, L, kind } = N, hub = add(top, [0, -L, 0]), F = frame(c, UP, N.yaw), hc = pick(HUTC), rc = pick(ROOFC), lc = pick(LANT);
  ring(add(top, [0, -0.7, 0]), [0, 0, 1], 0.95, 0.22, GOLD, METAL, 12, 5); rope(top, hub, 0.26); ring(hub, [0, 0, 1], 0.6, 0.16, GOLD, METAL, 10, 5);
  if (kind === 1) { // casulo trançado (ninho de tecelão) com janelas redondas e varandinha
    const cp = add(hub, [0, -11, 0]), Fp = frame(cp, UP, N.yaw);
    lathe(cp, [[0.01, -11.2], [1.6, -11.2], [1.7, -9.8], [2.2, -8.3], [3.8, -6.4], [5.6, -3.6], [6.2, -0.4], [5.7, 2.8], [4.2, 5.6], [2.3, 8.2], [0.7, 10.2], [0.01, 10.8]].map(([r, y], k) => [r, y, 0.05, 0.12, k % 2 ? TWIG : TWIGD]), 24, seed, ID, WEAVE);
    blob(add(cp, [0, -11.25, 0]), [1.35, 0.08, 1.35], ICO1, [0.14, 0.1, 0.18], PLAIN);
    for (const th of [-0.55, 0.6]) { const d = add(scl(Fp.X, Math.sin(th)), scl(Fp.Z, Math.cos(th))), p = add(add(cp, [0, -0.6, 0]), scl(d, 6.15)); rwin(p, d, 1.05); }
    fbox(Fp, 0, -3.7, 6.9, 1.5, 0.12, 1.3, WOODL, WOOD); for (const sx of [-1.4, 1.4]) { fcyl(Fp, [sx, -3.6, 8.1], [sx, -2.6, 8.1], 0.07, 4, WOODD, WOOD); } rope(Fp.P(-1.4, -2.65, 8.1), Fp.P(1.4, -2.65, 8.1), 0.07, 0.15);
    for (const sx of [-1.2, 1.2]) spike(Fp.P(sx * 0.6, -6.2, 4.4), Fp.P(sx, -3.8, 6.6), 0.16, 4, TWIGD);
    const lb = add(cp, [0, -11.3, 0]); rope(lb, add(lb, [0, -2.8, 0]), 0.06); paperLantern(add(lb, [0, -3.7, 0]), 1, lc);
    N.porch = Fp.P(0, -3.58, 7.2); N.porchYaw = N.yaw;
    return;
  }
  // cesto de gravetos com cabana
  lathe(c, [[0.01, -5.4], [3.2, -5.1], [5.6, -3.7], [7.0, -1.7], [7.6, 0.3], [7.3, 1.25], [6.5, 1.0], [0.01, 0.95]].map(([r, y], k) => [r, y, 0.05, 0.1, k % 2 ? TWIG : TWIGD]), 26, seed, ID, WEAVE);
  for (let j = 0; j < 3; j++) { const pts = []; for (let k = 0; k <= 30; k++) { const a = (k / 30) * TAU + j, rr = 7.25 + 0.3 * Math.sin(a * 5 + j); pts.push(add(c, [Math.cos(a) * rr, 0.95 + 0.35 * Math.sin(a * 3 + j * 2), Math.sin(a) * rr])); } tube(pts, pts.map(() => 0.34), 5, j % 2 ? TWIG : TWIGD, WEAVE, false); }
  for (let k = 0; k < 10; k++) { const a = R() * TAU, p0 = add(c, [Math.cos(a) * 7.1, 0.2 + R() * 1.0, Math.sin(a) * 7.1]); spike(p0, add(p0, [Math.cos(a + 0.6) * 2.0, 0.5 + R(), Math.sin(a + 0.6) * 2.0]), 0.13, 4, TWIGD, PLAIN); }
  const wallH = kind === 2 ? 3.4 : 4.6, hr = kind === 2 ? 3.6 : 4.3, ry = 0.8 + wallH;
  fcyl(F, [0, 0.8, 0], [0, ry, 0], hr, 20, hc, WOOD);
  if (kind === 2) { blob(F.P(0, ry - 0.3, 0), [hr + 0.9, 3.4, hr + 0.9], ICO2, rc, ROOF); fcyl(F, [0, ry + 2.9, 0], [0, ry + 3.6, 0], 0.18, 6, GOLD, METAL); blob(F.P(0, ry + 3.8, 0), [0.35, 0.35, 0.35], ICO1, lc, EMIT); glow(F.P(0, ry + 3.8, 0), 2, lc, 0.5); }
  else {
    fcone(F, [0, ry - 0.3, 0], hr + 1.6, 5.4, 18, rc, ROOF); ring(F.P(0, ry - 0.2, 0), UP, hr + 1.45, 0.16, WOODD, WOOD, 24, 5);
    fcyl(F, [hr * 0.45, ry + 0.6, -1.4], [hr * 0.45, ry + 3.9, -1.4], 0.42, 8, [0.52, 0.52, 0.64], METAL); fcyl(F, [hr * 0.45, ry + 3.9, -1.4], [hr * 0.45, ry + 4.25, -1.4], 0.6, 8, [0.4, 0.4, 0.52], METAL); if (!NEST.some((n) => n !== N && Math.hypot(n.ec[0] - c[0], n.ec[2] - c[2]) < 26 && n.ec[1] > c[1] && n.ec[1] - c[1] < 80)) { const sp = F.P(hr * 0.45, ry + 4.4, -1.4); let clear = true; for (let y = 0; y < 50; y += 2) if (inMoon(add(sp, [0, y, 0]), 6)) clear = false; if (clear) smoke(sp); }
  }
  fbox(F, 0, 0.8 + 1.3, hr - 0.02, 0.72, 1.3, 0.16, DOOR, WOOD); fcyl(F, [0, 0.8 + 2.6, hr - 0.14], [0, 0.8 + 2.6, hr + 0.14], 0.72, 12, DOOR, WOOD); blob(F.P(0.42, 0.8 + 1.3, hr + 0.18), [0.09, 0.09, 0.09], ICO1, GOLD, METAL);
  for (const th of [-1.05, 1.05]) { const d = add(scl(F.X, Math.sin(th)), scl(F.Z, Math.cos(th))), p = add(F.P(0, 0.8 + wallH * 0.58, 0), scl(d, hr)); rwin(p, d, kind === 2 ? 0.7 : 0.85); }
  // varanda de tábuas presa na borda + poste com lanterna de papel
  fbox(F, 0, 1.05, 8.6, 1.9, 0.14, 1.5, WOODL, WOOD); for (const sx of [-1.5, 1.5]) spike(F.P(sx * 0.7, -2.6, 6.2), F.P(sx, 0.9, 8.6), 0.16, 4, TWIGD);
  fcyl(F, [1.6, 1.1, 9.7], [1.6, 3.7, 9.7], 0.08, 5, WOODD, WOOD); fbox(F, 1.25, 3.7, 9.7, 0.4, 0.05, 0.05, WOODD, WOOD); paperLantern(F.P(0.9, 3.05, 9.7), 0.6, lc);
  // cordas do cesto até o anel
  { const hy = add(c, [0, 13.5, 0]); ring(hy, UP, 6.6, 0.22, WOODD, WOOD, 28, 6);
    for (let k = 0; k < 4; k++) { const a = Math.PI / 4 + (k * Math.PI) / 2, p0 = add(c, [Math.cos(a) * 7.2, 1.2, Math.sin(a) * 7.2]), p1 = add(hy, [Math.cos(a) * 6.6, 0, Math.sin(a) * 6.6]); rope(p0, p1, 0.15); rope(p1, hub, 0.13); if (k === (seed | 0) % 4) paperLantern(add(p1, [0, -1.6, 0]), 0.55, lc); } }
  if (false) { // (escadas removidas)
    const ra = F.P(-0.6, -4.8, 3.0), rb = F.P(0.6, -4.8, 3.0), dn = [0, -5, 0]; rope(ra, add(ra, dn), 0.07); rope(rb, add(rb, dn), 0.07); ring(add(lerp(ra, rb, 0.5), [0, -5.3, 0]), UP, 0.7, 0.16, ROPE, PLAIN, 14, 5);
    for (let y = 1; y < 5; y += 1.1) box(add(lerp(ra, rb, 0.5), [0, -y, 0]), scl(F.X, 0.62), scl(UP, 0.05), scl(F.Z, 0.08), WOODL, WOOD);
  }
  glow(add(c, [0, -6.5, 0]), 7, lc, 0.3); if ((seed | 0) % 2) { rope(add(c, [0, -5.3, 0]), add(c, [0, -7.6, 0]), 0.05); paperLantern(add(c, [0, -8.5, 0]), 0.75, lc); }
  N.porch = F.P(0, 1.2, 8.9); N.porchYaw = N.yaw; N.F = F;
}
NEST.forEach((N, i) => nestHouse(N, i * 3.7 + 1));

// pontes de corda entre ninhos vizinhos
function bridge(a, b) {
  const d = sub(b, a), Lh = len(d), n = Math.ceil(Lh / 0.85), side = norm(cross(d, UP)), sag = Lh * 0.07, at = (t) => add(lerp(a, b, t), [0, -sag * 4 * t * (1 - t), 0]);
  for (let k = 1; k < n; k++) { const t = k / n, p = at(t), tg = norm(sub(at(t + 0.01), at(t - 0.01))); box(p, scl(side, 0.9), scl(UP, 0.07), scl(tg, 0.3), k % 3 ? WOODL : WOODC, WOOD); }
  for (const sg of [-1, 1]) { const off = scl(side, sg * 0.95), lo = [], hi = []; for (let k = 0; k <= 12; k++) { const t = k / 12; lo.push(add(at(t), off)); hi.push(add(add(at(t), off), [0, 1.3, 0])); } tube(lo, lo.map(() => 0.08), 4, ROPE, PLAIN, false); tube(hi, hi.map(() => 0.08), 4, ROPE, PLAIN, false); for (let k = 1; k < 12; k += 2) cyl(lo[k], hi[k], 0.035, 3, ROPE); }
}
{
  let nb = 0;
  for (let i = 0; i < NEST.length && nb < 6; i++) for (let j = i + 1; j < NEST.length && nb < 6; j++) {
    const A = NEST[i], B = NEST[j]; if (A.kind === 1 || B.kind === 1) continue;
    const dx = B.c[0] - A.c[0], dz = B.c[2] - A.c[2], dh = Math.hypot(dx, dz), dy = B.c[1] - A.c[1];
    if (dh < 20 || dh > 46 || Math.abs(dy) > 9) continue;
    const u = [dx / dh, 0, dz / dh], a = add(A.c, add(scl(u, 7.4), [0, 1.1, 0])), b = add(B.c, add(scl(u, -7.4), [0, 1.1, 0]));
    let bad = false; for (let t = 0.1; t < 1; t += 0.1) if (inMoon(lerp(a, b, t), 2) || NEST.some((n) => n !== A && n !== B && Math.hypot(lerp(a, b, t)[0] - n.c[0], lerp(a, b, t)[2] - n.c[2]) < 9 && Math.abs(lerp(a, b, t)[1] - n.c[1]) < 12)) bad = true;
    if (bad) continue; bridge(a, b); nb++;
  }
}

// moradores nas varandas
NEST.forEach((N, i) => {
  if (N.hero) return;
  if (R() < 0.75) rhem(N.porch, N.porchYaw + (R() - 0.5) * 0.6, { lantern: R() < 0.5, hat: R() < 0.3 ? pick(ROOFC) : null, scarf: R() < 0.3 ? pick(LANT) : null });
  if (N.kind !== 1 && R() < 0.6) { const th = (R() < 0.5 ? -1 : 1) * (1.2 + R() * 0.9), w = add(scl(N.F.X, Math.sin(th)), scl(N.F.Z, Math.cos(th))), pp = add(add(N.c, scl(w, 7.0)), [0, 1.3, 0]); rhem(pp, faceYaw(pp, add(pp, w)), { sit: true, sleep: R() < 0.4 }); }
});
// ninho principal: lanterneiro na varanda, dorminhoco de touca, um sentado na borda e um voando ao lado
{
  const N = NEST[0], F = N.F;
  rhem(N.porch, N.yaw + 0.25, { lantern: [1.0, 0.78, 0.4], scarf: [0.86, 0.42, 0.52], fur: FUR[0], glow: GLOWC[1] });
  rhem(F.P(-2.6, 1.0, 5.6), N.yaw - 0.3, { sit: true, sleep: true, hat: [0.36, 0.4, 0.78], fur: FUR[2], glow: GLOWC[0] });
  { const th = -1.35, w = add(scl(F.X, Math.sin(th)), scl(F.Z, Math.cos(th))), pp = add(add(N.c, scl(w, 7.0)), [0, 1.3, 0]); rhem(pp, faceYaw(pp, add(pp, add(w, scl(F.Z, 0.8)))), { sit: true, fur: FUR[1], glow: GLOWC[3] }); }
  rhem(F.P(9.5, 9.5, 3), N.yaw - 0.9, { wings: true, lantern: [0.6, 0.94, 1.0], awake: true, fur: FUR[3], glow: GLOWC[2], earsUp: true });
}

// ---------------- elevador de cesto entre os dois arcos ----------------
{
  const top = EL.top, f2 = -Math.acos(clamp(-top[0] / RC, -1, 1)), bot = mS(f2, Math.PI, -0.5), x = top[0];
  ring(add(top, [0, -1.2, 0]), [0, 0, 1], 1.6, 0.3, BRASS, METAL, 16, 6); fcyl(frame(top, UP, 0), [0, -1.2, -0.5], [0, -1.2, 0.5], 0.3, 8, IRON, METAL);
  for (const dz of [-0.9, 0.9]) rope([x, top[1] - 1.2, dz], [x, bot[1] + 0.5, dz], 0.1);
  const by = mix(bot[1], top[1], 0.42), bc = [x, by, 0];
  lathe(bc, [[0.01, -1.6], [1.8, -1.5], [2.5, -0.6], [2.7, 0.9], [2.5, 1.05], [0.01, 1.0]].map(([r, y], k) => [r, y, 0.04, 0.05, k % 2 ? TWIG : TWIGD]), 18, 9.1, ID, WEAVE);
  for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; rope(add(bc, [Math.cos(a) * 2.5, 1.0, Math.sin(a) * 2.5]), [x, by + 6, 0], 0.07); }
  rhem(add(bc, [0, -0.2, 0.3]), 0.2, { s: 1.0, awake: true, lantern: [1.0, 0.86, 0.5], earsUp: true });
  ring(bot, [0, 0, 1], 1.2, 0.25, BRASS, METAL, 14, 5);
}

// ---------------- pescador de estrelas no chifre de baixo ----------------
{
  const yaw = -Math.PI / 2 + 0.65, r = rhem(FTIP, yaw, { s: 1.8, sit: true, hat: [0.26, 0.6, 0.66], fur: FUR[4], glow: GLOWC[0] });
  const tip = add(FTIP, [9, 3.2, 6.5]), cream = lerp(FUR[4], [1, 0.97, 0.92], 0.72), rb = r.L(0.05, r.by - 0.45, 0.62), dirR = norm(sub(tip, rb));
  tube([add(rb, scl(dirR, -0.4)), lerp(rb, tip, 0.5), tip], [0.1, 0.075, 0.035], 6, (p, t) => (Math.floor(t * 8) % 2 ? [0.72, 0.8, 0.46] : [0.6, 0.7, 0.38]), WOOD, true);
  for (const sd of [-1, 1]) { const pw = add(add(rb, scl(dirR, 0.35 + (sd > 0 ? 0.35 : 0))), r.F.P(0, 0, 0).map(() => 0)); blob(add(pw, scl(r.F.X, sd * 0.12)), [0.17 * r.s, 0.15 * r.s, 0.17 * r.s], ICO1, cream, PLAIN); blob(r.L(sd * 0.55, r.by - 0.3, 0.6), [0.17 * r.s, 0.15 * r.s, 0.24 * r.s], ICO1, FUR[4], PLAIN); }
  ring(lerp(rb, tip, 0.1), dirR, 0.16, 0.05, BRASS, METAL, 10, 4);
  const hook = add(tip, [0, -10.5, 0]); rope(tip, hook, 0.04); star(add(hook, [0, -1.8, 0]), norm([-0.25, 0.1, 1]), 2.2, [1.0, 0.9, 0.45]); glow(add(hook, [0, -1.8, 0]), 10, [1.0, 0.86, 0.4], 0.75);
  const bk = mS(-2.32, Math.PI, -0.25), tin = [0.5, 0.58, 0.76];
  lathe(bk, [[0.01, 0], [1.0, 0.05], [1.15, 1.4], [1.05, 1.45], [0.01, 1.4]].map(([rr, y], k) => [rr, y, 0, 0, k === 2 ? [0.62, 0.7, 0.86] : tin]), 16, 2.2, ID, METAL);
  ring(add(bk, [0, 1.42, 0]), UP, 1.12, 0.09, [0.36, 0.42, 0.58], METAL, 18, 5); ring(add(bk, [0, 0.55, 0]), UP, 1.08, 0.07, [0.36, 0.42, 0.58], METAL, 18, 5);
  { const pts = []; for (let k = 0; k <= 10; k++) { const a = (k / 10) * Math.PI; pts.push(add(bk, [Math.cos(a) * 1.1, 1.45 + Math.sin(a) * 1.0, 0])); } tube(pts, pts.map(() => 0.05), 4, IRON, METAL, false); }
  for (let k = 0; k < 5; k++) { const sp = add(bk, [(R() - 0.5) * 1.1, 1.55 + (k % 3) * 0.28, (R() - 0.5) * 1.1]); star(sp, norm([R() - 0.5, 0.6, 1]), 0.55, pick([[1, 0.9, 0.45], [0.7, 0.95, 1], [1, 0.75, 0.85]])); }
  glow(add(bk, [0, 2, 0]), 4.5, [1.0, 0.88, 0.5], 0.6);
}

// ---------------- mirante no topo da lua: observatório com luneta ----------------
{
  const F = frame(TOPC, UP, 0.5), rc = ROOFC[0];
  fcyl(F, [0, -2.6, 0], [0, 0.3, 0], 7, 28, WOODL, WOOD); ring(F.P(0, 0.35, 0), UP, 7, 0.16, WOODD, WOOD, 32, 5);
  for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU + 0.2; fcyl(F, [Math.cos(a) * 6.4, -0.2, Math.sin(a) * 6.4], [Math.cos(a) * 6.9, -4.5, Math.sin(a) * 6.9], 0.3, 6, WOODD, WOOD); }
  for (let k = 0; k < 14; k++) { const a = (k / 14) * TAU; if (Math.abs(Math.sin(a) - 1) < 0.2) continue; fcyl(F, [Math.cos(a) * 6.7, 0.3, Math.sin(a) * 6.7], [Math.cos(a) * 6.7, 1.5, Math.sin(a) * 6.7], 0.08, 4, WOODD, WOOD); }
  { const pts = []; for (let k = 0; k <= 40; k++) { const a = (k / 40) * TAU; pts.push(F.P(Math.cos(a) * 6.7, 1.5, Math.sin(a) * 6.7)); } tube(pts, pts.map(() => 0.08), 4, ROPE, PLAIN, false); }
  fcyl(F, [-2.5, 0.3, -2], [-2.5, 3.4, -2], 2.7, 20, HUTC[3], WOOD); blob(F.P(-2.5, 3.3, -2), [3.1, 2.9, 3.1], ICO3, rc, ROOF);
  ring(F.P(-2.5, 3.35, -2), UP, 2.95, 0.14, GOLD, METAL, 28, 5);
  { const pts = []; for (let k = 0; k <= 10; k++) { const th = 0.2 + k * 0.13; pts.push(F.P(-2.5, 3.3 + 2.95 * Math.sin(th), -2 + 3.15 * Math.cos(th))); } tube(pts, pts.map(() => 0.5), 6, [0.1, 0.1, 0.2], PLAIN, true); }
  const tb = F.P(-2.5, 4.0, -2), td = norm(add(scl(UP, 0.72), scl(F.Z, 0.69)));
  tube([tb, add(tb, scl(td, 5.4))], [0.3, 0.46], 14, BRASS, METAL, true); ring(add(tb, scl(td, 5.4)), td, 0.46, 0.09, GOLD, METAL, 14, 5); ring(add(tb, scl(td, 4.0)), td, 0.38, 0.07, GOLD, METAL, 14, 5);
  rwin(F.P(-0.15, 1.9, -1.0), norm(add(F.X, scl(F.Z, 0.35))), 0.6);
  fbox(F, -2.5, 1.45, 0.72, 0.65, 1.15, 0.1, DOOR, WOOD);
  { const rp = F.P(2.0, 0.3, 3.4); rhem(rp, faceYaw(rp, add(TOPC, [21, 4.5, 13])) - 0.25, { hat: [0.36, 0.4, 0.78], awake: true, fur: FUR[1], glow: GLOWC[1] }); }
  for (const [x, z] of [[5.6, -3], [-5.6, 3.2]]) { fcyl(F, [x, 0.3, z], [x, 3.6, z], 0.08, 5, WOODD, WOOD); paperLantern(F.P(x, 3.0, z), 0.6, LANT[(x > 0) | 0]); }
  // varal de bandeirinhas do mastro até a cúpula
  { const a0 = F.P(4.8, 0.3, -4.4); fcyl(F, [4.8, 0.3, -4.4], [4.8, 6.0, -4.4], 0.08, 5, WOODD, WOOD); const a1 = F.P(4.8, 5.8, -4.4), b1 = F.P(-2.5, 6.15, -2);
    rope(a1, b1, 0.03, 0.6); for (let k = 1; k < 9; k++) { const t = k / 9, p = add(lerp(a1, b1, t), [0, -0.6 * 4 * t * (1 - t) - 0.35, 0]), dd = norm(sub(b1, a1)); box(p, scl(dd, 0.28), scl(UP, 0.32), scl(norm(cross(dd, UP)), 0.02), pick(LANT), LEAF + 0.3); } }
}

// ---------------- estrelas penduradas e Rhems voando ----------------
for (let k = 0, n = 0; k < 200 && n < 16; k++) {
  const up = R() < 0.55, f = up ? 0.4 + R() * 1.9 : -0.4 - R() * 1.9, a = up ? Math.PI + (R() - 0.5) * 1.2 : (R() - 0.5) * 1.2, top = mS(f, a, -0.3), L = 4 + R() * 22, sp = add(top, [0, -L, 0]);
  let bad = false; for (let y = top[1] - 2; y > sp[1] - 3; y -= 2) if (inMoon([top[0], y, top[2]], 1.5)) bad = true;
  if (bad || NEST.some((N) => Math.hypot(N.c[0] - sp[0], N.c[2] - sp[2]) < 10 && sp[1] < N.top[1] && sp[1] > N.c[1] - 20)) continue;
  const c = pick([[1, 0.88, 0.42], [0.72, 0.94, 1.0], [1, 0.74, 0.86]]), sz = 1.6 + R() * 1.4;
  cyl(top, sp, 0.03, 4, [1.0, 0.82, 0.5], EMIT); star(add(sp, [0, -sz, 0]), norm([(R() - 0.5) * 0.8, 0, 1]), sz, c); glow(add(sp, [0, -sz, 0]), sz * 5, c, 0.55); n++;
}
for (let k = 0, n = 0; k < 300 && n < 9; k++) {
  const x = (R() - 0.4) * 150, y = 120 + R() * 200, z = (R() - 0.5) * 70, p = [x, y, z];
  if (inMoon(p, 6) || NEST.some((N) => len(sub(N.c, p)) < 16) || nearCam(p, 10)) continue;
  rhem(p, R() * TAU, { wings: true, lantern: R() < 0.7, awake: R() < 0.5, earsUp: R() < 0.5 }); n++;
}

// ---------------- céu: planeta com anéis e luazinhas distantes ----------------
{
  const pc = [-1000, 560, -560], PR = 120, toC = norm(sub([0, 220, 0], pc)); blob(pc, [PR, PR, PR], ICO3, [0.62, 0.5, 0.88], PLAIN);
  for (let k = 0; k < 4; k++) { const y = -72 + k * 44; ring(add(pc, [0, y, 0]), UP, Math.sqrt(PR * PR - y * y) + 0.8, 3.2, [0.78, 0.62, 0.96], PLAIN, 56, 6); }
  const rn = norm(add(toC, [0.25, 0.9, 0]));
  for (const [r0, c] of [[190, [0.95, 0.82, 0.7]], [212, [0.86, 0.7, 0.9]], [234, [0.7, 0.76, 0.98]]]) ring(pc, rn, r0, 6.5, c, PLAIN, 96, 6);
}
for (const [cx, cy, cz, s, rot] of [[520, 420, -620, 0.16, 0.6], [-680, 300, 160, 0.12, -0.4], [260, 560, 520, 0.1, 1.2]]) {
  const c0 = [cx, cy, cz], n = norm(sub([0, 220, 0], c0)), X = norm(cross(UP, n)), Y = cross(n, X), pts = [], rr = [];
  for (let k = 0; k <= 30; k++) { const f = -2.56 + (5.12 * k) / 30, q = [-RC * Math.cos(f) * s, RC * Math.sin(f) * s], qx = q[0] * Math.cos(rot) - q[1] * Math.sin(rot), qy = q[0] * Math.sin(rot) + q[1] * Math.cos(rot); pts.push(add(c0, add(scl(X, qx), scl(Y, qy)))); rr.push(mR(f) * s); }
  tube(pts, rr, 14, [1.0, 0.92, 0.7], EMIT, true); glow(c0, 60 * s * 6, [1, 0.86, 0.5], 0.2);
}
// guirlandas de luzinhas sob os arcos, ligando as amarrações vizinhas
{
  const tops = NEST.map((n) => n.top).sort((a, b) => a[0] - b[0]); let ng = 0;
  for (let i = 0; i < tops.length && ng < 12; i++) for (let j = i + 1; j < tops.length && ng < 12; j++) {
    const a = tops[i], b = tops[j], d = len(sub(a, b)); if (d < 12 || d > 34 || Math.abs(a[1] - b[1]) > 14) continue;
    const at = (t) => add(lerp(a, b, t), [0, -1 - d * 0.18 * 4 * t * (1 - t), 0]); let bad = false; for (let t = 0.15; t < 0.9; t += 0.15) if (inMoon(at(t), 0.3)) bad = true; if (bad) continue;
    const pts = []; for (let k = 0; k <= 12; k++) pts.push(at(k / 12)); tube(pts, pts.map(() => 0.05), 3, ROPE, PLAIN, false);
    const nb = Math.floor(d / 2.2); for (let k = 1; k < nb; k++) { const p = add(at(k / nb), [0, -0.35, 0]), c = LANT[k % 4]; blob(p, [0.28, 0.32, 0.28], ICO1, c, EMIT); if (k % 2) glow(p, 2.2, c, 0.45); }
    ng++;
  }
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
fn hash2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2f(1, 0)), s.x), mix(hash2(i + vec2f(0, 1)), hash2(i + vec2f(1, 1)), s.x), s.y);
}
// noite: horizonte anil, um pouco mais violeta do lado do planeta
fn fogCol(d: vec3f) -> vec3f {
  let s = max(dot(normalize(vec3f(d.x, 0.0, d.z) + vec3f(0.0001)), vec3f(0.0, 0.0, -1.0)), 0.0);
  let c = mix(vec3f(0.2, 0.2, 0.44), vec3f(0.3, 0.26, 0.5), pow(s, 2.0));
  return mix(c, vec3f(0.11, 0.11, 0.28), smoothstep(0.0, -0.6, d.y)) + vec3f(0.1, 0.08, 0.18) * exp(-abs(d.y + 0.05) * 9.0);
}
// distância à superfície da meia-lua (toro afinando), usada para o brilho quente que ela espalha
fn moonD(p: vec3f) -> f32 {
  let q = p.xy - vec2f(0.0, 230.0); let f = clamp(atan2(q.y, -q.x), -2.45, 2.45);
  let fa = abs(f) / 2.55; let r = 40.0 * pow(max(0.0, 1.0 - fa * fa), 0.8) + 0.8;
  let ct = vec2f(-110.0 * cos(f), 110.0 * sin(f));
  return length(vec3f(q - ct, p.z)) - r;
}
fn fogF(dist: f32) -> f32 { return 1.0 - exp(-max(dist - 260.0, 0.0) * 0.0011); }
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
  let tx = 1.0 / 4096.0; let z = lp.z - 0.0003;
  var s = textureSampleCompareLevel(shT, shS, uv + vec2f(-tx, -tx), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(tx, -tx), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(-tx, tx), z);
  s += textureSampleCompareLevel(shT, shS, uv + vec2f(tx, tx), z);
  return smoothstep(0.45, 0.55, s * 0.25);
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
  let fwL = max(fwidth(dot(N, u.sun.xyz)), 0.0005);
  let fwV = max(fwidth(dot(N, V)), 0.0005); let fwP = max(length(fwidth(i.wp)), 0.0001);
  var o: FO; o.n = vec4f(N, id);
  if (id == 2.0) { o.c = vec4f(i.c, 1.0); return o; }
  let L = u.sun.xyz; let ndl = dot(N, L); let t = u.cam.w;
  let dist = length(u.cam.xyz - i.wp);
  var lit = min(smoothstep(-fwL, fwL, ndl), shadow(i.wp, N));
  let sat = max(i.c.r, max(i.c.g, i.c.b)) - min(i.c.r, min(i.c.g, i.c.b));
  var litC = i.c; var shC = i.c * mix(vec3f(0.38, 0.4, 0.72), vec3f(0.52, 0.44, 0.7), smoothstep(0.2, 0.5, sat));
  var rimC = vec3f(0.7, 0.82, 1.0) * 0.3; var rimT = 0.72; var spec = 0.0;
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
  } else if (id == 8.0) { // nuvens noturnas: anil em três tons duros
    let sh = shadow(i.wp, N);
    let l = dot(N, L) * sh;
    litC = mix(vec3f(0.36, 0.4, 0.74), vec3f(0.56, 0.6, 0.9), smoothstep(0.4, 0.44, l));
    shC = vec3f(0.2, 0.22, 0.48);
    lit = smoothstep(-0.02, 0.02, l);
    let q = vec2f(i.wp.x * 0.01, i.wp.z * 0.0035 - t * 0.012);
    let st = smoothstep(0.66, 0.7, vnoise(q * 3.0) * 0.7 + vnoise(q * 9.0) * 0.3);
    litC = mix(litC, vec3f(0.62, 0.66, 0.94), st * 0.2);
    rimC = vec3f(0.7, 0.8, 1.0) * 0.3; rimT = 0.66;
  } else if (id == 9.0) { // lua: crateras em coordenadas da própria lua (sem esticar), borda nítida com tinta, faixas duras
    let q = i.wp.xy - vec2f(0.0, 230.0); let f = atan2(q.y, -q.x);
    let ct = vec2f(-110.0 * cos(f), 110.0 * sin(f)); let lo = vec3f(q - ct, i.wp.z); let od = vec2f(-cos(f), sin(f));
    let ang = atan2(lo.z, dot(lo.xy, od)); let uv = vec2f(f * length(q), ang * max(length(lo), 1.0));
    let aw0 = 0.03 + dist * 0.0012;
    let mn = vnoise(uv * 0.011 + vec2f(7.0, 3.0)) * 0.7 + vnoise(uv * 0.03) * 0.3;
    let ux = uv + vec2f(fwP, 0.0); let uy = uv + vec2f(0.0, fwP);
    let gm = abs(vnoise(ux * 0.011 + vec2f(7.0, 3.0)) * 0.7 + vnoise(ux * 0.03) * 0.3 - mn) + abs(vnoise(uy * 0.011 + vec2f(7.0, 3.0)) * 0.7 + vnoise(uy * 0.03) * 0.3 - mn) + 0.0002;
    let mar = smoothstep(0.6 - gm, 0.6 + gm, mn);
    litC = mix(i.c, i.c * vec3f(0.86, 0.8, 0.84), mar);
    let clus = vnoise(uv * 0.007 + vec2f(2.0, 9.0));
    let aw = 0.03 + dist * 0.0012;
    var cr = 0.0; var sh = 0.0; var ed = 0.0; var ink = 0.0;
    for (var s = 0; s < 3; s++) {
      let sc = select(select(0.035, 0.095, s == 1), 0.24, s == 2); let th = select(select(0.8, 0.74, s == 1), 0.8, s == 2) + (0.5 - clus) * 0.7 + 2.0 * (1.0 - smoothstep(7.0, 12.0, length(lo)));
      let g = uv * sc; let cell = floor(g);
      for (var j = -1; j <= 1; j++) { for (var k = -1; k <= 1; k++) {
        let cc = cell + vec2f(f32(j), f32(k)); let h = hash2(cc + f32(s) * 17.0);
        if (h < th) { continue; }
        let ctr = cc + vec2f(hash2(cc + 1.7), hash2(cc + 5.3)) * 0.5 + 0.25; let r = select(0.14 + 0.24 * pow(fract(h * 7.3), 2.0), 0.12 + 0.14 * fract(h * 7.3), s == 2);
        let v = (g - ctr) / r; let d = length(v); let w = aw * sc / r + 0.01;
        let ins = 1.0 - smoothstep(0.9 - w, 0.9 + w, d);
        cr = max(cr, ins);
        sh = max(sh, ins * smoothstep(0.84 - w, 0.84 + w, length(v + vec2f(0.6, -0.8) * 0.45)));
        let ring = smoothstep(0.9 - w, 0.9 + w, d) - smoothstep(1.02 - w, 1.02 + w, d);
        let side = dot(normalize(v + vec2f(0.0001)), vec2f(-0.6, 0.8));
        ed = max(ed, ring * step(0.15, side)); ink = max(ink, ring * select(0.45, 1.0, side < -0.15));
      } }
    }
    litC = mix(litC, litC * vec3f(0.9, 0.84, 0.82), cr);
    litC = mix(litC, litC * vec3f(0.82, 0.7, 0.66), sh);
    litC = mix(litC, vec3f(1.0, 0.99, 0.9), ed * 0.85);
    litC = mix(litC, litC * vec3f(0.55, 0.42, 0.4), ink * 0.9);
    litC = select(select(litC * 0.92, litC * 1.02, ndl > 0.45), mix(litC * 1.02, vec3f(1.0, 0.97, 0.84), 0.35), ndl > 0.82);
    shC = litC * vec3f(0.84, 0.72, 0.62);
    spec = 0.0; rimC = vec3f(0.0); rimT = 0.62;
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
  } else if (id == 12.0) { // trama de gravetos entrelaçados
    let tg = normalize(vec2f(-N.z, N.x) + vec2f(0.0001, 0.0));
    let uu = dot(i.wp.xz, tg) * 1.5; let vv = i.wp.y * 1.5;
    let a1 = uu + vv * 0.8; let a2 = uu - vv * 0.8;
    let ch = fract((floor(a1) + floor(a2)) * 0.5);
    let fsel = select(fract(a1), fract(a2), ch > 0.25);
    let gap = 1.0 - smoothstep(0.0, 0.16, min(fsel, 1.0 - fsel));
    litC = i.c * (0.84 + 0.3 * hash2(vec2f(floor(a1), floor(a2))));
    litC = mix(litC, litC * 0.55, gap * (1.0 - smoothstep(40.0, 140.0, dist)));
    shC = litC * vec3f(0.62, 0.48, 0.56);
  }
  var c = mix(shC, litC, lit);
  if (id != 8.0) { let bo = select(step(N.y, -0.42) * 0.45, 0.0, id == 9.0); c = mix(c, litC * vec3f(0.62, 0.7, 1.0), bo * (1.0 - lit)); } // luz fria rebatida das nuvens
  if (id != 9.0) { c *= vec3f(0.84, 0.88, 1.02); let md = moonD(i.wp); c += litC * vec3f(1.0, 0.8, 0.46) * (0.14 * step(md, 20.0) + 0.14 * step(md, 7.0)); } // noite + brilho quente da lua
  if (spec > 0.0) { let h = normalize(L + V); c += vec3f(1.0, 0.96, 0.88) * step(0.965, dot(N, h)) * lit * 0.5 * spec; }
  let rim = smoothstep(rimT - fwV, rimT + fwV, 1.0 - max(dot(N, V), 0.0));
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
  let t = smoothstep(-0.05, 0.6, d.y);
  var c = mix(fogCol(d), vec3f(0.05, 0.06, 0.17), t);
  c += vec3f(0.1, 0.08, 0.18) * exp(-abs(d.y + 0.05) * 9.0);
  let mw = dot(d, normalize(vec3f(0.55, 0.3, -0.78)));
  let az = atan2(d.z, d.x);
  let band = exp(-mw * mw * 12.0) * (0.55 + 0.45 * vnoise(vec2f(az * 5.0, d.y * 7.0))) * smoothstep(-0.05, 0.25, d.y);
  c += vec3f(0.2, 0.17, 0.38) * band;
  // estrelas cel: pontos duros, algumas com cruz de brilho
  let su = vec2f(az, asin(clamp(d.y, -1.0, 1.0))) * 60.0;
  let fws = min(length(fwidth(su)), 0.2);
  let cell = floor(su); let h = hash2(cell);
  let q = fract(su) - (vec2f(hash2(cell + 1.7), hash2(cell + 5.3)) * 0.6 + 0.2);
  let big = step(0.975, h);
  let sz = select(0.05 + 0.05 * fract(h * 13.0), 0.11, big > 0.5);
  let tw = 0.65 + 0.35 * sin(u.cam.w * 2.3 + h * 60.0);
  var st = (1.0 - smoothstep(sz - fws, sz + fws, length(q))) * step(0.78 - band * 0.2, h);
  let crs = max((1.0 - smoothstep(0.0, fws * 1.2 + 0.01, abs(q.x))) * (1.0 - smoothstep(0.0, 0.38, abs(q.y))), (1.0 - smoothstep(0.0, fws * 1.2 + 0.01, abs(q.y))) * (1.0 - smoothstep(0.0, 0.38, abs(q.x))));
  st = max(st, crs * big * 0.8) * tw * smoothstep(0.0, 0.18, d.y);
  let scol = select(select(vec3f(1.0, 1.0, 0.96), vec3f(1.0, 0.9, 0.62), fract(h * 31.0) > 0.6), vec3f(0.7, 0.86, 1.0), fract(h * 31.0) > 0.85);
  c = mix(c, scol, clamp(st, 0.0, 1.0));
  // nuvens altas de contorno duro, azul-escuras
  let pr = d.xz / max(d.y + 0.08, 0.04);
  let cl = vnoise(pr * vec2f(0.6, 1.6) + vec2f(u.cam.w * 0.004, 0.0)) * 0.6 + vnoise(pr * 2.3) * 0.4;
  let fw = max(fwidth(cl), 0.002);
  let hm = smoothstep(0.03, 0.12, d.y) * (1.0 - smoothstep(0.3, 0.52, d.y));
  let cm = smoothstep(0.62 - fw, 0.62 + fw, cl) * hm;
  let core = smoothstep(0.69 - fw, 0.69 + fw, cl);
  let lt = smoothstep(0.5 - fw, 0.5 + fw, vnoise(pr * 0.6 + vec2f(0.4, 0.3)));
  var cc = mix(vec3f(0.16, 0.17, 0.4), vec3f(0.26, 0.27, 0.54), lt);
  cc = mix(cc, mix(vec3f(0.24, 0.25, 0.52), vec3f(0.36, 0.36, 0.64), lt), core);
  let edge = (1.0 - smoothstep(fw * 0.5, fw * 2.0, abs(cl - 0.62))) * hm;
  c = mix(c, cc, cm);
  c = mix(c, vec3f(0.08, 0.08, 0.22), edge * 0.75);
  return c;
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
  c *= 1.0 - 0.16 * pow(length((uv - 0.5) * vec2f(1.0, 0.9)) * 1.35, 2.6);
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
  let fd = select(smoothstep(220.0, 720.0, d), smoothstep(900.0, 1600.0, d), ps.w > 20.0);
  let a = col.a * (1.0 - fd) * select(smoothstep(2.0, 12.0, d), smoothstep(80.0, 260.0, d), ps.w > 20.0);
  o.col = vec4f(col.rgb * a, 1.0); o.kind = 0.0; return o;
}
@fragment fn fsGlow(i: GO) -> @location(0) vec4f {
  let r = length(i.uv); let g = pow(max(1.0 - r, 0.0), 2.4);
  return vec4f(i.col.rgb * g, 0.0);
}
// partículas: vaga-lumes piscando perto da lua e faíscas douradas de 4 pontas caindo
@vertex fn vsMote(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> GO {
  let f = f32(ii);
  let h = vec3f(fract(sin(f * 12.9898) * 43758.5453), fract(sin(f * 78.233) * 12543.123), fract(sin(f * 39.425) * 24634.633));
  let box = vec3f(70.0, 50.0, 70.0); let t = u.cam.w;
  let spark = h.x < 0.35;
  var p = h * box;
  if (spark) { p.y -= t * (1.0 + h.z * 1.2); p.x += sin(t * 0.5 + f) * 1.5; }
  else { p += vec3f(sin(t * 0.7 + f * 1.3), sin(t * 0.9 + f) * 0.6, cos(t * 0.6 + f * 0.7)) * 2.0; }
  let rel = p - u.cam.xyz + box * 0.5;
  let wpos = u.cam.xyz + rel - box * floor(rel / box) - box * 0.5;
  var c = corner(vi);
  var kind = 0.0; var size = 0.07 + h.z * 0.06;
  var col = vec4f(0.82, 1.0, 0.5, 0.9 * smoothstep(0.35, 0.85, sin(t * 2.0 + f * 7.0) * 0.5 + 0.5));
  if (spark) { kind = 1.0; size = 0.16 + h.z * 0.14; col = vec4f(1.0, 0.86, 0.48, 0.95); let a = t * 0.8 + f; c = vec2f(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a)); }
  col.a *= exp(-max(moonD(wpos), 0.0) / 45.0);
  let wp = wpos + (rightV() * c.x + upV() * c.y) * size;
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0); o.uv = corner(vi); o.wp = wp;
  let d = length(wpos - u.cam.xyz);
  col.a *= smoothstep(3.0, 7.0, d) * (1.0 - smoothstep(26.0, 40.0, d));
  o.col = col; o.kind = kind; return o;
}
@fragment fn fsMote(i: GO) -> @location(0) vec4f {
  if (i.col.a < 0.02) { discard; }
  if (i.kind > 0.5) {
    let ax = abs(i.uv.x); let ay = abs(i.uv.y);
    if (ax + ay > 1.0 || ax * ay > 0.025) { discard; }
    return vec4f(i.col.rgb * i.col.a, i.col.a * 0.6);
  }
  let r = length(i.uv); let a = (smoothstep(1.0, 0.85, r) * 0.45 + smoothstep(0.45, 0.35, r) * 0.55) * i.col.a; if (a < 0.01) { discard; }
  return vec4f(mix(i.col.rgb, vec3f(1.0, 1.0, 0.8), step(r, 0.4)) * a, a * 0.4);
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
  var c = mix(vec3f(0.3, 0.32, 0.52), vec3f(0.56, 0.58, 0.78), lt);
  let dv = i.wp - u.cam.xyz; let dist = length(dv);
  c = mix(c, fogCol(dv / dist), fogA(dist, dv / dist));
  var a = i.col.a * (1.0 - smoothstep(0.85, 1.0, r)) * smoothstep(8.0, 22.0, dist);
  a = floor(a * 4.0 + 0.5) / 4.0;
  if (a < 0.01) { discard; }
  return vec4f(c * a, a);
}
`;

const AA = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@vertex fn vsFull(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0);
}
fn S(uv: vec2f) -> vec3f { return textureSampleLevel(src, smp, uv, 0.0).rgb; }
@fragment fn fsAA(@builtin(position) fp: vec4f) -> @location(0) vec4f {
  let px = 1.0 / vec2f(textureDimensions(src)); let uv = fp.xy * px; let LW = vec3f(0.299, 0.587, 0.114);
  let cM = S(uv); let lM = dot(cM, LW);
  let lNW = dot(S(uv + vec2f(-1.0, -1.0) * px), LW); let lNE = dot(S(uv + vec2f(1.0, -1.0) * px), LW);
  let lSW = dot(S(uv + vec2f(-1.0, 1.0) * px), LW); let lSE = dot(S(uv + vec2f(1.0, 1.0) * px), LW);
  let lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))); let lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.04, lMax * 0.125)) { return vec4f(cM, 1.0); }
  var dir = vec2f(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  let red = max((lNW + lNE + lSW + lSE) * 0.03125, 1.0 / 128.0);
  dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), vec2f(-8.0), vec2f(8.0)) * px;
  let a = 0.5 * (S(uv + dir * (1.0 / 3.0 - 0.5)) + S(uv + dir * (2.0 / 3.0 - 0.5)));
  let b = a * 0.5 + 0.25 * (S(uv - dir * 0.5) + S(uv + dir * 0.5));
  let lB = dot(b, LW);
  if (lB < lMin || lB > lMax) { return vec4f(a, 1.0); }
  return vec4f(b, 1.0);
}
`;
function shaderModule(code, label) {
  const m = device.createShaderModule({ code, label });
  m.getCompilationInfo().then((info) => { for (const msg of info.messages) if (msg.type === 'error') { const s = `${label}:${msg.lineNum}:${msg.linePos} ${msg.message}`; console.error(s); if (CAPTURE) post('error.txt', s); } });
  return m;
}
const mScene = shaderModule(SCENE, 'scene'), mComp = shaderModule(COMP, 'comp'), mFx = shaderModule(FX, 'fx'), mAA = shaderModule(AA, 'aa');
const pAA = device.createRenderPipeline({ layout: 'auto', vertex: { module: mAA, entryPoint: 'vsFull' }, fragment: { module: mAA, entryPoint: 'fsAA', targets: [{ format: FMT }] }, primitive: { topology: 'triangle-list' } });
const aaSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' });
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
  const col = mk('rgba8unorm'), nrm = mk('rgba16float'), dep = mk('depth32float'), aa = mk(FMT);
  RT = { w, h, tex: [col, nrm, dep, aa], col: col.createView(), nrm: nrm.createView(), dep: dep.createView(), aa: aa.createView() };
  RT.bgAA = device.createBindGroup({ layout: pAA.getBindGroupLayout(0), entries: [{ binding: 0, resource: RT.aa }, { binding: 1, resource: aaSampler }] });
  RT.bgComp = device.createBindGroup({ layout: pComp.getBindGroupLayout(0), entries: [ub, { binding: 1, resource: RT.col }, { binding: 2, resource: RT.nrm }, { binding: 3, resource: RT.dep }] });
}

// ---------------- câmera ----------------
const SUN = norm([0.4, 0.75, 0.6]);
const NEAR = 0.3, FAR = 4000;
const view = { eye: [0, 0, 0], target: [0, 0, 0], fov: 60 };
const setView = (p) => { view.eye = [...p.eye]; view.target = [...p.target]; view.fov = p.fov; };
setView(PRESETS[0]);

function frameData(t, w, h) {
  const vw = lookAt(view.eye, view.target, [0, 1, 0]);
  const vp = mul4(perspective((view.fov * Math.PI) / 180, w / h, NEAR, FAR), vw);
  const lc = [0, 200, 0], le = add(lc, scl(SUN, 600));
  const lvp = mul4(ortho(-240, 240, -240, 240, 200, 1100), lookAt(le, lc, [0, 1, 0]));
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
  const out = RT.aa;
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
  p.setPipeline(pComp); p.setBindGroup(0, RT.bgComp); p.draw(3); p.end();
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' } });
  p.setPipeline(pGlow); p.setBindGroup(0, bgGlow); p.setVertexBuffer(0, gbuf); p.draw(6, GLOW.length / 8);
  p.setPipeline(pSmoke); p.setBindGroup(0, bgSmoke); p.setVertexBuffer(0, sbuf); p.draw(6, NSMOKE);
  p.setPipeline(pMote); p.setBindGroup(0, bgMote); p.draw(6, 1800); p.end();
  p = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
  p.setPipeline(pAA); p.setBindGroup(0, RT.bgAA); p.draw(3); p.end();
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
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); stopTour(); const o = sub(view.eye, view.target), r = clamp(len(o) * Math.exp(e.deltaY * 0.001), 3, 900); view.eye = add(view.target, scl(norm(o), r)); }, { passive: false });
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
    // limites do mapa: não atravessar o mar de nuvens
    const hr = Math.hypot(view.eye[0], view.eye[2]);
    if (hr > 800) { const k = 800 / hr, d = [view.eye[0] * (k - 1), 0, view.eye[2] * (k - 1)]; view.eye = add(view.eye, d); view.target = add(view.target, d); }
    const gmin = cloudH(view.eye[0], view.eye[2]) + 4;
    if (view.eye[1] < gmin) view.eye[1] = gmin; if (view.eye[1] > 700) view.eye[1] = 700;
    render(now, (frameN++ & 1) === 0);
    if (CINE && frameN === 3) parent.postMessage('mapa-pronto', location.origin); // shaders prontos: a contagem pode mostrar
    fN++; fT += dt; if (fT > 0.5) { fpsEl.textContent = `${Math.round(fN / fT)} fps`; fN = 0; fT = 0; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
