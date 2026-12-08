// Opinión sincera: estricta, apuntando al 10 en PSA y Beckett.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { opinionSincera } = require('../core.js');
const lado = (lr: number, tb: number, esq = 10, bor = 10) => ({ res: { lr, tb, sub: { centrado: 10, esquinas: esq, bordes: bor, superficie: 9 } } });
let fallas = 0;
const caso = (nombre: string, o: any, esperado: { decision: string; psa10?: boolean; bgs10?: boolean; maxP?: number; minP?: number }) => {
  const ok = o.decision === esperado.decision && (esperado.psa10 === undefined || o.psa10 === esperado.psa10) && (esperado.bgs10 === undefined || o.bgs10 === esperado.bgs10)
    && (esperado.maxP === undefined || o.puntaje <= esperado.maxP) && (esperado.minP === undefined || o.puntaje >= esperado.minP);
  if (!ok) fallas++;
  console.log(`${ok ? 'bien' : 'MAL'}  ${nombre}: ${o.decision} ${o.puntaje}/10 psa10=${o.psa10} bgs10=${o.bgs10} · ${o.titulo}`);
};
caso('perfecta 50/50', opinionSincera({ front: lado(50.4, 50.6), back: lado(52, 53) }), { decision: 'si', psa10: true, bgs10: true, minP: 9 });
caso('52/48 frente', opinionSincera({ front: lado(52, 51), back: lado(60, 55) }), { decision: 'si', psa10: true, bgs10: false });
caso('54,5 (en la raya)', opinionSincera({ front: lado(54.5, 50), back: lado(60, 55) }), { decision: 'no', psa10: false, maxP: 5 });
caso('55,5 pasada', opinionSincera({ front: lado(55.5, 50), back: lado(60, 55) }), { decision: 'no', psa10: false, maxP: 3 });
caso('60/40', opinionSincera({ front: lado(60, 50), back: lado(60, 55) }), { decision: 'no', maxP: 1 });
caso('dorso 76', opinionSincera({ front: lado(51, 50), back: lado(76, 55) }), { decision: 'no', psa10: false });
caso('esquina 9', opinionSincera({ front: lado(51, 50, 9), back: lado(55, 55) }), { decision: 'no', psa10: false, maxP: 3 });
caso('detalle malo', opinionSincera({ front: lado(51, 50), back: lado(55, 55) }, 1, 0), { decision: 'no', maxP: 2 });
caso('detalle leve', opinionSincera({ front: lado(51, 50), back: lado(55, 55) }, 0, 1), { decision: 'no', maxP: 7 });
caso('sin dorso', opinionSincera({ front: lado(51, 50), back: null }), { decision: 'falta' });
if (fallas) console.log('HAY FALLAS: ' + fallas); else console.log('todo bien');

// Explicación del centrado: mm y veredicto por dirección
const { explicarCentrado } = require('../core.js');
const ex = (n: string, f: any, dorso: boolean, estado: string) => {
  const e = explicarCentrado(f, dorso); const ok = e.estado === estado;
  console.log(`${ok ? 'bien' : 'MAL'}  explicación ${n}: ${e.estado} · ${e.resumen}`); if (!ok) console.log('HAY FALLAS');
};
ex('perfecta', { iL: 4, iR: 4, iT: 3.1, iB: 3.0 }, false, 'bien');
ex('56/44', { iL: 4.5, iR: 3.5, iT: 3.1, iB: 3.1 }, false, 'mal');
ex('54,8 en la raya', { iL: 4.38, iR: 3.61, iT: 3.1, iB: 3.1 }, false, 'raya');
ex('doble 53/53', { iL: 4.24, iR: 3.76, iT: 3.28, iB: 2.91 }, false, 'raya');
ex('dorso 70/30', { iL: 5.6, iR: 2.4, iT: 3.1, iB: 3.1 }, true, 'bien');
ex('dorso 80/20', { iL: 6.4, iR: 1.6, iT: 3.1, iB: 3.1 }, true, 'mal');

// Nota precisa: el número más probable en PSA (entero) y Beckett (medios puntos)
const { notaPrecisa } = require('../core.js');
const L2 = (lr: number, tb: number, c = 0, e = 0) => ({ res: { lr, tb, corners: [c, c, c, c], edges: [e, e, e, e], noise: 0.003,
  sub: { centrado: 10, esquinas: c > 0.05 ? 8 : c > 0.02 ? 9 : 10, bordes: e > 0.05 ? 8 : e > 0.02 ? 9 : 10, superficie: 9 } } });
const np = (n: string, s: any, psa: number, bgsMin: number, bgsMax: number) => {
  const r = notaPrecisa(s); const ok = r.psa === psa && r.bgs >= bgsMin && r.bgs <= bgsMax;
  console.log(`${ok ? 'bien' : 'MAL'}  nota ${n}: PSA ${r.psa}${r.psaAlt != null ? ' (o ' + r.psaAlt + ')' : ''} · BGS ${r.bgsEtiqueta} · ${JSON.stringify(r.bgsSubs)}`); if (!ok) console.log('HAY FALLAS');
};
np('perfecta', { front: L2(50.3, 50.5), back: L2(52, 53) }, 10, 9.5, 10);
np('57/43', { front: L2(57, 51), back: L2(60, 55) }, 9, 9, 9.5);
np('62/38', { front: L2(62, 51), back: L2(60, 55) }, 8, 8.5, 9);
np('dorso 80/20 (estricto: 80 + 1 de margen)', { front: L2(51, 51), back: L2(80, 55) }, 9, 8.5, 9);
np('esquina 3 % + borde 3 %', { front: L2(51, 51, 0.03, 0.03), back: L2(55, 55) }, 8, 9, 9.5);
np('esquina 8 %', { front: L2(51, 51, 0.08), back: L2(55, 55) }, 8, 8, 9);
