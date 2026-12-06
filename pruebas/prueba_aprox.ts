const coreSrc = Deno.readTextFileSync(new URL("../core.js", import.meta.url)) + "\nexport { approxScore };";
const { approxScore } = await import("data:text/javascript," + encodeURIComponent(coreSrc));

// Lado sintético: centrado (lr, tb en %), esquinas/bordes (fracción blanqueada), ruido de superficie.
function side(lr: number, tb: number, corner: number, edge: number, noise: number) {
  return { res: { lr, tb, corners: [corner, corner, corner, corner], edges: [edge, edge, edge, edge], noise, sub: {}, overall: 0 }, quality: { issues: [] } };
}
let ok = true;
const check = (n: string, c: boolean, e = "") => { console.log((c ? "OK   " : "FALLA") + " " + n + (e ? " -> " + e : "")); if (!c) ok = false; };

const perfect = approxScore({ front: side(50, 50, 0, 0, 0), back: side(50, 50, 0, 0, 0) });
check("perfecta -> cerca de 10", perfect.nota >= 9.8, `${perfect.nota} rango ${perfect.rango}`);

const bueno = approxScore({ front: side(56, 50, 0.01, 0.01, 0.005), back: side(60, 50, 0.01, 0.01, 0.005) });
check("centrado 56/44 y limpia -> 9 justo (pasado 55/45 no hay 10, como en PSA)", bueno.nota === 9, `${bueno.nota}`);

const frente62 = approxScore({ front: side(62, 50, 0.01, 0.01, 0.005), back: side(62, 50, 0.01, 0.01, 0.005) });
const frente58 = approxScore({ front: side(58, 50, 0.01, 0.01, 0.005), back: side(58, 50, 0.01, 0.01, 0.005) });
check("62/38 puntúa menos que 58/42", frente62.nota < frente58.nota, `${frente62.nota} < ${frente58.nota}`);

const esquina = approxScore({ front: side(55, 50, 0.12, 0.01, 0.005), back: side(55, 50, 0.12, 0.01, 0.005) });
const limpia55 = approxScore({ front: side(55, 50, 0.01, 0.01, 0.005), back: side(55, 50, 0.01, 0.01, 0.005) });
check("esquina desgastada baja la nota", esquina.nota < limpia55.nota, `${esquina.nota} vs ${limpia55.nota}`);

const soloFrente = approxScore({ front: side(56, 50, 0.01, 0.01, 0.005), back: null });
check("sin dorso el rango es más amplio", soloFrente.rango[1] - soloFrente.rango[0] > bueno.rango[1] - bueno.rango[0], `${soloFrente.rango} vs ${bueno.rango}`);
check("sin dorso se marca", soloFrente.sinDorso === true);

check("nota con un decimal", Number.isInteger(bueno.nota * 10), `${bueno.nota}`);
check("sin frente devuelve null", approxScore({ front: null, back: null }) === null);

console.log(ok ? "\nTODAS LAS PRUEBAS PASARON" : "\nHAY FALLAS");
