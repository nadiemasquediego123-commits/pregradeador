// Blanqueado: que el diseño claro o el borde plateado NO cuenten como desgaste, y que el desgaste real sí.
const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { analyze, outlineDist, W, H };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
const { analyze, outlineDist, W, H } = m;
let ok = true;
const check = (n: string, c: boolean, x = "") => { console.log((c ? "OK   " : "FALLA") + " " + n + (x ? "  -> " + x : "")); if (!c) ok = false; };

// Carta normalizada: borde de color "border" (28 px), arte con textura adentro.
function card(border: number[], opts: { chips?: boolean, whiteArtAtEdge?: boolean, noise?: number } = {}) {
  const d = new Uint8ClampedArray(W * H * 4);
  let s = 3; const rnd = () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, inB = x < 28 || x >= W - 28 || y < 28 || y >= H - 28;
    let c = inB ? border : [60 + rnd() * 120, 80 + rnd() * 100, 120 + rnd() * 80];
    const n = (rnd() - 0.5) * (opts.noise ?? 10);
    d[i] = c[0] + n; d[i + 1] = c[1] + n; d[i + 2] = c[2] + n; d[i + 3] = 255;
  }
  const paint = (x0: number, y0: number, w: number, h: number, c: number[]) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const i = (y * W + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; }
  };
  if (opts.whiteArtAtEdge) { paint(0, 300, 30, 120, [245, 245, 245]); paint(200, 0, 140, 30, [240, 242, 245]); }   // diseño blanco que toca el canto
  if (opts.chips) { for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) { const o = outlineDist(x, y); if (o >= 0 && o < 5) { const i = (y * W + x) * 4; d[i] = d[i + 1] = d[i + 2] = 250; } } paint(250, H - 4, 90, 4, [248, 248, 248]); }        // esquina y borde gastados
  return d;
}
const worst = (r: any) => Math.max(...r.corners, ...r.edges);
const fr = { l: 28, r: 28, t: 28, b: 28 };

const amarilla = card([250, 215, 40]);
check("borde amarillo limpio: sin blanqueado", worst(analyze(amarilla, fr)) < 0.01, worst(analyze(amarilla, fr)).toFixed(3));
const gastada = card([250, 215, 40], { chips: true });
const rg = analyze(gastada, fr);
check("borde amarillo gastado: detecta esquina", rg.corners[0] > 0.05, rg.corners[0].toFixed(3));
check("borde amarillo gastado: detecta borde de abajo", rg.edges[1] > 0.05, rg.edges[1].toFixed(3));

// Borde plateado (como Pikachu ex 149) fotografiado con buena luz: se ve gris claro.
const plata = card([205, 207, 210]);
check("borde plateado: NO es blanqueado", worst(analyze(plata, fr)) < 0.01, worst(analyze(plata, fr)).toFixed(3));
const plataClara = card([222, 224, 226]);
check("borde plateado muy claro: NO es blanqueado", worst(analyze(plataClara, fr)) < 0.01, worst(analyze(plataClara, fr)).toFixed(3));
const plataGastada = card([170, 172, 176], { chips: true });
check("borde plateado con astilla blanca: sí se detecta", analyze(plataGastada, fr).corners[0] > 0.05, analyze(plataGastada, fr).corners[0].toFixed(3));

// Diseño blanco que toca el canto: con la imagen oficial al lado no cuenta.
const diseno = card([250, 215, 40], { whiteArtAtEdge: true });
const oficial = card([250, 215, 40], { whiteArtAtEdge: true, noise: 0 });
const sinRef = analyze(diseno, fr), conRef = analyze(diseno, fr, oficial);
check("diseño blanco en el canto, con oficial: NO es blanqueado", worst(conRef) < 0.01, `sin oficial ${worst(sinRef).toFixed(3)} / con oficial ${worst(conRef).toFixed(3)}`);
const disenoGastado = card([250, 215, 40], { whiteArtAtEdge: true, chips: true });
const rdg = analyze(disenoGastado, fr, oficial);
check("diseño blanco + desgaste real, con oficial: detecta el desgaste", rdg.corners[0] > 0.05 && rdg.edges[1] > 0.05, `${rdg.corners[0].toFixed(3)} ${rdg.edges[1].toFixed(3)}`);

// Recorte un poco girado sobre mesa blanca: entra una cuña de mesa (0 a 5 px) por arriba y una tira de 3 px a la izquierda.
const cuna = card([170, 172, 176]);
for (let x = 0; x < W; x++) { const t = Math.round(5 * x / W); for (let y = 0; y < t; y++) { const i = (y * W + x) * 4; cuna[i] = 214; cuna[i + 1] = 212; cuna[i + 2] = 207; } }
for (let y = 0; y < H; y++) for (let x = 0; x < 3; x++) { const i = (y * W + x) * 4; cuna[i] = 220; cuna[i + 1] = 218; cuna[i + 2] = 214; }
const rc = analyze(cuna, fr, null, [216, 214, 209]);   // la app siempre pasa el color de la mesa (detectCardQuad)
check("cuña de mesa blanca por recorte: NO es blanqueado", worst(rc) < 0.02, worst(rc).toFixed(3));
const cunaGastada = card([170, 172, 176], { chips: true });
for (let x = 0; x < W; x++) { const t = Math.round(5 * x / W); for (let y = 0; y < t; y++) { const i = (y * W + x) * 4; cunaGastada[i] = 214; cunaGastada[i + 1] = 212; cunaGastada[i + 2] = 207; } }
const rcg = analyze(cunaGastada, fr);
check("cuña de mesa + desgaste real abajo: lo detecta", rcg.edges[1] > 0.05, rcg.edges[1].toFixed(3));

console.log(ok ? "\nTODAS LAS PRUEBAS PASARON" : "\nHAY PRUEBAS QUE FALLAN");
