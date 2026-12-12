// Núcleo del pre-gradeador: medición, calidad, puntuación y veredicto.
// Sin DOM: se puede probar en Node y se usa igual en computadora y celular.
// Estimación orientativa. No reemplaza a PSA, BGS ni CGC.

const W = 600, H = 838;          // carta normalizada (63 x 88 mm)
const CORNER_R = 32;             // radio aproximado de la esquina redondeada, px normalizados
const CORNER_SIZE = 40;          // zona analizada en cada esquina
const EDGE_T = 5;                // grosor de banda analizada en cada borde
const EDGE_SKIP = 40;            // se omiten las esquinas al analizar bordes
const CORNER_CUTS = [0.02, 0.05, 0.10, 0.20, 0.35, 0.50];
const EDGE_CUTS = [0.02, 0.05, 0.10, 0.20, 0.35, 0.50];
const SURFACE_CUTS = [0.01, 0.02, 0.04, 0.07, 0.12];

// ---------- Geometría ----------

function solve(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

// Homografía que lleva cada punto de "from" (carta normalizada) a "to" (foto).
function homography(from, to) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = from[i], [x, y] = to[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
  }
  return solve(A, b);
}

// Endereza la carta. src: RGBA de la foto (sw x sh). pts: TL, TR, BR, BL en la foto.
function warpImage(src, sw, sh, pts) {
  const h = homography([[0, 0], [W, 0], [W, H], [0, H]], pts);
  const out = new Uint8ClampedArray(W * H * 4);
  for (let v = 0; v < H; v++) {
    for (let u = 0; u < W; u++) {
      const d = h[6] * u + h[7] * v + 1;
      const x = (h[0] * u + h[1] * v + h[2]) / d;
      const y = (h[3] * u + h[4] * v + h[5]) / d;
      const o = (v * W + u) * 4;
      out[o + 3] = 255;
      if (x < 0 || y < 0 || x >= sw - 1 || y >= sh - 1) continue;
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
      for (let c = 0; c < 3; c++) {
        out[o + c] = (src[i00 + c] * (1 - fx) + src[i10 + c] * fx) * (1 - fy)
                   + (src[i01 + c] * (1 - fx) + src[i11 + c] * fx) * fy;
      }
    }
  }
  return out;
}

// Un pedazo de la carta (fracciones 0–1 del ancho/alto) enderezado a buena resolución, para leer texto.
function warpRegion(src, sw, sh, pts, box, outW) {
  const [u0, v0, u1, v1] = box;
  const h = homography([[0, 0], [W, 0], [W, H], [0, H]], pts);
  const ow = Math.round(outW), oh = Math.max(1, Math.round(outW * (v1 - v0) * H / ((u1 - u0) * W)));
  const out = new Uint8ClampedArray(ow * oh * 4);
  for (let j = 0; j < oh; j++) for (let i = 0; i < ow; i++) {
    const u = (u0 + (u1 - u0) * (i + 0.5) / ow) * W, v = (v0 + (v1 - v0) * (j + 0.5) / oh) * H;
    const d = h[6] * u + h[7] * v + 1;
    let x = (h[0] * u + h[1] * v + h[2]) / d - 0.5, y = (h[3] * u + h[4] * v + h[5]) / d - 0.5;
    const o = (j * ow + i) * 4; out[o + 3] = 255;
    x = Math.max(0, Math.min(sw - 1.001, x)); y = Math.max(0, Math.min(sh - 1.001, y));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
    const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4;
    for (let c = 0; c < 3; c++) out[o + c] = (src[i00 + c] * (1 - fx) + src[i10 + c] * fx) * (1 - fy) + (src[i01 + c] * (1 - fx) + src[i11 + c] * fx) * fy;
  }
  return { data: out, w: ow, h: oh };
}

// Texto leído de la carta → palabras del nombre, número y total ("149/165", "TG05/TG30", "SWSH020").
const NOT_NAME = new Set(['basic', 'stage', 'stage1', 'stage2', 'hp', 'pv', 'ps', 'evolves', 'from', 'put', 'on', 'the', 'pokemon', 'pokémon', 'trainer', 'item', 'supporter', 'energy', 'tool', 'stadium', 'ability', 'lv', 'level', 'tera', 'mega', 'and', 'of', 'ex', 'gx', 'v', 'vmax', 'vstar', 'break', 'prime', 'legend']);
function parseCardText(nameText, numText) {
  const words = [];
  for (const w of String(nameText || '').replace(/[^A-Za-zÀ-ÿ'’.\- ]/g, ' ').split(/\s+/)) {
    const k = w.replace(/^[^A-Za-zÀ-ÿ]+|[^A-Za-zÀ-ÿ]+$/g, '');
    if (k.length >= 3 && !NOT_NAME.has(k.toLowerCase()) && /[a-zà-ÿ]/.test(k)) words.push(k);
  }
  const t = String(numText || '').replace(/[oO]/g, '0').replace(/[|lI]/g, '1').replace(/\s+/g, ' ');
  let number = null, total = null;
  const m = t.match(/([A-Z]{0,3}\d{1,3}[a-z]?)\s*\/\s*([A-Z]{0,3}\d{2,3})/);
  if (m) { number = m[1]; total = m[2]; }
  else { const p = t.match(/(?:^|[^A-Z])([A-Z]{2,4}) ?-? ?(\d{2,3})(?!\d)/); if (p) number = p[1] + p[2]; }
  const strip = n => n && /^\d+$/.test(n) ? String(+n) : n;
  return { words, number: strip(number), total: strip(total) };
}

// ---------- Comparar con la imagen oficial ----------
// Firma: luminancia de la carta reducida a 30x42, normalizada (media 0, desviación 1).
const SIG_W = 30, SIG_H = 42;
function quadSignature(src, sw, sh, pts) {
  const h = homography([[0, 0], [SIG_W, 0], [SIG_W, SIG_H], [0, SIG_H]], pts);
  const v = new Float32Array(SIG_W * SIG_H);
  for (let r = 0; r < SIG_H; r++) for (let c = 0; c < SIG_W; c++) {
    let s = 0, n = 0;
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      const u = c + (a + 0.5) / 4, w = r + (b + 0.5) / 4, dd = h[6] * u + h[7] * w + 1;
      const x = Math.round((h[0] * u + h[1] * w + h[2]) / dd), y = Math.round((h[3] * u + h[4] * w + h[5]) / dd);
      if (x < 0 || y < 0 || x >= sw || y >= sh) continue;
      s += lum(src, (y * sw + x) * 4); n++;
    }
    v[r * SIG_W + c] = n ? s / n : 0;
  }
  let m = 0; for (const x of v) m += x; m /= v.length;
  let sd = 0; for (const x of v) sd += (x - m) ** 2; sd = Math.sqrt(sd / v.length) || 1;
  for (let i = 0; i < v.length; i++) v[i] = (v[i] - m) / sd;
  return v;
}
// Huella del dorso estándar de las cartas (30×42 tonos normalizados ×30, sin la imagen): el dorso es
// igual en todas, así que sirve de referencia para recortarlo aunque su borde azul se pierda en la mesa.
// v55: ¿hay foto del dorso? (aunque su centrado no se haya podido medir) — solo cambia cómo se dice
let DORSO_FOTO = false;
function dorsoConFoto(v) { DORSO_FOTO = !!v; }
const BACK_SIG = Float32Array.from('-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-33,-33,-32,-33,-31,-24,-29,-27,-22,-25,-21,-19,-19,-18,-20,-20,-19,-22,-22,-22,-23,-23,-22,-21,-21,-20,-20,-26,-32,-32,-37,-33,-31,-35,-7,-12,-20,-6,2,5,14,18,22,20,17,18,15,14,15,14,14,16,19,20,23,22,22,-7,-32,-32,-33,-33,-34,-30,3,-19,-13,5,-1,11,18,18,22,21,5,-11,20,23,28,29,29,27,25,24,25,32,37,5,-32,-32,-33,-39,-33,-27,-1,-16,-3,4,7,18,5,0,17,13,-8,9,29,29,13,8,14,18,26,33,34,38,37,3,-32,-32,-36,-45,-27,-4,7,7,-5,-1,-3,3,6,-7,-1,-14,-2,4,-12,-2,-7,13,6,3,-2,2,16,32,42,6,-32,-32,-39,-33,16,40,36,25,24,-6,-7,-2,28,35,4,20,-4,17,-15,40,20,22,8,-12,-2,32,-17,8,12,5,-32,-32,-38,-37,-8,20,38,-20,13,-9,10,1,36,21,-6,29,12,-1,-17,31,40,27,7,24,2,36,4,22,17,2,-32,-32,-38,-41,-31,-18,41,15,-11,21,4,12,25,22,19,-1,28,17,-6,21,10,0,28,1,16,12,31,5,29,-4,-32,-32,-38,-39,-28,-19,20,14,-27,34,36,12,27,-18,-11,12,-7,-6,-17,-9,-24,1,12,22,7,4,39,1,23,-4,-32,-32,-37,-42,-24,-2,-12,28,-21,-20,-8,-20,-13,19,23,-13,-16,20,16,6,-20,-14,-22,-23,-8,-4,23,-1,15,-4,-32,-32,-38,-43,-29,8,-28,1,-12,33,32,40,37,44,38,23,2,7,12,-1,-11,-17,-29,-26,-31,-25,-14,8,0,-12,-32,-32,-38,-40,-32,-1,-20,-5,4,32,47,49,53,47,35,29,25,20,-4,-23,-35,-34,-36,-35,-37,-39,-33,-28,-17,-21,-32,-32,-37,-37,-34,-9,-14,1,6,50,58,51,55,53,44,28,21,25,34,26,-4,-24,-21,-23,-30,-35,-36,-37,-37,-30,-32,-32,-36,-41,-30,-4,-21,6,33,62,52,58,42,-3,-27,-27,-24,-15,-7,7,33,19,-18,-25,-29,-28,-31,-35,-36,-32,-32,-32,-35,-39,-2,-19,-20,31,58,56,59,34,-16,-27,-30,-31,-28,-17,16,6,-4,31,22,-21,-26,-28,-30,-32,-34,-33,-32,-32,-35,-27,15,-8,-1,55,61,63,45,14,-23,-7,50,20,-28,-23,-4,2,-12,-5,43,17,-20,-21,-25,-34,-34,-32,-32,-32,-36,-8,29,20,11,58,58,61,11,-8,-40,-1,-34,18,-18,-25,-20,-16,-16,-16,9,52,6,-28,-32,-33,-32,-33,-32,-32,-35,-9,39,35,22,58,55,48,5,18,41,51,-13,-46,71,62,39,11,-14,-17,-17,46,24,-7,-36,-34,-32,-33,-32,-32,-36,-23,32,36,33,60,60,31,40,9,18,16,-30,-36,17,28,42,52,68,29,-18,35,50,7,-17,-43,-40,-35,-32,-32,-37,-42,20,20,38,59,67,46,55,30,-44,-54,-46,9,27,37,47,56,40,39,37,26,59,33,-5,-18,-44,-37,-32,-32,-38,-46,-9,-7,19,54,67,56,51,50,25,12,19,24,34,43,55,57,57,52,12,27,60,46,14,8,-40,-37,-32,-32,-37,-44,-35,-12,-1,43,64,52,47,60,36,22,25,29,37,53,75,69,58,49,19,34,59,46,37,24,-16,-37,-32,-32,-38,-44,-38,-30,-12,19,57,53,40,34,26,21,25,29,37,51,70,64,60,51,20,45,61,35,36,36,-6,-36,-32,-32,-37,-44,-36,-33,-37,3,40,57,35,28,20,19,23,26,35,46,55,60,59,46,19,54,59,26,28,24,-4,-35,-32,-32,-35,-41,-35,-33,-39,-36,5,50,47,25,17,15,19,24,34,44,52,56,51,24,42,58,58,12,8,4,-13,-37,-32,-32,-31,-40,-34,-33,-35,-34,-38,-7,37,39,14,7,13,19,29,38,43,43,24,35,54,48,55,-23,-19,2,-38,-35,-32,-32,-28,-36,-37,-34,-35,-32,-40,-42,-23,20,35,13,2,6,16,20,18,19,41,53,58,57,21,-37,-16,-25,-41,-34,-32,-32,-23,-33,-40,-35,-33,-34,-32,-41,-39,-31,-8,25,28,25,23,28,43,49,45,56,55,34,-6,-32,-11,-37,-37,-34,-32,-32,-16,-25,-36,-36,-35,-32,-33,-34,-36,-38,-37,-29,-23,-8,23,32,43,47,56,50,42,4,-2,-28,-1,-34,-36,-34,-32,-32,-8,4,5,-21,-32,-36,-33,-35,-35,-20,-29,-28,-13,1,19,34,50,47,40,43,21,-22,-14,-31,-2,-33,-36,-35,-32,-32,-3,19,-10,20,-2,-18,-30,-23,-31,-22,11,10,10,-16,-5,40,27,-2,-18,-8,-27,-22,34,-23,-7,-34,-35,-35,-32,-32,1,29,-1,40,6,2,13,3,6,-26,-8,-15,4,-8,9,-14,-15,32,2,40,28,-24,17,15,-25,-33,-37,-36,-32,-32,5,35,4,38,5,17,10,32,-5,0,21,-11,3,5,-2,27,15,25,17,1,26,-9,16,36,-19,-32,-39,-35,-32,-32,0,21,19,8,31,1,21,4,21,40,33,-15,17,12,27,-12,16,35,3,12,3,9,-12,39,7,-20,-39,-36,-32,-32,9,7,20,-14,36,-7,-1,0,30,23,40,-19,16,2,16,8,40,26,-6,-8,-8,25,7,40,40,16,-32,-36,-32,-32,8,51,30,16,8,-7,9,22,19,0,9,-10,4,6,-4,6,5,13,1,-8,13,-6,20,22,5,-19,-38,-35,-32,-32,8,48,51,47,44,41,41,36,10,16,24,24,7,1,12,21,-6,10,14,14,17,-5,-19,-8,-43,-41,-39,-35,-32,-32,6,41,39,42,40,38,37,38,32,33,40,44,-4,1,29,30,25,25,15,6,-3,-23,-14,-18,-41,-40,-36,-35,-32,-32,3,45,40,34,36,34,32,35,40,38,29,23,18,22,28,25,20,9,-8,-1,-20,-27,-4,-34,-39,-39,-33,-35,-32,-32,-26,-16,-14,-15,-14,-13,-15,-18,-20,-19,-17,-17,-19,-19,-19,-20,-23,-25,-27,-26,-30,-31,-25,-34,-34,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32,-32'.split(','), v => v / 30);

function sigSim(a, b, flip) {
  let s = 0; const n = a.length;
  for (let i = 0; i < n; i++) s += a[i] * b[flip ? n - 1 - i : i];
  return s / n;
}

// Mueve cada lado del cuadrilátero hacia afuera "dist" px (dist puede ser un número o 4 números).
function expandQuad(pts, dist) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
  const lines = [];
  for (let k = 0; k < 4; k++) {
    const A = pts[k], B = pts[(k + 1) % 4], ln = lineFrom([A, B]);
    let { nx, ny, c } = ln;
    if (nx * cx + ny * cy > c) { nx = -nx; ny = -ny; c = -c; }        // normal hacia afuera
    lines.push({ nx, ny, c: c + (Array.isArray(dist) ? dist[k] : dist) });
  }
  const out = [];
  for (let k = 0; k < 4; k++) {
    const l1 = lines[(k + 3) % 4], l2 = lines[k], det = l1.nx * l2.ny - l1.ny * l2.nx;
    if (Math.abs(det) < 1e-9) return null;
    out.push([(l1.c * l2.ny - l1.ny * l2.c) / det, (l1.nx * l2.c - l1.c * l2.nx) / det]);
  }
  return out;
}

// Con la imagen oficial: prueba el contorno encontrado y versiones un poco más grandes (por si agarró el
// borde de adentro) y las dos orientaciones; se queda con la que más se parece a la carta de verdad.
// Ajusta el recorte moviendo esquinas y lados de a poco hasta que la foto calce mejor con la imagen de
// referencia (sirve cuando el borde casi no se ve contra la mesa y el detector tomó el interior, torcido).
function fitToReference(d, sw, sh, pts, refSig, flip) {
  const hgt = Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]);
  const inside = q => q.every(([x, y]) => x >= -1 && y >= -1 && x <= sw && y <= sh);
  const val = q => sigSim(quadSignature(d, sw, sh, q), refSig, flip);
  let q = pts.map(p => [p[0], p[1]]), cur = val(q);
  for (const f of [0.04, 0.02, 0.01, 0.005, 0.0025]) {
    const st = f * hgt;
    for (let it = 0; it < 8; it++) {
      let mejor = null, mv = cur;
      const probar = t => { if (!t || !inside(t) || !cardShape(t).ok) return; const v = val(t); if (v > mv + 1e-4) { mv = v; mejor = t; } };
      for (let k = 0; k < 4; k++) {
        for (const [dx, dy] of [[st, 0], [-st, 0], [0, st], [0, -st]]) { const t = q.map(p => [p[0], p[1]]); t[k][0] += dx; t[k][1] += dy; probar(t); }
        for (const sg of [1, -1]) { const dist = [0, 0, 0, 0]; dist[k] = sg * st; probar(expandQuad(q, dist)); }
      }
      if (!mejor) break;
      q = mejor; cur = mv;
    }
  }
  return { pts: q, sim: cur };
}

function matchReference(d, sw, sh, pts, refSig, bg) {
  const hgt = Math.max(Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]), Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]));
  const inside = q => q.every(([x, y]) => x >= -1 && y >= -1 && x <= sw && y <= sh);
  const cands = [{ q: pts, f: 0 }];
  for (const f of [0.015, 0.03, 0.045, 0.06, 0.075]) {
    const e = expandQuad(pts, f * hgt);
    if (!e || !inside(e)) continue;
    const r = refineQuad(d, sw, sh, e, bg);
    cands.push({ q: e, f });
    if (r && inside(r)) cands.push({ q: r, f });
  }
  let best = null;
  for (const c of cands) {
    if (!cardShape(c.q).ok) continue;
    const s = quadSignature(d, sw, sh, c.q);
    for (const flip of [false, true]) {
      const sim = sigSim(s, refSig, flip);
      if (!best || sim > best.sim) best = { q: c.q, sim, flip, f: c.f };
    }
  }
  if (!best) return null;
  const base = quadSignature(d, sw, sh, pts);
  const simBase = Math.max(sigSim(base, refSig, false), sigSim(base, refSig, true));
  if (best.f > 0 && best.sim < simBase + 0.03) {        // agrandar solo si mejora claramente
    const f0 = sigSim(base, refSig, false) >= sigSim(base, refSig, true);
    best = { q: pts, sim: simBase, flip: !f0, f: 0 };
  }
  // si no calza del todo (borde invisible: tomó el interior y quedó torcido), se ajusta fino
  if (best.sim < 0.93 && best.sim > 0.45) {
    // varios puntos de partida (el actual y agrandados): el ajuste fino puede quedarse en un óptimo local
    let fit = null;
    for (const [q0, f] of [[best.q, 0], [pts, 0], [pts, 0.05], [pts, 0.09]]) {
      const st = f ? expandQuad(q0, f * hgt) : q0;
      if (!st || !inside(st) || !cardShape(st).ok) continue;
      const r = fitToReference(d, sw, sh, st, refSig, best.flip);
      if (!fit || r.sim > fit.sim) fit = r;
    }
    // solo si agranda el recorte (tomó el interior); si solo lo corre, es que la carta está descentrada
    if (fit && fit.sim > best.sim + 0.02 && quadArea(fit.pts) > quadArea(pts) * 1.06) {
      best = { ...best, q: fit.pts, sim: fit.sim, f: best.f || 0.001 };
      // el ajuste por dibujo tiende a "centrar" la carta: si el canto real se ve, se engancha a él
      const r = refineQuad(d, sw, sh, fit.pts, bg);
      if (r && inside(r) && cardShape(r).ok && quadArea(r) > quadArea(fit.pts) * 0.97) {
        const sr = sigSim(quadSignature(d, sw, sh, r), refSig, best.flip);
        if (sr >= fit.sim - 0.03) best = { ...best, q: r, sim: sr };
      }
    }
  }
  const q = best.flip ? [best.q[2], best.q[3], best.q[0], best.q[1]] : best.q;
  return { pts: q, sim: best.sim, flipped: best.flip, grew: best.f > 0 };
}

// ---------- Centrado por el dibujo ----------
// El dibujo de una carta mide siempre lo mismo: al imprimirse solo se corre. Comparando la carta
// enderezada con su imagen oficial (las dos de W×H) se encuentra cuánto se corrió (dx, dy en px
// normalizados, + = hacia la derecha / abajo). Sirve aunque el borde se confunda con el dibujo
// (cartas de arte completo, plateadas, holo). Se compara el detalle (luminancia menos su promedio
// local), así no importan la luz ni el brillo de la foto.
const artMemo = { a: null, m: {} };
function artShift(a, b, maxS = 26, grueso = false) {
  const mapa = (src, s) => {
    if (src === a) { if (artMemo.a !== a) { artMemo.a = a; artMemo.m = {}; } if (artMemo.m[s]) return artMemo.m[s]; return (artMemo.m[s] = mapa0(src, s)); }
    return mapa0(src, s);
  };
  const mapa0 = (src, s) => {
    const w = Math.floor(W / s), h = Math.floor(H / s), v = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let t = 0;
      for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) t += lum(src, ((y * s + j) * W + x * s + i) * 4);
      v[y * w + x] = t / (s * s);
    }
    // promedio local (caja de radio r) con imagen integral, y se resta
    const r = Math.max(2, Math.round(10 / s)), I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let fila = 0; for (let x = 0; x < w; x++) { fila += v[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + fila; } }
    const o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      const m = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      o[y * w + x] = v[y * w + x] - m;
    }
    return { w, h, v: o };
  };
  const ncc = (A, B, dx, dy) => {
    const { w, h } = B, x0 = Math.round(w * 0.12), x1 = Math.round(w * 0.88), y0 = Math.round(h * 0.1), y1 = Math.round(h * 0.9);
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
    for (let y = y0; y < y1; y++) {
      const ya = y + dy; if (ya < 0 || ya >= h) continue;
      for (let x = x0; x < x1; x++) {
        const xa = x + dx; if (xa < 0 || xa >= w) continue;
        const p = A.v[ya * w + xa], q = B.v[y * w + x];
        sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q; n++;
      }
    }
    if (n < 100) return -1;
    const cov = sab / n - (sa / n) * (sb / n), va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2;
    return va > 1e-6 && vb > 1e-6 ? cov / Math.sqrt(va * vb) : -1;
  };
  // grueso (1/4), medio (1/2) y fino (1/1), cada uno alrededor del anterior
  let cx = 0, cy = 0, best = -2, grid = null;
  for (const [s, rango] of grueso ? [[4, Math.ceil(maxS / 4)]] : [[4, Math.ceil(maxS / 4)], [2, 2], [1, 2]]) {
    const A = mapa(a, s), B = mapa(b, s);
    const bx = s === 4 ? 0 : Math.round(cx / s), by = s === 4 ? 0 : Math.round(cy / s);
    best = -2; let mx = bx, my = by; grid = {};
    for (let dy = by - rango; dy <= by + rango; dy++) for (let dx = bx - rango; dx <= bx + rango; dx++) {
      const c = ncc(A, B, dx, dy); grid[dx + ',' + dy] = c;
      if (c > best) { best = c; mx = dx; my = dy; }
    }
    cx = mx * s; cy = my * s;
  }
  // fracción de píxel con una parábola en cada eje
  const sub = (m, z, p) => { const den = m - 2 * z + p; return den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (m - p) / den)) : 0; };
  const g = (dx, dy) => grid[dx + ',' + dy];
  const fx = g(cx - 1, cy) != null && g(cx + 1, cy) != null ? sub(g(cx - 1, cy), best, g(cx + 1, cy)) : 0;
  const fy = g(cx, cy - 1) != null && g(cx, cy + 1) != null ? sub(g(cx, cy - 1), best, g(cx, cy + 1)) : 0;
  return { dx: cx + fx, dy: cy + fy, score: best };
}

// Lo mismo, pero además con el tamaño: si el dibujo de la foto se ve más grande o más chico que el
// oficial, el recorte de la carta está mal (se comió un canto o agarró de más). Devuelve la escala
// (sx, sy) y el corrimiento (dx, dy) que llevan la oficial a la foto: x_foto = sx·(x − W/2) + W/2 + dx.
function artFit(a, b) {
  const escalar = (sx, sy) => {
    if (sx === 1 && sy === 1) return b;
    const o = new Uint8ClampedArray(b.length);
    for (let y = 0; y < H; y++) {
      const v = Math.round((y - H / 2) / sy + H / 2);
      for (let x = 0; x < W; x++) {
        const u = Math.round((x - W / 2) / sx + W / 2), k = (y * W + x) * 4;
        if (u < 0 || v < 0 || u >= W || v >= H) { o[k + 3] = 255; continue; }
        const j = (v * W + u) * 4; o[k] = b[j]; o[k + 1] = b[j + 1]; o[k + 2] = b[j + 2]; o[k + 3] = 255;
      }
    }
    return o;
  };
  // la escala se busca en grueso (rápido); al final se afina el corrimiento con la escala elegida
  let sx = 1, sy = 1, best = artShift(a, b, 26, true);
  const prueba = (tx, ty) => { const r = artShift(a, escalar(tx, ty), 26, true); if (r.score > best.score + 0.01) { best = r; sx = tx; sy = ty; } };
  const pasos = [0.97, 0.98, 0.99, 1.01, 1.02, 1.03, 1.04, 0.96];
  for (const t of pasos) prueba(1, t);
  const sy0 = sy;
  for (const t of pasos) prueba(t, sy0);
  // afinar a medio punto
  for (const d of [-0.005, 0.005]) { prueba(sx, sy + d); }
  for (const d of [-0.005, 0.005]) { prueba(sx + d, sy); }
  const fin = artShift(a, escalar(sx, sy));
  return { sx, sy, dx: fin.dx, dy: fin.dy, score: fin.score };
}

// Calca el dibujo oficial sobre la foto por zonas: cada pedazo del dibujo se busca en la carta
// enderezada y con todos se arma la homografía oficial → foto. Corrige cualquier error del recorte
// (girado, torcido, un canto comido) y deja el dibujo exactamente encima del oficial.
// a: carta enderezada con "quad" (W×H). Devuelve { Hm (oficial → foto), n, total, score } o null.
function artRegister(a, b, data, sw, sh, quad) {
  // mapas de detalle (luminancia menos su promedio local) a 1/4 y a tamaño completo
  const detalle = (src, s) => {
    const w = Math.floor(W / s), h = Math.floor(H / s), v = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let t = 0;
      for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) t += lum(src, ((y * s + j) * W + x * s + i) * 4);
      v[y * w + x] = t / (s * s);
    }
    const r = Math.max(2, Math.round(8 / s)), I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let f = 0; for (let x = 0; x < w; x++) { f += v[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + f; } }
    const o = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      o[y * w + x] = v[y * w + x] - (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
    return { w, h, v: o };
  };
  const A4 = detalle(a, 4), B4 = detalle(b, 4), A1 = detalle(a, 1), B1 = detalle(b, 1);
  // NCC del pedazo [x0,x1)×[y0,y1) de B contra A corrido (dx, dy)
  const ncc = (A, B, x0, x1, y0, y1, dx, dy) => {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
    for (let y = y0; y < y1; y++) {
      const ya = y + dy; if (ya < 0 || ya >= A.h) continue;
      for (let x = x0; x < x1; x++) {
        const xa = x + dx; if (xa < 0 || xa >= A.w) continue;
        const p = A.v[ya * A.w + xa], q = B.v[y * B.w + x];
        sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q; n++;
      }
    }
    if (n < (x1 - x0) * (y1 - y0) * 0.6) return -1;
    const cov = sab / n - (sa / n) * (sb / n), va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2;
    return va > 1e-3 && vb > 4 ? cov / Math.sqrt(va * vb) : -1;
  };
  const pares = [];   // [x oficial, y oficial, x enderezada, y enderezada, parecido]
  const cols = 5, filas = 6, pw = 104, ph = 112;
  for (let fy = 0; fy < filas; fy++) for (let fx = 0; fx < cols; fx++) {
    const cx = W * (0.1 + 0.8 * fx / (cols - 1)), cy = H * (0.08 + 0.84 * fy / (filas - 1));
    const x0 = Math.round(cx - pw / 2), y0 = Math.round(cy - ph / 2);
    // grueso: ±14 celdas de 4 px (±56 px)
    let best = -2, bx = 0, by = 0;
    const gx0 = Math.round(x0 / 4), gy0 = Math.round(y0 / 4), gw = pw / 4, gh = ph / 4;
    for (let dy = -14; dy <= 14; dy++) for (let dx = -14; dx <= 14; dx++) {
      const c = ncc(A4, B4, gx0, gx0 + gw, gy0, gy0 + gh, dx, dy);
      if (c > best) { best = c; bx = dx; by = dy; }
    }
    if (best < 0.3) continue;
    // fino: ±5 px alrededor, con fracción de píxel
    let fb = -2, mx = bx * 4, my = by * 4; const grid = {};
    for (let dy = by * 4 - 5; dy <= by * 4 + 5; dy++) for (let dx = bx * 4 - 5; dx <= bx * 4 + 5; dx++) {
      const c = ncc(A1, B1, x0, x0 + pw, y0, y0 + ph, dx, dy); grid[dx + ',' + dy] = c;
      if (c > fb) { fb = c; mx = dx; my = dy; }
    }
    if (fb < 0.45) continue;
    const sub = (m, z, p) => { if (m == null || p == null) return 0; const den = m - 2 * z + p; return den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (m - p) / den)) : 0; };
    const sx = mx + sub(grid[(mx - 1) + ',' + my], fb, grid[(mx + 1) + ',' + my]);
    const sy = my + sub(grid[mx + ',' + (my - 1)], fb, grid[mx + ',' + (my + 1)]);
    pares.push([cx, cy, cx + sx, cy + sy, fb]);
  }
  const total = cols * filas;
  if (pares.length < 8) return null;
  // homografía por mínimos cuadrados (oficial → enderezada)
  const ajustar = ps => {
    const M = Array.from({ length: 8 }, () => new Array(8).fill(0)), v = new Array(8).fill(0);
    for (const [u, w, x, y] of ps) {
      for (const [fila, t] of [[[u, w, 1, 0, 0, 0, -u * x, -w * x], x], [[0, 0, 0, u, w, 1, -u * y, -w * y], y]]) {
        for (let i = 0; i < 8; i++) { v[i] += fila[i] * t; for (let j = 0; j < 8; j++) M[i][j] += fila[i] * fila[j]; }
      }
    }
    return solve(M, v);
  };
  const aplicar = (h, u, w) => { const k = h[6] * u + h[7] * w + 1; return [(h[0] * u + h[1] * w + h[2]) / k, (h[3] * u + h[4] * w + h[5]) / k]; };
  const resid = (h, p) => { const [x, y] = aplicar(h, p[0], p[1]); return Math.hypot(x - p[2], y - p[3]); };
  // RANSAC simple: de 4 pedazos al azar (pero repetible) la homografía con más pedazos de acuerdo
  let s = 9973; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let mejores = null;
  for (let it = 0; it < 300; it++) {
    const idx = new Set(); while (idx.size < 4) idx.add(Math.floor(rnd() * pares.length));
    const q = [...idx].map(i => pares[i]);
    let h; try { h = homography(q.map(p => [p[0], p[1]]), q.map(p => [p[2], p[3]])); } catch { continue; }
    if (!h.every(Number.isFinite)) continue;
    const dentro = pares.filter(p => resid(h, p) < 2.5);
    if (!mejores || dentro.length > mejores.length) mejores = dentro;
  }
  if (!mejores || mejores.length < 8) return null;
  let h = ajustar(mejores);
  const finales = pares.filter(p => resid(h, p) < 2);
  if (finales.length >= 8) h = ajustar(finales);
  const Hq = homography([[0, 0], [W, 0], [W, H], [0, H]], quad);
  // oficial → foto = (enderezada → foto) ∘ (oficial → enderezada)
  const aFoto = (u, w) => { const [x, y] = aplicar(h, u, w); return aplicar(Hq, x, y); };
  const usados = finales.length >= 8 ? finales : mejores;
  return { aFoto, n: usados.length, total, score: usados.reduce((t, p) => t + p[4], 0) / usados.length };
}

// Con el dibujo ya calcado, busca dónde se cortó la carta: el canto está a un corrimiento (ex, ey)
// del de la imagen oficial, igual en los dos lados del par (la carta mide siempre lo mismo). Se
// busca el corrimiento donde los dos cantos de cada par tienen a la vez el salto de color más fuerte.
function cantoPorDibujo(data, sw, sh, aFoto, maxX = 24, maxY = 28) {
  const color = (x, y) => {
    if (x < 0 || y < 0 || x >= sw - 1 || y >= sh - 1) return null;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4, o = [];
    for (let c = 0; c < 3; c++) o.push((data[i + c] * (1 - fx) + data[i + 4 + c] * fx) * (1 - fy) + (data[j + c] * (1 - fx) + data[j + 4 + c] * fx) * fy);
    return o;
  };
  const muestra = (u, v) => { const [x, y] = aFoto(u, v); return color(x, y); };
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  // salto en un canto vertical (u fijo) o horizontal (v fijo): afuera vs adentro, mediana a lo largo
  const salto = (vertical, pos, haciaAfuera) => {
    const vals = [];
    for (let k = 0; k < 24; k++) {
      const t = (vertical ? H : W) * (0.12 + 0.76 * k / 23);
      const pt = d => vertical ? muestra(pos + haciaAfuera * d, t) : muestra(t, pos + haciaAfuera * d);
      const af = [pt(1.5), pt(3)], ad = [pt(-1.5), pt(-3)];
      if (af.some(c => !c) || ad.some(c => !c)) continue;
      const m = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      vals.push(dist(m(af[0], af[1]), m(ad[0], ad[1])));
    }
    if (vals.length < 8) return 0;
    vals.sort((p, q) => p - q);
    return vals[Math.floor(vals.length * 0.4)];
  };
  const buscar = (vertical, lado, max) => {
    const curva = [];
    for (let e = -max; e <= max; e += 0.5) {
      const a = salto(vertical, e, -1), b = salto(vertical, lado + e, 1);
      curva.push([e, Math.min(a, b), a + b]);
    }
    // gana el corrimiento con los dos cantos fuertes a la vez
    const val = c => c[1] + c[2] * 0.25;
    let im = 0;
    curva.forEach((c, i) => { if (val(c) > val(curva[im])) im = i; });
    const m = curva[im];
    // un canto nítido da una meseta (varios corrimientos igual de buenos): se toma su centro
    let i0 = im, i1 = im;
    while (i0 > 0 && val(curva[i0 - 1]) >= val(m) * 0.97) i0--;
    while (i1 < curva.length - 1 && val(curva[i1 + 1]) >= val(m) * 0.97) i1++;
    const e0 = (curva[i0][0] + curva[i1][0]) / 2;
    const resto = curva.filter(c => Math.abs(c[0] - e0) > 3.5).map(c => c[1]).sort((p, q) => q - p);
    // afinado bajo el píxel: cada canto por separado, donde el cambio de color es más fuerte
    // (pico del gradiente con ajuste de parábola). Medio píxel de error movía el centrado ~1 punto.
    const fino = (pos) => {
      const ds = [], gs = [];
      for (let d = -4; d <= 4.0001; d += 0.25) {
        const vals = [];
        for (let k = 0; k < 24; k++) {
          const t = (vertical ? H : W) * (0.12 + 0.76 * k / 23);
          const p = vertical ? [muestra(pos + d + 1, t), muestra(pos + d - 1, t)] : [muestra(t, pos + d + 1), muestra(t, pos + d - 1)];
          if (p[0] && p[1]) vals.push(dist(p[0], p[1]));
        }
        if (vals.length < 8) return null;
        vals.sort((p, q) => p - q);
        ds.push(d); gs.push(vals[vals.length >> 1]);
      }
      let j = 0; gs.forEach((g, i) => { if (g > gs[j]) j = i; });
      if (j === 0 || j === gs.length - 1) return null;
      const a = gs[j - 1], b = gs[j], c = gs[j + 1], den = a - 2 * b + c;
      return pos + ds[j] + (den < 0 ? 0.25 * 0.5 * (a - c) / den : 0);
    };
    const fa = fino(e0), fb = fino(lado + e0);
    const r2 = x => Math.round(x * 100) / 100;
    // a y b: dónde está cada canto por separado (respecto al canto oficial). La carta real puede
    // medir 1–3 px distinto que la imagen oficial; forzar el mismo tamaño repartía esa diferencia
    // entre los dos lados y hacía ver la carta más centrada de lo que está.
    const ok = fa !== null && fb !== null && Math.abs((fb - lado) - fa) < 6;
    return { e: r2(e0), a: ok ? r2(fa) : null, b: ok ? r2(fb - lado) : null, fuerza: m[1], claro: m[1] - (resto[0] || 0) };
  };
  return { x: buscar(true, W, maxX), y: buscar(false, H, maxY) };
}

// Cuánto se parece una zona de la foto (ya calcada con aFoto: oficial → foto) a la misma zona de una
// imagen oficial (W×H). box en fracciones [x0, y0, x1, y1]. Compara el detalle (letras, números,
// símbolos), así sirve para distinguir reimpresiones con el mismo dibujo por su franja de abajo.
function parecidoZona(data, sw, sh, aFoto, base, box) {
  const [x0, y0, x1, y1] = box, w = Math.round((x1 - x0) * W), h = Math.round((y1 - y0) * H);
  const A = new Float32Array(w * h), B = new Float32Array(w * h);
  const L = q => 0.299 * data[q] + 0.587 * data[q + 1] + 0.114 * data[q + 2];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const u = x0 * W + i + 0.5, v = y0 * H + j + 0.5;
    const [x, y] = aFoto(u, v);
    let la = 0;
    if (x >= 0 && y >= 0 && x < sw - 1 && y < sh - 1) {
      const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, k = (yi * sw + xi) * 4, k2 = k + sw * 4;
      la = (L(k) * (1 - fx) + L(k + 4) * fx) * (1 - fy) + (L(k2) * (1 - fx) + L(k2 + 4) * fx) * fy;
    }
    A[j * w + i] = la;
    const ui = Math.min(W - 1, Math.floor(u)), vi = Math.min(H - 1, Math.floor(v));
    B[j * w + i] = lum(base, (vi * W + ui) * 4);
  }
  // detalle: menos el promedio local
  const det = M => {
    const o = new Float32Array(w * h), r = 4;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      let s = 0, n = 0;
      for (let dj = -r; dj <= r; dj += 2) for (let di = -r; di <= r; di += 2) {
        const jj = j + dj, ii = i + di; if (jj < 0 || ii < 0 || jj >= h || ii >= w) continue; s += M[jj * w + ii]; n++;
      }
      o[j * w + i] = M[j * w + i] - s / n;
    }
    return o;
  };
  const a = det(A), b = det(B);
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0; const n = w * h;
  for (let i = 0; i < n; i++) { sa += a[i]; sb += b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; sab += a[i] * b[i]; }
  const va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2;
  return va > 1e-6 && vb > 1e-6 ? (sab / n - (sa / n) * (sb / n)) / Math.sqrt(va * vb) : 0;
}

// Reimpresiones con el MISMO dibujo (otra expansión, otro número, un sello): se buscan los píxeles donde
// las dos imágenes oficiales son distintas (número, símbolo de expansión, sello, rareza) y SOLO ahí se mira
// a cuál de las dos se parece la foto (dos medidas que deben coincidir: parecido en las diferencias
// grandes y lo que cada oficial deja sin explicar). cands: [{ aFoto, base }] (aFoto: oficial → foto, de
// artRegister). Devuelve { gana: índice de la que le gana a todas o -1, pares }.
function difVersiones(data, sw, sh, cands) {
  const N = W * H;
  // pasa-banda: suavizado leve (r=1) menos el promedio local (r=6) → letras, números, símbolos
  const caja = (v, r) => {
    const I = new Float64Array((W + 1) * (H + 1)), o = new Float32Array(N);
    for (let y = 0; y < H; y++) { let f = 0; for (let x = 0; x < W; x++) { f += v[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + f; } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      o[y * W + x] = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
    }
    return o;
  };
  const banda = v => { const a = caja(v, 1), b = caja(v, 6); for (let i = 0; i < N; i++) a[i] -= b[i]; return a; };
  const L = q => 0.299 * data[q] + 0.587 * data[q + 1] + 0.114 * data[q + 2];
  const B = [], P = [];
  for (const c of cands) {
    const b = new Float32Array(N), p = new Float32Array(N);
    for (let i = 0; i < N; i++) b[i] = lum(c.base, i * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [fx, fy] = c.aFoto(x + 0.5, y + 0.5);
      let la = 0;
      if (fx >= 0 && fy >= 0 && fx < sw - 1 && fy < sh - 1) {
        const xi = fx | 0, yi = fy | 0, ax = fx - xi, ay = fy - yi, k = (yi * sw + xi) * 4, k2 = k + sw * 4;
        la = (L(k) * (1 - ax) + L(k + 4) * ax) * (1 - ay) + (L(k2) * (1 - ax) + L(k2 + 4) * ax) * ay;
      }
      p[y * W + x] = la;
    }
    B.push(banda(b)); P.push(banda(p));
  }
  // sin los 12 px del canto (ahí manda el recorte, no la versión)
  const dentro = i => { const x = i % W, y = (i / W) | 0; return x >= 12 && y >= 12 && x < W - 12 && y < H - 12; };
  const corrM = (a, b, m) => {
    let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
    for (const i of m) { n++; sa += a[i]; sb += b[i]; saa += a[i] * a[i]; sbb += b[i] * b[i]; sab += a[i] * b[i]; }
    if (n < 2) return 0;
    const va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2;
    return va > 1e-6 && vb > 1e-6 ? (sab / n - (sa / n) * (sb / n)) / Math.sqrt(va * vb) : 0;
  };
  const K = cands.length, pares = [];
  for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) {
    // máscara: donde las dos oficiales son distintas de verdad (y un poco alrededor, por el calce)
    const m0 = new Uint8Array(N);
    for (let q = 0; q < N; q++) if (Math.abs(B[i][q] - B[j][q]) > 22 && dentro(q)) m0[q] = 1;
    const m = [];
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      const q = y * W + x; let on = false;
      for (let d = -2; d <= 2 && !on; d += 2) for (let e = -2; e <= 2; e += 2) if (m0[q + d * W + e]) { on = true; break; }
      if (on) m.push(q);
    }
    const area = m.length / N;
    const ci = corrM(P[i], B[i], m), cj = corrM(P[j], B[j], m);
    // residuo: lo que cada oficial (con su ganancia) deja sin explicar de la foto; pesa más donde difieren mucho
    const resid = (Pk, Bk) => { let pb = 0, bb = 0; for (const q of m) { pb += Pk[q] * Bk[q]; bb += Bk[q] * Bk[q]; } const g = bb > 0 ? pb / bb : 0; let r = 0; for (const q of m) r += (Pk[q] - g * Bk[q]) ** 2; return r; };
    const ri = resid(P[i], B[i]), rj = resid(P[j], B[j]), dr = (rj - ri) / (ri + rj + 1e-9);
    // máscara estricta: solo las diferencias grandes
    const ms = m.filter(q => Math.abs(B[i][q] - B[j][q]) > 45);
    const ci2 = corrM(P[i], B[i], ms), cj2 = corrM(P[j], B[j], ms);
    pares.push({ i, j, px: m.length, area: +area.toFixed(3), ci: +ci.toFixed(3), cj: +cj.toFixed(3), dr: +dr.toFixed(3), px2: ms.length, d2: +(ci2 - cj2).toFixed(3), di: ci - cj });
  }
  // veredicto por par: las dos medidas (diferencias grandes y residuo) tienen que preferir la misma
  for (const pr of pares) {
    const sg = Math.sign(pr.dr);
    pr.v = pr.px >= 150 && sg && Math.sign(pr.d2) === sg && ((Math.abs(pr.d2) >= 0.3 && pr.px2 >= 100 && Math.abs(pr.dr) >= 0.1) || (Math.abs(pr.dr) >= 0.2 && Math.abs(pr.d2) >= 0.05)) ? sg : 0;
  }
  // gana la que le gana a CADA una de las otras
  let gana = -1;
  for (let k = 0; k < K && gana < 0; k++) if (pares.every(pr => (pr.i !== k && pr.j !== k) || (pr.i === k ? pr.v > 0 : pr.v < 0))) gana = k;
  return { gana, pares };
}

// Grosor de cada franja en la IMAGEN OFICIAL (limpia, sin luz ni funda): en 60 líneas por lado se
// toma el color del borde junto al canto y se busca dónde cambia de verdad; mediana de las líneas.
// Las imágenes oficiales modernas son el diseño digital, centrado: si los dos lados de un par
// difieren en menos de 0,5 % es solo el píxel de la imagen y se toma el promedio (medio píxel de
// precisión). Si difieren más (escaneo de una carta real), se deja lo medido.
function bordeOficial(d, w, h) {
  const px = (x, y) => { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const lado = (n, largo, get) => {
    const vals = [];
    const k0 = Math.max(1, Math.round(n * 0.006)), k1 = Math.max(k0 + 1, Math.round(n * 0.015));
    for (let s = 0; s < 60; s++) {
      const t = Math.round(largo * (0.15 + 0.7 * s / 59));
      const ref = [0, 0, 0]; let c = 0;
      for (let k = k0; k <= k1; k++) { const p = get(t, k); ref[0] += p[0]; ref[1] += p[1]; ref[2] += p[2]; c++; }
      ref[0] /= c; ref[1] /= c; ref[2] /= c;
      for (let k = k1 + 1; k < n * 0.12; k++) {
        if (dist(get(t, k), ref) > 55 && dist(get(t, k + 1), ref) > 55 && dist(get(t, k + 2), ref) > 55) { vals.push(k); break; }
      }
    }
    if (vals.length < 30) return null;
    vals.sort((a, b) => a - b);
    const q1 = vals[Math.floor(vals.length * 0.25)], q3 = vals[Math.floor(vals.length * 0.75)];
    if (q3 - q1 > Math.max(2, n * 0.004)) return null;          // líneas que no coinciden: no es un borde liso
    return vals[Math.floor(vals.length / 2)] / n * 100;
  };
  const f = {
    iL: lado(w, h, (t, k) => px(k, t)), iR: lado(w, h, (t, k) => px(w - 1 - k, t)),
    iT: lado(h, w, (t, k) => px(t, k)), iB: lado(h, w, (t, k) => px(t, h - 1 - k)),
  };
  for (const [a, b, n] of [['iL', 'iR', w], ['iT', 'iB', h]]) {
    if (f[a] != null && f[b] != null && Math.abs(f[a] - f[b]) <= 0.5) f[a] = f[b] = (f[a] + f[b]) / 2;
    else if (f[a] != null && f[b] != null && Math.abs(f[a] - f[b]) > 0.5) { f.escaneo = true; }
  }
  return f;
}

// ---------- Medición ----------

const lum = (d, i) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

function isWhitish(d, i) {
  const r = d[i], g = d[i + 1], b = d[i + 2];
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return (r + g + b) / 3 > 185 && mx - mn < 45;
}

function inCornerMask(x, y) {
  const R = CORNER_R;
  const cx = x < R ? R : (x >= W - R ? W - R : null);
  const cy = y < R ? R : (y >= H - R ? H - R : null);
  if (cx === null || cy === null) return true;
  return (x - cx) ** 2 + (y - cy) ** 2 <= R * R;
}

// Distancia (px) de un punto al contorno de la carta, contando las puntas redondeadas.
function outlineDist(x, y) {
  const dx = Math.min(x, W - 1 - x), dy = Math.min(y, H - 1 - y), R = CORNER_R;
  if (dx < R && dy < R) return R - Math.hypot(R - dx, R - dy);
  return Math.min(dx, dy);
}

// ---------- Blanqueado ----------
// Antes: "píxel claro y gris cerca del canto" = blanqueado. Fallaba con bordes plateados y con cartas cuyo
// diseño es claro junto al canto (p. ej. Pikachu ex 149 de 30th Celebration). Ahora un píxel cuenta solo si
// es MÁS blanco que el color normal del borde en ese mismo lugar (medido un poco más adentro, donde el
// desgaste no llega) y, si se conoce la imagen oficial de la carta, si ahí la oficial NO es clara.
const WEAR_D = 8;                        // franja junto al canto donde aparece el desgaste
const BASE_D0 = 10, BASE_D1 = 18;       // franja de referencia (color normal del borde)
const wearCache = new WeakMap();

function chroma(d, i) { return Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); }

// Marca con 1 los píxeles "más blancos de lo normal" en la franja del canto.
function wearCandidates(d) {
  const flags = new Uint8Array(W * H);
  const C = 16, cols = Math.ceil(W / C), rows = Math.ceil(H / C);
  const baseMemo = new Map();
  const baseOf = (cx, cy) => {
    const key = cy * cols + cx;
    if (baseMemo.has(key)) return baseMemo.get(key);
    const R = [], G = [], B = [];
    for (let y = Math.max(0, cy * C - 10); y < Math.min(H, cy * C + C + 10); y++)
      for (let x = Math.max(0, cx * C - 10); x < Math.min(W, cx * C + C + 10); x++) {
        const od = outlineDist(x, y);
        if (od < BASE_D0 || od > BASE_D1) continue;
        const i = (y * W + x) * 4; R.push(d[i]); G.push(d[i + 1]); B.push(d[i + 2]);
      }
    let b = null;
    if (R.length) { const md = a => a.sort((p, q) => p - q)[a.length >> 1]; b = [md(R), md(G), md(B)]; }
    baseMemo.set(key, b); return b;
  };
  for (let y = 0; y < H; y++) {
    const edgeRow = y < WEAR_D + CORNER_R || y >= H - WEAR_D - CORNER_R;
    for (let x = 0; x < W; x++) {
      if (!edgeRow && x >= WEAR_D && x < W - WEAR_D) { x = W - WEAR_D - 1; continue; }
      const od = outlineDist(x, y);
      if (od < 0 || od >= WEAR_D) continue;
      const i = (y * W + x) * 4;
      if (!isWhitish(d, i)) continue;
      const b = baseOf(Math.floor(x / C), Math.floor(y / C));
      if (!b) { flags[y * W + x] = 1; continue; }
      const bl = 0.299 * b[0] + 0.587 * b[1] + 0.114 * b[2], bc = Math.max(...b) - Math.min(...b);
      const baseClara = (b[0] + b[1] + b[2]) / 3 > 165 && bc < 45;     // borde plateado / blanco
      if (!baseClara || (lum(d, i) - bl > 35 && chroma(d, i) < 30)) flags[y * W + x] = 1;
    }
  }
  return flags;
}

function dilate(m, r) {
  const out = new Uint8Array(W * H), tmp = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { let last = -1e9; for (let x = 0; x < W; x++) { if (m[y * W + x]) last = x; if (x - last <= r) tmp[y * W + x] = 1; } last = 1e9; for (let x = W - 1; x >= 0; x--) { if (m[y * W + x]) last = x; if (last - x <= r) tmp[y * W + x] = 1; } }
  for (let x = 0; x < W; x++) { let last = -1e9; for (let y = 0; y < H; y++) { if (tmp[y * W + x]) last = y; if (y - last <= r) out[y * W + x] = 1; } last = 1e9; for (let y = H - 1; y >= 0; y--) { if (tmp[y * W + x]) last = y; if (last - y <= r) out[y * W + x] = 1; } }
  return out;
}

// ref: la imagen oficial de la carta, enderezada a W x H (opcional). Donde la oficial también es clara
// junto al canto, es diseño y no desgaste.
function wearFlags(d, ref, mesa) {
  const hit = wearCache.get(d);
  const mk = mesa ? mesa.map(Math.round).join(',') : '';
  if (hit && hit.ref === (ref || null) && hit.mk === mk) return hit.flags;
  const flags = wearCandidates(d);
  // Recorte unos px afuera (o un poco girado): en ese lado entra una tira o cuña de mesa que, en mesa
  // clara, parecería blanqueado. En la carta enderezada el canto real es una RECTA: por cada lado se mide,
  // a lo largo del lado, cuántos px marcados hay desde el canto hacia adentro y se ajusta una recta por
  // consenso (un desgaste puntual queda fuera del consenso). Lo que queda por fuera de esa recta es mesa.
  {
    const cut = [];
    for (let k = 0; k < 4; k++) {                  // 0 izq 1 der 2 arriba 3 abajo
      const horiz = k >= 2, len = horiz ? W : H, P = [];
      const at = (u, t) => { const x = horiz ? u : (k === 0 ? t : W - 1 - t), y = horiz ? (k === 2 ? t : H - 1 - t) : u; return y * W + x; };
      for (let j = 0; j < 60; j++) {
        const u = Math.round(EDGE_SKIP + (len - 2 * EDGE_SKIP - 1) * j / 59);
        let t = 0; while (t < 14 && flags[at(u, t)]) t++;
        P.push([u, t]);
      }
      let best = { n: 0, a: 0, b: 0 };
      for (let i = 0; i < P.length; i++) for (let j = i + 10; j < P.length; j += 3) {
        const b = (P[j][1] - P[i][1]) / (P[j][0] - P[i][0]), a = P[i][1] - b * P[i][0];
        let n = 0; for (const [u, t] of P) if (Math.abs(t - (a + b * u)) <= 1) n++;
        if (n > best.n) best = { n, a, b };
      }
      cut.push(best.n >= 30 ? best : null);
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x; if (!flags[p]) continue;
      for (let k = 0; k < 4; k++) {
        const c = cut[k]; if (!c) continue;
        const horiz = k >= 2, u = horiz ? x : y, t = horiz ? (k === 2 ? y : H - 1 - y) : (k === 0 ? x : W - 1 - x);
        const lim = c.a + c.b * u;
        if (lim >= 0.5 && t < lim + 0.5) { flags[p] = 0; break; }
      }
    }
  }
  // Mesa clara: el píxel más externo es mezcla de carta y mesa (desenfoque, recorte sub-píxel): no se usa.
  if (mesa && (mesa[0] + mesa[1] + mesa[2]) / 3 > 140) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (flags[y * W + x] && outlineDist(x, y) < 1) flags[y * W + x] = 0;
  }
  if (ref) {
    const refMask = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const od = outlineDist(x, y); if (od < -2 || od > WEAR_D + 2) continue;
      const i = (y * W + x) * 4;
      if ((ref[i] + ref[i + 1] + ref[i + 2]) / 3 > 150 && chroma(ref, i) < 60) refMask[y * W + x] = 1;
    }
    const near = dilate(refMask, 4);          // margen por si el recorte no calza al píxel con la oficial
    for (let p = 0; p < W * H; p++) if (near[p]) flags[p] = 0;
  }
  wearCache.set(d, { ref: ref || null, mk, flags });
  return flags;
}

// ---------- Blanqueado v2: desgaste blanco a lo largo de TODO el contorno ----------
// Lo de antes solo contaba píxeles casi blancos y pedía que >5 % de un tramo lo fuera: no veía los
// puntitos ni el blanqueado fino (en la foto se mezcla con el color del borde: amarillo pálido, celeste
// grisáceo). Ahora se recorre el contorno (lados + puntas redondeadas) a 0–7 px de profundidad y cada
// punto se compara con el MISMO borde a la misma profundidad unos milímetros más allá: lo que está
// claramente más blanco (más claro y menos colorido) que su vecindario es desgaste, aunque no sea blanco
// puro. Cada mancha conectada con el canto es un defecto con su largo y profundidad en mm.
const DESG_T = 7, DESG_C0 = 9, DESG_C1 = 14, MM_PX = 63 / 600;   // 1–6: donde aparece el desgaste · 9–14: control (más adentro)
const desgCache = new WeakMap();
function contornoCarta() {
  // recorrido del contorno redondeado, 1 px por paso: [x, y, nx, ny, zona]
  const R = CORNER_R, X1 = W - 1, Y1 = H - 1, P = [];
  const recta = (x0, y0, x1, y1, nx, ny, z) => { const L = Math.hypot(x1 - x0, y1 - y0); for (let k = 0; k < L; k++) P.push([x0 + (x1 - x0) * k / L, y0 + (y1 - y0) * k / L, nx, ny, z]); };
  const arco = (cx, cy, a0, z) => { const n = Math.round(R * Math.PI / 2); for (let k = 0; k < n; k++) { const a = a0 + (Math.PI / 2) * k / n, c = Math.cos(a), s = Math.sin(a); P.push([cx + R * c, cy + R * s, -c, -s, z]); } };
  recta(R, 0, X1 - R, 0, 0, 1, 'top'); arco(X1 - R, R, -Math.PI / 2, 'TR');
  recta(X1, R, X1, Y1 - R, -1, 0, 'right'); arco(X1 - R, Y1 - R, 0, 'BR');
  recta(X1 - R, Y1, R, Y1, 0, -1, 'bottom'); arco(R, Y1 - R, Math.PI / 2, 'BL');
  recta(0, Y1 - R, 0, R, 1, 0, 'left'); arco(R, R, Math.PI, 'TL');
  return P;
}
let contornoMemo = null;
// ¿El tramo s0..s1 del contorno, en la franja de control (0,9–1,5 mm adentro), está aclarado como por un
// velo de luz respecto de la misma franja a los lados? (proporción hacia el blanco pareja en R, G y B y < 0,85)
// canto=true: compara el filo (0,1–0,5 mm) con la franja de control del mismo tramo (raya de luz en el canto)
function veloBlanco(d, P, N, s0, s1, canto = false) {
  const px = (x, y) => { const i = (Math.max(0, Math.min(H - 1, Math.round(y))) * W + Math.max(0, Math.min(W - 1, Math.round(x)))) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const media = (ss, t0 = DESG_C0, t1 = DESG_C1) => { const a = [0, 0, 0]; let n = 0; for (const s of ss) { const [x, y, nx, ny] = P[((s % N) + N) % N]; for (let t = t0; t <= t1; t += t1 - t0 > 5 ? 2 : 1) { const c = px(x + nx * t, y + ny * t); a[0] += c[0]; a[1] += c[1]; a[2] += c[2]; n++; } } return n ? a.map(v => v / n) : null; };
  const dentro = [], fuera = [];
  for (let s = s0; s <= s1; s++) dentro.push(s);
  for (let k = 25; k <= 110; k += 3) { fuera.push(s0 - k); fuera.push(s1 + k); }
  const c = canto ? media(dentro, 1, 5) : media(dentro), b = canto ? media(dentro) : media(fuera);
  if (!c || !b) return false;
  const a = [0, 1, 2].map(ch => (c[ch] - b[ch]) / Math.max(12, 255 - b[ch]));
  return Math.min(...a) > 0.05 && Math.max(...a) < 0.85 && Math.max(...a) - Math.min(...a) < 0.25;
}
function residuoContorno(d) {
  const P = contornoMemo || (contornoMemo = contornoCarta()), N = P.length;
  const px = (x, y, c) => { x = Math.max(0, Math.min(W - 1.001, x)); y = Math.max(0, Math.min(H - 1.001, y)); const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * W + x0) * 4 + c;
    return d[i] * (1 - fx) * (1 - fy) + d[i + 4] * fx * (1 - fy) + d[i + W * 4] * (1 - fx) * fy + d[i + W * 4 + 4] * fx * fy; };
  const T = DESG_C1;
  const wv = new Float32Array(N * (T + 1)), lu = new Float32Array(N * (T + 1));
  for (let s = 0; s < N; s++) { const [x, y, nx, ny] = P[s]; for (let t = 0; t <= T; t++) {
    const r = px(x + nx * t, y + ny * t, 0), g = px(x + nx * t, y + ny * t, 1), b = px(x + nx * t, y + ny * t, 2);
    const l = 0.299 * r + 0.587 * g + 0.114 * b, ch = Math.max(r, g, b) - Math.min(r, g, b);
    wv[t * N + s] = l - 0.6 * ch; lu[t * N + s] = l; } }
  // referencia: percentil 30 de la "blancura" en ±100 px del contorno, a la misma profundidad
  const PASO = 8, VEN = 100, res = new Float32Array(N * (T + 1)), resL = new Float32Array(N * (T + 1));
  for (let t = 0; t <= T; t++) {
    const bw = [], bl = [];
    for (let s = 0; s < N + PASO; s += PASO) {
      const a = [], al = [];
      for (let k = -VEN; k <= VEN; k += 2) { const j = ((s + k) % N + N) % N; a.push(wv[t * N + j]); al.push(lu[t * N + j]); }
      a.sort((p, q) => p - q); al.sort((p, q) => p - q);
      bw.push(a[Math.floor(a.length * 0.3)]); bl.push(al[Math.floor(al.length * 0.3)]);
    }
    for (let s = 0; s < N; s++) { const k = Math.floor(s / PASO), f = s / PASO - k;
      res[t * N + s] = wv[t * N + s] - (bw[k] * (1 - f) + bw[k + 1] * f);
      resL[t * N + s] = lu[t * N + s] - (bl[k] * (1 - f) + bl[k + 1] * f); }
  }
  // color (saturación) respecto de la mediana del lugar: el blanqueado siempre DESATURA
  const resC = new Float32Array(N * (T + 1));
  for (let t = 0; t <= DESG_T; t++) {
    const bc = [];
    for (let s = 0; s < N + PASO; s += PASO) { const a = []; for (let k = -VEN; k <= VEN; k += 2) { const j = ((s + k) % N + N) % N; a.push((lu[t * N + j] - wv[t * N + j]) / 0.6); } a.sort((p, q) => p - q); bc.push(a[a.length >> 1]); }
    for (let s = 0; s < N; s++) { const k = Math.floor(s / PASO), f = s / PASO - k; resC[t * N + s] = (lu[t * N + s] - wv[t * N + s]) / 0.6 - (bc[k] * (1 - f) + bc[k + 1] * f); }
  }
  return { P, N, res, resL, resC, lu };
}
// d: carta enderezada W×H; ref (opcional): imagen oficial enderezada (lo claro que también está en la
// oficial es diseño, no desgaste). Devuelve las manchas: { zona, s0, s1, largo, prof, area, pico, x, y, mm }
// Recorte que se pasó del canto: en ese tramo entra un hilo de MESA que, más clara que el borde, parecería
// blanqueado. Por cada punto del contorno se cuenta cuántos px desde afuera se parecen a la mesa, y por
// cada lado se ajusta una RECTA por consenso (un puntito de desgaste no la mueve; un recorte corrido sí).
// Lo que queda por fuera de esa recta es mesa, no desgaste.
function fugaMesa(d, P, N, mesa) {
  const fuga = new Float32Array(N);
  if (!mesa) return fuga;
  const px = (x, y) => { const i = (Math.max(0, Math.min(H - 1, Math.round(y))) * W + Math.max(0, Math.min(W - 1, Math.round(x)))) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const tc = new Float32Array(N);
  for (let s = 0; s < N; s++) {
    const [x, y, nx, ny] = P[s], borde = px(x + nx * 6, y + ny * 6);
    let t = 0;
    while (t < 5) { const c = px(x + nx * t, y + ny * t); if (dist(c, mesa) < 75 && dist(c, mesa) < 0.6 * dist(c, borde)) t++; else break; }
    tc[s] = t;
  }
  // por zona: recta (lados) o constante (puntas), por consenso
  const zonas = {};
  for (let s = 0; s < N; s++) (zonas[P[s][4]] = zonas[P[s][4]] || []).push(s);
  for (const [z, ss] of Object.entries(zonas)) {
    // puntas: la cuña de mesa cambia de grosor a lo largo del arco → mediana local (±6 px)
    if (z.length === 2) { ss.forEach((s, k) => { const v = ss.slice(Math.max(0, k - 6), k + 7).map(q => tc[q]).sort((a, b) => a - b); fuga[s] = v[v.length >> 1]; }); continue; }
    let best = { n: -1, a: 0, b: 0 };
    for (let i = 0; i < ss.length; i += 7) for (let j = i + 40; j < ss.length; j += 11) {
      const b = (tc[ss[j]] - tc[ss[i]]) / (j - i), a = tc[ss[i]] - b * i;
      let n = 0; for (let k = 0; k < ss.length; k += 2) if (Math.abs(tc[ss[k]] - (a + b * k)) <= 0.6) n++;
      if (n > best.n) best = { n, a, b };
    }
    ss.forEach((s, k) => { fuga[s] = Math.max(0, best.a + best.b * k); });
  }
  return fuga;
}
function desgasteBorde(d, ref, mesa) {
  const hit = desgCache.get(d), mk = mesa ? mesa.map(Math.round).join(',') : '';
  if (hit && hit.ref === (ref || null) && hit.mk === mk) return hit.out;
  const { P, N, res, resL, resC, lu } = residuoContorno(d);
  const fuga = fugaMesa(d, P, N, mesa);
  const rr0 = ref ? residuoContorno(ref) : null;
  // la oficial nunca calza al píxel con la foto: lo claro de la oficial cuenta en ±4 px a lo largo y ±2 hacia adentro
  let rr = null;
  if (rr0) {
    const a = new Float32Array(rr0.res.length), b = new Float32Array(rr0.res.length);
    for (let t = 0; t <= DESG_T; t++) for (let s = 0; s < N; s++) { let m = -1e9; for (let k = -4; k <= 4; k++) m = Math.max(m, rr0.res[t * N + ((s + k) % N + N) % N]); a[t * N + s] = m; }
    for (let t = 0; t <= DESG_T; t++) for (let s = 0; s < N; s++) { let m = -1e9; for (let u = Math.max(0, t - 2); u <= Math.min(DESG_T, t + 2); u++) m = Math.max(m, a[u * N + s]); b[t * N + s] = m; }
    rr = { res: b };
  }
  // ruido de la foto (robusto) por profundidad → umbral
  const umbral = [];
  for (let t = 0; t <= DESG_T; t++) {
    const a = []; for (let s = 0; s < N; s += 3) a.push(Math.abs(res[t * N + s]));
    a.sort((p, q) => p - q); umbral.push(Math.max(24, 4.5 * 1.4826 * a[a.length >> 1]));
  }
  // textura del borde (brillos, holo, puntos impresos): manchas claras también MÁS ADENTRO (franja de
  // control, 0,9–1,5 mm), donde el desgaste no llega. Se miden esas manchas: en el canto solo cuenta lo
  // que sea claramente más grande que la textura que la carta ya tiene impresa ahí cerca.
  const NC = DESG_C1 - DESG_C0 + 1, cf = new Uint8Array(N * NC);
  for (let t = DESG_C0; t <= DESG_C1; t++) {
    const a = []; for (let s = 0; s < N; s += 3) a.push(Math.abs(res[t * N + s]));
    a.sort((p, q) => p - q); const u = Math.max(24, 4.5 * 1.4826 * a[a.length >> 1]);
    for (let s = 0; s < N; s++) if (res[t * N + s] > u && resL[t * N + s] > 12) cf[(t - DESG_C0) * N + s] = 1;
  }
  const texMax = new Float32Array(N);          // área de la mayor mancha de textura en ±150 px
  { const vc = new Uint8Array(cf.length), grandes = [];
    for (let i0 = 0; i0 < cf.length; i0++) {
      if (!cf[i0] || vc[i0]) continue;
      const pila = [i0]; vc[i0] = 1; let n = 0, sc = i0 % N;
      while (pila.length) { const i = pila.pop(); n++; const t = Math.floor(i / N), s = i % N;
        for (let dt = -1; dt <= 1; dt++) for (let ds = -1; ds <= 1; ds++) { const t2 = t + dt; if (t2 < 0 || t2 >= NC) continue; const j = t2 * N + ((s + ds) % N + N) % N; if (cf[j] && !vc[j]) { vc[j] = 1; pila.push(j); } } }
      if (n >= 3) grandes.push([sc, n]);
    }
    for (const [sc, n] of grandes) for (let k = -150; k <= 150; k++) { const s = ((sc + k) % N + N) % N; if (n > texMax[s]) texMax[s] = n; }
    // una sola mancha aislada (un logo, una letra) no es textura: hacen falta varias cerca
    const cuenta = new Uint16Array(N); for (const [sc] of grandes) for (let k = -150; k <= 150; k++) cuenta[((sc + k) % N + N) % N]++;
    for (let s = 0; s < N; s++) if (cuenta[s] < 4) texMax[s] = 0;
  }
  // CANTO ILUMINADO: una raya de luz pegada al canto (la luz que pega en el filo, el brillo de una funda)
  // aclara el filo de forma pareja a lo largo de casi todo un lado. El blanqueado real nunca es así de
  // parejo y largo. Si más de la mitad de un lado tiene el filo claramente más claro que el borde de color
  // de detrás (0,9–1,5 mm), ese lado se toma como luz: no se marca desgaste ahí y se avisa.
  const ladoLuz = {};
  { const zs = {}; for (let s = 0; s < N; s++) { const z = P[s][4]; if (z.length > 2) (zs[z] = zs[z] || []).push(s); }
    for (const [z, ss] of Object.entries(zs)) {
      let n = 0;
      for (const s of ss) {
        let a = 0, b = 0; for (let t = 1; t <= 5; t++) a += lu[t * N + s]; for (let t = DESG_C0; t <= DESG_C1; t++) b += lu[t * N + s];
        const da = a / 5, db = b / (DESG_C1 - DESG_C0 + 1);
        if (da - db > 22 || (da - db > 10 && (da - db) / Math.max(12, 255 - db) > 0.2)) n++;   // borde amarillo: ya es claro
      }
      if (n > 0.5 * ss.length) ladoLuz[z] = true;
    } }
  const flag = new Uint8Array(N * (DESG_T + 1));
  for (let t = 1; t <= DESG_T - 1; t++) for (let s = 0; s < N; s++) {
    const i = t * N + s;
    if (fuga[s] >= 0.5 && t < fuga[s] + 1.5) continue;            // mesa que entró por el recorte
    if (res[i] > umbral[t] && resL[i] > 12 && !(rr && rr.res[i] > umbral[t] * 0.5)) flag[i] = 1;
  }
  // manchas conectadas (el contorno es circular)
  const vis = new Uint8Array(flag.length), out = [], luz = [];
  for (let i0 = 0; i0 < flag.length; i0++) {
    if (!flag[i0] || vis[i0]) continue;
    const pila = [i0]; vis[i0] = 1; const pts = [];
    while (pila.length) { const i = pila.pop(); pts.push(i); const t = Math.floor(i / N), s = i % N;
      for (let dt = -1; dt <= 1; dt++) for (let ds = -1; ds <= 1; ds++) { const t2 = t + dt; if (t2 < 1 || t2 > DESG_T - 1) continue; const j = t2 * N + ((s + ds) % N + N) % N; if (flag[j] && !vis[j]) { vis[j] = 1; pila.push(j); } } }
    const ts = pts.map(i => Math.floor(i / N)), ss = pts.map(i => i % N);
    if (Math.min(...ts) > 2 || pts.length < 2) continue;              // tiene que nacer en el canto
    // largo a lo largo del contorno (cuidando el cruce del 0)
    const orden = [...new Set(ss)].sort((p, q) => p - q);
    let s0 = orden[0], s1 = orden[orden.length - 1];
    if (s1 - s0 > N / 2) { let gap = 0, at = 0; for (let k = 1; k < orden.length; k++) if (orden[k] - orden[k - 1] > gap) { gap = orden[k] - orden[k - 1]; at = k; } s0 = orden[at]; s1 = orden[at - 1] + N; }
    const pico = Math.max(...pts.map(i => res[i] / umbral[Math.floor(i / N)]));
    if (pico < 1.3 && pts.length < 4) continue;
    // en un borde con textura, un brillito impreso es igual a un puntito: solo cuenta lo claramente
    // más grande que un brillo y pegado al canto
    // sin la oficial no se sabe qué es dibujo: un dibujo de color que toca el canto es MÁS saturado que
    // lo de al lado; el blanqueado (cartón blanco) es igual o menos saturado
    if (!ref && pts.reduce((a, i) => a + resC[i], 0) / pts.length > 12) continue;
    const tex = Math.max(...ss.map(s => texMax[s]));
    if (tex && (pts.length <= 1.5 * tex || Math.min(...ts) > 1)) continue;
    { const zl = {}; for (const s of ss) zl[P[s][4]] = (zl[P[s][4]] || 0) + 1;
      const zm = Object.entries(zl).sort((p, q) => q[1] - p[1])[0][0];
      if (ladoLuz[zm] && veloBlanco(d, P, N, s0, s1, true)) { luz.push({ s0, s1, zona: zm, canto: true }); continue; } }
    // LUZ (flash, reflejo, raya de luz sobre el canto, brillo de la mica): aclara también MÁS ADENTRO
    // (franja de control, 0,9–1,5 mm), donde el desgaste no llega. El blanqueado solo aclara el filo y el
    // borde de color sigue igual justo detrás. Si detrás también está claro en una proporción parecida, es luz.
    { const blobL = pts.reduce((a, i) => a + resL[i], 0) / pts.length;
      let cs = 0, cn = 0;
      for (let q = s0; q <= s1; q++) { const sq = q % N; for (let t = DESG_C0; t <= DESG_C1; t++) { cs += resL[t * N + sq]; cn++; } }
      const ctrl = cn ? cs / cn : 0;
      // la luz es un VELO blanco parejo (cada canal se acerca al blanco en la misma proporción, sin llegar);
      // un blanqueado grande que llega hasta la franja de control es blanco pleno: ése sí cuenta
      if (ctrl > 8 && ctrl > 0.4 * blobL && veloBlanco(d, P, N, s0, s1)) { luz.push({ s0, s1, zona: P[Math.round((s0 + s1) / 2) % N][4] }); continue; } }
    const sm = Math.round((s0 + s1) / 2) % N, [x, y, nx, ny] = P[sm];
    const zonas = {}; for (const s of ss) zonas[P[s][4]] = (zonas[P[s][4]] || 0) + 1;
    const zona = Object.entries(zonas).sort((p, q) => q[1] - p[1])[0][0];
    const largo = s1 - s0 + 1, prof = Math.max(...ts) + 1;
    out.push({ zona, s0, s1, largo, prof, area: pts.length, pico, x: (x + nx * 2) / W, y: (y + ny * 2) / H,
      mm: { largo: +(largo * MM_PX).toFixed(1), prof: +(prof * MM_PX).toFixed(1) } });
  }
  // cuánto del contorno tiene borde con textura (brillos/holo): ahí el puntito chico no se distingue
  let conTex = 0; for (let s = 0; s < N; s++) if (texMax[s]) conTex++;
  out.textura = conTex / N;
  out.luz = luz;          // tramos descartados por ser luz (para avisar: "ahí había un brillo")
  desgCache.set(d, { ref: ref || null, mk, out });
  return out;
}
// gravedad de un conjunto de manchas de una zona → fracción equivalente (para bandScore / approx)
// leve = puntito (≤ 0,8 mm de largo y poca área); grave = más grande. 1 leve → 9; 2+ leves o 1 grave → 8;
// mucho largo blanqueado → 7, 6, 5.
function fraccionDesgaste(ms, esquina) {
  if (!ms.length) return 0;
  const leve = m => m.largo <= 8 && m.area <= 12;
  const tot = ms.reduce((a, m) => a + m.largo, 0), graves = ms.filter(m => !leve(m));
  if (esquina) {
    const arco = CORNER_R * Math.PI / 2, cubre = tot / arco, hondo = Math.max(...ms.map(m => m.prof));
    if (cubre > 0.5 || hondo >= 5) return 0.25;
    if (cubre > 0.25 || hondo >= 4) return 0.12;
    return graves.length || ms.length >= 2 ? 0.06 : 0.03;
  }
  if (tot > 250) return 0.4; if (tot > 120) return 0.25; if (tot > 40) return 0.12;
  return graves.length || ms.length >= 2 ? 0.06 : 0.03;
}

function cornerWhitening(d, corner, ref, mesa) {
  return fraccionDesgaste(desgasteBorde(d, ref, mesa).filter(m => m.zona === corner), true);
}

function edgeWhitening(d, side, ref, mesa) {
  return fraccionDesgaste(desgasteBorde(d, ref, mesa).filter(m => m.zona === side), false);
}

// Contraste local dentro de la ilustración. Señal débil: mezcla arañazos con detalle del arte.
function surfaceNoise(d, rect) {
  let tot = 0, noisy = 0;
  for (let y = rect.y1 + 1; y < rect.y2 - 1; y++) {
    for (let x = rect.x1 + 1; x < rect.x2 - 1; x++) {
      const i = (y * W + x) * 4;
      const nb = (lum(d, i - 4) + lum(d, i + 4) + lum(d, i - W * 4) + lum(d, i + W * 4)) / 4;
      tot++;
      if (Math.abs(lum(d, i) - nb) > 40) noisy++;
    }
  }
  return tot ? noisy / tot : 0;
}

// Calidad de la foto antes de confiar en el análisis.
// ref (opcional): imagen oficial enderezada. Un píxel muy claro solo es reflejo si en la oficial ahí no es claro
// (las cartas con mucho blanco en el dibujo daban un aviso de reflejo falso).
function qualityCheck(d, ref) {
  const L = new Float32Array(W * H);
  let sum = 0, glare = 0, cardPx = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const v = lum(d, i * 4);
      L[i] = v;
      if (!inCornerMask(x, y)) continue;
      cardPx++; sum += v;
      if (v >= 240 && !(ref && lum(ref, i * 4) >= 190)) glare++;
    }
  }
  const mean = sum / Math.max(1, cardPx);
  const glareFrac = glare / Math.max(1, cardPx);
  let s = 0, s2 = 0, n = 0;
  for (let y = Math.round(H * 0.2); y < Math.round(H * 0.8); y += 2) {
    for (let x = Math.round(W * 0.15); x < Math.round(W * 0.85); x += 2) {
      const i = y * W + x;
      const lap = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - W] - L[i + W];
      s += lap; s2 += lap * lap; n++;
    }
  }
  const lapVar = n ? s2 / n - (s / n) ** 2 : 0;
  const issues = [];
  if (mean < 50) issues.push({ code: 'oscura', msg: 'Foto muy oscura. Mejora la luz y repite.' });
  if (mean > 215) issues.push({ code: 'sobreexpuesta', msg: 'Foto sobreexpuesta. Baja la exposición y repite.' });
  if (glareFrac > 0.02) issues.push({ code: 'reflejo', msg: 'Reflejo de luz sobre la carta. Usa luz difusa y no el flash directo. (Si la carta tiene borde blanco, este aviso puede ser falso.)' });
  if (lapVar < 60) issues.push({ code: 'borrosa', msg: 'Foto borrosa. Mantén el celular firme y espera a que enfoque.' });
  return { mean, glareFrac, lapVar, issues };
}

// ---------- Borde interior (para el centrado) ----------
// Busca dónde termina el borde de color uniforme de la carta en cada lado (izq., der., arriba, abajo).
// Recorre varias líneas desde el borde hacia dentro y toma la mediana. Devuelve porcentajes
// { iL, iR, iT, iB } como los deslizadores, o null si no lo distingue con claridad.
const FRAME_FALLBACK = { iL: 5, iR: 5, iT: 4.5, iB: 4.5 };

function detectFrame(d) {
  const px = (x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const median = a => { const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
  // side: dirección de recorrido. len = medida perpendicular (W o H) para pasar a %.
  const sides = {
    iL: { len: W, at: (k, t) => px(k, t) },
    iR: { len: W, at: (k, t) => px(W - 1 - k, t) },
    iT: { len: H, at: (k, t) => px(t, k) },
    iB: { len: H, at: (k, t) => px(t, H - 1 - k) },
  };
  const out = {};
  for (const [key, s] of Object.entries(sides)) {
    const span = key === 'iL' || key === 'iR' ? H : W;     // a lo largo del lado
    const found = [];
    const NL = 25;
    for (let j = 0; j < NL; j++) {
      const t = Math.round(span * (0.18 + j * 0.64 / (NL - 1)));
      // Color del borde: franja fina pegada al canto (0,5 %–1,1 %): así no la pisan los textos impresos
      // sobre el borde (copyright, número) que suelen ir un poco más adentro.
      const k0 = Math.max(2, Math.round(s.len * 0.005)), k1 = Math.max(k0 + 3, Math.round(s.len * 0.011)), kMax = Math.round(s.len * 0.2);
      const ref = [0, 0, 0];
      for (let k = k0; k <= k1; k++) { const c = s.at(k, t); ref[0] += c[0]; ref[1] += c[1]; ref[2] += c[2]; }
      const n = k1 - k0 + 1; ref[0] /= n; ref[1] /= n; ref[2] /= n;
      let irregular = 0;
      for (let k = k0; k <= k1; k++) if (dist(s.at(k, t), ref) > 45) irregular++;
      if (irregular > n / 4) continue;
      // El borde interior es donde empieza el dibujo y SIGUE siendo distinto del borde. Un texto impreso
      // sobre el borde dura pocos px y vuelve el color del borde: eso no cuenta.
      for (let k = k1 + 1; k < kMax - 14; k++) {
        if (dist(s.at(k, t), ref) <= 70 || dist(s.at(k + 1, t), ref) <= 70) continue;
        let diff = 0; for (let q = 0; q < 14; q++) if (dist(s.at(k + q, t), ref) > 45) diff++;
        if (diff >= 12) { found.push(k); break; }
      }
    }
    if (found.length < 10) return null;                     // la mayoría de líneas debe coincidir
    // el valor que más se repite (con tolerancia de 1 %), no el primero
    let best = null;
    for (const v of found) {
      const near = found.filter(u => Math.abs(u - v) <= s.len * 0.01);
      if (!best || near.length > best.length) best = near;
    }
    if (best.length < 8) return null;
    const m = median(best);
    out[key] = +(m / s.len * 100).toFixed(1);
  }
  return out;
}

// v52 — CARTAS SIN BORDE (Mew RGB del 30 aniversario y otras con el dibujo hasta el canto). No hay un borde
// liso que medir: la franja pegada al canto es dibujo (tramado, puntos, rayas). Lo que se mide es la LÍNEA
// FINA del marco impreso (en el Mew RGB, roja, verde o azul): su distancia al canto en cada lado.
// sinBordeLiso(base): ¿la franja de 0,5–2 % junto al canto es irregular en casi todos los lados?
function sinBordeLiso(d) {
  const px = (x, y) => { const i = (y * W + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  let lados = 0; const fr = [];
  for (const k of ['L', 'R', 'T', 'B']) {
    const len = k === 'L' || k === 'R' ? W : H, span = k === 'L' || k === 'R' ? H : W;
    const at = (n, t) => k === 'L' ? px(n, t) : k === 'R' ? px(W - 1 - n, t) : k === 'T' ? px(t, n) : px(t, H - 1 - n);
    const n0 = Math.max(3, Math.round(len * 0.006)), n1 = Math.round(len * 0.02), vals = [];
    for (let j = 0; j < 60; j++) { const t = Math.round(span * (0.15 + 0.7 * j / 59)); for (let n = n0; n <= n1; n++) vals.push(at(n, t)); }
    const med = [0, 1, 2].map(c => vals.map(v => v[c]).sort((a, b) => a - b)[vals.length >> 1]);
    const irr = vals.filter(v => dist(v, med) > 40).length / vals.length;
    fr.push(+irr.toFixed(2)); if (irr >= 0.16) lados++;
  }
  return { sinBorde: lados >= 3, fr };
}
// ¿Lo medido como borde es un borde de verdad? En una carta con borde, la franja entre el canto y el fin del
// borde es de OTRO color que el dibujo de adentro. En una carta sin borde (Mew RGB, arte hasta el canto) lo
// que la medida tomó por "borde" es el mismo dibujo a los dos lados. frame en % ({iL,iR,iT,iB}).
// Devuelve cuántos lados tienen un borde distinto del dibujo.
function bordeDistinto(d, frame) {
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  let n = 0; const difs = {};
  for (const k of ['iL', 'iR', 'iT', 'iB']) {
    const len = k === 'iL' || k === 'iR' ? W : H, span = k === 'iL' || k === 'iR' ? H : W, f = frame[k] / 100 * len;
    const idx = (m, t) => (k === 'iL' ? t * W + m : k === 'iR' ? t * W + (W - 1 - m) : k === 'iT' ? m * W + t : (H - 1 - m) * W + t) * 4;
    const toma = (a, z) => { const v = [[], [], []]; for (let m = Math.max(1, Math.round(a)); m <= Math.round(z); m++) for (let j = 0; j < 50; j++) { const t = Math.round(span * (0.15 + 0.7 * j / 49)), i = idx(m, t); v[0].push(d[i]); v[1].push(d[i + 1]); v[2].push(d[i + 2]); } return v.map(x => x.sort((p, q) => p - q)[x.length >> 1] || 0); };
    if (f < 0.012 * len + 3) { difs[k] = 0; continue; }
    const banda = toma(0.008 * len, f - 0.004 * len - 1), adentro = toma(f + 0.004 * len + 1, f + 0.03 * len);
    difs[k] = dist(banda, adentro); if (difs[k] >= 45) n++;
  }
  return { n, difs };
}
// La línea del marco en cada lado: una raya fina (distinta de lo que tiene a los dos lados) paralela al canto
// en el primer 9 % de la carta, que aparece en buena parte del lado. Devuelve el marco en % (al centro de la
// línea) y cuánto la respalda cada lado.
function marcoPorLinea(d) {
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const res = {}, colores = [];
  for (const k of ['iL', 'iR', 'iT', 'iB']) {
    const len = k === 'iL' || k === 'iR' ? W : H, span = k === 'iL' || k === 'iR' ? H : W, kMax = Math.round(len * 0.09), NB = 28;
    const idx = (n, t) => (k === 'iL' ? t * W + n : k === 'iR' ? t * W + (W - 1 - n) : k === 'iT' ? n * W + t : (H - 1 - n) * W + t) * 4;
    const bandas = [];
    for (let b = 0; b < NB; b++) {
      const t0 = Math.round(span * (0.12 + 0.76 * b / NB)), t1 = Math.round(span * (0.12 + 0.76 * (b + 1) / NB)), P = [];
      for (let n = 0; n <= kMax + 6; n++) { const o = [0, 0, 0]; for (let t = t0; t < t1; t++) { const i = idx(n, t); o[0] += d[i]; o[1] += d[i + 1]; o[2] += d[i + 2]; } P.push(o.map(v => v / (t1 - t0))); }
      const avg = (a, z) => { const o = [0, 0, 0]; for (let n = a; n <= z; n++) { o[0] += P[n][0]; o[1] += P[n][1]; o[2] += P[n][2]; } return o.map(v => v / (z - a + 1)); };
      const raya = [], picos = [];
      for (let n = 0; n <= kMax; n++) {
        if (n < 6) { raya.push(0); continue; }
        const c = avg(n - 1, n + 1); raya.push(Math.min(dist(c, avg(n - 6, n - 3)), dist(c, avg(n + 3, n + 6))));
      }
      for (let n = 7; n < kMax; n++) if (raya[n] >= 30 && raya[n] >= raya[n - 1] && raya[n] > raya[n + 1]) picos.push({ n, s: raya[n], c: P[n] });
      picos.sort((a, c) => c.s - a.s);
      bandas.push({ tc: (b + 0.5) / NB, picos: picos.slice(0, 4) });
    }
    const cands = [];
    for (const sl of [-6, -4, -2, 0, 2, 4, 6]) for (const bd0 of bandas) for (const p0 of bd0.picos) {
      const o = p0.n - sl * (bd0.tc - 0.5); let apoyo = 0, suma = 0; const cs = [];
      for (const bd of bandas) { const pk = bd.picos.find(p => Math.abs(p.n - (o + sl * (bd.tc - 0.5))) <= 1.5); if (pk) { apoyo++; suma += pk.n - sl * (bd.tc - 0.5); cs.push(pk.c); } }
      if (apoyo >= 0.3 * NB) cands.push({ o: suma / apoyo, sl, apoyo: apoyo / NB, col: [0, 1, 2].map(c => cs.map(v => v[c]).sort((a, b) => a - b)[cs.length >> 1]) });
    }
    // rectas distintas (la roja y la blanca de al lado son dos), las 4 de más apoyo
    cands.sort((a, c) => c.apoyo - a.apoyo);
    const rs = []; for (const c of cands) { if (rs.some(r => Math.abs(r.o - c.o) < 2.5)) continue; rs.push(c); if (rs.length >= 4) break; }
    if (!rs.length) return null;
    colores.push(rs); res[k] = len;
  }
  // la línea del marco es del MISMO color en los 4 lados (es un solo marco): se elige la combinación de una
  // recta por lado con colores parejos y más apoyo
  let mejor = null; const L = colores, keys = ['iL', 'iR', 'iT', 'iB'];
  for (const a of L[0]) for (const b of L[1]) for (const c of L[2]) for (const e of L[3]) {
    const q = [a, b, c, e], spread = Math.max(...q.flatMap((x, i) => q.slice(i + 1).map(y => dist(x.col, y.col))));
    if (spread >= 110) continue;
    const v = q.reduce((t, x) => t + x.apoyo, 0) - spread / 400;
    if (!mejor || v > mejor.v) mejor = { v, q, spread };
  }
  if (!mejor) return { frame: null, ok: false, seguro: false, parejo: false };
  const frame = {}, apoyosF = {};
  keys.forEach((k, i) => { frame[k] = +((mejor.q[i].o + 0.5) / res[k] * 100).toFixed(2); apoyosF[k] = mejor.q[i].apoyo; });
  const minA = Math.min(...Object.values(apoyosF));
  return { frame, apoyos: apoyosF, parejo: true, spread: mejor.spread, ok: minA >= 0.35, seguro: minA >= 0.55 };
}

// ---------- Centrado de precisión ----------
// Mide el ancho del borde de cada lado sobre la FOTO ORIGINAL (no sobre la copia de 600x838), con
// precisión de fracción de píxel. pts: esquinas de la carta en la foto; guess: { iL, iR, iT, iB } en %
// (de detectFrame o de la imagen oficial); tol: cuánto (%) puede alejarse el borde interior del aproximado.
// Para cada lado recorre ~40 líneas perpendiculares al canto, ubica el canto exterior y el borde interior
// como el salto de color más fuerte (interpolado entre píxeles) y toma la mediana robusta.
// margen hacia afuera donde se busca el canto (px normalizados). Si el recuadro ya está confirmado por sus
// esquinas redondas, se achica: así una raya o el filo de algo pegado a la carta (la página de un libro) no
// se toma por el canto.
let MARGEN_CANTO = 12;
function measureCentering(d, sw, sh, pts, guess, tol = 1.2, depth = 0, igual = false) {
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], pts);
  const map = (u, v) => { const den = Hm[6] * u + Hm[7] * v + 1; return [(Hm[0] * u + Hm[1] * v + Hm[2]) / den, (Hm[3] * u + Hm[4] * v + Hm[5]) / den]; };
  const bil = (x, y) => {
    // fuera de la foto (p. ej. foto ya recortada justo al canto): se usa el píxel más cercano
    // el píxel i ocupa [i, i+1): su centro está en i + 0,5
    x = Math.max(0, Math.min(sw - 1.001, x - 0.5)); y = Math.max(0, Math.min(sh - 1.001, y - 0.5));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4;
    const o = [0, 0, 0];
    for (let c = 0; c < 3; c++) o[c] = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[j + c] * (1 - fx) + d[j + 4 + c] * fx) * fy;
    return o;
  };
  const pxPer = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) / W;     // px de la foto por px normalizado
  const st = Math.min(0.5, 0.35 / pxPer);                                          // paso de muestreo (normalizado)
  const half = Math.max(2, Math.round(1.2 / pxPer / st));                          // ventana del salto (~1,2 px de foto)
  const nearK = Math.round(Math.max(2.5, 0.004 * W) / st);                          // "cerca de la estimación" 
  const sides = {
    iL: { len: W, span: H, at: (n, t) => map(n, t) },
    iR: { len: W, span: H, at: (n, t) => map(W - n, t) },
    iT: { len: H, span: W, at: (n, t) => map(t, n) },
    iB: { len: H, span: W, at: (n, t) => map(t, H - n) },
  };
  const md = a => { const c = [...a].sort((p, q) => p - q); return c[c.length >> 1]; };
  const widths = {}, spread = {}, support = {}, edgePts = {}, alts = {};
  for (const [key, S] of Object.entries(sides)) {
    edgePts[key] = [];
    const g0 = guess[key] / 100 * S.len, tl = tol / 100 * S.len;
    const OW = MARGEN_CANTO;                         // margen para un recorte algo corrido (sombra, mesa clara)
    const n0 = -OW - 2, n1 = g0 + tl + OW + 2;
    const N = Math.ceil((n1 - n0) / st);
    const lines = [];
    // perfiles de las 40 líneas (primero todos: el canto se decide mirando el lado entero)
    const perfiles = [];
    for (let j = 0; j < 40; j++) {
      const t = S.span * (0.14 + 0.72 * j / 39);
      const prof = [];
      // cada perfil promedia 5 líneas vecinas a lo largo del borde: baja el ruido de la foto sin correr el salto
      const subs = [-2, -1, 0, 1, 2].map(o => t + o * S.span * 0.004);
      for (let k = 0; k <= N; k++) {
        const o = [0, 0, 0];
        for (const tt of subs) { const [x, y] = S.at(n0 + k * st, tt); const c = bil(x, y); o[0] += c[0]; o[1] += c[1]; o[2] += c[2]; }
        prof.push([o[0] / 5, o[1] / 5, o[2] / 5]);
      }
      if (prof.length <= N) { perfiles.push(null); continue; }
      // fuerza del salto en cada posición: diferencia entre la media de antes y la de después
      const g = new Float32Array(prof.length);
      for (let k = half; k < prof.length - half; k++) {
        let a0 = 0, a1 = 0, a2 = 0, b0 = 0, b1 = 0, b2 = 0;
        for (let q = 1; q <= half; q++) { const A = prof[k - q], B = prof[k + q]; a0 += A[0]; a1 += A[1]; a2 += A[2]; b0 += B[0]; b1 += B[1]; b2 += B[2]; }
        g[k] = (Math.abs(a0 - b0) + Math.abs(a1 - b1) + Math.abs(a2 - b2)) / half;
      }
      perfiles.push({ t, prof, g });
    }
    const kOf = n => Math.round((n - n0) / st);
    // saltos fuertes cerca del recorte en cada línea (posibles cantos), sin las rayas finas
    const fuerzaDe = new Map();
    const cantos = perfiles.map(P => {
      if (!P) return [];
      const { prof, g } = P;
      const lo = Math.max(half + 1, kOf(-OW)), hi = Math.min(prof.length - half - 2, kOf(OW));
      let mxo = 0; for (let k = lo; k <= hi; k++) mxo = Math.max(mxo, g[k]);
      // una raya fina (el canto brillante de un toploader junto a la carta: oscuro, raya, oscuro) no es
      // el canto: a sus dos lados hay el mismo color
      const prom = (a, b) => { const o3 = [0, 0, 0]; let n = 0; for (let i = Math.max(0, a); i <= Math.min(prof.length - 1, b); i++) { o3[0] += prof[i][0]; o3[1] += prof[i][1]; o3[2] += prof[i][2]; n++; } return n ? o3.map(x => x / n) : null; };
      const ra = Math.round(2 / st), rb = Math.round(5 / st);
      const raya = k => { const A = prom(k - rb, k - ra), B = prom(k + ra, k + rb); return A && B && Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + Math.abs(A[2] - B[2]) < g[k] * 0.3; };
      const out = [];
      if (mxo >= 30) for (let k = lo; k <= hi; k++) {
        if (g[k] < mxo * 0.5 || g[k] < g[k - 1] || g[k] < g[k + 1] || raya(k)) continue;
        const a = g[k - 1], b = g[k], c = g[k + 1], den = a - 2 * b + c;
        const pos = n0 + (k + (den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0)) * st;
        // diferencia de color franca entre afuera y adentro (el filo de una funda o un reflejo cambia poco)
        const A = prom(k - rb, k - ra), B = prom(k + ra, k + rb);
        fuerzaDe.set(pos, A && B ? Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + Math.abs(A[2] - B[2]) : 0);
        out.push(pos);
      }
      return out;
    });
    // el canto de la carta es recto: la posición que se repite en más líneas (otra cosa que cruza
    // en diagonal, como el borde de un toploader, cambia de una línea a otra)
    let canto = null;
    {
      const todos = cantos.flat(), conAlgo = cantos.filter(c => c.length).length;
      let mejor = 0;
      const grupos = [];
      for (const v of todos) {
        let n = 0, f = 0;
        for (const c of cantos) { let bu = null; for (const u of c) if (Math.abs(u - v) <= 1.5 && (bu == null || Math.abs(u - v) < Math.abs(bu - v))) bu = u; if (bu != null) { n++; f += fuerzaDe.get(bu) || 0; } }
        grupos.push({ v, n, f: n ? f / n : 0 });
        if (n > mejor) mejor = n;
      }
      // entre las rectas que se repiten casi tanto como la que más, la de cambio de color más franco
      // (el filo de una funda blanda o una raya de luz se repiten igual, pero cambian poco el color);
      // a igualdad, la más externa
      canto = null;
      let fMax = -1;
      for (const g of grupos) if (g.n >= mejor * 0.85 && (g.f > fMax * 1.15 || (g.f >= fMax / 1.15 && g.v < canto))) { if (g.f > fMax) fMax = g.f; canto = g.v; }
      if (mejor < Math.max(6, conAlgo * 0.4)) canto = null;
    }
    for (let j = 0; j < 40; j++) {
      const P = perfiles[j];
      if (!P) continue;
      const { t, prof, g } = P;
      const peak = (lo, hi, pref) => {
        let bi = -1, bv = 0, ni = -1, nv = 0;
        for (let k = Math.max(half + 1, lo); k <= Math.min(prof.length - half - 2, hi); k++) {
          if (g[k] > bv) { bv = g[k]; bi = k; }
          if (pref != null && Math.abs(k - pref) <= nearK && g[k] > nv && g[k] >= g[k - 1] && g[k] >= g[k + 1]) { nv = g[k]; ni = k; }
        }
        // un salto nítido junto a la estimación gana a uno más fuerte pero lejano (detalle del dibujo)
        if (ni >= 0 && nv >= 30 && nv >= bv * 0.45) { bi = ni; bv = nv; }
        if (bi < 0 || bv < 30) return null;
        const a = g[bi - 1], b = g[bi], c = g[bi + 1], den = a - 2 * b + c;
        const off = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0;
        return n0 + (bi + off) * st;
      };
      // canto: el de la mayoría si esta línea lo ve; si no, el salto fuerte MÁS EXTERNO (más adentro
      // están el borde interior y el dibujo; la sombra sobre la mesa es un salto suave y no cuenta)
      let op = null;
      if (canto != null) { for (const u of cantos[j]) if (Math.abs(u - canto) <= 2.5 && (op == null || Math.abs(u - canto) < Math.abs(op - canto))) op = u; }
      else if (cantos[j].length) op = cantos[j][0];
      const outer = op ?? canto ?? 0;                              // sin canto visible: el de las demás líneas o el recorte
      if (op != null) edgePts[key].push(S.at(op, t));
      else {                                                       // foto recortada justo al canto: el borde de la foto es el canto
        const [ex, ey] = S.at(0, t);
        if (ex < 2 || ey < 2 || ex > sw - 3 || ey > sh - 3) edgePts[key].push([ex, ey]);
      }
      // todos los saltos nítidos (máximos locales) dentro de la ventana: candidatos a borde interior
      // (la ventana se mide desde el canto encontrado en ESTA línea, no desde el recorte)
      const lo = kOf(outer + Math.max(3, g0 - tl)), hi = Math.min(g.length - half - 2, kOf(outer + g0 + tl));
      let mx = 0; for (let k = Math.max(half + 1, lo); k <= hi; k++) mx = Math.max(mx, g[k]);
      const cands = [];
      if (mx >= 14) for (let k = Math.max(half + 1, lo); k <= hi; k++) {
        if (g[k] < mx * 0.15 || g[k] < 14 || g[k] < g[k - 1] || g[k] < g[k + 1]) continue;
        const a = g[k - 1], b = g[k], c = g[k + 1], den = a - 2 * b + c;
        const off = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) : 0;
        cands.push([n0 + (k + off) * st - outer, k]);
      }
      // una línea fina de texto sobre el borde (el © de abajo, el número) no es el fin del borde:
      // unos px más allá de la línea vuelve el color del borde; más allá del borde de verdad sigue el dibujo.
      const medio = (a, b) => { const o3 = [0, 0, 0]; let n = 0; for (let i = Math.max(0, a); i <= Math.min(prof.length - 1, b); i++) { o3[0] += prof[i][0]; o3[1] += prof[i][1]; o3[2] += prof[i][2]; n++; } return n ? o3.map(x => x / n) : null; };
      const colBorde = medio(kOf(outer + 1.5), kOf(outer + 4));
      const pareceBorde = ([w]) => {
        if (!colBorde) return false;
        let si = 0, n = 0;
        for (let k = kOf(outer + w + 3); k <= kOf(outer + w + 10) && k < prof.length; k++) { const c = prof[k]; n++; if (Math.abs(c[0] - colBorde[0]) + Math.abs(c[1] - colBorde[1]) + Math.abs(c[2] - colBorde[2]) < 40) si++; }
        return n > 0 && si / n > 0.5;
      };
      const reales = cands.filter(c => !pareceBorde(c));
      const usar = (reales.length ? reales : cands).map(c => c[0]);
      if (usar.length) lines.push(usar);
    }
    if (lines.length < 10) continue;
    // el borde de color es una franja pareja: el borde interior es el PRIMER salto que aparece en
    // la mayoría de las líneas (los saltos más adentro son del dibujo, aunque se repitan más)
    // primero exigente (±0,8 px, mitad de las líneas); si el borde interior es suave o irregular
    // (p. ej. el remolino del dorso), se acepta algo más de dispersión (±1,4 px, 40 % de las líneas)
    let best = null, TOL = 0.8;
    for (const [tolC, frac] of [[0.8, 0.5], [1.4, 0.4]]) {
      const need = Math.max(8, lines.length * frac);
      const clus = [];
      for (const v of lines.flat()) {
        let sup = 0, sum = 0;
        for (const L of lines) { let bd = 1e9, bv = 0; for (const u of L) if (Math.abs(u - v) < bd) { bd = Math.abs(u - v); bv = u; } if (bd <= tolC) { sup++; sum += bv; } }
        if (sup >= need) clus.push({ sup, mean: sum / sup });
      }
      if (!clus.length) continue;
      const first = Math.min(...clus.map(c => c.mean));
      // dentro de ese primer grupo, el valor con más apoyo
      best = clus.filter(c => c.mean <= first + tolC).sort((x, y) => y.sup - x.sup)[0];
      TOL = tolC;
      // otras posiciones con apoyo (por si la primera es un brillo del holo o un texto)
      const otras = [];
      for (const c of [...clus].sort((x, y) => y.sup - x.sup)) if (!otras.some(o => Math.abs(o.w - c.mean) <= 1.5)) otras.push({ w: c.mean, sup: c.sup / lines.length });
      alts[key] = otras.slice(0, 6);
      break;
    }
    if (!best) continue;
    // promedio afinado con las líneas que apoyan
    const ws = [];
    for (const L of lines) { let bd = 1e9, bv = 0; for (const u of L) if (Math.abs(u - best.mean) < bd) { bd = Math.abs(u - best.mean); bv = u; } if (bd <= TOL) ws.push(bv); }
    const m0 = md(ws), mad = md(ws.map(w => Math.abs(w - m0))) + 0.05;
    const keep = ws.filter(w => Math.abs(w - m0) <= 3 * mad);
    widths[key] = keep.reduce((x, y) => x + y, 0) / keep.length;
    spread[key] = mad;
    support[key] = best.sup / lines.length;
  }
  // el canto real (puntos de todas las líneas) corrige el recorte: si se movió, se mide de nuevo
  if (depth === 0) {
    const fit = P => {
      if (P.length < 14) return null;
      let use = P;
      for (let it = 0; it < 3; it++) {
        const mx = use.reduce((a, p) => a + p[0], 0) / use.length, my = use.reduce((a, p) => a + p[1], 0) / use.length;
        let sxx = 0, sxy = 0, syy = 0;
        for (const [x, y] of use) { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); syy += (y - my) ** 2; }
        const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dx = Math.cos(th), dy = Math.sin(th);
        const nx = -dy, ny = dx, c = nx * mx + ny * my;
        const res = P.map(([x, y]) => Math.abs(nx * x + ny * y - c));
        const lim = Math.max(1.2, 2.5 * md(res.slice()));
        const nu = P.filter((p, i) => res[i] <= lim);
        if (nu.length < 12) return null;
        if (it === 2 || nu.length === use.length) {
          // recta confiable: casi todos los puntos en ella y muy juntos
          if (nu.length < P.length * 0.7 || md(res.filter((r, i) => r <= lim)) > 0.9) return null;
          return { nx, ny, c };
        }
        use = nu;
      }
    };
    const Ls = { iL: fit(edgePts.iL), iR: fit(edgePts.iR), iT: fit(edgePts.iT), iB: fit(edgePts.iB) };
    if (Ls.iL && Ls.iR && Ls.iT && Ls.iB) {
      const X = (a, b) => { const det = a.nx * b.ny - a.ny * b.nx; if (Math.abs(det) < 1e-6) return null; return [(a.c * b.ny - a.ny * b.c) / det, (a.nx * b.c - a.c * b.nx) / det]; };
      const np = [X(Ls.iL, Ls.iT), X(Ls.iT, Ls.iR), X(Ls.iR, Ls.iB), X(Ls.iB, Ls.iL)];
      const hgt = Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]);
      if (np.every(Boolean)) {
        const mv = Math.max(...np.map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])));
        if (mv > 0.6 && mv < hgt * 0.04) {
          const again = measureCentering(d, sw, sh, np, guess, tol, 1, igual);
          if (again) { again.pts = np; return again; }
        }
      }
    }
  }
  if (!['iL', 'iR', 'iT', 'iB'].every(k => widths[k] > 0)) return null;
  // El borde impreso mide lo mismo (en mm) a los 4 lados: izquierda+derecha = arriba+abajo (1 px
  // normalizado ≈ 0,105 mm en ambos ejes). Si no cuadra, algún lado tomó un brillo del holo o un
  // texto: la medida queda dudosa. (Probado: "arreglarla" eligiendo otros saltos que cuadren falla.)
  const desfase = w => Math.abs(w.iL + w.iR - w.iT - w.iB) * 0.105;
  const corregidos = 0;
  const coherente = !igual || desfase(widths) <= 0.6;
  const frame = { iL: +(widths.iL / W * 100).toFixed(2), iR: +(widths.iR / W * 100).toFixed(2), iT: +(widths.iT / H * 100).toFixed(2), iB: +(widths.iB / H * 100).toFixed(2) };
  // lados cuyo canto casi no se ve (p. ej. borde plateado sobre mesa blanca): la medida es dudosa
  const outerRate = {}; for (const k in edgePts) outerRate[k] = edgePts[k].length / 40;
  const dudosos = Object.keys(outerRate).filter(k => outerRate[k] < 0.5);
  if (!coherente) dudosos.push('bordes');
  return { frame, widths, spread, support, pxPer, pts, outerRate, dudosos, seguro: !dudosos.length, coherente, corregidos };
}

// Medida "por lado entero" (frente): en bordes con brillos (holo, glitter, textura) cada línea suelta
// ve saltos falsos por todas partes, pero el fin del borde es una RECTA que cruza el lado entero.
// Se alinean ~80 líneas a su propio canto y se promedia la fuerza del salto: los brillos (al azar) se
// borran y queda el fin del borde. Después se eligen, entre los saltos fuertes de cada lado, los que
// cumplen la regla física del frente (el borde mide lo mismo en mm a los 4 lados: izq+der = arr+abj).
function medirAgregado(d, sw, sh, pts, ventana = 1.2, dorso = false) {
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], pts);
  const map = (u, v) => { const den = Hm[6] * u + Hm[7] * v + 1; return [(Hm[0] * u + Hm[1] * v + Hm[2]) / den, (Hm[3] * u + Hm[4] * v + Hm[5]) / den]; };
  const bil = (x, y) => {
    x = Math.max(0, Math.min(sw - 1.001, x - 0.5)); y = Math.max(0, Math.min(sh - 1.001, y - 0.5));
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4, o = [0, 0, 0];
    for (let c = 0; c < 3; c++) o[c] = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[j + c] * (1 - fx) + d[j + 4 + c] * fx) * fy;
    return o;
  };
  const pxPer = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) / W;
  // dorso: el borde azul es más ancho y arriba+abajo mide ~0,58 mm más que izquierda+derecha
  const st = 0.25, n0 = -8, n1 = dorso ? 80 : 62, N = Math.round((n1 - n0) / st), DES = dorso ? 7.3 : 0;
  const half = Math.max(3, Math.round(Math.max(ventana, 1.2 / pxPer) / st));
  const kOf = n => Math.round((n - n0) / st);
  const sides = {
    iL: { span: H, at: (n, t) => map(n, t) }, iR: { span: H, at: (n, t) => map(W - n, t) },
    iT: { span: W, at: (n, t) => map(t, n) }, iB: { span: W, at: (n, t) => map(t, H - n) },
  };
  const res = {};
  for (const [key, S] of Object.entries(sides)) {
    const L = 80, lineas = [];
    for (let j = 0; j < L; j++) {
      const t = S.span * (0.12 + 0.76 * j / (L - 1)), prof = [];
      for (let k = 0; k <= N; k++) { const [x, y] = S.at(n0 + k * st, t); prof.push(bil(x, y)); }
      const g = new Float32Array(prof.length);
      for (let k = half; k < prof.length - half; k++) {
        let s = 0;
        for (let c = 0; c < 3; c++) { let a = 0, b = 0; for (let q = 1; q <= half; q++) { a += prof[k - q][c]; b += prof[k + q][c]; } s += Math.abs(a - b) / half; }
        g[k] = s;
      }
      let bk = -1, bv = 0;
      for (let k = kOf(-6); k <= kOf(6); k++) if (g[k] > bv) { bv = g[k]; bk = k; }
      lineas.push({ t, prof, g, bk: bv >= 25 ? bk : -1 });
    }
    // canto: recta (en función de t) por los cantos de cada línea, sin los que se salen
    let usa = lineas.filter(l => l.bk >= 0);
    if (usa.length < L * 0.4) return null;
    let a = 0, b = kOf(0);
    for (let it = 0; it < 4; it++) {
      const mt = usa.reduce((s, l) => s + l.t, 0) / usa.length, mk = usa.reduce((s, l) => s + l.bk, 0) / usa.length;
      let sxx = 0, sxy = 0; for (const l of usa) { sxx += (l.t - mt) ** 2; sxy += (l.t - mt) * (l.bk - mk); }
      a = sxx ? sxy / sxx : 0; b = mk - a * mt;
      const r = usa.map(l => Math.abs(l.bk - (a * l.t + b))), lim = Math.max(2 / st * 0.5, 2.5 * [...r].sort((p, q) => p - q)[r.length >> 1]);
      const nu = usa.filter((l, i) => r[i] <= lim);
      if (nu.length < L * 0.3 || nu.length === usa.length) break;
      usa = nu;
    }
    const M = kOf(dorso ? 72 : 54) - kOf(0), agg = new Float32Array(M), parecido = new Float32Array(M);
    const cantoK = lineas.map(l => Math.round(a * l.t + b));
    for (let m = 0; m < M; m++) {
      const v = lineas.map((l, i) => l.g[cantoK[i] + m] || 0).sort((p, q) => p - q);
      const lo = Math.floor(v.length * 0.2), hi = Math.ceil(v.length * 0.8);
      let s = 0; for (let i = lo; i < hi; i++) s += v[i];
      agg[m] = s / (hi - lo);
    }
    // ¿después del salto vuelve el color del borde? (texto o línea fina dentro del borde, como el ©)
    const medio = (l, k0, k1) => { const o = [0, 0, 0]; let n = 0; for (let k = Math.max(0, k0); k <= Math.min(l.prof.length - 1, k1); k++) { o[0] += l.prof[k][0]; o[1] += l.prof[k][1]; o[2] += l.prof[k][2]; n++; } return n ? o.map(x => x / n) : null; };
    const colB = lineas.map((l, i) => medio(l, cantoK[i] + Math.round(1.5 / st), cantoK[i] + Math.round(4 / st)));
    const vuelveBorde = m => {
      let si = 0, n = 0;
      lineas.forEach((l, i) => { const c = medio(l, cantoK[i] + m + Math.round(3 / st), cantoK[i] + m + Math.round(9 / st)), cb = colB[i]; if (!c || !cb) return; n++; if (Math.abs(c[0] - cb[0]) + Math.abs(c[1] - cb[1]) + Math.abs(c[2] - cb[2]) < 40) si++; });
      return n ? si / n : 0;
    };
    let mx = 0; for (let m = Math.round(5 / st); m < M - 1; m++) mx = Math.max(mx, agg[m]);
    const cands = [];
    for (let m = Math.round(5 / st); m < M - 1; m++) {
      if (agg[m] < agg[m - 1] || agg[m] <= agg[m + 1] || agg[m] < mx * 0.4) continue;
      const den = agg[m - 1] - 2 * agg[m] + agg[m + 1], off = den < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (agg[m - 1] - agg[m + 1]) / den)) : 0;
      const vb = vuelveBorde(m);
      cands.push({ w: (m + off) * st, v: agg[m] / mx, texto: vb > 0.5 });
    }
    // (el dorso no tiene texto en el borde, y junto al canto derecho el remolino es del mismo azul que el borde)
    const buenos = dorso ? cands : cands.filter(c => !c.texto);
    res[key] = (buenos.length ? buenos : cands).sort((p, q) => q.v - p.v).slice(0, 5);
    if (!res[key].length) return null;
  }
  // combinación más fuerte que cumpla izq+der = arr+abj (en mm; 1 px normalizado ≈ 0,105 mm)
  let mejor = null, mejorCualquiera = null;
  for (const l of res.iL) for (const r of res.iR) for (const t of res.iT) for (const b of res.iB) {
    // cuanto más exacto cuadre, mejor: un salto algo más débil que cuadra justo le gana a uno más
    // fuerte que apenas cuadra (en la carta real la diferencia es ~0,2 mm)
    const desf = Math.abs(l.w + r.w - t.w - b.w + DES) * 0.105, fuerza = l.v + r.v + t.v + b.v - desf;
    const o = { w: { iL: l.w, iR: r.w, iT: t.w, iB: b.w }, desf, fuerza };
    // dorso: el dibujo del reverso mide siempre lo mismo → izq+der ≈ 6,3 mm y arr+abj ≈ 7,07 mm
    const talla = !dorso || (Math.abs((l.w + r.w) * 0.105 - 6.3) <= 0.7 && Math.abs((t.w + b.w) * 0.105 - 7.07) <= 0.7);
    if (desf <= 0.6 && talla && (!mejor || fuerza > mejor.fuerza)) mejor = o;
    if (!mejorCualquiera || fuerza > mejorCualquiera.fuerza) mejorCualquiera = o;
  }
  const el = mejor || mejorCualquiera, w = el.w;
  const frame = { iL: +(w.iL / W * 100).toFixed(2), iR: +(w.iR / W * 100).toFixed(2), iT: +(w.iT / H * 100).toFixed(2), iB: +(w.iB / H * 100).toFixed(2) };
  // segura si los 4 saltos elegidos son los más fuertes de su lado (o casi) y cuadra
  // o, si cuadra muy justo (≤ 0,3 mm), el primer salto claro desde afuera (≥ 0,5): el fin del borde es
  // el PRIMER salto; más adentro el dibujo puede tener líneas más fuertes
  // textura en el borde (puntos holo, tramas): varios saltos casi igual de fuertes a pocos px del elegido
  // → no se sabe cuál es el fin del borde
  const textura = ['iL', 'iR', 'iT', 'iB'].some(k => {
    const c = res[k].find(c => c.w === w[k]);
    return res[k].some(o => Math.abs(o.w - c.w) > 1.5 && Math.abs(o.w - c.w) <= 5 && o.v >= c.v * 0.8);
  });
  const fuerte = !textura && ['iL', 'iR', 'iT', 'iB'].every(k => {
    const c = res[k].find(c => c.w === w[k]);
    if (c.v >= 0.75) return true;
    return el.desf <= 0.3 && c.v >= 0.5 && !res[k].some(o => o.w < c.w - 1 && o.v >= 0.5);
  });
  return { frame, coherente: !!mejor, fuerza: el.fuerza, seguro: !!mejor && fuerte, cands: res };
}

// Lado entero con dos ventanas (fina y ancha): solo es segura si las dos dan lo mismo (±1,5 puntos).
// Conviene pasarle el recorte ya corregido por measureCentering (el canto real).
function medirLadoEntero(d, sw, sh, pts, dorso = false) {
  const a = medirAgregado(d, sw, sh, pts, 1.2, dorso), b = medirAgregado(d, sw, sh, pts, 2.5, dorso);
  if (!a || !b) return null;
  const r = (p, q) => p / (p + q) * 100;
  const dif = Math.max(Math.abs(r(a.frame.iL, a.frame.iR) - r(b.frame.iL, b.frame.iR)), Math.abs(r(a.frame.iT, a.frame.iB) - r(b.frame.iT, b.frame.iB)));
  return { frame: a.frame, seguro: a.seguro && b.seguro && dif <= 1.5, coherente: a.coherente, dif };
}

// ---------- Puntuación ----------

function centeringPct(a, b) {
  const t = a + b;
  return t ? (Math.max(a, b) / t) * 100 : 50;
}

function centeringScore(pct) {
  // tabla de PSA (frente): 10 ≤ 55/45, 9 ≤ 60/40, 8 ≤ 65/35, 7 ≤ 70/30, 6 ≤ 80/20, 5 y 4 ≤ 85/15, 3 ≤ 90/10
  const cuts = [55, 60, 65, 70, 80, 85, 90];
  const grades = [10, 9, 8, 7, 6, 5, 3];
  for (let i = 0; i < cuts.length; i++) if (pct <= cuts[i]) return grades[i];
  return 2;
}

function bandScore(f, cuts) {
  const grades = [10, 9, 8, 7, 6, 5];
  for (let i = 0; i < cuts.length; i++) if (f <= cuts[i]) return grades[i];
  return 4;
}

// Como máximo 9: una foto no basta para afirmar superficie perfecta.
function surfaceScore(noise) {
  const grades = [9, 8, 7, 6, 5];
  for (let i = 0; i < SURFACE_CUTS.length; i++) if (noise <= SURFACE_CUTS[i]) return grades[i];
  return 4;
}

function summarize(sub) {
  const vals = Object.values(sub);
  const min = Math.min(...vals);
  const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
  return Math.max(1, Math.min(10, Math.floor(0.5 * min + 0.5 * mean)));
}

// Junta las manchas de blanqueado de la misma zona que están a ≤ 1,2 mm (como las marcas que se dibujan)
function gruposDesgaste(lista) {
  const grupos = [];
  for (const m of lista.slice().sort((p, q) => p.s0 - q.s0)) {
    const g = grupos.find(x => x.zona === m.zona && m.s0 - x.s1 <= 12);
    if (g) { g.s1 = Math.max(g.s1, m.s1); g.items.push(m); } else grupos.push({ zona: m.zona, s0: m.s0, s1: m.s1, items: [m] });
  }
  for (const g of grupos) g.largoMm = g.items.reduce((a, m) => a + m.largo, 0) * MM_PX;
  return grupos;
}

// frame: { l, r, t, b } bordes del marco de la ilustración, en px normalizados.
// cantosDudosos: el recorte no se pudo confirmar (sin las 4 esquinas redondas de una carta y sin centrado
// medido): lo que parezca blanqueado puede ser la mesa o el dibujo, así que no se cuenta (se avisa).
function analyze(d, frame, ref, mesa, cantosDudosos = false) {
  const x1 = frame.l, x2 = W - frame.r, y1 = frame.t, y2 = H - frame.b;
  const lr = centeringPct(frame.l, frame.r);
  const tb = centeringPct(frame.t, frame.b);
  // v52: borde con brillos impresos (glitter dorado/plateado) o sin borde liso (dibujo hasta el canto) y sin la
  // imagen oficial para comparar: un brillito impreso es igual a un puntito blanco, así que el blanqueado que
  // se vea ahí no baja la nota (ni para bien ni para mal): se avisa para revisarlo con lupa
  // (medido con 60 desgastes pintados en una dorada con brillos: el brillo impreso da manchas de 0,6–2,2 mm;
  // el desgaste que se ve de verdad, tramos de 3–9 mm): solo cuenta lo de 2,5 mm o más
  const bordeTextura = !ref && !cantosDudosos && !globalThis.__sinBordeTex && sinBordeLiso(d).sinBorde;
  const lista = cantosDudosos ? [] : bordeTextura ? gruposDesgaste(desgasteBorde(d, ref, mesa)).filter(g => g.largoMm >= 2.5).flatMap(g => g.items) : null;
  const corners = lista ? ['TL', 'TR', 'BR', 'BL'].map(c => fraccionDesgaste(lista.filter(m => m.zona === c), true)) : ['TL', 'TR', 'BR', 'BL'].map(c => cornerWhitening(d, c, ref, mesa));
  const edges = lista ? ['top', 'bottom', 'left', 'right'].map(z => fraccionDesgaste(lista.filter(m => m.zona === z), false)) : ['top', 'bottom', 'left', 'right'].map(s => edgeWhitening(d, s, ref, mesa));
  const noise = surfaceNoise(d, { x1, y1, x2, y2 });
  const sub = {
    centrado: centeringScore(Math.max(lr, tb)),
    esquinas: bandScore(Math.max(...corners), CORNER_CUTS),
    bordes: bandScore(Math.max(...edges), EDGE_CUTS),
    superficie: surfaceScore(noise),
  };
  const mesaClara = !!(mesa && (mesa[0] + mesa[1] + mesa[2]) / 3 > 140);
  return { lr, tb, corners, edges, noise, sub, overall: summarize(sub), conOficial: !!ref, mesaClara, cantosDudosos, bordeTextura };
}

// Defectos: qué se ve, si se puede corregir y cómo.
function defects(r) {
  const out = [];
  const fp = Math.max(r.lr, r.tb);
  if (fp > 60) out.push({ tipo: 'Centrado', nota: `Descentrado (${fp.toFixed(0)}/${(100 - fp).toFixed(0)}). No se corrige: viene de fabricación.`, corregible: false });
  const c = Math.max(...r.corners);
  if (c > 0.05) out.push({ tipo: 'Esquinas', nota: `Blanqueado en una esquina (${(c * 100).toFixed(1)}%). Es desgaste real: no se corrige sin alterar la carta.`, corregible: false });
  const e = Math.max(...r.edges);
  if (e > 0.05) out.push({ tipo: 'Bordes', nota: `Blanqueado en un borde (${(e * 100).toFixed(1)}%). Es desgaste real: no se corrige sin alterar la carta.`, corregible: false });
  if (r.noise > 0.05) out.push({ tipo: 'Superficie', nota: 'Mucho contraste en el arte: puede ser reflejo, polvo o marca real. Repite la foto con luz difusa; si persiste, es la carta.', corregible: 'foto' });
  return out;
}

// Veredicto combinando frente y dorso. sides: { front: {res, quality}, back: {res, quality} | null }
function verdict(sides) {
  const f = sides.front, b = sides.back;
  if (!f) return null;
  const issues = [...f.quality.issues, ...(b ? b.quality.issues : [])];
  if (issues.length) return { estado: 'REPETIR', color: '#fbbf24', razones: issues.map(i => i.msg), psa10: false };
  const worst = Math.min(f.res.overall, b ? b.res.overall : 10);
  const fp = Math.max(f.res.lr, f.res.tb);
  const bp = b ? Math.max(b.res.lr, b.res.tb) : null;
  const razones = [];
  if (!b) razones.push(DORSO_FOTO ? 'No pude medir el centrado del dorso en tu foto (la foto está, pero el centrado no salió claro): sin eso no puedo estimar PSA 10.' : 'Falta el dorso: el centrado trasero es obligatorio para estimar PSA 10.');
  if (fp > 60) razones.push(`Centrado frontal ${fp.toFixed(0)}/${(100 - fp).toFixed(0)}: pasa de 60/40.`);
  if (bp !== null && bp > 90) razones.push(`Centrado trasero ${bp.toFixed(0)}/${(100 - bp).toFixed(0)}: pasa de 90/10.`);
  let estado, color;
  if (worst >= 9 && fp <= 60 && (bp === null || bp <= 90) && b) { estado = 'ENVIAR'; color = '#22c55e'; }
  else if (worst >= 8) { estado = 'DUDOSA'; color = '#fbbf24'; razones.unshift('Solo vale la pena si el valor de la carta lo justifica.'); }
  else { estado = 'NO ENVIAR'; color = '#ef4444'; }
  // PSA 10 posible solo si el centrado cumple y esquinas y bordes son 10. La superficie nunca pasa de 9 aquí.
  const psa10 = !!(b && fp <= 55 && bp <= 75 && f.res.sub.esquinas === 10 && f.res.sub.bordes === 10);
  return { estado, color, razones, psa10, worst };
}

// ---------- Identificación de la carta (base pública pokemontcg.io) ----------
// Endpoint verificado: https://api.pokemontcg.io/v2/cards, con comodín en el nombre (p. ej. name:"char*").
const CARD_API = 'https://api.pokemontcg.io/v2/cards';

// Convierte lo que escribes ("cha") en una consulta con comodín. Mínimo 2 letras.
function buildCardQuery(term) {
  const t = String(term || '').replace(/["*:]/g, '').replace(/\s+/g, ' ').trim();
  return t.length >= 2 ? `name:"${t}*"` : null;
}

// Reduce una carta de la API a lo necesario para identificarla.
function mapCard(c) {
  return {
    id: c.id,
    name: c.name,
    number: c.number,
    printedTotal: c.set && c.set.printedTotal != null ? c.set.printedTotal : null,
    setName: c.set && c.set.name ? c.set.name : '',
    rarity: c.rarity || '',
    image: c.images && c.images.small ? c.images.small : '',
  };
}

// ---------- Nota aproximada con decimales (estilo CardGrader). NO es PSA ni BGS. ----------
// Interpola cada medida en vez de usar cortes: un 57/43 no vale lo mismo que un 64/36.
// Pesos y puntos de corte son míos, no de ninguna calificadora. Sin calibrar con cartas reales.

function interp(x, pts) {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      return y0 + (y1 - y0) * (x - x0) / (x1 - x0);
    }
  }
  return pts[pts.length - 1][1];
}

const APPROX_CENTER = [[50, 10], [55, 9.6], [60, 9.0], [65, 8.0], [70, 7.0], [75, 6.0], [80, 5.0], [85, 4.0], [100, 1]];
// dorso: PSA tolera mucho más (10 hasta 75/25, 9 hasta 90/10)
const APPROX_CENTER_BACK = [[50, 10], [65, 9.8], [75, 9.5], [90, 9.0], [100, 6]];
const APPROX_BAND = [[0, 10], [0.02, 9.6], [0.05, 9.0], [0.10, 8.0], [0.20, 7.0], [0.35, 6.0], [0.50, 5.0], [1, 3]];
const APPROX_SURF = [[0, 9.5], [0.01, 9.0], [0.02, 8.5], [0.04, 8.0], [0.07, 7.0], [0.12, 6.0], [1, 4]];

// Nota de una cara (frente o dorso) con decimales.
function approxSide(s, dorso = false) {
  const c = interp(Math.max(s.res.lr, s.res.tb), dorso ? APPROX_CENTER_BACK : APPROX_CENTER);
  const lista = v => Array.isArray(v) && v.length ? v : [0];
  const k = interp(Math.max(...lista(s.res.corners)), APPROX_BAND);
  const e = interp(Math.max(...lista(s.res.edges)), APPROX_BAND);
  const u = interp(s.res.noise, APPROX_SURF);
  return { centrado: c, esquinas: k, bordes: e, superficie: u };
}

// Nota global: media ponderada, pero no puede subir más de 1.5 por encima de la peor medida.
// Sin dorso el rango es más amplio, porque el centrado trasero no se mide.
function approxScore(sides) {
  if (!sides.front) return null;
  const f = approxSide(sides.front);
  const b = sides.back ? approxSide(sides.back, true) : null;
  // Del lado con dorso, se toma el peor valor de cada medida entre frente y dorso.
  const pick = k => b ? Math.min(f[k], b[k]) : f[k];
  const parts = { centrado: pick('centrado'), esquinas: pick('esquinas'), bordes: pick('bordes'), superficie: pick('superficie') };
  const w = { centrado: 0.3, esquinas: 0.25, bordes: 0.25, superficie: 0.2 };
  const media = Object.keys(w).reduce((a, k) => a + parts[k] * w[k], 0);
  const peor = Math.min(...Object.values(parts));
  // El centrado pone un TECHO a la nota, como en PSA: pasado 55/45 de frente ya no hay 10, pasado
  // 60/40 no hay 9, etc. (dorso: pasado 75/25 no hay 10, pasado 90/10 no hay 9). Sin ilusiones.
  const cf = Math.max(sides.front.res.lr, sides.front.res.tb), cb = sides.back ? Math.max(sides.back.res.lr, sides.back.res.tb) : 50;
  const techo = Math.min(cf <= 55 ? 10 : cf <= 60 ? 9 : cf <= 65 ? 8 : cf <= 70 ? 7 : cf <= 80 ? 6 : cf <= 85 ? 5 : cf <= 90 ? 3 : 2, cb <= 75 ? 10 : cb <= 90 ? 9 : 2);
  const nota = Math.min(media, peor + 1.5, techo);
  const margen = b ? 0.2 : 0.4;
  const r1 = x => Math.round(x * 10) / 10;
  return {
    nota: r1(nota),
    rango: [r1(Math.max(1, nota - margen)), r1(Math.min(10, nota + margen))],
    partes: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, r1(v)])),
    sinDorso: !b,
  };
}

// ---------- Encuadre: detección del contorno de la carta en la foto completa ----------

// Busca la caja que ocupa la carta: el fondo es el color medio del borde de la foto.
// Devuelve 4 esquinas [TL, TR, BR, BL] en px de la foto, o null si no se distingue.
function detectCardBox(d, sw, sh) {
  const at = (x, y) => (y * sw + x) * 4;
  let br = 0, bg = 0, bb = 0, n = 0;
  const edge = (x, y) => { const i = at(x, y); br += d[i]; bg += d[i + 1]; bb += d[i + 2]; n++; };
  for (let x = 0; x < sw; x += 4) { edge(x, 0); edge(x, sh - 1); }
  for (let y = 0; y < sh; y += 4) { edge(0, y); edge(sw - 1, y); }
  br /= n; bg /= n; bb /= n;
  const rows = new Uint32Array(sh), cols = new Uint32Array(sw);
  for (let y = 0; y < sh; y += 2) {
    for (let x = 0; x < sw; x += 2) {
      const i = at(x, y);
      if (Math.abs(d[i] - br) + Math.abs(d[i + 1] - bg) + Math.abs(d[i + 2] - bb) > 90) { rows[y]++; cols[x]++; }
    }
  }
  // Un índice cuenta si tiene al menos el 35 % del máximo: ignora ruido suelto.
  const span = (arr, len) => {
    let mx = 0; for (let k = 0; k < len; k++) if (arr[k] > mx) mx = arr[k];
    const th = mx * 0.35; let a = -1, b = -1;
    for (let k = 0; k < len; k++) if (arr[k] >= th && arr[k] > 0) { if (a < 0) a = k; b = k; }
    return [a, b];
  };
  const [y0, y1] = span(rows, sh), [x0, x1] = span(cols, sw);
  if (x0 < 0 || y0 < 0 || x1 <= x0 || y1 <= y0) return null;
  const area = ((x1 - x0) * (y1 - y0)) / (sw * sh);
  if (area < 0.05 || area > 0.97) return null;
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
}


// ---------- Detección de la carta (inclinada, en perspectiva o acostada) ----------
// Como los escáneres de documentos: busca contornos cerrados con dos métodos (color distinto al fondo
// y bordes fuertes), convierte cada mancha en un cuadrilátero (envolvente convexa reducida a 4 puntos),
// y se queda SOLO con el que tiene forma de carta (proporción 63×88, ángulos casi rectos, lleno).
// Luego afina cada lado en la foto grande y cruza las rectas. Si la carta está acostada, la pone de pie.
function detectCardQuad(d, sw, sh, refine = true) {
  const S = Math.min(1, 260 / Math.max(sw, sh));
  const w = Math.max(16, Math.round(sw * S)), h = Math.max(16, Math.round(sh * S)), N = w * h;
  const R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
  // copia pequeña promediando 2×2 muestras (menos ruido)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let q = 0; q < 4; q++) {
      const X = Math.min(sw - 1, Math.floor((x + 0.25 + 0.5 * (q & 1)) / S)), Y = Math.min(sh - 1, Math.floor((y + 0.25 + 0.5 * (q >> 1)) / S));
      const o = (Y * sw + X) * 4; r += d[o]; g += d[o + 1]; b += d[o + 2];
    }
    const p = y * w + x; R[p] = r / 4; G[p] = g / 4; B[p] = b / 4;
  }
  const border = [];
  for (let x = 0; x < w; x++) border.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) border.push(y * w, y * w + w - 1);
  const med = a => { const c = Float32Array.from(a).sort(); return c[c.length >> 1]; };
  const bg = [med(border.map(p => R[p])), med(border.map(p => G[p])), med(border.map(p => B[p]))];

  // Máscara A: color distinto a la mesa. La mesa no es de un solo color (luz desigual, sombra del
  // celular): se modela como una superficie suave ajustada a los bordes de la foto.
  const tbl = tableModel([R, G, B], border, w, h);
  const dist = new Float32Array(N), hist = new Uint32Array(256);
  for (let p = 0; p < N; p++) { const v = Math.abs(R[p] - tbl[0][p]) + Math.abs(G[p] - tbl[1][p]) + Math.abs(B[p] - tbl[2][p]); dist[p] = v; hist[Math.min(255, v >> 1)]++; }
  const T = Math.max(40, otsu(hist, N) * 2);
  const maskA = new Uint8Array(N); for (let p = 0; p < N; p++) maskA[p] = dist[p] > T ? 1 : 0;
  fillHoles(maskA, w, h);   // el dibujo de la carta puede parecerse a la mesa: se rellena lo encerrado
  // umbral más bajo: bordes plateados o claros sobre mesa clara
  let noise = 0; { const bd = border.map(p => dist[p]).sort((a, b) => a - b); noise = bd[Math.floor(bd.length * 0.9)]; }
  const T2 = Math.max(24, noise * 1.6 + 8);
  const maskA2 = new Uint8Array(N);
  if (T2 < T * 0.8) { for (let p = 0; p < N; p++) maskA2[p] = dist[p] > T2 ? 1 : 0; fillHoles(maskA2, w, h); }

  // Máscara B: bordes fuertes (Sobel), engrosados; lo que no se alcanza desde el contorno de la foto
  // sin cruzar un borde es una figura cerrada.
  const gm = new Float32Array(N), gh = new Uint32Array(256);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x; let m = 0;
    for (const C of [R, G, B]) {
      const gx = C[p - w + 1] + 2 * C[p + 1] + C[p + w + 1] - C[p - w - 1] - 2 * C[p - 1] - C[p + w - 1];
      const gy = C[p + w - 1] + 2 * C[p + w] + C[p + w + 1] - C[p - w - 1] - 2 * C[p - w] - C[p - w + 1];
      m = Math.max(m, Math.abs(gx) + Math.abs(gy));
    }
    gm[p] = m; gh[Math.min(255, m >> 3)]++;
  }
  const TG = Math.max(60, otsu(gh, N) * 8);
  const edge = new Uint8Array(N);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x;
    if (gm[p] > TG) { edge[p] = 1; edge[p - 1] = 1; edge[p + 1] = 1; edge[p - w] = 1; edge[p + w] = 1; }
  }
  const reach = new Uint8Array(N), st = new Int32Array(N); let top = 0;
  for (const p of border) if (!edge[p] && !reach[p]) { reach[p] = 1; st[top++] = p; }
  while (top) {
    const p = st[--top], x = p % w;
    const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w];
    for (const q of nb) if (q >= 0 && q < N && !reach[q] && !edge[q]) { reach[q] = 1; st[top++] = q; }
  }
  const maskB = new Uint8Array(N); for (let p = 0; p < N; p++) maskB[p] = reach[p] ? 0 : 1;

  // Candidatos de las dos máscaras; gana el que más parece una carta.
  const cands = [];
  for (const mask of [maskA, maskA2, maskB]) {
    for (const comp of components(mask, w, h)) {
      if (comp.n < N * 0.004) continue;
      // la máscara de bordes queda ~2 px más gorda hacia afuera (Sobel + engrosado): se compensa
      const cand = quadFromComponent(comp, w, h, mask === maskB ? 2 : 0.5, mask === maskB ? 0.35 : 0.8);
      if (cand) cands.push(cand);
    }
  }
  if (!cands.length) return null;
  // La carta es la figura con forma de carta MÁS GRANDE que no se sale de la foto: así nunca se queda
  // con el dibujo o la caja de texto de adentro.
  const libres = cands.filter(c => c.touch < 0.02);
  const pool = libres.length ? libres : cands;
  let best = pool[0];
  for (const c of pool) if (c.areaFrac > best.areaFrac * 1.08 || (c.areaFrac > best.areaFrac * 0.92 && c.score > best.score)) best = c;
  let pts = best.pts.map(([x, y]) => [x / S, y / S]);
  // ¿Lo encontrado es el dibujo y no la carta? (carta de borde blanco sobre mesa clara):
  // si hay un marco claro y parejo alrededor con otro borde paralelo un poco más afuera, ese es la carta.
  let outer = outerFrame(d, sw, sh, pts);
  if (!outer) outer = expandToOuter(d, sw, sh, pts);
  if (outer) pts = outer;
  if (refine) pts = refineQuad(d, sw, sh, pts, bg) || pts;
  const sh2 = cardShape(pts);
  let valid = sh2.ok, reason = null;
  // Mesa clara: el borde de una carta es de un color parejo; si junto al contorno hay dibujo, es que
  // agarramos el interior de una carta de borde claro. Mejor pedir fondo oscuro que adivinar.
  const bgLum = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2];
  // (antes aquí se rechazaba la mesa clara si junto al contorno había dibujo; rechazaba cartas plateadas
  // y full art bien detectadas, así que se quitó: el borde exterior lo buscan outerFrame/expandToOuter
  // y, si se conoce la carta, matchReference.)
  // Solo si junto al contorno hay dibujo en 3 o 4 lados (el plateado o un full art no llegan a tanto)
  // agarramos el interior de una carta de borde blanco sobre mesa blanca.
  if (valid && !outer && bgLum > 150 && busyInnerSides(d, sw, sh, pts) >= 3) { valid = false; reason = 'fondoClaro'; }
  return { pts, area: quadArea(pts) / (sw * sh), touch: best.touch, bg, valid, reason, rotated: best.rotated, score: best.score, grew: !!outer };
}

// ---------- Segundo detector: por los 4 bordes rectos (v=23) ----------
// Para fotos subidas donde el contorno no queda cerrado (un dedo tapando una esquina, objetos
// alrededor, funda rígida): busca rectas largas (Hough), arma cuadriláteros con forma de carta
// con pares de rectas casi paralelas y se queda con el que tiene CAMBIO DE COLOR a lo largo de sus
// 4 lados (la funda transparente deja ver la mesa por dentro: no cambia de color y no gana).

// Qué tanto cambia el color al cruzar cada lado del cuadrilátero. Devuelve { score, sides[4] }:
// fracción de muestras de cada lado con un salto claro (dentro ≠ fuera).
function edgeContrast(d, sw, sh, pts) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
  const hgt = Math.max(Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]), Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]));
  const o1 = Math.max(1.5, hgt * 0.004), o2 = Math.max(3, hgt * 0.016);
  const px = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= sw || y >= sh) return null; const i = (y * sw + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const sides = [], medias = [];
  for (let k = 0; k < 4; k++) {
    const A = pts[k], B = pts[(k + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    let nx = (B[1] - A[1]) / L, ny = -(B[0] - A[0]) / L;
    if (((A[0] + B[0]) / 2 - cx) * nx + ((A[1] + B[1]) / 2 - cy) * ny < 0) { nx = -nx; ny = -ny; }   // hacia afuera
    let ok = 0, n = 0, suma = 0;
    for (let j = 0; j < 28; j++) {
      const t = 0.08 + 0.84 * j / 27, bx = A[0] + (B[0] - A[0]) * t, by = A[1] + (B[1] - A[1]) * t;
      const sIn = [0, 0, 0], sOut = [0, 0, 0]; let cIn = 0, cOut = 0;
      for (let s = 0; s < 3; s++) {
        const off = o1 + (o2 - o1) * s / 2;
        const a = px(bx - nx * off, by - ny * off), b = px(bx + nx * off, by + ny * off);
        if (a) { sIn[0] += a[0]; sIn[1] += a[1]; sIn[2] += a[2]; cIn++; }
        if (b) { sOut[0] += b[0]; sOut[1] += b[1]; sOut[2] += b[2]; cOut++; }
      }
      if (!cIn || !cOut) continue;
      n++;
      const dist = Math.abs(sIn[0] / cIn - sOut[0] / cOut) + Math.abs(sIn[1] / cIn - sOut[1] / cOut) + Math.abs(sIn[2] / cIn - sOut[2] / cOut);
      if (dist > 36) ok++;
      suma += Math.min(dist, 200);
    }
    sides.push(n >= 6 ? ok / n : null);   // lado fuera de la foto: no cuenta
    medias.push(n >= 6 ? suma / n : null);
  }
  const mv = medias.filter(v => v != null), mean = mv.length ? mv.reduce((a, b) => a + b, 0) / mv.length : 0;
  const val = sides.filter(v => v != null);
  if (val.length < 3) return { score: 0, sides, mean };
  const srt = [...val].sort((a, b) => a - b);
  // un lado puede estar medio tapado (dedo): pesa la media, pero el peor lado no puede ser casi nulo
  return { score: val.reduce((a, b) => a + b, 0) / val.length * Math.min(1, srt[0] / 0.35), sides, mean };
}

function detectByLines(d, sw, sh) {
  const S = Math.min(1, 360 / Math.max(sw, sh));
  const w = Math.max(16, Math.round(sw * S)), h = Math.max(16, Math.round(sh * S)), N = w * h;
  const C = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let q = 0; q < 4; q++) {
      const X = Math.min(sw - 1, Math.floor((x + 0.25 + 0.5 * (q & 1)) / S)), Y = Math.min(sh - 1, Math.floor((y + 0.25 + 0.5 * (q >> 1)) / S));
      const o = (Y * sw + X) * 4; r += d[o]; g += d[o + 1]; b += d[o + 2];
    }
    const p = y * w + x; C[0][p] = r / 4; C[1][p] = g / 4; C[2][p] = b / 4;
  }
  // gradiente de color (el canal que más cambia) y su dirección
  const mag = new Float32Array(N), dir = new Float32Array(N), mags = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x; let bm = 0, bgx = 0, bgy = 0;
    for (const A of C) {
      const gx = A[p - w + 1] + 2 * A[p + 1] + A[p + w + 1] - A[p - w - 1] - 2 * A[p - 1] - A[p + w - 1];
      const gy = A[p + w - 1] + 2 * A[p + w] + A[p + w + 1] - A[p - w - 1] - 2 * A[p - w] - A[p - w + 1];
      const m = Math.hypot(gx, gy); if (m > bm) { bm = m; bgx = gx; bgy = gy; }
    }
    mag[p] = bm; dir[p] = Math.atan2(bgy, bgx); if ((x + y) % 3 === 0) mags.push(bm);
  }
  mags.sort((a, b) => a - b);
  const thr = Math.max(60, mags[Math.floor(mags.length * 0.85)]);
  // Hough: cada píxel de borde vota solo cerca de su propia orientación
  const NT = 180, R = Math.ceil(Math.hypot(w, h)), NR = 2 * R + 1;
  const acc = new Float32Array(NT * NR), cs = new Float32Array(NT), sn = new Float32Array(NT);
  for (let t = 0; t < NT; t++) { cs[t] = Math.cos(t * Math.PI / NT); sn[t] = Math.sin(t * Math.PI / NT); }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x; if (mag[p] < thr) continue;
    let t0 = Math.round(((dir[p] % Math.PI) + Math.PI) % Math.PI / Math.PI * NT);
    for (let dt = -2; dt <= 2; dt++) {
      const t = ((t0 + dt) % NT + NT) % NT, r = Math.round(x * cs[t] + y * sn[t]) + R;
      acc[t * NR + r] += 1;
    }
  }
  // picos (rectas) con supresión de vecinos
  const lines = [], used = new Uint8Array(NT * NR);
  const order = [];
  for (let i = 0; i < acc.length; i++) if (acc[i] >= Math.min(w, h) * 0.12) order.push(i);
  order.sort((a, b) => acc[b] - acc[a]);
  for (const i of order) {
    if (used[i]) continue;
    const t = Math.floor(i / NR), r = i % NR - R;
    lines.push({ t, r, v: acc[i] });
    for (let dt = -5; dt <= 5; dt++) for (let dr = -6; dr <= 6; dr++) {
      const tt = t + dt, rr = i % NR + dr;
      const tw = ((tt % NT) + NT) % NT, rw = tt < 0 || tt >= NT ? NR - 1 - rr : rr;   // la recta (t, r) = (t±180, -r)
      if (rw >= 0 && rw < NR) used[tw * NR + rw] = 1;
    }
    if (lines.length >= 40) break;
  }
  const meet = (a, b) => {
    const a1 = cs[a.t], b1 = sn[a.t], a2 = cs[b.t], b2 = sn[b.t], det = a1 * b2 - a2 * b1;
    if (Math.abs(det) < 1e-6) return null;
    return [(a.r * b2 - b.r * b1) / det, (a1 * b.r - a2 * a.r) / det];
  };
  const angD = (a, b) => { const x = Math.abs(a.t - b.t) % NT; return Math.min(x, NT - x); };
  const pares = [];
  for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
    const a = lines[i], b = lines[j];
    if (angD(a, b) > 12) continue;
    // distancia entre las rectas (en su punto medio)
    const ra = a.r, rb = angD(a, b) === Math.abs(a.t - b.t) ? b.r : -b.r;
    if (Math.abs(ra - rb) < Math.min(w, h) * 0.12) continue;
    pares.push([a, b]);
  }
  const cands = [];
  for (let i = 0; i < pares.length; i++) for (let j = i + 1; j < pares.length; j++) {
    const [a, b] = pares[i], [c, e] = pares[j];
    const da = angD(a, c); if (da < 70) continue;
    const q = [meet(a, c), meet(c, b), meet(b, e), meet(e, a)];
    if (q.some(p => !p || p[0] < -0.05 * w || p[1] < -0.05 * h || p[0] > 1.05 * w || p[1] > 1.05 * h)) continue;
    let o; try { o = orderQuad(q); } catch (err) { continue; }
    const shp = cardShape(o); if (!shp.ok) continue;
    const area = quadArea(o) / N; if (area < 0.03) continue;
    cands.push({ pts: o, area });
  }
  if (!cands.length) return [];
  // se califica en la foto grande; primero los más grandes (pocos cálculos)
  cands.sort((a, b) => b.area - a.area);
  // casi iguales (las rectas de un mismo canto salen repetidas): se deja una
  const tolD = Math.max(w, h) * 0.008, unicas = [];
  for (const c of cands) {
    if (unicas.some(u => u.pts.every((p, i) => Math.hypot(p[0] - c.pts[i][0], p[1] - c.pts[i][1]) < tolD))) continue;
    unicas.push(c); if (unicas.length >= 260) break;
  }
  const out = [];
  for (const c of unicas) {
    const pts = c.pts.map(([x, y]) => [x / S, y / S]);
    const ec = edgeContrast(d, sw, sh, pts);
    if (ec.score > 0.45) out.push({ pts, area: c.area, score: ec.score, mean: ec.mean });
  }
  return out;
}

// Pega cada lado al canto real: perfiles perpendiculares (±win de la altura), el salto de color más
// afuera entre los fuertes, y una recta robusta que ignora lo tapado (dedo) o lo que se sale.
function snapSides(d, sw, sh, pts, win) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
  const hgt = Math.max(Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]), Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]));
  const M = Math.max(4, Math.round(hgt * win)), g2 = Math.max(1, Math.round(hgt * 0.003));
  const col = (x, y) => {
    if (x < 0 || y < 0 || x >= sw - 1 || y >= sh - 1) return null;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4;
    const out = [0, 0, 0];
    for (let c = 0; c < 3; c++) out[c] = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[j + c] * (1 - fx) + d[j + 4 + c] * fx) * fy;
    return out;
  };
  const lines = [];
  for (let k = 0; k < 4; k++) {
    const A = pts[k], B = pts[(k + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    const tx = (B[0] - A[0]) / L, ty = (B[1] - A[1]) / L;
    let nx = ty, ny = -tx;
    if (((A[0] + B[0]) / 2 - cx) * nx + ((A[1] + B[1]) / 2 - cy) * ny < 0) { nx = -nx; ny = -ny; }
    const found = [];
    for (let j = 0; j < 40; j++) {
      const t = 0.1 + 0.8 * j / 39, bx = A[0] + (B[0] - A[0]) * t, by = A[1] + (B[1] - A[1]) * t;
      const prof = [];
      for (let o = -M - g2; o <= M + g2; o++) prof.push(col(bx + nx * o, by + ny * o));
      if (prof.some(v => !v)) continue;
      const gr = [];
      let mx = 0;
      for (let o = g2; o < prof.length - g2; o++) {
        const a = prof[o - g2], b = prof[o + g2];
        const g = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
        gr.push(g); if (g > mx) mx = g;
      }
      if (mx < 40) continue;
      // el más de afuera entre los fuertes, con su máximo local; pero si es una raya fina (el canto
      // brillante de un toploader o de una funda: oscuro, raya clara, oscuro) se sigue hacia adentro
      const esEscalon = q => {
        const p = q + g2, r = Math.max(3, g2 * 3), m = (a, b) => { const o3 = [0, 0, 0]; let n = 0; for (let i = a; i <= b; i++) { const v = prof[i]; if (!v) continue; o3[0] += v[0]; o3[1] += v[1]; o3[2] += v[2]; n++; } return n ? o3.map(x => x / n) : null; };
        const ad = m(Math.max(0, p - 2 * r), p - r), af = m(p + r, Math.min(prof.length - 1, p + 2 * r));
        if (!ad || !af) return true;
        return Math.abs(ad[0] - af[0]) + Math.abs(ad[1] - af[1]) + Math.abs(ad[2] - af[2]) >= gr[q] * 0.15;
      };
      let o = -1;
      for (let q = gr.length - 2; q > 0; q--) {
        if (gr[q] < mx * 0.6 || gr[q] < gr[q - 1] || gr[q] < gr[q + 1]) continue;
        if (o < 0) o = q;                      // por si ninguno sirve: el de más afuera, como antes
        if (esEscalon(q)) { o = q; break; }
      }
      if (o < 0) { o = gr.length - 1; while (o > 0 && gr[o] < mx * 0.6) o--; while (o > 0 && gr[o - 1] >= gr[o]) o--; }
      // posición con fracción (parábola)
      let off = o;
      if (o > 0 && o < gr.length - 1) { const a = gr[o - 1], b = gr[o], c = gr[o + 1], den = a - 2 * b + c; if (den < 0) off += 0.5 * (a - c) / den; }
      const dist = off + g2 - (M + g2);
      found.push([bx + nx * dist, by + ny * dist, dist]);
    }
    if (found.length < 10) return null;
    // recta robusta: se quedan los puntos cerca de la mediana y se ajusta por mínimos cuadrados (2 vueltas)
    let keep = found;
    const md = [...found.map(f => f[2])].sort((a, b) => a - b)[found.length >> 1];
    keep = found.filter(f => Math.abs(f[2] - md) < Math.max(2, hgt * 0.008));
    if (keep.length < 8) return null;
    let line = null;
    for (let it = 0; it < 2; it++) {
      const mx = keep.reduce((t, p) => t + p[0], 0) / keep.length, my = keep.reduce((t, p) => t + p[1], 0) / keep.length;
      let sxx = 0, sxy = 0, syy = 0;
      for (const p of keep) { const ax = p[0] - mx, ay = p[1] - my; sxx += ax * ax; sxy += ax * ay; syy += ay * ay; }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dx = Math.cos(th), dy = Math.sin(th);
      line = { mx, my, dx, dy };
      const res = keep.map(p => Math.abs((p[0] - mx) * dy - (p[1] - my) * dx));
      const lim = Math.max(1, hgt * 0.003);
      const k2 = keep.filter((p, i) => res[i] < lim * 2);
      if (k2.length >= 8) keep = k2;
    }
    lines.push(line);
  }
  const meet = (a, b) => {
    const det = a.dx * b.dy - a.dy * b.dx; if (Math.abs(det) < 1e-9) return null;
    const t = ((b.mx - a.mx) * b.dy - (b.my - a.my) * b.dx) / det;
    return [a.mx + a.dx * t, a.my + a.dy * t];
  };
  const out = [meet(lines[3], lines[0]), meet(lines[0], lines[1]), meet(lines[1], lines[2]), meet(lines[2], lines[3])];
  if (out.some(p => !p)) return null;
  // no se mueve más de lo pedido
  if (out.some((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]) > hgt * (win * 1.6 + 0.01))) return null;
  return cardShape(out).ok ? out : null;
}

// ¿Hay dibujo adentro? Una carta (frente o dorso) tiene variación de color; un objeto liso con forma
// de carta (un celular, una caja, una libreta) no.
function interiorBusy(d, sw, sh, pts) {
  let Hm; try { Hm = homography([[0, 0], [1, 0], [1, 1], [0, 1]], pts); } catch (e) { return 0; }
  const v = [];
  for (let j = 0; j < 30; j++) for (let i = 0; i < 22; i++) {
    const u = 0.12 + 0.76 * i / 21, w = 0.1 + 0.8 * j / 29, den = Hm[6] * u + Hm[7] * w + 1;
    const x = Math.round((Hm[0] * u + Hm[1] * w + Hm[2]) / den), y = Math.round((Hm[3] * u + Hm[4] * w + Hm[5]) / den);
    if (x < 0 || y < 0 || x >= sw || y >= sh) continue;
    const o = (y * sw + x) * 4; v.push([d[o], d[o + 1], d[o + 2]]);
  }
  if (v.length < 50) return 0;
  const m = [0, 1, 2].map(c => v.reduce((t, p) => t + p[c], 0) / v.length);
  return Math.sqrt(v.reduce((t, p) => t + (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2 + (p[2] - m[2]) ** 2, 0) / v.length / 3);
}

// Carta ya gradeada (cápsula de PSA, Beckett, CGC…): en la foto, los cantos más fuertes son los del
// plástico y los de la etiqueta, no los de la carta. Se busca otra vez la carta tapando la etiqueta
// (la franja de arriba de lo encontrado) y solo vale si lo de adentro tiene la forma exacta de una
// carta, queda dentro, debajo de una franja alta (la etiqueta) y con poco plástico a los lados y abajo.
function enCapsula(d, sw, sh, pts, refSig) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const X0 = Math.max(0, Math.min(...xs)), X1 = Math.min(sw, Math.max(...xs)), Y0 = Math.max(0, Math.min(...ys)), Y1 = Math.min(sh, Math.max(...ys));
  const W = X1 - X0, H = Y1 - Y0;
  if (W < 150 || H < 220) return null;
  let mejor = null;
  for (const f of [0.12, 0.18, 0.24]) {
    const cx0 = Math.max(0, Math.round(X0 - 0.03 * W)), cx1 = Math.min(sw, Math.round(X1 + 0.03 * W));
    const cy0 = Math.round(Y0 + f * H), cy1 = Math.min(sh, Math.round(Y1 + 0.04 * H));
    const cw = cx1 - cx0, ch = cy1 - cy0;
    if (cw < 100 || ch < 140) continue;
    const sub = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) sub.set(d.subarray(((cy0 + y) * sw + cx0) * 4, ((cy0 + y) * sw + cx1) * 4), y * cw * 4);
    const q = detectCardQuad(sub, cw, ch, true), el = bestCardQuad(sub, cw, ch, q, refSig, true);
    if (!el.pts) continue;
    const p = el.pts.map(v => [v[0] + cx0, v[1] + cy0]), forma = cardShape(p);
    if (!forma.ok || forma.ratioErr > 0.025) continue;
    const ix = p.map(v => v[0]), iy = p.map(v => v[1]);
    const arriba = (Math.min(...iy) - Y0) / H, abajo = (Y1 - Math.max(...iy)) / H, izq = (Math.min(...ix) - X0) / W, der = (X1 - Math.max(...ix)) / W;
    const area = quadArea(p) / (W * H);
    // de pie como la cápsula (una carta "acostada" adentro es un trozo, no la carta)
    if (Math.max(...iy) - Math.min(...iy) < 1.2 * (Math.max(...ix) - Math.min(...ix))) continue;
    if (arriba < 0.12 || abajo < -0.04 || abajo > 0.15 || izq < -0.04 || der < -0.04 || izq > 0.2 || der > 0.2 || area < 0.3 || area > 0.88) continue;
    // el canto de arriba no puede ser el corte que se hizo (eso es el marco interior de una carta suelta),
    // y la carta ocupa como mucho ~85 % del alto de la cápsula (el resto es la etiqueta)
    if (arriba < f + 0.03 || (Math.max(...iy) - Math.min(...iy)) / H > 0.85) continue;
    const e = edgeContrast(d, sw, sh, p);
    if (e.score < 0.6) continue;
    if (!mejor || e.score > mejor.score) mejor = { pts: p, score: e.score, mean: e.mean, how: 'capsula' };
  }
  return mejor;
}

// Elige la carta entre el detector de contornos y el de rectas.
// ¿Tiene las esquinas REDONDEADAS de una carta? (radio ~3 mm). Justo en la punta del recuadro, en una
// carta se ve el fondo; en un cuadro del mantel, un libro, una funda o una baldosa (esquinas en punta) se
// ve lo de adentro. Devuelve cuántas esquinas parecen redondas y cuántas se pudieron decidir.
function esquinasRedondas(d, sw, sh, pts) {
  let Hm; try { Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], pts); } catch (e) { return { redondas: 0, decididas: 0 }; }
  const px = (u, v) => {
    const den = Hm[6] * u + Hm[7] * v + 1, x = (Hm[0] * u + Hm[1] * v + Hm[2]) / den, y = (Hm[3] * u + Hm[4] * v + Hm[5]) / den;
    const o = [0, 0, 0]; let n = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = Math.round(x + i), Y = Math.round(y + j); if (X < 0 || Y < 0 || X >= sw || Y >= sh) continue; const k = (Y * sw + X) * 4; o[0] += d[k]; o[1] += d[k + 1]; o[2] += d[k + 2]; n++; }
    return n ? o.map(v => v / n) : null;
  };
  const dist = (a, b) => a && b ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) : null;
  const mez = (a, b) => a && b ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] : (a || b);
  let redondas = 0, decididas = 0;
  for (const [cx, cy, sx, sy] of [[0, 0, 1, 1], [W, 0, -1, 1], [W, H, -1, -1], [0, H, 1, -1]]) {
    const punta = px(cx + 3 * sx, cy + 3 * sy);
    const dentro = mez(px(cx + 18 * sx, cy + 4 * sy), px(cx + 4 * sx, cy + 18 * sy));
    const fuera = mez(px(cx + 18 * sx, cy - 6 * sy), px(cx - 6 * sx, cy + 18 * sy));
    const dfd = dist(dentro, fuera);
    if (dfd == null || dfd < 45 || !punta) continue;
    decididas++;
    if (dist(punta, fuera) < dist(punta, dentro) * 0.8) redondas++;
  }
  return { redondas, decididas };
}

// La carta DENTRO de algo más grande que se tomó por error (un libro, un cuadro del mantel, la carta de
// abajo): de las rectas largas que hay por dentro de cada lado, la combinación de 4 que forma una carta
// (proporción 63×88 y esquinas redondeadas) con los cantos más nítidos.
function buscarCartaDentro(d, sw, sh, outer, giro = 0.03, maxR = 8, minA = -Infinity, apoyoMin = 0.45, todas = null) {
  const R = rectasDelLado(d, sw, sh, outer, -0.01, 0.45, giro, maxR + (minA > -Infinity ? 4 : 0), apoyoMin);
  if (!R) return null;
  const lineas = R.lados.map(ld => ld.rectas.filter(r => r.a >= minA).slice(0, maxR).map(r => {
    const P = t => [ld.A[0] + (ld.B[0] - ld.A[0]) * t + ld.nx * (r.a + r.b * (t - 0.5)), ld.A[1] + (ld.B[1] - ld.A[1]) * t + ld.ny * (r.a + r.b * (t - 0.5))];
    return { p: P(0), q: P(1), r };
  }));
  if (lineas.some(l => !l.length)) return null;
  const cruce = (l1, l2) => {
    const [x1, y1] = l1.p, [x2, y2] = l1.q, [x3, y3] = l2.p, [x4, y4] = l2.q;
    const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4); if (Math.abs(den) < 1e-6) return null;
    const a = x1 * y2 - y1 * x2, b = x3 * y4 - y3 * x4;
    return [(a * (x3 - x4) - (x1 - x2) * b) / den, (a * (y3 - y4) - (y1 - y2) * b) / den];
  };
  const aO = quadArea(outer);
  let mejor = null;
  for (const l0 of lineas[0]) for (const l1 of lineas[1]) for (const l2 of lineas[2]) for (const l3 of lineas[3]) {
    // esquina k = cruce del lado k-1 con el lado k
    const L = [l0, l1, l2, l3], q = [];
    for (let k = 0; k < 4; k++) { const c = cruce(L[(k + 3) % 4], L[k]); if (!c) break; q.push(c); }
    if (q.length < 4) continue;
    const sh0 = cardShape(q);
    if (!sh0.ok || sh0.ratioErr > 0.035 || sh0.angErr > 6) continue;
    const ar = quadArea(q) / aO; if (ar < 0.12 || ar > 1.02) continue;
    const fz = L.reduce((t, l) => t + l.r.apoyo * Math.min(1, l.r.fuerza / 120), 0) / 4;
    if (!todas && mejor && fz + 0.6 < mejor.v) continue;
    const e = esquinasRedondas(d, sw, sh, q);
    // dentro de una mica el velo baja el contraste de alguna esquina: basta con 2 redondas y ninguna en punta
    if (todas ? (e.redondas < 2 || e.redondas < e.decididas) : e.redondas < 3) continue;
    const v = fz + e.redondas * 0.15 - sh0.ratioErr * 4;
    if (todas) todas.push({ v, pts: q, esq: e, ar });
    if (!mejor || v > mejor.v) mejor = { v, pts: q, esq: e };
  }
  return mejor;
}

// Funda/mica transparente: lo elegido es el plástico y la carta está adentro. Entre los dos queda un
// anillo que es la mesa vista a través del plástico: el mismo color de afuera, apenas aclarado (velo
// blanco parejo en R, G y B). El borde de una carta (dorado, plateado, negro, de color) no es eso.
// recuadros que salieron de sacar la carta de una mica: al medir, el canto no puede correrse hacia afuera
// (a pocos px está el filo brillante del plástico, que parece un canto más nítido)
const RECUADROS_MICA = [];
function esDeMica(q) {
  return RECUADROS_MICA.some(m => m.every((p, i) => Math.hypot(p[0] - q[i][0], p[1] - q[i][1]) <= 3));
}
function sacarDeMica(d, sw, sh, pts) {
  // de las cartas posibles por dentro, la más grande cuyo anillo sea mesa vista a través del plástico
  // (el recuadro del dibujo es más chico y su "anillo" es el borde de la carta: no pasa)
  for (const ap of [0.45, 0.25]) {
    const todas = [];
    buscarCartaDentro(d, sw, sh, pts, 0.03, 8, 3, ap, todas);
    todas.sort((a, b) => b.ar - a.ar);
    for (const c of todas.slice(0, 16)) { const r = anilloDeMica(d, sw, sh, pts, c); if (r) return r; }
  }
  return null;
}
function anilloDeMica(d, sw, sh, pts, den) {
  if (!den) return null;
  const ar = quadArea(den.pts) / quadArea(pts);
  if (ar < 0.6 || ar > 0.985) return null;
  const q = den.pts, cx = q.reduce((t, p) => t + p[0], 0) / 4, cy = q.reduce((t, p) => t + p[1], 0) / 4;
  const hg = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]);
  const col = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= sw || y >= sh) return null; const i = (y * sw + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const mediana = arr => { const v = arr.filter(Boolean); if (v.length < 6) return null; return [0, 1, 2].map(c => v.map(p => p[c]).sort((a, b) => a - b)[v.length >> 1]); };
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  let pasan = 0, fallan = 0, delgados = 0, anchoPaso = 0;
  for (let k = 0; k < 4; k++) {
    // lado k de adentro y el lado de afuera correspondiente
    const A = q[k], B = q[(k + 1) % 4], oA = pts[k], oB = pts[(k + 1) % 4];
    const ol = lineFrom([oA, oB]);
    let nx = (A[1] + B[1]) / 2 - cy, ny = -((A[0] + B[0]) / 2 - cx); // provisional
    // normal hacia afuera: perpendicular al lado, apuntando lejos del centro
    const ex = B[0] - A[0], ey = B[1] - A[1], L = Math.hypot(ex, ey) || 1;
    nx = ey / L; ny = -ex / L;
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
    const anillo = [], fuera = [], dentro = [];
    let sepMin = Infinity; const seps = [];
    for (let j = 2; j <= 18; j++) {
      const t = j / 20, px = A[0] + ex * t, py = A[1] + ey * t;
      // distancia, a lo largo de la normal, hasta la recta de afuera
      const dn = ol.nx * nx + ol.ny * ny; if (Math.abs(dn) < 1e-3) continue;
      const s = (ol.c - ol.nx * px - ol.ny * py) / dn;
      if (!(s > 0)) { sepMin = 0; continue; }
      sepMin = Math.min(sepMin, s); seps.push(s);
      dentro.push(col(px - nx * hg * 0.008, py - ny * hg * 0.008));
      for (const o of [0.015, 0.025]) fuera.push(col(px + nx * (s + hg * o), py + ny * (s + hg * o)));
      if (s < 4) continue;
      for (const f of [0.35, 0.5, 0.65]) anillo.push(col(px + nx * s * f, py + ny * s * f));
    }
    // anillo finito (mica pegada a ese lado): ahí solo se ve el filo brillante del plástico; no decide
    const esVelo = (X, O) => {
      const al = [0, 1, 2].map(c => O[c] > 245 ? null : (X[c] - O[c]) / (255 - O[c])).filter(v => v != null);
      return al.length >= 2 && Math.min(...al) >= -0.07 && Math.max(...al) <= 0.32 && Math.max(...al) - Math.min(...al) < 0.12;
    };
    const sepMed = seps.length ? seps.sort((a, b) => a - b)[seps.length >> 1] : 0;
    const O = mediana(fuera), I = mediana(dentro);
    if (!O || !I) continue;
    // lado finito: tiene que ser el canto de la carta (por dentro, carta), no una línea del plástico con mesa adentro
    if (sepMed < hg * 0.02) { if (esVelo(I, O)) fallan++; else delgados++; continue; }
    const R = mediana(anillo);
    if (!R) continue;
    // el anillo es parejo (mesa con velo), no mitad mesa y mitad borde de la carta
    const parejo = anillo.filter(c => c && dist(c, R) < 45).length / anillo.filter(Boolean).length;
    if (parejo < 0.7) { fallan++; continue; }
    if (esVelo(R, O) && dist(R, I) > 40) { pasan++; anchoPaso = Math.max(anchoPaso, sepMed); } else fallan++;
  }
  if (fallan) return null;
  // mica pegada: un solo lado con anillo ancho que pasa y los otros tres finitos
  return pasan >= 2 || (pasan === 1 && delgados === 3 && anchoPaso >= hg * 0.03) ? den : null;
}

// v52 — EL CANTO POR SALTOS CON HUECO. Fotos reales que fallaban: la mica o el toploader (su filo brillante
// y la mesa vista a través del plástico) tomados como la carta, un brillo indirecto que lava un lado, cartas
// doradas sobre madera o piel y cartas SIN borde (Mew RGB: tramado hasta el canto). Se endereza la zona
// alrededor de lo elegido y, en cada lado, se busca dónde el color SALTA de verdad: el salto se mide entre
// dos franjas separadas por un hueco (una línea fina, como el filo del plástico, no cuenta: a los dos lados
// de la línea hay lo mismo) y, de todas las rectas posibles de los 4 lados, se elige la combinación con forma
// de carta (63×88) cuyos lados tienen salto nítido y, POR FUERA, mesa (vista directa o a través del plástico:
// el mismo color con un velo claro parejo). El borde impreso o el dibujo nunca tienen mesa por fuera.
function cantoPorAnillos(d, sw, sh, pts, bg, fueraF = 0.05, dentroF = 0.2) {
  const D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const hq = (D(pts[0], pts[3]) + D(pts[1], pts[2])) / 2, wq = (D(pts[0], pts[1]) + D(pts[3], pts[2])) / 2;
  if (!(hq > 120 && wq > 80)) return null;
  const mOut = fueraF * hq, E = expandQuad(pts, mOut);
  if (!E) return null;
  const sc = Math.min(1, 900 / (hq + 2 * mOut)), Hr = Math.round((hq + 2 * mOut) * sc), Wr = Math.round((wq + 2 * mOut) * sc);
  let Hm; try { Hm = homography([[0, 0], [Wr, 0], [Wr, Hr], [0, Hr]], E); } catch (e) { return null; }
  const N = Wr * Hr, C = [new Float32Array(N), new Float32Array(N), new Float32Array(N)], ok = new Uint8Array(N);
  for (let y = 0; y < Hr; y++) for (let x = 0; x < Wr; x++) {
    const u = x + 0.5, v = y + 0.5, den = Hm[6] * u + Hm[7] * v + 1, X = (Hm[0] * u + Hm[1] * v + Hm[2]) / den, Y = (Hm[3] * u + Hm[4] * v + Hm[5]) / den;
    if (!(X >= 0 && Y >= 0 && X < sw - 1 && Y < sh - 1)) continue;
    const x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4, p = y * Wr + x;
    for (let c = 0; c < 3; c++) C[c][p] = (d[i + c] * (1 - fx) + d[i + 4 + c] * fx) * (1 - fy) + (d[j + c] * (1 - fx) + d[j + 4 + c] * fx) * fy;
    ok[p] = 1;
  }
  const n0 = mOut * sc, nMax = Math.round(n0 + dentroF * hq * sc), g = Math.max(2, Math.round(0.004 * Hr)), wv = Math.max(3, Math.round(0.006 * Hr));
  const NB = 24;
  // lado k: 0 izq, 1 arriba, 2 der, 3 abajo. (n hacia adentro, t a lo largo 0..1) → píxel enderezado
  const at = (k, n, t) => k === 0 ? [n, t * Hr] : k === 2 ? [Wr - 1 - n, t * Hr] : k === 1 ? [t * Wr, n] : [t * Wr, Hr - 1 - n];
  const lados = [];
  for (let k = 0; k < 4; k++) {
    const L = k % 2 === 0 ? Hr : Wr, bandas = [];
    for (let b = 0; b < NB; b++) {
      const t0 = 0.1 + 0.8 * b / NB, t1 = 0.1 + 0.8 * (b + 1) / NB, tc = (t0 + t1) / 2;
      const prof = new Float32Array((nMax + 1) * 3), cnt = new Float32Array(nMax + 1);
      for (let n = 0; n <= nMax; n++) for (let s0 = Math.round(t0 * L); s0 < Math.round(t1 * L); s0++) {
        const [x, y] = at(k, n, s0 / L), xi = Math.round(x), yi = Math.round(y);
        if (xi < 0 || yi < 0 || xi >= Wr || yi >= Hr) continue;
        const p = yi * Wr + xi; if (!ok[p]) continue;
        prof[n * 3] += C[0][p]; prof[n * 3 + 1] += C[1][p]; prof[n * 3 + 2] += C[2][p]; cnt[n]++;
      }
      for (let n = 0; n <= nMax; n++) if (cnt[n]) { prof[n * 3] /= cnt[n]; prof[n * 3 + 1] /= cnt[n]; prof[n * 3 + 2] /= cnt[n]; }
      const media = (a, z) => { const o = [0, 0, 0]; let m = 0; for (let n = Math.max(0, a); n <= Math.min(nMax, z); n++) if (cnt[n]) { o[0] += prof[n * 3]; o[1] += prof[n * 3 + 1]; o[2] += prof[n * 3 + 2]; m++; } return m ? o.map(v => v / m) : null; };
      const dif = (a, c) => a && c ? Math.abs(a[0] - c[0]) + Math.abs(a[1] - c[1]) + Math.abs(a[2] - c[2]) : 0;
      const paso = new Float32Array(nMax + 1);
      for (let n = 3 * g + wv; n <= nMax - 3 * g - wv; n++) {
        // salto chico (hueco g) y grande (hueco 3g): una línea fina solo da salto chico
        const s1 = dif(media(n + g, n + g + wv), media(n - g - wv, n - g)), s2 = dif(media(n + 3 * g, n + 3 * g + wv), media(n - 3 * g - wv, n - 3 * g));
        paso[n] = Math.min(s1, s2);
      }
      const mx = Math.max(...paso), picos = [];
      // el salto con hueco da una meseta de ~2g de ancho: el canto exacto es el corte que mejor parte la zona
      // en DOS tramos parejos (afuera / adentro), con la MEDIANA de cada tramo: una línea fina pegada (el filo
      // brillante de la mica) queda como unos pocos píxeles raros dentro de un tramo y no arrastra el corte
      const medT = (a, z) => { const v = [[], [], []]; for (let j = a; j <= z; j++) if (j >= 0 && j <= nMax && cnt[j]) for (let c = 0; c < 3; c++) v[c].push(prof[j * 3 + c]); if (!v[0].length) return null; return v.map(x => x.sort((p, q) => p - q)[x.length >> 1]); };
      // el tramo es FIJO (toda la meseta más un margen): así cada corte equivocado deja píxeles de un color
      // del lado del otro y paga por ellos
      let I0 = 0, I1 = 0;
      const corte = m => {
        const A = medT(I0, m - 1), B = medT(m, I1); if (!A || !B) return Infinity;
        let e = 0; for (let j = I0; j <= I1; j++) { if (j < 0 || j > nMax || !cnt[j]) continue; const r = j < m ? A : B; e += Math.abs(prof[j * 3] - r[0]) + Math.abs(prof[j * 3 + 1] - r[1]) + Math.abs(prof[j * 3 + 2] - r[2]); }
        return e;
      };
      for (let n = 1; n < nMax; n++) if (paso[n] >= 28 && paso[n] >= 0.22 * mx && paso[n] >= paso[n - 1] && paso[n] > paso[n + 1]) {
        let bm = n, bv = Infinity;
        I0 = n - 2 * g - 2 - wv; I1 = n + 2 + wv;
        for (let m = n - 2 * g - 1; m <= n + 2; m++) { const v = corte(m); if (v < bv) { bv = v; bm = m; } }
        // el corte m separa los píxeles m−1 | m: el canto está en m − ½; afinado con parábola
        const a0 = corte(bm - 1), a2 = corte(bm + 1), den = a0 - 2 * bv + a2;
        const sub = isFinite(den) && den > 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (a0 - a2) / den)) : 0;
        picos.push({ n: bm - 0.5 + sub, s: paso[n] });
      }
      picos.sort((a, c) => c.s - a.s);
      bandas.push({ tc, picos: picos.slice(0, 5), paso, media, valida: cnt[Math.round(n0)] > 0 && cnt[nMax] > 0 });
    }
    // rectas: votos (desplazamiento, inclinación)
    const KS = [-6, -4, -3, -2, -1, 0, 1, 2, 3, 4, 6].map(v => v * 0.003 * L), votos = new Map();
    for (const bd of bandas) for (const pk of bd.picos) for (let ki = 0; ki < KS.length; ki++) {
      const o = pk.n - KS[ki] * (bd.tc - 0.5), bin = Math.round(o * 2) + 50000, w = Math.min(pk.s, 250) / 250;
      for (const [db, f] of [[0, 1], [-1, 0.5], [1, 0.5]]) { const key = ki * 100000 + bin + db; votos.set(key, (votos.get(key) || 0) + w * f); }
    }
    const orden = [...votos.entries()].sort((a, c) => c[1] - a[1]), rectas = [];
    for (const [key, v] of orden) {
      const ki = Math.floor(key / 100000), o = (key - ki * 100000 - 50000) / 2;
      if (rectas.some(r => Math.abs(r.o - o) < Math.max(3, 1.25 * g))) continue;
      const kk = KS[ki], tol = Math.max(1.5, 0.0025 * Hr);
      let apoyo = 0, nv = 0; const fuerzas = [], fuera = [], dentro = [], lejos = [];
      for (const bd of bandas) {
        if (!bd.valida) continue; nv++;
        const n = o + kk * (bd.tc - 0.5), ni = Math.round(n);
        if (bd.picos.some(pk => Math.abs(pk.n - n) <= tol)) apoyo++;
        if (ni > 0 && ni < nMax) fuerzas.push(bd.paso[ni] || 0);
        fuera.push(bd.media(ni - g - 2 * wv, ni - g)); dentro.push(bd.media(ni + g, ni + g + 2 * wv)); lejos.push(bd.media(0, Math.max(1, Math.round(n0 * 0.5))));
      }
      if (!nv) continue;
      fuerzas.sort((a, c) => a - c);
      if ((fuerzas[fuerzas.length >> 1] || 0) < 15) continue;   // sin salto de verdad: no es un canto
      const med = a => { const v2 = a.filter(Boolean); if (!v2.length) return null; return [0, 1, 2].map(c => v2.map(x => x[c]).sort((p, q) => p - q)[v2.length >> 1]); };
      fuerzas.sort((a, c) => a - c);
      rectas.push({ o, k: kk, apoyo: apoyo / nv, fuerza: fuerzas[fuerzas.length >> 1] || 0, fuera: med(fuera), dentro: med(dentro), lejos: med(lejos) });
      if (rectas.length >= 8) break;
    }
    lados.push(rectas);
  }
  if (lados.some(r => !r.length)) return null;
  // ¿por fuera de la recta hay mesa? (la de la foto, o vista a través del plástico: velo claro parejo)
  const mesa = bg || [30, 30, 30];
  const pareceMesa = (X, refs) => X && refs.some(O => {
    if (!O) return false;
    const dd = Math.abs(X[0] - O[0]) + Math.abs(X[1] - O[1]) + Math.abs(X[2] - O[2]);
    if (dd < 40) return true;
    const al = [0, 1, 2].map(c => O[c] > 245 ? null : (X[c] - O[c]) / (255 - O[c])).filter(v => v != null);
    return al.length >= 2 && Math.min(...al) >= -0.08 && Math.max(...al) <= 0.4 && Math.max(...al) - Math.min(...al) < 0.13;
  });
  const dist3 = (a, b) => a && b ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) : 0;
  for (const rs of lados) {
    for (const r of rs) { r.mesaFuera = pareceMesa(r.fuera, [r.lejos, mesa]); r.distinto = dist3(r.dentro, r.fuera) > 45; }
    // un BRILLO pegado al canto (o el filo de la mica) da una recta por fuera con mesa afuera, pero se ve en
    // menos tramos que el canto de verdad, que sigue un poco más adentro: esa recta no cobra el premio de «mesa»
    const tapada = r => rs.some(o => o !== r && o.o > r.o + 1.5 && o.o - r.o <= 0.04 * Hr && o.apoyo >= r.apoyo + 0.15 && o.fuerza >= 60);
    for (const r of rs) r.val = r.apoyo * Math.min(1, r.fuerza / 120) + (r.mesaFuera ? (tapada(r) ? 0.1 : 0.45) : 0) + (r.distinto ? 0.1 : 0);
  }
  // recta del lado k → en coordenadas enderezadas: izq x = o + k(y/Hr − ½) …
  const punto = (L1, k1, L2, k2) => {
    // L1 vertical (k1 0 o 2), L2 horizontal (k2 1 o 3)
    // índice de píxel n → coordenada n + ½ (se muestreó en el centro de cada píxel)
    let x = k1 === 0 ? L1.o + 0.5 : Wr - 0.5 - L1.o, y = k2 === 1 ? L2.o + 0.5 : Hr - 0.5 - L2.o;
    for (let it = 0; it < 3; it++) {
      x = k1 === 0 ? L1.o + 0.5 + L1.k * (y / Hr - 0.5) : Wr - 0.5 - (L1.o + L1.k * (y / Hr - 0.5));
      y = k2 === 1 ? L2.o + 0.5 + L2.k * (x / Wr - 0.5) : Hr - 0.5 - (L2.o + L2.k * (x / Wr - 0.5));
    }
    const den = Hm[6] * x + Hm[7] * y + 1;
    return [(Hm[0] * x + Hm[1] * y + Hm[2]) / den, (Hm[3] * x + Hm[4] * y + Hm[5]) / den];
  };
  // lo que ya venía elegido es la recta de cada lado en n0 (si la hay): su puntaje sirve para no cambiar
  // un contorno bueno por otro apenas mejor puntuado
  const tolA = Math.max(2, 0.003 * Hr), actual = lados.map(rs => rs.filter(r => Math.abs(r.o - n0 + 0.5) <= tolA && Math.abs(r.k) <= 0.01 * Hr).sort((p, q) => q.val - p.val)[0] || null);
  const fA = cardShape(pts), vActual = actual.reduce((s2, r) => s2 + (r ? r.val : 0), 0) - (fA.ratioErr || 0) * 6;
  let mejor = null;
  for (const a of lados[0]) for (const b of lados[1]) for (const c of lados[2]) for (const e of lados[3]) {
    const q = [punto(a, 0, b, 1), punto(c, 2, b, 1), punto(c, 2, e, 3), punto(a, 0, e, 3)];
    const f = cardShape(q); if (!f.ok || f.ratioErr > 0.04 || f.angErr > 7) continue;
    const v = a.val + b.val + c.val + e.val - f.ratioErr * 6;
    if (!mejor || v > mejor.v + 1e-9) mejor = { v, pts: q, lados: [a, b, c, e], forma: f };
  }
  if (mejor) { mejor.vActual = vActual; mejor.actual = actual.map(r => r && { o: r.o, apoyo: r.apoyo, val: r.val }); }
  if (mejor && globalThis.__dbgAnillos) mejor.dbg = { todos: lados, E, Wr, Hr, n0 };
  return mejor;
}
// Puntaje de un recuadro tal como está (mismas reglas que cantoPorAnillos): sirve para comparar dos recuadros
// de la misma carta y quedarse con el que de verdad cae en el canto.
function puntajeCanto(d, sw, sh, pts, bg) {
  const r = cantoPorAnillos(d, sw, sh, pts, bg, 0.05, 0.12);
  return r ? r.vActual : -9;
}
// Desde lo elegido, con ventana normal y ancha (por si lo elegido quedó adentro de la carta), y una pasada
// más desde lo mejor para afinar. Devuelve la de mayor puntaje.
function cantoFinal(d, sw, sh, pts, bg) {
  let mejor = null, vActual = null;
  for (const [fu, de] of [[0.05, 0.2], [0.13, 0.2]]) {
    const r = cantoPorAnillos(d, sw, sh, pts, bg, fu, de);
    if (r && vActual == null) vActual = r.vActual;
    if (r && (!mejor || r.v > mejor.v)) mejor = r;
  }
  if (mejor) { const r2 = cantoPorAnillos(d, sw, sh, mejor.pts, bg, 0.04, 0.08); if (r2 && r2.v >= mejor.v - 0.05) mejor = r2; }
  if (mejor) mejor.vActual = vActual == null ? -1 : vActual;
  return mejor;
}

function bestCardQuad(d, sw, sh, q, refSig, sinCapsula = false) {
  const bg = q ? q.bg : [30, 30, 30];
  const alts = detectByLines(d, sw, sh).filter(a => interiorBusy(d, sw, sh, a.pts) >= 16);
  const qe = q && q.valid ? edgeContrast(d, sw, sh, q.pts) : { score: 0, mean: 0 };
  let pick = q && q.valid && interiorBusy(d, sw, sh, q.pts) >= 16 ? { pts: q.pts, score: qe.score, mean: qe.mean, how: 'contorno' } : null;
  if (alts.length) {
    // de las que cambian bien de color, la más grande (la carta, no su dibujo); entre las casi iguales,
    // la de salto de color más nítido (la que cae justo en el canto)
    const top = Math.max(...alts.map(a => a.score));
    let buenas = alts.filter(a => a.score >= top * 0.85);
    // si hay alguna con forma de carta, se descartan las estiradas (borde de la mesa o de una funda blanda)
    const conForma = buenas.filter(a => cardShape(a.pts).ratioErr <= 0.03);
    if (conForma.length) buenas = conForma;
    // una carta tiene las esquinas redondeadas: un cuadro del mantel, un libro o una funda, en punta
    const esq = a => a.esq || (a.esq = esquinasRedondas(d, sw, sh, a.pts));
    const redondas = buenas.filter(a => esq(a).decididas >= 3 && esq(a).redondas >= 3);
    if (redondas.length) buenas = redondas;
    else {
      const enPunta = buenas.filter(a => esq(a).decididas >= 3 && esq(a).redondas <= 1);
      if (enPunta.length < buenas.length) buenas = buenas.filter(a => !enPunta.includes(a));
    }
    let best = null;
    for (const a of buenas) if (!best || a.area > best.area * 1.04 || (a.area > best.area * 0.96 && a.score > best.score)) best = a;
    let fine = snapSides(d, sw, sh, best.pts, 0.035);
    if (fine) fine = snapSides(d, sw, sh, fine, 0.012) || fine;
    let alt = { pts: best.pts, score: best.score, mean: best.mean, how: 'rectas' };
    // el afinado no puede deformarla (saltar del canto al borde del dibujo de un solo lado)
    if (fine && cardShape(fine).ok && cardShape(fine).ratioErr <= Math.max(0.04, cardShape(best.pts).ratioErr + 0.015)) { const e = edgeContrast(d, sw, sh, fine); if (e.score >= best.score - 0.05) alt = { pts: fine, score: e.score, mean: e.mean, how: 'rectas' }; }
    // el contorno puede haber agarrado algo pegado a la carta (objeto, sombra): gana el canto más nítido
    if (!pick || alt.score > pick.score + 0.1) pick = alt;
    // ...y si lo del contorno tiene esquinas en punta y la de rectas las tiene redondas, es la de rectas
    else if (pick !== alt) { const e1 = esquinasRedondas(d, sw, sh, pick.pts), e2 = esquinasRedondas(d, sw, sh, alt.pts); if (e1.decididas >= 3 && e1.redondas <= 1 && e2.redondas >= 3) pick = alt; }
    // ¿funda rígida? por dentro de lo elegido hay otra carta con un anillo del color de la mesa
    const dentro = enFunda(d, sw, sh, pick.pts, alts, bg);
    if (dentro) pick = { ...dentro, how: 'funda' };
    // Si se sabe cómo se ve la carta (el dorso siempre es igual; el frente, si ya se reconoció), de los
    // marcos posibles gana el que más se parece al dibujo: el canto de la mesa o de la funda no se le parece.
    if (refSig) {
      const simOf = p => { const s = quadSignature(d, sw, sh, p); return Math.max(sigSim(s, refSig, false), sigSim(s, refSig, true)); };
      const simPick = simOf(pick.pts);
      let mejor = null;
      for (const a of alts.filter(a => a.score >= top * 0.7 && cardShape(a.pts).ok).sort((a, b) => b.score - a.score).slice(0, 40)) {
        const s = simOf(a.pts);
        if (!mejor || s > mejor.sim) mejor = { pts: a.pts, sim: s, score: a.score, mean: a.mean };
      }
      if (mejor && mejor.sim >= 0.6 && mejor.sim > simPick + 0.04) {
        let pts = mejor.pts;
        const fino = snapSides(d, sw, sh, pts, 0.012);
        if (fino && cardShape(fino).ok && simOf(fino) >= mejor.sim - 0.02) pts = fino;
        const e = edgeContrast(d, sw, sh, pts);
        pick = { pts, score: e.score, mean: e.mean, how: 'dibujo' };
      }
    }
  }
  if (pick && pick.pts) {
    // cada lado a su recta más nítida (un lado torcido por una sombra en la esquina)
    const pl = pulirLados(d, sw, sh, pick.pts);
    if (pl !== pick.pts) pick = { ...pick, pts: pl, how: pick.how + '+pulido' };
    // funda blanda: si el recuadro quedó en el filo del plástico, se pasa al canto de la carta
    const sf = quitarFunda(d, sw, sh, pick.pts);
    if (sf !== pick.pts) pick = { ...pick, pts: sf, how: pick.how + '+sinfunda' };
    // un lado cortado en el borde del dibujo (sombra, mesa del color del borde): se completa
    const cb = completarPorBorde(d, sw, sh, pick.pts);
    if (cb !== pick.pts) pick = { ...pick, pts: cb, how: pick.how + '+borde' };
    // un pedazo de mesa, el filo de un toploader u otra carta asomando por un lado: fuera
    const fa = quitarFranjaAjena(d, sw, sh, pick.pts);
    if (fa !== pick.pts) { const f2 = snapSides(d, sw, sh, fa, 0.008); pick = { ...pick, pts: f2 && cardShape(f2).ok ? f2 : fa, how: pick.how + '+sinfranja' }; }
    // si no tiene la forma 63×88 de una carta, le falta un trozo (p. ej. el encabezado sobre la piel)
    const c = completarProporcion(d, sw, sh, pick.pts);
    if (c !== pick.pts) {
      const r = refineQuad(d, sw, sh, c, bg);
      const fin = r && cardShape(r).ratioErr < cardShape(pick.pts).ratioErr ? r : c;
      pick = { ...pick, pts: fin, how: pick.how + '+proporcion' };
    }
  }
  // ¿lo elegido es de verdad una carta? Si sus esquinas no son redondas (un libro, un cuadro del mantel,
  // dos cartas juntas), se busca la carta por dentro de eso y, si no, en la foto entera
  if (pick && pick.pts && !sinCapsula) {
    const e0 = esquinasRedondas(d, sw, sh, pick.pts);
    if (e0.redondas < 3 && (e0.decididas >= 2 || /contorno/.test(pick.how))) {
      let dentro = buscarCartaDentro(d, sw, sh, pick.pts);
      if (!dentro) dentro = buscarCartaDentro(d, sw, sh, [[sw * 0.03, sh * 0.03], [sw * 0.97, sh * 0.03], [sw * 0.97, sh * 0.97], [sw * 0.03, sh * 0.97]], 0.16, 18);
      // si lo elegido ya tiene forma de carta y lo hallado es apenas más chico, lo hallado es un rectángulo
      // por dentro de la misma carta (el marco del dibujo): no se cambia
      const sh0 = cardShape(pick.pts);
      if (dentro && sh0.ok && sh0.ratioErr <= 0.02 && e0.redondas >= 2 && quadArea(dentro.pts) >= 0.8 * quadArea(pick.pts)) dentro = null;
      if (dentro) {
        let p2 = dentro.pts;
        const f1 = snapSides(d, sw, sh, p2, 0.012); if (f1 && cardShape(f1).ok && esquinasRedondas(d, sw, sh, f1).redondas >= 3) p2 = f1;
        const e = edgeContrast(d, sw, sh, p2);
        pick = { pts: p2, score: e.score, mean: e.mean, how: 'redondas' };
      }
    }
  }
  // funda/mica transparente más grande que la carta: se toma la carta de adentro, nunca el plástico
  if (pick && pick.pts) {
    const mi = sacarDeMica(d, sw, sh, pick.pts);
    if (mi) {
      let p2 = mi.pts;
      // afinar al canto, pero sin saltar al filo del plástico (que en una mica pegada está a pocos px)
      const f1 = snapSides(d, sw, sh, p2, 0.004), hq = Math.hypot(p2[3][0] - p2[0][0], p2[3][1] - p2[0][1]);
      if (f1 && cardShape(f1).ok && f1.every((p, i) => Math.hypot(p[0] - p2[i][0], p[1] - p2[i][1]) <= hq * 0.003)) p2 = f1;
      const e = edgeContrast(d, sw, sh, p2);
      pick = { pts: p2, score: e.score, mean: e.mean, how: pick.how + '+mica' };
      RECUADROS_MICA.push(p2.map(p => [p[0], p[1]])); if (RECUADROS_MICA.length > 8) RECUADROS_MICA.shift();
    }
  }
  if (pick && pick.pts && !sinCapsula) {
    // si lo elegido ya es una carta (esquinas redondas y su proporción), no es una cápsula: la cápsula de
    // una carta gradeada tiene otra proporción
    const e1 = esquinasRedondas(d, sw, sh, pick.pts), f1 = cardShape(pick.pts);
    // (PSA ~0,62, Beckett ~0,64, CGC ~0,63 contra 0,716 de la carta: más de 10 % de diferencia)
    const yaCarta = f1.ok && (f1.ratioErr <= 0.04 || (e1.redondas >= 3 && f1.ratioErr <= 0.05));
    const cap = yaCarta ? null : enCapsula(d, sw, sh, pick.pts, refSig);
    if (cap) pick = cap;
  }
  // v52: el canto final por anillos (mica, brillo, doradas, cartas sin borde). Solo cambia lo elegido si lo
  // nuevo puntúa claramente mejor que lo elegido medido con la misma regla.
  if (pick && pick.pts && !/capsula/.test(pick.how || '') && !globalThis.__sinAnillos) {
    const an = cantoFinal(d, sw, sh, pick.pts, q && q.bg);
    // y lo nuevo tiene que tener las esquinas REDONDAS de una carta (el marco del dibujo, la ventana de un
    // toploader o el filo de una mica tienen esquinas en punta o no muestran mesa en la punta)
    const redN = an && an.v > an.vActual + 0.8 ? esquinasRedondas(d, sw, sh, an.pts).redondas : -1;
    const redV = redN >= 0 ? esquinasRedondas(d, sw, sh, pick.pts).redondas : 9;
    if (an && an.v > an.vActual + 0.8 && an.forma && an.forma.ratioErr <= 0.03 && (redN >= redV || (redN >= 3 && redN >= redV - 1))) {
      const e = edgeContrast(d, sw, sh, an.pts);
      pick = { pts: an.pts, score: e.score, mean: e.mean, how: (pick.how || '') + '+anillos' };
    }
  }
  return pick || { pts: null, how: 'nada', score: 0 };
}

// Franja AJENA pegada a un lado (un pedazo de mesa, el filo de un toploader, otra carta asomando): en una
// carta, la franja junto al canto es el borde impreso y tiene el MISMO color en los 4 lados. Si uno o dos
// lados empiezan con otro color y unos mm más adentro aparece el color del borde de los demás lados, ese
// lado está corrido hacia afuera: se lleva hasta donde empieza el borde de verdad.
function quitarFranjaAjena(d, sw, sh, pts) {
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], pts);
  const col = (u, v) => {
    const den = Hm[6] * u + Hm[7] * v + 1, x = Math.round((Hm[0] * u + Hm[1] * v + Hm[2]) / den), y = Math.round((Hm[3] * u + Hm[4] * v + Hm[5]) / den);
    if (x < 0 || y < 0 || x >= sw || y >= sh) return null;
    const i = (y * sw + x) * 4; return [d[i], d[i + 1], d[i + 2]];
  };
  const MAXN = 72, ST = 1;
  const lados = {
    l: (n, t) => [n, t * H], r: (n, t) => [W - n, t * H], t: (n, t) => [t * W, n], b: (n, t) => [t * W, H - n],
  };
  const prof = {};
  for (const [k, f] of Object.entries(lados)) {
    prof[k] = [];
    for (let n = 0; n <= MAXN; n += ST) {
      const cs = [];
      for (let j = 0; j < 31; j++) { const c = col(...f(n, 0.2 + 0.6 * j / 30)); if (c) cs.push(c); }
      if (cs.length < 10) { prof[k].push(null); continue; }
      prof[k].push([0, 1, 2].map(ch => { const a = cs.map(c => c[ch]).sort((p, q) => p - q); return a[a.length >> 1]; }));
    }
  }
  const media = (k, a, b) => { const o = [0, 0, 0]; let n = 0; for (let i = Math.max(0, a); i <= Math.min(MAXN, b); i++) { const c = prof[k][i]; if (!c) continue; o[0] += c[0]; o[1] += c[1]; o[2] += c[2]; n++; } return n ? o.map(x => x / n) : null; };
  const dist = (a, b) => a && b ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) : 999;
  // LUZ sobre el borde (flash, reflejo, raya de luz): es el MISMO color del borde con un velo blanco encima,
  // parejo en R, G y B. Una franja ajena (mesa, otra carta, su sombra) cambia el color de otra manera.
  const esLuz = (c, base) => {
    if (!c || !base) return false;
    const a = [0, 1, 2].map(ch => (c[ch] - base[ch]) / Math.max(12, 255 - base[ch]));
    return Math.min(...a) > 0.08 && Math.max(...a) < 0.8 && Math.max(...a) - Math.min(...a) < 0.22;   // blanco del todo: puede ser una mesa blanca
  };
  const K = ['l', 'r', 't', 'b'], cerca = {};
  for (const k of K) cerca[k] = media(k, 4, 10);
  // otra carta DEL MISMO COLOR asomando: dentro de la franja del borde aparece una raya (el canto de la carta
  // de arriba y su sombra) con el color del borde a los dos lados. Abajo puede ser el texto del ©: abajo
  // solo cuenta si también hay raya en otro lado.
  const rayas = {};
  for (const k of K) {
    const B = cerca[k];
    for (let n = 9; n <= MAXN - 10; n++) {
      const centro = media(k, n - 1, n + 1);
      if (dist(centro, B) > 45 && dist(media(k, n + 5, n + 10), B) < 35 && dist(media(k, n - 9, n - 5), B) < 35 && !esLuz(centro, B)) {
        let fin = n; while (fin < n + 6 && dist(prof[k][fin + 1], B) > 30) fin++;
        rayas[k] = fin + 1; break;
      }
    }
  }
  const conRaya = K.filter(k => rayas[k] != null);
  if (conRaya.length && (conRaya.some(k => k !== 'b'))) {
    const P0 = { l: 0, r: 0, t: 0, b: 0 };
    for (const k of conRaya) if (k !== 'b' || conRaya.length >= 2) P0[k] = rayas[k];
    const Q = [[P0.l, P0.t], [W - P0.r, P0.t], [W - P0.r, H - P0.b], [P0.l, H - P0.b]].map(([u, v]) => {
      const den = Hm[6] * u + Hm[7] * v + 1; return [(Hm[0] * u + Hm[1] * v + Hm[2]) / den, (Hm[3] * u + Hm[4] * v + Hm[5]) / den];
    });
    const a0 = cardShape(pts), b0 = cardShape(Q);
    if (b0.ok && b0.ratioErr <= Math.max(0.035, a0.ratioErr + 0.01)) return Q;
  }
  // color del borde: el que comparten más lados (al menos 2)
  let ref = null, grupo = [];
  for (const k of K) { const g = K.filter(o => dist(cerca[k], cerca[o]) < 45); if (g.length > grupo.length) { grupo = g; ref = cerca[k]; } }
  if (grupo.length < 2 || grupo.length === 4) return pts;
  // los lados del grupo tienen que ser un borde parejo (no un dibujo que llega al canto)
  for (const k of grupo) if (dist(media(k, 3, 6), media(k, 8, 12)) > 40) return pts;
  const nuevo = { l: 0, r: 0, t: 0, b: 0 };
  let movidos = 0, conVelo = false;
  for (const k of K) {
    if (grupo.includes(k)) continue;
    let hallado = null;
    for (let n = 6; n <= MAXN - 14; n++) {
      const antes = media(k, n - 6, n - 2), despues = media(k, n + 2, n + 9), lejos = media(k, n + 3, n + 7);
      if (dist(despues, ref) < 40 && dist(lejos, ref) < 40 && dist(antes, ref) > 70) { hallado = n; if (esLuz(antes, ref)) conVelo = true; break; }
    }
    if (hallado == null) continue;
    // al subpíxel: el salto de color más fuerte cerca
    let bn = hallado, bg = -1;
    // (el salto tiene que dar al color del borde: no al de una raya de otra cosa pegada al canto)
    for (let n = hallado - 3; n <= hallado + 6; n++) { if (dist(media(k, n + 1, n + 2), ref) >= 45) continue; const g = dist(media(k, n + 1, n + 2), media(k, n - 2, n - 1)); if (g > bg) { bg = g; bn = n; } }
    nuevo[k] = bn; movidos++;
  }
  if (!movidos) return pts;
  const P = [[nuevo.l, nuevo.t], [W - nuevo.r, nuevo.t], [W - nuevo.r, H - nuevo.b], [nuevo.l, H - nuevo.b]].map(([u, v]) => {
    const den = Hm[6] * u + Hm[7] * v + 1; return [(Hm[0] * u + Hm[1] * v + Hm[2]) / den, (Hm[3] * u + Hm[4] * v + Hm[5]) / den];
  });
  const a = cardShape(pts), b = cardShape(P);
  if (!b.ok || b.ratioErr > Math.max(0.035, a.ratioErr + 0.01)) return pts;
  // la franja parece un velo de luz (el canto mismo iluminado) o algo gris pegado (otra carta): solo se
  // quita si así la forma queda más cerca de 63×88; si ya era una carta, la franja era su canto con luz
  if (conVelo && !(b.ratioErr < a.ratioErr - 0.004)) return pts;
  return P;
}

// Rectas largas cerca de cada lado del recuadro: por lado, ~60 líneas perpendiculares; en cada una los
// saltos de color; después una votación (Hough) por rectas o = a + b·t (o = cuánto hacia adentro).
// Devuelve, por lado, las rectas con apoyo de la mayoría de las líneas, con el color de afuera y de adentro.
function rectasDelLado(d, sw, sh, pts, desde, hasta, giro = 0.02, maxR = 8, apoyoMin = 0.45) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
  const hgt = Math.max(Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]), Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]));
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= sw || y >= sh) return null; const i = (y * sw + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const o0 = Math.round(desde * hgt), o1 = Math.round(hasta * hgt), NL = 60, h2 = 2;
  const lados = [];
  for (let k = 0; k < 4; k++) {
    const A = pts[k], B = pts[(k + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    let nx = -(B[1] - A[1]) / L, ny = (B[0] - A[0]) / L;            // normal hacia ADENTRO
    if (((A[0] + B[0]) / 2 - cx) * nx + ((A[1] + B[1]) / 2 - cy) * ny > 0) { nx = -nx; ny = -ny; }
    const lineas = [];
    for (let j = 0; j < NL; j++) {
      const t = 0.1 + 0.8 * j / (NL - 1), bx = A[0] + (B[0] - A[0]) * t, by = A[1] + (B[1] - A[1]) * t;
      const prof = [];
      for (let o = o0 - h2 - 1; o <= o1 + h2 + 1; o++) prof.push(at(bx + nx * o, by + ny * o));
      lineas.push({ t, prof });
    }
    // votos: cada salto fuerte (máximo local) de cada línea vota por las rectas que pasan por él
    const NB = Math.round(giro * 2000) + 1, bMax = giro * L, votos = new Map();
    const sal = [];
    lineas.forEach((ln, j) => {
      const { prof } = ln, g = [];
      for (let i = 0; i < prof.length; i++) {
        if (i < h2 || i >= prof.length - h2 || !prof[i - h2] || !prof[i + h2]) { g.push(0); continue; }
        let a = [0, 0, 0], b = [0, 0, 0], ok = true;
        for (let q = 1; q <= h2; q++) { const P = prof[i - q], Q = prof[i + q]; if (!P || !Q) { ok = false; break; } for (let c = 0; c < 3; c++) { a[c] += P[c]; b[c] += Q[c]; } }
        g.push(ok ? (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])) / h2 : 0);
      }
      ln.g = g;
      for (let i = 1; i < g.length - 1; i++) if (g[i] >= 24 && g[i] >= g[i - 1] && g[i] > g[i + 1]) sal.push({ j, o: o0 - h2 - 1 + i, v: g[i] });
    });
    for (const s of sal) {
      const tt = lineas[s.j].t - 0.5;
      for (let bi = 0; bi < NB; bi++) {
        const b = -bMax + 2 * bMax * bi / (NB - 1), a = Math.round(s.o - b * tt), key = bi * 100000 + (a + 50000);
        const v = votos.get(key) || { n: new Set(), s: 0, a, b }; if (!v.n.has(s.j)) { v.n.add(s.j); v.s += s.v; } votos.set(key, v);
      }
    }
    // rectas con apoyo (≥ 45 % de las líneas), sin repetir (separadas ≥ 3 px)
    const cand = [...votos.values()].filter(v => v.n.size >= NL * apoyoMin).sort((x, y) => y.n.size - x.n.size || y.s - x.s);
    const rectas = [];
    for (const v of cand) if (!rectas.some(r => Math.abs(r.a - v.a) < 3)) rectas.push(v);
    // afinar cada recta (media de los saltos cercanos) y medir colores a cada lado
    const salida = rectas.slice(0, maxR).map(v => {
      const cerca = sal.filter(s => Math.abs(s.o - (v.a + v.b * (lineas[s.j].t - 0.5))) <= 1.5);
      const mp = new Map(); for (const s of cerca) if (!mp.has(s.j) || mp.get(s.j).v < s.v) mp.set(s.j, s);
      const us = [...mp.values()];
      let st = 0, so = 0, stt = 0, sto = 0; for (const s of us) { const t = lineas[s.j].t - 0.5; st += t; so += s.o; stt += t * t; sto += t * s.o; }
      const n = us.length, den = n * stt - st * st, b = den ? (n * sto - st * so) / den : 0, a = (so - b * st) / n;
      const banda = (d0, d1) => {
        const v3 = [[], [], []];
        lineas.forEach(ln => { const oc = a + b * (ln.t - 0.5); for (let o = Math.round(oc + d0); o <= Math.round(oc + d1); o++) { const c = ln.prof[o - (o0 - h2 - 1)]; if (c) for (let q = 0; q < 3; q++) v3[q].push(c[q]); } });
        return v3[0].length ? v3.map(x => x.sort((p, q) => p - q)[x.length >> 1]) : null;
      };
      return { a, b, apoyo: n / NL, fuerza: us.reduce((t, s) => t + s.v, 0) / Math.max(1, n), fuera: banda(-6, -2), dentro: banda(2, 6) };
    }).sort((x, y) => x.a - y.a);
    lados.push({ A, B, nx, ny, L, rectas: salida });
  }
  return { lados, hgt };
}

// Dorso: entre el canto y el marco medido, ¿se ve el borde AZUL del reverso a los 4 lados? (mediana de
// la franja central de cada lado; azul = el canal azul claramente por encima del rojo y del verde, aun con
// luz cálida). Si el recuadro quedó en una funda o en la mesa, esa franja tiene otro color.
// v55 · El canto de la carta por la BANDA DEL BORDE (Diego: "no quiero que agarres la mica").
// Por cada lado, en 41 líneas perpendiculares, se recorre desde bien afuera (9 % del alto) hacia adentro y
// se busca dónde EMPIEZA el borde impreso: el primer punto desde el que hay "color de borde" seguido
// (≥ 0,6 % del alto) y por fuera no. Lo de afuera (mesa, mica, toploader, la mesa vista por el plástico) no
// es del color del borde. Con los puntos de cada lado se ajusta una recta (la carta puede estar algo girada
// dentro de la mica) y con las 4 rectas, la carta. Devuelve el recuadro grueso (después se afina al canto)
// y cuánto se movió cada lado (en fracción del alto), o null si no hay acuerdo suficiente.
//  esBorde(r, g, b) → ¿es color de borde? (dorso: azul)
function cantoPorBanda(d, sw, sh, pts, esBorde, o = {}) {
  const ext = o.ext ?? 0.09, inn = o.inn ?? 0.12, runF = o.run ?? 0.006;
  const Hc = (Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]) + Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1])) / 2;
  if (!(Hc > 60)) return null;
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], pts);
  const map = (u, v) => { const den = Hm[6] * u + Hm[7] * v + 1; return [(Hm[0] * u + Hm[1] * v + Hm[2]) / den, (Hm[3] * u + Hm[4] * v + Hm[5]) / den]; };
  const smp = (u, v) => {
    const [x, y] = map(u, v);
    if (!(x >= 0 && y >= 0 && x < sw - 1 && y < sh - 1)) return null;
    const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, out = [0, 0, 0];
    for (let q = 0; q < 3; q++) {
      const i = (y0 * sw + x0) * 4 + q;
      out[q] = (d[i] * (1 - fx) + d[i + 4] * fx) * (1 - fy) + (d[i + sw * 4] * (1 - fx) + d[i + sw * 4 + 4] * fx) * fy;
    }
    return out;
  };
  const step = Math.max(0.35, H / Hc);              // ≈ 1 px de la foto, en unidades de la carta
  const nMin = -ext * H, nMax = inn * H, run = Math.max(3, Math.ceil(runF * H / step));
  const lados = [
    (n, t) => [n, t * H], (n, t) => [t * W, n], (n, t) => [W - n, t * H], (n, t) => [t * W, H - n],   // izq, arriba, der, abajo
  ];
  const res = [];
  for (let s = 0; s < 4; s++) {
    const pt = [], anchos = [];
    for (let li = 0; li <= 40; li++) {
      const t = 0.18 + 0.64 * li / 40, col = [];
      for (let n = nMin; n <= nMax; n += step) { const c = smp(...lados[s](n, t)); col.push(c); }
      const es = col.map(c => c ? (esBorde(c[0], c[1], c[2]) ? 1 : 0) : -1);
      // el primer punto (desde afuera) con borde seguido por dentro y SIN borde justo por fuera
      let hit = -1;
      const minRun = o.frac ?? 1;
      for (let k = 4; k + run < es.length; k++) {
        if (es[k] !== 1) continue;
        let si = 0; for (let j = 0; j < run; j++) if (es[k + j] === 1) si++;
        if (si < run * minRun) continue;
        let fuera = 0, nul = 0; for (let j = 1; j <= 4; j++) { if (es[k - j] === 1) fuera++; if (es[k - j] === -1) nul++; }
        if (fuera <= 1 && nul === 0) { hit = k; }
        break;   // el primer tramo de borde decide: si por fuera también es "borde", esta línea no sirve
      }
      if (hit < 0) continue;
      // subpíxel: cruce a mitad de camino entre lo de afuera y el borde (en la medida que mejor los separa)
      let pos = hit - 0.5;
      if (o.medida) {
        const m = col.map(c => c ? o.medida(c[0], c[1], c[2]) : NaN);
        const md = a => { const v = a.filter(x => !isNaN(x)).sort((p, q) => p - q); return v.length ? v[v.length >> 1] : NaN; };
        const fu = md(m.slice(Math.max(0, hit - 5), hit - 1)), de = md(m.slice(hit + 1, hit + run));
        if (Math.abs(de - fu) > 6) {
          const cruce = (f, k0 = hit - 6, k1 = hit + 5) => { const lv = fu + (de - fu) * f; for (let k = k0; k <= k1; k++) { const a = m[k], b = m[k + 1]; if ((a - lv) * (b - lv) <= 0 && a !== b) return k + (lv - a) / (b - a); } return NaN; };
          const p50 = cruce(0.5, hit - 3, hit + 2); if (!isNaN(p50)) pos = p50;
          // ancho de la transición (20 %→80 %), en pasos ≈ px de la foto: canto nítido ≈ 1, foto real borrosa 2–5
          const w = Math.abs(cruce(0.8) - cruce(0.2)); if (!isNaN(w)) anchos.push(w * step / H * Hc);
        }
      }
      pt.push([t, nMin + pos * step]);
    }
    if (pt.length < 41 * (o.minF ?? 0.45)) return null;
    // recta n = a + b·t con los puntos que acuerdan (mediana ± 0,5 % del alto), dos pasadas
    const ns = pt.map(p => p[1]).sort((a, b) => a - b), med = ns[ns.length >> 1];
    let inl = pt.filter(p => Math.abs(p[1] - med) <= 0.005 * H);
    if (inl.length < pt.length * 0.6) return null;
    const fit = q => { const m = q.length, st = q.reduce((a, p) => a + p[0], 0) / m, sn = q.reduce((a, p) => a + p[1], 0) / m; let num = 0, den = 0; for (const p of q) { num += (p[0] - st) * (p[1] - sn); den += (p[0] - st) ** 2; } const b = den ? num / den : 0; return [sn - b * st, b]; };
    let [a, b] = fit(inl);
    inl = pt.filter(p => Math.abs(p[1] - (a + b * p[0])) <= 0.003 * H);
    if (inl.length < pt.length * 0.55) return null;
    [a, b] = fit(inl);
    const ruido = Math.sqrt(inl.reduce((z, p) => z + (p[1] - (a + b * p[0])) ** 2, 0) / inl.length);
    const ancho = anchos.length ? anchos.sort((p, q) => p - q)[anchos.length >> 1] : 1;
    res.push({ a, b, n: a + b * 0.5, acuerdo: inl.length / 41, ruido, ancho });
  }
  if (o.lineas) return { res, Hc, map, lados };
  // las 4 rectas en la foto y sus cruces
  const linea = s => { const r = res[s], p0 = map(...lados[s](r.a + r.b * 0, 0)), p1 = map(...lados[s](r.a + r.b * 1, 1)); return [p0, p1]; };
  const cruce = (A, B) => {
    const [[x1, y1], [x2, y2]] = A, [[x3, y3], [x4, y4]] = B, den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(den) < 1e-9) return null;
    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den; return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
  };
  const L = [0, 1, 2, 3].map(linea);
  const q = [cruce(L[0], L[1]), cruce(L[1], L[2]), cruce(L[2], L[3]), cruce(L[3], L[0])];
  if (q.some(p => !p)) return null;
  const forma = cardShape(q);
  if (!forma.ok || forma.ratioErr > (o.maxRatio ?? 0.03)) return null;
  return { pts: q, mov: res.map(r => r.n / H), acuerdo: Math.min(...res.map(r => r.acuerdo)) };
}
// el borde del dorso: azul (también con poca luz o luz cálida)
const AZUL_DORSO = (r, g, b) => b >= 1.12 * Math.max(r, g) && b - Math.max(r, g) >= 8;
// Dorso: si el recuadro no empieza donde empieza el azul (tomó la mica, el toploader o la mesa vista por el
// plástico, o se metió en el dibujo), se lleva al canto de verdad. Solo cambia si algún lado se mueve
// ≥ 0,5 % del alto; si no, deja el recuadro como estaba (ya es el canto).
function dorsoPorBorde(d, sw, sh, pts) {
  return porBanda(d, sw, sh, pts, AZUL_DORSO, { medida: (r, g, b) => b - Math.max(r, g), anchoK: globalThis.__anchoK ?? 0 });
}
// Con las rectas de la banda: cada lado que no empieza donde empieza el borde (más de 1,2 px de la foto,
// descontando el corrimiento común de los 4 lados: el filo blanco del cartón deja el salto de color 1–2 px
// adentro en todos) se lleva a su recta. Los demás lados quedan como estaban.
function porBanda(d, sw, sh, pts, esB, op) {
  const R = cantoPorBanda(d, sw, sh, pts, esB, { ...op, lineas: true });
  if (!R || !R.res) return null;
  const { res, Hc, map, lados } = R, px = res.map(r => r.n / H * Hc);
  const bias = Math.max(-2.5, Math.min(2.5, px.reduce((a, v) => Math.abs(v) < Math.abs(a) ? v : a, px[0])));
  // op.ruidoK: el lado solo cuenta como corrido si se aparta más que k veces el ruido de su propia recta
  // (en fotos reales el JPG y el desenfoque mueven el canto 1–3 px sin que haya mica)
  const cambia = px.map((v, s) => Math.abs(v - bias) > Math.max(op.tolPx ?? 1.2, op.ruidoK ? op.ruidoK * res[s].ruido / H * Hc : 0, op.tolRel ? op.tolRel * Hc : 0, op.anchoK ? op.anchoK * res[s].ancho : 0));
  if (!cambia.some(Boolean)) return null;
  // un lado que se ACHICA porque esa franja es el borde lavado por un brillo (raya de luz sobre el canto):
  // la franja es el color del borde con un velo blanco parejo en R, G y B → es luz, el lado no se mueve
  {
    const col = (s, n0, n1) => { const v = [[], [], []]; for (let t = 0.25; t <= 0.75; t += 0.025) for (let n = n0; n <= n1; n += Math.max(0.5, (n1 - n0) / 6)) { const [x, y] = map(...lados[s](n, t)); const xi = Math.round(x), yi = Math.round(y); if (xi < 0 || yi < 0 || xi >= sw || yi >= sh) continue; const i = (yi * sw + xi) * 4; for (let q = 0; q < 3; q++) v[q].push(d[i + q]); } return v[0].length ? v.map(a => a.sort((p, q) => p - q)[a.length >> 1]) : null; };
    // color del borde: justo por dentro de la recta nueva, en los lados que no cambian (o en todos)
    const ref = [0, 1, 2, 3].filter(s => !cambia[s]); const usar = ref.length ? ref : [0, 1, 2, 3];
    const cbs = usar.map(s => col(s, res[s].n + 0.004 * H, res[s].n + 0.01 * H)).filter(Boolean);
    if (cbs.length) {
      const cb = [0, 1, 2].map(q => cbs.map(c => c[q]).sort((a, b) => a - b)[cbs.length >> 1]);
      for (let s = 0; s < 4; s++) {
        if (!cambia[s] || res[s].n <= 0.002 * H) continue;          // solo al achicar
        const fr = col(s, 0.15 * res[s].n, 0.85 * res[s].n); if (!fr) continue;
        const f = [0, 1, 2].map(q => (fr[q] - cb[q]) / Math.max(10, 255 - cb[q]));
        if (Math.min(...f) >= 0.12 && Math.max(...f) - Math.min(...f) <= 0.14) cambia[s] = false;
      }
      if (!cambia.some(Boolean)) return null;
    }
  }
  const linea = s => {
    const r = res[s], sh0 = bias / Hc * H;
    const a = cambia[s] ? r.a - sh0 : 0, b = cambia[s] ? r.b : 0;
    return [map(...lados[s](a, 0)), map(...lados[s](a + b, 1))];
  };
  const cruce = (A, B) => {
    const [[x1, y1], [x2, y2]] = A, [[x3, y3], [x4, y4]] = B, den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (Math.abs(den) < 1e-9) return null;
    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den; return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
  };
  const L = [0, 1, 2, 3].map(linea);
  const q = [cruce(L[0], L[1]), cruce(L[1], L[2]), cruce(L[2], L[3]), cruce(L[3], L[0])];
  if (q.some(p => !p)) return null;
  const forma = cardShape(q);
  if (!forma.ok || forma.ratioErr > (op.maxRatio ?? 0.03)) return null;
  return { pts: q, mov: px.map(v => v / Hc), movPx: px, bias, cambia };
}

// Frente ya reconocido: el color del borde sale de la imagen oficial (mitad del ancho del borde, centro de
// cada lado). Si los 4 lados no son del mismo color (arte completo, sin borde), no hay banda: null.
function colorBordeOficial(base, f) {
  if (!base || !f || !['iL', 'iR', 'iT', 'iB'].every(k => f[k] > 0.8 && f[k] < 20)) return null;
  const med = (x0, x1, y0, y1) => {
    const v = [[], [], []];
    for (let y = Math.round(y0); y < y1; y++) for (let x = Math.round(x0); x < x1; x++) { const k = (y * W + x) * 4; for (let q = 0; q < 3; q++) v[q].push(base[k + q]); }
    return v[0].length ? v.map(a => a.sort((p, q) => p - q)[a.length >> 1]) : null;
  };
  const bl = W * f.iL / 100, br = W * f.iR / 100, bt = H * f.iT / 100, bb = H * f.iB / 100;
  const cs = [med(bl * 0.3, bl * 0.7, H * 0.2, H * 0.8), med(W - br * 0.7, W - br * 0.3, H * 0.2, H * 0.8), med(W * 0.2, W * 0.8, bt * 0.3, bt * 0.7), med(W * 0.2, W * 0.8, H - bb * 0.7, H - bb * 0.3)];
  if (cs.some(c => !c)) return null;
  const cr = c => { const t = c[0] + c[1] + c[2] + 1; return [c[0] / t, c[1] / t]; }, lu = c => c[0] + c[1] + c[2] + 1;
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const a = cr(cs[i]), b = cr(cs[j]);
    if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > 0.08 || Math.max(lu(cs[i]), lu(cs[j])) / Math.min(lu(cs[i]), lu(cs[j])) > 1.6) return null;
  }
  return [0, 1, 2].map(q => cs.map(c => c[q]).sort((a, b) => a - b)[1.5 | 0] / 2 + cs.map(c => c[q]).sort((a, b) => a - b)[2] / 2);
}
// clasificador "¿es del color del borde?" para un color de borde dado (la luz de la foto cambia el brillo)
function esColorDe(cb) {
  // el tinte del borde (color menos su gris) aguanta el velo de la mica y la luz: el velo lo achica un poco,
  // pero no lo gira. Bordes sin tinte (plateado, blanco, negro): por brillo.
  const m0 = (cb[0] + cb[1] + cb[2]) / 3, u = [cb[0] - m0, cb[1] - m0, cb[2] - m0], nu = Math.hypot(...u);
  if (nu < 10) return (r, g, b) => {
    const m = (r + g + b) / 3, k = (m + 1) / (m0 + 1);
    return k >= 0.62 && k <= 1.55 && Math.hypot(r - m, g - m, b - m) < 14;
  };
  return (r, g, b) => {
    const m = (r + g + b) / 3, x = [r - m, g - m, b - m], nx = Math.hypot(...x);
    if (nx < nu * 0.4 || nx > nu * 2.5) return false;
    const k = (m + 1) / (m0 + 1);
    if (k < 0.35 || k > 3.2) return false;
    return (x[0] * u[0] + x[1] * u[1] + x[2] * u[2]) / (nx * nu) >= 0.88;
  };
}
// Frente con la imagen oficial: igual que el dorso, el recuadro tiene que empezar donde empieza el borde
function frentePorBorde(d, sw, sh, pts, ref) {
  const cb = ref && colorBordeOficial(ref.base, ref.frame);
  if (!cb) return null;
  // medida para el subpíxel: distancia al color del borde (en negativo: crece hacia el borde)
  const medida = (r, g, b) => -(Math.abs(r - cb[0]) + Math.abs(g - cb[1]) + Math.abs(b - cb[2]));
  return porBanda(d, sw, sh, pts, esColorDe(cb), { frac: 0.8, medida });
}

// Frente SIN imagen oficial ("solo agarra el centro"): si alrededor del recuadro hay, en los 4 lados, una
// franja del MISMO color (el borde impreso) y más afuera otra cosa (la mesa), el recuadro es el dibujo: la
// carta es más grande. Solo agranda. No vale si esa franja es la mesa vista a través de un plástico (mismo
// color con un velo parejo) ni si la mesa es del color de la franja.
// color del borde visto en la foto, justo por dentro del recuadro (0,5–1,5 % del alto), si ≥ 3 lados coinciden
function colorBordeDentro(d, sw, sh, pts) {
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], pts);
  const at = (u, v) => { const den = Hm[6] * u + Hm[7] * v + 1, x = Math.round((Hm[0] * u + Hm[1] * v + Hm[2]) / den), y = Math.round((Hm[3] * u + Hm[4] * v + Hm[5]) / den); if (x < 0 || y < 0 || x >= sw || y >= sh) return null; const i = (y * sw + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const lados = [(n, t) => [n, t * H], (n, t) => [t * W, n], (n, t) => [W - n, t * H], (n, t) => [t * W, H - n]];
  const med = s => { const v = [[], [], []]; for (let t = 0.2; t <= 0.8; t += 0.02) for (let n = 0.005 * H; n <= 0.015 * H; n += 2) { const c = at(...lados[s](n, t)); if (!c) return null; for (let q = 0; q < 3; q++) v[q].push(c[q]); } return v.map(a => a.sort((p, q) => p - q)[a.length >> 1]); };
  const cs = [0, 1, 2, 3].map(med);
  if (cs.some(c => !c)) return null;
  const mismo = (a, b) => esColorDe(a)(b[0], b[1], b[2]) && esColorDe(b)(a[0], a[1], a[2]);
  let g = null; for (let i = 0; i < 4; i++) { const x = cs.filter(c => mismo(cs[i], c)); if (!g || x.length > g.length) g = x; }
  if (g.length < 3) return null;
  return [0, 1, 2].map(q => { const v = g.map(c => c[q]).sort((a, b) => a - b); return v[v.length >> 1]; });
}
function frenteSinRef(d, sw, sh, pts) {
  const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], pts);
  const at = (u, v) => { const den = Hm[6] * u + Hm[7] * v + 1, x = Math.round((Hm[0] * u + Hm[1] * v + Hm[2]) / den), y = Math.round((Hm[3] * u + Hm[4] * v + Hm[5]) / den); if (x < 0 || y < 0 || x >= sw || y >= sh) return null; const i = (y * sw + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const lados = [(n, t) => [n, t * H], (n, t) => [t * W, n], (n, t) => [W - n, t * H], (n, t) => [t * W, H - n]];
  const med = (n0, n1, s) => { const v = [[], [], []]; for (let t = 0.2; t <= 0.8; t += 0.02) for (let n = n0; n <= n1; n += 2) { const c = at(...lados[s](n, t)); if (!c) return null; for (let q = 0; q < 3; q++) v[q].push(c[q]); } return v.map(a => a.sort((p, q) => p - q)[a.length >> 1]); };
  const anillo = [0, 1, 2, 3].map(s => med(-0.016 * H, -0.006 * H, s));
  const mesa = [0, 1, 2, 3].map(s => med(-0.1 * H, -0.09 * H, s));
  if (anillo.some(c => !c) || mesa.some(c => !c)) return null;
  const mismo = (a, b) => esColorDe(a)(b[0], b[1], b[2]) && esColorDe(b)(a[0], a[1], a[2]);
  // la franja de los lados que coinciden (al menos 2; un lado puede estar ya en el canto: afuera, mesa)
  let grupo = null;
  for (let i = 0; i < 4; i++) { const g = anillo.filter(c => mismo(anillo[i], c)); if (!grupo || g.length > grupo.length) grupo = g; }
  if (grupo.length < 2) return null;
  const cb = [0, 1, 2].map(q => { const v = grupo.map(c => c[q]).sort((a, b) => a - b); return (v[(v.length - 1) >> 1] + v[v.length >> 1]) / 2; });
  const es = esColorDe(cb);
  // la mesa no puede ser del color de la franja, y la franja no puede ser la mesa con un velo blanco parejo
  for (const t of mesa) {
    if (es(t[0], t[1], t[2])) return null;
    const v = [0, 1, 2].map(q => (cb[q] - t[q]) / Math.max(8, 255 - t[q]));
    if (Math.min(...v) > -0.02 && Math.max(...v) - Math.min(...v) <= 0.07) return null;
  }
  const medida = (r, g, b) => -(Math.abs(r - cb[0]) + Math.abs(g - cb[1]) + Math.abs(b - cb[2]));
  const r = porBanda(d, sw, sh, pts, es, { frac: 0.8, medida, ext: 0.11, inn: 0.03 });
  if (!r || !r.cambia.some(Boolean) || !r.cambia.every((c, i) => !c || r.mov[i] < -0.008)) return null;
  return r;
}

function bordeAzulDorso(d, sw, sh, pts, f) {
  const b = new Uint8ClampedArray(warpImage(d, sw, sh, pts));
  const med = (x0, x1, y0, y1) => {
    const v = [[], [], []];
    for (let y = Math.round(y0); y < y1; y += 2) for (let x = Math.round(x0); x < x1; x += 2) { const k = (y * W + x) * 4; for (let q = 0; q < 3; q++) v[q].push(b[k + q]); }
    return v[0].length ? v.map(a => a.sort((p, q) => p - q)[a.length >> 1]) : null;
  };
  const cs = [med(W * f.iL / 100 * 0.25, W * f.iL / 100 * 0.75, H * 0.2, H * 0.8), med(W * (1 - f.iR / 100 * 0.75), W * (1 - f.iR / 100 * 0.25), H * 0.2, H * 0.8),
    med(W * 0.2, W * 0.8, H * f.iT / 100 * 0.25, H * f.iT / 100 * 0.75), med(W * 0.2, W * 0.8, H * (1 - f.iB / 100 * 0.75), H * (1 - f.iB / 100 * 0.25))];
  return cs.every(c => c && c[2] >= 1.25 * Math.max(c[0], c[1]) && c[2] - Math.max(c[0], c[1]) >= 12);
}

// v53 · Frente: segunda prueba, independiente de la medida, hecha con el COLOR del borde (fotos reales).
// Por cada lado, en ~60 líneas perpendiculares al canto: el borde liso tiene que ser de UN color parejo
// desde el canto hasta el marco medido, y justo ahí (al medio del salto, como mucho a 1 px) tiene que
// empezar otro color. Por fuera del canto tiene que verse otra cosa (mesa, funda), así el recuadro está
// en el canto. Si el marco cayó en una línea de texto, en un brillo o en el dibujo de un arte completo,
// la franja no es pareja o el salto no está donde dice la medida, y no vale.
function bordeColorFrente(d, sw, sh, pts, f, tolPx = 0.6) {
  const b = warpImage(d, sw, sh, pts);
  const px = (x, y) => { x = Math.max(0, Math.min(W - 1, Math.round(x))); y = Math.max(0, Math.min(H - 1, Math.round(y))); const k = (y * W + x) * 4; return [b[k], b[k + 1], b[k + 2]]; };
  const dist = (a, c) => Math.abs(a[0] - c[0]) + Math.abs(a[1] - c[1]) + Math.abs(a[2] - c[2]);
  const lados = { iL: [W, (n, t) => px(n, t * H)], iR: [W, (n, t) => px(W - 1 - n, t * H)], iT: [H, (n, t) => px(t * W, n)], iB: [H, (n, t) => px(t * W, H - 1 - n)] };
  const out = {};
  for (const [k, [largo, at]] of Object.entries(lados)) {
    const w = f[k] / 100 * largo;
    if (!(w >= 6)) return { ok: false, lado: k, por: 'fino' };
    const ts = []; for (let j = 0; j < 60; j++) ts.push(0.22 + 0.56 * j / 59);
    // color del borde: mediana del tercio central de la franja, en todas las líneas
    const v3 = [[], [], []];
    for (const t of ts) for (let n = Math.round(w * 0.35); n <= w * 0.65; n++) { const c = at(n, t); for (let q = 0; q < 3; q++) v3[q].push(c[q]); }
    const col = v3.map(a => a.sort((p, q) => p - q)[a.length >> 1]);
    let parejas = 0, conSalto = 0, fuera = 0; const pos = [], cantos = [];
    for (const t of ts) {
      // color del borde EN ESTA LÍNEA (la luz de una foto real cambia a lo largo del lado)
      const l3 = [[], [], []];
      for (let n = Math.round(w * 0.35); n <= w * 0.65; n++) { const c = at(n, t); for (let q = 0; q < 3; q++) l3[q].push(c[q]); }
      const cl = l3.map(a => a.sort((p, q) => p - q)[a.length >> 1]);
      // pareja: casi toda la franja (≥ 85 %) del color del borde (un brillo o una motita no la anula)
      let malos = 0, tot = 0;
      for (let n = Math.round(w * 0.2); n <= w * 0.8; n++) { tot++; if (dist(at(n, t), cl) > 50) malos++; }
      // (abajo va impreso el copyright DENTRO del borde: ahí se admite más texto, pero junto al marco no)
      let cerca = 0; for (let n = Math.round(w * 0.75); n <= w - 1.5; n++) if (dist(at(n, t), cl) > 50) cerca++;
      const pareja = malos <= tot * (k === 'iB' ? 0.4 : 0.15) && cerca <= 1 && dist(cl, col) <= 150;
      if (pareja) parejas++;
      // canto: afuera (mesa, funda) se ve otra cosa, y el salto afuera→borde cae justo en el recuadro
      const af = [0, 0, 0]; for (let n = -7; n <= -4; n++) { const c = at(n, t); for (let q = 0; q < 3; q++) af[q] += c[q] / 4; }
      const ca = dist(af, cl);
      if (ca >= 45) {
        fuera++;
        let pv = dist(at(-7, t), cl);
        for (let n = -6; n <= 4; n++) {
          const dn = dist(at(n, t), cl);
          if (dn <= ca / 2) { cantos.push(n - 1 + (pv - ca / 2) / Math.max(1, pv - dn) + 0.5); break; }
          pv = dn;
        }
      }
      const adentro = [0, 0, 0]; for (let n = Math.round(w + 2); n <= w + 5; n++) { const c = at(n, t); for (let q = 0; q < 3; q++) adentro[q] += c[q] / 4; }
      const salto = dist(adentro, cl);
      if (!pareja || salto < 60) continue;
      conSalto++;
      // el salto se busca hacia atrás desde adentro: el último punto con color de borde antes del marco
      // (así el texto impreso más afuera dentro del borde no confunde)
      let prev = dist(at(Math.round(w + 5), t), cl);
      for (let n = Math.round(w + 4); n >= w * 0.3; n--) {
        const dn = dist(at(n, t), cl);
        if (dn < salto / 2) { pos.push(n + (salto / 2 - dn) / Math.max(1, prev - dn) + 0.5); break; }
        prev = dn;
      }
    }
    pos.sort((p, q) => p - q);
    const m = pos.length ? pos[pos.length >> 1] : NaN, iqr = pos.length >= 8 ? pos[Math.floor(pos.length * 0.75)] - pos[Math.floor(pos.length * 0.25)] : 99;
    cantos.sort((p, q) => p - q);
    const k0 = cantos.length ? cantos[cantos.length >> 1] : NaN;
    out[k] = { w: +w.toFixed(1), m: +m.toFixed(1), iqr: +iqr.toFixed(1), parejas: parejas / ts.length, saltos: conSalto / ts.length, fuera: fuera / ts.length, canto: +k0.toFixed(2), col };
    const o = out[k];
    // el ancho real de la franja es (marco − canto): los dos saltos tienen que caer donde dice la medida
    // (en fotos reales el salto del canto cae 1–2 px adentro por el filo del cartón, parejo a los 4 lados)
    if (o.parejas < 0.75 || o.saltos < 0.6 || o.fuera < 0.6 || o.iqr > 2 || !(Math.abs(m - w) <= tolPx) || !(Math.abs(k0) <= 2.5)) return { ok: false, lado: k, lados: out };
  }
  // el centrado rehecho con los dos saltos medidos aquí (canto y marco) tiene que dar lo mismo (±0,5 puntos):
  // si un canto del recuadro quedó corrido (otra carta pegada, sombra), los anchos de un par no cuadran
  for (const [a, c] of [['iL', 'iR'], ['iT', 'iB']]) {
    const pa = out[a].m - out[a].canto, pc = out[c].m - out[c].canto;
    if (!(Math.abs(pa / (pa + pc) - f[a] / (f[a] + f[c])) * 100 <= 0.5)) return { ok: false, lado: a, por: 'canto', lados: out };
  }
  // el borde impreso es el MISMO a los 4 lados: mismo matiz y brillo parecido (si un lado del recuadro
  // se comió el borde entero, su "borde" es otra cosa: la franja del texto, el dibujo)
  const matiz = c => { const t = c[0] + c[1] + c[2] + 1; return [c[0] / t, c[1] / t, c[2] / t]; };
  const ks = Object.keys(out);
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const a = out[ks[i]].col, c = out[ks[j]].col, ma = matiz(a), mc = matiz(c);
    const dm = Math.abs(ma[0] - mc[0]) + Math.abs(ma[1] - mc[1]) + Math.abs(ma[2] - mc[2]);
    const la = a[0] + a[1] + a[2] + 10, lc = c[0] + c[1] + c[2] + 10;
    if (dm > 0.15 || Math.max(la / lc, lc / la) > 1.8) return { ok: false, lado: ks[j], por: 'distinto', lados: out };
  }
  return { ok: true, lados: out };
}

// Control final del recuadro: cada lado tiene que caer JUSTO sobre una recta larga y nítida de la
// foto (el canto de la carta) y, por dentro de los 4 lados, tiene que verse el MISMO borde de la carta
// (si un lado quedó en el filo de una funda, por dentro de ese lado se ve la mesa, no el borde).
// Si no, la medida del centrado no vale aunque salga "pareja".
function ladosFirmes(d, sw, sh, pts) {
  const R = rectasDelLado(d, sw, sh, pts, -0.008, 0.008, 0.01);
  if (!R) return { ok: false, lados: [false, false, false, false] };
  const dist = (a, b) => a && b ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) : 999;
  const tolA = Math.max(3, 0.003 * R.hgt);
  const sel = R.lados.map(ld => ld.rectas.filter(r => r.apoyo >= 0.6 && dist(r.fuera, r.dentro) >= 30 && Math.abs(r.a) <= tolA && Math.abs(r.b) <= Math.max(4, 0.004 * ld.L))
    .sort((x, y) => Math.abs(x.a) - Math.abs(y.a))[0] || null);
  const lados = sel.map(Boolean);
  // mismo borde = mismo matiz (una sombra o la luz despareja solo lo oscurecen) y brillo parecido
  // (a menos de 2,5×). Por dentro del filo de una funda se ve la mesa: otro matiz o mucho más oscuro.
  const matiz = c => { const t = c[0] + c[1] + c[2] + 1; return [c[0] / t, c[1] / t, c[2] / t]; };
  let difBorde = 0, razon = 1;
  if (lados.every(Boolean)) for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    const a = sel[i].dentro, b = sel[j].dentro, ma = matiz(a), mb = matiz(b);
    difBorde = Math.max(difBorde, Math.abs(ma[0] - mb[0]) + Math.abs(ma[1] - mb[1]) + Math.abs(ma[2] - mb[2]));
    const la = a[0] + a[1] + a[2] + 10, lb = b[0] + b[1] + b[2] + 10;
    razon = Math.max(razon, la / lb, lb / la);
  }
  return { ok: lados.every(Boolean) && difBorde <= 0.12 && razon <= 2.5, lados, difBorde, razon, dentro: sel.map(r => r && r.dentro) };
}

// Afinado final de cada lado: la recta larga más nítida cerca del lado (permite que esté algo girada
// respecto al recuadro: un canto mal seguido en una esquina con sombra tuerce el lado entero).
// Solo cuentan los escalones de color francos (no las rayas finas de una funda o un reflejo).
function pulirLados(d, sw, sh, pts) {
  const R = rectasDelLado(d, sw, sh, pts, -0.015, 0.015, 0.05);
  if (!R) return pts;
  const dist = (a, b) => a && b ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) : 0;
  let movio = false;
  const sel = R.lados.map(ld => {
    let best = null;
    for (const r of ld.rectas) {
      const c = dist(r.fuera, r.dentro);
      if (r.apoyo < 0.6 || c < 45) continue;
      const v = r.apoyo * Math.min(c, 160);
      // a igualdad, la más cercana a donde ya estaba (no saltar al filo de una funda)
      if (!best || v > best.v * 1.1 || (v > best.v / 1.1 && Math.abs(r.a) < Math.abs(best.r.a))) best = { r, v };
    }
    if (best && (Math.abs(best.r.a) > 0.5 || Math.abs(best.r.b) > 0.5)) movio = true;
    return best ? { off: best.r.a, b: best.r.b } : { off: 0, b: 0 };
  });
  if (!movio) return pts;
  const lineas = R.lados.map((ld, k) => {
    const P = t => { const x = ld.A[0] + (ld.B[0] - ld.A[0]) * t, y = ld.A[1] + (ld.B[1] - ld.A[1]) * t, o = sel[k].off + sel[k].b * (t - 0.5); return [x + ld.nx * o, y + ld.ny * o]; };
    return lineFrom([P(0), P(1)]);
  });
  const out = [];
  for (let k = 0; k < 4; k++) {
    const l1 = lineas[(k + 3) % 4], l2 = lineas[k], det = l1.nx * l2.ny - l1.ny * l2.nx;
    if (Math.abs(det) < 1e-6) return pts;
    out.push([(l1.c * l2.ny - l1.ny * l2.c) / det, (l1.nx * l2.c - l1.c * l2.nx) / det]);
  }
  return cardShape(out).ok ? out : pts;
}

// Funda blanda (transparente): el recuadro agarró el filo del plástico. Por cada lado, si más adentro
// hay otra recta larga y lo que queda entre las dos se ve como la mesa de afuera (plástico transparente)
// mientras que por dentro de la segunda ya es la carta, el canto de la carta es la segunda.
function quitarFunda(d, sw, sh, pts) {
  const R = rectasDelLado(d, sw, sh, pts, -0.015, 0.075);
  if (!R) return pts;
  const dist = (a, b) => a && b ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) : 999;
  const nuevas = [];
  let movio = false;
  for (const ld of R.lados) {
    const rs = ld.rectas.filter(r => r.apoyo >= 0.5);
    // la recta del recuadro actual (la más cercana a 0)
    let e1 = null; for (const r of rs) if (Math.abs(r.a) <= R.hgt * 0.012 && (!e1 || Math.abs(r.a) < Math.abs(e1.a))) e1 = r;
    let usar = e1 ? e1.a : 0, b = e1 ? e1.b : 0;
    if (e1) {
      for (const e2 of rs) {
        const sep = e2.a - e1.a;
        if (sep < R.hgt * 0.005 || sep > R.hgt * 0.07) continue;
        // entre las dos: igual a lo de afuera del plástico; adentro de la segunda: distinto (la carta)
        if (dist(e2.fuera, e1.fuera) < 50 && dist(e2.dentro, e1.fuera) > 70 && dist(e2.dentro, e2.fuera) > 60) { usar = e2.a; b = e2.b; movio = true; break; }
      }
    }
    nuevas.push({ ...ld, off: usar, b });
  }
  if (!movio) return pts;
  // rectas finales: punto del lado corrido hacia adentro "off" (con su inclinación b)
  const lineas = nuevas.map(ld => {
    const P = t => { const x = ld.A[0] + (ld.B[0] - ld.A[0]) * t, y = ld.A[1] + (ld.B[1] - ld.A[1]) * t, o = ld.off + ld.b * (t - 0.5); return [x + ld.nx * o, y + ld.ny * o]; };
    return lineFrom([P(0), P(1)]);
  });
  const out = [];
  for (let k = 0; k < 4; k++) {
    const l1 = lineas[(k + 3) % 4], l2 = lineas[k], det = l1.nx * l2.ny - l1.ny * l2.nx;
    if (Math.abs(det) < 1e-6) return pts;
    out.push([(l1.c * l2.ny - l1.ny * l2.c) / det, (l1.nx * l2.c - l1.c * l2.nx) / det]);
  }
  return cardShape(out).ok ? out : pts;
}

// Un lado cortado en el borde del dibujo (la sombra o la mesa oscura se confunden con un borde oscuro):
// justo afuera de ese lado sigue una franja del MISMO color que el borde de los otros lados. El borde
// mide lo mismo en mm a los 4 lados, así que ese lado se corre hacia afuera hasta su canto (la recta
// que esté a una distancia parecida al ancho del borde de enfrente) o, si no se ve, ese mismo ancho.
function completarPorBorde(d, sw, sh, pts) {
  const R = rectasDelLado(d, sw, sh, pts, -0.075, 0.085);
  if (!R) return pts;
  const dist = (a, b) => a && b ? Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) : 999;
  const h = R.hgt;
  // por lado: recta del canto actual (cerca de 0) y la primera recta de adentro (fin del borde)
  const info = R.lados.map(ld => {
    const rs = ld.rectas.filter(r => r.apoyo >= 0.5);
    let e0 = null; for (const r of rs) if (Math.abs(r.a) <= h * 0.01 && (!e0 || Math.abs(r.a) < Math.abs(e0.a))) e0 = r;
    const inner = rs.filter(r => r.a > h * 0.012 && r.a < h * 0.075).sort((x, y) => x.a - y.a)[0] || null;
    return { ld, rs, e0, inner };
  });
  const nuevas = info.map(x => ({ off: 0, b: x.e0 ? x.e0.b : 0 }));
  let movio = false;
  for (let k = 0; k < 4; k++) {
    const x = info[k], op = info[(k + 2) % 4];
    if (!x.e0 || !op.e0 || !op.inner) continue;
    const colBorde = op.e0.dentro;                                         // color del borde de enfrente
    // afuera de este lado: ¿el mismo color que el borde? (y distinto de lo de afuera de enfrente)
    if (dist(x.e0.fuera, colBorde) > 45 || dist(x.e0.fuera, op.e0.fuera) < 60) continue;
    // y por dentro de este lado ya no hay franja de borde: lo de adentro es distinto del borde
    if (dist(x.e0.dentro, colBorde) < 45) continue;
    const w = op.inner.a;                                                  // ancho del borde de enfrente
    let mejor = null;
    for (const r of x.rs) if (r.a < -w * 0.4 && r.a > -w * 1.9 && dist(r.dentro, colBorde) < 50 && (!mejor || Math.abs(-r.a - w) < Math.abs(-mejor.a - w))) mejor = r;
    nuevas[k] = mejor ? { off: mejor.a, b: mejor.b } : { off: -w, b: x.e0.b };
    movio = true;
  }
  if (!movio) return pts;
  const lineas = info.map(({ ld }, k) => {
    const P = t => { const x = ld.A[0] + (ld.B[0] - ld.A[0]) * t, y = ld.A[1] + (ld.B[1] - ld.A[1]) * t, o = nuevas[k].off + nuevas[k].b * (t - 0.5); return [x + ld.nx * o, y + ld.ny * o]; };
    return lineFrom([P(0), P(1)]);
  });
  const out = [];
  for (let k = 0; k < 4; k++) {
    const l1 = lineas[(k + 3) % 4], l2 = lineas[k], det = l1.nx * l2.ny - l1.ny * l2.nx;
    if (Math.abs(det) < 1e-6) return pts;
    out.push([(l1.c * l2.ny - l1.ny * l2.c) / det, (l1.nx * l2.c - l1.c * l2.nx) / det]);
  }
  return cardShape(out).ok && cardShape(out).ratioErr <= cardShape(pts).ratioErr + 0.01 ? out : pts;
}

// Funda transparente: entre su borde y la carta se ve la mesa (anillo ancho, del color de afuera).
function enFunda(d, sw, sh, outer, alts, bg) {
  const inQ = p => { let sg = 0; for (let k = 0; k < 4; k++) { const A = outer[k], B = outer[(k + 1) % 4]; const c = Math.sign((B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0])); if (c && sg && c !== sg) return false; if (c) sg = c; } return true; };
  const colorMedio = (pts, f0, f1) => {   // color medio de la franja entre las fracciones f0..f1 del centro al borde
    const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
    const v = [[], [], []];
    for (let k = 0; k < 4; k++) for (let j = 1; j < 12; j++) {
      const A = pts[k], B = pts[(k + 1) % 4], t = j / 12, bx = A[0] + (B[0] - A[0]) * t, by = A[1] + (B[1] - A[1]) * t;
      for (let q = 0; q <= 4; q++) {
        const f = f0 + (f1 - f0) * q / 4, x = Math.round(cx + (bx - cx) * f), y = Math.round(cy + (by - cy) * f);
        if (x < 0 || y < 0 || x >= sw || y >= sh) continue;
        const i = (y * sw + x) * 4; v[0].push(d[i]); v[1].push(d[i + 1]); v[2].push(d[i + 2]);
      }
    }
    // mediana: no la mueven el canto brillante de la funda ni algún reflejo
    return v[0].length ? v.map(a => a.sort((x, y) => x - y)[a.length >> 1]) : null;
  };
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const aO = quadArea(outer);
  const validas = [];
  for (const a of alts) {
    const r = quadArea(a.pts) / aO;
    if (r < 0.6 || r > 0.9 || a.score < 0.7 || !a.pts.every(inQ)) continue;
    // separación pareja de al menos ~4,5 % de la altura en los 4 lados (el borde de una carta es más fino)
    const hg = Math.hypot(a.pts[3][0] - a.pts[0][0], a.pts[3][1] - a.pts[0][1]);
    // por lado: distancia del medio de cada lado de adentro a la recta del lado de la funda
    const sep = a.pts.map((p, i) => {
      const q = a.pts[(i + 1) % 4], mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
      let bestD = Infinity;
      for (let k = 0; k < 4; k++) {
        const A = outer[k], B = outer[(k + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
        bestD = Math.min(bestD, Math.abs((B[0] - A[0]) * (my - A[1]) - (B[1] - A[1]) * (mx - A[0])) / L);
      }
      return bestD / hg;
    });
    if (Math.min(...sep) < 0.045) continue;
    // anillo entre la funda y la carta, comparado con la mesa de afuera
    const anillo = colorMedio(outer, 0.9, 0.96), fuera = colorMedio(outer, 1.04, 1.1);
    if (!anillo || !fuera) continue;
    if (dist(anillo, fuera) > 90 || dist(anillo, fuera) > a.mean * 0.6) continue;
    validas.push(a);
  }
  if (!validas.length) return null;
  // la carta es la más grande de las de adentro (no su dibujo), entre las que cambian bien de color
  const tope = Math.max(...validas.map(a => a.score));
  let best = null;
  for (const a of validas) if (a.score >= tope * 0.85 && (!best || quadArea(a.pts) > quadArea(best.pts) * 1.03 || (quadArea(a.pts) > quadArea(best.pts) * 0.97 && a.score > best.score))) best = a;
  let fine = snapSides(d, sw, sh, best.pts, 0.035);
  if (fine) fine = snapSides(d, sw, sh, fine, 0.012) || fine;
  return { pts: fine && cardShape(fine).ok ? fine : best.pts, score: best.score, mean: best.mean };
}

function outerFrame(d, sw, sh, pts) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
  const lumAt = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= sw || y >= sh) return null; const i = (y * sw + x) * 4; return 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; };
  const hgt = Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]);
  const sides = [];
  for (let k = 0; k < 4; k++) {
    const A = pts[k], B = pts[(k + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const tx = (B[0] - A[0]) / L, ty = (B[1] - A[1]) / L;
    let nx = ty, ny = -tx;
    if (((A[0] + B[0]) / 2 - cx) * nx + ((A[1] + B[1]) / 2 - cy) * ny < 0) { nx = -nx; ny = -ny; }
    const maxO = Math.round(hgt * 0.09), found = [], ringVals = [];
    for (let j = 0; j < 16; j++) {
      const t = 0.2 + 0.6 * j / 15, bx = A[0] + (B[0] - A[0]) * t, by = A[1] + (B[1] - A[1]) * t;
      const prof = [];
      for (let o = 0; o <= maxO; o++) { const v = lumAt(bx + nx * o, by + ny * o); if (v == null) return null; prof.push(v); }
      let bi = -1, bv = 0;
      for (let o = Math.round(hgt * 0.02); o < prof.length - 2; o++) { const g = Math.abs(prof[o + 2] - prof[o - 2]); if (g > bv) { bv = g; bi = o; } }
      if (bi > 0 && bv > 8) found.push(bi);
      ringVals.push(...prof.slice(2, Math.max(3, Math.round(hgt * 0.015))));
    }
    const ring = ringVals.reduce((a, b) => a + b, 0) / ringVals.length;
    const sd = Math.sqrt(ringVals.reduce((a, b) => a + (b - ring) ** 2, 0) / ringVals.length);
    if (ring < 175 || sd > 18) return null;                          // marco claro y parejo en los 4 lados
    let off = null;
    if (found.length >= 11) {
      found.sort((a, b) => a - b);
      const md = found[found.length >> 1];
      if (found.filter(o => Math.abs(o - md) <= Math.max(2, hgt * 0.006)).length >= 10) off = md;
    }
    sides.push({ A, B, nx, ny, off });
  }
  // un lado sin borde visible toma el ancho del lado opuesto (la sombra suele verse solo en dos lados)
  for (let k = 0; k < 4; k++) if (sides[k].off == null) sides[k].off = sides[(k + 2) % 4].off;
  if (sides.some(sd => sd.off == null)) return null;
  const offs = sides.map(sd => sd.off / hgt);
  if (Math.max(...offs) - Math.min(...offs) > 0.03) return null;
  const out = [];
  for (let k = 0; k < 4; k++) {
    const L = sd => lineFrom([[sd.A[0] + sd.nx * sd.off, sd.A[1] + sd.ny * sd.off], [sd.B[0] + sd.nx * sd.off, sd.B[1] + sd.ny * sd.off]]);
    const l1 = L(sides[(k + 3) % 4]), l2 = L(sides[k]);
    const det = l1.nx * l2.ny - l1.ny * l2.nx; if (Math.abs(det) < 1e-6) return null;
    out.push([(l1.c * l2.ny - l1.ny * l2.c) / det, (l1.nx * l2.c - l1.c * l2.nx) / det]);
  }
  return cardShape(out).ok ? out : null;
}

// Una carta mide siempre 63×88 mm. Si el recuadro hallado es más corto (o más angosto) que eso,
// casi seguro se quedó en una línea del dibujo (p. ej. sobre la piel, el borde amarillo se pierde y
// se corta el encabezado): se alarga lo que falta por el lado (o los dos) donde el canto se ve mejor.
function completarProporcion(d, sw, sh, pts) {
  const sh0 = cardShape(pts);
  if (sh0.ratioErr < 0.03) return pts;
  const L = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  const wdt = (L(pts[0], pts[1]) + L(pts[3], pts[2])) / 2, hgt = (L(pts[0], pts[3]) + L(pts[1], pts[2])) / 2;
  const vertical = hgt >= wdt;
  const largo = vertical ? hgt : wdt, corto = vertical ? wdt : hgt;
  // cuánto falta en el lado largo (si el corto es demasiado largo) o en el corto
  const faltaLargo = corto / CARD_RATIO - largo, faltaCorto = largo * CARD_RATIO - corto;
  const mueve = (q, a, b, desdeA, desdeB, dist) => {   // corre el lado a-b hacia afuera
    const o = q.map(p => [p[0], p[1]]);
    for (const [i, j] of [[a, desdeA], [b, desdeB]]) {
      const dx = q[i][0] - q[j][0], dy = q[i][1] - q[j][1], n = Math.hypot(dx, dy) || 1;
      o[i] = [q[i][0] + dx / n * dist, q[i][1] + dy / n * dist];
    }
    return o;
  };
  // lados: arriba (0,1 desde 3,2), abajo (3,2 desde 0,1), izquierda (0,3 desde 1,2), derecha (1,2 desde 0,3)
  const arriba = (q, t) => mueve(q, 0, 1, 3, 2, t), abajo = (q, t) => mueve(q, 3, 2, 0, 1, t);
  const izq = (q, t) => mueve(q, 0, 3, 1, 2, t), der = (q, t) => mueve(q, 1, 2, 0, 3, t);
  let A, B, falta;
  if (faltaLargo > 0) { falta = faltaLargo; [A, B] = vertical ? [arriba, abajo] : [izq, der]; }
  else if (faltaCorto > 0) { falta = faltaCorto; [A, B] = vertical ? [izq, der] : [arriba, abajo]; }
  else return pts;
  if (falta > largo * 0.25) return pts;                  // demasiado: no es esto
  const cands = [];
  for (let k = 0; k <= 4; k++) { const fa = falta * k / 4; cands.push(B(A(pts, fa), falta - fa)); }
  const dentro = q => q.every(([x, y]) => x >= 0 && y >= 0 && x < sw && y < sh);
  let mejor = null;
  for (const q of cands) {
    if (!dentro(q)) continue;
    const e = edgeContrast(d, sw, sh, q), v = e.score + e.mean / 200;
    if (!mejor || v > mejor.v) mejor = { q, v };
  }
  return mejor ? mejor.q : pts;
}

// ¿Agarramos solo el interior? Desde cada lado se mira hacia afuera: si hay una franja pareja de otro
// color (el borde de la carta) y recién después empieza la mesa, en los 4 lados, la carta es más grande.
function expandToOuter(d, sw, sh, pts) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
  const hgt = Math.max(Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]), Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]));
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= sw || y >= sh) return null; const i = (y * sw + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const maxO = Math.round(hgt * 0.1), far = Math.round(hgt * 0.13);
  const offs = [];
  for (let k = 0; k < 4; k++) {
    const A = pts[k], B = pts[(k + 1) % 4], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    let nx = (B[1] - A[1]) / L, ny = -(B[0] - A[0]) / L;
    if (((A[0] + B[0]) / 2 - cx) * nx + ((A[1] + B[1]) / 2 - cy) * ny < 0) { nx = -nx; ny = -ny; }
    const found = [];
    for (let j = 0; j < 14; j++) {
      const t = 0.2 + 0.6 * j / 13, bx = A[0] + (B[0] - A[0]) * t, by = A[1] + (B[1] - A[1]) * t;
      const T = at(bx + nx * far, by + ny * far); if (!T) return null;          // la mesa, bien afuera
      const prof = []; for (let o = 0; o <= maxO; o++) { const c = at(bx + nx * o, by + ny * o); if (!c) return null; prof.push(c); }
      // primera posición desde la que ya todo es mesa
      let o0 = -1;
      for (let o = 0; o <= maxO - 3; o++) if (dist(prof[o], T) < 45 && dist(prof[o + 1], T) < 45 && dist(prof[o + 2], T) < 45 && dist(prof[o + 3], T) < 45) { o0 = o; break; }
      if (o0 < 0) { found.push(null); continue; }
      // la franja anterior debe ser pareja y distinta de la mesa (borde de la carta, no sombra)
      const band = prof.slice(Math.round(o0 * 0.25), Math.max(Math.round(o0 * 0.25) + 1, Math.round(o0 * 0.8)));
      const m = [0, 1, 2].map(c => band.reduce((s, p) => s + p[c], 0) / band.length);
      const sd = Math.sqrt(band.reduce((s, p) => s + dist(p, m) ** 2, 0) / band.length);
      found.push(dist(m, T) > 60 && sd < 45 ? o0 : 0);
    }
    const ok = found.filter(v => v != null);
    if (ok.length < 9) return null;
    ok.sort((a, b) => a - b);
    const md = ok[ok.length >> 1];
    if (ok.filter(v => Math.abs(v - md) <= Math.max(3, hgt * 0.008)).length < 8) return null;
    offs.push(md);
  }
  if (offs.some(o => o < hgt * 0.015 || o > hgt * 0.095)) return null;
  const out = expandQuad(pts, offs);
  return out && cardShape(out).ok ? out : null;
}

// Cuántos lados tienen "dibujo" justo por dentro del contorno (un borde de carta es de color parejo).
function busyInnerSides(d, sw, sh, pts) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
  const hgt = Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]);
  let bad = 0;
  for (let k = 0; k < 4; k++) {
    const A = pts[k], B = pts[(k + 1) % 4], vals = [];
    for (let j = 0; j < 24; j++) {
      const t = 0.15 + 0.7 * j / 23;
      const bx = A[0] + (B[0] - A[0]) * t, by = A[1] + (B[1] - A[1]) * t;
      const L = Math.hypot(cx - bx, cy - by), o = hgt * 0.015;
      const x = Math.round(bx + (cx - bx) / L * o), y = Math.round(by + (cy - by) / L * o);
      if (x < 0 || y < 0 || x >= sw || y >= sh) continue;
      const i = (y * sw + x) * 4; vals.push([d[i], d[i + 1], d[i + 2]]);
    }
    // dispersión robusta (mediana): el ruido de la foto o un detalle suelto no cuentan
    const md = a => [...a].sort((p, q) => p - q)[a.length >> 1];
    const m = [0, 1, 2].map(c => md(vals.map(v => v[c])));
    const sd = 1.48 * md(vals.map(v => Math.hypot(v[0] - m[0], v[1] - m[1], v[2] - m[2])));
    if (sd > 48) bad++;
  }
  return bad;
}

// Superficie cuadrática por canal ajustada (con descarte de valores raros) a los píxeles del contorno.
function tableModel(chs, border, w, h) {
  const F = p => { const x = (p % w) / w, y = Math.floor(p / w) / h; return [1, x, y, x * x, x * y, y * y]; };
  const feats = border.map(F);
  const out = [];
  for (const C of chs) {
    let sel = border.map((p, i) => i), coef = null;
    for (let it = 0; it < 3; it++) {
      const M = Array.from({ length: 6 }, () => new Array(6).fill(0)), v = new Array(6).fill(0);
      for (const i of sel) { const f = feats[i], c = C[border[i]]; for (let a = 0; a < 6; a++) { v[a] += f[a] * c; for (let b = 0; b < 6; b++) M[a][b] += f[a] * f[b]; } }
      for (let a = 0; a < 6; a++) M[a][a] += 1e-3;
      coef = solve(M, v);
      const res = sel.map(i => Math.abs(C[border[i]] - feats[i].reduce((t, f, a) => t + f * coef[a], 0)));
      const mad = [...res].sort((a, b) => a - b)[res.length >> 1] + 1;
      const keep = sel.filter((i, k) => res[k] < 3 * mad + 4);
      if (keep.length < 30) break;
      sel = keep;
    }
    const S = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = x / w, Y = y / h;
      S[y * w + x] = coef[0] + coef[1] * X + coef[2] * Y + coef[3] * X * X + coef[4] * X * Y + coef[5] * Y * Y;
    }
    out.push(S);
  }
  return out;
}

function fillHoles(m, w, h) {
  const N = w * h, reach = new Uint8Array(N), st = new Int32Array(N); let top = 0;
  const push = p => { if (!m[p] && !reach[p]) { reach[p] = 1; st[top++] = p; } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (top) {
    const p = st[--top], x = p % w;
    if (x > 0) push(p - 1); if (x < w - 1) push(p + 1); if (p >= w) push(p - w); if (p < N - w) push(p + w);
  }
  for (let p = 0; p < N; p++) if (!reach[p]) m[p] = 1;
}

function otsu(hist, tot) {
  let sumAll = 0; for (let k = 0; k < hist.length; k++) sumAll += k * hist[k];
  let wB = 0, sB = 0, best = 0, th = 0;
  for (let k = 0; k < hist.length; k++) {
    wB += hist[k]; if (!wB) continue; const wF = tot - wB; if (!wF) break;
    sB += k * hist[k]; const mB = sB / wB, mF = (sumAll - sB) / wF, v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; th = k; }
  }
  return th;
}

// Manchas conectadas (8 vecinos) con su contorno por filas (mín./máx. x) y si tocan el borde de la foto.
function components(mask, w, h) {
  const N = w * h, lab = new Int32Array(N).fill(-1), st = new Int32Array(N), out = [];
  for (let p0 = 0; p0 < N; p0++) {
    if (!mask[p0] || lab[p0] !== -1) continue;
    let top = 0, n = 0, touch = 0; const rows = new Map(), cols = new Map();
    st[top++] = p0; lab[p0] = p0;
    while (top) {
      const p = st[--top], x = p % w, y = (p / w) | 0; n++;
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touch++;
      const r = rows.get(y); if (!r) rows.set(y, [x, x]); else { if (x < r[0]) r[0] = x; if (x > r[1]) r[1] = x; }
      const c = cols.get(x); if (!c) cols.set(x, [y, y]); else { if (y < c[0]) c[0] = y; if (y > c[1]) c[1] = y; }
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const q = Y * w + X; if (mask[q] && lab[q] === -1) { lab[q] = p0; st[top++] = q; }
      }
    }
    if (n > 20) out.push({ n, touch, rows, cols });
  }
  return out;
}

function convexHull(P) {
  P = [...P].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], hi = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (hi.length >= 2 && cr(hi[hi.length - 2], hi[hi.length - 1], p) <= 0) hi.pop(); hi.push(p); }
  hi.pop(); lo.pop(); return lo.concat(hi);
}

// Reduce la envolvente a 4 vértices quitando cada vez el que menos área aporta.
// Las 4 esquinas = el cuadrilátero de mayor área con vértices en la envolvente. Con puntas redondeadas
// y la carta girada es mucho más estable que ir quitando puntos uno a uno.
function maxQuad(hull) {
  let H = hull;
  if (H.length > 64) { const st = H.length / 64; H = Array.from({ length: 64 }, (_, i) => hull[Math.floor(i * st)]); }
  const n = H.length; if (n < 4) return null;
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let best = 0, res = null;
  for (let i = 0; i < n; i++) for (let k = i + 2; k < n; k++) {
    if (i === 0 && k === n - 1) continue;
    let a1 = 0, j1 = -1, a2 = 0, j2 = -1;
    for (let j = i + 1; j < k; j++) { const v = Math.abs(cr(H[i], H[k], H[j])); if (v > a1) { a1 = v; j1 = j; } }
    for (let j = k + 1; j < n + i; j++) { const v = Math.abs(cr(H[i], H[k], H[j % n])); if (v > a2) { a2 = v; j2 = j % n; } }
    if (j1 < 0 || j2 < 0) continue;
    if (a1 + a2 > best) { best = a1 + a2; res = [H[i], H[j1], H[k], H[j2]]; }
  }
  return res;
}

function reduceTo4(hull) {
  const H = hull.slice();
  const tri = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  while (H.length > 4) {
    let mi = 0, mv = Infinity;
    for (let i = 0; i < H.length; i++) { const v = tri(H[(i - 1 + H.length) % H.length], H[i], H[(i + 1) % H.length]); if (v < mv) { mv = v; mi = i; } }
    H.splice(mi, 1);
  }
  return H.length === 4 ? H : null;
}

// Ordena 4 puntos: arriba-izq., arriba-der., abajo-der., abajo-izq. (sentido horario, sin cruces).
function orderQuad(q) {
  const cx = q.reduce((t, p) => t + p[0], 0) / 4, cy = q.reduce((t, p) => t + p[1], 0) / 4;
  const s = [...q].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  let k = 0; for (let i = 1; i < 4; i++) if (s[i][0] + s[i][1] < s[k][0] + s[k][1]) k = i;
  return [s[k], s[(k + 1) % 4], s[(k + 2) % 4], s[(k + 3) % 4]];
}

// ¿Tiene forma de carta? Proporción, ángulos y lados opuestos parecidos.
function cardShape(p) {
  const L = (i, j) => Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]);
  const top = L(0, 1), right = L(1, 2), bot = L(2, 3), left = L(3, 0);
  const wdt = (top + bot) / 2, hgt = (left + right) / 2;
  const r = Math.min(wdt, hgt) / Math.max(wdt, hgt);
  let angErr = 0;
  for (let i = 0; i < 4; i++) {
    const a = p[(i + 3) % 4], b = p[i], c = p[(i + 1) % 4];
    const v1 = [a[0] - b[0], a[1] - b[1]], v2 = [c[0] - b[0], c[1] - b[1]];
    const ang = Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2) || 1)))) * 180 / Math.PI;
    angErr = Math.max(angErr, Math.abs(90 - ang));
  }
  const opp = Math.max(top / bot, bot / top, left / right, right / left);
  const ratioErr = Math.abs(r - CARD_RATIO) / CARD_RATIO;
  return { ok: ratioErr < 0.14 && angErr < 12 && opp < 1.2, ratioErr, angErr, opp, landscape: wdt > hgt };
}

// Ajusta una recta a los puntos del contorno de cada lado (sin las esquinas redondeadas) y las cruza.
// B: puntos del contorno exterior (la envolvente convexa, densificada: ignora mordidas hacia adentro).
function fitSides(q, B) {
  const lines = [];
  for (let k = 0; k < 4; k++) {
    const A = q[k], C = q[(k + 1) % 4], L = Math.hypot(C[0] - A[0], C[1] - A[1]);
    const tx = (C[0] - A[0]) / L, ty = (C[1] - A[1]) / L;
    const pts = B.filter(p => {
      const u = ((p[0] - A[0]) * tx + (p[1] - A[1]) * ty) / L;
      const dn = Math.abs((p[0] - A[0]) * ty - (p[1] - A[1]) * tx);
      return u > 0.1 && u < 0.9 && dn < Math.max(3, L * 0.08);
    });
    if (pts.length < 6) return null;
    // Recta con más puntos alineados (tipo RANSAC): si un tramo del lado se perdió (luz, sombra, mesa
    // del mismo color), ese tramo no tuerce el lado.
    pts.sort((a, b) => ((a[0] - A[0]) * tx + (a[1] - A[1]) * ty) - ((b[0] - A[0]) * tx + (b[1] - A[1]) * ty));
    const n = pts.length, tol = 1.0;
    let bestIn = null;
    const span0 = Math.max(2, Math.floor(n * 0.25)), stepI = Math.max(1, Math.floor(n / 24));
    for (let i = 0; i < n - span0; i += stepI) for (let j = i + span0; j < n; j += stepI) {
      const P = pts[i], Q = pts[j], dx = Q[0] - P[0], dy = Q[1] - P[1], Lq = Math.hypot(dx, dy);
      if (Lq < 1e-6) continue;
      const nx = -dy / Lq, ny = dx / Lq, c = nx * P[0] + ny * P[1];
      let cnt = 0; for (const p of pts) if (Math.abs(nx * p[0] + ny * p[1] - c) <= tol) cnt++;
      if (!bestIn || cnt > bestIn.cnt) bestIn = { cnt, nx, ny, c };
    }
    let ln = lineFrom(pts);
    if (bestIn && bestIn.cnt >= 6) {
      const inl = pts.filter(p => Math.abs(bestIn.nx * p[0] + bestIn.ny * p[1] - bestIn.c) <= tol * 1.5);
      if (inl.length >= 6) ln = lineFrom(inl);
    }
    lines.push(ln);
  }
  const out = [];
  for (let k = 0; k < 4; k++) {
    const l1 = lines[(k + 3) % 4], l2 = lines[k], det = l1.nx * l2.ny - l1.ny * l2.nx;
    if (Math.abs(det) < 1e-6) return null;
    out.push([(l1.c * l2.ny - l1.ny * l2.c) / det, (l1.nx * l2.c - l1.c * l2.nx) / det]);
  }
  return out;
}

function quadFromComponent(comp, w, h, shrink = 0, minFill = 0.8) {
  const P = [];
  for (const [y, [a, b]] of comp.rows) { P.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]); }
  if (P.length < 8) return null;
  const hull = convexHull(P);
  const q4 = maxQuad(hull) || reduceTo4(hull);
  if (!q4) return null;
  const dense = [];
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i], b = hull[(i + 1) % hull.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let t = 0; t < L; t += 0.5) dense.push([a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L]);
  }
  // Puntos reales del contorno (no la envolvente rellenada: sus cuerdas largas pueden torcer un lado).
  // El ajuste por consenso de fitSides ignora las "mordidas" hacia adentro.
  const bnd = [];
  for (const [y, [a, b]] of comp.rows) bnd.push([a, y + 0.5], [b + 1, y + 0.5]);
  for (const [x, [a, b]] of comp.cols) bnd.push([x + 0.5, a], [x + 0.5, b + 1]);
  let pts = fitSides(orderQuad(q4), bnd) || fitSides(orderQuad(q4), dense) || orderQuad(q4);
  if (shrink) {
    const mx = pts.reduce((t, p) => t + p[0], 0) / 4, my = pts.reduce((t, p) => t + p[1], 0) / 4;
    pts = pts.map(([x, y]) => { const L = Math.hypot(x - mx, y - my) || 1; return [x - (x - mx) / L * shrink * Math.SQRT2, y - (y - my) / L * shrink * Math.SQRT2]; });
  }
  const shp = cardShape(pts);
  if (!shp.ok) return null;
  // el contorno real de la mancha debe pegarse a los 4 lados (si falta un pedazo, p. ej. una mano, no sirve)
  const segD = (p, a, b) => { const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / L2)); return Math.hypot(p[0] - a[0] - t * vx, p[1] - a[1] - t * vy); };
  const tol = Math.max(3, Math.sqrt(quadArea(pts)) * 0.07);
  let far = 0, totB = 0;
  for (const [y, [a, b]] of comp.rows) for (const p of [[a, y + 0.5], [b + 1, y + 0.5]]) {
    totB++; if (Math.min(...[0, 1, 2, 3].map(k => segD(p, pts[k], pts[(k + 1) % 4]))) > tol) far++;
  }
  for (const [x, [a, b]] of comp.cols) for (const p of [[x + 0.5, a], [x + 0.5, b + 1]]) {
    totB++; if (Math.min(...[0, 1, 2, 3].map(k => segD(p, pts[k], pts[(k + 1) % 4]))) > tol) far++;
  }
  if (far / Math.max(1, totB) > 0.06) return null;              // le falta un pedazo grande (p. ej. una mano encima)
  const qa = quadArea(pts);
  const fill = comp.n / Math.max(1, qa);
  // la mancha debe llenar el cuadrilátero (en la máscara de bordes basta el contorno: si el borde de la
  // carta tiene un hueco, el interior queda abierto pero el marco sigue entero y pegado a los 4 lados)
  if (fill < minFill || fill > 1.15) return null;
  const areaFrac = qa / (w * h);
  if (areaFrac < 0.008 || areaFrac > 0.92) return null;
  let rotated = false;
  if (shp.landscape) { pts = [pts[3], pts[0], pts[1], pts[2]]; rotated = true; } // ponerla de pie
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4 / w - 0.5, cy = pts.reduce((t, p) => t + p[1], 0) / 4 / h - 0.5;
  const touch = comp.touch / (2 * (w + h));
  const score = Math.min(1, fill) * 2 - shp.ratioErr * 4 - shp.angErr / 30 - (shp.opp - 1) * 2 - Math.hypot(cx, cy) + Math.sqrt(areaFrac) - touch * 8;
  return { pts, score, touch, rotated, areaFrac };
}

function quadArea(p) {
  let s = 0; for (let i = 0; i < 4; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % 4]; s += x1 * y2 - x2 * y1; }
  return Math.abs(s) / 2;
}

// Afina los 4 lados con la foto grande y devuelve las esquinas como cruces de rectas.
// En cada punto del lado compara el color de dentro con el de fuera (fondo local, aunque la mesa no sea lisa)
// y busca el salto más fuerte cerca del lado aproximado.
function refineQuad(d, sw, sh, pts, bg) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
  const px = (x, y) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= sw || y >= sh) return null;
    const i = (y * sw + x) * 4; return [d[i], d[i + 1], d[i + 2]];
  };
  const lines = [];
  const scale = Math.max(sw, sh) / 260;
  const hgtC = Math.max(Math.hypot(pts[3][0] - pts[0][0], pts[3][1] - pts[0][1]), Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]));
  for (let k = 0; k < 4; k++) {
    const A = pts[k], B = pts[(k + 1) % 4];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 10) return null;
    const tx = (B[0] - A[0]) / L, ty = (B[1] - A[1]) / L;
    let nx = ty, ny = -tx;
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }   // normal hacia fuera
    const Rr = Math.max(6, Math.round(Math.min(L * 0.035, scale * 4.5)));
    const found = [];
    for (let j = 0; j < 36; j++) {
      const t = 0.12 + 0.76 * j / 35;
      const bx = A[0] + (B[0] - A[0]) * t, by = A[1] + (B[1] - A[1]) * t;
      const out = px(bx + nx * (Rr + 3), by + ny * (Rr + 3));          // color del fondo justo afuera
      if (!out) continue;
      // perfil de color a lo largo de la normal (promediando 3 puntos a lo largo del lado)
      const prof = [];
      for (let s = -Rr - 1; s <= Rr + 1; s++) {
        const acc = [0, 0, 0]; let c = 0;
        for (let q = -1; q <= 1; q++) {
          const p = px(bx + nx * s + tx * q * 2, by + ny * s + ty * q * 2);
          if (p) { acc[0] += p[0]; acc[1] += p[1]; acc[2] += p[2]; c++; }
        }
        prof.push(c ? acc.map(v => v / c) : null);
      }
      if (prof.some(p => !p)) continue;
      const dd = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      // el canto de la carta es el salto más NÍTIDO (en 2 px); la sombra es un degradado suave.
      // Además, del lado de afuera debe parecerse a la mesa de afuera.
      let bi = -1, bgv = 0, ni = -1, nv = 0;
      const near = Math.max(4, hgtC * 0.012), c0 = Rr + 1;          // índice del contorno aproximado
      for (let s = 1; s < prof.length - 1; s++) {
        const g = dd(prof[s - 1], prof[s + 1]);
        const outerLike = dd(prof[Math.min(prof.length - 1, s + 2)], out) < dd(prof[Math.max(0, s - 2)], out) ? 1 : 0.5;
        const v = g * outerLike;
        if (v > bgv) { bgv = v; bi = s; }
        if (Math.abs(s - c0) <= near && v > nv) { nv = v; ni = s; }
      }
      // un canto nítido cerca del contorno aproximado gana a uno más lejano (que suele ser el borde de
      // adentro de la carta); solo si cerca no hay nada nítido (sombra difusa) se va más lejos.
      if (ni >= 0 && nv >= 25 && nv >= bgv * 0.45) { bi = ni; bgv = nv; }
      if (bi < 0 || bgv < 25) continue;
      bi -= 1;                                                       // por el punto extra del perfil
      found.push([bx + nx * (bi - Rr), by + ny * (bi - Rr)]);
    }
    if (found.length < 10) { lines.push(lineFrom([A, B])); continue; }
    let ln = lineFrom(found);
    for (let it = 0; it < 2; it++) {
      const res = found.map(p => Math.abs(ln.nx * p[0] + ln.ny * p[1] - ln.c));
      const md = [...res].sort((p, q) => p - q)[res.length >> 1];
      const keep = found.filter((p, i) => res[i] <= 2.5 * md + 1);
      if (keep.length >= 8) ln = lineFrom(keep);
    }
    // si la recta afinada se aleja mucho del lado aproximado (agarró un borde del dibujo), no se usa
    // (hasta ~2 % se corrige: p. ej. si el aproximado incluyó la sombra; el borde de adentro está más lejos)
    const lim = Math.max(2.5 * scale, hgtC * 0.03);
    const P1 = [A[0] + (B[0] - A[0]) * 0.35, A[1] + (B[1] - A[1]) * 0.35], P2 = [A[0] + (B[0] - A[0]) * 0.65, A[1] + (B[1] - A[1]) * 0.65];
    if (Math.abs(ln.nx * P1[0] + ln.ny * P1[1] - ln.c) > lim || Math.abs(ln.nx * P2[0] + ln.ny * P2[1] - ln.c) > lim) ln = lineFrom([A, B]);
    lines.push(ln);
  }
  const out = [];
  for (let k = 0; k < 4; k++) {
    const l1 = lines[(k + 3) % 4], l2 = lines[k];
    const det = l1.nx * l2.ny - l1.ny * l2.nx;
    if (Math.abs(det) < 1e-6) return null;
    const x = (l1.c * l2.ny - l1.ny * l2.c) / det, y = (l1.nx * l2.c - l1.c * l2.nx) / det;
    if (Math.hypot(x - pts[k][0], y - pts[k][1]) > Math.max(sw, sh) * 0.05) return null;
    out.push([x, y]);
  }
  if (!cardShape(out).ok) return null;          // si afinar lo deforma, se queda el aproximado
  return out;
}

// Recta por mínimos cuadrados totales: nx*x + ny*y = c.
function lineFrom(p) {
  const n = p.length, mx = p.reduce((t, q) => t + q[0], 0) / n, my = p.reduce((t, q) => t + q[1], 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const [x, y] of p) { sxx += (x - mx) ** 2; syy += (y - my) ** 2; sxy += (x - mx) * (y - my); }
  const ang = 0.5 * Math.atan2(2 * sxy, sxx - syy);            // dirección de la recta
  const nx = -Math.sin(ang), ny = Math.cos(ang);
  return { nx, ny, c: nx * mx + ny * my };
}

// Consejo para el encuadre en vivo a partir de lo detectado.
function framingAdvice(q) {
  if (q && q.reason === 'fondoClaro') return { ok: false, msg: 'La mesa es muy clara: pon la carta sobre algo oscuro' };
  if (!q || !q.valid) return { ok: false, msg: 'Busco la carta… ponla sobre un fondo liso y oscuro, entera' };
  if (q.touch > 0.01) return { ok: false, msg: 'Aléjate un poco: que se vea toda la carta' };
  if (q.area < 0.15) return { ok: false, msg: 'Acércate un poco más' };
  if (q.area > 0.8) return { ok: false, msg: 'Aléjate un poco' };
  const p = q.pts, len = (i, j) => Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]);
  const k1 = len(0, 1) / len(3, 2), k2 = len(0, 3) / len(1, 2);
  if (Math.abs(1 - k1) > 0.1 || Math.abs(1 - k2) > 0.1) return { ok: false, msg: 'Pon el celular paralelo a la carta (no de lado)' };
  return { ok: true, msg: '¡Bien! No te muevas…' };
}

// ¿Se movió la carta entre dos detecciones? (en fracción del tamaño de la foto)
function quadMoved(a, b, sw, sh) {
  if (!a || !b) return 1;
  let m = 0; for (let i = 0; i < 4; i++) m = Math.max(m, Math.hypot(a[i][0] - b[i][0], a[i][1] - b[i][1]));
  return m / Math.max(sw, sh);
}

// ---------- Mapa de defectos (para el esquema de la carta) ----------
// Devuelve marcas con posición normalizada (0–1) sobre la carta enderezada.
const CORNER_ES = { TL: 'Esquina de arriba a la izquierda', TR: 'Esquina de arriba a la derecha', BR: 'Esquina de abajo a la derecha', BL: 'Esquina de abajo a la izquierda' };
const EDGE_ES = { top: 'Borde de arriba', bottom: 'Borde de abajo', left: 'Borde izquierdo', right: 'Borde derecho' };

function edgeSegments(d, side, n = 6, ref, mesa) {
  const flags = wearFlags(d, ref, mesa);
  const out = [];
  const horiz = side === 'top' || side === 'bottom';
  const len = (horiz ? W : H) - 2 * EDGE_SKIP;
  for (let k = 0; k < n; k++) {
    const a = EDGE_SKIP + Math.round(len * k / n), b = EDGE_SKIP + Math.round(len * (k + 1) / n);
    let tot = 0, wh = 0;
    for (let u = a; u < b; u++) for (let t = 0; t < EDGE_T; t++) {
      const x = horiz ? u : (side === 'left' ? t : W - 1 - t);
      const y = horiz ? (side === 'top' ? t : H - 1 - t) : u;
      tot++; if (flags[y * W + x]) wh++;
    }
    out.push({ pos: (a + b) / 2 / (horiz ? W : H), f: tot ? wh / tot : 0 });
  }
  return out;
}

function surfaceGrid(d, rect, cols = 4, rows = 5) {
  const out = [];
  const cw = (rect.x2 - rect.x1) / cols, ch = (rect.y2 - rect.y1) / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const sub = { x1: Math.round(rect.x1 + c * cw), x2: Math.round(rect.x1 + (c + 1) * cw), y1: Math.round(rect.y1 + r * ch), y2: Math.round(rect.y1 + (r + 1) * ch) };
    out.push({ x: (sub.x1 + sub.x2) / 2 / W, y: (sub.y1 + sub.y2) / 2 / H, w: cw / W, h: ch / H, n: surfaceNoise(d, sub) });
  }
  return out;
}

// Marcas a dibujar: { tipo, donde, x, y, w, h, sev: 'mid'|'bad', detalle }
function defectMap(d, res, frame, ref, mesa) {
  const marks = [];
  // blanqueado: una marca por cada mancha (las que están a ≤ 1,2 mm se juntan), con su tamaño en mm
  const todas0 = desgasteBorde(d, ref, mesa), dud = !!(res && res.cantosDudosos), todas = dud ? Object.assign([], { textura: 0, luz: [] }) : todas0;
  const ms = todas.slice().sort((p, q) => p.s0 - q.s0), grupos = [];
  if (dud) marks.push({ tipo: 'Aviso', donde: 'Cantos sin confirmar', x: 0.5, y: 0, sev: 'info',
    detalle: 'no pude confirmar dónde está el canto de la carta en esta foto (el borde se confunde con el fondo o con un brillo), así que no revisé el blanqueado: repite la foto sobre un fondo de otro color que el borde y sin luz directa' });
  // la luz (flash, reflejo, raya de luz) que se descartó: se avisa dónde, sin bajar la nota
  if (!dud && todas0.luz && todas0.luz.length) {
    const zs = [...new Set(todas0.luz.map(l => l.zona))].map(z => (EDGE_ES[z] || CORNER_ES[z] || z).toLowerCase());
    marks.push({ tipo: 'Aviso', donde: 'Brillo de luz', x: 0.5, y: 0, sev: 'info',
      detalle: `vi brillo de luz (flash, reflejo o la mica) sobre ${zs.join(', ')}: no lo cuento como blanqueado. Si quieres revisar ese tramo, saca otra foto con la luz desde otro lado` });
  }
  if (todas.textura > 0.3) marks.push({ tipo: 'Aviso', donde: 'Borde con brillos', x: 0.5, y: 0, sev: 'info',
    detalle: 'este borde tiene brillos o textura impresa que se ven igual que un puntito blanco. Solo marco el blanqueado claramente más grande que esos brillos: los puntitos muy chicos revísalos tú con lupa' });
  for (const m of ms) {
    const g = grupos.find(x => x.zona === m.zona && m.s0 - x.s1 <= 12);
    if (g) { g.s1 = Math.max(g.s1, m.s1); g.items.push(m); } else grupos.push({ zona: m.zona, s0: m.s0, s1: m.s1, items: [m] });
  }
  const pos = { TL: [0, 0], TR: [1, 0], BR: [1, 1], BL: [0, 1] };
  const num = x => String(x).replace('.', ',');
  // borde con brillos impresos y sin la oficial: lo chico (< 2,5 mm) puede ser el brillo de la impresión; se avisa sin contarlo
  const chicos = res && res.bordeTextura ? grupos.filter(g => g.items.reduce((a, m) => a + m.largo, 0) * MM_PX < 2.5) : [];
  if (chicos.length) marks.push({ tipo: 'Aviso', donde: 'Puntos claros sin contar', x: 0.5, y: 0, sev: 'info',
    detalle: `vi ${chicos.length === 1 ? 'un punto claro chico' : chicos.length + ' puntos claros chicos'} en el borde, pero este borde tiene brillos impresos y sin la imagen oficial no puedo saber si es desgaste o el brillo de la impresión: no lo cuento en la nota (ni para bien ni para mal). Elige la carta arriba para compararla con la oficial, o revísalo tú con lupa. El blanqueado más grande sí lo cuento` });
  for (const g of grupos.filter(x => !chicos.includes(x))) {
    const largo = g.items.reduce((a, m) => a + m.largo, 0), prof = Math.max(...g.items.map(m => m.prof));
    const leve = g.items.length === 1 && g.items[0].largo <= 8 && g.items[0].area <= 12;
    const det = `blanqueado de ${num((largo * MM_PX).toFixed(1))} mm de largo y ${num((prof * MM_PX).toFixed(1))} mm hacia adentro${g.items.length > 1 ? ` (${g.items.length} puntos)` : ''}`;
    const cx = g.items.reduce((a, m) => a + m.x, 0) / g.items.length, cy = g.items.reduce((a, m) => a + m.y, 0) / g.items.length;
    if (pos[g.zona]) {
      marks.push({ tipo: 'Esquina', donde: CORNER_ES[g.zona], x: pos[g.zona][0], y: pos[g.zona][1], px: cx, py: cy, r: 0.09, sev: leve ? 'mid' : 'bad', detalle: det, mm: { largo: +(largo * MM_PX).toFixed(1), prof: +(prof * MM_PX).toFixed(1) } });
    } else {
      const side = g.zona, horiz = side === 'top' || side === 'bottom', mid = horiz ? cx : cy;
      marks.push({ tipo: 'Borde', donde: EDGE_ES[side] + (horiz ? (mid < 0.4 ? ' (lado izquierdo)' : mid > 0.6 ? ' (lado derecho)' : ' (centro)') : (mid < 0.4 ? ' (parte de arriba)' : mid > 0.6 ? ' (parte de abajo)' : ' (centro)')),
        x: horiz ? cx : (side === 'left' ? 0 : 1), y: horiz ? (side === 'top' ? 0 : 1) : cy, px: cx, py: cy,
        len: (g.s1 - g.s0 + 1) / (horiz ? W : H), horiz, sev: leve ? 'mid' : 'bad', detalle: det, mm: { largo: +(largo * MM_PX).toFixed(1), prof: +(prof * MM_PX).toFixed(1) } });
    }
  }
  if (frame) {
    const rect = { x1: frame.l, y1: frame.t, x2: W - frame.r, y2: H - frame.b };
    const grid = surfaceGrid(d, rect);
    const ns = grid.map(g => g.n).sort((a, b) => a - b), medN = ns[ns.length >> 1];
    grid.filter(g => g.n > Math.max(0.06, medN * 2.2)).slice(0, 4).forEach(g =>
      marks.push({ tipo: 'Superficie', donde: 'Zona del dibujo', x: g.x, y: g.y, w: g.w, h: g.h, sev: 'mid', detalle: 'posible rayón, mancha o reflejo: revísalo con luz de lado' }));
  }
  return marks;
}

// ---------- Superficie automática: tu carta contra cómo se vería perfecta ----------
// Se calca la imagen oficial sobre la foto enderezada (corrimiento y tamaño), se igualan los colores (la
// luz y la cámara cambian el tono) y se busca lo que está en la foto y NO en la oficial: manchas (más
// oscuro), marcas claras o rozaduras (más claro), rayones (finos y largos). Los reflejos (blanco quemado
// que la oficial no tiene) se separan: ahí no se puede concluir.
function alinearOficial(base, ref) {
  const S = 4, w = (W / S) | 0, h = (H / S) | 0;
  const red = img => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) s += lum(img, (((y * S + j) * W) + x * S + i) * 4); o[y * w + x] = s / (S * S); } return o; };
  const A = red(base), B = red(ref);
  const bil = (I, x, y) => { if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return null; const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0; return (I[i] * (1 - fx) + I[i + 1] * fx) * (1 - fy) + (I[i + w] * (1 - fx) + I[i + w + 1] * fx) * fy; };
  const P = []; for (let y = 14; y < h - 14; y += 2) for (let x = 12; x < w - 12; x += 2) P.push([x, y]);
  const ncc = (s, dx, dy) => {
    let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
    for (const [x, y] of P) { const b = bil(B, (x - w / 2 - dx) / s + w / 2, (y - h / 2 - dy) / s + h / 2); if (b == null) continue; const a = A[y * w + x]; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; n++; }
    if (n < P.length * 0.6) return -1;
    const va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2; return va > 1 && vb > 1 ? (sab / n - sa * sb / n / n) / Math.sqrt(va * vb) : -1;
  };
  let best = { v: -2, s: 1, dx: 0, dy: 0 };
  for (let s = 0.97; s <= 1.0301; s += 0.01) for (let dy = -8; dy <= 8; dy++) for (let dx = -8; dx <= 8; dx++) { const v = ncc(s, dx, dy); if (v > best.v) best = { v, s, dx, dy }; }
  // afinado: medio paso en corrimiento y tamaño
  for (let it = 0; it < 2; it++) { const b0 = { ...best }; for (const ds of [-0.005, 0, 0.005]) for (const ddy of [-0.5, 0, 0.5]) for (const ddx of [-0.5, 0, 0.5]) { const v = ncc(b0.s + ds, b0.dx + ddx, b0.dy + ddy); if (v > best.v) best = { v, s: b0.s + ds, dx: b0.dx + ddx, dy: b0.dy + ddy }; } }
  // en px de la carta enderezada: oficial(x) = (x - W/2 - dx)/s + W/2
  return { ncc: best.v, s: best.s, dx: best.dx * S, dy: best.dy * S };
}
function oficialAlineada(ref, al) {
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x - W / 2 - al.dx) / al.s + W / 2, v = (y - H / 2 - al.dy) / al.s + H / 2, o = (y * W + x) * 4;
    out[o + 3] = 255;
    if (u < 0 || v < 0 || u >= W - 1 || v >= H - 1) { out[o] = out[o + 1] = out[o + 2] = 128; continue; }
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = (y0 * W + x0) * 4, j = i + W * 4;
    for (let c = 0; c < 3; c++) out[o + c] = (ref[i + c] * (1 - fx) + ref[i + 4 + c] * fx) * (1 - fy) + (ref[j + c] * (1 - fx) + ref[j + 4 + c] * fx) * fy;
  }
  return out;
}
function superficieAuto(base, ref) {
  const out = { conOficial: false, alineado: null, defectos: [], reflejo: 0, concluyente: false, oficial: null, al: null };
  if (!ref) return out;
  const al = alinearOficial(base, ref);
  out.alineado = +al.ncc.toFixed(3); out.al = al;
  if (al.ncc < 0.55) return out;
  const R = oficialAlineada(ref, al);
  out.conOficial = true; out.oficial = R;
  const N = W * H, P = new Float32Array(N), Q0 = new Float32Array(N);
  for (let i = 0; i < N; i++) { P[i] = lum(base, i * 4); Q0[i] = lum(R, i * 4); }
  // 1) la foto es más borrosa que la imagen oficial: se desenfoca la oficial lo mismo (el que más se parece)
  const caja = (A, r) => {
    if (!r) return A;
    const T = new Float32Array(N), O = new Float32Array(N), k = 2 * r + 1;
    for (let y = 0; y < H; y++) { let s = 0; for (let x = -r; x <= r; x++) s += A[y * W + Math.min(W - 1, Math.max(0, x))]; for (let x = 0; x < W; x++) { T[y * W + x] = s / k; s += A[y * W + Math.min(W - 1, x + r + 1)] - A[y * W + Math.max(0, x - r)]; } }
    for (let x = 0; x < W; x++) { let s = 0; for (let y = -r; y <= r; y++) s += T[Math.min(H - 1, Math.max(0, y)) * W + x]; for (let y = 0; y < H; y++) { O[y * W + x] = s / k; s += T[Math.min(H - 1, y + r + 1) * W + x] - T[Math.max(0, y - r) * W + x]; } }
    return O;
  };
  const corr = (A, B) => { let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0; for (let y = 30; y < H - 30; y += 3) for (let x = 30; x < W - 30; x += 3) { const i = y * W + x, a = A[i], b = B[i]; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; n++; } const va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2; return va > 1 && vb > 1 ? (sab / n - sa * sb / n / n) / Math.sqrt(va * vb) : -1; };
  let Q = Q0, mejorC = corr(P, Q0), rB = 0;
  const desenf = A => rB === 1 ? caja(A, 1) : rB === 2 ? caja(caja(A, 2), 1) : A;
  for (const r of [1, 2]) { const Qr = r === 1 ? caja(Q0, 1) : caja(caja(Q0, 2), 1); const c = corr(P, Qr); if (c > mejorC + 0.002) { mejorC = c; Q = Qr; rB = r; } }
  // 2) calco fino por zonas: la foto enderezada no calza al píxel en toda la carta (perspectiva, curvatura)
  const B = 48, bw = Math.ceil(W / B), bh = Math.ceil(H / B), off = new Float32Array(bw * bh * 2);
  const bilQ = (x, y) => { if (x < 0 || y < 0 || x >= W - 1 || y >= H - 1) return null; const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * W + x0; return (Q[i] * (1 - fx) + Q[i + 1] * fx) * (1 - fy) + (Q[i + W] * (1 - fx) + Q[i + W + 1] * fx) * fy; };
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    let best = -2, bdx = 0, bdy = 0;
    const xs = bx * B, ys = by * B, xe = Math.min(W, xs + B), ye = Math.min(H, ys + B);
    for (let dy = -2.5; dy <= 2.5; dy += 0.5) for (let dx = -2.5; dx <= 2.5; dx += 0.5) {
      let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0, n = 0;
      for (let y = ys + 2; y < ye - 2; y += 2) for (let x = xs + 2; x < xe - 2; x += 2) { const b = bilQ(x + dx, y + dy); if (b == null) continue; const a = P[y * W + x]; sa += a; sb += b; saa += a * a; sbb += b * b; sab += a * b; n++; }
      if (n < 50) continue;
      const va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb / n) ** 2;
      const v = va > 4 && vb > 4 ? (sab / n - sa * sb / n / n) / Math.sqrt(va * vb) : -1;
      if (v > best + 1e-4 || (Math.abs(v - best) <= 1e-4 && Math.hypot(dx, dy) < Math.hypot(bdx, bdy))) { best = v; bdx = dx; bdy = dy; }
    }
    // zona lisa (sin dibujo): no dice nada del corrimiento
    if (best < 0.5) { bdx = NaN; bdy = NaN; }
    off[(by * bw + bx) * 2] = bdx; off[(by * bw + bx) * 2 + 1] = bdy;
  }
  // mediana con las vecinas (una zona engañada por un defecto no tuerce el calco) y relleno de las lisas
  const med = a => { const s = a.filter(v => !isNaN(v)).sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };
  const offS = new Float32Array(off.length);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) for (let c = 0; c < 2; c++) {
    const v = []; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = bx + i, b = by + j; if (a >= 0 && b >= 0 && a < bw && b < bh) v.push(off[(b * bw + a) * 2 + c]); }
    offS[(by * bw + bx) * 2 + c] = med(v);
  }
  const offAt = (x, y, c) => {
    const u = Math.max(0, Math.min(bw - 1.001, x / B - 0.5)), v = Math.max(0, Math.min(bh - 1.001, y / B - 0.5)), u0 = u | 0, v0 = v | 0, fu = u - u0, fv = v - v0;
    const g = (a, b) => offS[(Math.min(bh - 1, b) * bw + Math.min(bw - 1, a)) * 2 + c];
    return (g(u0, v0) * (1 - fu) + g(u0 + 1, v0) * fu) * (1 - fv) + (g(u0, v0 + 1) * (1 - fu) + g(u0 + 1, v0 + 1) * fu) * fv;
  };
  const Qa = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = bilQ(x + offAt(x, y, 0), y + offAt(x, y, 1)); Qa[y * W + x] = v == null ? Q[y * W + x] : v; }
  // lo mismo por canal de color (una mancha café cambia más el color que el brillo)
  const Pc = [0, 1, 2].map(c => { const A = new Float32Array(N); for (let i = 0; i < N; i++) A[i] = base[i * 4 + c]; return A; });
  const Qc = [0, 1, 2].map(c => {
    let A = new Float32Array(N); for (let i = 0; i < N; i++) A[i] = R[i * 4 + c];
    A = desenf(A);
    const O = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x + offAt(x, y, 0), v = y + offAt(x, y, 1), i = y * W + x;
      if (u < 0 || v < 0 || u >= W - 1 || v >= H - 1) { O[i] = A[i]; continue; }
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, j = y0 * W + x0;
      O[i] = (A[j] * (1 - fx) + A[j + 1] * fx) * (1 - fy) + (A[j + W] * (1 - fx) + A[j + W + 1] * fx) * fy;
    }
    return O;
  });
  // 3) luz y cámara cambian el tono de a poco: foto ≈ a·oficial + b, ajustado por zonas de 64 px
  const G = 64, gw = Math.ceil(W / G), gh = Math.ceil(H / G);
  const ajuste = (FP, FQ) => {
    const ga = new Float32Array(gw * gh), gb = new Float32Array(gw * gh);
    for (let by = 0; by < gh; by++) for (let bx = 0; bx < gw; bx++) {
      let a = 1, b = 0;
      for (let vuelta = 0; vuelta < 3; vuelta++) {
        let n = 0, sx = 0, sy = 0, sxx = 0, sxy = 0; const lim = vuelta ? 30 - vuelta * 6 : 1e9;
        for (let y = Math.max(0, by * G - 16); y < Math.min(H, by * G + G + 16); y += 2) for (let x = Math.max(0, bx * G - 16); x < Math.min(W, bx * G + G + 16); x += 2) { const i = y * W + x, r = FQ[i], p = FP[i]; if (P[i] >= 246 || Math.abs(p - (a * r + b)) > lim) continue; n++; sx += r; sy += p; sxx += r * r; sxy += r * p; }
        const den = n * sxx - sx * sx;
        if (n > 60 && den > n * n * 25) { a = Math.max(0.5, Math.min(1.6, (n * sxy - sx * sy) / den)); b = (sy - a * sx) / n; } else if (n > 60) { a = 1; b = (sy - sx) / n; }
      }
      ga[by * gw + bx] = a; gb[by * gw + bx] = b;
    }
    return [ga, gb];
  };
  const [ga, gb] = ajuste(P, Qa), gc = [0, 1, 2].map(c => ajuste(Pc[c], Qc[c]));
  const gAt = (A, x, y) => { const u = Math.max(0, Math.min(gw - 1.001, x / G - 0.5)), v = Math.max(0, Math.min(gh - 1.001, y / G - 0.5)), u0 = u | 0, v0 = v | 0, fu = u - u0, fv = v - v0; const g = (a, b) => A[Math.min(gh - 1, b) * gw + Math.min(gw - 1, a)]; return (g(u0, v0) * (1 - fu) + g(u0 + 1, v0) * fu) * (1 - fv) + (g(u0, v0 + 1) * (1 - fu) + g(u0 + 1, v0 + 1) * fu) * fv; };
  // 4) diferencia tolerante a 1 px de calco: lo más parecido entre la oficial y sus 8 vecinas
  const QaVar = [caja(Qa, 1)];
  const M = Math.round(W * 0.035), MY = Math.round(H * 0.03);
  const E = new Float32Array(N), valido = new Uint8Array(N), grad = new Float32Array(N);
  let refl = 0, tot = 0;
  for (let y = MY; y < H - MY; y++) for (let x = M; x < W - M; x++) {
    const i = y * W + x, a = gAt(ga, x, y), b = gAt(gb, x, y), p = P[i];
    tot++;
    const sat = Math.max(base[i * 4], base[i * 4 + 1], base[i * 4 + 2]) >= 246;
    // un blanco quemado solo es reflejo si la carta impresa ahí NO es blanca (agua, nubes, arte claro):
    // si la oficial también es casi blanca, es el dibujo, no la luz (Gyarados y Pikachu se rendían por esto)
    if (sat) { if (Qa[i] < 215) refl++; continue; }
    let e = 1e9, bj = 0;
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const v = p - (a * Qa[i + j * W + k] + b); if (Math.abs(v) < Math.abs(e)) { e = v; bj = j * W + k; } }
    // la nitidez de la foto cambia por zonas (enfoque, movimiento): también vale la oficial un poco más
    // borrosa AHÍ (un defecto real no se explica con eso)
    for (const Qv of QaVar) { const v = p - (a * Qv[i] + b); if (Math.abs(v) < Math.abs(e)) { e = v; bj = 0; } }
    // color: lo que cambia cada canal además del brillo (con la misma vecina que mejor calzó)
    let cm = 1e9;
    for (const dj of [bj, 0]) {
      const ec = [0, 1, 2].map(c => Pc[c][i] - (gAt(gc[c][0], x, y) * Qc[c][i + dj] + gAt(gc[c][1], x, y)));
      const m = (ec[0] + ec[1] + ec[2]) / 3, v = Math.sqrt(((ec[0] - m) ** 2 + (ec[1] - m) ** 2 + (ec[2] - m) ** 2) / 2);
      if (v < cm) cm = v;
    }
    E[i] = Math.abs(e) >= cm * 0.8 ? e : Math.sign(e || -1) * cm * 0.8; valido[i] = 1;
    grad[i] = Math.abs(Qa[i + 1] - Qa[i - 1]) + Math.abs(Qa[i + W] - Qa[i - W]);
  }
  out.reflejo = tot ? refl / tot : 0;
  // 5) ruido de la foto: global y por zona (en el holo o el brillo de la carta la foto difiere más)
  const S = 32, sw2 = Math.ceil(W / S), sh2 = Math.ceil(H / S), sig = new Float32Array(sw2 * sh2);
  const todos = [];
  for (let by = 0; by < sh2; by++) for (let bx = 0; bx < sw2; bx++) {
    const v = [];
    for (let y = by * S; y < Math.min(H, by * S + S); y += 2) for (let x = bx * S; x < Math.min(W, bx * S + S); x += 2) { const i = y * W + x; if (valido[i]) v.push(Math.abs(E[i])); }
    if (v.length < 40) { sig[by * sw2 + bx] = NaN; continue; }
    v.sort((p, q) => p - q); const s = 1.4826 * v[v.length >> 1]; sig[by * sw2 + bx] = s; todos.push(s);
  }
  todos.sort((p, q) => p - q);
  const sigG = todos.length ? todos[todos.length >> 1] : 99;
  out.ruido = +sigG.toFixed(1);
  out.concluyente = al.ncc >= 0.7 && out.reflejo < 0.06 && sigG < 9 && mejorC >= 0.8;
  // 6) píxeles raros: bien por encima del ruido de su zona; junto a un canto del dibujo se exige más
  const raro = new Int8Array(N);
  for (let y = MY + 1; y < H - MY - 1; y++) for (let x = M + 1; x < W - M - 1; x++) {
    const i = y * W + x; if (!valido[i]) continue;
    let sl = sig[((y / S) | 0) * sw2 + ((x / S) | 0)]; if (isNaN(sl)) sl = sigG;
    // vecindad de la zona: si las de al lado son ruidosas (holo), cuenta la más ruidosa
    const umbral = Math.max(12, 4.5 * Math.max(sigG, Math.min(sl, sigG * 3)), grad[i] * 0.22);
    if (Math.abs(E[i]) > umbral) raro[i] = E[i] > 0 ? 1 : -1;
  }
  // 7) grupos (8-vecinos, con un puente de 1 px para que un rayón fino no se corte)
  const vis = new Uint8Array(N), defs = [];
  for (let s0 = 0; s0 < N; s0++) {
    if (!raro[s0] || vis[s0]) continue;
    const pila = [s0], px = []; vis[s0] = 1;
    while (pila.length) {
      const c = pila.pop(); px.push(c);
      const cx = c % W, cy = (c / W) | 0;
      for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) { if (!j && !k) continue; const x = cx + k, y = cy + j; if (x < 0 || y < 0 || x >= W || y >= H) continue; const n2 = y * W + x; if (raro[n2] && !vis[n2]) { vis[n2] = 1; pila.push(n2); } }
    }
    if (px.length < 10) continue;
    let mx = 0, my = 0, se = 0, sab = 0, sg = 0;
    for (const c of px) { mx += c % W; my += (c / W) | 0; se += E[c]; sab += Math.abs(E[c]); sg += grad[c]; }
    mx /= px.length; my /= px.length;
    let cxx = 0, cyy = 0, cxy = 0;
    for (const c of px) { const dx = c % W - mx, dy = ((c / W) | 0) - my; cxx += dx * dx; cyy += dy * dy; cxy += dx * dy; }
    cxx /= px.length; cyy /= px.length; cxy /= px.length;
    const tr = cxx + cyy, dt = Math.sqrt(Math.max(0, (cxx - cyy) ** 2 / 4 + cxy * cxy));
    const l1 = tr / 2 + dt, l2 = Math.max(0.25, tr / 2 - dt);
    const largo = Math.sqrt(12 * l1), ancho = Math.sqrt(12 * l2);
    // fuerza: lo que marca el centro del defecto (el 30 % más marcado), no el promedio con su orilla difusa
    const absE = px.map(c => Math.abs(E[c])).sort((p, q) => q - p), nTop = Math.max(1, Math.round(absE.length * 0.3));
    const fuerza = absE.slice(0, nTop).reduce((t, v) => t + v, 0) / nTop, signo = se / px.length;
    // diminuto y débil: grano de la foto
    if (px.length < 25 && fuerza < 45) continue;
    // débil y montado sobre un canto del dibujo: medio píxel de calco, no un defecto. Una mancha grande o un
    // rayón largo y fino se aceptan con menos contraste que un punto suelto
    const gradMed = sg / px.length;
    const req0 = px.length >= 150 ? 15 : px.length >= 60 ? 18 : 22;
    const req = largo * MM_PX >= 4 && largo >= ancho * 5 ? Math.min(req0, 15) : req0;
    if (fuerza < req + gradMed * 0.25) continue;
    const xs = px.map(c => c % W), ys = px.map(c => (c / W) | 0);
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
    const rayon = largo * MM_PX >= 2 && largo >= ancho * 4;
    const tipo = rayon ? 'rayón' : signo < 0 ? 'mancha' : 'marca clara';
    // ¿se ve a simple vista? contraste fuerte y tamaño ≥ ~1 mm; si no, es sutil (se ve con Relieve / Negativo)
    const tam = Math.max(largo, Math.sqrt(px.length)) * MM_PX;
    const nivel = fuerza >= 28 && tam >= 1 ? 'visible' : 'sutil';
    defs.push({ tipo, nivel, x: (bx0 + bx1 + 1) / 2 / W, y: (by0 + by1 + 1) / 2 / H, w: (bx1 - bx0 + 1) / W, h: (by1 - by0 + 1) / H,
      mm: +(Math.max(largo, ancho) * MM_PX).toFixed(1), fuerza: Math.round(fuerza), px: px.length, claro: signo > 0, canto: Math.round(gradMed) });
  }
  defs.sort((a, b) => b.px * b.fuerza - a.px * a.fuerza);
  // muchas marcas sueltas por toda la carta = la foto (holo, textura), no defectos
  out.demasiados = defs.length > 12;
  if (out.demasiados) out.concluyente = false;
  out.defectos = defs.slice(0, 10);
  return out;
}

// Esquinas por defecto: carta centrada con proporción 63x88, ocupando el 84 % de la altura.
function defaultCorners(sw, sh) {
  let ch = sh * 0.84, cw = ch * 63 / 88;
  if (cw > sw * 0.9) { cw = sw * 0.9; ch = cw * 88 / 63; }
  const x0 = (sw - cw) / 2, y0 = (sh - ch) / 2;
  return [[x0, y0], [x0 + cw, y0], [x0 + cw, y0 + ch], [x0, y0 + ch]];
}


// Proporción oficial de una carta Pokémon: 63 x 88 mm (igual en inglés y japonés).
const CARD_RATIO = 63 / 88;

// Si la foto ya viene recortada a la carta (proporción parecida a 63x88), la carta es la foto entera.
function fullImageCorners(sw, sh) {
  const r = sw / sh;
  // estricto: una foto de teléfono 3:4 (0,75) se parece a una carta (0,716) y NO es una carta recortada
  if (Math.abs(r - CARD_RATIO) / CARD_RATIO > 0.025) return null;
  return [[0, 0], [sw, 0], [sw, sh], [0, sh]];
}

// ¿El recuadro detectado tiene forma de carta? (se tolera algo de inclinación/perspectiva)
function plausibleCardBox(box) {
  if (!box) return false;
  return cardShape(orderQuad(box)).ok;
}

// Separa lo escrito en el buscador: nombre + número opcional ("pikachu 44", "charizard 4/102", "#SV107").
function parseSearch(term) {
  const words = String(term || '').replace(/["*:]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  let number = null;
  const rest = [];
  for (const w of words) {
    const m = w.match(/^#?([a-z]{0,4}\d+[a-z]?)(?:\/\w+)?$/i);
    if (m && number === null && /\d/.test(m[1])) number = m[1];
    else rest.push(w);
  }
  return { name: rest.join(' '), number };
}

// Compara números de carta ignorando ceros a la izquierda y mayúsculas ("044" = "44", "sv107" = "SV107").
function sameNumber(a, b) {
  const n = x => String(x || '').toLowerCase().replace(/^([a-z]*)0+(?=\d)/, '$1');
  return n(a) === n(b);
}

// ---------- Buscador tipo PriceCharting: nombres -> impresiones ----------

// Agrupa las cartas por nombre y cuenta cuántas impresiones tiene cada una.
function uniqueNames(cards) {
  const m = new Map();
  for (const c of cards) m.set(c.name, (m.get(c.name) || 0) + 1);
  return [...m].map(([name, count]) => ({ name, count }));
}

// Nombres que empiezan por lo escrito primero, luego alfabético.
function sortNames(names, term) {
  const t = String(term || '').trim().toLowerCase();
  const starts = n => n.name.toLowerCase().startsWith(t) ? 1 : 0;
  return [...names].sort((a, b) => (starts(b) - starts(a)) || a.name.localeCompare(b.name));
}

// Impresiones de un nombre: por set y luego por número.
function sortPrintings(cards) {
  const num = s => { const v = parseInt(s, 10); return Number.isNaN(v) ? 1e9 : v; };
  return [...cards].sort((a, b) => a.setName.localeCompare(b.setName) || (num(a.number) - num(b.number)));
}


// ---------- Precios ----------
// Sin graduar: TCGdex (gratis, sin clave) trae TCGplayer (USD) y Cardmarket (EUR, promedios de 1/7/30 días).
// Graduadas: PokeInvest (clave gratis del usuario) trae PSA/BGS/CGC y el historial semanal desde 2022.

const VARIANT_ES = { normal: 'Normal', holofoil: 'Holo', 'reverse-holofoil': 'Reverse holo', reverse: 'Reverse holo',
  '1st-edition': '1.ª edición', '1st-edition-holofoil': '1.ª edición holo', unlimited: 'Unlimited', 'unlimited-holofoil': 'Unlimited holo' };

// Versiones de la carta con su precio sin graduar.
function rawVariants(dex) {
  const out = [];
  const list = dex && Array.isArray(dex.variants_detailed) && dex.variants_detailed.length ? dex.variants_detailed : [{ pricing: dex && dex.pricing, thirdParty: {} }];
  for (const v of list) {
    const pr = v.pricing || {}, tp = pr.tcgplayer || {}, cm = pr.cardmarket || {};
    const k = Object.keys(tp).find(x => tp[x] && typeof tp[x] === 'object');
    const t = k ? tp[k] : {};
    const holo = v.type === 'holo' || /holo/i.test(k || '');
    const eur = n => { const h = cm[n + '-holo'], b = cm[n]; return holo && h != null ? h : (b != null ? b : h); };
    const parts = [];
    if (v.stamp && v.stamp.length) parts.push(v.stamp.map(x => VARIANT_ES[x] || x).join(' '));
    if (v.subtype) parts.push(VARIANT_ES[v.subtype] || v.subtype);
    parts.push(VARIANT_ES[v.type === 'holo' ? 'holofoil' : v.type] || VARIANT_ES[k] || v.type || 'Normal');
    out.push({
      label: [...new Set(parts.filter(Boolean))].join(' · '),
      usd: t.marketPrice ?? t.midPrice ?? null, usdLow: t.lowPrice ?? null,
      usdMid: t.midPrice ?? null, usdHigh: t.highPrice ?? null, usdDirect: t.directLowPrice ?? null,
      eur: eur('trend') ?? eur('avg'), eur1: eur('avg1'), eur7: eur('avg7'), eur30: eur('avg30'),
      eurAvg: eur('avg'), eurLow: eur('low'),
      tcgplayerId: (v.thirdParty && v.thirdParty.tcgplayer) || t.productId || null,
      cardmarketId: (v.thirdParty && v.thirdParty.cardmarket) || cm.idProduct || null,
      cardtraderId: (v.thirdParty && v.thirdParty.cardtrader) || null,
      updated: tp.updated || cm.updated || null,
    });
  }
  return out.filter(v => v.usd != null || v.eur != null || v.tcgplayerId);
}

// "PSA10", "psa 10", "BGS 9.5", "Beckett 10" -> "PSA 10", "BGS 9.5", "BGS 10".
function normGrade(g) {
  const m = String(g || '').trim().match(/^(psa|bgs|beckett|cgc|sgc|tag|ace)\s*([\d.]+)\s*(.*)$/i);
  if (!m) return /raw|ungraded|sin/i.test(String(g)) ? 'Sin graduar' : String(g || '').trim();
  const who = m[1].toLowerCase() === 'beckett' ? 'BGS' : m[1].toUpperCase();
  return `${who} ${+m[2]}${m[3] ? ' ' + m[3].trim() : ''}`;
}

// Tabla de precios por grado a partir de la respuesta de PokeInvest /api/prices.
function gradedTable(j) {
  const t = {};
  if (!j) return t;
  for (const g of j.graded || []) {
    const todo = `${g.grader || ''} ${g.grade || ''}`;
    // Black Label (BGS 10 con las cuatro subnotas en 10) y CGC Pristine 10 tienen precio propio
    const name = /black/i.test(todo) ? 'BGS 10 Black Label' : /pristine/i.test(todo) ? 'CGC 10 Pristine'
      : normGrade(g.grade && /\d/.test(g.grade) && !/^[\d.]+$/.test(g.grade) ? g.grade : todo);
    const v = g.median_usd ?? g.price_usd ?? g.avg ?? null;
    if (v == null) continue;
    t[name] = { usd: v, low: g.low_usd ?? null, high: g.high_usd ?? null, sales: g.sales ?? null, change: g.change_vs_previous_window != null ? g.change_vs_previous_window * 100 : null };
  }
  const u = j.ungraded;
  if (u && (u.median_usd ?? null) != null) t['Sin graduar'] = { usd: u.median_usd, low: u.low_usd ?? null, high: u.high_usd ?? null, sales: u.sales ?? null, change: u.change_vs_previous_window != null ? u.change_vs_previous_window * 100 : null };
  return t;
}

// Series de precio por grado a partir de PokeInvest /api/price-history.
function historySeries(j) {
  const out = {};
  const g = j && j.grades;
  if (!g) return out;
  for (const [k, arr] of Object.entries(g)) {
    if (!Array.isArray(arr)) continue;
    const pts = arr.map(p => ({ t: Date.parse(p.date), v: p.price_usd ?? p.median_usd ?? null }))
      .filter(p => !Number.isNaN(p.t) && p.v != null).sort((a, b) => a.t - b.t);
    if (pts.length) out[normGrade(k)] = pts;
  }
  return out;
}

// Variación entre el primer y el último punto de una serie (en %).
function pctChange(pts) {
  if (!pts || pts.length < 2 || !pts[0].v) return null;
  return (pts[pts.length - 1].v - pts[0].v) / pts[0].v * 100;
}

// Recorta una serie a los últimos `days` días (null = todo).
function lastDays(pts, days, now) {
  if (!days || !pts) return pts || [];
  const from = (now ?? Date.now()) - days * 864e5;
  return pts.filter(p => p.t >= from);
}

// Grado de PSA estimado por el pre-gradeador -> nombre en la tabla de precios.
function gradeKey(company, g) { return g == null ? null : `${company} ${+g}`; }

// ---------- Requisitos por calificadora (PROVISIONALES) ----------
// Origen: criterios/CRITERIOS.md (≈105 h de YouTube + TikTok/Instagram, 1444 afirmaciones,
// dos auditorías). NO son textos oficiales: PSA, Beckett y CGC bloquean el acceso automático.
// Cada calificadora tiene sus propios requisitos y NO se mezclan.
// Porcentaje = lado mayor del centrado (50 = perfecto). Ej.: 55/45 => 55.

const PSA_REQ = {
  10: { frente: 55, trasero: 75, esquinas: 10, bordes: 10, superficie: 10 }, // consenso alto (17 canales frente, 12 dorso)
  9:  { frente: 60, trasero: 90, esquinas: 9,  bordes: 9,  superficie: 9 },  // confianza media (dorso: baja)
  8:  { frente: 65, trasero: 90, esquinas: 8,  bordes: 8,  superficie: 8 },  // confianza baja; 65 por prudencia (hay quien dice 70)
};
// PSA 9 admite como mucho UN defecto menor: si esquinas y bordes están ambos por debajo de 10,
// se baja un punto más (consenso medio). La superficie no entra porque la foto no la confirma.

// BGS: subnota de centrado + 3 subnotas. Etiquetas:
//  Black Label 10 = 4 subnotas en 10 (consenso alto)
//  Pristine 10 (dorada) = 3 en 10 y 1 en 9.5 (consenso medio)
//  9.5 = 3 en 9.5 o más y la cuarta en 9 o más (consenso medio; centrado 55/60 es estimación prudente)
//  9 = centrado 60/65 (provisional: las fuentes no dan cifra)
// La app no mide medios puntos: una subnota "9" de la foto representa 9 o 9.5.
const BGS_REQ = {
  black:      { frente: 51, trasero: 55 },  // 50/50 + lo que mide de más la foto (con el margen en contra)
  // dorso con confianza baja
  pristine:   { frente: 51, trasero: 55 },  // se mantiene 50/55 por prudencia
  nuevecinco: { frente: 55, trasero: 60 },  // estimación prudente, sin cifra en las fuentes
  nueve:      { frente: 60, trasero: 65 },  // provisional
};

// CGC (sin subnotas). Confianza baja o baja-media.
const CGC_REQ = {
  pristine: { frente: 51, trasero: 56 },  // en la práctica tolera ~55 de frente; dorso sin cifra en las fuentes
  gema:     { frente: 55, trasero: 75 },  // Gem Mint 10
  nueve:    { frente: 60, trasero: 90 },  // igual que PSA 9 (estimación)
};

// MODO ESTRICTO: la foto mide el centrado con ~±0,5 punto (frente) y ~±1 (dorso). Para no prometer de
// más, el centrado se toma como si estuviera ese margen PEOR antes de compararlo con los cortes.
const MARGEN_F = 0.5, MARGEN_B = 1;
const cfE = f => Math.max(f.res.lr, f.res.tb) + MARGEN_F;
const cbE = b => b ? Math.max(b.res.lr, b.res.tb) + MARGEN_B : null;

// Peor valor entre frente y dorso para un subgrado (dorso puede faltar).
function worstSub(sides, key) {
  const vals = [sides.front.res.sub[key]];
  if (sides.back) vals.push(sides.back.res.sub[key]);
  return Math.min(...vals);
}

function gradePSA(sides) {
  const f = sides.front, b = sides.back || null;
  if (!f) return null;
  const fc = cfE(f);
  const bc = cbE(b);
  const esq = worstSub(sides, 'esquinas');
  const bor = worstSub(sides, 'bordes');
  const sup = worstSub(sides, 'superficie');
  const cumple = (g) => {
    const r = PSA_REQ[g];
    return {
      frente: fc <= r.frente,
      trasero: bc !== null && bc <= r.trasero,
      esquinas: esq >= r.esquinas,
      bordes: bor >= r.bordes,
      superficie: sup >= r.superficie,
      // PSA 9: como mucho un defecto menor entre esquinas y bordes.
      unDefecto: g !== 9 || esq >= 10 || bor >= 10,
    };
  };
  const rows = (g) => {
    const c = cumple(g);
    const extra = g === 9 ? [{ criterio: 'Defectos menores', valor: (esq < 10 && bor < 10) ? 'esquinas y bordes' : 'uno o ninguno', requisito: 'PSA 9: como mucho uno', ok: c.unDefecto }] : [];
    return [...extra,
      { criterio: 'Centrado frontal', valor: (fc - MARGEN_F).toFixed(1) + '% (+0,5 de margen)', requisito: `≤ ${PSA_REQ[g].frente}% (lado mayor)`, ok: c.frente },
      { criterio: 'Centrado trasero', valor: bc === null ? (DORSO_FOTO ? 'dorso sin medir' : 'falta dorso') : (bc - MARGEN_B).toFixed(1) + '% (+1 de margen)', requisito: `≤ ${PSA_REQ[g].trasero}%`, ok: c.trasero },
      { criterio: 'Esquinas', valor: esq + '/10', requisito: `≥ ${PSA_REQ[g].esquinas}`, ok: c.esquinas },
      { criterio: 'Bordes', valor: bor + '/10', requisito: `≥ ${PSA_REQ[g].bordes}`, ok: c.bordes },
      { criterio: 'Superficie', valor: sup + '/10', requisito: g === 10 ? '10 (solo lo confirmas tú a simple vista)' : `≥ ${PSA_REQ[g].superficie}`, ok: c.superficie },
    ];
  };
  // Confirmado: la nota más alta que la foto sí respalda (superficie nunca llega a 10 por foto).
  let confirmado = null;
  for (const g of [9, 8]) { if (Object.values(cumple(g)).every(Boolean)) { confirmado = g; break; } }
  // Techo: 10 si todo cumple salvo la superficie, que tendrías que confirmar a simple vista.
  const sinSup = (g) => { const c = cumple(g); return c.frente && c.trasero && c.esquinas && c.bordes; };
  const techo = sinSup(10) ? 10 : confirmado;
  return {
    nombre: 'PSA',
    confirmado,
    techo,
    filas: rows(techo === 10 ? 10 : (confirmado || 8)),
    nota: 'Requisitos provisionales: salen de ~105 h de videos de coleccionistas (ver criterios/CRITERIOS.md), no de la web oficial de PSA.',
  };
}

function gradeBGS(sides) {
  const f = sides.front, b = sides.back || null;
  if (!f) return null;
  const fc = cfE(f);
  const bc = cbE(b);
  const subs = ['esquinas', 'bordes', 'superficie'].map(k => worstSub(sides, k));
  const cent = (g) => fc <= BGS_REQ[g].frente && bc !== null && bc <= BGS_REQ[g].trasero;
  // Black Label: los cuatro subgrados en 10 (centrado incluido).
  const black = cent('black') && subs.every(s => s === 10);
  // Pristine/Gold: tres subgrados en 10 y uno en 9 (que sería 9.5 en Beckett; la app no mide medios puntos).
  const tens = subs.filter(s => s === 10).length;
  const pristine = cent('pristine') && tens >= 2 && subs.every(s => s >= 9);
  // BGS 9.5: centrado de 9.5 o más y, de las otras tres, al menos dos en 10 (≥ 9.5) y ninguna bajo 9.
  const nuevecinco = cent('nuevecinco') && tens >= 2 && subs.every(s => s >= 9);
  const nueve = cent('nueve') && subs.every(s => s >= 9);
  const confirmado = nueve ? 9 : null;
  const techo = black ? 10 : (pristine || nuevecinco) ? 9.5 : confirmado;
  const etiqueta = black ? '10 Black Label' : pristine ? '10 Pristine (o 9.5)' : nuevecinco ? '9.5' : confirmado ? '9' : null;
  const filas = [
    { criterio: 'Centrado frontal', valor: (fc - MARGEN_F).toFixed(1) + '% (+0,5 de margen)', requisito: `Black/Pristine ≤ ${BGS_REQ.black.frente}% · 9.5 ≤ ${BGS_REQ.nuevecinco.frente}% · 9 ≤ ${BGS_REQ.nueve.frente}%`, ok: fc <= BGS_REQ.nueve.frente },
    { criterio: 'Centrado trasero', valor: bc === null ? (DORSO_FOTO ? 'dorso sin medir' : 'falta dorso') : (bc - MARGEN_B).toFixed(1) + '% (+1 de margen)', requisito: `Black/Pristine ≤ ${BGS_REQ.black.trasero}% · 9.5 ≤ ${BGS_REQ.nuevecinco.trasero}% · 9 ≤ ${BGS_REQ.nueve.trasero}%`, ok: bc !== null && bc <= BGS_REQ.nueve.trasero },
    { criterio: 'Esquinas (subgrado)', valor: subs[0] + '/10', requisito: 'Black: 10 · Pristine/9.5: 10 o 9.5 · 9: ≥ 9', ok: subs[0] >= 9 },
    { criterio: 'Bordes (subgrado)', valor: subs[1] + '/10', requisito: 'Black: 10 · Pristine/9.5: 10 o 9.5 · 9: ≥ 9', ok: subs[1] >= 9 },
    { criterio: 'Superficie (subgrado)', valor: subs[2] + '/10', requisito: 'Black: 10 (solo lo confirmas tú a simple vista) · 9: ≥ 9', ok: subs[2] >= 9 },
  ];
  return {
    nombre: 'Beckett (BGS)',
    confirmado,
    techo,
    etiqueta,
    filas,
    nota: 'Requisitos provisionales (videos de coleccionistas, no la web de Beckett). La final suele quedar como mucho medio punto o un punto sobre la subnota más baja. La app no mide medios puntos: “9.5” es una posibilidad que revisas tú.',
  };
}

function gradeCGC(sides) {
  const f = sides.front, b = sides.back || null;
  if (!f) return null;
  const fc = cfE(f);
  const bc = cbE(b);
  const esq = worstSub(sides, 'esquinas'), bor = worstSub(sides, 'bordes'), sup = worstSub(sides, 'superficie');
  const cent = (g) => fc <= CGC_REQ[g].frente && bc !== null && bc <= CGC_REQ[g].trasero;
  const perfecta = esq === 10 && bor === 10;
  const nueve = cent('nueve') && esq >= 9 && bor >= 9 && sup >= 9 && (esq >= 10 || bor >= 10);
  const confirmado = nueve ? 9 : null;
  const techo = cent('pristine') && perfecta ? 10 : cent('gema') && perfecta ? 10 : confirmado;
  const etiqueta = cent('pristine') && perfecta ? '10 Pristine' : cent('gema') && perfecta ? '10 Gem Mint' : confirmado ? '9' : null;
  const filas = [
    { criterio: 'Centrado frontal', valor: (fc - MARGEN_F).toFixed(1) + '% (+0,5 de margen)', requisito: `Pristine ≤ ${CGC_REQ.pristine.frente}% · Gem Mint ≤ ${CGC_REQ.gema.frente}% · 9 ≤ ${CGC_REQ.nueve.frente}%`, ok: fc <= CGC_REQ.nueve.frente },
    { criterio: 'Centrado trasero', valor: bc === null ? (DORSO_FOTO ? 'dorso sin medir' : 'falta dorso') : (bc - MARGEN_B).toFixed(1) + '% (+1 de margen)', requisito: `Pristine ≤ ${CGC_REQ.pristine.trasero}% · Gem Mint ≤ ${CGC_REQ.gema.trasero}% · 9 ≤ ${CGC_REQ.nueve.trasero}%`, ok: bc !== null && bc <= CGC_REQ.nueve.trasero },
    { criterio: 'Esquinas', valor: esq + '/10', requisito: '10: 10 · 9: ≥ 9', ok: esq >= 9 },
    { criterio: 'Bordes', valor: bor + '/10', requisito: '10: 10 · 9: ≥ 9', ok: bor >= 9 },
    { criterio: 'Superficie', valor: sup + '/10', requisito: '10: solo lo confirmas tú a simple vista · 9: ≥ 9', ok: sup >= 9 },
  ];
  return {
    nombre: 'CGC',
    confirmado,
    techo,
    etiqueta,
    filas,
    nota: 'Confianza baja: pocas fuentes dan cifras de CGC. Muchas devoluciones muestran que CGC tolera algo más de lo que dicen estos umbrales.',
  };
}

// Veredicto en lenguaje sencillo a partir de las tres calificadoras (idea del prototipo UX).
// estado: 'enviar' | 'dudosa' | 'no' | 'falta'
function recomendacion(p, b, k) {
  if (!p || !b || !k) return { estado: 'falta', titulo: 'Falta el frente', pasos: ['Captura el frente de la carta.'] };
  const sinDorso = p.filas.some(f => f.valor === 'falta dorso' || f.valor === 'dorso sin medir');
  if (sinDorso) return DORSO_FOTO
    ? { estado: 'falta', titulo: 'Falta medir el centrado del dorso', pasos: ['Tu foto del dorso está, pero no pude medir su centrado con seguridad. Repítela sin mica, derecha y sobre algo liso.'] }
    : { estado: 'falta', titulo: 'Falta el dorso', pasos: ['Captura el dorso: PSA, BGS y CGC miden también su centrado.'] };
  const sup = 'Antes de enviar, revisa la superficie con luz rasante y lupa: la foto no ve rayones finos ni líneas de impresión.';
  const bgsTxt = b.etiqueta ? `BGS: hasta ${b.etiqueta}.` : 'BGS: no llega a 9 (centrado o alguna subnota).';
  const cgcTxt = k.etiqueta ? `CGC: hasta ${k.etiqueta}.` : 'CGC: no llega a 9.';
  if (b.techo === 10) {
    return { estado: 'enviar', titulo: 'Candidata a BGS Black Label',
      pasos: ['BGS: posible Black Label (las cuatro subnotas en 10) si la superficie está perfecta.', 'PSA: también posible 10.', cgcTxt, sup] };
  }
  if (p.techo === 10) {
    return { estado: 'enviar', titulo: 'Buena candidata a PSA 10',
      pasos: ['Envíala a PSA: es donde tiene más opciones de 10.', bgsTxt, cgcTxt, sup] };
  }
  if (p.confirmado === 9 || b.confirmado === 9 || k.confirmado === 9 || k.techo === 10) {
    return { estado: 'dudosa', titulo: 'Probable 9, no 10',
      pasos: ['Envíala solo si un 9 compensa la comisión y el valor de la carta.', `PSA: ${p.confirmado ?? 'sin nota confirmada'}.`, bgsTxt, cgcTxt] };
  }
  return { estado: 'no', titulo: 'No se recomienda enviar',
    pasos: ['Con estas medidas no llega a 9 en ninguna empresa.', 'Si el problema es la foto (luz, reflejo, esquinas mal marcadas), repítela antes de decidir.'] };
}

// NOTA PRECISA: el número más probable (bueno o malo) en PSA y en Beckett, con lo que lo limita.
// PSA: la nota es la del peor criterio (tabla de centrado de PSA; esquinas, bordes y superficie con
// las mismas subnotas de la app) y el 9 admite UN solo defecto menor. Beckett: 4 subnotas en medios
// puntos; la final es el promedio (redondeado hacia abajo a medio punto) y no puede pasar en más de
// medio punto a la subnota más baja. La superficie limpia en la foto cuenta como "sin defecto visible".
// topes (opcional, v51): lo que vio la revisión (tuya o la automática) por parte: { esquinas|bordes|superficie:
// { psa, bgs, por } }. Entra en la SUBNOTA de esa parte, así la nota final y las subnotas siempre cuadran.
// supLimpia: la revisión automática comparó toda la superficie con la oficial y no vio nada → superficie 10.
function notaPrecisa(sides, topes = {}, supLimpia = false) {
  const f = sides.front && sides.front.res, b = sides.back && sides.back.res;
  if (!f) return null;
  // estricto: el centrado con el margen de la foto en contra (ver MARGEN_F / MARGEN_B)
  const cf = Math.max(f.lr, f.tb) + MARGEN_F, cb = b ? Math.max(b.lr, b.tb) + MARGEN_B : null;
  const tablaF = [[55, 10], [60, 9], [65, 8], [70, 7], [80, 6], [85, 5], [90, 3]], tablaB = [[75, 10], [90, 9]];
  const de = (t, x, resto) => (t.find(([c]) => x <= c) || [0, resto])[1];
  const subMin = k => Math.min(f.sub[k], b ? b.sub[k] : 10);
  const cPSA = Math.min(de(tablaF, cf, 2), cb === null ? 10 : de(tablaB, cb, 2));
  const tp = (k, campo) => topes[k] && topes[k][campo] != null ? topes[k][campo] : 10;
  const kPSA = Math.min(subMin('esquinas'), tp('esquinas', 'psa')), ePSA = Math.min(subMin('bordes'), tp('bordes', 'psa')), sSub = subMin('superficie'), sPSA = Math.min(sSub >= 9 ? 10 : sSub, tp('superficie', 'psa'));
  let psa = Math.min(cPSA, kPSA, ePSA, sPSA);
  const menores = [kPSA, ePSA, sPSA].filter(v => v === 9).length + (cPSA === 9 ? 1 : 0);
  const razonesPSA = [];
  if (psa === 9 && menores >= 2) { psa = 8; razonesPSA.push('Tiene más de un defecto menor y PSA 9 admite uno solo: baja a 8.'); }
  // estricto: sin el dorso medido no se promete un 10; corrida en las dos direcciones tampoco
  if (psa === 10 && !b) { psa = 9; razonesPSA.push('Sin el dorso medido no te puedo prometer un 10: como mucho 9 hasta que lo midamos.'); }
  if (psa === 10 && f.lr > 52.5 && f.tb > 52.5) { psa = 9; razonesPSA.push('Está corrida en las dos direcciones a la vez: PSA suele ser más duro, la dejo en 9.'); }
  const nombre = { c: 'el centrado', k: 'las esquinas', e: 'los bordes', s: 'la superficie' };
  const limita = Object.entries({ c: cPSA, k: kPSA, e: ePSA, s: sPSA }).filter(([, v]) => v === Math.min(cPSA, kPSA, ePSA, sPSA) && v < 10).map(([k]) => { const tk = { k: 'esquinas', e: 'bordes', s: 'superficie' }[k]; return nombre[k] + (tk && topes[tk] && topes[tk].por ? ` (${topes[tk].por})` : ''); });
  if (limita.length) razonesPSA.unshift(`Lo que la deja en ${Math.min(cPSA, kPSA, ePSA, sPSA)}: ${limita.join(' y ')}.`);
  // ¿en la raya? (la foto mide el centrado con ±1 punto)
  const corte = tablaF.find(([c]) => Math.abs(cf - c) <= 1), corteB = cb !== null ? tablaB.find(([c]) => Math.abs(cb - c) <= 1) : null;
  let alternativa = null;
  if (psa === cPSA && corte) alternativa = cf <= corte[0] ? de(tablaF, corte[0] + 0.01, 2) : corte[1];
  else if (psa === cPSA && corteB) alternativa = cb <= corteB[0] ? de(tablaB, corteB[0] + 0.01, 2) : corteB[1];
  if (alternativa != null && alternativa !== psa) razonesPSA.push(`El centrado está justo en la raya de PSA (±1 punto): podría salir ${alternativa}.`);
  // Beckett: subnotas en medios puntos
  const medio = x => Math.max(1, Math.min(10, Math.round(x * 2) / 2));
  const ax = s2 => s2 ? approxSide({ res: s2 }, s2 === b) : null;
  const af = ax(f), ab = ax(b);
  const cont = k => Math.min(af[k], ab ? ab[k] : 10);
  const bgsF = cf <= 50.5 ? 10 : cf <= 55 ? 9.5 : cf <= 60 ? 9 : cf <= 65 ? 8.5 : cf <= 70 ? 8 : cf <= 75 ? 7.5 : cf <= 80 ? 7 : 6;
  const bgsB = cb === null ? 9.5 : cb <= 55 ? 10 : cb <= 60 ? 9.5 : cb <= 70 ? 9 : cb <= 80 ? 8.5 : cb <= 90 ? 8 : 7;
  // descentrado en diagonal (los dos ejes): Beckett resta medio punto
  const diag = f.lr > 52.5 && f.tb > 52.5 && bgsF >= 9.5 ? 0.5 : 0;
  const supBase = supLimpia && cont('superficie') >= 9 ? 10 : cont('superficie');
  const subs = { centrado: Math.min(bgsF - diag, bgsB), esquinas: Math.min(medio(cont('esquinas')), tp('esquinas', 'bgs')), bordes: Math.min(medio(cont('bordes')), tp('bordes', 'bgs')), superficie: Math.min(medio(supBase), tp('superficie', 'bgs')) };
  const vals = Object.values(subs), baja = Math.min(...vals);
  const prom = vals.reduce((a, x) => a + x, 0) / 4;
  const bgs = Math.min(Math.floor(prom * 2) / 2, baja + 0.5);
  const etiqueta = vals.every(v => v === 10) ? '10 Black Label' : bgs >= 10 ? '10 Pristine' : bgs >= 9.5 ? '9.5 Gem Mint' : bgs >= 9 ? '9 Mint' : bgs >= 8.5 ? '8.5 NM-Mint+' : bgs >= 8 ? '8 NM-Mint' : String(bgs);
  const nomB = { centrado: 'centrado', esquinas: 'esquinas', bordes: 'bordes', superficie: 'superficie' };
  const razonesBGS = [`Subnotas: ${Object.entries(subs).map(([k, v]) => `${nomB[k]} ${String(v).replace('.', ',')}`).join(' · ')}.`];
  if (cb === null) razonesBGS.push('Sin el dorso medido, el centrado queda como mucho en 9,5.');
  if (diag) razonesBGS.push('Corrida en diagonal (los dos ejes): Beckett le resta medio punto al centrado.');
  if (subs.superficie === 9.5 && !topes.superficie) razonesBGS.push('La superficie queda en 9,5 porque con esta foto no la pude revisar entera contra la imagen oficial; si la revisas tú con la linterna y está impecable, márcalo y sube a 10.');
  // DESGLOSE (v51): cada parte con lo que se vio, cuánto da en PSA y en Beckett, y por qué. La nota de PSA es la
  // de la PEOR parte (así califica PSA); la de Beckett, el promedio de las 4 subnotas con la regla del medio punto.
  // el porqué es lo que de verdad pone el número: la marca de la revisión si baja más que la foto; si no, la foto
  const porDe = k => { const t = topes[k]; if (!t || !t.por) return null; const foto = k === 'superficie' ? (sSub >= 9 ? 10 : sSub) : subMin(k); return t.psa <= foto ? t.por : null; };
  const txtSub = (k, v) => v >= 10 ? 'sin defectos que se vean' : v >= 9 ? 'un detalle menor' : v >= 8 ? 'desgaste leve' : v >= 7 ? 'desgaste visible' : 'desgaste claro';
  const r1 = x => `${x.toFixed(1).replace('.', ',')}/${(100 - x).toFixed(1).replace('.', ',')}`;
  const desglose = [
    { parte: 'Centrado', psa: cPSA, bgs: subs.centrado, por: `frente ${r1(Math.max(f.lr, f.tb))}${b ? ` · dorso ${r1(Math.max(b.lr, b.tb))}` : (DORSO_FOTO ? ' · dorso sin medir' : ' · falta el dorso')} (PSA 10 pide hasta 55/45 de frente y 75/25 de dorso; Beckett 10, 50/50 de frente)` },
    { parte: 'Esquinas', psa: kPSA, bgs: subs.esquinas, por: porDe('esquinas') || `medidas en la foto: ${txtSub('esquinas', Math.min(subMin('esquinas'), kPSA))}` },
    { parte: 'Bordes', psa: ePSA, bgs: subs.bordes, por: porDe('bordes') || `medidos en la foto: ${txtSub('bordes', Math.min(subMin('bordes'), ePSA))}` },
    { parte: 'Superficie', psa: sPSA, bgs: subs.superficie, por: (porDe('superficie') ? porDe('superficie') + (/automática/.test(porDe('superficie')) ? ' (si la ves impecable, márcalo abajo en «Revísala tú» y sube)' : '') : null) || (supLimpia ? 'revisada: limpia' : 'sin rayones ni manchas grandes a la vista; no la pude comparar entera con la oficial (márcala abajo en «Revísala tú» para confirmarla)') },
  ];
  return { psa, psaAlt: alternativa !== psa ? alternativa : null, psaPartes: { centrado: cPSA, esquinas: kPSA, bordes: ePSA, superficie: sPSA }, razonesPSA, desglose,
    bgs, bgsEtiqueta: etiqueta, bgsSubs: subs, razonesBGS, sinDorso: !b };
}

// Explicación del centrado en palabras, lado por lado, contra lo que piden PSA y Beckett.
// frame: { iL, iR, iT, iB } en % del ancho/alto de la carta (63 × 88 mm). dorso: true si es el dorso.
// Reglas (criterios/CRITERIOS.md, ~105 h de videos): PSA frente 10 ≤ 55/45, 9 ≤ 60/40, 8 ≤ 65/35,
// 7 ≤ 70/30, 6 ≤ 80/20, 5 ≤ 85/15; dorso 10 ≤ 75/25, 9 a 4 ≤ 90/10 (tabla de PSA). Beckett 10 (Pristine/Black Label): frente 50/50, dorso 55/45.
function explicarCentrado(frame, dorso = false) {
  if (!frame) return null;
  const mmF = n => n.toFixed(2).replace('.', ',');
  const cortes = dorso ? [[75, 10], [90, 9]] : [[55, 10], [60, 9], [65, 8], [70, 7], [80, 6], [85, 5]];
  const lim10 = dorso ? 75 : 55, bgs = dorso ? 55 : 50;
  const ejes = [['Izquierda–derecha', 'izquierda', 'derecha', frame.iL * 0.63, frame.iR * 0.63], ['Arriba–abajo', 'arriba', 'abajo', frame.iT * 0.88, frame.iB * 0.88]].map(([eje, na, nb, a, b]) => {
    const tot = a + b, pct = Math.max(a, b) / tot * 100, ancho = a >= b ? na : nb, angosto = a >= b ? nb : na;
    const dif = Math.abs(a - b), permitido = (2 * lim10 / 100 - 1) * tot, sobra = permitido - dif;
    const psa = (cortes.find(([c]) => pct <= c) || [0, dorso ? 2 : 4])[1];
    const estado = pct <= lim10 - 1 ? 'bien' : pct <= lim10 + 1 ? 'raya' : 'mal';
    const pr = Math.round(pct * 10) / 10, r = `${pr.toFixed(1).replace('.', ',')}/${(100 - pr).toFixed(1).replace('.', ',')}`;
    const frases = [`Borde de ${na}: ${mmF(a)} mm · de ${nb}: ${mmF(b)} mm → ${r}.`];
    if (dif < 0.03) frases.push('Los dos lados miden prácticamente lo mismo: centrado perfecto en esta dirección.');
    else frases.push(`El de ${ancho} es ${mmF(dif)} mm más ancho que el de ${angosto}: el dibujo está corrido hacia ${angosto === 'izquierda' || angosto === 'derecha' ? 'la ' + angosto : angosto}.`);
    frases.push(sobra >= 0
      ? `PSA 10 permite hasta ${lim10}/${100 - lim10}: con estos bordes, una diferencia de hasta ${mmF(permitido)} mm. Tiene ${mmF(dif)} mm, le sobran ${mmF(sobra)} mm.`
      : `PSA 10 permite hasta ${lim10}/${100 - lim10}: con estos bordes, una diferencia de como mucho ${mmF(permitido)} mm. Tiene ${mmF(dif)} mm: se pasa por ${mmF(-sobra)} mm. Por esta dirección lo máximo sería PSA ${psa}.`);
    if (estado === 'raya') frases.push('Está justo en la raya: la foto mide con ±1 punto (unos ±0,05 mm por lado), así que no se puede asegurar de qué lado cae.');
    const bgsOk = pct <= bgs + (dorso ? 0 : 1);
    frases.push(dorso ? `Beckett 10 pide 55/45 en el dorso: ${bgsOk ? 'cumple' : 'no cumple'}.` : `Beckett 10 pide 50/50 (casi perfecto): ${bgsOk ? 'está prácticamente perfecto, cumple' : 'no cumple'}.`);
    return { eje, a: { nombre: na, mm: a }, b: { nombre: nb, mm: b }, pct, ratio: r, ancho, dif, permitido, sobra, psa, estado, bgsOk, frases };
  });
  const peor = ejes.reduce((m, e) => e.pct > m.pct ? e : m, ejes[0]);
  const doble = !dorso && ejes.every(e => e.pct > 52.5);
  const estado = ejes.some(e => e.estado === 'mal') ? 'mal' : ejes.some(e => e.estado === 'raya') ? 'raya' : doble ? 'raya' : 'bien';
  const quien = dorso ? 'El dorso' : 'El frente';
  const resumen = estado === 'bien' ? `${quien} está bien centrado para PSA 10: los dos pares de bordes están dentro de ${lim10}/${100 - lim10} con margen.`
    : estado === 'raya' ? (doble && ejes.every(e => e.estado === 'bien') ? `${quien} está corrido en las DOS direcciones a la vez (en diagonal). Cada una por separado entra en ${lim10}/${100 - lim10}, pero según varios coleccionistas PSA es más duro cuando el descentrado es doble: no lo daría por seguro.` : `${quien} está en la raya del 10 de PSA (${peor.ratio}): puede salir 10 o 9.`)
    : `${quien} está mal centrado para PSA 10: ${peor.eje.toLowerCase()} da ${peor.ratio} y el máximo es ${lim10}/${100 - lim10}. Por centrado, lo máximo sería PSA ${Math.min(...ejes.map(e => e.psa))}.`;
  // Topes por centrado en cada casa (solo el centrado; esquinas, bordes y superficie pueden bajarlo).
  // TAG puntúa sobre 1000 (estimación desde su rúbrica publicada): frente ~10 puntos por cada punto de
  // descentrado (55/45 ≈ 950 = Gem Mint 10, ≤ 51/49 ≈ Pristine), dorso ~4 por punto (65/35 ≈ 940).
  const pp = peor.pct;
  const tagScore = Math.max(0, Math.round(1000 - (dorso ? 4 : 10) * (pp - 50)));
  const tag = dorso
    ? { score: tagScore, nota: pp <= 65 ? 10 : pp <= 75 ? 9 : pp <= 85 ? 8 : 7, etiqueta: pp <= 65 ? 'Gem Mint 10' : pp <= 75 ? '9' : pp <= 85 ? '8' : '7 o menos', req: 'En el dorso TAG Gem 10 pide ~65/35; 9, ~75/25.' }
    : { score: tagScore, nota: pp <= 55 ? 10 : pp <= 60 ? 9 : pp <= 65 ? 8 : 7, etiqueta: pp <= 51 ? 'Pristine 10' : pp <= 55 ? 'Gem Mint 10' : pp <= 60 ? '9' : pp <= 65 ? '8' : '7 o menos', req: 'TAG Gem 10 pide ~55/45; Pristine ~51/49; 9, ~60/40.' };
  const cgc = dorso ? { nota: pp <= 75 ? 10 : pp <= 90 ? 9 : 8, etiqueta: pp <= 55 ? 'Pristine 10' : pp <= 75 ? 'Gem Mint 10' : pp <= 90 ? '9' : '8 o menos' }
    : { nota: pp <= 55 ? 10 : pp <= 60 ? 9 : pp <= 65 ? 8 : 7, etiqueta: pp <= 50.5 ? 'Pristine 10' : pp <= 55 ? 'Gem Mint 10' : pp <= 60 ? '9' : pp <= 65 ? '8' : '7 o menos' };
  const bgsTope = dorso ? (pp <= 55 ? '10' : pp <= 60 ? '9.5' : pp <= 65 ? '9' : pp <= 75 ? '8.5' : '8 o menos')
    : (pp <= 51 ? '10' : pp <= 55 ? '9.5' : pp <= 60 ? '9' : pp <= 65 ? '8.5' : '8 o menos');
  return { ejes, estado, resumen, doble, psaMax: Math.min(...ejes.map(e => e.psa)), bgs10: ejes.every(e => e.bgsOk), peor: pp, tag, cgc, bgsTope };
}

// Opinión sincera (estricta) apuntando SIEMPRE al 10, en PSA y en Beckett. Mandar a gradear cuesta
// plata: solo se dice "sí" cuando el 10 es realista CON margen (la foto mide el centrado con ±1 punto;
// una carta "justo en la raya" se trata como que no llega). sides: { front: {res}, back: {res} | null }.
// malos/leves: cantidad de detalles marcados en esquinas, bordes o superficie.
function opinionSincera(sides, malos = 0, leves = 0, margen = 1) {
  const f = sides.front && sides.front.res, b = sides.back && sides.back.res;
  if (!f) return null;
  const cf = Math.max(f.lr, f.tb), cb = b ? Math.max(b.lr, b.tb) : null;
  const sub = k => Math.min(f.sub[k], b ? b.sub[k] : 10);
  const esq = sub('esquinas'), bor = sub('bordes');
  const razones = [];
  // puntaje = el peor de los factores (un solo problema basta para perder el 10)
  let fc = cf <= 55 - 2 * margen ? 10 : cf <= 55 - margen ? 8 : cf <= 55 ? 5 : cf <= 55 + margen ? 3 : 1;
  const fb = cb === null ? 10 : cb <= 70 ? 10 : cb <= 75 - margen ? 8 : cb <= 75 ? 5 : cb <= 75 + margen ? 3 : 1;
  const fe = esq >= 10 ? 10 : esq >= 9 ? 3 : 1, fo = bor >= 10 ? 10 : bor >= 9 ? 3 : 1;
  const fm = malos ? 2 : leves ? 7 : 10;
  const r1 = x => { const v = Math.round(x * 10) / 10; return `${v.toFixed(1).replace('.', ',')}/${(100 - v).toFixed(1).replace('.', ',')}`; };
  if (fc < 8) razones.push(cf > 55 ? `Centrado del frente ${r1(cf)}: pasa el 55/45 que pide PSA 10.` : `Centrado del frente ${r1(cf)}: está a menos de ${margen.toFixed(0)} punto del límite de PSA 10 (55/45). Con el margen de la foto no te puedo asegurar que entre.`);
  // corrida en las DOS direcciones a la vez: la tolerancia de 55/45 es para una sola (Mr. Mint, en
  // Sports Card Investor); con descentrado doble no se da el 10 por seguro
  const doble = f.lr > 52.5 && f.tb > 52.5 && fc >= 8;
  if (doble) { fc = 5; razones.push(`El frente está corrido en las dos direcciones a la vez (${r1(f.lr)} y ${r1(f.tb)}): PSA suele ser más duro con el descentrado doble.`); }
  if (fb < 8) razones.push(cb > 75 ? `Centrado del dorso ${r1(cb)}: pasa el 75/25 que pide PSA 10.` : `Centrado del dorso ${r1(cb)}: justo en el límite de PSA 10 (75/25).`);
  if (fe < 10) razones.push('Las esquinas no se ven perfectas (blanqueado o desgaste): con eso no sale 10.');
  if (fo < 10) razones.push('Los bordes no se ven perfectos (blanqueado o desgaste): con eso no sale 10.');
  if (malos) razones.push(`Encontré ${malos} detalle${malos > 1 ? 's' : ''} que baja${malos > 1 ? 'n' : ''} la nota.`);
  else if (leves) razones.push(`Hay ${leves} detalle${leves > 1 ? 's' : ''} leve${leves > 1 ? 's' : ''} por confirmar con lámpara: si es real, adiós al 10.`);
  // la superficie no se puede confirmar con una foto: nunca 10/10 de puntaje
  const puntaje = Math.min(9, fc, fb, fe, fo, fm);
  const psa10 = puntaje >= 8;
  // Beckett 10 (Pristine o Black Label): centrado 50/50 frente y 55/45 dorso, todo en 10. Con ±1 punto
  // de la foto, solo se puede decir "posible" si el frente está a 1 punto del 50/50.
  const bgs10 = psa10 && cf <= 50 + margen && (cb === null || cb <= 55 - margen);
  const bgsTxt = bgs10 ? `Posible: el centrado (${r1(cf)}) está dentro de lo que Beckett pide para 10 (50/50), pero tan justo que es una moneda al aire.`
    : cf > 50 + margen ? `No: Beckett pide 50/50 de frente para el 10 y esta tiene ${r1(cf)}. Lo realista en Beckett sería 9.5 como mucho.`
    : cb !== null && cb > 55 - margen ? `No: Beckett pide 55/45 en el dorso para el 10 y este tiene ${r1(cb)}.`
    : 'No: con lo que vi no llega al 10 de Beckett.';
  const psaTxt = psa10 ? 'Sí: centrado, esquinas y bordes cumplen el 10 con margen.' : `No: ${razones[0] ? razones[0].replace(/\.$/, '') : 'no cumple'}.`;
  let decision, titulo;
  if (!b) { decision = 'falta'; titulo = DORSO_FOTO ? 'Me falta el centrado del dorso para decidir' : 'Me falta el dorso para decidir'; }
  else if (psa10) { decision = 'si'; titulo = bgs10 ? 'Sí la mandaría (PSA, y es candidata a 10 en Beckett)' : 'Sí la mandaría, a PSA'; }
  else if (puntaje >= 5) { decision = 'no'; titulo = 'No la mandaría buscando el 10'; razones.push('Lo más probable es un 9: solo mándala si un 9 te sirve igual para lo que pagas.'); }
  else { decision = 'no'; titulo = 'No la mandaría'; }
  return { puntaje, decision, titulo, psa10, bgs10, psaTxt, bgsTxt, razones };
}

if (typeof module !== 'undefined') {
  module.exports = { dorsoConFoto, bordeColorFrente, bordeAzulDorso, cantoPorBanda, dorsoPorBorde, AZUL_DORSO, frentePorBorde, colorBordeOficial, esColorDe, porBanda, frenteSinRef, colorBordeDentro, gruposDesgaste, bordeDistinto, puntajeCanto, sinBordeLiso, marcoPorLinea, cantoPorAnillos, cantoFinal, desgasteBorde, fraccionDesgaste, notaPrecisa, explicarCentrado, opinionSincera, ladosFirmes, completarProporcion, artFit, artShift, artRegister, cantoPorDibujo, bordeOficial, parecidoZona, parecidoZona, BACK_SIG, edgeContrast, detectByLines, bestCardQuad, fitToReference, warpRegion, parseCardText, measureCentering, quadSignature, sigSim, matchReference, expandQuad, expandToOuter, wearFlags, outlineDist, cornerWhitening, edgeWhitening, solve, homography, warpImage, qualityCheck, centeringPct, centeringScore, bandScore, surfaceScore, summarize, analyze, defects, verdict, gradePSA, gradeBGS, gradeCGC, recomendacion, detectFrame, FRAME_FALLBACK, approxScore, buildCardQuery, mapCard, detectCardBox, defaultCorners, uniqueNames, sortNames, sortPrintings, CARD_RATIO, fullImageCorners, plausibleCardBox, parseSearch, sameNumber, rawVariants, normGrade, detectCardQuad, refineQuad, cardShape, orderQuad, framingAdvice, quadMoved, quadArea, defectMap, edgeSegments, gradedTable, historySeries, pctChange, lastDays, gradeKey, W, H };
}
