// Banco de PRECISIÓN del centrado, frente y dorso (solo desarrollo).
// Cartas simuladas con centrado conocido, desde perfecto (50/50) hasta muy mal centrado (85/15), en ambos
// ejes y ambos sentidos; el dorso se arma con el dibujo real del reverso. Cada carta se fotografía en varias
// escenas (fondos, giros, perspectiva, funda) y se mide con el camino completo de la app.
// Cargar en movil.html servido en local (necesita banco_total.js para __cartaT y __fotoT):
//   await import('/pruebas/banco_total.js?'+Date.now()); await import('/pruebas/banco_preciso.js?'+Date.now());
//   await __prepP(); console.log(await __runP())
// Lo que importa: cuando la app MUESTRA un número, error ≤ 0,5 puntos (y nunca > 1).
(() => {
  // reparto del borde total S según el centrado c (porcentaje del lado a)
  const reparte = (S, c) => [S * c / 100, S * (100 - c) / 100];

  // dorso: borde azul + el dibujo del reverso (constante de tamaño, solo se corre)
  let dorsoIm = null;
  const cargaDorso = async () => {
    if (dorsoIm) return dorsoIm;
    const im = new Image(); im.src = '/.local_test/back.jpg'; await im.decode(); dorsoIm = im; return im;
  };
  window.__cartaDorso = async (lr, tb, S = 63, St = 71) => {
    const im = await cargaDorso();
    const [L, R] = reparte(S, lr), [T, B] = reparte(St, tb);
    const c = document.createElement('canvas'); c.width = 630; c.height = 880; const g = c.getContext('2d');
    g.beginPath(); g.roundRect(0, 0, 630, 880, 30); g.clip();
    const gr = g.createLinearGradient(0, 0, 630, 880); gr.addColorStop(0, '#0a4479'); gr.addColorStop(1, '#063a6a'); g.fillStyle = gr; g.fillRect(0, 0, 630, 880);
    // dibujo interior del reverso: en back.jpg va de x 33..626,5, y 37,3..882,5 (cantos medidos al subpíxel) (660×921)
    g.drawImage(im, 33, 37.3, 593.5, 845.2, L, T, 630 - S, 880 - St);
    const o = new Image(); o.src = c.toDataURL(); await o.decode();
    return { im: o, truth: { lr: L / S * 100, tb: T / St * 100 } };
  };

  // frente: dibujo de una carta real dentro de un borde de color; el tamaño del marco impreso es fijo
  window.__cartaFrente = async (path, lr, tb, borde, brillo = 0, S = 54, St = 54) => {
    const [L, R] = reparte(S, lr), [T, B] = reparte(St, tb);
    return __cartaT(path, L, R, T, B, borde, brillo);
  };

  const CENTRADOS = [[50, 50], [52, 50], [55, 45], [45, 57], [58, 52], [60, 40], [35, 62], [65, 50], [70, 30], [50, 72], [75, 25], [20, 80], [85, 15]];
  const FRENTES = [
    ['amarilla', 'swsh/swsh1/138', ['#f2cf3a', '#e3bd2a'], 0],
    ['plateada', 'sv/sv03.5/199', ['#b0b2b6', '#96989c'], 0],
    ['azul', 'sm/sm115/60', ['#25304a', '#1b2438'], 0],
    ['dorada brillos', 'me/30th/149', ['#c9a640', '#8a7330'], 12000],
  ];
  window.__ESCP = [
    { n: 'negro', bg: 'negro', fill: 0.72 },
    { n: 'madera girada', bg: 'madera', fill: 0.66, deg: 5 },
    { n: 'piel persp', bg: 'piel', fill: 0.62, deg: -7, persp: 0.03 },
    { n: 'jeans', bg: 'jeans', fill: 0.64, deg: 3 },
    { n: 'blanco', bg: 'blanco', fill: 0.66, deg: -2 },
    { n: 'gris funda', bg: 'gris', fill: 0.66, funda: true, deg: 4 },
  ];

  window.__prepP = async (o = {}) => {
    window.__CP = [];
    const cents = o.centrados || CENTRADOS;
    if (o.lado !== 'back') for (const [nombre, p, bo, br] of (o.frentes || FRENTES)) for (const [lr, tb] of cents) {
      const k = await __cartaFrente(p, lr, tb, bo, br);
      __CP.push({ nombre: `frente ${nombre} ${lr}/${tb}`, lado: 'front', ...k });
    }
    if (o.lado !== 'front') for (const [lr, tb] of cents) {
      const k = await __cartaDorso(lr, tb);
      __CP.push({ nombre: `dorso ${lr}/${tb}`, lado: 'back', ...k });
    }
    return __CP.length + ' cartas × ' + __ESCP.length + ' escenas';
  };

  const P = f => ({ lr: f.iL / (f.iL + f.iR) * 100, tb: f.iT / (f.iT + f.iB) * 100 });
  // el error que importa es en el lado mayor de cada eje (lo que se compara con 55/45)
  window.__runP = async (filtro = {}) => {
    const filas = [], errs = [], tot = { n: 0, muestra: 0, mal05: 0, mal1: 0, sinMedir: 0, noEncontro: 0, porLado: {} };
    for (const k of __CP) {
      if (filtro.carta && !k.nombre.includes(filtro.carta)) continue;
      for (const e of __ESCP) {
        if (filtro.esc && !e.n.includes(filtro.esc)) continue;
        const ph = await __fotoT(k.im, { ...e, seed: 5 + k.nombre.length * 11 + e.n.length * 3 });
        const r = __dbgApp.medir(ph.data, ph.w, ph.h, k.lado);
        tot.n++;
        const pl = tot.porLado[k.lado] = tot.porLado[k.lado] || { n: 0, muestra: 0, mal: 0, errs: [] };
        pl.n++;
        if (!r || !r.auto) { tot.noEncontro++; tot.sinMedir++; filas.push(`· ${k.nombre} · ${e.n}: NO LA ENCONTRÓ`); continue; }
        const f = P(r.auto.frame), err = Math.max(Math.abs(f.lr - k.truth.lr), Math.abs(f.tb - k.truth.tb));
        const muestra = !r.auto.incoherente && !!r.auto.fino;
        if (muestra) {
          tot.muestra++; pl.muestra++; errs.push(err); pl.errs.push(err);
          if (err > 0.5) tot.mal05++;
          if (err > 1) { tot.mal1++; pl.mal++; }
        } else tot.sinMedir++;
        if (!filtro.soloMal || (muestra && err > 0.5) || (filtro.verSin && !muestra))
          filas.push(`${!muestra ? '·' : err > 1 ? '❌' : err > 0.5 ? '⚠️' : '✅'} ${k.nombre} · ${e.n}: real ${k.truth.lr.toFixed(1)}/${k.truth.tb.toFixed(1)} app ${f.lr.toFixed(1)}/${f.tb.toFixed(1)} (err ${err.toFixed(2)}) ${r.auto.metodo || ''}${r.auto.seguro ? ' seg' : ''}${!muestra ? ' SIN-MEDIR' + (r.auto.motivo ? '(' + r.auto.motivo + ')' : '') : ''} [${r.how}]`);
      }
    }
    const q = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
    const res = Object.entries(tot.porLado).map(([l, v]) => `${l}: muestra ${v.muestra}/${v.n}, media ${(v.errs.reduce((a, b) => a + b, 0) / Math.max(1, v.errs.length)).toFixed(2)}, p90 ${q(v.errs, 0.9).toFixed(2)}, máx ${q(v.errs, 1).toFixed(2)}, >1: ${v.mal}`).join(' | ');
    return `fotos ${tot.n} · muestra ${tot.muestra} · sin medir ${tot.sinMedir} (no encontró ${tot.noEncontro}) · err>0,5: ${tot.mal05} · err>1: ${tot.mal1}\n${res}\n` + filas.join('\n');
  };
})();
