// Banco MICA + BRILLO + ESPECIALES (solo desarrollo, v52): lo que Diego vio fallar con fotos reales.
//  1) micas de verdad: penny sleeve (filo brillante, boca abierta arriba), toploader (plástico grueso, filo
//     doble, carta corrida adentro), card saver, mica sobre mesa clara (el filo se ve gris), mica con brillo
//     encima del canto;
//  2) brillo indirecto sobre la carta: un velo blanco que lava medio frente y el canto, una mancha ancha en el
//     borde, la carta entera "lavada" (luz del techo reflejada), brillo en la esquina;
//  3) cartas doradas (30 aniversario, con y sin brillos) y cartas SIN BORDE con marco de línea fina (Mew RGB
//     azul, rojo y verde: dibujo de tramado hasta el canto).
// Se mira lo que vería Diego: que el recorte caiga en el canto de la carta (≤ 0,4 % del alto) y, si muestra un
// centrado, que sea el verdadero (error ≤ 0,5 puntos).
// Cargar (necesita banco_total.js):
//   await import('/pruebas/banco_total.js?'+Date.now()); await import('/pruebas/banco_mica.js?'+Date.now());
//   await __prepM(); console.log(await __runM())
(() => {
  const rndF = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const P = (real, u, v) => {
    const [a, b, c, d] = real;
    const top = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], bot = [d[0] + (c[0] - d[0]) * u, d[1] + (c[1] - d[1]) * u];
    return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
  };
  const poly = (g, q) => { g.beginPath(); q.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
  // rectángulo con esquinas redondeadas en coordenadas de la carta (u,v), radio r en fracción del alto
  const redondo = (g, real, u0, v0, u1, v1, r) => {
    const n = 6, pts = [], ru = r * 88 / 63;
    const esq = [[u1 - ru, v0 + r, -Math.PI / 2, 0], [u1 - ru, v1 - r, 0, Math.PI / 2], [u0 + ru, v1 - r, Math.PI / 2, Math.PI], [u0 + ru, v0 + r, Math.PI, Math.PI * 1.5]];
    for (const [cu, cv, a0, a1] of esq) for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push(P(real, cu + Math.cos(a) * ru, cv + Math.sin(a) * r)); }
    poly(g, pts);
  };
  const mancha = (g, x, y, r, a, tinte = '255,255,252') => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, `rgba(${tinte},${a})`); rg.addColorStop(0.4, `rgba(${tinte},${a * 0.8})`); rg.addColorStop(1, `rgba(${tinte},0)`);
    g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
  };
  const franja = (g, p0, p1, w, a) => {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    const lg = g.createLinearGradient(p0[0] - nx * w, p0[1] - ny * w, p0[0] + nx * w, p0[1] + ny * w);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, `rgba(255,255,255,${a})`); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg; poly(g, [[p0[0] - nx * w, p0[1] - ny * w], [p1[0] - nx * w, p1[1] - ny * w], [p1[0] + nx * w, p1[1] + ny * w], [p0[0] + nx * w, p0[1] + ny * w]]); g.fill();
  };
  // MICA: plástico más grande que la carta. m = [izq, arriba, der, abajo] en fracción del ANCHO/ALTO de la
  // carta; filo de color `filo` (brillante sobre mesa oscura, grisáceo sobre mesa clara), grosor `gr` px,
  // `doble`: el toploader tiene dos filos (cara de arriba y de abajo del plástico), `r` esquinas redondeadas.
  const mica = (m, o = {}) => (g, real) => {
    const [l, t, rr, b] = m, filo = o.filo || '245,248,255', a = o.a ?? 0.85, gr = o.gr || 4;
    g.save();
    if (o.r) redondo(g, real, -l, -t, 1 + rr, 1 + b, o.r); else poly(g, [P(real, -l, -t), P(real, 1 + rr, -t), P(real, 1 + rr, 1 + b), P(real, -l, 1 + b)]);
    g.fillStyle = `rgba(${o.velo || '235,240,250'},${o.fill ?? 0.1})`; g.fill();
    g.strokeStyle = `rgba(${filo},${a})`; g.lineWidth = gr; g.stroke();
    if (o.doble) {
      const k = o.doble;
      if (o.r) redondo(g, real, -l + k, -t + k * 0.7, 1 + rr - k, 1 + b - k * 0.7, o.r * 0.8); else poly(g, [P(real, -l + k, -t + k * 0.7), P(real, 1 + rr - k, -t + k * 0.7), P(real, 1 + rr - k, 1 + b - k * 0.7), P(real, -l + k, 1 + b - k * 0.7)]);
      g.strokeStyle = `rgba(${filo},${a * 0.7})`; g.lineWidth = Math.max(2, gr * 0.6); g.stroke();
    }
    // reflejo largo del plástico a lo largo de un lado
    if (o.reflejoLado) { const [u0, v0, u1, v1, w, al] = o.reflejoLado; franja(g, P(real, u0, v0), P(real, u1, v1), w, al); }
    g.restore();
  };
  // BRILLO indirecto (luz de la lámpara o la ventana reflejada en la carta)
  const velo = (desde, hasta, a, lado = 'izq') => (g, real, ch) => {
    // velo blanco que entra por un lado y se desvanece hacia adentro, y se sale de la carta (la mesa también brilla)
    const p0 = lado === 'izq' ? P(real, desde, 0.5) : lado === 'der' ? P(real, 1 - desde, 0.5) : lado === 'arr' ? P(real, 0.5, desde) : P(real, 0.5, 1 - desde);
    const p1 = lado === 'izq' ? P(real, hasta, 0.5) : lado === 'der' ? P(real, 1 - hasta, 0.5) : lado === 'arr' ? P(real, 0.5, hasta) : P(real, 0.5, 1 - hasta);
    const lg = g.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
    lg.addColorStop(0, `rgba(255,255,253,${a})`); lg.addColorStop(0.55, `rgba(255,255,253,${a * 0.6})`); lg.addColorStop(1, 'rgba(255,255,253,0)');
    // la carta (brillante) refleja casi todo; la mesa (mate) bastante menos
    g.save(); g.globalAlpha = 0.35; g.fillStyle = lg; poly(g, [P(real, -0.15, -0.1), P(real, 1.15, -0.1), P(real, 1.15, 1.1), P(real, -0.15, 1.1)]); g.fill(); g.restore();
    g.save(); poly(g, real); g.clip(); g.globalAlpha = 0.85; g.fillStyle = lg; g.fillRect(-1e4, -1e4, 2e4, 2e4); g.restore();
  };
  const lavada = a => (g, real) => { g.fillStyle = `rgba(250,250,248,${a})`; poly(g, real); g.fill(); };

  window.__ESCM = [
    { n: 'negro sin nada (control)', bg: 'negro', fill: 0.7, deg: 1 },
    // micas
    { n: 'penny sleeve', bg: 'negro', fill: 0.66, deg: 2, encima: mica([0.035, 0.07, 0.035, 0.025], { a: 0.9, gr: 4 }) },
    { n: 'penny sleeve madera', bg: 'madera', fill: 0.64, deg: -3, encima: mica([0.03, 0.08, 0.04, 0.02], { a: 0.8, gr: 5, reflejoLado: [1.03, 0, 1.03, 1, 6, 0.6] }) },
    { n: 'penny sleeve pegada', bg: 'gris', fill: 0.66, deg: 4, encima: mica([0.012, 0.06, 0.012, 0.01], { a: 0.95, gr: 4 }) },
    { n: 'toploader', bg: 'negro', fill: 0.58, deg: -2, encima: mica([0.1, 0.075, 0.1, 0.075], { a: 0.85, gr: 6, doble: 0.025, r: 0.025, fill: 0.12 }) },
    { n: 'toploader carta corrida', bg: 'madera', fill: 0.56, deg: 3, encima: mica([0.16, 0.12, 0.05, 0.03], { a: 0.8, gr: 6, doble: 0.025, r: 0.025, fill: 0.12 }) },
    { n: 'toploader en mesa blanca', bg: 'blanco', fill: 0.56, deg: -4, encima: mica([0.1, 0.075, 0.1, 0.075], { filo: '120,128,140', a: 0.8, gr: 6, doble: 0.025, r: 0.025, fill: 0.05, velo: '200,205,215' }) },
    { n: 'toploader con brillo', bg: 'jeans', fill: 0.58, deg: 2, encima: mica([0.1, 0.075, 0.1, 0.075], { a: 0.85, gr: 6, doble: 0.025, r: 0.025, fill: 0.12, reflejoLado: [-0.08, 0.1, 0.4, 1.05, 30, 0.45] }) },
    { n: 'card saver', bg: 'gris', fill: 0.6, deg: -1, encima: mica([0.06, 0.1, 0.06, 0.03], { a: 0.75, gr: 5, fill: 0.14 }) },
    { n: 'mica brillo sobre el canto', bg: 'negro', fill: 0.64, deg: 3, encima: (g, real, ch) => { mica([0.03, 0.07, 0.03, 0.02], { a: 0.85, gr: 4 })(g, real); franja(g, P(real, 1.0, -0.05), P(real, 1.0, 0.7), ch * 0.025, 0.8); } },
    // brillo indirecto
    { n: 'velo por la izquierda', bg: 'negro', fill: 0.68, deg: 2, encima: velo(-0.05, 0.45, 0.7, 'izq') },
    { n: 'velo por arriba', bg: 'madera', fill: 0.66, deg: -2, encima: velo(-0.04, 0.35, 0.75, 'arr') },
    { n: 'velo fuerte derecha', bg: 'gris', fill: 0.66, deg: 3, encima: velo(-0.03, 0.4, 0.88, 'der') },
    { n: 'mancha ancha en el borde', bg: 'negro', fill: 0.68, deg: -3, encima: (g, real, ch) => { const [x, y] = P(real, 0.0, 0.55); mancha(g, x, y, ch * 0.22, 0.85); } },
    { n: 'carta lavada', bg: 'negro', fill: 0.68, deg: 1, encima: lavada(0.4) },
    { n: 'lavada + mica', bg: 'madera', fill: 0.62, deg: -2, encima: (g, real, ch) => { lavada(0.3)(g, real); mica([0.035, 0.07, 0.035, 0.025], { a: 0.85, gr: 4 })(g, real); } },
    { n: 'brillo en la esquina', bg: 'jeans', fill: 0.66, deg: 4, encima: (g, real, ch) => { const [x, y] = P(real, 0.98, 0.02); mancha(g, x, y, ch * 0.14, 0.95); } },
    { n: 'velo + toploader', bg: 'negro', fill: 0.58, deg: 2, encima: (g, real, ch) => { mica([0.1, 0.075, 0.1, 0.075], { a: 0.85, gr: 6, doble: 0.025, r: 0.025, fill: 0.12 })(g, real); velo(-0.12, 0.4, 0.6, 'izq')(g, real, ch); } },
  ];

  // carta SIN BORDE (Mew RGB): el dibujo llega al canto; la referencia es la LÍNEA del marco. Se corre el
  // dibujo dentro del corte (dx, dy en px de 630×880) y lo que queda al descubierto se rellena con el tramado
  // del propio borde (espejo), como saldría de la imprenta.
  const sinBorde = async (src, dx, dy, linea) => {
    const im = new Image(); im.src = src; await im.decode();
    const tmp = document.createElement('canvas'); tmp.width = 630; tmp.height = 880; const t = tmp.getContext('2d');
    t.drawImage(im, 0, 0, 630, 880);
    const sd = t.getImageData(0, 0, 630, 880).data;
    // las esquinas del recorte de la página (negras) se rellenan con el tramado de al lado
    const negro = k => sd[k] + sd[k + 1] + sd[k + 2] < 60;
    for (let y = 0; y < 880; y++) for (let x = 0; x < 630; x++) {
      const k = (y * 630 + x) * 4; if (!negro(k)) continue;
      const xx = x < 315 ? x + 36 : x - 36, yy = y < 440 ? y + 36 : y - 36, k2 = (yy * 630 + xx) * 4;
      sd[k] = sd[k2]; sd[k + 1] = sd[k2 + 1]; sd[k + 2] = sd[k2 + 2];
    }
    // corrimiento: lo que queda al descubierto es el espejo de la franja de afuera (solo tramado, sin la línea)
    const out = document.createElement('canvas'); out.width = 630; out.height = 880; const o = out.getContext('2d');
    const id = o.createImageData(630, 880), d = id.data;
    const espejo = (v, n) => { while (v < 0 || v >= n) v = v < 0 ? -v : 2 * (n - 1) - v; return v; };
    for (let y = 0; y < 880; y++) for (let x = 0; x < 630; x++) {
      const xs = espejo(x - dx, 630), ys = espejo(y - dy, 880), k = (y * 630 + x) * 4, k2 = (ys * 630 + xs) * 4;
      d[k] = sd[k2]; d[k + 1] = sd[k2 + 1]; d[k + 2] = sd[k2 + 2]; d[k + 3] = 255;
    }
    o.putImageData(id, 0, 0);
    const res = new Image(); res.src = out.toDataURL(); await res.decode();
    const L = linea.L + dx, R = linea.R - dx, T = linea.T + dy, B = linea.B - dy;
    return { im: res, truth: { lr: L / (L + R) * 100, tb: T / (T + B) * 100 }, sinBorde: true };
  };

  window.__prepM = async (o = {}) => {
    window.__CM = [];
    // normales y doradas con borde de ancho exacto (L,R,T,B px de 630×880)
    const conBorde = [
      ['amarilla 50/50', 'swsh/swsh1/138', 27, 27, 27, 27, ['#f2cf3a', '#e3bd2a'], 0],
      ['amarilla 58/46', 'swsh/swsh1/138', 31, 23, 24, 29, ['#f2cf3a', '#e3bd2a'], 0],
      ['dorada 50/50', 'me/30th/149', 26, 26, 26, 26, ['#d9b95a', '#9c7f30'], 0],
      ['dorada brillos 56/52', 'me/30th/053', 29, 23, 27, 25, ['#c9a640', '#8a7330'], 14000],
      ['dorada brillos 50/60', 'me/30th/129', 26, 26, 31, 21, ['#e0c060', '#8a7330'], 16000],
      ['plateada 54/50', 'me/30th/025', 28, 24, 26, 26, ['#c4c6ca', '#8e9094'], 0],
    ];
    for (const [n, p, L, R, T, B, bo, br] of (o.conBorde || conBorde)) __CM.push({ nombre: n, ...(await __cartaT(p, L, R, T, B, bo, br, 17)) });
    // Mew RGB: líneas del marco en la imagen oficial (630×880): izq 31, der 21, arriba 22, abajo 24 px
    const linea = { L: 31, R: 21, T: 22, B: 24 };
    for (const k of (o.mew || ['B', 'R', 'G'])) for (const [dx, dy] of [[0, 0], [4, -3], [-3, 5]]) {
      const c = await sinBorde(`/.local_test/rgb/mew_${k}.png`, dx, dy, linea);
      __CM.push({ nombre: `Mew ${k} corrida ${dx},${dy}`, ...c });
    }
    return __CM.length + ' cartas × ' + __ESCM.length + ' escenas';
  };
  const Pf = f => ({ lr: f.iL / (f.iL + f.iR) * 100, tb: f.iT / (f.iT + f.iB) * 100 });
  window.__runM = async (f = {}) => {
    const filas = [], t = { n: 0, rec: 0, muestra: 0, mal05: 0, mal1: 0, noEnc: 0 };
    const porEsc = {};
    for (const k of __CM) {
      if (f.carta && !k.nombre.includes(f.carta)) continue;
      for (const e of __ESCM) {
        if (f.esc && !e.n.includes(f.esc)) continue;
        const ph = await __fotoT(k.im, { ...e, seed: 5 + k.nombre.length * 11 + e.n.length * 3 });
        const r = __dbgApp.medir(ph.data, ph.w, ph.h, 'front', null);
        t.n++; porEsc[e.n] = porEsc[e.n] || { n: 0, mal: 0 }; porEsc[e.n].n++;
        if (!r || !r.pts) { t.noEnc++; porEsc[e.n].mal++; filas.push(`✂️ ${k.nombre} · ${e.n}: NO LA ENCONTRÓ`); continue; }
        const ee = __errEsq(r.pts, ph.real), ee0 = __errEsq(r.quad0, ph.real), ok = ee <= 0.4;
        if (ok) t.rec++; else porEsc[e.n].mal++;
        let txt = '';
        if (r.auto) {
          const p = Pf(r.auto.frame), err = Math.max(Math.abs(p.lr - k.truth.lr), Math.abs(p.tb - k.truth.tb));
          const muestra = !r.auto.incoherente;
          if (muestra) { t.muestra++; if (err > 0.5) t.mal05++; if (err > 1) t.mal1++; }
          txt = ` · real ${k.truth.lr.toFixed(1)}/${k.truth.tb.toFixed(1)} app ${p.lr.toFixed(1)}/${p.tb.toFixed(1)} err ${err.toFixed(2)}${muestra ? (err > 1 ? ' ❌MOSTRADO' : err > 0.5 ? ' ⚠️' : '') : ' sin-medir'} ${r.auto.metodo || ''}`;
        }
        if (!f.soloMal || !ok || /❌|⚠️/.test(txt)) filas.push(`${ok ? '✅' : '✂️'} ${k.nombre} · ${e.n}: recorte ${ee.toFixed(2)}% (inicial ${ee0.toFixed(2)}%)${txt} [${r.how}]`);
      }
    }
    const esc = Object.entries(porEsc).filter(([, v]) => v.mal).map(([n, v]) => `${n} ${v.mal}/${v.n}`).join(' · ');
    return `fotos ${t.n} · recorte bien ${t.rec} · no encontró ${t.noEnc} · con centrado ${t.muestra} · err>0,5 ${t.mal05} · err>1 ${t.mal1}\nfallos por escena: ${esc}\n` + filas.join('\n');
  };

  // prueba aislada de cantoPorAnillos: parte del recorte que da hoy la app (o del recuadro real agrandado)
  window.__probarA = async (f = {}) => {
    const filas = []; let n = 0, bienAntes = 0, bienDesp = 0, empeora = 0;
    for (const [ci, k] of __CM.entries()) {
      if (f.carta && !k.nombre.includes(f.carta)) continue;
      if (f.idx && !f.idx.includes(ci)) continue;
      for (const e of __ESCM) {
        if (f.esc && !e.n.includes(f.esc)) continue;
        const ph = await __fotoT(k.im, { ...e, seed: 5 + k.nombre.length * 11 + e.n.length * 3 });
        const q = detectCardQuad(ph.data, ph.w, ph.h, true), el = bestCardQuad(ph.data, ph.w, ph.h, q, null);
        if (!el.pts) { filas.push(`· ${k.nombre} · ${e.n}: sin recorte`); continue; }
        const t0 = performance.now();
        const a = (f.simple ? cantoPorAnillos : cantoFinal)(ph.data, ph.w, ph.h, el.pts, q ? q.bg : null);
        const ms = performance.now() - t0;
        const e0 = __errEsq(el.pts, ph.real), e1 = a ? __errEsq(a.pts, ph.real) : 999;
        (window.__vs = window.__vs || []).push([e1 <= 0.4, a ? a.v : 0, k.nombre + ' · ' + e.n, e0, e1, a ? a.vActual : 0]); n++; if (e0 <= 0.4) bienAntes++; if (e1 <= 0.4) bienDesp++; if (e0 <= 0.4 && e1 > 0.4) empeora++;
        if (!f.soloMal || e1 > 0.4) filas.push(`${e1 <= 0.4 ? '✅' : '✂️'} ${k.nombre} · ${e.n}: antes ${e0.toFixed(2)}% → ${e1.toFixed(2)}% (${ms.toFixed(0)} ms) v ${a ? a.v.toFixed(2) : '-'}${a ? ' lados ' + a.lados.map(r => `${r.apoyo.toFixed(2)}/${r.fuerza.toFixed(0)}/${r.mesaFuera ? 'M' : '-'}`).join(' ') : ''}`);
      }
    }
    return `fotos ${n} · bien antes ${bienAntes} · bien con anillos ${bienDesp} · empeora ${empeora}\n` + filas.join('\n');
  };
  // con la regla «cambiar solo si v supera al de lo elegido por M»
  window.__decide = (M) => { const vs = window.__vs || []; let b = 0, emp = 0; const mal = [];
    for (const [, v, nom, e0, e1, va] of vs) { const e = v > va + M ? e1 : e0; if (e <= 0.4) b++; else mal.push(`${nom} ${e.toFixed(2)} (v ${v.toFixed(2)} va ${va.toFixed(2)} · ${e0.toFixed(2)}→${e1.toFixed(2)})`); if (e0 <= 0.4 && e > 0.4) emp++; }
    return { M, bien: b, de: vs.length, empeora: emp, mal }; };

  // detalle de un caso: rectas de cada lado (o, apoyo, fuerza, mesa) y dónde está el canto real (o real)
  window.__detA = async (ci, ei, simple = true) => {
    const k = __CM[ci], e = __ESCM[ei];
    const ph = await __fotoT(k.im, { ...e, seed: 5 + k.nombre.length * 11 + e.n.length * 3 });
    const q = detectCardQuad(ph.data, ph.w, ph.h, true), el = bestCardQuad(ph.data, ph.w, ph.h, q, null);
    globalThis.__dbgAnillos = true;
    const a = cantoPorAnillos(ph.data, ph.w, ph.h, el.pts, q ? q.bg : null);
    globalThis.__dbgAnillos = false;
    if (!a) return 'nada';
    const { E, Wr, Hr, todos } = a.dbg, Hi = homography(E, [[0, 0], [Wr, 0], [Wr, Hr], [0, Hr]]);
    const toR = ([x, y]) => { const den = Hi[6] * x + Hi[7] * y + 1; return [(Hi[0] * x + Hi[1] * y + Hi[2]) / den, (Hi[3] * x + Hi[4] * y + Hi[5]) / den]; };
    const R = ph.real.map(toR), mid = (i, j) => [(R[i][0] + R[j][0]) / 2, (R[i][1] + R[j][1]) / 2];
    const oReal = [mid(0, 3)[0] - 0.5, mid(0, 1)[1] - 0.5, Wr - 0.5 - mid(1, 2)[0], Hr - 0.5 - mid(2, 3)[1]];
    return `${k.nombre} · ${e.n} · err ${__errEsq(a.pts, ph.real).toFixed(2)}% · Hr ${Hr}\n` + todos.map((rs, i) => `lado ${i} real o=${oReal[i].toFixed(1)} elegida ${a.lados[i].o}: ` + rs.map(r => `${r.o}${r === a.lados[i] ? '*' : ''}(${r.apoyo.toFixed(2)}/${r.fuerza | 0}/${r.mesaFuera ? 'M' : '-'}${r.distinto ? 'D' : ''} ${r.val.toFixed(2)})`).join(' ')).join('\n');
  };
  window.__verM = async (ci, ei) => {
    const k = __CM[ci], e = __ESCM[ei];
    const ph = await __fotoT(k.im, { ...e, seed: 5 + k.nombre.length * 11 + e.n.length * 3 });
    const r = __dbgApp.medir(ph.data, ph.w, ph.h, 'front');
    const c = ph.canvas.getContext('2d');
    const pl = (q, col, w) => { if (!q) return; c.lineWidth = w; c.strokeStyle = col; c.beginPath(); q.forEach((p, j) => j ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.stroke(); };
    pl(ph.real, 'red', 5); if (r) { pl(r.quad0, 'lime', 3); pl(r.pts, 'cyan', 2); }
    let im = document.getElementById('__v'); if (!im) { im = document.createElement('img'); im.id = '__v'; document.body.appendChild(im); }
    im.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;height:100vh;background:#000'; im.src = ph.canvas.toDataURL('image/jpeg', 0.8);
    im.onclick = () => im.remove();
    return k.nombre + ' · ' + e.n + ' · ' + (r ? r.how : 'nada');
  };
})();
