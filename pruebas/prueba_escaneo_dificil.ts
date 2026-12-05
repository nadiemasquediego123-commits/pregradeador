// Casos difíciles de escaneo: carta acostada, muy girada, mesa con textura, sombra, otro objeto, perspectiva.
const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { detectCardQuad, bestCardQuad, homography, warpImage, detectFrame, analyze, cardShape, W, H };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
let fallos = 0;
const ok = (c: boolean, n: string) => { console.log((c ? "OK  " : "MAL ") + n); if (!c) fallos++; };

type Opt = { fondo?: (x: number, y: number) => number[]; sombra?: number[][]; objetos?: { x: number; y: number; w: number; h: number; c: number[] }[] };
function foto(sw: number, sh: number, quad: number[][], opt: Opt = {}) {
  const d = new Uint8ClampedArray(sw * sh * 4);
  const Hm = m.homography(quad, [[0, 0], [630, 0], [630, 880], [0, 880]]);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const o = (y * sw + x) * 4;
    let col = opt.fondo ? opt.fondo(x, y) : [40, 36, 46];
    col = col.map(c => c + (rnd() - 0.5) * 14);
    for (const ob of opt.objetos || []) if (x >= ob.x && x < ob.x + ob.w && y >= ob.y && y < ob.y + ob.h) col = ob.c.map(c => c + (rnd() - 0.5) * 10);
    const den = Hm[6] * x + Hm[7] * y + 1;
    const u = (Hm[0] * x + Hm[1] * y + Hm[2]) / den, v = (Hm[3] * x + Hm[4] * y + Hm[5]) / den;
    const R = 30;
    const inside = u >= 0 && v >= 0 && u < 630 && v < 880 && (() => {
      const cx = u < R ? R : u > 630 - R ? 630 - R : u, cy = v < R ? R : v > 880 - R ? 880 - R : v;
      return (u - cx) ** 2 + (v - cy) ** 2 <= R * R;
    })();
    if (inside) {
      const art = u > 34 && u < 596 && v > 48 && v < 832;
      col = art ? [60 + (Math.sin(u / 9) * 50 + 50), 90 + (Math.cos(v / 13) * 60 + 40), 170 + (rnd() * 60)] : [228, 196, 70];
      if (art && v > 470 && v < 520) col = [250, 248, 240];   // caja de texto clara
    }
    if (opt.sombra) for (const [sx, sy, r, k] of opt.sombra) { const dd = Math.hypot(x - sx, y - sy); if (dd < r) col = col.map(c => c * (1 - k * (1 - dd / r))); }
    d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
  }
  return d;
}
// Esquinas de una carta 63x88 (en px: alto `alto`) centrada en (cx,cy), girada `deg`, con perspectiva `persp` (arriba más angosta).
function carta(cx: number, cy: number, alto: number, deg: number, persp = 0) {
  const w = alto * 63 / 88, a = deg * Math.PI / 180;
  const b = [[-w / 2 * (1 - persp), -alto / 2], [w / 2 * (1 - persp), -alto / 2], [w / 2, alto / 2], [-w / 2, alto / 2]];
  return b.map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
}
// Error máximo de esquinas, permitiendo cualquier giro del orden (la carta puede quedar al revés).
function err(a: number[][], b: number[][]) {
  let best = Infinity;
  for (let s = 0; s < 4; s++) best = Math.min(best, Math.max(...a.map((p, i) => Math.hypot(p[0] - b[(i + s) % 4][0], p[1] - b[(i + s) % 4][1]))));
  return best;
}
const madera = (x: number, y: number) => { const t = Math.sin(x / 7 + Math.sin(y / 40) * 3) * 0.5 + 0.5; return [110 + 50 * t, 70 + 30 * t, 40 + 15 * t]; };
const casos: [string, number, number, number[][], Opt][] = [
  ["acostada (horizontal)", 1600, 1200, carta(800, 600, 760, 90), {}],
  ["acostada y girada 97°", 1600, 1200, carta(800, 600, 760, 97), {}],
  ["girada 40°", 1400, 1400, carta(700, 700, 800, 40), {}],
  ["mesa de madera", 1200, 1600, carta(600, 800, 1000, 6), { fondo: madera }],
  ["sombra al lado", 1200, 1600, carta(600, 780, 980, -4), { sombra: [[250, 1300, 500, 0.6]] }],
  ["otro objeto en la mesa", 1200, 1600, carta(560, 820, 900, 3), { objetos: [{ x: 960, y: 100, w: 220, h: 380, c: [20, 20, 22] }, { x: 0, y: 1350, w: 300, h: 250, c: [235, 235, 230] }] }],
  ["perspectiva fuerte", 1200, 1600, carta(600, 800, 1000, 2, 0.12), {}],
  ["carta amarilla sobre mesa blanca", 1200, 1600, carta(600, 800, 1000, 5), { fondo: () => [235, 234, 230] }],
  ["luz desigual", 1200, 1600, carta(600, 800, 1000, -8), { fondo: (x: number, y: number) => [30 + x / 20, 28 + x / 22, 35 + y / 30] }],
];
for (const [nombre, sw, sh, quad, opt] of casos) {
  const d = foto(sw, sh, quad, opt);
  const q = m.detectCardQuad(d, sw, sh, true);
  const alto = Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]);
  const e = q ? err(q.pts, quad) : 999;
  const shape = q ? m.cardShape(q.pts) : null;
  const dePie = shape ? !shape.landscape : false;
  ok(!!q && e < alto * 0.006 && dePie, `${nombre}: esquinas con error ${e.toFixed(1)} px (${(e / alto * 100).toFixed(2)}%), de pie: ${dePie}`);
}
// Casos donde lo correcto es NO inventar: o la encuentra bien, o dice que no la ve (nunca una forma torcida).
{
  const quad = carta(600, 800, 1000, 4);
  const d = foto(1200, 1600, quad, { fondo: () => [232, 230, 226] });
  // carta con borde casi blanco: pintamos el borde del mismo tono que la mesa
  const Hm = m.homography(quad, [[0, 0], [630, 0], [630, 880], [0, 880]]);
  for (let y = 0; y < 1600; y++) for (let x = 0; x < 1200; x++) {
    const den = Hm[6] * x + Hm[7] * y + 1, u = (Hm[0] * x + Hm[1] * y + Hm[2]) / den, v = (Hm[3] * x + Hm[4] * y + Hm[5]) / den;
    const o = (y * 1200 + x) * 4;
    if (u >= 0 && v >= 0 && u < 630 && v < 880 && !(u > 34 && u < 596 && v > 48 && v < 832)) { d[o] = 236; d[o + 1] = 234; d[o + 2] = 230; }
    // sombrita fina que hace el grosor de la carta sobre la mesa (como en una foto real)
    else if ((u > 630 && u < 636 && v > 0 && v < 886) || (v > 880 && v < 886 && u > 0 && u < 636)) { d[o] = 200; d[o + 1] = 198; d[o + 2] = 195; }
  }
  const q = m.detectCardQuad(d, 1200, 1600, true);
  const alto = 1000, e = q ? err(q.pts, quad) : 0;
  ok(!q || !q.valid || e < alto * 0.01, `borde blanco sobre mesa blanca: ${q ? (q.valid ? "detectada, error " + e.toFixed(1) + " px" : "inválida") : "no la ve (correcto, pide fondo oscuro)"}`);
}
{
  const quad = carta(600, 760, 1000, 2);
  const d = foto(1200, 1600, quad, { objetos: [{ x: 700, y: 1150, w: 500, h: 450, c: [205, 160, 130] }] }); // mano tapando la esquina
  const q = m.detectCardQuad(d, 1200, 1600, true);
  const e = q ? err(q.pts, quad) : 0;
  ok(!q || !q.valid || e < 10, `mano tapando una esquina: ${q ? (q.valid ? "error " + e.toFixed(1) + " px" : "inválida (no dispara)") : "no la ve (no dispara)"}`);
}
// v=23: con el detector de rectas, la mano tapando la esquina ya no impide encontrarla
{
  const quad = carta(600, 760, 1000, 2);
  const d = foto(1200, 1600, quad, { objetos: [{ x: 700, y: 1150, w: 500, h: 450, c: [205, 160, 130] }] });
  const q = m.detectCardQuad(d, 1200, 1600, true);
  const b = m.bestCardQuad(d, 1200, 1600, q);
  const e = b.pts ? err(b.pts, quad) : 999;
  ok(e < 1000 * 0.01, `mano tapando una esquina, por los bordes rectos: error ${e.toFixed(1)} px (${b.how})`);
}
// funda rígida: un rectángulo claro más grande alrededor, con la mesa visible entre la funda y la carta
{
  const quad = carta(600, 800, 900, 3);
  const d = foto(1200, 1600, quad, {});
  const funda = (() => { const w = 900 * 63 / 88 + 900 * 0.1, h = 900 * 1.13, a = 3 * Math.PI / 180;
    return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [600 + x * Math.cos(a) - y * Math.sin(a), 800 + x * Math.sin(a) + y * Math.cos(a)]); })();
  const Hf = m.homography(funda, [[0, 0], [1, 0], [1, 1], [0, 1]]), Hc = m.homography(quad, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const uv = (Hm: number[], x: number, y: number) => { const den = Hm[6] * x + Hm[7] * y + 1; return [(Hm[0] * x + Hm[1] * y + Hm[2]) / den, (Hm[3] * x + Hm[4] * y + Hm[5]) / den]; };
  for (let y = 0; y < 1600; y++) for (let x = 0; x < 1200; x++) {
    const [u, v] = uv(Hf, x, y); if (u < -0.01 || v < -0.01 || u > 1.01 || v > 1.01) continue;
    const [cu, cv] = uv(Hc, x, y); if (cu >= 0 && cv >= 0 && cu <= 1 && cv <= 1) continue;
    const o = (y * 1200 + x) * 4, borde = Math.min(u, v, 1 - u, 1 - v) < 0.006;
    for (let c = 0; c < 3; c++) d[o + c] = borde ? 205 : d[o + c] * 0.88 + 255 * 0.12;
  }
  const q = m.detectCardQuad(d, 1200, 1600, true);
  const b = m.bestCardQuad(d, 1200, 1600, q);
  const e = b.pts ? err(b.pts, quad) : 999;
  ok(e < 900 * 0.01, `funda rígida: la carta y no la funda, error ${e.toFixed(1)} px (${b.how})`);
}
// v=25 (foto real del dorso): carta sobre una mesa clara, con el canto de la mesa poco más abajo
// (debajo, ropa oscura). El marco iba al canto de la mesa y la carta salía estirada.
{
  const quad = carta(600, 700, 900, 0);
  const bajo = Math.max(...quad.map(p => p[1])) + 90;
  const d = foto(1200, 1600, quad, { fondo: (x, y) => y > bajo - x * 0.03 ? [30, 30, 40] : [190, 150, 105] });
  // en la foto real el contorno no la encontró: se prueba el camino de los bordes rectos
  const b = m.bestCardQuad(d, 1200, 1600, null);
  const e = b.pts ? err(b.pts, quad) : 999;
  ok(e < 900 * 0.01, `canto de la mesa justo debajo: la carta y no la mesa, error ${e.toFixed(1)} px (${b.how})`);
}
if (fallos) { console.log(fallos + " FALLOS"); Deno.exit(1); } else console.log("TODAS LAS PRUEBAS PASARON");
