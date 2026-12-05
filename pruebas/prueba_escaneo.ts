// Escaneo automático: carta inclinada/en perspectiva sobre una mesa, centrado conocido.
const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { detectCardQuad, framingAdvice, warpImage, detectFrame, analyze, defectMap, homography, W, H };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
let fallos = 0;
const ok = (c: boolean, n: string) => { console.log((c ? "OK  " : "MAL ") + n); if (!c) fallos++; };

// Dibuja una foto sw x sh con la carta en las esquinas `quad` (TL,TR,BR,BL).
// Carta: borde amarillo; dibujo azul con márgenes izq/der/arr/abj en % del ancho/alto.
function foto(sw: number, sh: number, quad: number[][], mg: number[], opts: { bg?: number[]; wear?: boolean } = {}) {
  const d = new Uint8ClampedArray(sw * sh * 4);
  const Hm = m.homography(quad, [[0, 0], [630, 0], [630, 880], [0, 880]]); // foto -> carta (mm*10)
  const bg = opts.bg || [35, 32, 40];
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
    const o = (y * sw + x) * 4;
    const den = Hm[6] * x + Hm[7] * y + 1;
    const u = (Hm[0] * x + Hm[1] * y + Hm[2]) / den, v = (Hm[3] * x + Hm[4] * y + Hm[5]) / den;
    let col = bg.map(c => c + (rnd() - 0.5) * 16);
    const R = 30;
    const inside = u >= 0 && v >= 0 && u < 630 && v < 880 && (() => {
      const cx = u < R ? R : u > 630 - R ? 630 - R : u, cy = v < R ? R : v > 880 - R ? 880 - R : v;
      return (u - cx) ** 2 + (v - cy) ** 2 <= R * R;
    })();
    if (inside) {
      const art = u > mg[0] * 6.3 && u < 630 - mg[1] * 6.3 && v > mg[2] * 8.8 && v < 880 - mg[3] * 8.8;
      col = art ? [40 + (u * 7 % 90), 90 + (v * 3 % 80), 200] : [235, 200, 60];
      if (opts.wear && u > 600 && v > 850) col = [245, 245, 240];      // esquina abajo-derecha blanqueada
      if (opts.wear && v < 5 && u > 250 && u < 380) col = [240, 240, 236]; // borde de arriba, centro
    }
    d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255;
  }
  return d;
}
const err = (a: number[][], b: number[][]) => Math.max(...a.map((p, i) => Math.hypot(p[0] - b[i][0], p[1] - b[i][1])));

// 1) Inclinada 12° + algo de perspectiva, centrado 58/42 izq-der, 50/50 arriba-abajo.
{
  const sw = 1200, sh = 1600, cx = 600, cy = 800, a = 12 * Math.PI / 180;
  const base = [[-315, -440], [315, -440], [315, 440], [-315, 440]].map(([x, y], i) => [x * (i === 2 || i === 3 ? 1.03 : 1), y]);
  const quad = base.map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
  const total = 10; const mgL = total * 0.58, mgR = total * 0.42; // 58/42
  const d = foto(sw, sh, quad, [mgL, mgR, 6, 6]);
  const q = m.detectCardQuad(d, sw, sh, true);
  const e = q ? err(q.pts, quad) : 999;
  ok(e < 4, `esquinas de carta inclinada (error ${e.toFixed(1)} px)`);
  const adv = m.framingAdvice(m.detectCardQuad(d, sw, sh, false));
  ok(adv.ok, "consejo en vivo: bien encuadrada (" + adv.msg + ")");
  const warp = m.warpImage(d, sw, sh, q.pts);
  const f = m.detectFrame(warp);
  const r = f && m.analyze(warp, { l: f.iL * m.W / 100, r: f.iR * m.W / 100, t: f.iT * m.H / 100, b: f.iB * m.H / 100 });
  ok(r && Math.abs(r.lr - 58) < 2.5, `centrado izq/der ≈ 58 (sale ${r && r.lr.toFixed(1)})`);
  ok(r && Math.abs(r.tb - 50) < 2.5, `centrado arr/abj ≈ 50 (sale ${r && r.tb.toFixed(1)})`);
}
// 2) Carta pequeña en la foto -> pedir acercarse.
{
  const quad = [[500, 600], [626, 600], [626, 776], [500, 776]];
  const d = foto(1200, 1600, quad, [5, 5, 5, 5]);
  const adv = m.framingAdvice(m.detectCardQuad(d, 1200, 1600, false));
  ok(!adv.ok && /Acércate/.test(adv.msg), "carta lejos -> " + adv.msg);
}
// 3) Carta cortada por el borde de la foto -> alejarse.
{
  const quad = [[-100, 100], [700, 100], [700, 1217], [-100, 1217]];
  const d = foto(900, 1300, quad, [5, 5, 5, 5]);
  const adv = m.framingAdvice(m.detectCardQuad(d, 900, 1300, false));
  ok(!adv.ok, "carta cortada -> " + adv.msg);
}
// 4) Sin carta -> nada.
{
  const d = foto(800, 1000, [[-10, -10], [-9, -10], [-9, -9], [-10, -9]], [5, 5, 5, 5]);
  ok(!m.framingAdvice(m.detectCardQuad(d, 800, 1000, false)).ok, "sin carta: sigue buscando");
}
// 5) Mapa de defectos: esquina abajo-derecha y borde de arriba (centro).
{
  const quad = [[100, 100], [730, 100], [730, 980], [100, 980]];
  const d = foto(830, 1080, quad, [5, 5, 6, 6], { wear: true });
  const q = m.detectCardQuad(d, 830, 1080, true);
  const warp = m.warpImage(d, 830, 1080, q.pts);
  const fr = { l: 30, r: 30, t: 50, b: 50 };
  const r = m.analyze(warp, fr);
  const mk = m.defectMap(warp, r, fr);
  ok(mk.some((x: any) => x.tipo === "Esquina" && x.x === 1 && x.y === 1), "marca en esquina abajo-derecha");
  ok(mk.some((x: any) => x.tipo === "Borde" && x.y === 0 && Math.abs(x.x - 0.5) < 0.15), "marca en borde de arriba, centro");
  ok(!mk.some((x: any) => x.tipo === "Esquina" && x.x === 0 && x.y === 0), "sin marca falsa arriba-izquierda");
  console.log("   marcas:", mk.map((x: any) => `${x.donde} (${x.detalle})`).join(" | "));
}
if (fallos) { console.log(fallos + " FALLOS"); Deno.exit(1); } else console.log("TODAS LAS PRUEBAS PASARON");
