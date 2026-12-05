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

function cornerWhitening(d, corner) {
  const xs = corner[1] === 'L' ? [0, CORNER_SIZE] : [W - CORNER_SIZE, W];
  const ys = corner[0] === 'T' ? [0, CORNER_SIZE] : [H - CORNER_SIZE, H];
  let tot = 0, wh = 0;
  for (let y = ys[0]; y < ys[1]; y++) {
    for (let x = xs[0]; x < xs[1]; x++) {
      if (!inCornerMask(x, y)) continue;
      tot++;
      if (isWhitish(d, (y * W + x) * 4)) wh++;
    }
  }
  return tot ? wh / tot : 0;
}

function edgeWhitening(d, side) {
  let tot = 0, wh = 0;
  const check = (x, y) => { tot++; if (isWhitish(d, (y * W + x) * 4)) wh++; };
  if (side === 'top' || side === 'bottom') {
    const y0 = side === 'top' ? 0 : H - EDGE_T;
    for (let y = y0; y < y0 + EDGE_T; y++) for (let x = EDGE_SKIP; x < W - EDGE_SKIP; x++) check(x, y);
  } else {
    const x0 = side === 'left' ? 0 : W - EDGE_T;
    for (let x = x0; x < x0 + EDGE_T; x++) for (let y = EDGE_SKIP; y < H - EDGE_SKIP; y++) check(x, y);
  }
  return tot ? wh / tot : 0;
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
function qualityCheck(d) {
  const L = new Float32Array(W * H);
  let sum = 0, glare = 0, cardPx = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const v = lum(d, i * 4);
      L[i] = v;
      if (!inCornerMask(x, y)) continue;
      cardPx++; sum += v; if (v >= 240) glare++;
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
    for (let j = 0; j < 15; j++) {
      const t = Math.round(span * (0.25 + j * 0.5 / 14));
      const k0 = Math.round(s.len * 0.012), k1 = Math.round(s.len * 0.022), kMax = Math.round(s.len * 0.2);
      // Color del borde: media de una franja cerca del canto (se salta el 1 % por si el recorte no es exacto).
      const ref = [0, 0, 0];
      for (let k = k0; k <= k1; k++) { const c = s.at(k, t); ref[0] += c[0]; ref[1] += c[1]; ref[2] += c[2]; }
      const n = k1 - k0 + 1; ref[0] /= n; ref[1] /= n; ref[2] /= n;
      // El borde debe ser de color parejo; si la franja es irregular, esta línea no sirve.
      let irregular = 0;
      for (let k = k0; k <= k1; k++) if (dist(s.at(k, t), ref) > 45) irregular++;
      if (irregular > n / 4) continue;
      for (let k = k1 + 1; k < kMax - 3; k++) {
        if (dist(s.at(k, t), ref) > 70 && dist(s.at(k + 1, t), ref) > 70 && dist(s.at(k + 2, t), ref) > 70) { found.push(k); break; }
      }
    }
    if (found.length < 8) return null;                      // la mayoría de líneas debe coincidir
    const m = median(found);
    const close = found.filter(v => Math.abs(v - m) <= s.len * 0.01).length;
    if (close < 6) return null;
    out[key] = +(m / s.len * 100).toFixed(1);
  }
  return out;
}

// ---------- Puntuación ----------

function centeringPct(a, b) {
  const t = a + b;
  return t ? (Math.max(a, b) / t) * 100 : 50;
}

function centeringScore(pct) {
  const cuts = [55, 60, 65, 70, 75, 80, 85];
  const grades = [10, 9, 8, 7, 6, 5, 4];
  for (let i = 0; i < cuts.length; i++) if (pct <= cuts[i]) return grades[i];
  return 3;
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

// frame: { l, r, t, b } bordes del marco de la ilustración, en px normalizados.
function analyze(d, frame) {
  const x1 = frame.l, x2 = W - frame.r, y1 = frame.t, y2 = H - frame.b;
  const lr = centeringPct(frame.l, frame.r);
  const tb = centeringPct(frame.t, frame.b);
  const corners = ['TL', 'TR', 'BR', 'BL'].map(c => cornerWhitening(d, c));
  const edges = ['top', 'bottom', 'left', 'right'].map(s => edgeWhitening(d, s));
  const noise = surfaceNoise(d, { x1, y1, x2, y2 });
  const sub = {
    centrado: centeringScore(Math.max(lr, tb)),
    esquinas: bandScore(Math.max(...corners), CORNER_CUTS),
    bordes: bandScore(Math.max(...edges), EDGE_CUTS),
    superficie: surfaceScore(noise),
  };
  return { lr, tb, corners, edges, noise, sub, overall: summarize(sub) };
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
  if (!b) razones.push('Falta el dorso: el centrado trasero es obligatorio para estimar PSA 10.');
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
const APPROX_BAND = [[0, 10], [0.02, 9.6], [0.05, 9.0], [0.10, 8.0], [0.20, 7.0], [0.35, 6.0], [0.50, 5.0], [1, 3]];
const APPROX_SURF = [[0, 9.5], [0.01, 9.0], [0.02, 8.5], [0.04, 8.0], [0.07, 7.0], [0.12, 6.0], [1, 4]];

// Nota de una cara (frente o dorso) con decimales.
function approxSide(s) {
  const c = interp(Math.max(s.res.lr, s.res.tb), APPROX_CENTER);
  const k = interp(Math.max(...s.res.corners), APPROX_BAND);
  const e = interp(Math.max(...s.res.edges), APPROX_BAND);
  const u = interp(s.res.noise, APPROX_SURF);
  return { centrado: c, esquinas: k, bordes: e, superficie: u };
}

// Nota global: media ponderada, pero no puede subir más de 1.5 por encima de la peor medida.
// Sin dorso el rango es más amplio, porque el centrado trasero no se mide.
function approxScore(sides) {
  if (!sides.front) return null;
  const f = approxSide(sides.front);
  const b = sides.back ? approxSide(sides.back) : null;
  // Del lado con dorso, se toma el peor valor de cada medida entre frente y dorso.
  const pick = k => b ? Math.min(f[k], b[k]) : f[k];
  const parts = { centrado: pick('centrado'), esquinas: pick('esquinas'), bordes: pick('bordes'), superficie: pick('superficie') };
  const w = { centrado: 0.3, esquinas: 0.25, bordes: 0.25, superficie: 0.2 };
  const media = Object.keys(w).reduce((a, k) => a + parts[k] * w[k], 0);
  const peor = Math.min(...Object.values(parts));
  const nota = Math.min(media, peor + 1.5);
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


// ---------- Detección de la carta (inclinada o en perspectiva) ----------
// 1) En una copia pequeña separa la carta del fondo (color del borde de la foto + umbral de Otsu)
//    y toma la mancha más grande. 2) Sus 4 esquinas = puntos extremos (x+y, x−y).
// 3) Opcional: afina cada lado en la foto grande buscando el salto de color y ajustando una recta;
//    las esquinas finales son los cruces de esas rectas (como si la carta no tuviera esquinas redondeadas).
function detectCardQuad(d, sw, sh, refine = true) {
  const S = Math.min(1, 220 / Math.max(sw, sh));
  const w = Math.max(16, Math.round(sw * S)), h = Math.max(16, Math.round(sh * S));
  const sx = x => Math.min(sw - 1, Math.floor((x + 0.5) / S)), sy = y => Math.min(sh - 1, Math.floor((y + 0.5) / S));
  // Color de fondo: mediana de los píxeles del contorno de la foto.
  const rs = [], gs = [], bs = [];
  const take = (X, Y) => { const i = (Y * sw + X) * 4; rs.push(d[i]); gs.push(d[i + 1]); bs.push(d[i + 2]); };
  for (let x = 0; x < w; x++) { take(sx(x), sy(0)); take(sx(x), sy(h - 1)); }
  for (let y = 0; y < h; y++) { take(sx(0), sy(y)); take(sx(w - 1), sy(y)); }
  const med = a => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
  const bg = [med(rs), med(gs), med(bs)];
  const distAt = i => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
  const dist = new Float32Array(w * h);
  const hist = new Uint32Array(256);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = distAt((sy(y) * sw + sx(x)) * 4);
    dist[y * w + x] = v; hist[Math.min(255, v >> 1)]++;
  }
  // Umbral de Otsu (mínimo 45 para no tomar ruido del fondo).
  let tot = w * h, sumAll = 0; for (let k = 0; k < 256; k++) sumAll += k * hist[k];
  let wB = 0, sB = 0, best = 0, th = 0;
  for (let k = 0; k < 256; k++) {
    wB += hist[k]; if (!wB) continue; const wF = tot - wB; if (!wF) break;
    sB += k * hist[k]; const mB = sB / wB, mF = (sumAll - sB) / wF, v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; th = k; }
  }
  const T = Math.max(45, th * 2);
  // Mancha más grande (vecinos de 4).
  const lab = new Int32Array(w * h).fill(-1), stack = new Int32Array(w * h);
  let bestLab = -1, bestN = 0;
  for (let p0 = 0; p0 < w * h; p0++) {
    if (lab[p0] !== -1 || dist[p0] <= T) continue;
    let top = 0, n = 0; stack[top++] = p0; lab[p0] = p0;
    while (top) {
      const p = stack[--top]; n++;
      const x = p % w, y = (p / w) | 0;
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of nb) if (q >= 0 && lab[q] === -1 && dist[q] > T) { lab[q] = p0; stack[top++] = q; }
    }
    if (n > bestN) { bestN = n; bestLab = p0; }
  }
  if (bestLab < 0 || bestN < w * h * 0.006) return null;
  let a = [0, 0, Infinity], b = [0, 0, -Infinity], c = [0, 0, -Infinity], e = [0, 0, Infinity], touch = 0;
  for (let p = 0; p < w * h; p++) {
    if (lab[p] !== bestLab) continue;
    const x = p % w, y = (p / w) | 0;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touch++;
    if (x + y < a[2]) a = [x, y, x + y];        // arriba-izquierda
    if (x + y > b[2]) b = [x, y, x + y];        // abajo-derecha
    if (x - y > c[2]) c = [x, y, x - y];        // arriba-derecha
    if (x - y < e[2]) e = [x, y, x - y];        // abajo-izquierda
  }
  const up = q => [(q[0] + 0.5) / S, (q[1] + 0.5) / S];
  let pts = [up(a), up(c), up(b), up(e)];
  const info = { touch: touch / (2 * (w + h)), fill: bestN / (w * h) };
  if (refine) pts = refineQuad(d, sw, sh, pts, bg) || pts;
  const area = quadArea(pts) / (sw * sh);
  return { pts, area, touch: info.touch, bg };
}

function quadArea(p) {
  let s = 0; for (let i = 0; i < 4; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % 4]; s += x1 * y2 - x2 * y1; }
  return Math.abs(s) / 2;
}

// Afina los 4 lados con la foto grande y devuelve las esquinas como cruces de rectas.
function refineQuad(d, sw, sh, pts, bg) {
  const cx = pts.reduce((t, p) => t + p[0], 0) / 4, cy = pts.reduce((t, p) => t + p[1], 0) / 4;
  const distAt = (x, y) => {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= sw || y >= sh) return 0;
    const i = (y * sw + x) * 4;
    return Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]);
  };
  const lines = [];
  for (let k = 0; k < 4; k++) {
    const A = pts[k], B = pts[(k + 1) % 4];
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 10) return null;
    const tx = (B[0] - A[0]) / L, ty = (B[1] - A[1]) / L;
    let nx = ty, ny = -tx;                                    // normal; que apunte hacia fuera
    const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    if ((mx - cx) * nx + (my - cy) * ny < 0) { nx = -nx; ny = -ny; }
    const R = Math.max(6, Math.round(L * 0.04));
    const found = [];
    for (let j = 0; j < 30; j++) {
      const t = 0.14 + 0.72 * j / 29;
      const px = A[0] + (B[0] - A[0]) * t, py = A[1] + (B[1] - A[1]) * t;
      const prof = [];
      for (let s = -R; s <= R; s++) {
        let v = 0;
        for (let q = -1; q <= 1; q++) v += distAt(px + nx * s + tx * q * 2, py + ny * s + ty * q * 2);
        prof.push(v / 3);
      }
      let bi = -1, bg2 = 0;
      for (let s = 1; s < prof.length - 1; s++) { const g = prof[s - 1] - prof[s + 1]; if (g > bg2) { bg2 = g; bi = s; } }
      if (bi < 0 || bg2 < 30) continue;
      const off = bi - R;
      found.push([px + nx * off, py + ny * off]);
    }
    if (found.length < 8) { lines.push(lineFrom([A, B])); continue; }
    let ln = lineFrom(found);
    const res = found.map(p => Math.abs(ln.nx * p[0] + ln.ny * p[1] - ln.c));
    const md = [...res].sort((p, q) => p - q)[res.length >> 1];
    const keep = found.filter((p, i) => res[i] <= 2 * md + 1.5);
    if (keep.length >= 6) ln = lineFrom(keep);
    lines.push(ln);
  }
  const out = [];
  for (let k = 0; k < 4; k++) {
    const l1 = lines[(k + 3) % 4], l2 = lines[k];               // esquina k = cruce del lado anterior y el actual
    const det = l1.nx * l2.ny - l1.ny * l2.nx;
    if (Math.abs(det) < 1e-6) return null;
    const x = (l1.c * l2.ny - l1.ny * l2.c) / det, y = (l1.nx * l2.c - l1.c * l2.nx) / det;
    if (Math.hypot(x - pts[k][0], y - pts[k][1]) > Math.max(sw, sh) * 0.08) return null;
    out.push([x, y]);
  }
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
  if (!q || !plausibleCardBox(q.pts)) return { ok: false, msg: 'Busco la carta… ponla sobre un fondo liso y oscuro' };
  if (q.touch > 0.04) return { ok: false, msg: 'Aléjate un poco: que se vea toda la carta' };
  if (q.area < 0.12) return { ok: false, msg: 'Acércate un poco más' };
  if (q.area > 0.8) return { ok: false, msg: 'Aléjate un poco' };
  const p = q.pts, len = (i, j) => Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]);
  const k1 = len(0, 1) / len(3, 2), k2 = len(0, 3) / len(1, 2);
  if (Math.abs(1 - k1) > 0.12 || Math.abs(1 - k2) > 0.12) return { ok: false, msg: 'Pon el celular paralelo a la carta (no de lado)' };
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

function edgeSegments(d, side, n = 6) {
  const out = [];
  const horiz = side === 'top' || side === 'bottom';
  const len = (horiz ? W : H) - 2 * EDGE_SKIP;
  for (let k = 0; k < n; k++) {
    const a = EDGE_SKIP + Math.round(len * k / n), b = EDGE_SKIP + Math.round(len * (k + 1) / n);
    let tot = 0, wh = 0;
    for (let u = a; u < b; u++) for (let t = 0; t < EDGE_T; t++) {
      const x = horiz ? u : (side === 'left' ? t : W - 1 - t);
      const y = horiz ? (side === 'top' ? t : H - 1 - t) : u;
      tot++; if (isWhitish(d, (y * W + x) * 4)) wh++;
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
function defectMap(d, res, frame) {
  const marks = [];
  const pos = { TL: [0, 0], TR: [1, 0], BR: [1, 1], BL: [0, 1] };
  ['TL', 'TR', 'BR', 'BL'].forEach((k, i) => {
    const f = res.corners[i];
    if (f > 0.02) marks.push({ tipo: 'Esquina', donde: CORNER_ES[k], x: pos[k][0], y: pos[k][1], r: 0.09, sev: f > 0.05 ? 'bad' : 'mid', detalle: `blanqueado ${(f * 100).toFixed(1)}%` });
  });
  for (const side of ['top', 'bottom', 'left', 'right']) {
    const segs = edgeSegments(d, side);
    // tramos seguidos con blanqueado se juntan en una sola marca
    let run = null;
    const flush = () => {
      if (!run) return;
      const horiz = side === 'top' || side === 'bottom';
      const mid = (run.a + run.b) / 2, span = run.b - run.a + 1 / segs.length;
      marks.push({ tipo: 'Borde', donde: EDGE_ES[side] + (span < 0.5 ? (horiz ? (mid < 0.4 ? ' (lado izquierdo)' : mid > 0.6 ? ' (lado derecho)' : ' (centro)') : (mid < 0.4 ? ' (parte de arriba)' : mid > 0.6 ? ' (parte de abajo)' : ' (centro)')) : ''),
        x: horiz ? mid : (side === 'left' ? 0 : 1), y: horiz ? (side === 'top' ? 0 : 1) : mid,
        len: span, horiz, sev: run.mx > 0.1 ? 'bad' : 'mid', detalle: `blanqueado ${(run.mx * 100).toFixed(1)}%` });
      run = null;
    };
    for (const sg of segs) {
      if (sg.f > 0.05) { if (!run) run = { a: sg.pos, b: sg.pos, mx: sg.f }; else { run.b = sg.pos; run.mx = Math.max(run.mx, sg.f); } }
      else flush();
    }
    flush();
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
  if (Math.abs(r - CARD_RATIO) / CARD_RATIO > 0.08) return null;
  return [[0, 0], [sw, 0], [sw, sh], [0, sh]];
}

// ¿El recuadro detectado tiene forma de carta? (se tolera algo de inclinación/perspectiva)
function plausibleCardBox(box) {
  if (!box) return false;
  const w = Math.hypot(box[1][0] - box[0][0], box[1][1] - box[0][1]);
  const h = Math.hypot(box[3][0] - box[0][0], box[3][1] - box[0][1]);
  const r = w / h;
  return r > CARD_RATIO * 0.72 && r < CARD_RATIO * 1.3;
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
      eur: eur('trend') ?? eur('avg'), eur1: eur('avg1'), eur7: eur('avg7'), eur30: eur('avg30'),
      tcgplayerId: (v.thirdParty && v.thirdParty.tcgplayer) || t.productId || null,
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
    const name = normGrade(g.grade && /\d/.test(g.grade) && !/^[\d.]+$/.test(g.grade) ? g.grade : `${g.grader || ''} ${g.grade || ''}`);
    const v = g.median_usd ?? g.price_usd ?? g.avg ?? null;
    if (v == null) continue;
    t[name] = { usd: v, low: g.low_usd ?? null, high: g.high_usd ?? null, sales: g.sales ?? null, change: g.change_vs_previous_window ?? null };
  }
  const u = j.ungraded;
  if (u && (u.median_usd ?? null) != null) t['Sin graduar'] = { usd: u.median_usd, low: u.low_usd ?? null, high: u.high_usd ?? null, sales: u.sales ?? null, change: u.change_vs_previous_window ?? null };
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
  black:      { frente: 50, trasero: 55 },  // dorso con confianza baja
  pristine:   { frente: 50, trasero: 55 },  // se mantiene 50/55 por prudencia
  nuevecinco: { frente: 55, trasero: 60 },  // estimación prudente, sin cifra en las fuentes
  nueve:      { frente: 60, trasero: 65 },  // provisional
};

// CGC (sin subnotas). Confianza baja o baja-media.
const CGC_REQ = {
  pristine: { frente: 50, trasero: 55 },  // en la práctica tolera ~55 de frente; dorso sin cifra en las fuentes
  gema:     { frente: 55, trasero: 75 },  // Gem Mint 10
  nueve:    { frente: 60, trasero: 90 },  // igual que PSA 9 (estimación)
};

// Peor valor entre frente y dorso para un subgrado (dorso puede faltar).
function worstSub(sides, key) {
  const vals = [sides.front.res.sub[key]];
  if (sides.back) vals.push(sides.back.res.sub[key]);
  return Math.min(...vals);
}

function gradePSA(sides) {
  const f = sides.front, b = sides.back || null;
  if (!f) return null;
  const fc = Math.max(f.res.lr, f.res.tb);
  const bc = b ? Math.max(b.res.lr, b.res.tb) : null;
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
      { criterio: 'Centrado frontal', valor: fc.toFixed(1) + '%', requisito: `≤ ${PSA_REQ[g].frente}% (lado mayor)`, ok: c.frente },
      { criterio: 'Centrado trasero', valor: bc === null ? 'falta dorso' : bc.toFixed(1) + '%', requisito: `≤ ${PSA_REQ[g].trasero}%`, ok: c.trasero },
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
  const fc = Math.max(f.res.lr, f.res.tb);
  const bc = b ? Math.max(b.res.lr, b.res.tb) : null;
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
    { criterio: 'Centrado frontal', valor: fc.toFixed(1) + '%', requisito: `Black/Pristine ≤ ${BGS_REQ.black.frente}% · 9.5 ≤ ${BGS_REQ.nuevecinco.frente}% · 9 ≤ ${BGS_REQ.nueve.frente}%`, ok: fc <= BGS_REQ.nueve.frente },
    { criterio: 'Centrado trasero', valor: bc === null ? 'falta dorso' : bc.toFixed(1) + '%', requisito: `Black/Pristine ≤ ${BGS_REQ.black.trasero}% · 9.5 ≤ ${BGS_REQ.nuevecinco.trasero}% · 9 ≤ ${BGS_REQ.nueve.trasero}%`, ok: bc !== null && bc <= BGS_REQ.nueve.trasero },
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
  const fc = Math.max(f.res.lr, f.res.tb);
  const bc = b ? Math.max(b.res.lr, b.res.tb) : null;
  const esq = worstSub(sides, 'esquinas'), bor = worstSub(sides, 'bordes'), sup = worstSub(sides, 'superficie');
  const cent = (g) => fc <= CGC_REQ[g].frente && bc !== null && bc <= CGC_REQ[g].trasero;
  const perfecta = esq === 10 && bor === 10;
  const nueve = cent('nueve') && esq >= 9 && bor >= 9 && sup >= 9 && (esq >= 10 || bor >= 10);
  const confirmado = nueve ? 9 : null;
  const techo = cent('pristine') && perfecta ? 10 : cent('gema') && perfecta ? 10 : confirmado;
  const etiqueta = cent('pristine') && perfecta ? '10 Pristine' : cent('gema') && perfecta ? '10 Gem Mint' : confirmado ? '9' : null;
  const filas = [
    { criterio: 'Centrado frontal', valor: fc.toFixed(1) + '%', requisito: `Pristine ≤ ${CGC_REQ.pristine.frente}% · Gem Mint ≤ ${CGC_REQ.gema.frente}% · 9 ≤ ${CGC_REQ.nueve.frente}%`, ok: fc <= CGC_REQ.nueve.frente },
    { criterio: 'Centrado trasero', valor: bc === null ? 'falta dorso' : bc.toFixed(1) + '%', requisito: `Pristine ≤ ${CGC_REQ.pristine.trasero}% · Gem Mint ≤ ${CGC_REQ.gema.trasero}% · 9 ≤ ${CGC_REQ.nueve.trasero}%`, ok: bc !== null && bc <= CGC_REQ.nueve.trasero },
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
  const sinDorso = p.filas.some(f => f.valor === 'falta dorso');
  if (sinDorso) return { estado: 'falta', titulo: 'Falta el dorso', pasos: ['Captura el dorso: PSA, BGS y CGC miden también su centrado.'] };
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

if (typeof module !== 'undefined') {
  module.exports = { solve, homography, warpImage, qualityCheck, centeringPct, centeringScore, bandScore, surfaceScore, summarize, analyze, defects, verdict, gradePSA, gradeBGS, gradeCGC, recomendacion, detectFrame, FRAME_FALLBACK, approxScore, buildCardQuery, mapCard, detectCardBox, defaultCorners, uniqueNames, sortNames, sortPrintings, CARD_RATIO, fullImageCorners, plausibleCardBox, parseSearch, sameNumber, rawVariants, normGrade, detectCardQuad, refineQuad, framingAdvice, quadMoved, quadArea, defectMap, edgeSegments, gradedTable, historySeries, pctChange, lastDays, gradeKey, W, H };
}
