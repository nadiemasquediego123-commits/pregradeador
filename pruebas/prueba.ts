const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { warpImage, analyze, qualityCheck, verdict, defects, W, H };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
const { warpImage, analyze, qualityCheck, verdict, W, H } = m;

// Foto sintética 800x1000: fondo oscuro, carta en (100,80) de 600x838.
const SW = 800, SH = 1000, OX = 100, OY = 80;
function makePhoto(l: number, r: number, t: number, b: number) {
  const d = new Uint8ClampedArray(SW * SH * 4);
  for (let i = 0; i < SW * SH; i++) { d[i * 4] = 20; d[i * 4 + 1] = 20; d[i * 4 + 2] = 20; d[i * 4 + 3] = 255; }
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px = ((OY + y) * SW + (OX + x)) * 4;
    let c = 25; // marco negro
    if (x >= l && x < W - r && y >= t && y < H - b) c = 170 + Math.round((rnd() - 0.5) * 60); // arte con textura
    d[px] = c; d[px + 1] = c; d[px + 2] = c;
  }
  return d;
}
const pts = [[OX, OY], [OX + W, OY], [OX + W, OY + H], [OX, OY + H]];

let ok = true;
const check = (name: string, cond: boolean, extra = "") => {
  console.log((cond ? "OK   " : "FALLA") + " " + name + (extra ? "  -> " + extra : ""));
  if (!cond) ok = false;
};

// 1) Enderezado: el marco negro debe quedar en los bordes de la carta normalizada.
const photo = makePhoto(30, 50, 40, 150);
const base = new Uint8ClampedArray(warpImage(photo, SW, SH, pts));
const px = (x: number, y: number) => base[(y * W + x) * 4];
check("enderezado: borde exterior negro", px(2, 400) < 60 && px(W - 3, 400) < 60, `${px(2, 400)}, ${px(W - 3, 400)}`);
check("enderezado: arte claro en el centro", px(300, 400) > 120, `${px(300, 400)}`);

// 2) Medidas con marco conocido: izq 30 / der 50 => 62.5/37.5. Arriba 40 / abajo 150 => 78.9.
const frame = { l: 30, r: 50, t: 40, b: 150 };
const res = analyze(base, frame);
check("centrado horizontal = 62.5", Math.abs(res.lr - 62.5) < 0.6, res.lr.toFixed(2));
check("centrado vertical = 78.9", Math.abs(res.tb - 78.95) < 0.6, res.tb.toFixed(2));
check("esquinas sin blanqueado", Math.max(...res.corners) < 0.02, Math.max(...res.corners).toFixed(3));
check("bordes sin blanqueado", Math.max(...res.edges) < 0.02, Math.max(...res.edges).toFixed(3));

// 3) Calidad: foto con textura no debe marcar borrosa ni reflejo.
const q = qualityCheck(base);
check("calidad: sin 'borrosa' con textura", !q.issues.some((i: any) => i.code === "borrosa"), `lapVar=${q.lapVar.toFixed(0)}`);
check("calidad: sin 'reflejo'", !q.issues.some((i: any) => i.code === "reflejo"), `glare=${q.glareFrac.toFixed(3)}`);

// 4) Veredicto: centrado 78.9 vertical (>60) => no ENVIAR.
const v = verdict({ front: { res, quality: q }, back: { res, quality: q } });
check("centrado 78.9 no permite ENVIAR", v && v.estado !== "ENVIAR", v && v.estado);

// 5) Sin dorso no hay ENVIAR.
const v2 = verdict({ front: { res, quality: q }, back: null });
check("sin dorso no hay ENVIAR", v2 && v2.estado !== "ENVIAR", v2 && v2.estado);

// 6) Foto oscura => REPETIR FOTO.
const dark = new Uint8ClampedArray(base.length);
for (let i = 0; i < dark.length; i += 4) { dark[i] = dark[i + 1] = dark[i + 2] = 20; dark[i + 3] = 255; }
const v3 = verdict({ front: { res, quality: qualityCheck(dark) }, back: null });
check("foto oscura => REPETIR FOTO", v3 && v3.estado === "REPETIR", v3 && v3.estado);

// 7) Carta bien centrada y limpia => ENVIAR (frente y dorso buenos).
const cleanPhoto = makePhoto(30, 30, 30, 30);
const cleanBase = new Uint8ClampedArray(warpImage(cleanPhoto, SW, SH, pts));
const cleanRes = analyze(cleanBase, { l: 30, r: 30, t: 30, b: 30 });
const cleanQ = qualityCheck(cleanBase);
const v4 = verdict({ front: { res: cleanRes, quality: cleanQ }, back: { res: cleanRes, quality: cleanQ } });
check("carta centrada y limpia => no NO ENVIAR por centrado", v4 && v4.estado !== "NO ENVIAR", v4 && `${v4.estado} (peor ${v4.worst})`);

console.log(ok ? "\nTODAS LAS PRUEBAS PASARON" : "\nHAY PRUEBAS QUE FALLAN");
