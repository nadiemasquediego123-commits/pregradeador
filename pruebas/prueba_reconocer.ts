// Lectura del texto de la carta (OCR ya hecho): nombre y número.
const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { parseCardText, warpRegion, W, H };";
const { parseCardText, warpRegion, W, H } = await import("data:text/javascript," + encodeURIComponent(coreSrc));
let ok = true;
const check = (n: string, c: boolean, x = "") => { console.log((c ? "OK   " : "FALLA") + " " + n + (x ? "  -> " + x : "")); if (!c) ok = false; };
const a = parseCardText("BASIC Pikachu ex HP 190", "Illus. miki kudo 149/128 * SVP");
check("Pikachu ex 149/128", a.words.join() === "Pikachu" && a.number === "149" && a.total === "128", JSON.stringify(a));
const b = parseCardText("2 £5 Evolves from Charmeleon Put Charizard on the", "GAMEFREAK. © I999 4/102 #");
check("Charizard base: número 4/102", b.words.includes("Charizard") && b.number === "4" && b.total === "102", JSON.stringify(b));
const c = parseCardText("Lugia VSTAR", "TG30/TG30");
check("Trainer Gallery TG30", c.words.join() === "Lugia" && c.number === "TG30", JSON.stringify(c));
const d = parseCardText("TRAINER Supporter", "");
check("palabras de tipo no cuentan como nombre", d.words.length === 0 && d.number === null, JSON.stringify(d));
const e = parseCardText("Charizard ex", "O06/165");
check("O leída como 0: 006 → 6", e.number === "6" && e.total === "165", JSON.stringify(e));
// warpRegion: el pedazo de arriba a la izquierda de una "foto" que ES la carta
const src = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; src[i] = x < W / 2 ? 255 : 0; src[i + 3] = 255; }
const r = warpRegion(src, W, H, [[0, 0], [W, 0], [W, H], [0, H]], [0, 0, 0.25, 0.1], 300);
check("warpRegion: tamaño y contenido", r.w === 300 && r.h === Math.round(300 * 0.1 * H / (0.25 * W)) && r.data[0] === 255, `${r.w}x${r.h}`);
if (!ok) { console.log("\nHAY FALLAS"); Deno.exit(1); }
console.log("\nTODAS LAS PRUEBAS PASARON");
