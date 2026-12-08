// Banco de SUPERFICIES DIFÍCILES (solo desarrollo): la carta sobre algo, debajo de algo, junto al borde de la
// mesa, sobre otra carta, en una carpeta… Lo que importa: que el recorte sea SOLO la carta (sin un pedazo de
// mesa), y que si la app muestra un centrado, sea el real.
// Cargar en movil.html servido en local (necesita banco_total.js y banco_preciso.js):
//   await import('/pruebas/banco_total.js?'+Date.now()); await import('/pruebas/banco_preciso.js?'+Date.now());
//   await import('/pruebas/banco_dificil.js?'+Date.now()); await __prepD(); console.log(await __runD())
(() => {
  const poly = (g, q) => { g.beginPath(); q.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
  // rectángulo girado como la carta, más grande o corrido: u,v en fracciones del ancho/alto de la carta
  const rectCarta = (real, u0, v0, u1, v1) => {
    const [a, b, , d] = real, ex = [(b[0] - a[0]), (b[1] - a[1])], ey = [(d[0] - a[0]), (d[1] - a[1])];
    const P = (u, v) => [a[0] + ex[0] * u + ey[0] * v, a[1] + ex[1] * u + ey[1] * v];
    return [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)];
  };
  let otraIm = null;
  const otra = async () => {
    if (otraIm) return otraIm;
    const im = new Image(); im.crossOrigin = 'anonymous'; im.src = 'https://assets.tcgdex.net/en/sv/sv01/198/high.png'; await im.decode(); return (otraIm = im);
  };
  const dibujaCarta = (g, im, q) => {
    // dibuja una imagen de carta sobre el cuadrilátero q (aprox. afín, suficiente para lo de alrededor)
    const [a, b, , d] = q, w = im.naturalWidth || im.width, h = im.naturalHeight || im.height;
    g.save(); poly(g, q); g.clip();
    g.setTransform((b[0] - a[0]) / w, (b[1] - a[1]) / w, (d[0] - a[0]) / h, (d[1] - a[1]) / h, a[0], a[1]);
    g.drawImage(im, 0, 0); g.restore();
  };

  window.__ESCD = [
    // la carta junto al BORDE DE LA MESA: el canto de la mesa corre paralelo a 2–5 % de un lado de la carta
    { n: 'borde de mesa abajo', bg: 'madera', fill: 0.7, deg: 2, dy: -0.04, bajo: (g, real) => { const q = rectCarta(real, -3, 1.035, 4, 5); g.fillStyle = '#1d1a1a'; poly(g, q); g.fill(); } },
    { n: 'borde de mesa al lado', bg: 'blanco', fill: 0.68, deg: -3, bajo: (g, real) => { const q = rectCarta(real, 1.05, -3, 5, 4); g.fillStyle = '#3a3e46'; poly(g, q); g.fill(); } },
    { n: 'mesa de dos colores', bg: 'gris', fill: 0.66, deg: 4, bajo: (g, real) => { const q = rectCarta(real, -3, -3, 0.6, 4); g.fillStyle = 'rgba(240,235,225,.9)'; poly(g, q); g.fill(); } },
    // SOBRE algo
    { n: 'sobre otra carta', bg: 'madera', fill: 0.62, deg: 3, otra: true, canto: true, bajo: (g, real, ch, cw, rnd, k) => { if (k.otraIm) dibujaCarta(g, k.otraIm, rectCarta(real, 0.18, 0.12, 1.18, 1.12)); } },
    { n: 'sobre otra carta pegada', bg: 'negro', fill: 0.62, deg: -2, otra: true, canto: true, bajo: (g, real, ch, cw, rnd, k) => { if (k.otraIm) dibujaCarta(g, k.otraIm, rectCarta(real, 0.04, 0.03, 1.04, 1.03)); } },
    { n: 'sobre un libro', bg: 'madera', fill: 0.6, deg: 5, bajo: (g, real) => { const q = rectCarta(real, -0.25, -0.2, 1.06, 1.25); g.fillStyle = '#7b1f2a'; poly(g, q); g.fill(); g.strokeStyle = '#e8d9b0'; g.lineWidth = 6; poly(g, rectCarta(real, -0.2, -0.15, 1.01, 1.2)); g.stroke(); } },
    { n: 'mantel a cuadros', bg: (g, W, H) => { for (let y = 0; y < H; y += 60) for (let x = 0; x < W; x += 60) { g.fillStyle = ((x + y) / 60) % 2 ? '#c62828' : '#f4f4f4'; g.fillRect(x, y, 60, 60); } }, fill: 0.64, deg: 7 },
    { n: 'mármol con vetas', bg: (g, W, H, rnd) => { g.fillStyle = '#ecebe8'; g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(70,70,80,.55)'; for (let i = 0; i < 26; i++) { g.lineWidth = 1 + rnd() * 4; g.beginPath(); let x = rnd() * W, y = 0; g.moveTo(x, y); while (y < H) { x += (rnd() - 0.5) * 120; y += 60 + rnd() * 80; g.lineTo(x, y); } g.stroke(); } }, fill: 0.64, deg: -5 },
    { n: 'carpeta (bolsillo)', bg: 'negro', fill: 0.6, deg: 1, bajo: (g, real) => { g.strokeStyle = 'rgba(220,225,235,.55)'; g.lineWidth = 4; for (const [u0, v0] of [[-0.06, -0.05], [-1.16, -0.05], [1.04, -0.05], [-0.06, -1.15], [-0.06, 1.05]]) { poly(g, rectCarta(real, u0, v0, u0 + 1.12, v0 + 1.1)); g.stroke(); } } },
    { n: 'cartas alrededor', bg: 'madera', fill: 0.5, deg: 2, otra: true, canto: true, bajo: (g, real, ch, cw, rnd, k) => { if (!k.otraIm) return; for (const [u, v] of [[-1.08, 0], [1.08, 0.02], [0.03, -1.06], [0.01, 1.07]]) dibujaCarta(g, k.otraIm, rectCarta(real, u, v, u + 1, v + 1)); } },
    // DEBAJO de algo
    { n: 'en toploader', bg: 'madera', fill: 0.6, deg: -2, encima: (g, real) => { const q = rectCarta(real, -0.07, -0.13, 1.07, 1.05); g.fillStyle = 'rgba(235,240,248,.10)'; poly(g, q); g.fill(); g.strokeStyle = 'rgba(245,248,255,.75)'; g.lineWidth = 7; poly(g, q); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 3; poly(g, rectCarta(real, -0.045, -0.1, 1.045, 1.025)); g.stroke(); } },
    { n: 'toploader sobre negro', bg: 'negro', fill: 0.6, deg: 3, encima: (g, real) => { const q = rectCarta(real, -0.06, -0.12, 1.06, 1.04); g.fillStyle = 'rgba(235,240,248,.08)'; poly(g, q); g.fill(); g.strokeStyle = 'rgba(245,248,255,.8)'; g.lineWidth = 8; poly(g, q); g.stroke(); } },
    { n: 'bajo vidrio con reflejo', bg: 'madera', fill: 0.62, deg: 0, reflejo: 0.3, encima: (g, real) => { g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 3; poly(g, rectCarta(real, -0.4, -0.3, 1.4, 1.3)); g.stroke(); } },
    { n: 'en funda + borde de mesa', bg: 'piel', fill: 0.62, deg: -4, funda: true, bajo: (g, real) => { const q = rectCarta(real, -3, 1.06, 4, 5); g.fillStyle = '#2a2220'; poly(g, q); g.fill(); } },
  ];

  window.__prepD = async (o = {}) => {
    window.__CD = [];
    for (const [nombre, p, bo, br, lr, tb] of (o.cartas || [
      ['amarilla 56/48', 'swsh/swsh1/138', ['#f2cf3a', '#e3bd2a'], 0, 56, 48],
      ['plateada 50/53', 'sv/sv03.5/199', ['#b0b2b6', '#96989c'], 0, 50, 53],
      ['azul 60/50', 'sm/sm115/60', ['#25304a', '#1b2438'], 0, 60, 50],
    ])) window.__CD.push({ nombre, lado: 'front', ...(await __cartaFrente(p, lr, tb, bo, br)) });
    if (o.dorso !== false) for (const [lr, tb] of [[52, 55], [65, 45]]) window.__CD.push({ nombre: `dorso ${lr}/${tb}`, lado: 'back', ...(await __cartaDorso(lr, tb)) });
    await otra();
    return __CD.length + ' cartas × ' + __ESCD.length + ' escenas';
  };

  const P = f => ({ lr: f.iL / (f.iL + f.iR) * 100, tb: f.iT / (f.iT + f.iB) * 100 });
  window.__runD = async (filtro = {}) => {
    const filas = [], tot = { n: 0, recorteOk: 0, recorteMal: 0, noEncontro: 0, muestra: 0, mal05: 0, mal1: 0, esq: [] };
    for (const k of __CD) {
      if (filtro.carta && !k.nombre.includes(filtro.carta)) continue;
      for (const e of __ESCD) {
        if (filtro.esc && !e.n.includes(filtro.esc)) continue;
        const ph = await __fotoT(k.im, { ...e, seed: 3 + k.nombre.length * 7 + e.n.length * 5, otraIm: otraIm });
        const r = __dbgApp.medir(ph.data, ph.w, ph.h, k.lado);
        tot.n++;
        if (!r || !r.pts) { tot.noEncontro++; filas.push(`· ${k.nombre} · ${e.n}: NO LA ENCONTRÓ`); continue; }
        const ee = __errEsq(r.pts, ph.real); tot.esq.push(ee);
        const recorte = ee <= 0.4;
        if (recorte) tot.recorteOk++; else tot.recorteMal++;
        let txt = '';
        if (r.auto) {
          const f = P(r.auto.frame), err = Math.max(Math.abs(f.lr - k.truth.lr), Math.abs(f.tb - k.truth.tb));
          const muestra = !r.auto.incoherente && !!r.auto.fino;
          if (muestra) { tot.muestra++; if (err > 0.5) tot.mal05++; if (err > 1) tot.mal1++; }
          txt = `real ${k.truth.lr.toFixed(1)}/${k.truth.tb.toFixed(1)} app ${f.lr.toFixed(1)}/${f.tb.toFixed(1)} (err ${err.toFixed(2)})${muestra ? '' : ' SIN-MEDIR'}`;
          if (!filtro.soloMal || !recorte || (muestra && err > 0.5)) filas.push(`${!recorte ? '✂️' : muestra && err > 1 ? '❌' : muestra && err > 0.5 ? '⚠️' : muestra ? '✅' : '·'} ${k.nombre} · ${e.n}: recorte ${ee.toFixed(2)}% · ${txt} [${r.how}]`);
        }
      }
    }
    return `fotos ${tot.n} · recorte bien ${tot.recorteOk} · recorte MAL ${tot.recorteMal} · no encontró ${tot.noEncontro} · muestra centrado ${tot.muestra} · err>0,5: ${tot.mal05} · err>1: ${tot.mal1}\n` + filas.join('\n');
  };
  // ver un caso: rojo = carta verdadera, verde = lo que encontró, celeste = recorte final
  window.__verD = async (ci, ei) => {
    const k = __CD[ci], e = __ESCD[ei];
    const ph = await __fotoT(k.im, { ...e, seed: 3 + k.nombre.length * 7 + e.n.length * 5, otraIm });
    const r = __dbgApp.medir(ph.data, ph.w, ph.h, k.lado);
    const c = ph.canvas.getContext('2d');
    const pl = (q, col, w) => { if (!q) return; c.lineWidth = w; c.strokeStyle = col; c.beginPath(); q.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.stroke(); };
    pl(ph.real, 'red', 5); if (r) { pl(r.quad0, 'lime', 3); pl(r.pts, 'cyan', 2); }
    let im = document.getElementById('__v'); if (!im) { im = document.createElement('img'); im.id = '__v'; document.body.appendChild(im); }
    im.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;height:100vh;background:#000';
    im.src = ph.canvas.toDataURL('image/jpeg', 0.8);
    return r && { how: r.how, esq: __errEsq(r.pts, ph.real) };
  };
})();
