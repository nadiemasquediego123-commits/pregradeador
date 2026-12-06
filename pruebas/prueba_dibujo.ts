// artFit: cuánto se corrió (y si se ve más grande/chico) el dibujo de la foto respecto al oficial.
// Así se mide el grosor de cada franja aunque el borde se confunda con el dibujo.
const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { artFit, W, H };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
const { artFit, W, H } = m;

let ok = true;
const check = (name: string, cond: boolean, extra = "") => {
  console.log((cond ? "OK   " : "FALLA") + " " + name + (extra ? "  -> " + extra : ""));
  if (!cond) ok = false;
};

// "dibujo oficial": manchas al azar (no repetidas, como un dibujo de verdad) de dos tamaños
let semilla = 12345;
const rnd = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
const rejilla = (n: number) => Array.from({ length: n * n }, rnd);
const g1 = rejilla(120), g2 = rejilla(120);
const ruido = (g: number[], x: number, y: number, c: number) => {
  const u = Math.max(0, x / c + 5), v = Math.max(0, y / c + 5), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const at = (p: number, q: number) => g[Math.min(119, q) * 120 + Math.min(119, p)];
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
};
const tex = (x: number, y: number) => 30 + 120 * ruido(g1, x, y, 31) + 90 * ruido(g2, x, y, 8);
const pinta = (sx: number, sy: number, dx: number, dy: number) => {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = (x - W / 2 - dx) / sx + W / 2, v = (y - H / 2 - dy) / sy + H / 2;
    const val = tex(u, v), k = (y * W + x) * 4;
    d[k] = val; d[k + 1] = val * 0.8 + 20; d[k + 2] = 255 - val; d[k + 3] = 255;
  }
  return d;
};
const oficial = pinta(1, 1, 0, 0);
for (const [sx, sy, dx, dy, n] of [
  [1, 1, 0, 0, "igual"], [1, 1, 9, -6, "impresión corrida"], [1, 1.03, 4, 8, "recorte se comió el canto de abajo"],
  [0.98, 1, -5, 3, "recorte agarró de más a un lado"],
] as [number, number, number, number, string][]) {
  const f = artFit(pinta(sx, sy, dx, dy), oficial);
  const err = Math.max(Math.abs(f.dx - dx), Math.abs(f.dy - dy));
  check(n + ": corrimiento < 1,2 px y escala < 0,6%", err < 1.2 && Math.abs(f.sx - sx) < 0.006 && Math.abs(f.sy - sy) < 0.006,
    `real ${dx}/${dy} ${sx}/${sy} medido ${f.dx.toFixed(2)}/${f.dy.toFixed(2)} ${f.sx}/${f.sy} (${f.score.toFixed(2)})`);
}
// artRegister + cantoPorDibujo: foto de 900×1200 con la carta en perspectiva sobre mesa oscura, la
// impresión corrida (ex, ey) y un recorte inicial torcido (una esquina 25 px adentro)
{
  const { artRegister, cantoPorDibujo, homography, warpImage } = await import("data:text/javascript," +
    encodeURIComponent(Deno.readTextFileSync(new URL("../core.js", import.meta.url)) + "\nexport { artRegister, cantoPorDibujo, homography, warpImage };"));
  for (const [ex, ey] of [[0, 0], [7, -5], [-10, 9]]) {
    const sw = 900, sh = 1200, real = [[180, 150], [730, 175], [760, 1010], [150, 990]];
    const Hm = homography(real, [[0, 0], [W, 0], [W, H], [0, H]]);   // foto → carta
    const d = new Uint8ClampedArray(sw * sh * 4);
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
      const k = Hm[6] * x + Hm[7] * y + 1, u = (Hm[0] * x + Hm[1] * y + Hm[2]) / k, v = (Hm[3] * x + Hm[4] * y + Hm[5]) / k, o = (y * sw + x) * 4;
      d[o + 3] = 255;
      if (u < 0 || v < 0 || u >= W || v >= H) { d[o] = 25; d[o + 1] = 22; d[o + 2] = 20; continue; }
      // borde amarillo de 24 px de la carta; el dibujo, corrido (ex, ey) respecto al canto
      const uu = u - ex, vv = v - ey;
      if (uu < 24 || vv < 24 || uu > W - 24 || vv > H - 24) { d[o] = 235; d[o + 1] = 200; d[o + 2] = 60; continue; }
      const val = tex(uu, vv); d[o] = val; d[o + 1] = val * 0.8 + 20; d[o + 2] = 255 - val;
    }
    // la oficial: dibujo sin correr
    const ofi = new Uint8ClampedArray(W * H * 4);
    for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
      const o = (v * W + u) * 4; ofi[o + 3] = 255;
      if (u < 24 || v < 24 || u > W - 24 || v > H - 24) { ofi[o] = 235; ofi[o + 1] = 200; ofi[o + 2] = 60; continue; }
      const val = tex(u, v); ofi[o] = val; ofi[o + 1] = val * 0.8 + 20; ofi[o + 2] = 255 - val;
    }
    const torcido = [real[0], real[1], real[2], [real[3][0] + 25, real[3][1] - 20]];
    const a = new Uint8ClampedArray(warpImage(d, sw, sh, torcido));
    const r = artRegister(a, ofi, d, sw, sh, torcido);
    const k = r && cantoPorDibujo(d, sw, sh, r.aFoto);
    const err = k ? Math.max(Math.abs(k.x.e + ex), Math.abs(k.y.e + ey)) : 99;
    check(`calcar con recorte torcido, impresión corrida ${ex}/${ey}: canto < 2 px (0,25 %)`, err <= 2,
      k ? `zonas ${r.n}/${r.total}, canto ${k.x.e}/${k.y.e}` : "no calcó");
  }
}

// bordeOficial: imagen oficial limpia de 600×825 con borde amarillo de 24 px (izq/der) y 22 px
// (arriba/abajo) y dibujo al azar adentro: debe dar 4 % y 2,67 % en cada lado
{
  const { bordeOficial } = await import("data:text/javascript," +
    encodeURIComponent(Deno.readTextFileSync(new URL("../core.js", import.meta.url)) + "\nexport { bordeOficial };"));
  const w = 600, h = 825, d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4; d[o + 3] = 255;
    if (x < 24 || x >= w - 24 || y < 22 || y >= h - 22) { d[o] = 240; d[o + 1] = 205; d[o + 2] = 50; continue; }
    const val = tex(x, y); d[o] = val; d[o + 1] = 255 - val; d[o + 2] = 120;
  }
  const f = bordeOficial(d, w, h);
  const ok2 = Math.abs(f.iL - 4) < 0.2 && Math.abs(f.iR - 4) < 0.2 && Math.abs(f.iT - 22 / 825 * 100) < 0.2 && Math.abs(f.iB - 22 / 825 * 100) < 0.2;
  check("borde de la imagen oficial (4 % y 2,67 %)", ok2, JSON.stringify(f));
}
console.log(ok ? "TODO BIEN" : "HAY FALLAS");
