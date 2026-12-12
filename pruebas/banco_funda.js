// Banco FUNDA (v55, solo desarrollo): lo que Diego vio fallar el 12/12 con fotos reales del iPhone.
//  1) la carta dentro de una mica (penny sleeve) o toploader, FRENTE y DORSO, con la carta corrida dentro del
//     plástico (como cae al dejarla en la mesa), filo del plástico que se ve a tramos, velo parejo, reflejo
//     ancho, luz baja (el borde azul del dorso se ve casi negro). La app tiene que tomar la CARTA, nunca la mica.
//  2) "solo agarra el centro": el borde de la carta se parece a la mesa (amarilla sobre madera clara, dorada
//     sobre beige, plateada sobre gris, azul oscura sobre negro): la app tiene que tomar la carta entera.
// Se mide el recorte (≤ 0,4 % del alto = bien) y, si muestra centrado, el error (≤ 0,5).
// Cargar (necesita banco_total.js y banco_preciso.js):
//   await import('/pruebas/banco_total.js?'+Date.now()); await import('/pruebas/banco_preciso.js?'+Date.now());
//   await import('/pruebas/banco_funda.js?'+Date.now()); await __prepF(); console.log(await __runF())
(() => {
  const rndF = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const P = (real, u, v) => {
    const [a, b, c, d] = real;
    const top = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], bot = [d[0] + (c[0] - d[0]) * u, d[1] + (c[1] - d[1]) * u];
    return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
  };
  const poly = (g, q) => { g.beginPath(); q.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
  // filo del plástico dibujado a tramos: en una foto real brilla en unos lados y desaparece en otros
  const filoTramos = (g, q, rnd, aMax, gr, col, aMin = 0) => {
    for (let i = 0; i < 4; i++) {
      const a = q[i], b = q[(i + 1) % 4], n = 24;
      let al = aMin + rnd() * (aMax - aMin);
      for (let k = 0; k < n; k++) {
        al = Math.max(aMin, Math.min(aMax, al + (rnd() - 0.5) * aMax * 0.5));
        const p0 = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], p1 = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n];
        g.strokeStyle = `rgba(${col},${al.toFixed(3)})`; g.lineWidth = gr; g.beginPath(); g.moveTo(...p0); g.lineTo(...p1); g.stroke();
      }
    }
  };
  // MICA: m = [izq, arriba, der, abajo] sobrante en fracción del ancho/alto de la carta (la carta corrida dentro)
  // o: aMax (filo más brillante), aMin, gr (grosor), velo (alfa del velo), sello (franja soldada en 3 lados),
  // reflejo [u0,v0,u1,v1,ancho,alfa], doble (toploader: segundo filo hacia adentro)
  const funda = (m, o = {}) => (g, real, ch, cw, rnd) => {
    const [l, t, r, b] = m, col = o.col || '235,240,250';
    const q = [P(real, -l, -t), P(real, 1 + r, -t), P(real, 1 + r, 1 + b), P(real, -l, 1 + b)];
    g.save();
    poly(g, q); g.fillStyle = `rgba(${o.veloCol || '225,232,245'},${o.velo ?? 0.08})`; g.fill();
    if (o.sello) {   // franja soldada (2 % del ancho) en izq, der y abajo: plástico doble, un poco más claro
      const s = o.sello;
      for (const [u0, v0, u1, v1] of [[-l, -t, -l + s, 1 + b], [1 + r - s, -t, 1 + r, 1 + b], [-l, 1 + b - s * 0.7, 1 + r, 1 + b]]) {
        poly(g, [P(real, u0, v0), P(real, u1, v0), P(real, u1, v1), P(real, u0, v1)]); g.fillStyle = `rgba(${o.veloCol || '225,232,245'},${(o.velo ?? 0.08) * 0.9})`; g.fill();
      }
    }
    filoTramos(g, q, rnd, o.aMax ?? 0.7, o.gr || 3, col, o.aMin ?? 0);
    if (o.doble) { const k = o.doble; filoTramos(g, [P(real, -l + k, -t + k * 0.7), P(real, 1 + r - k, -t + k * 0.7), P(real, 1 + r - k, 1 + b - k * 0.7), P(real, -l + k, 1 + b - k * 0.7)], rnd, (o.aMax ?? 0.7) * 0.7, Math.max(2, (o.gr || 3) * 0.6), col); }
    if (o.reflejo) {
      const [u0, v0, u1, v1, w, al] = o.reflejo, p0 = P(real, u0, v0), p1 = P(real, u1, v1);
      const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L, ww = w * ch;
      const lg = g.createLinearGradient(p0[0] - nx * ww, p0[1] - ny * ww, p0[0] + nx * ww, p0[1] + ny * ww);
      lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, `rgba(255,255,255,${al})`); lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.save(); poly(g, q); g.clip(); g.fillStyle = lg; poly(g, [[p0[0] - nx * ww, p0[1] - ny * ww], [p1[0] - nx * ww, p1[1] - ny * ww], [p1[0] + nx * ww, p1[1] + ny * ww], [p0[0] + nx * ww, p0[1] + ny * ww]]); g.fill(); g.restore();
    }
    g.restore();
  };
  // fondos "parecidos al borde" (para el caso de tomar solo el centro)
  const liso = (c1, c2, grano = 0) => (g, W, H, rnd) => {
    const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, c1); gr.addColorStop(1, c2); g.fillStyle = gr; g.fillRect(0, 0, W, H);
    for (let i = 0; i < grano; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.08})`; g.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 3, 2 + rnd() * 3); }
  };
  const maderaClara = (g, W, H, rnd) => { g.fillStyle = '#d2a868'; g.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 3) { g.fillStyle = `rgba(110,70,30,${0.03 + rnd() * 0.1})`; g.fillRect(0, y, W, 2 + rnd() * 2); } };

  window.__ESCF = [
    { n: 'negro sin funda (control)', bg: 'negro', fill: 0.66, deg: 1 },
    // penny sleeve, carta corrida a una esquina (como la foto de Diego: abajo a la derecha)
    { n: 'mica corrida abajo-der, negro', bg: 'negro', fill: 0.64, deg: 1, encima: funda([0.06, 0.07, 0.013, 0.013], { aMax: 0.55, gr: 3, velo: 0.07, sello: 0.02 }) },
    { n: 'mica corrida arriba-izq, negro', bg: 'negro', fill: 0.64, deg: -2, encima: funda([0.013, 0.013, 0.055, 0.06], { aMax: 0.5, gr: 3, velo: 0.06, sello: 0.02 }) },
    { n: 'mica filo casi invisible', bg: 'negro', fill: 0.64, deg: 2, encima: funda([0.04, 0.06, 0.02, 0.013], { aMax: 0.18, gr: 2, velo: 0.1 }) },
    { n: 'mica velo fuerte', bg: 'negro', fill: 0.64, deg: -1, encima: funda([0.035, 0.06, 0.025, 0.013], { aMax: 0.4, gr: 3, velo: 0.2, sello: 0.02 }) },
    { n: 'mica luz baja', bg: 'negro', fill: 0.64, deg: 3, oscuro: 0.6, encima: funda([0.05, 0.065, 0.013, 0.013], { aMax: 0.5, gr: 3, velo: 0.08, sello: 0.02 }) },
    { n: 'mica reflejo ancho', bg: 'negro', fill: 0.64, deg: -3, encima: funda([0.03, 0.05, 0.03, 0.015], { aMax: 0.6, gr: 3, velo: 0.06, reflejo: [-0.1, 0.2, 1.1, 0.75, 0.12, 0.35] }) },
    { n: 'mica sobre madera', bg: 'madera', fill: 0.62, deg: 2, encima: funda([0.05, 0.06, 0.013, 0.013], { aMax: 0.6, gr: 3, velo: 0.1, sello: 0.02 }) },
    { n: 'mica sobre gris', bg: 'gris', fill: 0.62, deg: -2, encima: funda([0.02, 0.07, 0.04, 0.013], { aMax: 0.6, gr: 3, velo: 0.08 }) },
    { n: 'mica sobre blanco', bg: 'blanco', fill: 0.62, deg: 1, encima: funda([0.045, 0.05, 0.013, 0.013], { aMax: 0.5, gr: 3, col: '140,148,160', velo: 0.04, veloCol: '190,195,205' }) },
    { n: 'mica sobre jeans', bg: 'jeans', fill: 0.62, deg: 4, encima: funda([0.03, 0.06, 0.03, 0.013], { aMax: 0.6, gr: 3, velo: 0.08, sello: 0.02 }) },
    { n: 'mica perspectiva', bg: 'negro', fill: 0.6, deg: -5, persp: 0.03, encima: funda([0.05, 0.06, 0.013, 0.013], { aMax: 0.55, gr: 3, velo: 0.07 }) },
    { n: 'mica muy cerca', bg: 'negro', fill: 0.8, deg: 1, encima: funda([0.05, 0.06, 0.013, 0.013], { aMax: 0.55, gr: 3, velo: 0.07, sello: 0.02 }) },
    // toploader (plástico grueso y más grande)
    { n: 'toploader carta abajo', bg: 'negro', fill: 0.56, deg: 2, encima: funda([0.09, 0.14, 0.09, 0.013], { aMax: 0.75, gr: 5, doble: 0.025, velo: 0.1 }) },
    { n: 'toploader carta corrida', bg: 'madera', fill: 0.56, deg: -3, encima: funda([0.15, 0.12, 0.03, 0.03], { aMax: 0.7, gr: 5, doble: 0.025, velo: 0.1 }) },
    { n: 'toploader luz baja', bg: 'negro', fill: 0.56, deg: 1, oscuro: 0.65, encima: funda([0.1, 0.1, 0.08, 0.04], { aMax: 0.6, gr: 5, doble: 0.025, velo: 0.12, reflejo: [0.2, -0.1, 0.8, 1.1, 0.1, 0.3] }) },
    // solo el centro: borde parecido a la mesa
    { n: 'mesa parecida al borde', bg: 'parecido', fill: 0.66, deg: 2 },
    { n: 'mesa parecida + mica', bg: 'parecido', fill: 0.64, deg: -2, encima: funda([0.05, 0.06, 0.013, 0.013], { aMax: 0.5, gr: 3, velo: 0.07 }) },
  ];
  // la mesa "parecida" a cada carta
  const PARECIDO = { amarilla: maderaClara, dorada: liso('#b89a52', '#8d7740', 3000), plateada: liso('#9a9ca0', '#7f8185', 3000), azul: liso('#1d2536', '#161c29', 2000), dorso: liso('#0c2f55', '#09223f', 2000) };

  window.__prepF = async (o = {}) => {
    window.__CF = [];
    const fr = o.frentes || [
      ['amarilla 55/48', 'amarilla', 'swsh/swsh1/138', 55, 48, ['#f2cf3a', '#e3bd2a'], 0],
      ['dorada brillos 52/50', 'dorada', 'me/30th/149', 52, 50, ['#c9a640', '#8a7330'], 12000],
      ['plateada 47/55', 'plateada', 'sv/sv03.5/199', 47, 55, ['#b0b2b6', '#96989c'], 0],
      ['azul oscura 58/50', 'azul', 'sm/sm115/60', 58, 50, ['#25304a', '#1b2438'], 0],
    ];
    for (const [n, tipo, p, lr, tb, bo, br] of fr) { const k = await __cartaFrente(p, lr, tb, bo, br); __CF.push({ nombre: 'frente ' + n, tipo, lado: 'front', ...k }); }
    for (const [lr, tb] of (o.dorsos || [[50, 50], [56, 47], [44, 60]])) { const k = await __cartaDorso(lr, tb); __CF.push({ nombre: `dorso ${lr}/${tb}`, tipo: 'dorso', lado: 'back', ...k }); }
    return __CF.length + ' cartas × ' + __ESCF.length + ' escenas';
  };
  const Pf = f => ({ lr: f.iL / (f.iL + f.iR) * 100, tb: f.iT / (f.iT + f.iB) * 100 });
  window.__fotoF = async (k, e) => {
    const bg = e.bg === 'parecido' ? PARECIDO[k.tipo] : e.bg;
    return __fotoT(k.im, { ...e, bg, seed: 7 + k.nombre.length * 13 + e.n.length * 5 });
  };
  // modo: 'sin' (frente antes de reconocer), 'ref' (frente ya reconocido), dorso siempre con su dibujo
  window.__runF = async (f = {}) => {
    const filas = [], t = { n: 0, rec: 0, muestra: 0, mal05: 0, mal1: 0, noEnc: 0, grande: 0, chico: 0 }, porEsc = {}, porCarta = {};
    for (const k of __CF) {
      if (f.carta && !k.nombre.includes(f.carta)) continue;
      const modos = k.lado === 'back' ? ['dorso'] : (f.modos || ['sin', 'ref']);
      for (const e of __ESCF) {
        if (f.esc && !e.n.includes(f.esc)) continue;
        const ph = await __fotoF(k, e);
        for (const modo of modos) {
          const r = __dbgApp.medir(ph.data, ph.w, ph.h, k.lado, modo === 'ref' ? k.oficial : null);
          const clave = e.n; t.n++; window.__progF = t.n; porEsc[clave] = porEsc[clave] || { n: 0, mal: 0 }; porEsc[clave].n++;
          const ck = k.nombre + ' ' + modo; porCarta[ck] = porCarta[ck] || { n: 0, mal: 0 }; porCarta[ck].n++;
          if (!r || !r.pts) { t.noEnc++; porEsc[clave].mal++; porCarta[ck].mal++; filas.push(`✂️ ${k.nombre} [${modo}] · ${e.n}: NO LA ENCONTRÓ`); continue; }
          const ee = __errEsq(r.pts, ph.real), ok = ee <= 0.4;
          const a = Math.abs(quadArea(r.pts)) / Math.abs(quadArea(ph.real));
          if (ok) t.rec++; else { porEsc[clave].mal++; porCarta[ck].mal++; if (a > 1) t.grande++; else t.chico++; }
          let txt = '';
          if (r.auto) {
            const p = Pf(r.auto.frame), err = Math.max(Math.abs(p.lr - k.truth.lr), Math.abs(p.tb - k.truth.tb));
            const muestra = !r.auto.incoherente;
            if (muestra) { t.muestra++; if (err > 0.5) t.mal05++; if (err > 1) t.mal1++; }
            txt = ` · real ${k.truth.lr.toFixed(1)}/${k.truth.tb.toFixed(1)} app ${p.lr.toFixed(1)}/${p.tb.toFixed(1)} err ${err.toFixed(2)}${muestra ? (err > 1 ? ' ❌MOSTRADO' : err > 0.5 ? ' ⚠️' : '') : ' sin-medir'}`;
          }
          if (!f.soloMal || !ok || /❌|⚠️/.test(txt)) filas.push(`${ok ? '✅' : (a > 1 ? '🧴' : '🎯')} ${k.nombre} [${modo}] · ${e.n}: recorte ${ee.toFixed(2)}% área ${(a * 100).toFixed(0)}%${txt} [${r.how}]`);
        }
      }
    }
    const esc = Object.entries(porEsc).filter(([, v]) => v.mal).map(([n, v]) => `${n} ${v.mal}/${v.n}`).join(' · ');
    const car = Object.entries(porCarta).filter(([, v]) => v.mal).map(([n, v]) => `${n} ${v.mal}/${v.n}`).join(' · ');
    window.__resF = t;
    return `fotos ${t.n} · recorte bien ${t.rec} · tomó la mica/más grande 🧴 ${t.grande} · tomó solo el centro/más chico 🎯 ${t.chico} · no encontró ${t.noEnc} · con centrado ${t.muestra} · err>0,5 ${t.mal05} · err>1 ${t.mal1}\nfallos por escena: ${esc}\nfallos por carta: ${car}\n` + filas.join('\n');
  };
  window.__verF = async (ci, ei, modo = 'sin') => {
    const k = __CF[ci], e = __ESCF[ei];
    const ph = await __fotoF(k, e);
    const r = __dbgApp.medir(ph.data, ph.w, ph.h, k.lado, modo === 'ref' ? k.oficial : null);
    const c = ph.canvas.getContext('2d');
    const pl = (q, col, w) => { if (!q) return; c.lineWidth = w; c.strokeStyle = col; c.beginPath(); q.forEach((p, j) => j ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.stroke(); };
    pl(ph.real, 'red', 5); if (r) { pl(r.quad0, 'lime', 3); pl(r.pts, 'cyan', 2); }
    let im = document.getElementById('__v'); if (!im) { im = document.createElement('img'); im.id = '__v'; document.body.appendChild(im); }
    im.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;height:100vh;background:#000'; im.src = ph.canvas.toDataURL('image/jpeg', 0.8);
    im.onclick = () => im.remove();
    return k.nombre + ' · ' + e.n + ' · ' + (r ? r.how + ' err ' + __errEsq(r.pts, ph.real).toFixed(2) : 'nada');
  };
})();
