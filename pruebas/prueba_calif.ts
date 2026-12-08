const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) +
  "\nexport { gradePSA, gradeBGS, gradeCGC, recomendacion };";
const m = await import("data:text/javascript," + encodeURIComponent(coreSrc));
const { gradePSA, gradeBGS, gradeCGC, recomendacion } = m;

// Lado sintético: solo importan centrado (lr/tb) y subgrados.
function side(lr: number, tb: number, esq: number, bor: number, sup: number) {
  return { res: { lr, tb, sub: { centrado: 10, esquinas: esq, bordes: bor, superficie: sup }, overall: 0 }, quality: { issues: [] } };
}
let ok = true;
const check = (name: string, cond: boolean, extra = "") => {
  console.log((cond ? "OK   " : "FALLA") + " " + name + (extra ? "  -> " + extra : ""));
  if (!cond) ok = false;
};

// A) Perfecto: centrado 50/50 frente, 55/45 dorso; subgrados 10.
const A = { front: side(50, 50, 10, 10, 10), back: side(53, 50, 10, 10, 10) };
// estricto: dorso JUSTO en 55/45 ya no alcanza para Black Label (la foto mide ±1 punto)
const A2 = { front: side(50, 50, 10, 10, 10), back: side(55, 50, 10, 10, 10) };
const pa = gradePSA(A), ba = gradeBGS(A);
check("A PSA techo 10 (superficie se confirma a mano)", pa.techo === 10, `techo=${pa.techo} conf=${pa.confirmado}`);
check("A Beckett Black techo 10", ba.techo === 10, `techo=${ba.techo} conf=${ba.confirmado}`);

// B) Frente 58/42 (pasa 55 de PSA 10, cumple 60 de PSA 9); resto perfecto.
const B = { front: side(58, 50, 10, 10, 9), back: side(70, 50, 10, 10, 9) };
const pb = gradePSA(B), bb = gradeBGS(B);
check("B PSA no llega a 10 (frente 58 > 55)", pb.techo !== 10, `techo=${pb.techo} conf=${pb.confirmado}`);
check("B PSA confirmado 9", pb.confirmado === 9, `conf=${pb.confirmado}`);
check("B Beckett no es Black (frente > 51)", bb.techo !== 10, `techo=${bb.techo} conf=${bb.confirmado}`);

// C) Frente 70/30 => ninguna nota PSA confirmada.
const C = { front: side(70, 50, 9, 9, 9), back: side(70, 50, 9, 9, 9) };
const pc = gradePSA(C);
check("C PSA sin nota confirmada (frente 70 > 65)", pc.confirmado === null, `conf=${pc.confirmado}`);

// D) Sin dorso: PSA no puede dar 10 ni 9.
const D = { front: side(50, 50, 10, 10, 10), back: null };
const pd = gradePSA(D);
check("D sin dorso no hay PSA 10", pd.techo !== 10, `techo=${pd.techo}`);

// E) Esquina con subgrado 8 => PSA techo y confirmado no pasan de 8.
const E = { front: side(50, 50, 8, 10, 9), back: side(50, 50, 10, 10, 9) };
const pe = gradePSA(E);
check("E esquina 8 limita PSA a 8 o menos", pe.techo !== 9 && pe.techo !== 10, `techo=${pe.techo} conf=${pe.confirmado}`);

// F) Pristine: tres subgrados en 10 y uno en 9, centrado 50/50 frente (regla nueva: Pristine exige 50/50).
const F = { front: side(50, 50, 10, 10, 9), back: side(55, 50, 10, 10, 10) };
const bf = gradeBGS(F);
check("F Beckett Pristine techo 9.5", bf.techo === 9.5, `techo=${bf.techo}`);

// G) PSA 9 admite un solo defecto menor: esquinas 9 y bordes 9 => no confirma 9.
const G = { front: side(52, 50, 9, 9, 9), back: side(60, 50, 9, 9, 9) };
const pg = gradePSA(G);
check("G PSA dos defectos menores no confirma 9", pg.confirmado !== 9, `conf=${pg.confirmado}`);
// G2) Un solo defecto menor (esquinas 9, bordes 10) => sí confirma 9.
const G2 = { front: side(52, 50, 9, 10, 9), back: side(60, 50, 10, 10, 9) };
check("G2 PSA un defecto menor confirma 9", gradePSA(G2).confirmado === 9, `conf=${gradePSA(G2).confirmado}`);

// H) BGS 9.5: frente 54 (no Pristine), dorso 58; dos subnotas en 10 y una en 9.
const H = { front: side(54, 50, 10, 10, 9), back: side(58, 50, 10, 10, 10) };
const bh = gradeBGS(H);
check("H Beckett 9.5 con centrado 54/58", bh.techo === 9.5 && bh.etiqueta === "9.5", `techo=${bh.techo} et=${bh.etiqueta}`);
// H2) Mismo centrado pero dos subnotas en 9 => solo 9.
const H2 = { front: side(54, 50, 10, 9, 9), back: side(58, 50, 10, 9, 9) };
check("H2 Beckett no 9.5 con dos subnotas en 9", gradeBGS(H2).techo === 9, `techo=${gradeBGS(H2).techo}`);
check("A Beckett etiqueta Black Label", ba.etiqueta === "10 Black Label", `et=${ba.etiqueta}`);

// I) CGC: Pristine con 50/50 y esquinas/bordes 10; Gem Mint con 54/70; 9 con 58/80.
const kI = gradeCGC(A);
check("I CGC Pristine 10", kI.etiqueta === "10 Pristine", `et=${kI.etiqueta}`);
const J = { front: side(54, 50, 10, 10, 9), back: side(70, 50, 10, 10, 9) };
check("J CGC Gem Mint 10", gradeCGC(J).etiqueta === "10 Gem Mint", `et=${gradeCGC(J).etiqueta}`);
const K = { front: side(58, 50, 9, 10, 9), back: side(80, 50, 10, 10, 9) };
const kk = gradeCGC(K);
check("K CGC 9 sin 10", kk.techo === 9 && kk.confirmado === 9, `techo=${kk.techo} conf=${kk.confirmado}`);
check("K CGC sin dorso no da nota", gradeCGC(D).confirmado === null && gradeCGC(D).techo === null, `techo=${gradeCGC(D).techo}`);

// R) Veredicto en lenguaje sencillo.
const rec = (x: any) => recomendacion(gradePSA(x), gradeBGS(x), gradeCGC(x));
check("A2 estricto: dorso en el límite no es Black Label", gradeBGS(A2).techo !== 10, String(gradeBGS(A2).techo));
check("R1 perfecta => Black Label", rec(A).titulo === "Candidata a BGS Black Label" && rec(A).estado === "enviar", rec(A).titulo);
const R2 = { front: side(54, 50, 10, 10, 9), back: side(70, 50, 10, 10, 9) };
check("R2 54/70 => PSA 10", rec(R2).titulo === "Buena candidata a PSA 10", rec(R2).titulo);
check("R3 58/70 => probable 9", rec(B).estado === "dudosa", rec(B).titulo);
check("R4 70/70 => no enviar", rec(C).estado === "no", rec(C).titulo);
check("R5 sin dorso => falta", rec(D).estado === "falta" && rec(D).titulo === "Falta el dorso", rec(D).titulo);

console.log(ok ? "\nTODAS LAS PRUEBAS PASARON" : "\nHAY PRUEBAS QUE FALLAN");
