// Forma de la carta (63x88) y lectura del texto del buscador.
const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { CARD_RATIO, fullImageCorners, plausibleCardBox, parseSearch, sameNumber, defaultCorners };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
let fallos = 0;
const ok = (c: boolean, n: string) => { console.log((c ? "OK  " : "MAL ") + n); if (!c) fallos++; };
ok(Math.abs(m.CARD_RATIO - 0.7159) < 0.001, "proporción 63/88");
ok(m.fullImageCorners(630, 880) !== null, "foto recortada a la carta = foto entera");
ok(m.fullImageCorners(1920, 1080) === null, "foto horizontal no es la carta entera");
ok(m.fullImageCorners(3024, 4032) === null, "foto de teléfono 3:4 NO es una carta recortada");
const d = m.defaultCorners(1080, 1920);
const r = (d[1][0] - d[0][0]) / (d[2][1] - d[1][1]);
ok(Math.abs(r - 63 / 88) < 0.001, "recuadro por defecto con forma 63x88 (vertical)");
const d2 = m.defaultCorners(1920, 1080);
ok(Math.abs((d2[1][0] - d2[0][0]) / (d2[2][1] - d2[1][1]) - 63 / 88) < 0.001, "recuadro por defecto 63x88 (horizontal)");
ok(m.plausibleCardBox([[0, 0], [630, 0], [630, 880], [0, 880]]), "caja con forma de carta aceptada");
ok(!m.plausibleCardBox([[0, 0], [1600, 0], [1600, 900], [0, 900]]), "caja de la mesa rechazada");
const a = m.parseSearch("Pikachu 44");
ok(a.name === "Pikachu" && a.number === "44", "pikachu 44");
const b = m.parseSearch("charizard 4/102");
ok(b.name === "charizard" && b.number === "4", "charizard 4/102");
const c = m.parseSearch("Pikachu VMAX");
ok(c.name === "Pikachu VMAX" && c.number === null, "pikachu vmax sin número");
const e = m.parseSearch("Pikachu #SV107");
ok(e.number === "SV107", "número de galería SV107");
ok(m.sameNumber("044", "44") && m.sameNumber("sv07", "SV7") && !m.sameNumber("4", "44"), "comparar números");
if (fallos) { console.log(fallos + " FALLOS"); Deno.exit(1); } else console.log("TODAS LAS PRUEBAS PASARON");
