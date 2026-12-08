// Banco de RECONOCIMIENTO (solo desarrollo): fotos simuladas de cartas conocidas (imagen oficial impresa,
// con otro tono y un leve corrimiento) en varias escenas; se pasa por el camino completo de la app
// (leer el nombre, leer el número, comparar imágenes, calcar) y se mira si dio con la carta EXACTA.
// Cargar: await import('/pruebas/banco_total.js?'+Date.now()); await import('/pruebas/banco_reconocer.js?'+Date.now());
//   await __prepR(); console.log(await __runR())
(() => {
  const rndF = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  // variadas: épocas, full arts, ilustraciones especiales, 30 aniversario, reimpresiones con el mismo dibujo
  const CARTAS = ['base/base1/4', 'ex/ex12/2', 'dp/dp3/4', 'bw/bw1/1', 'xy/xy1/1', 'xy/xy12/11', 'sm/sm1/1', 'sm/sm115/60', 'sm/sm12/12',
    'swsh/swsh1/138', 'swsh/swsh4/25', 'swsh/swsh7/215', 'swsh/swsh12.5/160', 'sv/sv01/001', 'sv/sv03/125', 'sv/sv03.5/199', 'sv/sv03.5/025',
    'sv/sv04.5/232', 'sv/sv06/030', 'sv/sv08/238', 'me/30th/025', 'me/30th/130', 'me/30th/091', 'me/me02.5/044'];
  const cargar = async path => { const im = new Image(); im.crossOrigin = 'anonymous'; im.src = `https://assets.tcgdex.net/en/${path}/high.png`; await im.decode(); return im; };
  window.__ESCR = [
    { n: 'madera girada', bg: 'madera', fill: 0.7, deg: 4 },
    { n: 'gris funda', bg: 'gris', fill: 0.64, funda: true, deg: -3 },
  ];
  window.__prepR = async () => {
    window.__CR = []; let seed = 21; const fallos = [];
    for (const path of CARTAS) {
      let of; try { of = await cargar(path); } catch (e) { fallos.push(path); continue; }
      const r = rndF(seed += 5);
      const c = document.createElement('canvas'); c.width = 630; c.height = 880; const g = c.getContext('2d');
      g.beginPath(); g.roundRect(0, 0, 630, 880, 30); g.clip();
      g.filter = `brightness(${0.94 + r() * 0.12}) saturate(${0.9 + r() * 0.15})`;
      g.drawImage(of, -2 + r() * 4, -2 + r() * 4, 630, 880); g.filter = 'none';
      const im = new Image(); im.src = c.toDataURL(); await im.decode();
      const p = path.split('/'); __CR.push({ id: p[1] + '-' + p[2], path, im });
    }
    return __CR.length + ' cartas' + (fallos.length ? ' (sin imagen: ' + fallos.join(', ') + ')' : '');
  };
  window.__runR = async (f = {}) => {
    const filas = [], t = { n: 0, bien: 0, mal: 0, nada: 0, dudas: 0 };
    for (const k of __CR) {
      if (f.carta && !k.id.includes(f.carta)) continue;
      if (f.ids && !f.ids.includes(k.id)) continue;
      for (const e of __ESCR) {
        if (f.esc && !e.n.includes(f.esc)) continue;
        const ph = await __fotoT(k.im, { ...e, seed: 5 + k.id.length * 3 + e.n.length });
        const t0 = performance.now();
        const r = await __dbgApp.reconocerFoto(ph.data, ph.w, ph.h);
        const ms = Math.round(performance.now() - t0);
        t.n++;
        const id = r.ident && r.ident.id;
        // tcgdex: "swsh12.5-160" o "swsh12.5-GG..." → se compara el id
        const ok = id && id.toLowerCase() === k.id.toLowerCase();
        if (ok) t.bien++; else if (id) t.mal++; else if (r.st === 'dudas') t.dudas++; else t.nada++;
        if (!f.soloMal || !ok) filas.push(`${ok ? '✅' : id ? '❌' : '·'} ${k.id} · ${e.n}: ${id || r.st} (núm. leído ${r.numLeido || '-'}; top ${(r.top || []).join(', ')}) ${ms} ms${r.calco && f.calco ? ' calco ' + JSON.stringify(r.calco) : ''}`);
      }
    }
    return `fotos ${t.n} · bien ${t.bien} · OTRA carta ${t.mal} · con dudas ${t.dudas} · no la encontró ${t.nada}\n` + filas.join('\n');
  };
})();
