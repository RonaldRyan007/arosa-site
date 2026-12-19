// A Biblioteca Partida — a biblioteca dos Nímbrios, quebrada e à deriva no vazio: a dungeon das seis pedras e seus enigmas.
// Cel shading em WebGPU puro (sem engines, sem bibliotecas).
const Q = new URLSearchParams(location.search);
const CAPTURE = Q.get('capture'); // 'shots' | 'orbit' | 'bench'
const canvas = document.getElementById('c');
const post = (name, body) => fetch('/save?dir=biblioteca&name=' + name, { method: 'POST', body });
const fail = (m) => { const e = document.getElementById('err'); e.style.display = 'grid'; e.textContent = m; if (CAPTURE) post('error.txt', m); throw new Error(m); };
addEventListener('error', (e) => CAPTURE && post('error.txt', String(e.message)));

// vértice: pos3 nrm3 col3 mat1. mat = id + fração (animação: >0.5 voo serpenteante, folhas balançam, nadadeiras remam, nuvens respiram)
const PLAIN = 0, LEAF = 1, EMIT = 2, GROUND = 3, ROCK = 4, STONE = 5, METAL = 6, WOOD = 7, CLOUD = 8, SHELL = 9, SKIN = 10, ROOF = 11;
const V = [], I = [], GLOW = [], SMOKE = [];
let OBJ = 0; const OB = [], GOB = []; // objeto (peça móvel) de cada vértice e de cada brilho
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
let RG = rng(77031), RN = 0; const R = () => (RN++, RG());
const rsync = (n) => { RG = rng(77031); for (let i = 0; i < n; i++) RG(); RN = n; }; // volta o sorteio ao ponto do mapa original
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
const vert = (p, n, c, m) => { V.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], m); OB.push(OBJ); return V.length / 10 - 1; };
const colAt = (col, p, t) => (typeof col === 'function' ? col(p, t) : col);
const glow = (p, size, c, k = 1) => GOB.push(OBJ) && GLOW.push(p[0], p[1], p[2], size, c[0], c[1], c[2], k);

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
const EN = (() => {
// Os enigmas da Biblioteca Partida: regras puras (sem DOM, sem banco). As mesmas no mapa (arosa.net.br) e no servidor do tabletop.
// Três enigmas curtos (Peso, Luz, Eco) e três arenas (Ímpeto, Calor, Coesão); a pedra de cada ala só aparece quando o mestre libera.
// O grupo segura um só Fôlego por vez: clicar num objeto sem nada no Âmago sorve dele; segurando, sopra nele.
// Teste: node enigmas.test.mjs
const NOMES = ['Peso', 'Ímpeto', 'Calor', 'Coesão', 'Luz', 'Eco'];
const ECOS = ['Tudo o que se tira, se deve.', 'O vento só obedece a quem cala.', 'Não segure o que não pode carregar.', 'Nada atravessa o vazio sozinho.', 'O semelhante chama o semelhante.', 'Lembrem por nós.'];
const LEIS = [
  'Lei da Troca: o que se sorve de um lugar precisa ser soprado em outro.',
  'Lei do Fôlego: enquanto seguram o Éter, não fazem mais nada. Cada pedra parada vira um degrau, mas o Ímpeto dela precisa ir para algum lugar.',
  'O Refluxo: ninguém segura Calor para sempre. Cada coisa só aguenta o que cabe nela.',
  'Lei do Inteiro: o Éter só corre pelo que é contínuo. As correntes são as estradas do sopro.',
  'Lei da Semelhança: a Luz só passa entre coisas parecidas.',
  'Lei do Ermo: o que perdeu uma propriedade fica vazio dela. O que se lê, sai de onde estava.',
];
const VISAO = 'No Eco do livro, vocês veem a cidade dos Nímbrios no alto, acima das nuvens. Mil sopradores prendem o ar ao mesmo tempo e sorvem a tempestade inteira, o Ímpeto e o Calor do céu, e a cidade se move. Mas a força precisava ir para algum lugar: foi para o Peso da própria cidade. As torres se soltam, a Biblioteca se parte e boia para o escuro. Este foi o Dia em que Sorveram o Céu.';
const METAL = ['vidro', 'bronze', 'ferro', 'vidro', 'bronze', 'ferro']; // os seis lampiões (o de bronze n.º 1 começa aceso)
const ESPELHO = [['bronze', 'ferro'], ['ferro', 'vidro']]; // o que cada moldura imita
const NOME_ESP = ['o espelho de moldura de bronze e ferro', 'o espelho de moldura de ferro e vidro'];
/** Fendas da estátua da Coesão (só a geometria do mapa usa): 0 chão, 1 saia, 2 braço, 3 cabeça, 4 peito. */
const FENDAS = [[0, 1], [1, 4], [0, 2], [2, 3], [3, 4]];
/** Peso, Luz e Eco são enigmas curtos; Ímpeto, Calor e Coesão são arenas de combate. A pedra só aparece quando o mestre libera. */
const ARENA = [false, true, true, true, false, false];
const DO = (k) => (k === 3 || k === 4 ? 'da' : 'do'); // da Coesão, da Luz

class Recusa extends Error {}
const nao = (m) => { throw new Recusa(m); };
const ac = (inf, pas, obj, res) => ({ f: `${inf} ${obj}`, p: `${pas} ${obj}`, r: res });

function novo() {
  return {
    v: 2, n: 0, msg: '', visao: false, folego: null,
    pedras: [0, 0, 0, 0, 0, 0], // 0 na ala, 1 com o grupo, 2 na porta
    lib: [false, false, false, false, false, false], // o mestre fez a pedra aparecer
    trava: [false, false, false, false, false, false, false], // a sétima é a porta
    peso: { L: 2, r: 0, col: 1, liv: 1 },
    impeto: { p: 2, r: [1, 1, 1, 1, 1, 1] }, // arena: muda só quando o mestre libera
    calor: { t: 3, b: [0, 0, 0], tel: 0, g: 1 },
    coesao: { c: [0, 0, 0, 0], peito: 0 },
    luz: { l: [0, 1, 0, 0, 0, 0], m: [0, 0] },
    eco: { livro: 1, gravado: -1 },
  };
}
const RESOLVIDO = [
  { peso: { L: 1, r: 1, col: 1, liv: 1 } },
  { impeto: { p: 0, r: [0, 0, -1, -1, -1, -1] } },
  { calor: { t: 0, b: [1, 1, 1], tel: 1, g: -1 } },
  { coesao: { c: [-1, -1, 1, 2], peito: 2 } },
  { luz: { l: [1, 1, 1, 1, 1, 1], m: [0, 0] } },
  { eco: { livro: 0, gravado: 0 } },
];
const CHAVE = ['peso', 'impeto', 'calor', 'coesao', 'luz', 'eco'];

/** O grupo terminou o enigma (só o cenário muda; a pedra espera o mestre). */
function feito(s, k) {
  return [1 + s.peso.r > s.peso.L, false, false, false, s.luz.l.every(Boolean), s.eco.gravado >= 0][k];
}
/** A pedra da ala está livre: o mestre a fez aparecer. */
const resolvida = (s, k) => s.lib[k];
const portaAberta = (s) => s.pedras.every((p) => p === 2);

// ── cada enigma: sorver (sem nada no Âmago) ou soprar (segurando) ──
function peso(s, alvo, seg) { // 2 cliques: sorver um lingote, soprar no prato alto
  const w = s.peso;
  if (!seg) {
    if (alvo === 'L') { if (!w.L) nao('Não sobrou lingote no prato baixo.'); w.L--; s.folego = { a: 0, de: alvo, txt: 'o Peso de um lingote' };
      return ac('Sorver', 'sorveu', 'o Peso de um lingote do prato baixo', 'O lingote fica leve e sobe. Agora soprem esse Peso em algum lugar.'); }
    if (alvo === 'R') { if (!w.r) nao('O prato alto quase não pesa: tirar Peso dele não ajuda.'); w.r--; s.folego = { a: 0, de: alvo, txt: 'o Peso soprado no prato alto' };
      return ac('Sorver', 'sorveu', 'o Peso do prato alto', 'O prato alto alivia.'); }
  } else {
    if (alvo === 'R') { w.r++; return ac('Soprar', 'soprou', `${seg} no prato alto`, 1 + w.r > w.L ? 'A balança vira: o prato alto desce até o chão!' : 'O prato alto pesa mais, mas ainda não desce.'); }
    if (alvo === 'L') { if (w.L >= 2) nao('Não há lingote flutuando para voltar ao prato.'); w.L++; return ac('Soprar', 'soprou', `${seg} num lingote que flutuava`, 'O lingote cai de novo no prato baixo.'); }
  }
  return null;
}
function luz(s, alvo, seg, f) { // 2 cliques: sorver a luz do lampião aceso, soprar no espelho que tem bronze
  const w = s.luz, lj = /^l[0-5]$/.test(alvo) ? +alvo[1] : -1, mj = /^m[01]$/.test(alvo) ? +alvo[1] : -1, dl = f ? +f.de.slice(-1) : -1;
  if (lj >= 0) {
    if (!seg) {
      if (!w.l[lj]) nao('O lampião está apagado: não há Luz nele.');
      w.l[lj] = 0; s.folego = { a: 4, de: alvo, txt: `a Luz do lampião de ${METAL[lj]}` };
      return ac('Sorver', 'sorveu', `a Luz do lampião de ${METAL[lj]}`, 'O lampião se apaga. A luz espera um lugar parecido com ela.');
    }
    if (w.l[lj]) nao('Este lampião já está aceso.');
    if (METAL[dl] !== METAL[lj]) nao(`A luz do lampião de ${METAL[dl]} não reconhece o lampião de ${METAL[lj]}: não são semelhantes. (Lei da Semelhança)`);
    w.l[lj] = 1; return ac('Soprar', 'soprou', `${seg} no lampião de ${METAL[lj]}`, 'O lampião acende.');
  }
  if (mj >= 0) {
    if (!seg) nao('O espelho só devolve a luz que recebe.');
    if (!ESPELHO[mj].includes(METAL[dl])) nao(`A luz do lampião de ${METAL[dl]} não reconhece ${NOME_ESP[mj]}: não são semelhantes. (Lei da Semelhança)`);
    w.l = w.l.map(() => 1);
    return ac('Soprar', 'soprou', `${seg} n${NOME_ESP[mj]}`, 'O espelho multiplica a luz: os seis lampiões ardem juntos e a porta de luz se abre!');
  }
  return null;
}
function eco(s, alvo, seg) { // 2 cliques: sorver o livro do púlpito, soprar numa estante
  const w = s.eco, ej = /^e[0-2]$/.test(alvo) ? +alvo[1] : -1;
  if (alvo === 'livro') {
    if (!seg) {
      if (!w.livro) nao('O livro do púlpito está em branco agora: o Eco dele saiu.');
      w.livro = 0; s.folego = { a: 5, de: alvo, txt: 'o Eco do livro do púlpito' }; s.visao = true;
      return ac('Sorver', 'sorveu', 'o Eco do livro do púlpito', 'As páginas ficam em branco, e a lembrança passa para vocês.');
    }
    w.livro = 1; return ac('Soprar', 'soprou', `${seg} de volta no livro`, 'As letras voltam às páginas.');
  }
  if (ej >= 0) {
    if (!seg) {
      if (w.gravado !== ej) nao('Os livros desta estante estão em branco: não há memória para sorver.');
      w.gravado = -1; s.folego = { a: 5, de: alvo, txt: 'o Eco gravado na estante' };
      return ac('Sorver', 'sorveu', 'o Eco gravado na estante', 'Os livros voltam a ficar em branco.');
    }
    w.gravado = ej;
    return ac('Soprar', 'soprou', `${seg} nos livros em branco`, 'O Eco se grava nas páginas e o arquivo volta a lembrar.');
  }
  return null;
}
const arena = () => nao('Esta ala é uma arena: não há enigma aqui. Quando a luta acabar, o mestre libera a pedra.');
const ALA = [peso, arena, arena, arena, luz, eco];
const PREF = ['peso', 'imp', 'cal', 'coe', 'luz', 'eco'];

/** O clique de alguém num alvo ("peso.L", "porta.s3", "soltar"). Muda o estado e devolve a frase; recusa com Recusa. */
function agir(s, id, nome = 'Alguém') {
  const r = clique(s, String(id));
  s.n++; s.msg = `${nome} ${r.p}. ${r.r}`;
  return r;
}
function clique(s, id) {
  s.visao = false;
  if (id === 'soltar') {
    const f = s.folego ?? nao('Vocês não seguram nada.');
    clique(s, f.de); s.visao = false;
    return ac('Soltar', 'soltou', 'o fôlego', `${f.txt[0].toUpperCase() + f.txt.slice(1)} volta para onde estava.`);
  }
  const [pre, alvo] = id.split('.'), k = PREF.indexOf(pre);
  if (pre === 'porta') {
    if (s.trava[6]) nao('O mestre ainda não liberou a porta.');
    const j = /^s[0-5]$/.test(alvo) ? +alvo[1] : nao('Alvo desconhecido.');
    if (s.folego) nao(`Vocês ainda seguram ${s.folego.txt}. Soprem ou soltem antes.`);
    if (s.pedras[j] === 2) nao('Esta pedra já está no encaixe.');
    if (s.pedras[j] === 0) nao(`O encaixe espera a Pedra ${DO(j)} ${NOMES[j]}.`);
    s.pedras[j] = 2;
    return ac('Encaixar', 'encaixou', `a Pedra ${DO(j)} ${NOMES[j]} na porta`, portaAberta(s) ? 'O emblema se acende: o raio desce pela nuvem e as folhas da porta se afastam sem tocar o chão.' : 'O encaixe acende na cor da pedra.');
  }
  if (k < 0) nao('Alvo desconhecido.');
  if (s.trava[k]) nao('O mestre ainda não liberou esta ala.');
  if (s.pedras[k]) nao('Esta ala já entregou a sua pedra.');
  if (alvo === 'pedra') {
    if (!resolvida(s, k)) nao(`A Pedra ${DO(k)} ${NOMES[k]} ainda está presa: o mestre a faz aparecer quando ${ARENA[k] ? 'a luta acabar' : 'o enigma estiver resolvido'}.`);
    if (s.folego) nao(`Vocês ainda seguram ${s.folego.txt}. Soprem ou soltem antes.`);
    s.pedras[k] = 1;
    return ac('Pegar', 'pegou', `a Pedra ${DO(k)} ${NOMES[k]}`, `Ao tocá-la, um eco: “${ECOS[k]}”`);
  }
  const f = s.folego;
  if (f && f.a !== k) nao(`Vocês ainda seguram ${f.txt}, da ala ${DO(f.a)} ${NOMES[f.a]}. Soprem lá ou soltem.`);
  const antes = f;
  if (f) s.folego = null;
  try {
    const r = ALA[k](s, alvo, f ? f.txt : null, f) ?? nao('Alvo desconhecido.');
    if (s.folego && !f) s.folego.de = `${pre}.${alvo}`;
    return r;
  } catch (e) { s.folego = antes; throw e; }
}
/** O que um clique faria agora, sem mudar nada (para a dica ao passar o mouse). */
function dica(s, id) {
  try { const r = clique(structuredClone(s), id); return { ok: true, txt: r.f, res: r.r }; }
  catch (e) { if (e instanceof Recusa) return { ok: false, txt: e.message }; throw e; }
}

/** Botões do mestre: reiniciar, resolver (faz a pedra aparecer; na porta, põe as seis) ou travar uma ala (0–5) ou a porta (6). */
function mestre(s, acao, k) {
  k = Number(k);
  if (!(Number.isInteger(k) && k >= 0 && k <= 6)) nao('Ala desconhecida.');
  const nome = k === 6 ? 'a porta' : `a ala ${DO(k)} ${NOMES[k]}`;
  if (acao === 'travar') { s.trava[k] = !s.trava[k]; s.n++; s.msg = `O mestre ${s.trava[k] ? 'selou' : 'liberou'} ${nome}.`; return; }
  if (s.folego && (k === 6 || s.folego.a === k)) s.folego = null;
  if (acao === 'reiniciar') {
    if (k === 6) s.pedras = s.pedras.map((p) => Math.min(p, 1));
    else { s[CHAVE[k]] = novo()[CHAVE[k]]; s.pedras[k] = 0; s.lib[k] = false; }
  } else if (acao === 'resolver') {
    if (k === 6) { s.pedras = [2, 2, 2, 2, 2, 2]; s.lib = s.lib.map(() => true); } // o mestre põe as seis pedras na porta
    else { Object.assign(s, structuredClone(RESOLVIDO[k])); s.lib[k] = true; } // o cenário fica resolvido e a pedra aparece
  } else nao('Ação desconhecida.');
  s.n++; s.visao = false; s.msg = acao === 'reiniciar' ? `O mestre reiniciou ${nome}.` : k === 6 ? 'O mestre pôs as seis pedras na porta: ela se abre.' : `O mestre libera a Pedra ${DO(k)} ${NOMES[k]}.`;
}
return { NOMES, ECOS, LEIS, VISAO, FENDAS, ARENA, Recusa, novo, feito, resolvida, portaAberta, agir, dica, mestre };
})();

// ---------------- peças que se mexem com os enigmas ----------------
// Cada vértice e cada brilho guarda o objeto em que nasceu (OBJ); a cada quadro o objeto ganha matriz, escala e cor.
const M4I = () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
const mT = (t) => { const m = M4I(); m[12] = t[0]; m[13] = t[1]; m[14] = t[2]; return m; };
const mS3 = (s) => new Float32Array([s[0], 0, 0, 0, 0, s[1], 0, 0, 0, 0, s[2], 0, 0, 0, 0, 1]);
const mR = (ax, a) => {
  const [x, y, z] = norm(ax), c = Math.cos(a), s = Math.sin(a), t = 1 - c;
  return new Float32Array([t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1]);
};
const about = (pv, m) => mul4(mT(pv), mul4(m, mT(scl(pv, -1))));
const xf = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const mLerp = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
const OBJS = [{ pv: [0, 0, 0], M: M4I(), vis: 1, k: [1, 1, 1, 0], pai: 0 }]; // 0: o mundo parado
function novoObj(pv, pai = 0) { OBJS.push({ pv, M: M4I(), vis: 1, k: [1, 1, 1, 0], pai }); return OBJS.length - 1; }
function em(k, fn) { const a = OBJ; OBJ = k; fn(); OBJ = a; return k; }
const obj = (pv, fn, pai = 0) => em(novoObj(pv, pai), fn);
const HOT = []; // pontos clicáveis: esfera (p, r) presa a um objeto; "on" diz quando vale
const hot = (id, p, r, o = OBJ, on = null) => HOT.push({ id, p, r, o, on });
const PEDRA = (k) => (S) => EN.resolvida(S, k) && !S.pedras[k];
const DY = {};
const SMV = {}; let SMDT = 100;
const sm = (key, alvo, rate = 2) => { const v = SMV[key], n = v === undefined || SMDT > 5 ? alvo : v + (alvo - v) * (1 - Math.exp(-SMDT * rate)); SMV[key] = n; return n; };

// ---------------- paleta ----------------
const OLD = 9; // pedra antiga lisa (estátua, porta, colunas): manchas, escorridos e musgo nas faces de cima
const FLOORC = [0.76, 0.7, 0.62];
const ROCKS = [[0.5, 0.43, 0.56], [0.44, 0.4, 0.52], [0.55, 0.47, 0.52]];
const STONEA = [0.76, 0.71, 0.63], STONEB = [0.66, 0.63, 0.62], OLDC = [0.8, 0.76, 0.68], OLDD = [0.64, 0.62, 0.62];
const WOODS = [0.52, 0.32, 0.22], WOODD = [0.38, 0.23, 0.18], BRONZE = [0.82, 0.58, 0.32], IRON = [0.34, 0.33, 0.4], BRASS = [0.92, 0.74, 0.4];
const PAGEC = [0.98, 0.94, 0.82];
const BOOKS = [[0.66, 0.22, 0.24], [0.24, 0.36, 0.62], [0.28, 0.5, 0.36], [0.78, 0.56, 0.24], [0.48, 0.28, 0.56], [0.7, 0.36, 0.22], [0.2, 0.44, 0.48], [0.56, 0.18, 0.3], [0.84, 0.74, 0.5]];
const BOOKF = [[0.5, 0.22, 0.22], [0.82, 0.76, 0.62], [0.26, 0.36, 0.3]]; // livros soltos: poucas cores, para não virar confete
const BLANK = [[0.93, 0.91, 0.85], [0.86, 0.84, 0.8], [0.96, 0.94, 0.89]];
const VERT = [[0.46, 0.46, 1.0], [0.34, 0.92, 1.0], [1.0, 0.52, 0.22], [0.46, 1.0, 0.52], [1.0, 0.9, 0.5], [0.84, 0.56, 1.0]]; // Peso, Ímpeto, Calor, Coesão, Luz, Eco
const ETHER = [0.72, 0.9, 1.0];
const comp = (...fs) => (v) => fs.reduceRight((a, f) => f(a), v);
const rbox = (c, hx, hy, hz, rot, col, mat) => box(c, rot([hx, 0, 0]), rot([0, hy, 0]), rot([0, 0, hz]), col, mat);
const ph = () => 0.02 + R() * 0.46; // fase da flutuação (corpo rígido)
const rnd = (a, b) => a + R() * (b - a);
const angD = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const rrot = () => rotXZ(R() * TAU, R() * TAU, R() * TAU);
const flat = (yaw) => comp(rotXZ(0, 0, yaw), rotXZ(0, Math.PI / 2));
function rockM(c, s, col, mat) {
  const sd = c[0] + c[2];
  const P = ICO1.P.map((p) => { const d = 0.8 + 0.45 * noise3(p[0] * 2 + sd, p[1] * 2, p[2] * 2); return [c[0] + p[0] * s[0] * d, c[1] + p[1] * s[1] * d, c[2] + p[2] * s[2] * d]; });
  for (const [a, b, d] of ICO1.F) {
    const n = norm(cross(sub(P[b], P[a]), sub(P[d], P[a]))), o = norm(sub(P[a], c)), nn = dot(n, o) < 0 ? scl(n, -1) : n;
    const i = vert(P[a], nn, col, mat); vert(P[b], nn, col, mat); vert(P[d], nn, col, mat); I.push(i, i + 1, i + 2);
  }
}

// ---------------- livros, páginas, estantes, correntes ----------------
function fbook(c, h, rot, col, m) { // fechado: duas capas, lombada e o miolo de páginas recuado
  const w = h * 0.72, t = h * rnd(0.14, 0.3), mt = PLAIN + m, b = (x, y, z, hx, hy, hz, cc) => rbox(add(c, rot([x, y, z])), hx, hy, hz, rot, cc, mt);
  b(t / 2 - 0.03, 0, 0, 0.03, h / 2, w / 2, col); b(-t / 2 + 0.03, 0, 0, 0.03, h / 2, w / 2, col);
  b(0, 0, -w / 2 + 0.03, t / 2, h / 2, 0.03, col);
  b(0, 0, 0, t / 2 - 0.05, h / 2 - 0.06, w / 2 - 0.08, PAGEC);
}
function obook(c, h, rot, col, m, op = 0.9, pc = PAGEC, pmat = PLAIN) { // aberto em V a partir da lombada
  const w = h * 0.72;
  for (const sg of [-1, 1]) {
    const r2 = comp(rot, rotXZ(0, 0, sg * op));
    rbox(add(c, r2([0, 0, w / 2])), 0.03, h / 2, w / 2, r2, col, PLAIN + m);
    rbox(add(c, r2([sg * 0.09, 0, w / 2 - 0.03])), 0.06, h / 2 - 0.05, w / 2 - 0.06, r2, pc, pmat + m);
  }
}
const page = (c, s, rot, m) => rbox(c, s * 0.5, 0.012, s * 0.7, rot, PAGEC, PLAIN + m);
function stack(p, n, yaw) {
  let y = p[1];
  for (let j = 0; j < n; j++) { const hh = rnd(0.1, 0.22); rbox([p[0], y + hh, p[2]], rnd(0.5, 0.7), hh, rnd(0.7, 0.95), rotXZ(0, 0, yaw + rnd(-0.35, 0.35)), pick(BOOKS), PLAIN); y += hh * 2; }
}
function bookcase(o, rot, Wd, H, D, nS, m = 0, blank = false, miss = 0.08) { // origem: base, frente para +z local
  const P = (x, y, z) => add(o, rot([x, y, z])), wc = R() < 0.5 ? WOODS : WOODD, wm = WOOD + m, pm = PLAIN + m;
  const bx = (x, y, z, hx, hy, hz, col, mt) => rbox(P(x, y, z), hx, hy, hz, rot, col, mt);
  bx(-Wd / 2 + 0.15, H / 2, 0, 0.15, H / 2, D / 2, wc, wm); bx(Wd / 2 - 0.15, H / 2, 0, 0.15, H / 2, D / 2, wc, wm);
  bx(0, H / 2, -D / 2 + 0.06, Wd / 2 - 0.3, H / 2, 0.06, wc, wm);
  for (const fy of [0.22, 0.5, 0.78]) bx(0, H * fy, -D / 2 - 0.02, Wd / 2 - 0.25, 0.09, 0.05, scl(wc, 0.68), wm); // ripas nas costas
  bx(0, H - 0.15, 0.05, Wd / 2 + 0.14, 0.15, D / 2 + 0.1, wc, wm);
  const sp = (H - 0.5) / nS;
  for (let s = 0; s < nS; s++) {
    const y0 = 0.2 + s * sp;
    bx(0, y0, 0, Wd / 2 - 0.3, 0.08, D / 2 - 0.02, wc, wm);
    if (R() < miss * 1.5) continue;
    let x = -Wd / 2 + 0.32;
    while (x < Wd / 2 - 0.55) {
      const bw = rnd(0.16, 0.36), bh = sp * rnd(0.6, 0.9), bd = (D / 2) * rnd(0.72, 0.92), col = blank ? pick(BLANK) : pick(BOOKS);
      if (R() < miss) { x += bw + 0.1; continue; }
      if (R() < 0.07 && x < Wd / 2 - 1.2) { const lean = comp(rot, rotXZ(0, -0.45)); rbox(P(x + bh * 0.22 + bw / 2, y0 + 0.08 + bh * 0.45, 0), bw / 2, bh / 2, bd, lean, col, pm); x += bh * 0.45 + bw + 0.05; continue; }
      bx(x + bw / 2, y0 + 0.08 + bh / 2, 0.02, bw / 2, bh / 2, bd, col, pm);
      x += bw + 0.015;
    }
  }
}
function chain(Pf, L, lr = 0.42, wmax = 0, col = IRON) { // elos alternados; wmax: ondulação (anima pela posição, zero nas pontas)
  const n = Math.max(2, Math.round(L / (lr * 1.5)));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, c = Pf(t), T = norm(sub(Pf(Math.min(1, t + 0.01)), Pf(Math.max(0, t - 0.01)))), S = norm(cross(T, Math.abs(T[1]) > 0.95 ? [1, 0, 0] : UP)), N2 = cross(S, T);
    ring(c, i % 2 ? S : N2, lr, lr * 0.24, col, METAL + (wmax > 0 ? 0.01 + wmax * Math.sin(Math.PI * t) : 0), 10, 5);
  }
}
function stoneAt(p, k) { // pedra hexagonal de uma Vertente
  spike(p, add(p, [0, 1.15, 0]), 0.62, 6, VERT[k], EMIT); spike(p, add(p, [0, -0.85, 0]), 0.62, 6, scl(VERT[k], 0.45), PLAIN); // cristal: topo aceso, base de pedra
  for (let j = 0; j < 3; j++) { const a = (j / 3) * TAU + k; rockM(add(p, [Math.cos(a), 0.2 + j * 0.25, Math.sin(a)]), [0.14, 0.2, 0.14], scl(VERT[k], 0.6), PLAIN); } // lascas
  ring(p, UP, 1.3, 0.05, VERT[k], EMIT, 24, 4); ring(p, norm([0.5, 1, 0.3]), 1.6, 0.04, scl(VERT[k], 0.8), EMIT, 24, 4); // anéis de eco
  glow(p, 5, VERT[k], 0.6);
}

// ---------------- ilhas flutuantes ----------------
const ISLES = [];
const PROF = [[1, 0], [1, -1.6], [0.93, 0.14], [0.8, 0.3], [0.62, 0.5], [0.4, 0.7], [0.19, 0.88], [0.02, 1]];
function island(x, y, z, Rr, dep, seed, rc, clear = 14) {
  const NS = 48, rr = [];
  for (let s = 0; s < NS; s++) { const a = (s / NS) * TAU, ca = Math.cos(a), sa = Math.sin(a); rr.push(Rr * (1 + 0.18 * (noise3(ca * 1.2 + seed, seed * 0.7, sa * 1.2) - 0.5) + 0.08 * (noise3(ca * 4 + seed, 3.3, sa * 4 - seed) - 0.5))); }
  const H = { x, y, z, R: Rr, d: dep, rr, rock: rc, clear }; ISLES.push(H);
  const c0 = vert([x, y, z], UP, FLOORC, GROUND);
  for (let s = 0; s < NS; s++) { const a = (s / NS) * TAU; vert([x + Math.cos(a) * rr[s], y, z + Math.sin(a) * rr[s]], UP, FLOORC, GROUND); }
  for (let s = 0; s < NS; s++) I.push(c0, c0 + 1 + s, c0 + 1 + ((s + 1) % NS));
  const v0 = V.length / 10, i0 = I.length;
  PROF.forEach(([f, yy], k) => {
    for (let s = 0; s < NS; s++) {
      const a = (s / NS) * TAU, ca = Math.cos(a), sa = Math.sin(a), n1 = noise3(ca * 2.2 + seed, k * 0.7, sa * 2.2) - 0.5;
      const ff = k < 2 ? f : f * (1 + 0.5 * n1), dy = k === 0 ? 0 : k === 1 ? yy : -dep * yy + n1 * dep * 0.12;
      vert([x + ca * rr[s] * ff, y + dy, z + sa * rr[s] * ff], norm([ca, -0.35, sa]), rc, ROCK);
    }
  });
  for (let k = 0; k < PROF.length - 1; k++) for (let s = 0; s < NS; s++) { const a = v0 + k * NS + s, b = v0 + k * NS + ((s + 1) % NS); I.push(a, a + NS, b, b, a + NS, b + NS); }
  smoothNormals(v0, i0);
  return H;
}
const edgeR = (H, a) => { const s = ((((a / TAU) % 1) + 1) % 1) * 48, i = Math.floor(s), f = s - i; return mix(H.rr[i % 48], H.rr[(i + 1) % 48], f); };
const underY = (H, q) => { for (let k = 2; k < PROF.length - 1; k++) { const [f0, y0] = PROF[k], [f1, y1] = PROF[k + 1]; if (q <= f0 && q >= f1) return H.y - H.d * mix(y0, y1, (f0 - q) / (f0 - f1)); } return H.y - H.d * 0.14; };
function dress(H, nV = 1, nC = 1) { // borda partida, cipós caindo e cristais de éter sob a ilha
  const { x, y, z, R: Rr } = H;
  for (let k = 0; k < Rr / 2; k++) { const a = R() * TAU, r = edgeR(H, a) * rnd(0.92, 1.03), s = rnd(0.7, 2.2); rockM([x + Math.cos(a) * r, y - rnd(0.3, 1.2), z + Math.sin(a) * r], [s * 1.3, s * 0.7, s * 1.1], H.rock, ROCK); }
  for (let k = 0; k < (Rr / 3) * nV; k++) {
    const a = R() * TAU, r = edgeR(H, a) * 1.01, p = [x + Math.cos(a) * r, y - 0.6, z + Math.sin(a) * r], l = rnd(4, 12), pts = [];
    for (let j = 0; j <= 6; j++) pts.push(add(p, [Math.sin(j * 0.9 + a) * 0.5, -(l * j) / 6, Math.cos(j * 0.8) * 0.5]));
    const vc = pick([[0.3, 0.6, 0.42], [0.42, 0.66, 0.36], [0.26, 0.55, 0.5]]);
    tube(pts, pts.map((_, j) => 0.36 * (1 - j / 9)), 6, vc, pts.map((_, j) => LEAF + 0.02 + (0.5 * j) / 6), true);
    for (let j = 1; j <= 6; j++) { const sg = j % 2 ? 1 : -1; blob(add(pts[j], [sg * 0.5, 0, -sg * 0.3]), [0.7, 0.28, 0.45], ICO1, lerp(vc, [0.6, 0.8, 0.4], 0.3), LEAF + 0.02 + (0.5 * j) / 6, 0.2, j + k); }
  }
  for (let k = 0; k < (Rr / 8) * nC; k++) {
    const a = R() * TAU, q = rnd(0.15, 0.6), r = edgeR(H, a) * q, p = [x + Math.cos(a) * r, underY(H, q) + 1.5, z + Math.sin(a) * r], col = R() < 0.7 ? ETHER : lerp(pick(VERT), [1, 1, 1], 0.3);
    const n = 3 + ((R() * 3) | 0);
    for (let j = 0; j < n; j++) { const d = norm([rnd(-0.5, 0.5), -1, rnd(-0.5, 0.5)]), L = rnd(2.5, 6.5) * (j ? 0.6 : 1); spike(p, add(p, scl(d, L + 1.5)), rnd(0.35, 0.7) * (j ? 0.7 : 1), 5, col, EMIT); }
    glow(add(p, [0, -3.5, 0]), 7, col, 0.4);
  }
}

// ---------------- o plano: ilha central e seis alas ----------------
const WR = 175, CR = 50, STORM = [40, 90, -880];
const CI = island(0, 0, 0, CR, 84, 3.1, ROCKS[0], 62);
const WINGS = [
  { nome: 'Peso', a: 30, h: 10, R: 30 },
  { nome: 'Ímpeto', a: 90, h: -25, R: 27 },
  { nome: 'Calor', a: 150, h: 30, R: 28 },
  { nome: 'Coesão', a: 210, h: -10, R: 27 },
  { nome: 'Luz', a: 270, h: 20, R: 26 },
  { nome: 'Eco', a: 330, h: -35, R: 28 },
].map((w, k) => {
  const a = (w.a * Math.PI) / 180, x = Math.sin(a) * WR, z = Math.cos(a) * WR, top = [x, w.h, z], yaw = faceYaw(top, [0, w.h, 0]);
  return { ...w, k, ang: a, x, z, top, yaw, F: frame(top, UP, yaw), isl: island(x, w.h, z, w.R, w.R * 1.7, 11 + k * 7.3, ROCKS[k % 3], 34) };
});
const ORB = WINGS[1].top; // centro da órbita das pedras do Ímpeto (usado no shader)

// ---------------- pontes de pedra (inteiras, partidas) e de correntes ----------------
const SEGS = [];
function bridge(A, B, kind) { // 0 inteira, 1 partida (lajes à deriva: parkour), 2 de correntes
  const L = len(sub(B, A)), n = Math.max(8, Math.round(L / 3.3)), lift = kind === 2 ? -L * 0.035 : L * 0.05;
  const P = (t) => add(lerp(A, B, t), [0, lift * 4 * t * (1 - t), 0]);
  const fr = (t) => { const T = norm(sub(P(Math.min(1, t + 0.01)), P(Math.max(0, t - 0.01)))), S = norm(cross(T, UP)); return [T, S, cross(S, T)]; };
  SEGS.push([A, P(0.5)], [P(0.5), B]);
  const g0 = 0.4, g1 = 0.64, hl = L / n / 2 - 0.08;
  if (kind === 2) {
    for (const sg of [-1, 1]) chain((t) => add(P(t), scl(fr(t)[1], sg * 2.5)), L, 0.36, 0);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n, [T, S, U] = fr(t); if (R() < 0.2) continue; box(add(P(t), scl(U, -0.5)), scl(T, hl * 0.55), scl(U, 0.3), scl(S, 2.45), R() < 0.5 ? STONEA : STONEB, STONE); }
    return;
  }
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, p = P(t), [T, S, U] = fr(t);
    if (kind === 1 && t > g0 && t < g1) {
      if (i % 3 === 1) continue; // estas já caíram: o abismo aparece por baixo
      const u = (t - g0) / (g1 - g0), m = ph(), rot = rotXZ(rnd(-0.25, 0.25), rnd(-0.25, 0.25), rnd(-0.35, 0.35));
      const q = add(add(p, scl(S, (i % 2 ? 1 : -1) * rnd(0.8, 2.2))), [0, 1.5 + Math.sin(u * Math.PI) * 3 + (i % 2) * 1.4, 0]);
      box(add(q, scl(U, -0.4)), rot(scl(T, hl * 0.85)), rot(scl(U, 0.4)), rot(scl(S, 1.9)), STONEB, STONE + m);
      if (R() < 0.4) rockM(add(q, [rnd(-1, 1), -1.4, rnd(-1, 1)]), [0.6, 0.4, 0.6], OLDD, OLD + m);
      continue;
    }
    if (kind === 1 && (Math.abs(t - g0) < 0.05 || Math.abs(t - g1) < 0.05)) for (let j = 0; j < 3; j++) rockM(add(p, [rnd(-2.5, 2.5), rnd(-1.4, 0), rnd(-2.5, 2.5)]), [rnd(0.6, 1.1), rnd(0.4, 0.8), rnd(0.6, 1.1)], STONEB, OLD);
    const jit = rotXZ(rnd(-0.03, 0.03), rnd(-0.03, 0.03));
    box(add(p, scl(U, -0.45 + rnd(-0.05, 0.05))), jit(scl(T, hl)), jit(scl(U, 0.45)), jit(scl(S, 2.6 - R() * 0.2)), R() < 0.5 ? STONEA : STONEB, STONE);
    box(add(p, scl(U, -1.35)), scl(T, hl * 0.9), scl(U, 0.5), scl(S, 1.6), STONEB, STONE);
    if (i % 2 === 0) for (const sg of [-1, 1]) if (R() < 0.8) box(add(add(p, scl(S, sg * 2.3)), scl(U, 0.7)), scl(T, 0.28), scl(U, 0.7), scl(S, 0.28), OLDC, OLD);
  }
  if (kind === 0) for (const sg of [-1, 1]) chain((t) => add(add(P(t), scl(fr(t)[1], sg * 2.3)), scl(fr(t)[2], 1.25 - 0.35 * Math.sin(((t * n) / 2) * TAU) ** 2)), L, 0.2, 0.05);
}
const KIND = [0, 1, 0, 1, 2, 1];
WINGS.forEach((W) => {
  const d = norm([W.x, 0, W.z]), aC = Math.atan2(d[2], d[0]), aW = Math.atan2(-d[2], -d[0]);
  const A = scl(d, edgeR(CI, aC) - 1.5), rW = edgeR(W.isl, aW) - 1.5, B = [W.x - d[0] * rW, W.h, W.z - d[2] * rW];
  W.bA = A; W.bB = B; bridge(A, B, KIND[W.k]);
});
// correntes flutuantes ligando as alas em anel, ancoradas em pilares
WINGS.forEach((W, k) => {
  const N = WINGS[(k + 1) % 6], d = norm(sub([N.x, 0, N.z], [W.x, 0, W.z]));
  const A = add(W.top, add(scl(d, edgeR(W.isl, Math.atan2(d[2], d[0])) - 2.5), [0, 2.2, 0])), B = add(N.top, add(scl(d, -(edgeR(N.isl, Math.atan2(-d[2], -d[0])) - 2.5)), [0, 2.2, 0]));
  for (const p of [A, B]) { boxA(add(p, [0, -1.2, 0]), 0.8, 1.6, 0.8, OLDC, OLD); blob(add(p, [0, 0.5, 0]), [0.9, 0.5, 0.9], ICO1, OLDD, OLD); }
  const sag = (k % 2 ? 1 : -1) * rnd(8, 16), S = norm(cross(d, UP)), wob = rnd(4, 9);
  const P = (t) => add(add(lerp(A, B, t), [0, sag * Math.sin(Math.PI * t), 0]), scl(S, wob * Math.sin(TAU * t) * Math.sin(Math.PI * t)));
  SEGS.push([A, P(0.5)], [P(0.5), B]);
  chain(P, len(sub(B, A)) * 1.08, 0.6, 0.45);
});
// correntes que descem da ilha central até rochas soltas no vazio
for (const a of [1.2, 2.6, 4.4]) {
  const r = edgeR(CI, a) - 2, A = [Math.cos(a) * r, -1, Math.sin(a) * r], B = add(A, [Math.cos(a) * 26, -48, Math.sin(a) * 26]);
  rockM(add(B, [0, -3, 0]), [5, 4, 4.5], ROCKS[1], ROCK);
  chain((t) => add(lerp(A, B, t), [Math.cos(a) * Math.sin(Math.PI * t) * 5, 0, Math.sin(a) * Math.sin(Math.PI * t) * 5]), 56, 0.5, 0.3);
}

// ---------------- câmeras (definidas aqui para os enfeites evitarem a lente) ----------------
const WP = (k, x, y, z) => WINGS[k].F.P(x, y, z);
const PRESETS = [
  { name: 'A Porta', eye: [18, 9, 60], target: [0, 44, -14], fov: 70 },
  { name: 'Panorama', eye: [250, 175, 235], target: [0, -8, 0], fov: 54 },
  { name: 'Ponte partida', eye: [90, 3, 40], target: [101, -9, 0], fov: 62 },
  { name: 'A Balança', eye: WP(0, -24, 13, 24), target: WP(0, 0, 12, -3), fov: 62 },
  { name: 'O Arquivo', eye: WP(5, 3, 5, 9), target: WP(5, -1, 4, -6), fov: 74 },
  { name: 'Observatório', eye: WP(2, -21, 10, 19), target: WP(2, 1, 7, -2), fov: 66 },
];
function orbitPose(i, N) {
  const a = (i / N) * TAU + 0.3, r = 290 + Math.sin(a * 2) * 10;
  return { eye: [Math.sin(a) * r, 72 + 24 * Math.sin(a * 2 + 0.6), Math.cos(a) * r], target: [0, 10, 0], fov: 60 };
}
const CAMSEG = [...PRESETS, ...Array.from({ length: 72 }, (_, i) => orbitPose(i, 72))].map((c) => { const d = sub(c.target, c.eye), L = len(d); return [c.eye, add(c.eye, scl(d, Math.min(260, L) / L))]; });
const segD = (p, a, b) => { const ab = sub(b, a), t = clamp(dot(sub(p, a), ab) / dot(ab, ab), 0, 1); return len(sub(p, add(a, scl(ab, t)))); };
const nearCam = (p, r) => CAMSEG.some(([a, b]) => segD(p, a, b) < r);
const inIsl = (p, m) => ISLES.some((H) => Math.hypot(p[0] - H.x, p[2] - H.z) < H.R * 1.2 + m && p[1] > H.y - H.d - m && p[1] < H.y + H.clear);
const free = (p, m) => !inIsl(p, m) && !SEGS.some(([a, b]) => segD(p, a, b) < m + 4) && !nearCam(p, m + 3);

// ---------------- ilha central: praça em degraus, monumento e a Porta do Último Fôlego ----------------
dress(CI, 1.2, 1.4);
boxA([0, 1, -8.5], 24.5, 1, 24.5, STONEA, STONE);
boxA([0, 3.5, -10.5], 18, 1.5, 19.5, STONEB, STONE);
for (let j = 0; j < 3; j++) { const yt = 3 + j, zf = 12.9 - j * 1.3; boxA([0, (2 + yt) / 2, (9 + zf) / 2], 6, (yt - 2) / 2, (zf - 9) / 2, j % 2 ? STONEA : STONEB, STONE); }
for (let j = 0; j < 2; j++) { const yt = 1 + j, zf = 18.6 - j * 1.3; boxA([0, yt / 2, (16 + zf) / 2], 7.5, yt / 2, (zf - 16) / 2, j % 2 ? STONEB : STONEA, STONE); }
boxA([0, 12, -13], 17.5, 7, 15.5, STONEA, STONE); // bloco do monumento
for (const [x, z] of [[-17.5, 2.5], [17.5, 2.5], [-17.5, -28.5], [17.5, -28.5]]) boxA([x, 12, z], 1.1, 7.2, 1.1, OLDC, OLD); // quinas reforçadas
for (let j = 0; j < 7; j++) rockM([rnd(-27, -22), rnd(15, 26), rnd(-24, -12)], [rnd(0.7, 1.6), rnd(0.6, 1.2), rnd(0.7, 1.5)], OLDC, OLD + ph()); // canto quebrado, boiando
rsync(1491);
const DZ = 2.5;
for (const sx of [-1, 1]) boxA([sx * 5.4, 11, DZ + 0.7], 1.3, 6, 0.9, OLDC, OLD);
boxA([0, 18, DZ + 0.8], 7.2, 1.1, 1.05, OLDC, OLD);
rbox([-3.3, 20.1, DZ + 0.6], 3.9, 0.7, 0.9, rotXZ(0, 0.36), OLDC, OLD); // frontão, metade esquerda inteira
rbox([2.4, 19.6, DZ + 0.6], 2.6, 0.7, 0.9, rotXZ(0, -0.36), OLDC, OLD); // metade direita partida
rbox([8.2, 18.5, DZ + 8], 1.3, 0.6, 0.8, rotXZ(0.3, -0.9), OLDC, OLD + ph()); // e o pedaço que falta, flutuando
// as duas folhas (e tudo o que está gravado nelas) são peças: com as seis pedras, afastam-se sem tocar o chão
const RAIO = novoObj([0, 11.2, DZ + 0.66]), FOLHA = [novoObj([-2.05, 10.5, DZ + 0.3]), novoObj([2.05, 10.5, DZ + 0.3])], lado = (x) => FOLHA[x < 0 ? 0 : 1];
boxA([0, 10.5, DZ + 0.05], 4.05, 5.45, 0.06, [0.03, 0.025, 0.045], PLAIN); // o escuro atrás das folhas
const ALEM = obj([0, 10.5, DZ - 1], () => glow([0, 10.5, DZ - 1.5], 9, [0.66, 0.56, 1.0], 0.55));
for (const sx of [-1, 1]) em(lado(sx), () => boxA([sx * 2.05, 10.5, DZ + 0.3], 2.0, 5.5, 0.35, [0.72, 0.67, 0.58], OLD)); // folhas da porta
{
  const DK = [0.2, 0.17, 0.2];
  for (const [x, y] of [[-14.9, 17.2], [-12.4, 8.1], [-9.3, 14.6], [-14.9, 11.3], [9.6, 16.7], [13.1, 9.4], [15.0, 14.1], [11.2, 6.3], [-10.8, 6.9], [14.4, 17.9]]) rbox([x, y, 2.5], 0.85, 0.32, 0.08, ID, DK, PLAIN); // tijolos que caíram
  for (const sx of [-1, 1]) for (let c = 0; c < 2; c++) { let p = [sx * rnd(8.5, 15.5), 18.8, 2.56]; const pts = [p]; for (let k = 0; k < 5; k++) { p = add(p, [rnd(-1.1, 1.1), -rnd(1.2, 2.3), 0]); pts.push(p); } tube(pts, pts.map(() => 0.07), 3, DK, PLAIN, false); } // rachaduras
  for (let j = 0; j < 18; j++) { const x = rnd(-16.4, 16.4); if (Math.abs(x) < 7.2) continue; blob([x, 5.1, 2.5], [rnd(0.8, 1.8), rnd(0.4, 0.9), 0.35], ICO1, [0.33, 0.5, 0.33], PLAIN, 0.2, j); } // musgo na base
  em(RAIO, () => tube([[-1.2, 9.0, DZ + 0.68], [-1.9, 7.8, DZ + 0.68], [-1.4, 6.6, DZ + 0.68], [-2.2, 5.4, DZ + 0.68]], [0.05, 0.05, 0.05, 0.05], 3, [0.46, 0.41, 0.4], PLAIN, false));
  em(FOLHA[1], () => rockM([3.95, 15.9, DZ + 0.62], [0.55, 0.5, 0.4], DK, OLD));
}
const EC = [0, 11.2, DZ + 0.66], RELC = [0.8, 0.75, 0.66], GROOVE = [0.2, 0.17, 0.2], GILT = [0.58, 0.48, 0.32];
const arcE = (r, t, a0, a1, col, z) => { // o círculo é cortado na emenda das folhas (x = 0)
  const cuts = [a0];
  for (const c of [Math.PI / 2, 1.5 * Math.PI]) if (c > a0 && c < a1) cuts.push(c - 0.03, c + 0.03);
  cuts.push(a1);
  for (let i = 0; i < cuts.length; i += 2) {
    const b0 = cuts[i], b1 = cuts[i + 1], pts = [];
    for (let k = 0; k <= 16; k++) { const a = mix(b0, b1, k / 16); pts.push(add(EC, [Math.cos(a) * r, Math.sin(a) * r, z])); }
    em(lado(Math.cos((b0 + b1) / 2)), () => tube(pts, pts.map(() => t), 4, col, OLD, true));
  }
};
for (const [a0, a1] of [[0.25, 1.85], [2.3, 3.95], [4.45, 5.9]]) { arcE(2.75, 0.26, a0 - 0.06, a1 + 0.06, GROOVE, -0.06); arcE(2.75, 0.15, a0, a1, RELC, 0.05); } // círculo partido em três
// a nuvem em baixo-relevo, lascada e partida em duas metades pelo raio
for (const [x, y, s, sg] of [[-1.85, -0.25, 0.8, -1], [-1.1, 0.5, 1.0, -1], [-0.55, -0.4, 0.75, -1], [0.6, 0.6, 1.0, 1], [1.4, 0.1, 0.85, 1], [0.9, -0.5, 0.7, 1]]) {
  const c = add(EC, [x + sg * 0.5, y + 0.35 + sg * 0.12, 0]);
  em(lado(sg), () => { blob(add(c, [0, 0, -0.08]), [s * 1.12, s * 0.9, 0.22], ICO2, GROOVE, OLD); blob(c, [s, s * 0.78, 0.26], ICO2, RELC, OLD, 0.22, x * 7); });
}

{
  const z = EC[2] + 0.3, bp = [[1.3, 3.0], [-0.6, 1.3], [0.7, 0.95], [-0.9, -0.7], [0.35, -1.0], [-1.1, -2.7]].map(([x, y]) => [x, EC[1] + y, z]);
  em(RAIO, () => {
    tube(bp.map((p) => add(p, [0, 0, -0.12])), bp.map(() => 0.42), 4, GROOVE, OLD, true);
    tube(bp, bp.map(() => 0.24), 4, [0.62, 0.48, 0.26], EMIT, true); // resto de éter no sulco do raio
    spike(bp[5], add(bp[5], [-0.25, -0.75, 0]), 0.3, 4, [0.62, 0.48, 0.26], EMIT);
    for (const k of [3]) for (let j = 0; j < 2; j++) blob(add(lerp(bp[k], bp[k + 1], j / 3), [rnd(-0.2, 0.2), 0, 0.2]), [rnd(0.25, 0.4), rnd(0.18, 0.3), 0.14], ICO1, [0.32, 0.54, 0.34], LEAF, 0.3, k + j); // musgo por cima do raio
  });
  for (const [x, y] of [[-3.9, 5.2], [3.9, 5.4], [-3.95, -5.3], [3.9, -5.2], [0.6, 5.4]]) em(lado(x), () => rockM(add(EC, [x, y, 0.1]), [0.45, 0.4, 0.3], GROOVE, OLD)); // lascas nas bordas das folhas
  for (let j = 0; j < 5; j++) {
    const a = rnd(0, TAU), p0 = add(EC, [Math.cos(a) * rnd(0.5, 3), Math.sin(a) * rnd(0.5, 3.5), 0.02]), pts = [p0], sg = p0[0] < 0 ? -1 : 1;
    for (let k = 1; k < 4; k++) pts.push(add(pts[k - 1], [rnd(-0.7, 0.7), rnd(-0.9, 0.2), 0]));
    em(RAIO, () => tube(pts.map((p) => [sg * Math.max(Math.abs(p[0]), 0.25), p[1], p[2]]), pts.map(() => 0.035), 3, [0.46, 0.41, 0.4], PLAIN, false));
  }
}
const SOCK = [], PPORTA = [];
for (let k = 0; k < 6; k++) { // os seis encaixes, fundos e escuros, cada um com o fio de cor da sua Vertente
  const a = Math.PI / 2 + (k * Math.PI) / 3, c = add(EC, [Math.cos(a) * 3.85, Math.sin(a) * 3.85, 0]), L = k === 0 ? FOLHA[1] : k === 3 ? FOLHA[0] : lado(Math.cos(a));
  SOCK.push(obj(c, () => { cyl(add(c, [0, 0, -0.45]), add(c, [0, 0, 0.03]), 0.62, 6, [0.03, 0.025, 0.04], PLAIN); ring(add(c, [0, 0, 0.05]), [0, 0, 1], 0.7, 0.07, scl(VERT[k], 0.6), EMIT, 6, 4); glow(add(c, [0, 0, 0.35]), 1.5, VERT[k], 0.3); }, L));
  PPORTA.push(obj(c, () => { spike(add(c, [0, 0, -0.3]), add(c, [0, 0, 1.15]), 0.52, 6, VERT[k], EMIT); glow(add(c, [0, 0, 0.8]), 3.4, VERT[k], 0.8); }, L));
  hot(`porta.s${k}`, add(c, [0, 0, 0.3]), 0.95, L);
}
DY.porta = { FOLHA, RAIO, ALEM, SOCK, PPORTA };
rsync(1629);
for (let j = 0; j < 16; j++) blob([rnd(-7.4, 7.4), 19.1, DZ + rnd(0, 1.6)], [rnd(0.6, 1.2), rnd(0.25, 0.45), rnd(0.5, 0.9)], ICO1, pick([[0.36, 0.62, 0.36], [0.3, 0.54, 0.36]]), LEAF, 0.3, j);
for (let j = 0; j < 7; j++) { const x = rnd(-6.8, 6.8), p = [x, 18.6, DZ + 1.9], l = rnd(2.5, 7), pts = []; for (let s = 0; s <= 5; s++) pts.push(add(p, [Math.sin(s * 1.3 + x) * 0.2, -(l * s) / 5, 0.1])); tube(pts, pts.map((_, s) => 0.14 * (1 - s / 7)), 5, [0.32, 0.58, 0.38], pts.map((_, s) => LEAF + 0.02 + (0.4 * s) / 5), true); }
for (let j = 0; j < 9; j++) rockM([rnd(-9, 9), 5.2, rnd(DZ + 1, DZ + 6)], [rnd(0.4, 0.9), rnd(0.3, 0.6), rnd(0.4, 0.9)], OLDD, OLD);
// A Que Respira: a primeira sopradora, ajoelhada (joelho esquerdo no chão, direito erguido), oferecendo nas mãos em concha um Âmago de pedra.
// A cabeça partiu e flutua acima, de olhos fechados e lábios entreabertos: ainda respira. Formas lisas (curvas e esferas finas), manto com pregas.
const curvaCR = (P, n = 6) => { // Catmull-Rom: curva lisa pelos pontos
  const out = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(i - 1, 0)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(i + 2, P.length - 1)];
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push([0, 1, 2].map((j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3))); }
  }
  out.push(P[P.length - 1]); return out;
};
// superfície lisa de seção oval ao longo de uma curva; [a0, a1] < volta inteira faz só um lado, fechado pela face plana da quebra (corte)
function loftW(P, RX, RZ, col, mat, lados = 24, ref = [1, 0, 0], a0 = 0, a1 = TAU, corte = null) {
  const pts = curvaCR(P), n = pts.length, it = (R) => Array.from({ length: n }, (_, i) => { const u = (i / (n - 1)) * (R.length - 1), a = Math.min(Math.floor(u), R.length - 2), f = u - a; return mix(R[a], R[a + 1], f * f * (3 - 2 * f)); });
  const rx = it(RX), rz = it(RZ), base = V.length / 10, fr = [];
  for (let k = 0; k < n; k++) {
    const t = norm(sub(pts[Math.min(k + 1, n - 1)], pts[Math.max(k - 1, 0)])), N = norm(sub(ref, scl(t, dot(ref, t)))), B = cross(t, N); fr.push([N, B]);
    for (let s = 0; s <= lados; s++) { const a = a0 + ((a1 - a0) * s) / lados, c = Math.cos(a), sn = Math.sin(a); vert(add(pts[k], add(scl(N, c * rx[k]), scl(B, sn * rz[k]))), norm(add(scl(N, c / rx[k]), scl(B, sn / rz[k]))), col, mat); }
  }
  for (let k = 0; k < n - 1; k++) for (let s = 0; s < lados; s++) { const a = base + k * (lados + 1) + s, b = a + lados + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  for (const k of [0, n - 1]) { const c0 = vert(pts[k], norm(sub(pts[k], pts[k ? k - 1 : 1])), col, mat); for (let s = 0; s < lados; s++) I.push(c0, base + k * (lados + 1) + s, base + k * (lados + 1) + s + 1); }
  if (corte) {
    const am = (a0 + a1) / 2, c1 = V.length / 10;
    for (let k = 0; k < n; k++) { const [N, B] = fr[k], nf = scl(norm(add(scl(N, Math.cos(am)), scl(B, Math.sin(am)))), -1); for (const a of [a0, a1]) vert(add(pts[k], add(scl(N, Math.cos(a) * rx[k]), scl(B, Math.sin(a) * rz[k]))), nf, corte, mat); }
    for (let k = 0; k < n - 1; k++) { const a = c1 + k * 2; I.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
}
// pano em dobras: folha com espessura em volta de um eixo. linhas = [y, cz, rx, rz, meia abertura, altura da dobra]; ângulo 0 = costas
function panoD(mapa, mat, linhas, dobras, col, onda = 0.3, esp = 0.14, M = 22, C = 6) {
  const ln = (u) => { const t = Math.min(u, 0.9999) * (linhas.length - 1), k = Math.floor(t), f = t - k, q = (o) => linhas[Math.max(0, Math.min(linhas.length - 1, k + o))]; return linhas[0].map((_, i) => { const a = q(-1)[i], b = q(0)[i], c = q(1)[i], d = q(2)[i]; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }); };
  const at = (u, v, j, off) => { const [y, cz, rx, rz, ab, h] = ln(u), w = (j + v) / dobras, a = (w * 2 - 1) * ab + 0.05 * u * Math.sin(w * 17), r = h * (0.75 + 0.25 * Math.sin(j * 2.4)) * Math.sin(Math.PI * v) - off; return mapa(Math.sin(a) * (rx + r), y - onda * u * u * Math.sin(w * 11 + 1), cz - Math.cos(a) * (rz + r)); };
  for (const [off, sg] of [[0, 1], [esp, -1]]) for (let j = 0; j < dobras; j++) {
    const b = V.length / 10;
    for (let k = 0; k <= M; k++) for (let c = 0; c <= C; c++) { const u = k / M, v = c / C, e = 0.02, du = sub(at(Math.min(1, u + e), v, j, off), at(Math.max(0, u - e), v, j, off)), dv = sub(at(u, Math.min(1, v + e), j, off), at(u, Math.max(0, v - e), j, off)); vert(at(u, v, j, off), scl(norm(cross(dv, du)), sg), col, mat); }
    for (let k = 0; k < M; k++) for (let c = 0; c < C; c++) { const a = b + k * (C + 1) + c, d = a + C + 1; I.push(a, d, a + 1, a + 1, d, d + 1); }
  }
  const fita = (P, Q, n) => { const b = V.length / 10; P.forEach((p, i) => { vert(p, n, col, mat); vert(Q[i], n, col, mat); }); for (let i = 0; i < P.length - 1; i++) { const a = b + i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } };
  const bar = (u, off) => Array.from({ length: dobras * C + 1 }, (_, i) => { const j = Math.min(dobras - 1, Math.floor(i / C)); return at(u, i / C - j, j, off); }), lad = (j, v, off) => Array.from({ length: M + 1 }, (_, k) => at(k / M, v, j, off));
  fita(bar(1, 0), bar(1, esp), [0, -1, 0]); fita(bar(0, 0), bar(0, esp), UP);
  if (linhas[0][4] < 3.1) { fita(lad(0, 0, 0), lad(0, 0, esp), [0, 0, 1]); fita(lad(dobras - 1, 1, 0), lad(dobras - 1, 1, esp), [0, 0, 1]); }
  return { bar, lad };
}
{
  const S = 3.5, O = [0, 20.2, -14.5], Sp = (x, y, z) => add(O, [x * S, (y + 0.9) * S, z * S]), oc = OLDC, FR = [0.88, 0.84, 0.76], DK = [0.22, 0.18, 0.22], PANO = scl(OLDC, 0.94);
  boxA([0, 19.6, -13], 17, 0.6, 15, OLDD, OLD);
  const cr = curvaCR;
  const raios = (n, Rr) => Array.from({ length: n }, (_, i) => { const u = (i / (n - 1)) * (Rr.length - 1), a = Math.min(Math.floor(u), Rr.length - 2), f = u - a; return mix(Rr[a], Rr[a + 1], f * f * (3 - 2 * f)) * S; });
  const membro = (P, Rr, col = oc, lados = 16, mat = OLD) => { const pts = cr(P.map((p) => Sp(...p))); tube(pts, raios(pts.length, Rr), lados, col, mat); return pts; };
  const loft = (P, RX, RZ, col = PANO, lados = 24, ref = [1, 0, 0]) => loftW(P.map((p) => Sp(...p)), RX.map((v) => v * S), RZ.map((v) => v * S), col, OLD, lados, ref); // tronco, mangas
  const bola = (p, s, col = oc, amp = 0, seed = 0) => blob(Sp(...p), s.map((v) => v * S), ICO3, col, OLD, amp, seed);
  // pedestal de rocha, baixo e arredondado
  lathe(Sp(0, -0.9, 0), [[0.01, 0, 0, 0, OLDD], [5.9 * S, 0.02 * S, 0.03, 0.05, OLDD], [6.1 * S, 0.55 * S, 0.04, 0.1, OLDD], [5.6 * S, 0.9 * S, 0.02, 0, oc], [0.01, 0.92 * S, 0, 0, oc]], 40, 3.3, ID, OLD);
  // pernas (a direita aparece pelo manto, joelho erguido)
  membro([[1.5, 5.2, -1.2], [1.8, 6.1, 1.4], [1.9, 6.1, 3.4]], [1.5, 1.3, 1.02]);
  membro([[1.9, 6.1, 3.4], [1.95, 3.6, 3.7], [1.9, 1.6, 3.5], [1.9, 0.5, 3.5]], [1.02, 0.85, 0.58, 0.56]);
  bola([1.9, 6.08, 3.42], [1.05, 1.04, 1.05]); // joelho
  blob(Sp(1.9, 0.42, 4.15), [0.6 * S, 0.42 * S, 1.15 * S], ICO3, oc, OLD, 0, 0, rotXZ(0.2, 0)); // peito do pé: uma cunha só, do tornozelo aos dedos
  bola([1.9, 0.3, 3.35], [0.52, 0.4, 0.56]); bola([1.9, 0.22, 4.8], [0.68, 0.24, 0.5]); // calcanhar e planta
  // o pano que cai sobre a coxa erguida, do quadril até perto do joelho
  panoD((x, y, z) => Sp(1.66 - x - 0.08 * y, 5.75 - z - 0.13 * y, 0.6 - y), OLD, [[1.7, 0, 1.5, 1.5, 1.9, 0.03], [0.6, 0, 1.62, 1.58, 1.95, 0.07], [-0.6, 0, 1.58, 1.5, 2.0, 0.1], [-1.75, 0, 1.5, 1.42, 2.05, 0.13]], 9, PANO, 0.1, 0.12, 16);
  for (let j = 0; j < 5; j++) bola([1.36 + j * 0.27, 0.2, 5.28 - j * j * 0.025], [j ? 0.13 : 0.19, j ? 0.14 : 0.18, 0.26]); // dedos, o maior para dentro
  membro([[-1.5, 5.4, -1.0], [-1.65, 3.2, -1.75], [-1.9, 1.15, -2.3]], [1.3, 1.2, 1.04]); // coxa esquerda descendo para trás, até o joelho no chão
  bola([-1.9, 0.95, -2.35], [1.06, 0.94, 1.06]); // o joelho apoiado
  membro([[-1.9, 0.9, -2.5], [-2.0, 1.0, -3.7], [-2.05, 1.2, -4.75]], [0.95, 0.76, 0.46]); // canela deitada para trás
  bola([-2.05, 1.28, -4.95], [0.48, 0.5, 0.44]); bola([-2.05, 0.8, -4.95], [0.46, 0.66, 0.34]); bola([-2.05, 0.34, -4.85], [0.64, 0.32, 0.42]); // pé apoiado na ponta: calcanhar, sola e a base dos dedos
  for (let j = 0; j < 5; j++) bola([-1.55 - j * 0.25, 0.16, -4.45 - j * 0.04], [j ? 0.13 : 0.18, 0.15, 0.3]); // dedos dobrados para a frente, no chão
  // saiote: pano curto em dobras em volta do quadril, mais comprido atrás; deixa as pernas à mostra
  panoD(Sp, OLD, [[6.4, -0.9, 2.0, 1.75, Math.PI, 0.05], [5.6, -0.95, 2.6, 2.25, Math.PI, 0.12], [4.5, -1.0, 2.95, 2.6, Math.PI, 0.2], [3.3, -1.1, 3.2, 2.85, Math.PI, 0.28]], 18, PANO, 0.4);
  ring(Sp(0, 6.3, -0.9), UP, 2.15 * S, 0.17 * S, OLDD, OLD, 40, 8); // faixa na cintura
  membro([[0.7, 6.2, 1.6], [0.95, 4.8, 1.95], [0.85, 3.4, 2.1]], [0.32, 0.26, 0.18], OLDD, 8); // ponta da faixa
  // tronco esguio, de cintura marcada, inclinado para a frente; o manto cai pelas costas em pregas até o chão
  loft([[0, 6.0, -0.9], [0, 7.2, -0.85], [0, 8.4, -0.75], [0, 9.6, -0.6], [0, 10.6, -0.5], [0, 11.5, -0.5], [0, 12.2, -0.5], [0, 12.8, -0.5], [0, 13.1, -0.5]],
    [1.9, 1.65, 1.8, 2.0, 2.1, 2.15, 2.0, 1.35, 0.85], [1.45, 1.3, 1.4, 1.7, 1.72, 1.45, 1.15, 0.9, 0.75], PANO, 32); // tronco
  membro([[-1.7, 12.75, -0.7], [-1.75, 12.2, 0.2], [-1.0, 10.9, 1.0], [0.5, 9.3, 1.05], [1.25, 7.6, 0.1], [1.3, 6.2, -0.6]], [0.3, 0.34, 0.38, 0.42, 0.38, 0.2], scl(OLDC, 0.88), 12); // o pano que cruza o peito
  // o manto: uma folha só, que nasce na gola, assenta nos ombros e abre em dobras até acima da canela
  const manto = panoD(Sp, OLD, [[13.05, -0.5, 1.0, 0.9, 1.75, 0.02], [12.65, -0.5, 1.75, 1.25, 1.9, 0.04], [11.9, -0.45, 2.6, 1.55, 1.95, 0.08], [10.4, -0.5, 3.15, 1.95, 1.75, 0.16], [8.2, -0.8, 3.15, 2.0, 1.6, 0.26], [5.6, -1.0, 3.4, 2.6, 1.55, 0.36], [2.5, -1.4, 4.0, 3.5, 1.5, 0.5]], 13, PANO, 0.45);
  tube(manto.bar(0.02, 0.07), Array(13 * 6 + 1).fill(0.17 * S), 8, scl(OLDC, 0.88), OLD); // a bainha da gola
  // braços finos com mangas que se abrem no cotovelo; as mãos em concha sob o Âmago
  const A = [0, 10.9, 5.0], AR = 1.75;
  for (const sx of [-1, 1]) {
    const mg = membro([[sx * 1.95, 11.3, -0.45], [sx * 2.6, 10.5, 0.0], [sx * 2.92, 9.5, 0.75], [sx * 2.8, 9.02, 1.6], [sx * 2.45, 9.14, 2.55], [sx * 2.2, 9.21, 3.05]], [0.48, 0.52, 0.55, 0.56, 0.5, 0.5], PANO, 20); // manga justa, que dobra no cotovelo e acaba no meio do antebraço
    ring(mg.at(-1), norm(sub(mg.at(-1), mg.at(-2))), 0.47 * S, 0.07 * S, scl(OLDC, 0.88), OLD, 24, 6); // punho da manga
    membro([[sx * 2.85, 9.0, 1.6], [sx * 2.3, 9.2, 2.9], [sx * 1.6, 9.35, 4.2], [sx * 1.15, 9.3, 4.75]], [0.42, 0.38, 0.3, 0.26]); // antebraço que afina no pulso e entra na palma
    blob(Sp(sx * 0.95, 9.25, 4.95), [0.75 * S, 0.32 * S, 0.9 * S], ICO3, oc, OLD, 0, 0, rotXZ(0, -sx * 0.35)); // palma
    for (let j = 0; j < 4; j++) { // dedos subindo pela esfera
      const ph0 = sx * (0.42 + 0.3 * j), P = [];
      for (let k = 0; k < 4; k++) { const th = -1.15 + k * 0.15, rr = AR + 0.26; P.push([A[0] + Math.sin(ph0) * Math.cos(th) * rr, A[1] + Math.sin(th) * rr, A[2] + Math.cos(ph0) * Math.cos(th) * rr]); }
      membro(P, [0.2, 0.19, 0.17, 0.15], oc, 10);
      bola(P[3], [0.15, 0.15, 0.15]);
    }
    const T = [[sx * 1.2, 9.6, 5.9], [sx * 0.85, 10.1, 6.55], [sx * 0.45, 10.4, 6.75]]; // polegar
    membro(T, [0.22, 0.19, 0.16], oc, 10); bola(T[2], [0.16, 0.16, 0.16]);
  }
  const am = Sp(...A);
  blob(am, [AR * S, AR * S, AR * S], ICO3, [0.86, 0.82, 0.76], OLD);
  for (const n of [[0, 1, 0.2], [1, 0.3, 0.4], [-0.6, 0.4, 1]]) ring(am, n, AR * S + 0.03, 0.1, [1, 0.9, 0.62], EMIT, 40, 4);
  glow(am, 12, [1, 0.88, 0.6], 0.35);
  { const P = [[1.4, 6.95, 1.0], [1.75, 6.75, 1.9], [1.5, 6.8, 2.7], [1.85, 6.65, 3.5]]; tube(cr(P.map((p) => Sp(...p))), cr(P).map(() => 0.06 * S), 3, DK, PLAIN, false); } // rachadura na coxa
  // pescoço partido: toco fino com a face da quebra irregular
  membro([[0, 12.6, -0.45], [0, 13.5, -0.4], [0, 14.2, -0.35]], [0.95, 0.8, 0.76]);
  blob(Sp(0, 14.25, -0.35), [0.78 * S, 0.14 * S, 0.78 * S], ICO3, FR, OLD, 0.35, 7, rotXZ(0.15, 0.1));
  for (let j = 0; j < 7; j++) { const a = (j / 7) * TAU; rockM(Sp(Math.cos(a) * 0.7, 14.25 + Math.sin(a * 2 + 1) * 0.12, -0.35 + Math.sin(a) * 0.7), [0.22 * S, rnd(0.12, 0.22) * S, 0.2 * S], FR, OLD); }
  for (let j = 0; j < 6; j++) rockM(Sp(rnd(-0.8, 1.2), rnd(15.6, 18.6), rnd(-0.6, 0.8)), [rnd(0.16, 0.3) * S, rnd(0.12, 0.24) * S, rnd(0.16, 0.28) * S], oc, OLD + ph());
  // a cabeça, flutuando: rosto sereno e delicado, olhos fechados, lábios entreabertos, cabelo liso preso num coque alto
  const hm = ph(), hr = rotXZ(0.22, -0.15), hc = Sp(0.7, 20.8, 0.3), hp = (x, y, z) => add(hc, hr([x * S, y * S, z * S])), HM = OLD + hm, lid = scl(oc, 0.86), sombra = scl(oc, 0.78);
  const CAB = scl(OLDC, 0.86), cab = (p, s, col = oc, amp = 0, seed = 0) => blob(hp(...p), s.map((v) => v * S), ICO3, col, HM, amp, seed, hr);
  const fio = (P, Rr, col = oc, lados = 10) => { const pts = cr(P.map((p) => hp(...p))); tube(pts, raios(pts.length, Rr), lados, col, HM); };
  cab([0, 0, 0], [1.22, 1.45, 1.4]); // cabeça: um só oval, de rosto estreito
  cab([0, -0.95, 0.5], [0.68, 0.5, 0.62]); // queixo
  for (const sx of [-1, 1]) cab([sx * 0.45, 0.15, 1.25], [0.27, 0.08, 0.1], lid); // pálpebras fechadas
  fio([[0, 0.2, 1.4], [0, -0.1, 1.54], [0, -0.3, 1.6], [0, -0.38, 1.5]], [0.08, 0.1, 0.12, 0.09]); // nariz
  cab([0, -0.92, 1.15], [0.24, 0.09, 0.1], lid); // lábio de baixo
  cab([0, -0.74, 1.2], [0.22, 0.06, 0.09], lid); // lábio de cima
  cab([0, -0.825, 1.24], [0.13, 0.02, 0.03], DK); // a boca entreaberta: ainda sopra
  cab([0, 0.15, -0.3], [1.36, 1.5, 1.45], CAB, 0.02, 9); // o véu: cobre a cabeça
  fio([[-1.2, -1.5, 0.2], [-1.32, -0.3, 0.75], [-1.0, 0.85, 0.95], [0, 1.35, 1.0], [1.0, 0.85, 0.95], [1.32, -0.3, 0.75], [1.2, -1.5, 0.2]], [0.17, 0.18, 0.18, 0.18, 0.18, 0.18, 0.17], CAB, 10); // a bainha que emoldura o rosto
  panoD(hp, HM, [[1.0, -0.3, 1.05, 1.05, 1.75, 0.02], [0.2, -0.3, 1.4, 1.48, 1.75, 0.03], [-0.8, -0.3, 1.42, 1.45, 1.8, 0.07], [-2.3, -0.35, 1.6, 1.6, 1.7, 0.18]], 9, CAB, 0.2, 0.1, 14); // e cai em dobras pela nuca e pelos lados
  fio([[0, -1.3, -0.1], [0, -1.75, -0.15], [0, -2.05, -0.2]], [0.8, 0.78, 0.76]); // o que sobrou do pescoço
  blob(hp(0, -2.1, -0.2), [0.78 * S, 0.14 * S, 0.78 * S], ICO3, FR, HM, 0.35, 3, comp(hr, rotXZ(0.2, 0.1))); // face da quebra
  for (let j = 0; j < 5; j++) { const a = (j / 5) * TAU + 0.4; rockM(hp(Math.cos(a) * 0.7, -2.12, -0.2 + Math.sin(a) * 0.7), [0.2 * S, 0.14 * S, 0.18 * S], FR, HM); }
}
rsync(1833); // a estátua nova não muda o sorteio do resto
// colunata partida em volta da praça
for (let k = 0; k < 14; k++) {
  const a = (k / 14) * TAU + 0.11;
  const rc = Math.min(43, edgeR(CI, Math.atan2(Math.cos(a), Math.sin(a))) - 4), x = Math.sin(a) * rc, z = Math.cos(a) * rc;
  if (angD(a, 0) < 0.36 || WINGS.some((W) => angD(a, W.ang) < 0.14) || (Math.abs(x) < 28 && z > -36 && z < 19)) continue;
  const nD = 2 + ((R() * 5) | 0), whole = nD >= 6;
  boxA([x, 0.45, z], 1.8, 0.45, 1.8, OLDD, OLD);
  for (let j = 0; j < Math.min(nD, 6); j++) cyl([x, 0.9 + j * 2.6, z], [x, 0.9 + (j + 1) * 2.6 - 0.05, z], 1.25, 14, OLDC, OLD);
  if (whole) boxA([x, 0.9 + 6 * 2.6 + 0.45, z], 1.8, 0.45, 1.8, OLDC, OLD);
  else {
    const m = ph(), y0 = 0.9 + nD * 2.6;
    for (let j = 0; j < 2; j++) { const tl = rotXZ(rnd(-0.35, 0.35), rnd(-0.35, 0.35)), c = [x + rnd(-1, 1), y0 + 2.4 + j * 3.6, z + rnd(-1, 1)]; cyl(add(c, tl([0, -1.27, 0])), add(c, tl([0, 1.27, 0])), 1.25, 14, OLDC, OLD + m); }
    if (R() < 0.6) { const d = norm([Math.cos(a), 0, -Math.sin(a)]), c = [x + d[0] * 3.5, 1.3, z + d[2] * 3.5]; cyl(add(c, scl(d, -1.3)), add(c, scl(d, 1.3)), 1.25, 14, OLDC, OLD); }
  }
}
// estantes tombadas de costas (livros à mostra) e pilhas de livros
for (let j = 0, tries = 0; j < 8 && tries < 400; tries++) {
  const a = R() * TAU, r = rnd(20, 32), x = Math.sin(a) * r, z = Math.cos(a) * r;
  if ((Math.abs(x) < 28 && z > -37 && z < 20) || (Math.abs(x) < 14 && z > 0) || WINGS.some((W) => angD(a, W.ang) < 0.2)) continue;
  bookcase([x, 0.7, z], comp(rotXZ(0, 0, R() * TAU), rotXZ(-Math.PI / 2 + rnd(-0.05, 0.05), 0)), rnd(3.4, 4.6), rnd(6, 8), 1.4, 5, 0, false, 0.2);
  for (let s = 0; s < 3; s++) stack([x + rnd(-4, 4), 0, z + rnd(-4, 4)], 2 + ((R() * 5) | 0), R() * TAU);
  j++;
}
for (const [x, y, z] of [[-48, 30, -22], [46, 40, -36], [-44, 44, 22]]) { // longe o bastante para não cruzar a estátua
  const m = ph(), o = [x, y, z], rot = rotXZ(rnd(-0.6, 0.6), rnd(-0.8, 0.8), R() * TAU);
  bookcase(o, rot, 4, 7.5, 1.3, 5, m, false, 0.25);
  for (let s = 0; s < 6; s++) { const v = V.length, i = I.length, o2 = OB.length; fbook(add(o, [rnd(-6, 6), rnd(-4, 8), rnd(-6, 6)]), rnd(1.2, 1.8), rrot(), pick(BOOKF), ph()); V.length = v; I.length = i; OB.length = o2; } // sem livros soltos aqui: cruzavam a estátua
}

// ---------------- as seis alas ----------------
function stela(W) {
  const F = W.F, z = W.R - 7;
  fbox(F, 5.5, 2.6, z, 1.0, 2.6, 0.55, OLDC, OLD); fbox(F, 5.5, 5.5, z, 1.25, 0.3, 0.7, OLDD, OLD);
  ring(F.P(5.5, 3.4, z + 0.6), F.Z, 0.7, 0.1, VERT[W.k], EMIT, 24, 4);
  glow(F.P(5.5, 3.4, z + 0.9), 2.5, VERT[W.k], 0.4);
}
function rimShelves(W, angs) { // estantes tombadas de costas na borda, livros à mostra
  for (const a of angs) {
    const r = edgeR(W.isl, a) - 12, lx = Math.cos(a) * r, lz = Math.sin(a) * r, yaw = W.yaw + Math.atan2(lx, -lz) + rnd(-0.4, 0.4);
    bookcase(W.F.P(lx, 0.7, lz), comp(rotXZ(0, 0, yaw), rotXZ(-Math.PI / 2, 0)), rnd(3.6, 4.6), rnd(6, 8), 1.4, 5, 0, false, 0.2);
    stack(W.F.P(lx + rnd(-3, 3), 0, lz + rnd(-3, 3)), 2 + ((R() * 4) | 0), R() * TAU);
  }
}
function alaPeso(W) { // a balança: a pedra está no prato que pende no alto. O Peso que se sorve de um lado precisa ser soprado no outro.
  const F = W.F, P = F.P, BZ = -3, Lb = 12, PV = P(0, 21.4, BZ), D = (DY.peso = { F, PV, ing: [], aneis: [] });
  fbox(F, 0, 0.6, BZ, 3.2, 0.6, 3.2, OLDC, OLD);
  fcyl(F, [0, 1.2, BZ], [0, 21, BZ], 0.85, 12, BRONZE, METAL);
  blob(PV, [1.4, 1.4, 1.4], ICO2, BRONZE, METAL);
  const eL = P(-Lb, 21.4, BZ), eH = P(Lb, 21.4, BZ); // a trave nasce reta; o quadro a inclina conforme os pesos
  D.e0 = [eL, eH];
  D.trave = obj(PV, () => { tube([eL, PV, eH], [0.5, 0.65, 0.5], 8, BRONZE, METAL); for (const e of [eL, eH]) blob(e, [0.8, 0.8, 0.8], ICO1, BRONZE, METAL); });
  D.prato = [eL, eH].map((e, i) => {
    const pc = add(e, [0, -15.5, 0]);
    const k = obj(pc, () => {
      lathe(pc, [[0.01, -0.9, 0, 0, BRONZE], [2.6, -0.75, 0, 0, BRONZE], [3.7, 0.15, 0, 0, BRONZE], [3.45, 0.4, 0, 0, BRONZE], [2.4, -0.3, 0, 0, BRONZE], [0.01, -0.45, 0, 0, BRONZE]], 24, 0, ID, METAL);
      for (let j = 0; j < 3; j++) { const a = (j * TAU) / 3 + 0.4, q = add(pc, [Math.cos(a) * 3.4, 0.3, Math.sin(a) * 3.4]); chain((t) => lerp(e, q, t), len(sub(q, e)), 0.2, 0); }
    });
    hot(i ? 'peso.R' : 'peso.L', add(pc, [0, 0.6, 0]), 3.9, k);
    if (!i) for (let j = 0; j < 4; j++) { const c = add(pc, [rnd(-1.1, 1.1), -0.35 + j * 0.42, rnd(-1.1, 1.1)]); D.ing.push(obj(c, () => rbox(c, 1.15, 0.2, 0.55, rotXZ(0, 0, R() * TAU), BRASS, METAL), k)); }
    else {
      for (let j = 0; j < 4; j++) { const a = (j * TAU) / 4 + 0.5, q = add(pc, [Math.cos(a) * 2.1, -0.3, Math.sin(a) * 2.1]); D.aneis.push(obj(q, () => { rbox(q, 1.15, 0.2, 0.55, rotXZ(0, 0, -a), BRASS, METAL); ring(q, UP, 1.0, 0.05, VERT[0], EMIT, 16, 4); }, k)); } // o Peso soprado: lingotes ao redor da pedra
      const sp = add(pc, [0, 1.1, 0]);
      D.pedra = obj(sp, () => stoneAt(sp, 0), k);
      hot('peso.pedra', add(sp, [0, 0.4, 0]), 1.8, D.pedra, PEDRA(0));
    }
    return k;
  });
  const c0 = P(7.2, 1.35, 9.2), c1 = P(10.8, 1.45, 6.8);
  D.col = obj(lerp(c0, c1, 0.5), () => { cyl(c0, c1, 1.35, 12, OLDC, OLD); for (const t of [0.12, 0.88]) ring(lerp(c0, c1, t), sub(c1, c0), 1.37, 0.12, OLDD, OLD, 16, 4); });
  hot('peso.col', lerp(c0, c1, 0.5), 2.7, D.col);
  D.liv = obj(P(-12.8, 1, 3.4), () => { stack(P(-14.0, 0, 2.7), 7, 0.4); stack(P(-11.1, 0, 4.4), 4, 1.3); });
  hot('peso.liv', P(-12.8, 1.4, 3.4), 2.4, D.liv);
  for (const [x, y, z] of [[-23, 34, 10], [4, 38, 10], [14, 29, -12], [-6, 42, -14]]) { // estantes de cabeça para baixo (Ermas de Peso)
    const m = ph(), o = P(x, y, z);
    bookcase(o, comp(rotXZ(0, 0, R() * TAU), rotXZ(Math.PI + rnd(-0.3, 0.3), rnd(-0.3, 0.3))), 4, 8, 1.3, 5, m, false, 0.2);
    hot('peso.est', add(o, [0, -4, 0]), 4.6, 0);
    for (let s = 0; s < 4; s++) fbook(add(o, [rnd(-5, 5), rnd(-12, -2), rnd(-5, 5)]), rnd(1.2, 1.7), rrot(), pick(BOOKF), ph());
  }
  rimShelves(W, [Math.PI * 1.2, Math.PI * 1.5, Math.PI * 1.8]);
}
function alaImpeto(W) { // o pórtico avança sobre o abismo; o pêndulo balança com a pedra; seis pedras em órbita viram degraus
  const F = W.F, ze = -(W.R - 6), zo = ze - 16, D = (DY.imp = { F, pedras: [] });
  for (const sx of [-1, 1]) { fbox(F, sx * 6, 15, ze, 1.6, 15, 1.6, OLDC, OLD); fbox(F, sx * 6, 0.6, ze, 2.4, 0.6, 2.4, OLDD, OLD); }
  fbox(F, 0, 31, ze, 8, 1.3, 2, OLDC, OLD);
  fbox(F, 0, 31, (ze + zo) / 2, 1.3, 1.1, (ze - zo) / 2 + 1, OLDC, OLD); // braço sobre o vazio
  cyl(F.P(0, 18, ze - 1), F.P(0, 30, zo + 2), 0.75, 8, OLDD, OLD); // escora
  const pv = F.P(0, 29.6, zo), phi = 0.32, Lp = 32, bob = add(pv, scl(F.U, -Lp)), top = add(bob, scl(sub(pv, bob), 5.4 / Lp));
  D.pv = pv;
  D.pend = obj(pv, () => {
    blob(pv, [1.5, 1.5, 1.5], ICO1, BRONZE, METAL);
    chain((t) => lerp(pv, top, t), len(sub(top, pv)), 0.85, 0);
    blob(bob, [2.2, 5.2, 5.2], ICO2, OLDC, OLD, 0.04, 2, rotXZ(0, 0, W.yaw)); // peso: disco de pedra esculpida
    ring(bob, F.X, 5.15, 0.5, BRONZE, METAL, 36, 6);
    for (const sg of [-1, 1]) { ring(add(bob, scl(F.X, sg * 1.75)), F.X, 3.3, 0.22, OLDD, OLD, 30, 5); ring(add(bob, scl(F.X, sg * 2.05)), F.X, 1.7, 0.2, OLDD, OLD, 24, 5); }
  });
  hot('imp.p', bob, 5.6, D.pend);
  const sp = add(bob, scl(F.X, 2.6));
  D.pedra = obj(sp, () => stoneAt(sp, 1), D.pend);
  hot('imp.pedra', sp, 1.8, D.pedra, PEDRA(1));
  D.rastro = obj(pv, () => { for (let j = 0; j < 9; j++) { const a = phi * (1 - (2 * (j + 1)) / 10); ring(add(pv, add(scl(F.U, -Lp * Math.cos(a)), scl(F.Z, -Lp * Math.sin(a)))), F.X, 0.55, 0.07, scl(VERT[1], 0.7), EMIT, 10, 4); } }); // rastro do balanço
  const oc = add(W.top, [0, 9, 0]), tilt = rotXZ(0.32, 0.2), RO = W.R + 6;
  D.oc = oc;
  ring(oc, tilt([0, 1, 0]), RO, 0.09, scl(VERT[1], 0.6), EMIT + 0.7, 72, 4);
  D.degraus = [[7.4, -0.4, ze - 8.5], [9.2, -1.6, ze - 14.5], [9.6, -2.6, ze - 20], [-7.4, -0.4, ze - 8.5], [-7.8, -1.6, ze - 14.5], [-9.6, -2.6, ze - 20]].map(([x, y, z]) => F.P(x, y, z)); // da borda até o lado do disco, sem tocá-lo
  for (let j = 0; j < 6; j++) {
    const a = (j / 6) * TAU, s = rnd(2.2, 2.8), c = add(oc, tilt([Math.cos(a) * RO, 0, Math.sin(a) * RO]));
    const k = obj(c, () => rockM(c, [s * 1.3, s * 0.7, s * 1.1], [0.42, 0.66, 0.74], ROCK));
    D.pedras.push({ k, c }); hot(`imp.r${j}`, c, 3.4, k);
  }
}
function alaCalor(W) { // observatório partido: a tempestade engaiolada, as grades que conduzem, os braseiros frios e o telescópio
  const F = W.F, D = (DY.cal = { raios: [], brasa: [] });
  for (let j = 0; j < 22; j++) {
    if (j % 7 === 3) continue;
    const a = ((j + 0.5) / 22) * TAU, r = 13.5, hh = j % 5 === 0 ? 0.7 : 1.25;
    box([W.x + Math.cos(a) * r, W.h + hh, W.z + Math.sin(a) * r], scl([-Math.sin(a), 0, Math.cos(a)], 1.85), [0, hh, 0], scl([Math.cos(a), 0, Math.sin(a)], 0.7), STONEA, STONE);
  }
  for (let j = 0; j < 11; j++) {
    const a = (j / 11) * TAU + 0.2, br = j % 3 === 1 ? rnd(0.4, 0.7) : 1, ce = PRESETS[5].eye;
    if (angD(a, Math.atan2(ce[2] - W.z, ce[0] - W.x)) < 0.4) continue;
    const arc = (u0, u1, off) => { const pts = []; for (let s = 0; s <= 10; s++) { const u = mix(u0, u1, s / 10); pts.push(add([W.x + Math.cos(a) * 13.5 * Math.cos(u), W.h + 2.4 + 14 * Math.sin(u), W.z + Math.sin(a) * 13.5 * Math.cos(u)], off)); } tube(pts, pts.map(() => 0.32), 6, BRASS, METAL); };
    arc(0, (Math.PI / 2) * br, [0, 0, 0]);
    if (br < 1 && angD(a, Math.atan2(W.z - ce[2], W.x - ce[0])) > 0.45) arc((Math.PI / 2) * (br + 0.12), Math.PI / 2 - 0.1, [Math.cos(a) * 3, 4, Math.sin(a) * 3]);
  }
  ring([W.x, W.h + 16.4, W.z], UP, 1.6, 0.4, BRASS, METAL, 20, 6);
  fcyl(F, [0, 0, 0], [0, 1, 0], 5.6, 22, OLDC, OLD);
  D.jaula = obj(F.P(0, 6, 0), () => {
    for (let j = 0; j < 16; j++) { const a = (j / 16) * TAU; fcyl(F, [Math.cos(a) * 4.6, 1, Math.sin(a) * 4.6], [Math.cos(a) * 4.6, 11, Math.sin(a) * 4.6], 0.16, 5, IRON, METAL); }
    for (const [y, r] of [[1.3, 0.25], [6, 0.18], [11, 0.3]]) ring(F.P(0, y, 0), UP, 4.6, r, IRON, METAL, 24, 5);
    lathe(F.P(0, 11, 0), [[4.7, 0, 0, 0, IRON], [3.8, 1.6, 0, 0, IRON], [1.5, 2.8, 0, 0, IRON], [0.01, 3.1, 0, 0, IRON]], 20, 0, ID, METAL);
  });
  for (let j = 0; j < 8; j++) { const a = (j / 8) * TAU + 0.2; hot('cal.g', F.P(Math.cos(a) * 4.6, 5.5, Math.sin(a) * 4.6), 1.9, D.jaula); }
  D.cacos = obj(F.P(0, 1.2, 0), () => { for (let j = 0; j < 14; j++) { const a = rnd(0, TAU), r = rnd(3.2, 5.4), p = F.P(Math.cos(a) * r, 1.15, Math.sin(a) * r); spike(p, add(p, [rnd(-1.4, 1.4), rnd(0.1, 0.5), rnd(-1.4, 1.4)]), rnd(0.12, 0.22), 4, [0.74, 0.86, 0.96], METAL); } });
  D.nuvem = obj(F.P(0, 6.3, 0), () => { for (let j = 0; j < 11; j++) blob(F.P(rnd(-1.8, 1.8), 6.3 + rnd(-2.2, 2.2), rnd(-1.8, 1.8)), [rnd(1.6, 2.4), rnd(1.2, 1.8), rnd(1.6, 2.4)], ICO2, j % 3 ? [0.27, 0.23, 0.4] : [0.36, 0.32, 0.52], CLOUD, 0.15, j); });
  hot('cal.t', F.P(0, 6.3, 0), 2.6, 0);
  for (let g = 0; g < 3; g++) D.raios.push(novoObj(F.P(0, 6.3, 0)));
  for (let j = 0; j < 7; j++) em(D.raios[j < 3 ? 0 : j < 5 ? 1 : 2], () => {
    const a = (j / 7) * TAU + rnd(-0.35, 0.35), ns = 3 + ((R() * 3) | 0), pts = [F.P(0, 6.3, 0)];
    let yy = 6.3;
    for (let q = 1; q <= ns; q++) { yy += rnd(-1.6, 1.6); const rr = 4.5 * (q / ns), lat = rnd(-0.9, 0.9); pts.push(F.P(Math.cos(a) * rr - Math.sin(a) * lat, yy, Math.sin(a) * rr + Math.cos(a) * lat)); }
    tube(pts, pts.map((_, k) => mix(0.28, 0.07, k / ns)), 4, [1, 0.86, 0.42], EMIT, true);
    if (j % 2) { const q = pts[1 + ((R() * (ns - 1)) | 0)]; tube([q, add(q, [rnd(-1, 1), rnd(-1.5, 1.5), rnd(-1, 1)])], [0.12, 0.04], 4, [1, 0.86, 0.42], EMIT, true); }
  });
  const sp = F.P(0, 9.4, 0);
  D.pedra = obj(sp, () => stoneAt(sp, 2));
  hot('cal.pedra', sp, 1.8, D.pedra, PEDRA(2));
  D.brilho = obj(F.P(0, 6.5, 0), () => { glow(F.P(0, 6.5, 0), 16, [1, 0.6, 0.3], 0.6); glow(F.P(0, 6.5, 0), 7, [0.6, 0.7, 1], 0.3); });
  const t0 = F.P(-8, 5.5, -6), dir = norm(sub(STORM, t0)), t1 = add(t0, scl(dir, 13)), tb = add(t0, scl(dir, -4));
  tube([tb, t0, t1], [0.9, 1.05, 1.35], 12, BRASS, METAL);
  for (const f of [0.15, 0.55, 0.9]) ring(lerp(tb, t1, f), dir, f < 4 / 17 ? 0.9 + f * 0.64 : 1.05 + (f - 4 / 17) * 0.39, 0.16, BRONZE, METAL, 18, 5);
  for (let j = 0; j < 3; j++) { const a = (j * TAU) / 3; cyl(t0, F.P(-8 + Math.cos(a) * 3, 0, -6 + Math.sin(a) * 3), 0.2, 5, BRONZE, METAL); }
  D.gelo = obj(t1, () => { blob(t1, [1.45, 1.45, 0.5], ICO1, [0.8, 0.92, 1], METAL, 0, 0, rotXZ(0, 0, -Math.atan2(dir[0], dir[2]))); }); // a lente congelada
  D.tel = obj(t1, () => { ring(t1, dir, 1.3, 0.12, [1, 0.62, 0.3], EMIT, 18, 4); glow(t1, 4, [1, 0.6, 0.3], 0.7); });
  hot('cal.tel', lerp(t0, t1, 0.5), 2.6, 0);
  for (const [i, [x, z]] of [[8.6, -3.6], [3.4, -9.4], [7.0, 6.2]].entries()) { // braseiros frios: cada um aguenta um fôlego de Calor
    const b = F.P(x, 3.1, z);
    for (let j = 0; j < 3; j++) { const a = (j * TAU) / 3 + 0.3; cyl(F.P(x + Math.cos(a) * 1.4, 0, z + Math.sin(a) * 1.4), add(b, [0, -0.3, 0]), 0.12, 4, BRONZE, METAL); }
    lathe(b, [[0.01, -0.7, 0, 0, BRONZE], [1.2, -0.6, 0, 0, BRONZE], [1.6, 0.25, 0, 0, BRONZE], [1.45, 0.4, 0, 0, BRONZE], [1.0, -0.2, 0, 0, BRONZE], [0.01, -0.3, 0, 0, BRONZE]], 14, 0, ID, METAL);
    for (let j = 0; j < 5; j++) rockM(add(b, [rnd(-0.6, 0.6), -0.1, rnd(-0.6, 0.6)]), [0.35, 0.22, 0.35], [0.18, 0.15, 0.16], PLAIN);
    D.brasa.push(obj(b, () => { spike(add(b, [0, -0.1, 0]), add(b, [0, 2.1, 0]), 0.75, 6, [1, 0.5, 0.18], EMIT); spike(add(b, [0.1, -0.05, 0.1]), add(b, [0.1, 1.3, 0.1]), 0.4, 6, [1, 0.92, 0.6], EMIT); glow(add(b, [0, 1, 0]), 6, [1, 0.6, 0.3], 0.7); }));
    hot(`cal.b${i}`, add(b, [0, 0.4, 0]), 1.9, 0);
  }
}
function alaCoesao(W) { // a estátua explodida, parada no instante da ruptura; a pedra é o coração dela
  const F = W.F, K = 1.45, ex = 1.8, yr = rotXZ(0, 0, W.yaw), c0 = F.P(0, 13.4 * K, 0), D = (DY.coe = { F, c0, partes: [], fenda: [], rolo: [], ferr: [] });
  fbox(F, 0, 1, 0, 3.4 * K, 1, 3.4 * K, OLDC, OLD);
  lathe(F.P(0, 2, 0), [[3 * K, 0, 0.05, 0.1, OLDC], [2.7 * K, 2 * K, 0.08, 0.4, OLDC], [2.2 * K, 3.4 * K, 0.12, 0.8, OLDC], [0.01, 3.2 * K, 0, 0, OLDC]], 18, 4.4, ID, OLD); // pés e barra do manto, ainda presos
  const X = (x, y, z) => add(c0, scl(sub(F.P(x * K, y * K, z * K), c0), ex)), A = (x, y, z) => F.P(x * K, y * K, z * K);
  const piece = (x, y, z, s, col = OLDC, mais) => { // cada pedaço é uma peça: volta ao lugar quando a estátua se refaz
    let ra = 0, rb = 0;
    const k = obj(X(x, y, z), () => { const m = ph(); ra = rnd(-0.45, 0.45); rb = rnd(-0.45, 0.45); const r = comp(yr, rotXZ(ra, rb)); if (s) blob(X(x, y, z), scl(s, K), ICO3, col, OLD + m, 0.02, x + y, r); mais?.(m, r, (v) => add(X(x, y, z), r(scl(v, K)))); });
    D.partes.push({ k, d: sub(A(x, y, z), X(x, y, z)), p: X(x, y, z), C: mul4(mR(yr([1, 0, 0]), -ra), mR(yr([0, 0, 1]), -rb)) }); return k;
  };
  const seg = (a, b, r0, r1, manga) => { const k = obj(lerp(X(...a), X(...b), 0.5), () => { const m = OLD + ph(), mm = lerp(X(...a), X(...b), 0.5), md = scl(sub(A(...b), A(...a)), 0.5), pa = sub(mm, md), pb = add(mm, md); /* no tamanho real: montado, um pedaço encosta no outro */ tube([pa, lerp(pa, pb, 0.5), pb], [r0 * K, (r0 + r1) * 0.48 * K, r1 * K], 16, OLDC, m); blob(pa, [r0 * K, r0 * K, r0 * K], ICO2, OLDC, m); blob(pb, [r1 * K, r1 * K, r1 * K], ICO2, OLDC, m); }); D.partes.push({ k, d: sub(lerp(A(...a), A(...b), 0.5), lerp(X(...a), X(...b), 0.5)) }); };
  const FRC = [0.88, 0.84, 0.76], LID = scl(OLDC, 0.8), DKC = [0.22, 0.18, 0.22];
  const mao = (L, d, lado, M) => { // palma e dedos, em coordenadas da peça: d aponta os dedos, lado abre a mão
    blob(L([0, 0, 0]), [0.4 * K, 0.4 * K, 0.4 * K], ICO2, OLDC, M); tube([scl(d, -0.8), scl(d, -0.4), [0, 0, 0]].map(L), [0.34 * K, 0.35 * K, 0.38 * K], 14, OLDC, M); // o punho entra no antebraço
    for (let j = 0; j < 4; j++) { const o = (j - 1.5) * 0.32, b0 = add(scl(lado, o), scl(d, 0.45)), pts = [b0, add(b0, scl(d, 0.6)), add(add(b0, scl(d, 1.05)), [0, -0.15, 0])].map(L); tube(pts, [0.2 * K, 0.18 * K, 0.14 * K], 8, OLDC, M); }
    const t0 = scl(lado, -0.55), tp = [t0, add(t0, add(scl(d, 0.45), scl(lado, -0.25)))].map(L); tube(tp, [0.22 * K, 0.16 * K], 8, OLDC, M);
  };
  piece(0, 18.4, 0, [1.12, 1.25, 1.15], OLDC, (hm, hr, L) => { // cabeça: rosto sereno, olhos fechados, cabelo preso num coque
    const M = OLD + hm, bl = (v, s, c = OLDC) => blob(L(v), scl(s, K), ICO3, c, M, 0, 0, hr);
    bl([0, -0.2, 0.42], [0.95, 1.15, 0.9]); bl([0, -0.95, 0.62], [0.55, 0.38, 0.5]); // rosto e queixo
    for (const sx of [-1, 1]) { bl([sx * 0.38, 0.08, 1.12], [0.27, 0.07, 0.1], LID); bl([sx * 1.08, -0.2, 0.05], [0.16, 0.36, 0.26]); }
    tube([[0, 0.25, 1.2], [0, -0.15, 1.42], [0, -0.32, 1.32]].map(L), [0.09 * K, 0.14 * K, 0.12 * K], 8, OLDC, M); // nariz
    bl([0, -0.6, 1.16], [0.24, 0.07, 0.09], LID); bl([0, -0.6, 1.2], [0.16, 0.02, 0.04], DKC); // boca
    bl([0, 0.2, -0.2], [1.3, 1.42, 1.35], scl(OLDC, 0.86)); panoD((x, y, z) => L([x, y, z]), M, [[1.0, -0.2, 1.0, 1.0, 1.85, 0.02], [0.2, -0.2, 1.33, 1.38, 1.88, 0.03], [-0.8, -0.2, 1.35, 1.35, 1.88, 0.07], [-2.4, -0.3, 1.6, 1.5, 1.8, 0.18]], 9, scl(OLDC, 0.86), 0.2, 0.1, 14); // o véu, que cai em dobras até os ombros
    tube(curvaCR([[-1.3, -1.4, 0.1], [-1.25, -0.3, 0.2], [-0.95, 0.85, 0.48], [0, 1.36, 0.6], [0.95, 0.85, 0.48], [1.25, -0.3, 0.2], [1.3, -1.4, 0.1]].map(L)), Array(37).fill(0.15 * K), 10, scl(OLDC, 0.86), M); // a bainha do véu
  });
  piece(0, 16.6, 0, null, OLDC, (m, r, L) => tube([[0, -0.5, 0], [0, 0.5, 0]].map(L), [0.5 * K, 0.45 * K], 16, OLDC, OLD + m)); // pescoço
  for (const sx of [-1, 1]) piece(sx * 1.5, 13.6, 0, null, OLDC, (m, r, L) => { // tronco rachado ao meio: cada metade é meio tronco liso, fechado pela face da quebra, com metade do manto nas costas
    const b = (x, y, z) => L([x - sx * 1.5, y - 13.6, z]);
    loftW([[0, 11.1, 0], [0, 12.2, 0], [0, 13.4, 0.05], [0, 14.5, 0], [0, 15.4, -0.05], [0, 16.0, -0.05], [0, 16.35, -0.05]].map((p) => b(...p)), [1.45, 1.4, 1.75, 2.0, 2.1, 1.8, 0.95].map((v) => v * K), [1.25, 1.2, 1.4, 1.4, 1.2, 1.0, 0.7].map((v) => v * K), scl(OLDC, 0.94), OLD + m, 16, r([1, 0, 0]), sx > 0 ? -Math.PI / 2 : Math.PI / 2, sx > 0 ? Math.PI / 2 : 1.5 * Math.PI, FRC);
    tube([[-sx * 1.1, 2.0, 0.85], [sx * 0.2, 2.3, 1.05], [sx * 1.2, 2.0, 0.7]].map(L), [0.22 * K, 0.26 * K, 0.22 * K], 10, OLDD, OLD + m); // gola do manto
  });
  piece(0, 9.2, 0, null, OLDC, (m, r, L) => { // cintura: o pano afina até a faixa
    lathe(L([0, -2.0, 0]), [[1.95 * K, 0, 0.02, 0, scl(OLDC, 0.94)], [1.7 * K, 1.8 * K, 0.02, 0, scl(OLDC, 0.94)], [1.6 * K, 3.2 * K, 0.02, 0, scl(OLDC, 0.94)], [1.4 * K, 3.9 * K, 0, 0, scl(OLDC, 0.94)], [0.01, 4.0 * K, 0, 0, scl(OLDC, 0.94)]], 28, 1.3, r, OLD + m);
    ring(L([0, -0.4, 0]), r(UP), 1.72 * K, 0.17 * K, OLDD, OLD + m, 36, 6);
    tube([[0.5, -0.4, 1.6], [0.7, -1.4, 1.95], [0.6, -2.4, 2.1]].map(L), [0.2 * K, 0.17 * K, 0.12 * K], 8, OLDD, OLD + m); // ponta da faixa
  });
  piece(0, 6.2, 0, null, OLDC, (m, r, L) => { // saia do manto: sino com pregas, assenta na barra presa ao pedestal
    lathe(L([0, -2.0, 0]), [[2.8 * K, 0, 0.03, 0.02, OLDC], [2.55 * K, 1.4 * K, 0.03, 0, OLDC], [2.15 * K, 3.2 * K, 0.02, 0, OLDC], [1.95 * K, 4.1 * K, 0.01, 0, OLDC], [0.01, 4.2 * K, 0, 0, OLDC]], 28, 2.2, r, OLD + m);
    for (let j = 0; j < 12; j++) { const a = (j / 12) * TAU + 0.2, c = Math.cos(a), sn = Math.sin(a); tube([[c * 1.95, 2.0, sn * 1.95], [c * 2.3, 0.2, sn * 2.3], [c * 2.75, -1.9, sn * 2.75]].map(L), [0.1 * K, 0.17 * K, 0.22 * K], 8, OLDC, OLD + m); }
  });
  for (const sx of [-1, 1]) piece(sx * 2.9, 15.9, 0, null, OLDC, (m, r, L) => blob(L([-sx * 0.55, -0.25, -0.15]), [0.8 * K, 0.5 * K, 0.95 * K], ICO3, scl(OLDC, 0.86), OLD + m, 0.03, sx, comp(r, rotXZ(0, 0, sx * 0.45)))); // o manto sobre os ombros
  seg([-2.65, 15.1, 0.1], [-3.4, 12.6, 0.3], 0.46, 0.4); seg([-3.4, 12.6, 0.3], [-3.75, 10.0, 0.9], 0.4, 0.34, true); // braço que pende
  piece(-3.8, 9.5, 1.05, null, OLDC, (m, r, L) => mao(L, norm([0.1, -0.95, 0.25]), [0, 0, 1], OLD + m));
  seg([3.4, 15.6, 0.3], [4.8, 15.2, 2.4], 0.5, 0.42); seg([4.8, 15.2, 2.4], [6.2, 14.9, 4.5], 0.42, 0.36, true); // braço estendido para a frente
  piece(6.5, 14.8, 5.2, null, OLDC, (m, r, L) => mao(L, norm([0.5, -0.1, 0.85]), norm([0.85, 0, -0.5]), OLD + m));
  D.halo = obj(c0, () => { for (let j = 0; j < 22; j++) { const d = norm([rnd(-1, 1), rnd(-0.8, 0.8), rnd(-1, 1)]); rockM(add(c0, scl(d, rnd(5, 17))), [rnd(0.25, 0.5), rnd(0.2, 0.4), rnd(0.25, 0.45)], OLDC, OLD + ph()); } });
  D.pedra = obj(c0, () => stoneAt(c0, 3));
  hot('coe.pedra', c0, 1.9, D.pedra, PEDRA(3));
  const saia = X(0, 6.2, 0), braco = X(-3.8, 9.5, 1.05), cab = X(0, 18.4, 0), postes = [];
  for (const [p, r] of [[cab, 2.6], [saia, 3.0], [braco, 1.9], [X(6.5, 14.8, 5.2), 1.6]]) hot('coe.frag', p, r, 0);
  for (const p of [X(-1.5, 13.6, 0), X(1.5, 13.6, 0)]) hot('coe.peito', p, 2.6, 0);
  hot('coe.peito', c0, 2.0, 0);
  for (let j = 0; j < 3; j++) {
    const a = (j * TAU) / 3 + 0.5;
    fbox(F, Math.cos(a) * (W.R - 5), 1.3, Math.sin(a) * (W.R - 5), 0.7, 1.3, 0.7, OLDC, OLD);
    ring(F.P(Math.cos(a) * (W.R - 5), 2.75, Math.sin(a) * (W.R - 5)), UP, 0.55, 0.16, IRON, METAL, 12, 5); // argola
    postes.push(F.P(Math.cos(a) * (W.R - 5), 2.9, Math.sin(a) * (W.R - 5)));
    hot('coe.pilar', F.P(Math.cos(a) * (W.R - 5), 1.4, Math.sin(a) * (W.R - 5)), 1.6, 0);
  }
  // as cinco fendas onde cabe uma corrente (EN.FENDAS): chão–saia, saia–peito, chão–braço, braço–cabeça, cabeça–peito
  [[postes[0], saia], [saia, c0], [postes[1], braco], [braco, cab], [cab, c0]].forEach(([p, q], i) => {
    const L = len(sub(q, p)), mid = lerp(p, q, 0.5);
    D.fenda.push(obj(mid, () => chain((t) => add(lerp(p, q, t), [0, -Math.sin(Math.PI * t) * Math.min(1.6, L * 0.08), 0]), L * 1.02, 0.26, 0.12)));
    hot(`coe.f${i}`, add(mid, [0, -0.8, 0]), 2.1, 0);
  });
  [1.25, 2.05, 3.25, 5.95].forEach((b, i) => { // correntes soltas, enroladas no chão
    const c = F.P(Math.cos(b) * 10.5, 0.28, Math.sin(b) * 10.5);
    D.rolo.push(obj(c, () => chain((t) => add(c, [Math.cos(t * 4 * Math.PI + b) * (0.5 + 1.2 * t), t * 0.12, Math.sin(t * 4 * Math.PI + b) * (0.5 + 1.2 * t)]), 12, 0.26, 0)));
    D.ferr.push(obj(c, () => { for (let j = 0; j < 4; j++) { const p = add(c, [rnd(-1, 1), -0.05, rnd(-1, 1)]), a = rnd(0.5, 0.9) * 8, L = 1 + rnd(0.15, 0.3) * 6, e = rnd(0.5, 0.9); blob(p, [e * 1.3, 0.03, e], ICO1, [0.45, 0.24, 0.15], PLAIN, 0.3, j + i); chain((t) => add(p, [Math.cos(a) * L * (t - 0.5), 0.12, Math.sin(a) * L * (t - 0.5)]), L, 0.26, 0, [0.55, 0.3, 0.17]); } })); // corrente partida e enferrujada
    hot(`coe.c${i}`, add(c, [0, 0.3, 0]), 1.9, D.rolo[i]); hot(`coe.c${i}`, add(c, [0, 0.3, 0]), 1.9, D.ferr[i]);
  });
  rimShelves(W, [Math.PI * 1.2, Math.PI * 1.8]);
}
const LKIND = ['vidro', 'bronze', 'ferro', 'vidro', 'bronze', 'ferro'], KCOL = { bronze: BRONZE, ferro: IRON, vidro: [0.6, 0.84, 0.9] }; // o metal de cada lampião (EN)
function alaLuz(W) { // seis lampiões, um só aceso; dois espelhos guardam luz; com os seis acesos, o feixe abre a porta de luz
  const F = W.F, gz = -(W.R - 6), lit = 1, lamps = [], LC = [1, 0.88, 0.5], D = (DY.luz = { chama: [], vidro: [], esp: [], contas: [[], []] });
  for (const sx of [-1, 1]) fbox(F, sx * 3.4, 5, gz, 0.9, 5, 0.9, OLDC, OLD);
  fbox(F, 0, 10.6, gz, 4.6, 0.7, 1.1, OLDC, OLD);
  D.topo = F.P(0, 9.9, gz);
  D.grade = obj(D.topo, () => { for (let j = 0; j < 9; j++) fbox(F, -2.4 + j * 0.6, 5, gz, 0.07, 4.9, 0.07, [1, 0.93, 0.66], EMIT); });
  D.gradeLuz = obj(F.P(0, 5, gz), () => glow(F.P(0, 5, gz), 10, VERT[4], 0.4));
  hot('luz.porta', F.P(0, 5, gz), 4.2, 0, (S) => !EN.resolvida(S, 4));
  fbox(F, 0, 0.6, gz - 2.6, 1, 0.6, 1, OLDC, OLD);
  const sp = F.P(0, 2.3, gz - 2.6);
  D.pedra = obj(sp, () => stoneAt(sp, 4));
  hot('luz.pedra', sp, 1.8, D.pedra, PEDRA(4));
  for (let j = 0; j < 6; j++) {
    const a = (j / 6) * TAU + 0.3, x = Math.cos(a) * 11, z = Math.sin(a) * 11 + 1, c = F.P(x, 7.4, z), mc = KCOL[LKIND[j]];
    fbox(F, x, 0.35, z, 0.8, 0.35, 0.8, OLDC, OLD);
    fcyl(F, [x, 0.7, z], [x, 6.45, z], 0.28, 8, mc, METAL);
    fbox(F, x, 6.4, z, 0.85, 0.06, 0.85, mc, METAL);
    for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) fcyl(F, [x + dx * 0.78, 6.4, z + dz * 0.78], [x + dx * 0.78, 8.4, z + dz * 0.78], 0.07, 4, mc, METAL);
    spike(F.P(x, 8.4, z), F.P(x, 9.7, z), 1.1, 4, mc, METAL);
    D.chama.push(obj(c, () => { spike(F.P(x, 6.5, z), F.P(x, 8.2, z), 0.5, 6, [1, 0.62, 0.22], EMIT); spike(F.P(x, 6.5, z + 0.12), F.P(x, 7.6, z + 0.12), 0.27, 6, [1, 0.97, 0.75], EMIT); glow(c, 7, LC, 0.65); }));
    D.vidro.push(obj(c, () => box(c, scl(F.X, 0.74), scl(F.U, 0.95), scl(F.Z, 0.74), [0.46, 0.56, 0.7], METAL)));
    hot(`luz.l${j}`, c, 1.7, 0);
    lamps.push(c);
  }
  const mp = [[-7, 3], [3, -10]].map(([x, z]) => F.P(x, 7.4, z)), path = [lamps[lit], ...mp, F.P(0, 5, gz)];
  mp.forEach((m, i) => {
    const n = norm(add(norm(sub(path[i], m)), norm(sub(path[i + 2], m)))), rot = rotXZ(0, 0, Math.atan2(-n[0], n[2])), P2 = (px, py, pz) => add(m, rot([px, py, pz]));
    rbox(P2(0, -7.0, 0), 3.3, 0.4, 1.4, rot, OLDC, OLD);
    rbox(P2(0, 0, 0), 3.5, 6.7, 0.38, rot, BRASS, METAL); // moldura dourada
    const [ka, kb] = i ? ['ferro', 'vidro'] : ['bronze', 'ferro']; // o que a moldura imita (Lei da Semelhança)
    for (const [sx, kk] of [[-1.6, ka], [1.6, kb]]) { blob(P2(sx, 6.95, 0), [0.62, 0.62, 0.62], ICO1, KCOL[kk], METAL); ring(P2(sx, 6.95, 0), rot([0, 0, 1]), 0.66, 0.1, BRASS, METAL, 14, 4); }
    D.esp.push(obj(m, () => {
      for (const sz of [-1, 1]) {
        rbox(P2(0, 0, sz * 0.4), 3.0, 6.1, 0.05, rot, [0.72, 0.9, 1], EMIT); // face do espelho
        const g = comp(rot, rotXZ(0, 0.6));
        rbox(P2(-0.7, 0.8, sz * 0.47), 0.4, 4.6, 0.02, g, [1, 1, 1], EMIT); rbox(P2(0.7, -0.5, sz * 0.47), 0.17, 3.5, 0.02, g, [1, 1, 1], EMIT);
      }
    }));
    for (let b = 0; b < 3; b++) for (const sz of [-1, 1]) { const q = P2(-1.2 + b * 1.2, -6.45, sz * 1.0); D.contas[i].push(obj(q, () => { blob(q, [0.32, 0.32, 0.32], ICO1, [1, 0.95, 0.7], EMIT); glow(q, 1.6, LC, 0.6); })); }
    hot(`luz.m${i}`, m, 3.6, 0);
  });
  const sp2 = add(sp, [0, 2.4, 0]);
  D.feixe = obj(path[0], () => { for (let i = 0; i < 3; i++) cyl(path[i], path[i + 1], 0.32, 6, [1, 0.9, 0.55], EMIT); cyl(path[3], sp2, 0.26, 6, [1, 0.9, 0.55], EMIT); glow(add(sp2, [0, 0, -0.8]), 7, LC, 0.45); glow(add(sp2, [0, 0, -0.8]), 3.5, VERT[4], 0.35); });
  rimShelves(W, [Math.PI * 1.2, Math.PI * 1.8]);
}
function alaEco(W) { // o arquivo redondo: estantes de livros em branco, o púlpito com o último livro que lembra
  const F = W.F, D = (DY.eco = { est: [], luz: [] }), ALVOS = [10, 13, 7];
  for (let j = 0; j < 16; j++) {
    const a = (j / 16) * TAU, lx = Math.cos(a), lz = Math.sin(a);
    if (lz > 0.8) continue;
    const yaw = W.yaw + Math.atan2(lx, -lz), tl = j % 5 === 2 ? rnd(0.08, 0.18) : 0, i = ALVOS.indexOf(j), b = F.P(lx * 12.5, 0, lz * 12.5);
    const fazer = () => bookcase(b, comp(rotXZ(0, 0, yaw), rotXZ(tl, 0)), 4.8, 12, 1.3, 7, 0, true, 0.06);
    if (i < 0) { fazer(); continue; }
    const cc = F.P(lx * 12, 6, lz * 12);
    D.est[i] = obj(cc, fazer); D.luz[i] = obj(cc, () => glow(F.P(lx * 11, 6, lz * 11), 9, VERT[5], 0.5));
    hot(`eco.e${i}`, cc, 3.4, 0);
  }
  lathe(F.P(0, 0, 0), [[1.6, 0, 0, 0, OLDC], [1.3, 0.6, 0, 0, OLDC], [0.7, 1.2, 0, 0, OLDC], [0.6, 3.4, 0, 0, OLDC], [1.1, 3.9, 0, 0, OLDC], [0.01, 4, 0, 0, OLDC]], 14, 1, ID, OLD);
  const lr = comp(rotXZ(0, 0, W.yaw), rotXZ(0.45, 0)), deita = (v) => [v[0], v[2], -v[1]]; // o livro aberto deita no tampo, virado para quem chega
  rbox(F.P(0, 4.2, 0), 1.6, 0.18, 1.1, lr, OLDD, OLD);
  D.livro = obj(F.P(0, 4.5, 0), () => { obook(add(F.P(0, 4.2, 0), lr([0, 0.23, 0])), 1.75, comp(lr, deita), [0.44, 0.26, 0.58], 0, 1.4, [0.8, 0.68, 0.98], EMIT); glow(F.P(0, 5, 0), 6, VERT[5], 0.35); });
  hot('eco.livro', F.P(0, 4.6, 0), 1.9, 0);
  const sp = F.P(0, 7.4, 0);
  D.pedra = obj(sp, () => stoneAt(sp, 5));
  hot('eco.pedra', sp, 1.8, D.pedra, PEDRA(5));
  for (let j = 0; j < 44; j++) { const a = rnd(0, TAU), r = rnd(3, 9.5), p = F.P(Math.cos(a) * r, rnd(3, 15), Math.sin(a) * r); if (nearCam(p, 5)) continue; if (j % 3) fbook(p, rnd(0.7, 1.2), rrot(), pick(BLANK), ph()); else page(p, rnd(0.5, 0.8), rrot(), ph()); }
}
const RN_ALA = [5506, 7420, 7591, 7912, 8742, 9410]; // onde o sorteio original estava ao começar cada ala (o resto do mapa não muda)
[alaPeso, alaImpeto, alaCalor, alaCoesao, alaLuz, alaEco].forEach((f, k) => { const W = WINGS[k]; rsync(RN_ALA[k]); dress(W.isl); stela(W); f(W); });
rsync(16892);
if (OBJS.length > 192) throw new Error('objetos demais: ' + OBJS.length);

// ---------------- fragmentos da biblioteca à deriva ----------------
const semEst = (p, f) => { const v = V.length, i = I.length, o = OB.length; f(); if (Math.hypot(p[0], p[2] + 14.5) < 80 && p[1] > 20 && p[1] < 105) { V.length = v; I.length = i; OB.length = o; } }; // o sorteio segue igual, mas nada atravessa a estátua
for (let j = 0, tries = 0; j < 9 && tries < 2000; tries++) {
  const a = R() * TAU, r = rnd(80, 300), y = rnd(-60, 60), Rr = rnd(5, 9), x = Math.sin(a) * r, z = Math.cos(a) * r;
  if (ISLES.some((H) => Math.hypot(H.x - x, (H.y - y) * 1.5, H.z - z) < H.R + Rr + 22) || !free([x, y, z], Rr + 6)) continue;
  const H = island(x, y, z, Rr, Rr * 0.9, 40 + j * 3.3, pick(ROCKS), 12); dress(H, 0.6, 0.6);
  if (j % 2) bookcase([x, y, z], comp(rotXZ(0, 0, R() * TAU), rotXZ(rnd(0.5, 0.7), 0)), 4, rnd(7, 9), 1.3, 5, 0, false, 0.15);
  else for (const sx of [-1, 1]) { const n = 1 + ((R() * 3) | 0); for (let k = 0; k < n; k++) cyl([x + sx * 2.5, y + k * 2.6, z], [x + sx * 2.5, y + (k + 1) * 2.6 - 0.05, z], 1.1, 12, OLDC, OLD); }
  stack([x + rnd(-2, 2), y, z + rnd(-2, 2)], 4, R() * TAU);
  j++;
}
for (let j = 0, tries = 0; j < 34 && tries < 3000; tries++) { // estantes à deriva, girando devagar, derramando livros
  const a = R() * TAU, r = rnd(55, 320), p = [Math.sin(a) * r, rnd(-90, 110), Math.cos(a) * r];
  if (!free(p, 9)) continue;
  const m = ph();
  semEst(p, () => { bookcase(p, rrot(), rnd(3.2, 4.6), rnd(6, 10), 1.3, 4 + ((R() * 3) | 0), m, false, 0.25);
  for (let s = 0; s < 8; s++) { const q = add(p, [rnd(-6, 6), rnd(-6, 6), rnd(-6, 6)]); if (free(q, 1)) fbook(q, rnd(1.2, 1.9), rrot(), pick(BOOKF), ph()); } });
  j++;
}
for (let j = 0, tries = 0; j < 210 && tries < 20000; tries++) { // livros soltos: menos, maiores e perto das ilhas
  const near = j < 160, a = R() * TAU, r = near ? rnd(30, 150) : rnd(150, 300), p = [Math.sin(a) * r, near ? rnd(-30, 60) : rnd(-80, 100), Math.cos(a) * r];
  if (!free(p, 2)) continue;
  const h = rnd(1.8, 2.8);
  semEst(p, () => { if (R() < 0.45) obook(p, h, rrot(), pick(BOOKF), ph(), rnd(0.6, 1.3)); else fbook(p, h, rrot(), pick(BOOKF), ph()); });
  j++;
}
for (let j = 0, tries = 0; j < 70 && tries < 8000; tries++) {
  const a = R() * TAU, r = rnd(25, 180), p = [Math.sin(a) * r, rnd(-40, 70), Math.cos(a) * r];
  if (!free(p, 1.5)) continue;
  semEst(p, () => page(p, rnd(1.0, 1.5), rrot(), ph())); j++;
}
for (let j = 0, tries = 0; j < 100 && tries < 4000; tries++) {
  const a = R() * TAU, r = rnd(60, 360), p = [Math.sin(a) * r, rnd(-140, 110), Math.cos(a) * r], s = rnd(1, 5);
  if (!free(p, s + 2)) continue;
  rockM(p, [s * 1.2, s * 0.8, s], pick(ROCKS), ROCK + ph()); j++;
}

// ---------------- ao longe: pedaços da cidade dos Nímbrios ----------------
for (let j = 0; j < 12; j++) {
  const a = (j / 12) * TAU + rnd(-0.2, 0.2), r = rnd(520, 820), Rr = rnd(24, 45), x = Math.sin(a) * r, z = Math.cos(a) * r, y = rnd(-150, 190);
  if (Math.hypot(x - STORM[0], z - STORM[2]) < 260) continue;
  dress(island(x, y, z, Rr, Rr * 0.5, 70 + j, pick(ROCKS)), 0.4, 0.4);
  const tc = [0.66, 0.64, 0.74], tilt = rotXZ(rnd(-0.15, 0.15), rnd(-0.15, 0.15), R() * TAU), Q = (px, py, pz) => add([x, y, z], tilt([px * Rr, py, pz * Rr])), cr = Rr * 0.07;
  if (j % 3 === 0) { // colunata de alturas diferentes, com arquitrave onde ainda há duas de pé
    const n = 5 + ((R() * 3) | 0), hs = [], us = [];
    for (let k = 0; k < n; k++) { const u = (k / (n - 1) - 0.5) * 1.2, h = k % 3 === 2 ? rnd(8, 18) : rnd(30, 48); hs.push(h); us.push(u); cyl(Q(u, 0, -0.1), Q(u, h, -0.1), cr, 8, tc, OLD); }
    for (let k = 0; k < n - 1; k++) if (hs[k] > 29 && hs[k + 1] > 29) { const yl = Math.min(hs[k], hs[k + 1]); rbox(Q((us[k] + us[k + 1]) / 2, yl + 1.6, -0.1), (0.6 / (n - 1)) * Rr + cr, 1.6, cr * 1.1, tilt, tc, OLD); }
  } else if (j % 3 === 1) { // arco partido
    for (const u of [-0.35, 0.35]) rbox(Q(u, 18, 0), cr * 1.3, 18, cr * 1.3, tilt, tc, OLD);
    const pts = []; for (let k = 0; k <= 12; k++) { const th = Math.PI * (1 - (k / 12) * 0.72); pts.push(Q(0.35 * Math.cos(th), 36 + 0.35 * Rr * Math.sin(th), 0)); } tube(pts, pts.map(() => cr * 1.2), 6, tc, OLD);
    rockM(Q(0.45, 3, 0.25), [cr * 1.6, cr * 1.1, cr * 1.4], tc, OLD);
  } else { // templo redondo partido: anel de colunas, parte da cornija ainda no lugar
    const cp = [];
    for (let k = 0; k < 8; k++) { const t = (k / 8) * TAU, h = k < 4 ? 34 : rnd(8, 22); cyl(Q(Math.cos(t) * 0.38, 0, Math.sin(t) * 0.38), Q(Math.cos(t) * 0.38, h, Math.sin(t) * 0.38), cr, 8, tc, OLD); if (k < 4) cp.push(Q(Math.cos(t) * 0.38, 35.5, Math.sin(t) * 0.38)); }
    tube(cp, cp.map(() => cr * 1.3), 6, tc, OLD);
  }
}
for (let j = 0; j < 60; j++) { const a = R() * TAU, r = rnd(380, 700), s = rnd(3, 12); rockM([Math.sin(a) * r, rnd(-220, 240), Math.cos(a) * r], [s * 1.3, s * 0.8, s], pick(ROCKS), ROCK); }

// ---------------- a tempestade congelada: o céu que os Nímbrios sorveram ----------------
{
  const C = STORM, SC = [[0.42, 0.42, 0.64], [0.5, 0.46, 0.7], [0.36, 0.36, 0.58]];
  for (let k = 0; k < 52; k++) {
    const side = k % 2 ? 1 : -1, ax = 34 + Math.pow(R(), 0.8) * 260, x = side * ax, f = 1 - ax / 340, y = rnd(-80, 110) * f + side * 14, z = rnd(-70, 70), s = rnd(34, 78) * (0.45 + 0.55 * f);
    blob(add(C, [x, y, z]), [s * 1.25, s * 0.78, s], ICO2, pick(SC), CLOUD, 0.12, k);
  }
  const bolt = (a, b, r0, segs, jit, glowS) => {
    const pts = [a];
    for (let i = 1; i < segs; i++) pts.push(add(lerp(a, b, i / segs), [rnd(-jit, jit), rnd(-jit, jit) * 0.3, rnd(-jit, jit) * 0.4]));
    pts.push(b); tube(pts, pts.map((_, i) => r0 * (1 - (0.6 * i) / segs)), 5, [0.9, 0.95, 1], EMIT, true);
    if (glowS) for (let i = 1; i < segs; i += 2) glow(pts[i], glowS, [0.6, 0.74, 1], 0.32);
    return pts;
  };
  const main = bolt(add(C, [-12, 330, 0]), add(C, [28, -280, 40]), 5.5, 14, 40, 70);
  for (let k = 0; k < 6; k++) { const s = main[2 + k * 2], d = [rnd(-1, 1) * 120, rnd(-130, -40), rnd(-30, 30)]; bolt(s, add(s, d), 2.2, 6, 18, 0); }
  for (let k = 0; k < 5; k++) { const s = add(C, [rnd(-240, 240), rnd(-40, 80), rnd(-50, 50)]); bolt(s, add(s, [rnd(-60, 60), rnd(-120, -60), 0]), 1.6, 5, 14, 30); }
}

// ---------------- o estado dos enigmas vira pose: a cada quadro, cada peça vai suave até onde o estado manda ----------------
const on = (key, v, rate = 2) => sm(key, v ? 1 : 0, rate);
function poser(S, t) {
  const sumir = (k, key, v, rate = 2) => { OBJS[k].vis = on(key, v, rate); };
  const tom = (k, mul, add = 0) => { OBJS[k].k = [mul[0], mul[1], mul[2], add]; };
  { // Peso: a balança pende para o lado mais pesado (iguais: nivelada)
    const D = DY.peso, w = S.peso, F = D.F, dif = w.L - (1 + w.r), th = sm('peso.th', 0.32 * Math.sign(dif), 0.9), Rb = about(D.PV, mR(F.Z, th));
    OBJS[D.trave].M = Rb;
    D.prato.forEach((k, i) => { OBJS[k].M = mT(sub(xf(Rb, D.e0[i]), D.e0[i])); });
    D.ing.forEach((k, i) => sumir(k, `peso.i${i}`, i < w.L && dif >= 0, 1.5)); // virou: o prato alto fica vazio // o Peso sorvido some do lingote (vira anel no outro prato)
    D.aneis.forEach((k, i) => sumir(k, `peso.a${i}`, w.r > i, 3));
    sumir(D.pedra, 'peso.pd', !S.pedras[0]);
    for (const [k, key, v, h] of [[D.col, 'peso.col', w.col, 5], [D.liv, 'peso.liv', w.liv, 4.5]]) { const f = on(key, !v, 0.7); OBJS[k].M = mT([0, f * (h + Math.sin(t * 0.7 + h) * 0.5), 0]); }
  }
  { // Ímpeto: o pêndulo balança conforme o Ímpeto; pedras paradas deslizam para os degraus; as arremessadas somem no vazio
    const D = DY.imp, w = S.impeto, F = D.F, amp = sm('imp.amp', 0.16 * w.p, 0.6);
    OBJS[D.pend].M = about(D.pv, mR(F.X, amp * Math.sin(t * 1.05)));
    sumir(D.rastro, 'imp.ras', w.p > 0); sumir(D.pedra, 'imp.pd', !S.pedras[1]);
    const Mo = about(WINGS[1].top, mR(UP, -0.1 * t)), paradas = w.r.map((v, j) => (v === 0 ? j : -1)).filter((j) => j >= 0);
    D.pedras.forEach(({ k, c }, j) => {
      const s = paradas.indexOf(j), fs = on(`imp.s${j}`, s >= 0, 1.4), ft = on(`imp.t${j}`, w.r[j] < 0, 0.6);
      if (s >= 0) SMV[`imp.slot${j}`] = s;
      const slot = D.degraus[SMV[`imp.slot${j}`] ?? 0], fora = norm(sub(xf(Mo, c), D.oc));
      let M = mLerp(Mo, mul4(mT(sub(slot, c)), about(c, mS3([0.8, 0.8, 0.8]))), fs);
      if (ft > 0.001) M = mul4(mT(add(scl(fora, ft * 70), [0, ft * 30, 0])), M);
      OBJS[k].M = M; OBJS[k].vis = 1 - sstep(0.4, 1, ft);
    });
  }
  { // Calor: cada fôlego tirado apaga um feixe de raios; sem Calor, as grades gelam e quebram
    const D = DY.cal, w = S.calor, frio = on('cal.frio', w.t === 0, 1), gelo = on('cal.gelo', w.g <= 0, 1);
    D.raios.forEach((k, g) => sumir(k, `cal.r${g}`, w.t > g, 2.5));
    OBJS[D.brilho].vis = sm('cal.bri', w.t / 3, 1.5);
    tom(D.nuvem, [1 - 0.3 * frio, 1 - 0.05 * frio, 1 + 0.25 * frio], 0.06 * frio); // fria: azul-gelo
    tom(D.jaula, [1 + 1.0 * gelo, 1 + 1.25 * gelo, 1 + 1.55 * gelo], 0.07 * gelo);
    sumir(D.jaula, 'cal.jau', w.g >= 0, 3); sumir(D.cacos, 'cal.cac', w.g < 0, 3);
    D.brasa.forEach((k, i) => sumir(k, `cal.b${i}`, w.b[i], 3));
    sumir(D.tel, 'cal.tel', w.tel); sumir(D.gelo, 'cal.gel', !w.tel);
    sumir(D.pedra, 'cal.pd', !S.pedras[2]); OBJS[D.pedra].M = mT([0, 3.2 * on('cal.sobe', EN.resolvida(S, 2), 1), 0]);
  }
  { // Coesão: as correntes aparecem nas fendas; com o peito cheio, os pedaços voltam ao lugar e a pedra sai
    const D = DY.coe, w = S.coesao, ok = w.peito >= 2, f = sm('coe.f', ok ? 1 : w.peito * 0.14, 0.5);
    for (const { k } of D.partes) OBJS[k].amp = 1 - f;
    for (const { k, d, p, C } of D.partes) OBJS[k].M = C ? mul4(mT(scl(d, f)), about(p, mLerp(M4I(), C, f))) : mT(scl(d, f)); // segmentos dos braços não giram
    OBJS[D.halo].M = about(D.c0, mS3([1 - 0.85 * f, 1 - 0.85 * f, 1 - 0.85 * f]));
    D.fenda.forEach((k, i) => sumir(k, `coe.f${i}`, w.c.includes(i + 1) && !ok, 3));
    D.rolo.forEach((k, i) => sumir(k, `coe.r${i}`, w.c[i] === 0, 3));
    D.ferr.forEach((k, i) => sumir(k, `coe.x${i}`, w.c[i] < 0, 3));
    const fp = on('coe.sai', ok, 0.8);
    OBJS[D.pedra].M = mT(scl(D.F.Z, 5 * fp)); sumir(D.pedra, 'coe.pd', !S.pedras[3]);
  }
  { // Luz: chama nos acesos, vidro escuro nos apagados; o espelho brilha conforme o que guarda; os seis acesos abrem a grade
    const D = DY.luz, w = S.luz, ok = w.l.every(Boolean), ab = on('luz.ab', ok, 0.8);
    D.chama.forEach((k, i) => sumir(k, `luz.c${i}`, w.l[i], 3)); D.vidro.forEach((k, i) => sumir(k, `luz.v${i}`, !w.l[i], 3));
    D.esp.forEach((k, i) => { const b = sm(`luz.e${i}`, ok ? 0.95 : w.m[i] ? 0.55 + 0.15 * w.m[i] : 0.22, 2); tom(k, [b, b, b]); });
    D.contas.forEach((cs, i) => cs.forEach((k, j) => sumir(k, `luz.k${i}.${j}`, w.m[i] > (j >> 1), 3)));
    OBJS[D.grade].M = about(D.topo, mS3([1, 1 - 0.97 * ab, 1])); sumir(D.gradeLuz, 'luz.gl', !ok, 1);
    sumir(D.feixe, 'luz.fx', ok, 1.2); sumir(D.pedra, 'luz.pd', !S.pedras[4]); OBJS[D.pedra].M = mT([0, 2.4 * ab, 0]);
  }
  { // Eco: o livro lido fica pálido; a estante que recebeu a memória brilha; a pedra aparece
    const D = DY.eco, w = S.eco, b = sm('eco.liv', w.livro ? 1 : 0.32, 1.5);
    tom(D.livro, [b, b, b]);
    D.est.forEach((k, i) => { const g = on(`eco.g${i}`, w.gravado === i, 1); tom(k, [1 + 0.1 * g, 1 - 0.02 * g, 1 + 0.5 * g], 0.22 * g); sumir(D.luz[i], `eco.l${i}`, w.gravado === i, 1); });
    sumir(D.pedra, 'eco.pd', EN.resolvida(S, 5) && !S.pedras[5], 1);
  }
  { // Porta: encaixes acesos; com as seis, o raio acende e some, e as folhas deslizam para dentro dos pilares
    const D = DY.porta, aberta = EN.portaAberta(S), f = on('porta.f', aberta, 0.35);
    D.PPORTA.forEach((k, i) => sumir(k, `porta.p${i}`, S.pedras[i] === 2, 3));
    D.SOCK.forEach((k, i) => tom(k, [1, 1, 1], on(`porta.s${i}`, S.pedras[i] === 2, 3) * 0.6));
    const raio = Math.sin(Math.PI * Math.min(f * 2.2, 1));
    tom(D.RAIO, [1, 1, 1], raio * 1.4); OBJS[D.RAIO].vis = 1 - sstep(0.45, 0.6, f);
    const g = sstep(0.5, 1, f);
    for (const [i, s] of [[0, 1], [3, -1]]) OBJS[D.SOCK[i]].M = OBJS[D.PPORTA[i]].M = mT([s * 0.8 * g, 0, 0]);
    D.FOLHA.forEach((k, i) => { OBJS[k].M = mT([(i ? 1 : -1) * 5.6 * g, g * (0.8 + Math.sin(t * 0.9 + i) * 0.15), 3.2 * g]); }); // Ermas de Peso: flutuam para fora
    sumir(D.ALEM, 'porta.alem', f > 0.6, 0.6);
  }
}

const WORLD_COUNT = I.length;
const FOC = [0, 0, 0, 0, 0]; // tela de um enigma: cilindro que fica visível (centro, raio, meia-altura); raio 0 = mapa inteiro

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
struct U { vp: mat4x4f, ivp: mat4x4f, lvp: mat4x4f, view: mat4x4f, cam: vec4f, sun: vec4f, scr: vec4f, prm: vec4f, foc: vec4f };
@group(0) @binding(0) var<uniform> u: U;
fn hash2(p: vec2f) -> f32 { return fract(sin(dot(p, vec2f(127.1, 311.7))) * 43758.5453); }
fn vnoise(p: vec2f) -> f32 {
  let i = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2f(1, 0)), s.x), mix(hash2(i + vec2f(0, 1)), hash2(i + vec2f(1, 1)), s.x), s.y);
}
fn hash3(p: vec3f) -> f32 { return fract(sin(dot(p, vec3f(127.1, 311.7, 74.7))) * 43758.5453); }
fn vn3(p: vec3f) -> f32 {
  let i = floor(p); let f = fract(p); let s = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(hash3(i), hash3(i + vec3f(1, 0, 0)), s.x), mix(hash3(i + vec3f(0, 1, 0)), hash3(i + vec3f(1, 1, 0)), s.x), s.y);
  let b = mix(mix(hash3(i + vec3f(0, 0, 1)), hash3(i + vec3f(1, 0, 1)), s.x), mix(hash3(i + vec3f(0, 1, 1)), hash3(i + vec3f(1, 1, 1)), s.x), s.y);
  return mix(a, b, s.z);
}
// vazio: violeta-escuro, um pouco mais claro "acima"
fn fogCol(d: vec3f) -> vec3f { return mix(vec3f(0.06, 0.045, 0.13), vec3f(0.1, 0.07, 0.19), smoothstep(-0.5, 0.5, d.y)); }
fn fogF(dist: f32) -> f32 { return 1.0 - exp(-max(dist - 300.0, 0.0) * 0.0012); }
fn fogA(dist: f32, d: vec3f) -> f32 { return fogF(dist); }
`;

const SCENE = COMMON + /* wgsl */ `
@group(0) @binding(1) var shT: texture_depth_2d;
@group(0) @binding(2) var shS: sampler_comparison;
const ORB = vec3f(${ORB.map((v) => v.toFixed(3)).join(', ')});
struct VI { @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) m: f32, @location(4) o: f32 };
// peças dos enigmas: matriz e cor (rgb multiplica, a soma) por objeto; o 0 é o mundo parado
struct OB { m: mat4x4f, k: vec4f, a: vec4f }; // a.x: quanto a peça flutua (0 = parada)
@group(0) @binding(3) var<uniform> obs: array<OB, 192>;
struct VO { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) @interpolate(flat) m: f32 };
struct PN { p: vec3f, n: vec3f };
// fração do material: 0 parado; folhagem balança; metal (correntes) ondula pela posição;
// >0.5 órbita lenta em volta da ala do Ímpeto; o resto flutua como corpo rígido (fase = fração)
fn anim(p: vec3f, n: vec3f, m: f32) -> PN {
  let id = floor(m + 0.001); let w = m - id; let t = u.cam.w;
  if (w < 0.01) { return PN(p, n); }
  if (id == 1.0) { let ph = p.x * 0.3 + p.z * 0.25 + p.y * 0.2; return PN(p + vec3f(sin(t * 1.1 + ph), sin(t * 1.7 + ph * 1.7) * 0.4, cos(t * 0.9 + ph * 1.3)) * w * 0.35, n); }
  if (id == 6.0) { return PN(p + vec3f(sin(t * 0.6 + p.x * 0.05 + p.z * 0.04), sin(t * 0.8 + p.x * 0.04 - p.z * 0.05) * 1.4, cos(t * 0.5 + p.z * 0.05)) * w * 1.6, n); }
  if (w > 0.5) {
    let a = t * 0.1; let c = cos(a); let s = sin(a); let q = p - ORB;
    return PN(ORB + vec3f(q.x * c - q.z * s, q.y + sin(t * 0.7 + w * 40.0) * 0.4, q.x * s + q.z * c), vec3f(n.x * c - n.z * s, n.y, n.x * s + n.z * c));
  }
  return PN(p + vec3f(sin(t * 0.37 + w * 53.0) * 0.45, sin(t * 0.55 + w * 31.0) * 1.0, cos(t * 0.31 + w * 17.0) * 0.45), n);
}
fn place(v: VI) -> PN {
  if (v.o < 0.5) { return PN(v.p, v.n); }
  let M = obs[u32(v.o + 0.5)].m; let n = (M * vec4f(v.n, 0.0)).xyz; let l = length(n);
  return PN((M * vec4f(v.p, 1.0)).xyz, select(v.n, n / max(l, 1e-6), l > 1e-6));
}
@vertex fn vs(v: VI) -> VO {
  var o: VO; let q = place(v); let a = anim(q.p, q.n, v.m); let B = obs[u32(v.o + 0.5)]; let k = B.k; let ap = mix(q.p, a.p, B.a.x);
  o.pos = u.vp * vec4f(ap, 1.0); o.wp = ap; o.n = a.n; o.c = v.c * k.rgb + vec3f(k.a); o.m = v.m; return o;
}
@vertex fn vsShadow(v: VI) -> @builtin(position) vec4f { let q = place(v); return u.lvp * vec4f(mix(q.p, anim(q.p, q.n, v.m).p, obs[u32(v.o + 0.5)].a.x), 1.0); }
fn shadow(wp: vec3f, n: vec3f) -> f32 {
  let lp = u.lvp * vec4f(wp + n * 0.18, 1.0);
  let uv = vec2f(lp.x * 0.5 + 0.5, 0.5 - lp.y * 0.5);
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 || lp.z > 1.0) { return 1.0; }
  let tx = 1.0 / 4096.0; let z = lp.z - 0.0003;
  var s = 0.0;
  for (var x = -1; x <= 1; x++) { for (var y = -1; y <= 1; y++) { s += textureSampleCompareLevel(shT, shS, uv + vec2f(f32(x), f32(y)) * tx, z); } }
  return smoothstep(0.32, 0.68, s / 9.0);
}
// musgo do tempo: quase sempre nas faces de cima, em manchas nas laterais
fn mossAmt(mv: f32, N: vec3f, fw: f32) -> f32 { return smoothstep(0.86 - fw, 0.86 + fw, mv + smoothstep(0.3, 0.75, N.y) * 0.3); }
fn mossCol(wp: vec3f) -> vec3f { return select(vec3f(0.3, 0.5, 0.33), vec3f(0.38, 0.58, 0.36), vnoise(wp.xz * 0.9 + wp.y) > 0.5); }
struct FO { @location(0) c: vec4f, @location(1) n: vec4f };
@fragment fn fs(i: VO) -> FO {
  if (u.foc.w > 0.0) { let q = i.wp - u.foc.xyz; if (length(q.xz) > u.foc.w - 4.0 * hash3(floor(i.wp * 0.4)) || abs(q.y) > u.prm.z) { discard; } } // fora da ilha do enigma: some, em blocos
  let id = floor(i.m + 0.001); let V = normalize(u.cam.xyz - i.wp);
  var N = normalize(i.n);
  if (id == 1.0 && dot(N, V) < 0.0) { N = -N; }
  let fwL = max(fwidth(dot(N, u.sun.xyz)), 0.0005);
  let fwV = max(fwidth(dot(N, V)), 0.0005); let fwP = max(length(fwidth(i.wp)), 0.0001);
  // ruídos de musgo e desgaste calculados aqui (fora dos ramos) para medir a borda com fwidth: borda dura, sem borrão
  let mvA = vnoise(i.wp.xz * 0.5 + vec2f(i.wp.y * 0.3, 0.0)) * 0.6 + vnoise(i.wp.xz * 1.7 + vec2f(0.0, i.wp.y * 0.9)) * 0.4; let fwA = max(fwidth(mvA), 0.0004);
  let mvF = vnoise(i.wp.xz * 0.11) * 0.6 + vnoise(i.wp.xz * 0.45) * 0.4; let fwF = max(fwidth(mvF), 0.0004);
  let pvO = vn3(i.wp * 0.35); let fwO = max(fwidth(pvO), 0.0004);
  var o: FO; o.n = vec4f(N, id);
  if (id == 2.0) { o.c = vec4f(i.c, 1.0); return o; }
  let L = u.sun.xyz; let ndl = dot(N, L);
  let dist = length(u.cam.xyz - i.wp);
  var lit = min(smoothstep(-fwL, fwL, ndl), shadow(i.wp, N));
  let sat = max(i.c.r, max(i.c.g, i.c.b)) - min(i.c.r, min(i.c.g, i.c.b));
  var litC = i.c; var shC = i.c * mix(vec3f(0.36, 0.36, 0.68), vec3f(0.48, 0.4, 0.68), smoothstep(0.2, 0.5, sat));
  var rimC = vec3f(0.62, 0.72, 1.0) * 0.34; var rimT = 0.7; var spec = 0.0;
  if (id == 3.0) { // piso: lajes de tamanhos variados, rachadas, algumas faltando; musgo nas juntas
    let q = i.wp.xz * 0.5; let row = floor(q.y); let hr = hash2(vec2f(row, 7.0)); let tw = 0.8 + hr * 0.8;
    let xq = (q.x + hr * 5.0) / tw; let cell = vec2f(floor(xq), row); let f = vec2f(fract(xq), fract(q.y));
    let fq = fwP * 0.5;
    let ed = min(min(f.x, 1.0 - f.x) * tw, min(f.y, 1.0 - f.y));
    let grout = 1.0 - smoothstep(0.04 - fq, 0.04 + fq, ed);
    let h = hash2(cell + 3.1);
    var tc = i.c * (0.86 + 0.16 * h);
    tc = mix(tc, tc * vec3f(0.9, 0.9, 0.97), step(0.5, hash2(cell + 9.7)));
    let miss = step(hash2(cell + 1.3), 0.05);
    litC = mix(tc, tc * 0.55, grout * (1.0 - smoothstep(50.0, 140.0, dist)));
    litC = mix(litC, vec3f(0.26, 0.22, 0.27), miss);
    let mo = smoothstep(0.74 - fwF, 0.74 + fwF, mvF + miss * 0.3) + grout * step(0.62, mvF);
    litC = mix(litC, mossCol(i.wp), clamp(mo, 0.0, 1.0));
    shC = litC * vec3f(0.42, 0.42, 0.72);
  } else if (id == 4.0) { // rocha das ilhas em faixas
    let side = 1.0 - smoothstep(0.72, 0.9, abs(N.y));
    let ph = i.wp.y * 0.16 + vnoise(i.wp.xz * 0.06) * 1.6;
    let band = step(0.62, fract(ph));
    let ln = 1.0 - smoothstep(0.0, 0.04, abs(fract(ph) - 0.62));
    litC = mix(i.c, i.c * vec3f(0.86, 0.8, 0.88), band * side);
    litC = mix(litC, litC * 0.64, ln * side * 0.8 * (1.0 - smoothstep(80.0, 240.0, dist)));
    shC = litC * vec3f(0.46, 0.42, 0.7);
  } else if (id == 5.0) { // cantaria: blocos grandes, juntas e musgo
    var uv: vec2f;
    if (abs(N.y) > 0.7) { uv = i.wp.xz; } else { let tg = normalize(vec2f(-N.z, N.x)); uv = vec2f(dot(i.wp.xz, tg), i.wp.y); }
    let row = floor(uv.y / 0.9); let bx = (uv.x + row * 0.9) / 1.8;
    let fu = fract(bx); let fv = fract(uv.y / 0.9);
    let mortar = max(1.0 - smoothstep(0.02, 0.05, min(fu, 1.0 - fu)), 1.0 - smoothstep(0.03, 0.08, min(fv, 1.0 - fv)));
    litC = i.c * (0.86 + 0.2 * hash2(vec2f(floor(bx), row)));
    litC = mix(litC, i.c * 0.55, mortar * (1.0 - smoothstep(40.0, 120.0, dist)));
    litC = mix(litC, mossCol(i.wp), mossAmt(mvA, N, fwA));
    shC = litC * vec3f(0.46, 0.44, 0.72);
  } else if (id == 6.0) {
    spec = 1.0; rimC = vec3f(1.0, 0.95, 0.85) * 0.3; rimT = 0.62; shC = i.c * vec3f(0.4, 0.4, 0.64);
  } else if (id == 7.0) { // madeira das estantes: veio vertical
    let tg = normalize(vec2f(-N.z, N.x) + vec2f(0.0001, 0.0));
    let along = dot(i.wp.xz, tg) * 3.0 + i.wp.y * 0.4;
    let gr = step(0.72, vnoise(vec2f(along, i.wp.y * 0.6)));
    litC = i.c * (0.92 + 0.1 * gr);
    shC = litC * vec3f(0.5, 0.44, 0.7);
  } else if (id == 8.0) { // nuvens de tempestade: três tons duros
    let l = dot(N, L);
    litC = mix(i.c * 0.66, i.c, smoothstep(0.35, 0.39, l));
    shC = i.c * 0.36; lit = smoothstep(-0.03, 0.03, l);
    rimC = vec3f(0.7, 0.8, 1.0) * 0.4; rimT = 0.6;
  } else if (id == 9.0) { // pedra antiga: manchas de desgaste em blocos irregulares e musgo
    litC = i.c * mix(1.0, 0.94, smoothstep(0.6 - fwO, 0.6 + fwO, pvO));
    litC = mix(litC, mossCol(i.wp), mossAmt(mvA, N, fwA));
    shC = litC * vec3f(0.44, 0.42, 0.7);
  } else if (id == 1.0) {
    shC = i.c * vec3f(0.5, 0.5, 0.76); rimC = vec3f(0.85, 1.0, 0.8) * 0.25;
  }
  var c = mix(shC, litC, lit);
  if (id != 8.0) { let bo = step(N.y, -0.42) * 0.42; c = mix(c, litC * vec3f(0.5, 0.56, 0.96), bo * (1.0 - lit)); } // luz fria da nebulosa por baixo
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
// nebulosa em degraus de cor com contorno de tinta
fn neb(d: vec3f, off: vec3f, c1: vec3f, c2: vec3f, c3: vec3f, base: vec3f) -> vec3f {
  let m = vn3(d * 1.3 + off);
  let n = vn3(d * 3.1 + off * 2.0) * 0.55 + vn3(d * 7.3) * 0.3 + vn3(d * 16.0 + off) * 0.15;
  let v = n * 0.62 + m * 0.62;
  let fw = max(fwidth(v), 0.002);
  var c = base;
  c = mix(c, c1, smoothstep(0.7 - fw, 0.7 + fw, v));
  c = mix(c, c2, smoothstep(0.8 - fw, 0.8 + fw, v));
  c = mix(c, c3, smoothstep(0.88 - fw, 0.88 + fw, v));
  let edge = 1.0 - smoothstep(fw * 0.6, fw * 2.2, abs(v - 0.7));
  return mix(c, vec3f(0.02, 0.01, 0.05), edge * 0.6);
}
fn sky(d: vec3f) -> vec3f {
  var c = mix(vec3f(0.025, 0.02, 0.07), vec3f(0.05, 0.035, 0.11), smoothstep(-0.6, 0.6, d.y));
  let bn = normalize(vec3f(0.3, 0.85, -0.42)); let bd = dot(d, bn);
  let band = exp(-bd * bd * 10.0) * (0.6 + 0.4 * vn3(d * 6.0));
  c += vec3f(0.07, 0.05, 0.13) * band;
  c = neb(d, vec3f(3.1, 1.7, 5.2), vec3f(0.08, 0.04, 0.13), vec3f(0.15, 0.07, 0.22), vec3f(0.32, 0.16, 0.38), c);
  c = neb(d, vec3f(-7.3, 4.4, 1.9), vec3f(0.05, 0.05, 0.11), vec3f(0.08, 0.1, 0.18), vec3f(0.19, 0.23, 0.33), c);
  // estrelas: pontos duros por face de cubo (sem costura), algumas com cruz de brilho
  let a = abs(d);
  var uv = d.xy / a.z; var fid = 4.0 + sign(d.z);
  if (a.x >= a.y && a.x >= a.z) { uv = d.yz / a.x; fid = sign(d.x); } else if (a.y >= a.z) { uv = d.xz / a.y; fid = 2.0 + sign(d.y); }
  let su = uv * 70.0 + vec2f(fid * 37.0, fid * 11.0);
  let fws = min(length(fwidth(su)), 0.2);
  let cell = floor(su); let h = hash2(cell);
  let q = fract(su) - (vec2f(hash2(cell + 1.7), hash2(cell + 5.3)) * 0.6 + 0.2);
  let big = step(0.982, h);
  let sz = select(0.05 + 0.05 * fract(h * 13.0), 0.12, big > 0.5);
  let tw = 0.65 + 0.35 * sin(u.cam.w * 2.3 + h * 60.0);
  var st = (1.0 - smoothstep(sz - fws, sz + fws, length(q))) * step(0.8 - band * 0.25, h);
  let crs = max((1.0 - smoothstep(0.0, fws * 1.2 + 0.01, abs(q.x))) * (1.0 - smoothstep(0.0, 0.4, abs(q.y))), (1.0 - smoothstep(0.0, fws * 1.2 + 0.01, abs(q.y))) * (1.0 - smoothstep(0.0, 0.4, abs(q.x))));
  st = max(st, crs * big * 0.85) * tw;
  let scol = select(select(vec3f(1.0, 1.0, 0.96), vec3f(1.0, 0.86, 0.62), fract(h * 31.0) > 0.6), vec3f(0.7, 0.86, 1.0), fract(h * 31.0) > 0.85);
  return mix(c, scol, clamp(st, 0.0, 1.0));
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
  let fq = ps.xyz - u.foc.xyz; let fora = u.foc.w > 0.0 && (length(fq.xz) > u.foc.w || abs(fq.y) > u.prm.z);
  o.col = vec4f(col.rgb * select(a, 0.0, fora), 1.0); o.kind = 0.0; return o;
}
@fragment fn fsGlow(i: GO) -> @location(0) vec4f {
  let r = length(i.uv); let g = pow(max(1.0 - r, 0.0), 2.4);
  return vec4f(i.col.rgb * g, 0.0);
}
// partículas: grãos de éter nas seis cores piscando à deriva, e folhas de papel soltas girando
@vertex fn vsMote(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> GO {
  let f = f32(ii);
  let h = vec3f(fract(sin(f * 12.9898) * 43758.5453), fract(sin(f * 78.233) * 12543.123), fract(sin(f * 39.425) * 24634.633));
  let box = vec3f(60.0, 40.0, 60.0); let t = u.cam.w;
  let paper = false;
  var p = h * box + vec3f(sin(t * 0.21 + f * 1.3), sin(t * 0.27 + f) * 0.8, cos(t * 0.19 + f * 0.7)) * 3.0;
  p.y += t * 0.4 * (h.z - 0.5);
  let rel = p - u.cam.xyz + box * 0.5;
  let wpos = u.cam.xyz + rel - box * floor(rel / box) - box * 0.5;
  var c = corner(vi);
  var kind = 0.0; var size = 0.05 + h.z * 0.06;
  var pal = array<vec3f, 6>(vec3f(0.62, 0.62, 1.0), vec3f(0.5, 0.95, 1.0), vec3f(1.0, 0.68, 0.42), vec3f(0.6, 1.0, 0.62), vec3f(1.0, 0.94, 0.62), vec3f(0.9, 0.7, 1.0));
  var col = vec4f(pal[u32(fract(h.y * 17.0) * 5.99)], 0.9 * smoothstep(0.3, 0.8, sin(t * 1.6 + f * 7.0) * 0.5 + 0.5));
  if (paper) { kind = 1.0; size = 0.2 + h.z * 0.16; col = vec4f(0.84, 0.8, 0.72, 1.0); let a = t * 0.6 + f; c = vec2f(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a)); }
  let wp = wpos + (rightV() * c.x + upV() * c.y) * size;
  var o: GO; o.pos = u.vp * vec4f(wp, 1.0); o.uv = corner(vi); o.wp = wp;
  let d = length(wpos - u.cam.xyz);
  col.a *= smoothstep(3.0, 7.0, d) * (1.0 - smoothstep(24.0, 30.0, d));
  o.col = col; o.kind = kind; return o;
}
@fragment fn fsMote(i: GO) -> @location(0) vec4f {
  if (i.col.a < 0.02) { discard; }
  if (i.kind > 0.5) {
    if (abs(i.uv.y) > 0.72) { discard; }
    let k = select(0.8, 1.0, i.uv.x > 0.0);
    return vec4f(i.col.rgb * k * i.col.a, i.col.a);
  }
  let r = length(i.uv); let a = (smoothstep(1.0, 0.85, r) * 0.45 + smoothstep(0.45, 0.35, r) * 0.55) * i.col.a; if (a < 0.01) { discard; }
  return vec4f(mix(i.col.rgb, vec3f(1.0, 1.0, 0.9), step(r, 0.4)) * a, a * 0.4);
}
@vertex fn vsSmoke(@builtin(vertex_index) vi: u32, @location(0) e: vec4f) -> GO {
  var o: GO; o.pos = vec4f(0.0, 0.0, 2.0, 1.0) + u.vp[0] * 0.0; o.uv = vec2f(0.0); o.col = vec4f(0.0); o.kind = 0.0; o.wp = e.xyz; return o;
}
@fragment fn fsSmoke(i: GO) -> @location(0) vec4f { if (i.kind >= 0.0) { discard; } return vec4f(0.0); }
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
const obuf = mkBuf(new Float32Array(OB), GPUBufferUsage.VERTEX);
const vbuf = mkBuf(new Float32Array(V), GPUBufferUsage.VERTEX), ibuf = mkBuf(new Uint32Array(I), GPUBufferUsage.INDEX);
const GLOWF = new Float32Array(GLOW.length + 96 * 8), gbuf = mkBuf(GLOWF, GPUBufferUsage.VERTEX); let NGLOW = GLOW.length / 8;
const OBF = new Float32Array(192 * 24), objbuf = device.createBuffer({ size: OBF.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
const sbuf = mkBuf(new Float32Array(SMOKE), GPUBufferUsage.VERTEX), NSMOKE = SMOKE.length / 4;
const ubuf = device.createBuffer({ size: 336, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });

const VL = [{ arrayStride: 40, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x3' }, { shaderLocation: 3, offset: 36, format: 'float32' }] }];
VL.push({ arrayStride: 4, attributes: [{ shaderLocation: 4, offset: 0, format: 'float32' }] });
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
const ub = { binding: 0, resource: { buffer: ubuf } }, obb = { binding: 3, resource: { buffer: objbuf } };
const bgShadow = device.createBindGroup({ layout: pShadow.getBindGroupLayout(0), entries: [ub, obb] });
const bgScene = device.createBindGroup({ layout: pScene.getBindGroupLayout(0), entries: [ub, { binding: 1, resource: shadowTex.createView() }, { binding: 2, resource: shSampler }, obb] });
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
  const lc = [0, -10, 0], le = add(lc, scl(SUN, 600));
  const lvp = mul4(ortho(-250, 250, -250, 250, 200, 1100), lookAt(le, lc, [0, 1, 0]));
  const U = new Float32Array(84); U.set(FOC.slice(0, 4), 80);
  U.set(vp, 0); U.set(inv4(vp), 16); U.set(lvp, 32); U.set(vw, 48);
  U.set([...view.eye, t], 64); U.set([...SUN, 0], 68); U.set([w, h, 1 / w, 1 / h], 72); U.set([NEAR, FAR, FOC[4], 0], 76);
  device.queue.writeBuffer(ubuf, 0, U);
}
function render(t, doShadow = true) {
  const w = canvas.width, h = canvas.height;
  targets(w, h); frameData(t, w, h); atualizar(t);
  const enc = device.createCommandEncoder();
  let p;
  if (doShadow) {
    p = enc.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadowTex.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } });
    p.setPipeline(pShadow); p.setBindGroup(0, bgShadow); p.setVertexBuffer(0, vbuf); p.setVertexBuffer(1, obuf); p.setIndexBuffer(ibuf, 'uint32'); p.drawIndexed(WORLD_COUNT); p.end();
  }
  p = enc.beginRenderPass({
    colorAttachments: [{ view: RT.col, clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }, { view: RT.nrm, clearValue: [0, 0, 0, -1], loadOp: 'clear', storeOp: 'store' }],
    depthStencilAttachment: { view: RT.dep, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
  });
  p.setPipeline(pScene); p.setBindGroup(0, bgScene); p.setVertexBuffer(0, vbuf); p.setVertexBuffer(1, obuf); p.setIndexBuffer(ibuf, 'uint32'); p.drawIndexed(I.length); p.end();
  const out = RT.aa;
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
  p.setPipeline(pComp); p.setBindGroup(0, RT.bgComp); p.draw(3); p.end();
  p = enc.beginRenderPass({ colorAttachments: [{ view: out, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' } });
  p.setPipeline(pGlow); p.setBindGroup(0, bgGlow); p.setVertexBuffer(0, gbuf); p.draw(6, NGLOW);
  p.setPipeline(pSmoke); p.setBindGroup(0, bgSmoke); p.setVertexBuffer(0, sbuf); p.draw(6, NSMOKE);
  p.setPipeline(pMote); p.setBindGroup(0, bgMote); p.draw(6, 700); p.end();
  p = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' }] });
  p.setPipeline(pAA); p.setBindGroup(0, RT.bgAA); p.draw(3); p.end();
  device.queue.submit([enc.finish()]);
}


const orbitView = (i, N) => setView(orbitPose(i, N));

// ---------------- enigmas: de onde vem o estado ----------------
// Dentro do tabletop (iframe): o estado chega por postMessage e os cliques sobem para o tabletop, que os manda ao servidor.
// Sozinho: o estado fica neste navegador. Na captura: ?estado=inicio|resolvido|aberta.
const CINE = Q.has('cine');
const MESA = ['https://daggerheart.arosa.net.br', 'http://localhost:3000'];
const NA_MESA = !CAPTURE && !CINE && window.parent !== window, SOLO = !CAPTURE && !CINE && !NA_MESA, JOGO = !CAPTURE && !CINE;
const MARCAS = JOGO || Q.has('marcas');
let EST = EN.novo(), MESTRE = SOLO, HL = 0, HOVER = null, ORIG = null, VISTO = null, FK = -1, ALA_H = -1; // FK: enigma aberto na tela (-1 = mapa)
const FM = [], EV = [], PISCA = [];
if (CAPTURE) { const e = Q.get('estado'); if (e === 'resolvido' || e === 'aberta') for (let k = 0; k < 6; k++) EN.mestre(EST, 'resolver', k); if (e === 'aberta') EN.mestre(EST, 'resolver', 6); }
if (SOLO) try { const j = JSON.parse(localStorage.getItem('biblioteca-enigmas')); if (j?.v === 2) EST = j; } catch { /* estado novo */ }
const guardar = () => { if (SOLO) try { localStorage.setItem('biblioteca-enigmas', JSON.stringify(EST)); } catch { /* sem espaço */ } };

const ALA_DE = (id) => ['peso', 'imp', 'cal', 'coe', 'luz', 'eco', 'porta'].indexOf(id.split('.')[0]);
const centro = (h) => xf(FM[h.o], h.p);
function util(h) { // vale clicar (e marcar) este ponto agora?
  if (!(EV[h.o] > 0.5) || (h.on && !h.on(EST))) return false;
  const k = ALA_DE(h.id);
  if (k === 6) return EST.pedras[+h.id.slice(-1)] === 1;
  if (EST.pedras[k] || EST.trava[k]) return false;
  if (UK !== EST || UN !== EST.n) { UK = EST; UN = EST.n; UOK.clear(); }
  if (!UOK.has(h.id)) UOK.set(h.id, EN.dica(EST, h.id).ok); // só marca o que dá para fazer agora
  return UOK.get(h.id);
}
let UK = null, UN = -1; const UOK = new Map();
let tAnt = null;
function atualizar(t) {
  SMDT = CAPTURE || tAnt === null ? 100 : clamp(t - tAnt, 0, 1); tAnt = t; // aba escondida: alcança o estado ao voltar
  try { poser(EST, t); } catch (e) { console.error(e); EST = EN.novo(); }
  for (let k = 0; k < OBJS.length; k++) {
    const o = OBJS[k];
    let m = k ? mul4(o.M, about(o.pv, mS3([o.vis, o.vis, o.vis]))) : M4I(), ev = k ? o.vis : 1;
    if (o.pai) { m = mul4(FM[o.pai], m); ev *= EV[o.pai]; }
    FM[k] = m; EV[k] = ev;
    OBF.set(m, k * 24); OBF.set(o.k, k * 24 + 16); OBF[k * 24 + 20] = o.amp ?? 1; if (k && k === HL) OBF[k * 24 + 19] += 0.18;
  }
  device.queue.writeBuffer(objbuf, 0, OBF, 0, OBJS.length * 24);
  GLOWF.set(GLOW);
  for (let i = 0; i < GOB.length; i++) {
    const k = GOB[i]; if (!k) continue;
    const p = xf(FM[k], [GLOW[i * 8], GLOW[i * 8 + 1], GLOW[i * 8 + 2]]);
    GLOWF[i * 8] = p[0]; GLOWF[i * 8 + 1] = p[1]; GLOWF[i * 8 + 2] = p[2]; GLOWF[i * 8 + 3] = GLOW[i * 8 + 3] * EV[k];
  }
  let n = GLOW.length / 8;
  const luz = (q, sz, col, a) => { if (n < GLOWF.length / 8) GLOWF.set([q[0], q[1], q[2], sz, col[0], col[1], col[2], a], 8 * n++); };
  if (MARCAS && FK < 0) for (let k = 0; k < 7; k++) { // no mapa: um farol sobre cada enigma ainda por fazer, só de perto
    const { c, r } = focos()[k], d = len(sub(c, view.eye)) - (k === 6 ? 0 : 0), ph = HOT.find((h) => h.id.endsWith('.pedra') && ALA_DE(h.id) === k);
    if (d > r + 120 || (k < 6 ? EST.pedras[k] === 2 : !EST.pedras.includes(1))) continue;
    const pu = 0.5 + 0.5 * Math.sin(t * 2.2 + k), col = k < 6 ? lerp(VERT[k], [1, 1, 1], 0.3) : [1, 0.9, 0.6];
    luz(ph ? add(centro(ph), [0, 2.2, 0]) : [0, 11.2, 4], (ALA_H === k ? 8 : 5) + 2 * pu, col, ALA_H === k ? 1.5 : 0.8 + 0.5 * pu);
  }
  if (MARCAS && FK >= 0) { // na tela do enigma: marcas pulsando nos pontos clicáveis
    const vistos = new Set();
    for (const h of HOT) {
      if (ALA_DE(h.id) !== FK || !util(h)) continue;
      const c = centro(h), key = h.id + Math.round(c[0] / 6) + ',' + Math.round(c[2] / 6);
      if (vistos.has(key)) continue;
      vistos.add(key);
      const q = add(c, scl(norm(sub(view.eye, c)), h.r * 0.85)), hv = HOVER === h, pu = 0.5 + 0.5 * Math.sin(t * 2.6 + c[0] * 0.7), k = ALA_DE(h.id);
      const col = lerp(VERT[k === 6 ? +h.id.slice(-1) : k], [1, 1, 1], 0.35);
      luz(q, hv ? 3 : 1.6 + 0.6 * pu, col, hv ? 1.4 : 0.55 + 0.45 * pu);
    }
  }
  for (const f of PISCA) { const a = 1 - (t - f.t) / 0.8; if (a > 0 && a <= 1) luz(f.p, f.ok ? 2.5 + 3 * (1 - a) : 3.5, f.ok ? [1, 0.97, 0.85] : [1, 0.22, 0.18], 1.6 * a); } // clique: lampejo claro (feito) ou vermelho (não dá)
  NGLOW = n; device.queue.writeBuffer(gbuf, 0, GLOWF, 0, n * 8);
}
function raio(cx, cy) {
  const r = canvas.getBoundingClientRect(), x = ((cx - r.left) / r.width) * 2 - 1, y = 1 - ((cy - r.top) / r.height) * 2;
  const iv = inv4(mul4(perspective((view.fov * Math.PI) / 180, r.width / r.height, NEAR, FAR), lookAt(view.eye, view.target, [0, 1, 0])));
  const un = (z) => { const v = [iv[0] * x + iv[4] * y + iv[8] * z + iv[12], iv[1] * x + iv[5] * y + iv[9] * z + iv[13], iv[2] * x + iv[6] * y + iv[10] * z + iv[14]], w = iv[3] * x + iv[7] * y + iv[11] * z + iv[15]; return scl(v, 1 / w); };
  const o = un(0);
  return { o, d: norm(sub(un(0.5), o)) };
}
function mirar(cx, cy) { // na tela do enigma: o ponto clicável sob o cursor
  const { o, d } = raio(cx, cy);
  let best = null, bs = Infinity;
  for (const h of HOT) {
    if (ALA_DE(h.id) !== FK || !util(h)) continue;
    const oc = sub(centro(h), o), tc = dot(oc, d);
    if (tc < 0 || tc > 420 || dot(oc, oc) - tc * tc > h.r * h.r) continue;
    const s = tc - (h.on ? 1000 : 0);
    if (s < bs) { bs = s; best = h; }
  }
  return best;
}
function mirarAla(cx, cy) { // no mapa: o enigma sob o cursor, se estiver perto
  const { o, d } = raio(cx, cy);
  let best = -1, bs = Infinity;
  focos().forEach(({ c, r }, k) => {
    const oc = sub(c, o), tc = dot(oc, d), rr = k === 6 ? 16 : r * 0.8;
    if (len(oc) > r + 140 || tc < 0 || dot(oc, oc) - tc * tc > rr * rr) return;
    if (tc < bs) { bs = tc; best = k; }
  });
  return best;
}
let FOCOS = null;
function focos() { // cada enigma é a sua ilha inteira (o Ímpeto inclui o pêndulo sobre o abismo; a porta, a ilha central)
  return (FOCOS ??= [...WINGS.map((W, k) => {
    const imp = k === 1, c = imp ? W.F.P(0, 0, -14) : [W.x, W.h, W.z];
    return { c, r: W.R + (imp ? 14 : 4), d: W.R * (k === 5 ? 1.75 : imp ? 2.5 : k === 3 ? 2.4 : 2.1), h: W.R * (k === 5 ? 1.45 : 0.95), alvo: imp ? W.F.P(0, 8, -18) : add(W.top, [0, k === 3 ? 9 : 1, 0]),
      yaw: k === 0 ? Math.atan2(W.F.Z[0], W.F.Z[2]) : 0 };
  }), { c: [0, 0, 0], r: CR + 4, d: 66, h: 30, alvo: [0, 18, 0], yaw: 0 }]);
}
const poseFoco = (k, yaw) => { const { d, h, alvo } = focos()[k]; return { eye: add(alvo, [Math.sin(yaw) * d, h, Math.cos(yaw) * d]), target: [...alvo], fov: 50 }; };
const yawDe = (k) => (k === 0 || k === 6 ? focos()[k].yaw : Math.atan2(VISTAS[k].eye[0] - focos()[k].alvo[0], VISTAS[k].eye[2] - focos()[k].alvo[2])); // cada enigma abre sempre do mesmo lado

// ---------------- painel (só ícones) ----------------
const $ = (id) => document.getElementById(id);
const VISTAS = [PRESETS[3], { eye: WP(1, 40, 18, -46), target: WP(1, 2, 0, -30), fov: 58 }, PRESETS[5],
  { eye: WP(3, -16, 13, 26), target: WP(3, 0, 12, 0), fov: 62 }, { eye: WP(4, 2, 16, 26), target: WP(4, 0, 4, -6), fov: 62 }, PRESETS[4],
  { eye: [0, 12, 34], target: [0, 11, 0], fov: 55 }];
const NOME_ALA = [...EN.NOMES, 'Porta'];
const css = (c) => `rgb(${c.map((v) => Math.round(Math.min(1, v) * 255)).join(',')})`;
function botao(txt, nome, fn) { const b = document.createElement('button'); b.textContent = txt; b.setAttribute('aria-label', nome); b.onclick = fn; return b; }
function painel() {
  const el = $('enig'); if (!el) return;
  const np = EST.pedras.filter((p) => p === 2).length, f = $('enig-folego');
  f.classList.toggle('vazio', !EST.folego); f.disabled = !EST.folego;
  f.style.setProperty('--c', EST.folego ? css(VERT[EST.folego.a]) : '#ffffff40');
  const al = $('enig-alas'); al.replaceChildren();
  for (let k = 0; k < 7; k++) {
    const col = document.createElement('div'), hx = botao('', NOME_ALA[k], () => abrir(k));
    hx.className = 'hex ' + (EST.trava[k] ? 'trava' : k === 6 ? (np === 6 ? 'porta' : np ? 'livre' : 'presa') : ['', 'grupo', 'porta'][EST.pedras[k]] || (EN.resolvida(EST, k) ? 'livre' : 'presa')) + (FK === k ? ' aqui' : '');
    hx.style.setProperty('--c', k < 6 ? css(VERT[k]) : '#ffe08a');
    if (k === 6) hx.style.setProperty('--p', np / 6);
    col.append(hx);
    if (MESTRE) col.append(botao('↺', `Reiniciar: ${NOME_ALA[k]}`, () => mestreAcao('reiniciar', k)), botao('✓', k === 6 ? 'Colocar as seis pedras na porta' : `Liberar a pedra: ${NOME_ALA[k]}`, () => mestreAcao('resolver', k)), botao(EST.trava[k] ? '🔒' : '🔓', `${EST.trava[k] ? 'Liberar' : 'Selar'}: ${NOME_ALA[k]}`, () => mestreAcao('travar', k)));
    if (MESTRE && EST.trava[k]) col.lastChild.className = 'selada';
    al.append(col);
  }
}
function mudou() { VISTO = EST.n; painel(); }
function piscar(p, ok) { if (p) PISCA.push({ p, ok, t: performance.now() / 1000 }); while (PISCA.length > 8) PISCA.shift(); }
function acionar(id, p) {
  const d = EN.dica(EST, id);
  piscar(p, d.ok);
  if (!d.ok) return;
  if (NA_MESA) { if (ORIG) parent.postMessage({ t: 'enigma', acao: 'clicar', alvo: id }, ORIG); return; }
  EN.agir(EST, id, 'O grupo'); guardar(); mudou();
}
function mestreAcao(acao, k) {
  if (NA_MESA) { if (ORIG) parent.postMessage({ t: 'enigma', acao: 'mestre', m: acao, ala: k }, ORIG); return; }
  EN.mestre(EST, acao, k); guardar(); mudou();
}
let abrir = () => {};

// ---------------- monstros do tabletop: Three.js num canvas por cima do WebGPU, com a mesma câmera ----------------
// Peça com lugar escolhido (p3) fica onde o mestre clicou; personagens e peças sem miniatura viram peões da cor da peça.
// Monstro sem lugar fica na arena da sua ala (vários se espalham em arco). Cada peça some quando outra ala está aberta.
// ponytail: sem oclusão pelo cenário (é outro canvas); as arenas são abertas, então quase não aparece.
const MONSTRO_ALA = { lastro: 0, corrupio: 1, 'tempestade-engaiolada': 2, remendada: 3, 'sem-lume': 4, 'bibliotecario-eco': 5 };
const MONSTRO_ALT = { lastro: 8, corrupio: 6, 'tempestade-engaiolada': 8.5, remendada: 8.5, 'sem-lume': 9, 'bibliotecario-eco': 9 }; // altura no mapa: maiores que gente, menores que a estátua (15)
const PEAO = 4.2; // altura do peão: gente
const temLugar = (p) => Array.isArray(p.p3) && p.p3.length === 3 && p.p3.every(Number.isFinite);
const TOKEN = 9; // lado do token quadrado: do tamanho de um monstro, para a imagem aparecer de longe
const eToken = (p) => p.token === true;
const alturaDe = (p) => (eToken(p) ? TOKEN + 0.8 : Object.hasOwn(MONSTRO_ALT, p.modelo) ? MONSTRO_ALT[p.modelo] : PEAO);
let MON = null, MON_P = null, COLOCAR = null, MIRA = null; // COLOCAR: nome da peça que o mestre está pondo; MIRA: ponto do chão sob o cursor
function monstros(lista) {
  const pecas = lista.filter((p) => p && typeof p.id === 'string' && (temLugar(p) || Object.hasOwn(MONSTRO_ALA, p.modelo))).slice(0, 60);
  if (!pecas.length && !MON && COLOCAR === null) return;
  (MON_P ??= criarMonstros()).then((m) => { MON = m; m.pecas(pecas); }).catch((e) => console.error('monstros', e));
}
// O chão onde se pode pôr uma peça: o topo de cada ala e a ilha central (discos planos).
// ponytail: discos em vez do relevo de verdade (degraus da praça, pedras): basta para pôr peças; raio nos triângulos se precisar de precisão.
function chao(cx, cy) {
  const { o, d } = raio(cx, cy);
  let best = null, bt = Infinity;
  for (const [c, r, k] of [...WINGS.map((W) => [W.top, W.R * 0.92, W.k]), [[0, 0, 0], CR * 0.92, 6]]) {
    if (Math.abs(d[1]) < 1e-4) continue;
    const t = (c[1] - o[1]) / d[1];
    if (t <= 0 || t >= bt) continue;
    const q = add(o, scl(d, t));
    if (Math.hypot(q[0] - c[0], q[2] - c[2]) <= r) { bt = t; best = { p: q.map((v) => Math.round(v * 100) / 100), ala: k }; }
  }
  return best;
}
const alaDe = (p) => { for (const W of WINGS) if (Math.hypot(p[0] - W.x, p[2] - W.z) <= W.R * 1.2) return W.k; return 6; };
async function criarMonstros() {
  const T = await import('three'); // import map em index.html (jsDelivr, a mesma versão da home)
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const cv = document.createElement('canvas');
  cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1';
  canvas.after(cv);
  const gl = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true });
  gl.setClearColor(0, 0); gl.outputColorSpace = T.SRGBColorSpace;
  const cena = new T.Scene(), cam = new T.PerspectiveCamera(60, 1, NEAR, FAR);
  cena.add(new T.HemisphereLight(0xf0e8ff, 0x3a3058, 3.4));
  const sol = new T.DirectionalLight(0xfff0d8, 3.0); sol.position.set(-0.5, 1, 0.6); cena.add(sol);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), base = {};
  const modelo = (k) => (base[k] ??= loader.loadAsync(`../../modelos/monstros/${k}.glb`).then((g) => {
    const o = g.scene, b = new T.Box3().setFromObject(o), sz = b.getSize(new T.Vector3()), c = b.getCenter(new T.Vector3());
    o.position.set(-c.x, -b.min.y, -c.z);
    const raiz = new T.Group(); raiz.add(o); raiz.scale.setScalar(MONSTRO_ALT[k] / sz.y); return raiz;
  }));
  const vivos = new Map(); // id -> { g, ala, p, rotulo, chave }
  const peao = (cor) => { // base, corpo e cabeça na cor da peça
    const g = new T.Group(), m = new T.MeshStandardMaterial({ color: cor, roughness: 0.55, metalness: 0.1 });
    const base = new T.Mesh(new T.CylinderGeometry(1.5, 1.7, 0.45, 28), new T.MeshStandardMaterial({ color: 0x2a2236, roughness: 0.7 }));
    const corpo = new T.Mesh(new T.CylinderGeometry(0.55, 1.15, 2.6, 24), m), cab = new T.Mesh(new T.SphereGeometry(0.75, 24, 16), m);
    base.position.y = 0.22; corpo.position.y = 0.45 + 1.3; cab.position.y = 0.45 + 2.6 + 0.6;
    g.add(base, corpo, cab); return g;
  };
  const token = (p) => { // placa quadrada e grossa com a imagem (ou emoji/inicial), borda na cor da peça; gira para encarar a câmera
    const g = new T.Group(), S = 512, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), cor = /^#[0-9a-f]{6}$/i.test(p.cor) ? p.cor : '#6a4c93', tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
    const B = 22; // borda
    const pintar = (im) => {
      x.fillStyle = cor; x.fillRect(0, 0, S, S); x.fillStyle = '#1c1630'; x.fillRect(B, B, S - 2 * B, S - 2 * B);
      if (im) { const k = Math.max((S - 2 * B) / im.width, (S - 2 * B) / im.height); x.save(); x.beginPath(); x.rect(B, B, S - 2 * B, S - 2 * B); x.clip(); x.drawImage(im, (S - im.width * k) / 2, (S - im.height * k) / 2, im.width * k, im.height * k); x.restore(); }
      else { x.fillStyle = cor; x.globalAlpha = 0.35; x.fillRect(B, B, S - 2 * B, S - 2 * B); x.globalAlpha = 1; x.fillStyle = '#f3e6d6'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '240px Georgia, serif'; x.fillText(String(p.emoji || (p.nome || '?')[0] || '?').slice(0, 8), S / 2, S / 2 + 12); }
      tex.needsUpdate = true;
    };
    pintar(null);
    if (p.imagem instanceof Blob && p.imagem.type.startsWith('image/') && p.imagem.size < 16e6) createImageBitmap(p.imagem).then(pintar).catch(() => {});
    const face = new T.MeshBasicMaterial({ map: tex }), lado = new T.MeshStandardMaterial({ color: cor, roughness: 0.5 });
    const placa = new T.Mesh(new T.BoxGeometry(TOKEN, TOKEN, 0.6), [lado, lado, lado, lado, face, face]); placa.position.y = 0.8 + TOKEN / 2;
    const base = new T.Mesh(new T.BoxGeometry(TOKEN * 0.7, 0.8, 2.4), new T.MeshStandardMaterial({ color: 0x2a2236, roughness: 0.7 })); base.position.y = 0.4;
    g.add(placa, base); g.userData.encara = true; return g;
  };
  const mira = new T.Mesh(new T.RingGeometry(1.6, 2.2, 40), new T.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85, side: T.DoubleSide, depthTest: false }));
  mira.rotation.x = -Math.PI / 2; mira.visible = false; cena.add(mira);
  const rotulos = document.createElement('div'); rotulos.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:1;font:13px Georgia,serif;color:#f3e6d6;text-shadow:0 1px 3px #000';
  document.body.append(rotulos);
  const lugar = (k, i, n) => { // em frente ao centro da ala, virado para a câmera do enigma
    const W = WINGS[k], v = VISTAS[k].eye, d = norm([v[0] - W.top[0], 0, v[2] - W.top[2]]), lado = [-d[2], 0, d[0]];
    const c = add(W.top, scl(d, W.R * (k === 1 ? 0.25 : 0.45))), o = (i - (n - 1) / 2) * 7;
    return { pos: add(add(c, scl(lado, o)), scl(d, -Math.abs(o) * 0.35)), yaw: Math.atan2(d[0], d[2]) };
  };
  return {
    pecas(lista) {
      const porAla = {}, chave = (p) => (eToken(p) ? `token:${p.img}:${p.cor}:${p.emoji}:${p.nome}` : Object.hasOwn(MONSTRO_ALT, p.modelo) ? p.modelo : `peao:${p.cor}`);
      for (const p of lista) if (!temLugar(p)) (porAla[MONSTRO_ALA[p.modelo]] ??= []).push(p);
      for (const [id, v] of vivos) if (!lista.some((p) => p.id === id && chave(p) === v.chave)) { cena.remove(v.g); v.rotulo.remove(); vivos.delete(id); }
      const pos = (p) => { // [posição, giro, ala, índice para escalonar o rótulo]
        if (temLugar(p)) { const k = alaDe(p.p3), c = k < 6 ? WINGS[k].top : [0, 0, 0]; return [p.p3, Math.atan2(c[0] - p.p3[0], c[2] - p.p3[2]) + Math.PI, k, 0]; }
        const k = MONSTRO_ALA[p.modelo], ps = porAla[k], i = ps.indexOf(p), l = lugar(k, i, ps.length);
        return [l.pos, l.yaw, k, i];
      };
      for (const p of lista) {
        let v = vivos.get(p.id);
        const [xyz, yaw, ala, i] = pos(p);
        if (!v) {
          v = { g: new T.Group(), p, chave: chave(p), rotulo: document.createElement('div') };
          v.rotulo.style.cssText = 'position:absolute;transform:translate(-50%,-100%);white-space:nowrap;padding:2px 7px;border-radius:8px;background:#120e22b3;border:1px solid #ffe08a40';
          rotulos.append(v.rotulo); cena.add(v.g); vivos.set(p.id, v);
          if (eToken(p)) v.g.add(token(p));
          else if (Object.hasOwn(MONSTRO_ALT, p.modelo)) modelo(p.modelo).then((m) => v.g.add(m.clone()));
          else v.g.add(peao(/^#[0-9a-f]{6}$/i.test(p.cor) ? p.cor : '#6a4c93'));
        }
        v.p = p; v.i = i; v.ala = ala;
        v.g.position.set(...xyz); v.g.rotation.set(0, yaw, 0);
        const caido = p.pvMax > 0 && p.pv >= p.pvMax; // todos os PV marcados: tomba
        if (caido && !eToken(p)) v.g.rotation.z = Math.PI / 2 - 0.12; // tomba de lado (o token só fica apagado)
        v.g.traverse((o) => { for (const mt of [o.material].flat()) if (mt) { mt.transparent = p.oculto || caido; mt.opacity = p.oculto ? 0.45 : caido ? 0.7 : 1; } });
        v.rotulo.textContent = [p.nome, p.pvMax > 0 ? `PV ${p.pv}/${p.pvMax}` : ''].filter(Boolean).join(' · ');
      }
    },
    desenhar() {
      mira.visible = COLOCAR !== null && !!MIRA;
      if (mira.visible) mira.position.set(MIRA[0], MIRA[1] + 0.15, MIRA[2]);
      if (!vivos.size && !mira.visible) { cv.style.display = rotulos.style.display = 'none'; return; }
      cv.style.display = rotulos.style.display = '';
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (cv.width !== Math.round(w * Math.min(devicePixelRatio, 1.5))) { gl.setPixelRatio(Math.min(devicePixelRatio, 1.5)); gl.setSize(w, h, false); }
      cam.fov = view.fov; cam.aspect = w / h; cam.position.set(...view.eye); cam.lookAt(...view.target); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      for (const v of vivos.values()) {
        v.g.visible = FK < 0 || FK === v.ala;
        if (v.g.children[0]?.userData.encara) v.g.rotation.y = Math.atan2(view.eye[0] - v.g.position.x, view.eye[2] - v.g.position.z); // token sempre de frente
        const q = new T.Vector3(...v.g.position.toArray()).add(new T.Vector3(0, alturaDe(v.p) * (v.g.rotation.z ? 0.35 : 1) + 1 + (v.i % 2) * 2.2, 0)).project(cam);
        const ok = v.g.visible && v.rotulo.textContent && q.z < 1 && len(sub(view.eye, v.g.position.toArray())) < 260;
        v.rotulo.style.display = ok ? '' : 'none';
        if (ok) { v.rotulo.style.left = `${(q.x + 1) * 50}%`; v.rotulo.style.top = `${(1 - q.y) * 50}%`; }
      }
      gl.render(cena, cam);
    },
    mover(id, xyz) { const v = vivos.get(id); if (v) v.g.position.set(...xyz); }, // arrastando: a peça segue o cursor antes do servidor confirmar
    pick(cx, cy) { // o monstro sob o cursor (id da peça) ou null
      if (!vivos.size) return null;
      const r = canvas.getBoundingClientRect(), rc = new T.Raycaster();
      rc.setFromCamera(new T.Vector2(((cx - r.left) / r.width) * 2 - 1, 1 - ((cy - r.top) / r.height) * 2), cam);
      const hit = rc.intersectObjects([...vivos.values()].filter((v) => v.g.visible).map((v) => v.g), true)[0];
      if (!hit) return null;
      for (const [id, v] of vivos) { let o = hit.object; while (o) { if (o === v.g) return id; o = o.parent; } }
      return null;
    },
  };
}

// ---------------- captura (prints + órbita 360) ----------------
if (CAPTURE) {
  const W = +(Q.get('w') || 1600), H = +(Q.get('h') || 900);
  canvas.width = W; canvas.height = H; canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  for (const id of ['hud', 'enig']) if ($(id)) $(id).style.display = 'none';
  await device.queue.onSubmittedWorkDone();
  const qv = Q.get('vistas'), EST_V = [{ eye: [0, 62, 120], target: [0, 58, -14], fov: 55 }, { eye: [85, 72, 62], target: [0, 58, -14], fov: 55 }, { eye: [120, 55, -20], target: [0, 55, -14], fov: 55 }, { eye: [-70, 40, 60], target: [0, 50, -10], fov: 55 }, { eye: [14, 102, 24], target: [2.5, 98, -13], fov: 50 }, { eye: [0, 52, 30], target: [0, 58, 2], fov: 55 }];
  const vistas = qv === 'enigmas' || qv === 'foco' ? VISTAS : qv === 'estatua' ? EST_V : PRESETS;
  if (qv === 'foco') render(0); // posiciona as peças antes de medir cada enigma
  if (CAPTURE === 'shots') for (let k = 0; k < vistas.length; k++) { if (qv === 'foco') { FK = k; const { c, r } = focos()[k]; FOC.splice(0, 5, ...c, r, 90); setView(poseFoco(k, yawDe(k) + (+Q.get('giro') || 0))); } else setView(vistas[k]); render(10 + k * 2.5); await post(`shot_${k + 1}.png`, canvas.toDataURL('image/png')); }
  if (CAPTURE === 'orbit') { const N = +(Q.get('n') || 72); for (let i = 0; i < N; i++) { const t = (i / N) * TAU; Q.get('vistas') === 'estatua' ? setView({ eye: [Math.sin(t) * 105, 66, -14 + Math.cos(t) * 105], target: [0, 56, -14], fov: 55 }) : orbitView(i, N); render(20 + i * 0.3); await post(`orbit_${String(i).padStart(3, '0')}.jpg`, canvas.toDataURL('image/jpeg', 0.9)); } }
  if (CAPTURE === 'bench') {
    setView(PRESETS[0]); render(0); await device.queue.onSubmittedWorkDone();
    const res = [];
    for (const k of [0, 1, 4, 5]) { setView(PRESETS[k]); const t0 = performance.now(); for (let i = 0; i < 40; i++) { render(i * 0.016); await device.queue.onSubmittedWorkDone(); } res.push(((performance.now() - t0) / 40).toFixed(2)); }
    await post('bench.txt', `${adapter.info?.vendor} ${adapter.info?.architecture} ms/frame(1600x900): ${res.join(' ')}`);
  }
  await post('done.txt', `ok verts=${V.length / 10} tris=${I.length / 3} glows=${GLOW.length / 8} objetos=${OBJS.length} pontos=${HOT.length}`);
} else {
  // ---------------- interação ----------------
  let tour = true, tourK = 0, tourT0 = 0, anim = null;
  // ?cine: só o passeio de câmera, sem HUD nem enigmas (usado pela contagem em /elysium/). ?k=N escolhe a primeira tomada.
  if (CINE) { for (const id of ['hud', 'enig']) if ($(id)) $(id).style.display = 'none'; tourK = (+Q.get('k') || 0) % PRESETS.length; }
  const ease = (x) => x * x * (3 - 2 * x);
  const ir = (to, now, dur) => { anim = { from: { eye: [...view.eye], target: [...view.target], fov: view.fov }, to, t0: now, dur }; };
  const goTo = (k, now) => ir(PRESETS[k], now, CINE ? 4.5 : 2.4);
  let ANTES = null, fr = 0; // a vista do mapa antes de abrir um enigma; raio visível atual
  const tela = $('foco');
  abrir = (k) => {
    if (FK === k) return;
    tour = false; HOVER = null; HL = 0;
    if (FK < 0) { ANTES = { eye: [...view.eye], target: [...view.target], fov: view.fov }; fr = 420; }
    FK = k; FOC.splice(0, 3, ...focos()[k].c); FOC[4] = 90;
    ir(poseFoco(k, yawDe(k)), performance.now() / 1000, 1.6);
    tela?.classList.add('on'); painel();
  };
  const fechar = () => {
    if (FK < 0) return;
    FK = -1; HOVER = null; HL = 0; tela?.classList.remove('on');
    if (ANTES) ir(ANTES, performance.now() / 1000, 1.4);
    painel();
  };
  if ($('foco-x')) $('foco-x').onclick = fechar;
  const keys = new Set();
  let drag = null;
  const stopTour = () => { tour = false; if (FK < 0) anim = null; };
  const passar = (e) => {
    if (COLOCAR !== null) { MIRA = chao(e.clientX, e.clientY)?.p ?? null; canvas.style.cursor = MIRA ? 'crosshair' : 'not-allowed'; return; }
    if (MESTRE && NA_MESA && MON?.pick(e.clientX, e.clientY)) { canvas.style.cursor = 'grab'; return; } // peça: dá para arrastar
    if (FK >= 0) { const h = mirar(e.clientX, e.clientY); HOVER = h; HL = h ? h.o : 0; canvas.style.cursor = h ? 'pointer' : ''; return; }
    ALA_H = mirarAla(e.clientX, e.clientY); canvas.style.cursor = ALA_H >= 0 ? 'pointer' : '';
  };
  let leva = null; // o mestre arrastando uma peça: { id, p (último ponto do chão), x0, y0 }
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId); stopTour();
    const id = NA_MESA && MESTRE && COLOCAR === null ? MON?.pick(e.clientX, e.clientY) : null;
    if (id) { leva = { id, p: null, x0: e.clientX, y0: e.clientY }; canvas.style.cursor = 'grabbing'; return; }
    drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (leva) { // soltou a peça: arrastou até o chão = muda de lugar; só clicou = abre a peça no painel
      const l = leva; leva = null; canvas.style.cursor = '';
      const moveu = Math.hypot(e.clientX - l.x0, e.clientY - l.y0) >= 6;
      if (ORIG) parent.postMessage(moveu && l.p ? { t: 'mover', id: l.id, p: l.p } : { t: 'peca', id: l.id }, ORIG);
      return;
    }
    const d = drag; drag = null;
    if (!JOGO || !d || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) >= 6) return;
    if (COLOCAR !== null) { const c = chao(e.clientX, e.clientY); if (c && ORIG) parent.postMessage({ t: 'lugar', p: c.p }, ORIG); return; } // o mestre pondo uma peça: o clique é o lugar
    if (FK < 0) { const mp = MON?.pick(e.clientX, e.clientY); if (mp) { if (ORIG) parent.postMessage({ t: 'peca', id: mp }, ORIG); return; } const k = mirarAla(e.clientX, e.clientY); if (k >= 0) abrir(k); return; }
    const mp = MON?.pick(e.clientX, e.clientY); if (mp) { if (ORIG) parent.postMessage({ t: 'peca', id: mp }, ORIG); return; }
    const h = mirar(e.clientX, e.clientY); if (h) { acionar(h.id, centro(h)); passar(e); }
  });
  canvas.addEventListener('pointerleave', () => { HOVER = null; HL = 0; ALA_H = -1; });
  canvas.addEventListener('pointermove', (e) => {
    if (leva) { const c = chao(e.clientX, e.clientY); if (c) { leva.p = c.p; MON?.mover(leva.id, c.p); } return; }
    if (!drag) { if (JOGO) passar(e); return; }
    const dx = (e.clientX - drag.x) * 0.005, dy = (e.clientY - drag.y) * 0.005; drag.x = e.clientX; drag.y = e.clientY;
    const o = sub(view.eye, view.target), r = len(o); let yaw = Math.atan2(o[0], o[2]), pit = Math.asin(clamp(o[1] / r, -1, 1));
    yaw -= dx; pit = FK >= 0 ? clamp(pit + dy, FK === 5 ? 0.5 : 0.06, 1.35) : clamp(pit + dy, -1.45, 1.45); // no enigma: de cima do chão (no arquivo, por cima das estantes)
    if (FK === 6) yaw = clamp(yaw, -1.1, 1.1); // a porta: só pela frente
    view.eye = add(view.target, [Math.sin(yaw) * Math.cos(pit) * r, Math.sin(pit) * r, Math.cos(yaw) * Math.cos(pit) * r]);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault(); stopTour();
    const R = FK >= 0 ? focos()[FK].r : 0, o = sub(view.eye, view.target), r = clamp(len(o) * Math.exp(e.deltaY * 0.001), FK >= 0 ? R * 0.35 : 3, FK >= 0 ? R * 3 : 900);
    view.eye = add(view.target, scl(norm(o), r));
  }, { passive: false });
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLElement && e.target.closest('button')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (COLOCAR !== null) { if (ORIG) parent.postMessage({ t: 'lugar', p: null }, ORIG); return; } fechar(); return; }
    if (k === 'h') { for (const id of ['hud', 'enig']) { const hd = $(id); if (hd) hd.style.display = hd.style.display === 'none' ? '' : 'none'; } return; }
    if (FK >= 0) return; // na tela do enigma a câmera só gira em volta dele
    if (k >= '1' && k <= '6') { tour = false; goTo(+k - 1, performance.now() / 1000); return; }
    if (k === 't') { tour = !tour; tourT0 = 0; return; }
    keys.add(k); if ('wasdqe'.includes(k)) stopTour();
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  if ($('enig-folego')) $('enig-folego').onclick = () => acionar('soltar');
  // ponte com o tabletop: só aceita o estado vindo da janela-mãe, e só das origens da mesa
  addEventListener('message', (ev) => {
    if (!NA_MESA || ev.source !== parent || !MESA.includes(ev.origin)) return;
    const m = ev.data; if (!m || typeof m !== 'object') return;
    if (m.t === 'colocar') { // o mestre escolheu "colocar" na mesa: o próximo clique no chão é o lugar da peça
      COLOCAR = typeof m.nome === 'string' ? m.nome.slice(0, 80) : null; MIRA = null; canvas.style.cursor = '';
      const av = $('colocar-aviso') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'colocar-aviso' }));
      av.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:3;pointer-events:none;padding:6px 14px;border-radius:10px;background:#120e22d9;border:1px solid #ffe08a80;color:#f3e6d6;font:14px Georgia,serif';
      av.style.display = COLOCAR === null ? 'none' : ''; av.textContent = `Clique no chão onde ${COLOCAR || 'a peça'} vai ficar · arrastar gira a câmera · Esc cancela`;
      if (COLOCAR !== null) MON_P ??= criarMonstros().then((x) => (MON = x)); // a marca no chão usa o canvas das peças
      return;
    }
    if (m.t === 'estado') { ORIG = ev.origin; monstros(Array.isArray(m.pecas) ? m.pecas : []); EST = m.enigmas && m.enigmas.v === 2 ? m.enigmas : EN.novo(); MESTRE = m.mestre === true; mudou(); }
  });
  if (NA_MESA) for (const o of MESA) parent.postMessage({ t: 'pronto' }, o);
  if (!JOGO && $('enig')) $('enig').style.display = 'none';
  mudou();
  const resize = () => { const d = Math.min(devicePixelRatio || 1, 1.5); canvas.width = Math.round(canvas.clientWidth * d); canvas.height = Math.round(canvas.clientHeight * d); };
  addEventListener('resize', resize); resize();
  const fpsEl = $('fps'); let last = performance.now() / 1000, fN = 0, fT = 0, frameN = 0;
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
    if (FK >= 0 || FOC[3] > 0) { fr += ((FK >= 0 ? focos()[FK].r : 700) - fr) * (1 - Math.exp(-dt * 3.2)); FOC[3] = FK < 0 && fr > 650 ? 0 : fr; }
    if (keys.size && FK < 0) {
      const f = norm(sub(view.target, view.eye)), r = norm([-f[2], 0, f[0]]), sp = 30 * dt * (keys.has('shift') ? 3 : 1);
      let m = [0, 0, 0];
      if (keys.has('w')) m = add(m, f); if (keys.has('s')) m = sub(m, f); if (keys.has('d')) m = add(m, r); if (keys.has('a')) m = sub(m, r);
      if (keys.has('e')) m[1] += 1; if (keys.has('q')) m[1] -= 1;
      m = scl(m, sp); view.eye = add(view.eye, m); view.target = add(view.target, m);
    }
    // limites do mapa: não se perder no vazio
    const hr = Math.hypot(view.eye[0], view.eye[2]);
    if (hr > 900) { const k = 900 / hr, d = [view.eye[0] * (k - 1), 0, view.eye[2] * (k - 1)]; view.eye = add(view.eye, d); view.target = add(view.target, d); }
    view.eye[1] = clamp(view.eye[1], -320, 420);
    render(now, (frameN++ & 1) === 0);
    MON?.desenhar(now);
    if (CINE && frameN === 3) parent.postMessage('mapa-pronto', location.origin); // shaders prontos: a contagem pode mostrar
    fN++; fT += dt; if (fT > 0.5) { fpsEl.textContent = `${Math.round(fN / fT)} fps`; fN = 0; fT = 0; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
