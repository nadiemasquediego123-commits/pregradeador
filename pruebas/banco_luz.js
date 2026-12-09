// Banco de LUZ (solo desarrollo): cartas LIMPIAS con centrado conocido (frente y dorso) fotografiadas con
// brillos que no son de la carta: flash en el centro, en el borde, en una esquina, una raya de luz sobre el
// canto, una franja que cruza, el reflejo de una ventana, luz sobre la mesa pegada al borde, mica con brillo.
// Se corre el camino REAL de la app (recorte → centrado → esquinas y bordes) y se mira:
//   1) que agarre la carta y nada más (esquinas a ≤ 0,4 % del alto de la carta),
//   2) que si muestra un centrado, sea el real (error ≤ 0,5 puntos; nunca > 1),
//   3) que la luz NO cuente como blanqueado ni como detalle (la carta está limpia: 0 marcas, nota 10).
// Cargar (necesita banco_total.js y banco_preciso.js):
//   await import('/pruebas/banco_total.js?'+Date.now()); await import('/pruebas/banco_preciso.js?'+Date.now());
//   await import('/pruebas/banco_luz.js?'+Date.now()); await __prepL(); console.log(await __runL())
(() => {
  const poly = (g, q) => { g.beginPath(); q.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
  // punto de la carta (u,v en fracciones de ancho/alto) en la foto
  const P = (real, u, v) => {
    const [a, b, c, d] = real;
    const top = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], bot = [d[0] + (c[0] - d[0]) * u, d[1] + (c[1] - d[1]) * u];
    return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
  };
  // mancha de luz: centro blanco quemado (saturado) y halo suave
  const mancha = (g, x, y, r, a = 0.95, tinte = '255,255,250') => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${tinte},${a})`); rg.addColorStop(0.35, `rgba(${tinte},${a * 0.85})`); rg.addColorStop(1, `rgba(${tinte},0)`);
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  };
  // franja de luz entre dos puntos, con ancho w y borde suave
  const franja = (g, p0, p1, w, a) => {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    const lg = g.createLinearGradient(p0[0] - nx * w, p0[1] - ny * w, p0[0] + nx * w, p0[1] + ny * w);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, `rgba(255,255,255,${a})`); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; poly(g, [[p0[0] - nx * w, p0[1] - ny * w], [p1[0] - nx * w, p1[1] - ny * w], [p1[0] + nx * w, p1[1] + ny * w], [p0[0] + nx * w, p0[1] + ny * w]]); g.fill();
  };

  window.__ESCL = [
    { n: 'sin luz (control)', bg: 'negro', fill: 0.7 },
    { n: 'flash centro', bg: 'negro', fill: 0.7, deg: 2, encima: (g, real, ch) => { const [x, y] = P(real, 0.5, 0.45); mancha(g, x, y, ch * 0.2); } },
    { n: 'flash en el borde derecho', bg: 'madera', fill: 0.68, deg: -3, encima: (g, real, ch) => { const [x, y] = P(real, 0.97, 0.4); mancha(g, x, y, ch * 0.11); } },
    { n: 'flash en la esquina', bg: 'negro', fill: 0.7, deg: 4, encima: (g, real, ch) => { const [x, y] = P(real, 0.03, 0.03); mancha(g, x, y, ch * 0.1); } },
    { n: 'flash abajo en mesa clara', bg: 'blanco', fill: 0.68, deg: 1, encima: (g, real, ch) => { const [x, y] = P(real, 0.6, 0.985); mancha(g, x, y, ch * 0.09); } },
    { n: 'raya de luz en el canto de arriba', bg: 'negro', fill: 0.7, deg: -2, encima: (g, real, ch) => { franja(g, P(real, 0.08, 0.012), P(real, 0.85, 0.012), ch * 0.008, 0.85); } },
    { n: 'raya de luz en el canto izquierdo', bg: 'madera', fill: 0.68, deg: 3, encima: (g, real, ch) => { franja(g, P(real, 0.01, 0.15), P(real, 0.01, 0.9), ch * 0.007, 0.8); } },
    { n: 'franja que cruza', bg: 'piel', fill: 0.66, deg: -4, encima: (g, real, ch) => { franja(g, P(real, -0.2, 0.55), P(real, 0.55, 1.2), ch * 0.035, 0.7); } },
    { n: 'reflejo de ventana', bg: 'jeans', fill: 0.66, deg: 2, encima: (g, real) => { g.fillStyle = 'rgba(255,255,255,.38)'; poly(g, [P(real, 0.45, -0.05), P(real, 1.08, -0.05), P(real, 1.08, 0.42), P(real, 0.45, 0.42)]); g.fill(); } },
    { n: 'luz en la mesa pegada al borde', bg: 'madera', fill: 0.66, deg: -2, bajo: (g, real, ch) => { const [x, y] = P(real, 1.06, 0.6); mancha(g, x, y, ch * 0.16, 1); } },
    { n: 'mica con brillo en el borde', bg: 'gris', fill: 0.66, deg: 3, funda: true, encima: (g, real, ch) => { franja(g, P(real, 0.7, -0.05), P(real, 1.05, 0.35), ch * 0.03, 0.75); } },
    { n: 'mica con flash', bg: 'negro', fill: 0.66, deg: -3, funda: true, encima: (g, real, ch) => { const [x, y] = P(real, 0.1, 0.92); mancha(g, x, y, ch * 0.12); } },
  ];

  window.__prepL = async () => {
    window.__CL = [];
    const frentes = [
      ['amarilla', 'swsh/swsh1/138', ['#f2cf3a', '#e3bd2a'], 0],
      ['plateada', 'sv/sv03.5/199', ['#b0b2b6', '#96989c'], 0],
      ['azul', 'sm/sm115/60', ['#25304a', '#1b2438'], 0],
      ['dorada brillos', 'me/30th/149', ['#c9a640', '#8a7330'], 12000],
    ];
    for (const [nom, p, bo, br] of frentes) for (const [lr, tb] of [[50, 50], [58, 45]]) {
      const k = await __cartaFrente(p, lr, tb, bo, br);
      __CL.push({ nombre: `frente ${nom} ${lr}/${tb}`, lado: 'front', ...k });
    }
    for (const [lr, tb] of [[50, 50], [60, 44]]) { const k = await __cartaDorso(lr, tb); __CL.push({ nombre: `dorso ${lr}/${tb}`, lado: 'back', ...k }); }
    return __CL.length + ' cartas × ' + __ESCL.length + ' escenas';
  };

  const Pc = f => ({ lr: f.iL / (f.iL + f.iR) * 100, tb: f.iT / (f.iT + f.iB) * 100 });
  // filtro: { carta, esc, soloMal, conOficial (como si la carta ya estuviera reconocida) }
  window.__runL = async (filtro = {}) => {
    const filas = [], t = { n: 0, recMal: 0, noEnc: 0, muestra: 0, mal05: 0, mal1: 0, conMarca: 0, marcas: 0, notaBaja: 0, porEsc: {} };
    for (const k of __CL) {
      if (filtro.carta && !k.nombre.includes(filtro.carta)) continue;
      for (const e of __ESCL) {
        if (filtro.esc && !e.n.includes(filtro.esc)) continue;
        const ph = await __fotoT(k.im, { ...e, seed: 9 + k.nombre.length * 5 + e.n.length * 3 });
        const r = __dbgApp.procesarFoto(ph.data, ph.w, ph.h, k.lado, filtro.conOficial && k.lado === 'front' ? k.oficial : null);
        t.n++;
        const pe = t.porEsc[e.n] = t.porEsc[e.n] || { n: 0, mal: 0 };
        pe.n++;
        if (!r) { t.noEnc++; pe.mal++; filas.push(`❌ ${k.nombre} · ${e.n}: NO LA ENCONTRÓ`); continue; }
        const ee = __errEsq(r.pts, ph.real), recOk = ee <= 0.4;
        if (!recOk) t.recMal++;
        const L = r.lado, f = Pc(L.frame), err = Math.max(Math.abs(f.lr - k.truth.lr), Math.abs(f.tb - k.truth.tb));
        const muestra = !L.incoherente && L.frameAuto;
        if (muestra) { t.muestra++; if (err > 0.5) t.mal05++; if (err > 1) t.mal1++; }
        const marcas = (L.marks || []).filter(m => !/Centrado|Aviso/.test(m.tipo || ''));
        if (marcas.length) { t.conMarca++; t.marcas += marcas.length; }
        const ap = approxScore({ front: L }), pa = ap.partes || {};
        const baja = ['esquinas', 'bordes', 'superficie'].filter(x => pa[x] != null && pa[x] < 9.5);
        if (baja.length) t.notaBaja++;
        const malo = !recOk || (muestra && err > 0.5) || marcas.length || baja.length;
        if (malo) pe.mal++;
        if (!filtro.soloMal || malo)
          filas.push(`${malo ? '❌' : '✅'} ${k.nombre} · ${e.n}: recorte ${ee.toFixed(2)}%${recOk ? '' : ' MAL'} · ${muestra ? `centrado ${f.lr.toFixed(1)}/${f.tb.toFixed(1)} (real ${k.truth.lr.toFixed(1)}/${k.truth.tb.toFixed(1)}, err ${err.toFixed(2)})` : 'sin medir' + (L.motivoSinMedir ? '(' + L.motivoSinMedir + ')' : '')}${marcas.length ? ` · MARCAS ${marcas.length}: ${marcas.map(m => (m.tipo || '') + ' ' + (m.donde || '') + ' ' + (m.detalle || '')).join('; ')}` : ''}${baja.length ? ' · NOTA BAJA ' + baja.map(x => x + ' ' + pa[x].toFixed(1)).join(', ') : ''} [${r.how}]`);
      }
    }
    const esc = Object.entries(t.porEsc).map(([n, v]) => `${n} ${v.n - v.mal}/${v.n}`).join(' · ');
    return `fotos ${t.n} · recorte MAL ${t.recMal} · no encontró ${t.noEnc} · muestra centrado ${t.muestra} · err>0,5: ${t.mal05} · err>1: ${t.mal1} · con marcas inventadas ${t.conMarca} (${t.marcas}) · nota de esquinas/bordes/superficie baja ${t.notaBaja}\nbien por escena: ${esc}\n` + filas.join('\n');
  };
})();
