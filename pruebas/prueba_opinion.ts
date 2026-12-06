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
