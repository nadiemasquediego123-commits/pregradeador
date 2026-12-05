// Lectura de precios (TCGdex sin graduar y PokeInvest graduadas + historial).
const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { rawVariants, normGrade, gradedTable, historySeries, pctChange, lastDays, gradeKey };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
let fallos = 0;
const ok = (c: boolean, n: string) => { console.log((c ? "OK  " : "MAL ") + n); if (!c) fallos++; };
// Respuesta real de TCGdex (swsh4-44, recortada).
const dex = { variants_detailed: [{ type: "holo", thirdParty: { cardmarket: 511640, tcgplayer: 226432 }, pricing: {
  cardmarket: { unit: "EUR", avg: 11.17, trend: 9.18, avg1: 11.23, avg7: 9.32, avg30: 11.02, "avg-holo": null, "trend-holo": 25.71, "avg1-holo": 24.49, "avg7-holo": 26.2, "avg30-holo": 26.19 },
  tcgplayer: { unit: "USD", updated: "2026-12-04", holofoil: { productId: 226432, lowPrice: 8.27, midPrice: 12.33, marketPrice: 11.04 } } } }] };
const v = m.rawVariants(dex);
ok(v.length === 1 && v[0].usd === 11.04, "precio TCGplayer 11.04 USD");
ok(v[0].eur === 25.71 && v[0].eur30 === 26.19, "Cardmarket holo (tendencia y 30 días)");
ok(v[0].tcgplayerId === 226432, "id de TCGplayer para PokeInvest");
ok(v[0].label === "Holo", "nombre de versión");
const base = { variants_detailed: [
  { type: "holo", subtype: "unlimited", thirdParty: { tcgplayer: 42382 }, pricing: { tcgplayer: { holofoil: { marketPrice: 920.17 } } } },
  { type: "holo", subtype: "shadowless", stamp: ["1st-edition"], thirdParty: { tcgplayer: 106999 }, pricing: { tcgplayer: { "1st-edition-holofoil": { marketPrice: 9000 } } } }] };
const bv = m.rawVariants(base);
ok(bv.length === 2 && bv[1].usd === 9000 && /1.ª edición/.test(bv[1].label), "varias versiones (1.ª edición)");
ok(m.normGrade("PSA10") === "PSA 10" && m.normGrade("beckett 9.5") === "BGS 9.5" && m.normGrade("BGS 10 Black Label") === "BGS 10 Black Label", "nombres de grado");
const bl = m.gradedTable({ graded: [
  { grader: "BGS", grade: "10", median_usd: 900 }, { grader: "BGS", grade: "Black Label 10", median_usd: 4200, sales: 2, change_vs_previous_window: -0.12 },
  { grader: "CGC", grade: "Pristine 10", median_usd: 700 }, { grader: "PSA", grade: "10", median_usd: 241.35 }] });
ok(bl["BGS 10 Black Label"]?.usd === 4200 && bl["BGS 10"]?.usd === 900, "Black Label separado de BGS 10");
ok(bl["CGC 10 Pristine"]?.usd === 700 && bl["PSA 10"]?.usd === 241.35, "Pristine y PSA 10");
ok(Math.round(bl["BGS 10 Black Label"].change) === -12, "variación en % (-0.12 → -12 %)");
const t = m.gradedTable({ ungraded: { median_usd: 11 }, graded: [
  { grader: "PSA", grade: "PSA 10", median_usd: 120, sales: 40, change_vs_previous_window: 5.2 },
  { grader: "PSA", grade: "9", median_usd: 35 },
  { grader: "BGS", grade: "BGS 9.5", median_usd: 70 }] });
ok(t["PSA 10"].usd === 120 && t["PSA 9"].usd === 35 && t["BGS 9.5"].usd === 70 && t["Sin graduar"].usd === 11, "tabla de grados");
const h = m.historySeries({ grades: { "PSA 10": [{ date: "2024-01-01", price_usd: 100 }, { date: "2023-01-01", price_usd: 80 }], "raw": [{ date: "2024-01-01", price_usd: 10 }] } });
ok(h["PSA 10"].length === 2 && h["PSA 10"][0].v === 80, "historial ordenado por fecha");
ok(Math.round(m.pctChange(h["PSA 10"])) === 25, "variación +25 %");
ok(m.lastDays(h["PSA 10"], 200, Date.parse("2024-01-10")).length === 1, "recorte por días");
ok(m.gradeKey("PSA", 9) === "PSA 9" && m.gradeKey("PSA", null) === null, "grado estimado -> precio");
if (fallos) { console.log(fallos + " FALLOS"); Deno.exit(1); } else console.log("TODAS LAS PRUEBAS PASARON");
