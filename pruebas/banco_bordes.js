// Banco de BORDES DIFÍCILES (solo desarrollo): cartas reales (imagen oficial) con el borde repintado
// (dorado metálico como el 30 aniversario, dorado con brillos, negro, azul) o el original, full arts, y el
// logo del 30 aniversario (orejas de Pikachu) metiéndose en el borde. La impresión se corre una cantidad
// conocida → centrado VERDADERO. Escenas con mica/funda que resalta.
// Cargar (necesita banco_total.js):
//   await import('/pruebas/banco_total.js?'+Date.now()); await import('/pruebas/banco_bordes.js?'+Date.now());
//   await __prepBo(); console.log(await __runBo())
(() => {
  const rndF = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const cargar = async path => { const im = new Image(); im.crossOrigin = 'anonymous'; im.src = `https://assets.tcgdex.net/en/${path}/high.png`; await im.decode(); return im; };
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const med = a => { const s = a.slice().sort((p, q) => p - q); return s[s.length >> 1]; };

  // ancho del borde de la imagen oficial (630×880) en cada lado: mediana, por línea, de dónde deja de
  // verse el color del borde (la mediana no se deja llevar por el logo que se mete en un tramo)
  function bordeOficial(d) {
    const px = (x, y) => { const i = (y * 630 + x) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const res = {}, colores = [];
    const lados = { L: (n, t) => [n, t], R: (n, t) => [629 - n, t], T: (n, t) => [t, n], B: (n, t) => [t, 879 - n] };
    for (const [k, f] of Object.entries(lados)) {
      const len = k === 'L' || k === 'R' ? 880 : 630, ws = [];
      for (let j = 0; j < 60; j++) {
        const t = Math.round(len * (0.15 + 0.7 * j / 59));
        const muestras = [5, 6, 7, 8, 9, 10, 11, 12].map(n => px(...f(n, t)));
        const c0 = [0, 1, 2].map(ch => med(muestras.map(m => m[ch]))); if (k !== 'B') colores.push(c0);
        // fin del borde: 6 px seguidos que ya no son del color del borde (el texto fino del © no cuenta)
        let n = 5; while (n < 80 && ![0, 1, 2, 3, 4, 5].every(j => dist(px(...f(n + j, t)), c0) >= 30)) n++;
        ws.push(n);
      }
      res[k] = med(ws);
    }
    res.color = [0, 1, 2].map(c => med(colores.map(x => x[c])));
    return res;
  }

  // Carta SINTÉTICA con borde de ancho conocido al píxel: el interior de la carta oficial (recortado unos px
  // por dentro de su borde, para que no quede nada del borde viejo) sobre un borde nuevo del estilo pedido.
  // Lo que en la oficial se mete en el borde (el logo del 30 aniversario, las orejas de Pikachu) y el texto
  // del borde de abajo (©) se pegan en el borde nuevo, como en la carta real.
  const ESTILOS = {
    oro: (x, y, r) => { const s = 0.82 + 0.16 * Math.sin(x * 0.021 + y * 0.009) + 0.08 * Math.sin((x + y) * 0.05) + (r() - 0.5) * 0.08; return [214 * s, 174 * s, 72 * s]; },
    'oro brillos': (x, y, r) => { const s = 0.8 + 0.15 * Math.sin(x * 0.03 - y * 0.017) + (r() - 0.5) * 0.1; const b = r() < 0.07 ? 60 + r() * 80 : 0; return [206 * s + b, 166 * s + b, 62 * s + b * 0.7]; },
    plata: (x, y, r) => { const s = 0.85 + 0.1 * Math.sin(x * 0.015 + y * 0.011) + (r() - 0.5) * 0.06; return [196 * s, 198 * s, 202 * s]; },
    negro: (x, y, r) => { const v = 24 + (r() - 0.5) * 8; return [v, v, v + 3]; },
    azul: (x, y, r) => { const s = 0.92 + (r() - 0.5) * 0.08; return [38 * s, 74 * s, 156 * s]; },
    amarillo: (x, y, r) => { const s = 0.95 + (r() - 0.5) * 0.06; return [246 * s, 208 * s, 52 * s]; },
  };
  async function cartaBorde(of, estilo, lr, tb, seed, SL = 50, ST = 50) {
    const c0 = document.createElement('canvas'); c0.width = 630; c0.height = 880;
    const g0 = c0.getContext('2d', { willReadFrequently: true }); g0.drawImage(of, 0, 0, 630, 880);
    const d0 = g0.getImageData(0, 0, 630, 880).data, bo = bordeOficial(d0);
    const r = rndF(seed), MG = 4;                                       // recorte por dentro del borde viejo
    const cx0 = bo.L + MG, cx1 = 630 - bo.R - MG, cy0 = bo.T + MG, cy1 = 880 - bo.B - MG;
    const L = SL * lr / 100, R = SL - L, T = ST * tb / 100, B = ST - T;
    const sx = (630 - L - R) / (cx1 - cx0), sy = (880 - T - B) / (cy1 - cy0);
    const c = document.createElement('canvas'); c.width = 630; c.height = 880; const g = c.getContext('2d', { willReadFrequently: true });
    const id = g.createImageData(630, 880), d = id.data, fn = ESTILOS[estilo];
    for (let y = 0; y < 880; y++) for (let x = 0; x < 630; x++) { const q = fn(x, y, r), i = (y * 630 + x) * 4; d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; d[i + 3] = 255; }
    g.putImageData(id, 0, 0);
    g.drawImage(c0, cx0, cy0, cx1 - cx0, cy1 - cy0, L, T, 630 - L - R, 880 - T - B);
    // lo que invade el borde (logo) en los lados izquierdo/derecho/arriba, y el texto del borde de abajo
    const id2 = g.getImageData(0, 0, 630, 880), d2 = id2.data;
    const ajeno = (x, y) => {
      if ((x < 45 || x > 585) && (y < 45 || y > 835)) return false;   // esquinas (transparentes en la oficial)
      // solo lo que NO puede ser borde plateado/gris: color fuerte (logo) u oscuro (texto)
      const i = (y * 630 + x) * 4, r0 = d0[i], g1 = d0[i + 1], b1 = d0[i + 2];
      const sat = Math.max(r0, g1, b1) - Math.min(r0, g1, b1), lum = (r0 + g1 + b1) / 3;
      return d0[i + 3] > 200 && dist([r0, g1, b1], bo.color) > 75 && (sat > 60 || lum < 90);
    };
    const pega = (xo, yo, xn, yn) => { xn = Math.round(xn); yn = Math.round(yn); if (xn < 0 || yn < 0 || xn >= 630 || yn >= 880) return; const i = (yo * 630 + xo) * 4, k = (yn * 630 + xn) * 4; d2[k] = d0[i]; d2[k + 1] = d0[i + 1]; d2[k + 2] = d0[i + 2]; };
    let invade = 0;
    // solo lo que está MÁS ALLÁ del filo interior original (2 px de holgura), medido desde ese filo
    const eR = 630 - bo.R + 2, eL = bo.L - 2, eT = bo.T - 2, eB = 880 - bo.B + 2;
    for (let y = cy0; y < cy1; y++) {
      for (let x = eR; x < 630 - 5; x++) if (ajeno(x, y)) { pega(x, y, 630 - R + (x - (630 - bo.R)) * sx, T + (y - cy0) * sy); invade++; }
      for (let x = 5; x <= eL; x++) if (ajeno(x, y)) { pega(x, y, L - (bo.L - x) * sx, T + (y - cy0) * sy); invade++; }
    }
    for (let x = cx0; x < cx1; x++) {
      for (let y = 5; y <= eT; y++) if (ajeno(x, y)) { pega(x, y, L + (x - cx0) * sx, T - (bo.T - y) * sy); invade++; }
      // abajo: el texto (©) es parte de lo impreso: se corre con la impresión
      for (let y = eB; y < 880 - 5; y++) if (ajeno(x, y)) { pega(x, y, L + (x - cx0) * sx, 880 - B + (y - (880 - bo.B)) * sy); invade++; }
    }
    g.putImageData(id2, 0, 0);
    const o = document.createElement('canvas'); o.width = 630; o.height = 880; const go = o.getContext('2d');
    go.beginPath(); go.roundRect(0, 0, 630, 880, 30); go.clip(); go.drawImage(c, 0, 0);
    const im = new Image(); im.src = o.toDataURL(); await im.decode();
    return { im, truth: { lr: L / SL * 100, tb: T / ST * 100 }, bo, invade };
  }

  // mica/funda que resalta: plástico más grande que la carta, filo muy claro, algo corrida, con brillo
  const P = (real, u, v) => { const [a, b, c, e] = real; const x = (1 - u) * (1 - v) * a[0] + u * (1 - v) * b[0] + u * v * c[0] + (1 - u) * v * e[0], y = (1 - u) * (1 - v) * a[1] + u * (1 - v) * b[1] + u * v * c[1] + (1 - u) * v * e[1]; return [x, y]; };
  const mica = (m0, m1, m2, m3, alfa, ancho) => (g, real) => {
    const q = [P(real, -m0, -m1), P(real, 1 + m2, -m1), P(real, 1 + m2, 1 + m3), P(real, -m0, 1 + m3)];
    g.save(); g.beginPath(); q.forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath();
    g.fillStyle = `rgba(235,240,250,${alfa * 0.18})`; g.fill();
    g.strokeStyle = `rgba(250,252,255,${alfa})`; g.lineWidth = ancho; g.stroke();
    g.strokeStyle = `rgba(255,255,255,${alfa * 0.5})`; g.lineWidth = 1.5; g.beginPath(); [P(real, -m0 + 0.008, -m1 + 0.006), P(real, 1 + m2 - 0.008, -m1 + 0.006), P(real, 1 + m2 - 0.008, 1 + m3 - 0.006), P(real, -m0 + 0.008, 1 + m3 - 0.006)].forEach((p, i) => i ? g.lineTo(...p) : g.moveTo(...p)); g.closePath(); g.stroke();
    g.restore();
  };
  window.__ESCBo = [
    { n: 'negro', bg: 'negro', fill: 0.72 },
    { n: 'madera girada', bg: 'madera', fill: 0.66, deg: 5 },
    { n: 'piel persp', bg: 'piel', fill: 0.62, deg: -6, persp: 0.03 },
    { n: 'mica que resalta', bg: 'madera', fill: 0.64, deg: 2, encima: mica(0.035, 0.03, 0.04, 0.07, 0.85, 5) },
    { n: 'mica pegada', bg: 'negro', fill: 0.66, deg: -3, encima: mica(0.012, 0.01, 0.015, 0.05, 0.9, 4) },
    { n: 'mica corrida y brillo', bg: 'gris', fill: 0.64, deg: 4, reflejo: 0.25, encima: mica(0.06, 0.02, 0.01, 0.09, 0.75, 6) },
  ];
  const CARTAS = [
    // 30 aniversario: logo con orejas de Pikachu metido en el borde; borde dorado (metálico y con brillos)
    ['me/30th/023', 'oro'], ['me/30th/053', 'oro brillos'], ['me/30th/091', 'oro'], ['me/30th/129', 'oro brillos'],
    ['me/30th/130', 'oro'], ['me/30th/149', 'oro'], ['me/30th/151', 'oro brillos'], ['me/30th/025', 'plata'],
    // full arts / ilustraciones especiales
    ['sv/sv03.5/199', 'plata'], ['sv/sv03/215', 'oro'],
    // bordes de otros colores
    ['me/30th/130', 'negro'], ['me/30th/091', 'azul'], ['me/me02.5/044', 'plata'], ['me/me02.5/044', 'negro'], ['me/30th/025', 'amarillo'],
  ];
  // con SL = ST = 50 px, múltiplos de 2 → bordes de px enteros (sin medio píxel de interpolación en la verdad)
  const CENT = [[50, 50], [54, 48], [56, 52], [46, 58], [62, 50], [50, 66]];
  window.__prepBo = async (o = {}) => {
    window.__CBo = []; let seed = 5; const fallos = [];
    for (const [path, modo] of (o.cartas || CARTAS)) {
      let of; try { of = await cargar(path); } catch (e) { fallos.push(path); continue; }
      for (const [lr, tb] of (o.cent || CENT)) {
        const k = await cartaBorde(of, modo, lr, tb, seed += 3);
        __CBo.push({ nombre: `${path.split('/').slice(-2).join('/')} ${modo} ${lr}/${tb}`, of, ...k });
      }
    }
    return __CBo.length + ' cartas × ' + __ESCBo.length + ' escenas' + (fallos.length ? ' (sin imagen: ' + fallos.join(', ') + ')' : '');
  };
  const Pf = f => ({ lr: f.iL / (f.iL + f.iR) * 100, tb: f.iT / (f.iT + f.iB) * 100 });
  window.__runBo = async (f = {}) => {
    const filas = [], t = { n: 0, muestra: 0, mal05: 0, mal1: 0, recMal: 0, noEnc: 0, errs: [] };
    for (const k of __CBo) {
      if (f.carta && !k.nombre.includes(f.carta)) continue;
      for (const e of __ESCBo) {
        if (f.esc && !e.n.includes(f.esc)) continue;
        const ph = await __fotoT(k.im, { ...e, seed: 3 + k.nombre.length * 7 + e.n.length * 5 });
        const r = __dbgApp.medir(ph.data, ph.w, ph.h, 'front', f.oficial ? k.of : null);
        t.n++;
        if (!r || !r.pts || !r.auto) { t.noEnc++; filas.push(`· ${k.nombre} · ${e.n}: NO LA ENCONTRÓ`); continue; }
        const ee = __errEsq(r.pts, ph.real), rec = ee <= 0.4; if (!rec) t.recMal++;
        const p = Pf(r.auto.frame), err = Math.max(Math.abs(p.lr - k.truth.lr), Math.abs(p.tb - k.truth.tb));
        const muestra = !r.auto.incoherente && !!r.auto.fino;
        if (muestra) { t.muestra++; t.errs.push(err); if (err > 0.5) t.mal05++; if (err > 1) t.mal1++; }
        if (!f.soloMal || !rec || (muestra && err > 0.5) || (f.verSin && !muestra))
          filas.push(`${!rec ? '✂️' : !muestra ? '·' : err > 1 ? '❌' : err > 0.5 ? '⚠️' : '✅'} ${k.nombre} · ${e.n}: recorte ${ee.toFixed(2)}% · real ${k.truth.lr.toFixed(1)}/${k.truth.tb.toFixed(1)} app ${p.lr.toFixed(1)}/${p.tb.toFixed(1)} (err ${err.toFixed(2)})${muestra ? '' : ' SIN-MEDIR' + (r.auto.motivo ? '(' + r.auto.motivo + ')' : '')} ${r.auto.metodo || ''} [${r.how}]`);
      }
    }
    const m = t.errs.length ? t.errs.reduce((a, b) => a + b, 0) / t.errs.length : 0;
    return `fotos ${t.n} · con número ${t.muestra} (media ${m.toFixed(2)}, máx ${(t.errs.length ? Math.max(...t.errs) : 0).toFixed(2)}) · err>0,5: ${t.mal05} · err>1: ${t.mal1} · recorte mal ${t.recMal} · no encontró ${t.noEnc}\n` + filas.join('\n');
  };
  // ver una carta generada y su foto
  window.__verBo = async (i, ei = 0) => {
    const k = __CBo[i], e = __ESCBo[ei];
    const ph = await __fotoT(k.im, { ...e, seed: 3 + k.nombre.length * 7 + e.n.length * 5 });
    const r = __dbgApp.medir(ph.data, ph.w, ph.h, 'front');
    const c = ph.canvas.getContext('2d');
    const pl = (q, col, w) => { if (!q) return; c.lineWidth = w; c.strokeStyle = col; c.beginPath(); q.forEach((p, j) => j ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.stroke(); };
    pl(ph.real, 'red', 5); if (r) { pl(r.quad0, 'lime', 3); pl(r.pts, 'cyan', 2); }
    let im = document.getElementById('__v'); if (!im) { im = document.createElement('img'); im.id = '__v'; document.body.appendChild(im); }
    im.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;height:100vh;background:#000'; im.src = ph.canvas.toDataURL('image/jpeg', 0.8);
    im.onclick = () => im.remove();
    return k.nombre + ' · ' + e.n + ' · ' + JSON.stringify(k.truth) + ' bo ' + JSON.stringify(k.bo);
  };
})();
