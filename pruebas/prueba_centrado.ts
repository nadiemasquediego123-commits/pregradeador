// Medición fina del centrado (measureCentering) sobre fotos sintéticas: carta girada, en
// perspectiva, con el recorte algo corrido, y borde plateado sobre mesa blanca (debe avisar).
const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { measureCentering, centeringPct, homography, W, H };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
const { measureCentering, centeringPct, homography, W, H } = m;

let ok = true;
const check = (name: string, cond: boolean, extra = "") => {
  console.log((cond ? "OK   " : "FALLA") + " " + name + (extra ? "  -> " + extra : ""));
  if (!cond) ok = false;
};

// Carta de 630×880 con bordes L,R,T,B (px) y, dentro del arte, una línea del dibujo paralela al
// borde (trampa: también es un salto nítido y recto).
function colorCarta(u: number, v: number, L: number, R: number, T: number, B: number, borde: number[]) {
  const CW = 630, CH = 880;
  if (u < L || u >= CW - R || v < T || v >= CH - B) return borde;
  if (u < L + 22 || u >= CW - R - 22 || v < T + 22 || v >= CH - B - 22) return [70, 120, 190];
  const n = (Math.sin(u * 0.21) + Math.cos(v * 0.17)) * 35;
  return [150 + n, 60 + n / 2, 50];
}

// Foto sw×sh: mesa uniforme, carta colocada en el cuadrilátero q (esquinas TL,TR,BR,BL).
function foto(q: number[][], L: number, R: number, T: number, B: number, borde: number[], mesa: number[], sw = 900, sh = 1200) {
  const Hinv = homography(q, [[0, 0], [630, 0], [630, 880], [0, 880]]);
  const map = (x: number, y: number) => { const d = Hinv[6] * x + Hinv[7] * y + 1; return [(Hinv[0] * x + Hinv[1] * y + Hinv[2]) / d, (Hinv[3] * x + Hinv[4] * y + Hinv[5]) / d]; };
  const d = new Uint8ClampedArray(sw * sh * 4);
  let seed = 11;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const xs = q.map(p => p[0]), ys = q.map(p => p[1]);
  const x0 = Math.floor(Math.min(...xs)) - 2, x1 = Math.ceil(Math.max(...xs)) + 2, y0 = Math.floor(Math.min(...ys)) - 2, y1 = Math.ceil(Math.max(...ys)) + 2;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const acc = [0, 0, 0];
    const inBox = x >= x0 && x <= x1 && y >= y0 && y <= y1;
    const S = inBox ? 3 : 1;
    for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) {
      const px = x + (a + 0.5) / S, py = y + (b + 0.5) / S;
      let c = mesa;
      if (inBox) { const [u, v] = map(px, py); if (u >= 0 && u < 630 && v >= 0 && v < 880) c = colorCarta(u, v, L, R, T, B, borde); }
      acc[0] += c[0]; acc[1] += c[1]; acc[2] += c[2];
    }
    const i = (y * sw + x) * 4, nz = (rnd() - 0.5) * 8;
    d[i] = acc[0] / (S * S) + nz; d[i + 1] = acc[1] / (S * S) + nz; d[i + 2] = acc[2] / (S * S) + nz; d[i + 3] = 255;
  }
  return d;
}

function quadRot(cx: number, cy: number, w: number, deg: number, persp = 0) {
  const h = w * 880 / 630, a = deg * Math.PI / 180;
  const base = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  return base.map(([u, v], i) => {
    const k = i < 2 ? 1 - persp : 1 + persp;                    // perspectiva: arriba más angosto
    u *= k;
    return [cx + u * Math.cos(a) - v * Math.sin(a), cy + u * Math.sin(a) + v * Math.cos(a)];
  });
}

const GUESS = { iL: 5, iR: 5, iT: 4, iB: 4 };
const casos: [string, number[], number[], number, number, number, number, number, number, number][] = [
  // nombre, borde, mesa, L, R, T, B, giro, perspectiva, corrimiento del recorte (px)
  ["amarilla recta, mesa negra", [232, 195, 58], [18, 18, 22], 36, 24, 30, 30, 0, 0, 0],
  ["amarilla girada 9°, mesa negra", [232, 195, 58], [18, 18, 22], 30, 27, 36, 24, 9, 0, 0],
  ["azul con perspectiva, mesa gris", [45, 90, 170], [90, 90, 96], 28, 32, 26, 34, 4, 0.04, 0],
  ["amarilla, recorte corrido 6 px", [232, 195, 58], [18, 18, 22], 34, 26, 33, 27, -6, 0, 6],
  ["plateada sobre mesa negra", [170, 172, 176], [18, 18, 22], 31, 29, 29, 31, 6, 0, 0],
];
for (const [nombre, borde, mesa, L, R, T, B, deg, persp, corr] of casos) {
  const q = quadRot(455, 600, 640, deg, persp);
  const d = foto(q, L, R, T, B, borde, mesa);
  const qq = corr ? q.map(([x, y], i) => [x + (i === 1 || i === 2 ? corr : 0), y + (i >= 2 ? corr : 0)]) : q;
  const r = measureCentering(d, 900, 1200, qq, GUESS, 3.5);
  const real = { lr: centeringPct(L / 630 * 100, R / 630 * 100), tb: centeringPct(T / 880 * 100, B / 880 * 100) };
  if (!r) { check(nombre, false, "no midió"); continue; }
  const lr = centeringPct(r.frame.iL, r.frame.iR), tb = centeringPct(r.frame.iT, r.frame.iB);
  const err = Math.max(Math.abs(lr - real.lr), Math.abs(tb - real.tb));
  check(nombre + ": error < 0,5 puntos", err < 0.5, `real ${real.lr.toFixed(1)}/${real.tb.toFixed(1)} medido ${lr.toFixed(1)}/${tb.toFixed(1)}`);
  check(nombre + ": medida segura", r.seguro, r.dudosos.join(","));
}

// Plateada sobre mesa blanca casi del mismo tono: no se puede ver el canto → debe avisar (no inventar).
{
  const q = quadRot(455, 600, 640, 5);
  const d = foto(q, 30, 27, 31, 29, [196, 197, 200], [200, 200, 202]);
  const r = measureCentering(d, 900, 1200, q, GUESS, 3.5);
  check("plateada sobre mesa blanca: avisa que es dudoso", !r || !r.seguro, r ? r.dudosos.join(",") : "sin medida");
}

// Foto ya recortada justo a la carta (sin mesa): el borde de la foto es el canto.
{
  const q = [[0, 0], [630, 0], [630, 880], [0, 880]];
  const d = foto(q, 33, 27, 30, 30, [232, 195, 58], [0, 0, 0], 630, 880);
  const r = measureCentering(d, 630, 880, q, GUESS, 3.5);
  const ok1 = r && Math.abs(centeringPct(r.frame.iL, r.frame.iR) - 55) < 0.5;
  check("foto recortada al canto: mide 55/45 y es segura", !!ok1 && r.seguro, r ? JSON.stringify(r.frame) : "sin medida");
}

// v=27 (foto real del Kecleon): carta plateada con el texto "©..." dentro del borde de abajo y,
// pegada al canto izquierdo, la raya brillante de un toploader. El texto no es el fin del borde y
// la raya no es el canto.
{
  const q = quadRot(455, 600, 640, 2);
  const L = 30, R = 30, T = 24, B = 28;
  const d = foto(q, L, R, T, B, [170, 172, 176], [18, 18, 22]);
  const Hinv = homography(q, [[0, 0], [630, 0], [630, 880], [0, 880]]);
  const uv = (x: number, y: number) => { const k = Hinv[6] * x + Hinv[7] * y + 1; return [(Hinv[0] * x + Hinv[1] * y + Hinv[2]) / k, (Hinv[3] * x + Hinv[4] * y + Hinv[5]) / k]; };
  for (let y = 0; y < 1200; y++) for (let x = 0; x < 900; x++) {
    const [u, v] = uv(x, y), i = (y * 900 + x) * 4;
    // texto oscuro centrado a lo ancho, a media altura del borde de abajo (letras: tramos cortados)
    if (u > 180 && u < 450 && v > 880 - B + 9 && v < 880 - B + 15 && Math.floor(u / 4) % 3 !== 0) { d[i] = 60; d[i + 1] = 60; d[i + 2] = 64; }
    // raya del toploader: fina y clara, a 5 px del canto izquierdo, cruzando en diagonal
    const ur = -5 - (v / 880) * 6;
    if (Math.abs(u - ur) < 1.2 && v > 0 && v < 880) { d[i] = 190; d[i + 1] = 192; d[i + 2] = 196; }
  }
  const r = measureCentering(d, 900, 1200, q, GUESS, 3.5);
  const real = { lr: centeringPct(L / 630 * 100, R / 630 * 100), tb: centeringPct(T / 880 * 100, B / 880 * 100) };
  const lr = r ? centeringPct(r.frame.iL, r.frame.iR) : 0, tb = r ? centeringPct(r.frame.iT, r.frame.iB) : 0;
  check("texto en el borde y raya de toploader: error < 0,5 puntos", !!r && Math.max(Math.abs(lr - real.lr), Math.abs(tb - real.tb)) < 0.5, `real ${real.lr.toFixed(1)}/${real.tb.toFixed(1)} medido ${lr.toFixed(1)}/${tb.toFixed(1)}`);
}

if (!ok) { console.log("\nHAY FALLAS"); Deno.exit(1); }
console.log("\nTodo bien");
