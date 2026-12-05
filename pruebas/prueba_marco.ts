// Detección automática del borde interior (centrado) sobre cartas sintéticas ya enderezadas.
const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { detectFrame, analyze, W, H };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
const { detectFrame, analyze, W, H } = m;

let ok = true;
const check = (name: string, cond: boolean, extra = "") => {
  console.log((cond ? "OK   " : "FALLA") + " " + name + (extra ? "  -> " + extra : ""));
  if (!cond) ok = false;
};
// Carta enderezada: borde de color uniforme (con algo de ruido) y arte con textura dentro.
function carta(l: number, r: number, t: number, b: number, borde = [232, 195, 58]) {
  const d = new Uint8ClampedArray(W * H * 4);
  let seed = 3;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    let c = borde.map(v => v + Math.round((rnd() - 0.5) * 12));
    if (x >= l && x < W - r && y >= t && y < H - b) { const n = rnd() * 120; c = [40 + n, 90 + n, 170 + n / 2]; }
    d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
  }
  return d;
}
const px = (f: any) => ({ l: f.iL * W / 100, r: f.iR * W / 100, t: f.iT * H / 100, b: f.iB * H / 100 });

const f1 = detectFrame(carta(30, 30, 36, 36));
check("centrada: detecta marco", !!f1, JSON.stringify(f1));
const r1 = analyze(carta(30, 30, 36, 36), px(f1));
check("centrada: ~50/50", r1.lr < 52 && r1.tb < 52, `lr=${r1.lr.toFixed(1)} tb=${r1.tb.toFixed(1)}`);

const d2 = carta(36, 24, 36, 36);
const r2 = analyze(d2, px(detectFrame(d2)));
check("descentrada 60/40 izq-der", Math.abs(r2.lr - 60) < 2, `lr=${r2.lr.toFixed(1)}`);

const d3 = carta(30, 30, 44, 29, [30, 60, 160]);
const r3 = analyze(d3, px(detectFrame(d3)));
check("dorso azul 60/40 arriba-abajo", Math.abs(r3.tb - 60) < 2.5, `tb=${r3.tb.toFixed(1)}`);

// Sin borde claro (todo textura): debe devolver null para usar el respaldo.
const d4 = new Uint8ClampedArray(W * H * 4).map((_, i) => (i % 4 === 3 ? 255 : Math.floor(Math.random() * 255)));
check("sin borde claro devuelve null", detectFrame(d4) === null);

console.log(ok ? "\nTODAS LAS PRUEBAS PASARON" : "\nHAY PRUEBAS QUE FALLAN");
