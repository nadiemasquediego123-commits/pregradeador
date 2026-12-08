// Banco "de punta a punta" del frente (solo desarrollo): foto simulada de iPhone → la app encuentra la
// carta y mide el centrado → se compara con el centrado VERDADERO de la carta simulada.
// Cargar en movil.html servido en local:
//   await import('./pruebas/banco_total.js?'+Date.now()); await __prepT(); console.log(await __runT())
// Lo que importa: cuando la app MUESTRA un número, que sea el de la carta (error ≤ 1 punto).
(() => {
  const rndF = seed => { let s = seed || 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

  // Carta de 630×880 con borde de color de ancho conocido (L,R,T,B) y el dibujo de una carta real adentro.
  window.__cartaT = async (path, L, R, T, B, borde, brillo = 0, seed = 3) => {
    const rnd = rndF(seed);
    const im = new Image(); im.crossOrigin = 'anonymous'; im.src = `https://assets.tcgdex.net/en/${path}/high.png`; await im.decode();
    const c = document.createElement('canvas'); c.width = 630; c.height = 880; const g = c.getContext('2d');
    g.beginPath(); g.roundRect(0, 0, 630, 880, 30); g.clip();
    const gr = g.createLinearGradient(0, 0, 630, 880); gr.addColorStop(0, borde[0]); gr.addColorStop(1, borde[1]); g.fillStyle = gr; g.fillRect(0, 0, 630, 880);
    g.drawImage(im, 70, 110, 460, 420, L, T, 630 - L - R, 880 - T - B);
    // los brillos son parte de lo IMPRESO: se corren junto con el dibujo (solo el corte cambia)
    const ox = (L - R) / 2, oy = (T - B) / 2, brillos = [];
    for (let i = 0; i < brillo; i++) brillos.push([rnd() * 680 - 25, rnd() * 930 - 25, `hsl(${rnd() * 360},90%,${55 + rnd() * 40}%)`, 1 + rnd() * 3]);
    for (const [x, y, col, z] of brillos) { g.fillStyle = col; g.fillRect(x + ox, y + oy, z, z); }
    const o = new Image(); o.src = c.toDataURL(); await o.decode();
    // la "oficial": el mismo dibujo con el borde perfectamente centrado (como la imagen de TCGdex)
    const c2 = document.createElement('canvas'); c2.width = 630; c2.height = 880; const g2 = c2.getContext('2d');
    g2.beginPath(); g2.roundRect(0, 0, 630, 880, 30); g2.clip(); g2.fillStyle = gr; g2.fillRect(0, 0, 630, 880);
    const lx = (L + R) / 2, ty = (T + B) / 2;
    g2.drawImage(im, 70, 110, 460, 420, lx, ty, 630 - 2 * lx, 880 - 2 * ty);
    for (const [x, y, col, z] of brillos) { g2.fillStyle = col; g2.fillRect(x, y, z, z); }
    const of = new Image(); of.src = c2.toDataURL(); await of.decode();
    return { im: o, oficial: of, truth: { lr: L / (L + R) * 100, tb: T / (T + B) * 100 } };
  };

  const fondos = {
    // piel (pierna/mano): tono cálido con manchas suaves, vello y poros
    piel: (g, W, H, rnd) => {
      g.fillStyle = `hsl(${18 + rnd() * 12},${35 + rnd() * 15}%,${45 + rnd() * 15}%)`; g.fillRect(0, 0, W, H);
      for (let i = 0; i < 40; i++) { const x = rnd() * W, y = rnd() * H, r = 100 + rnd() * 500; const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, `rgba(${rnd() < 0.5 ? '120,60,40' : '230,180,150'},${0.08 + rnd() * 0.12})`); rg.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, H); }
      g.strokeStyle = 'rgba(60,35,25,.35)'; g.lineWidth = 1.2;
      for (let i = 0; i < 900; i++) { const x = rnd() * W, y = rnd() * H, a = 1.2 + rnd() * 0.8, l = 8 + rnd() * 20; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l / 2 + 3, y + Math.sin(a) * l / 2, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    },
    jeans: (g, W, H, rnd) => {
      g.fillStyle = '#34486b'; g.fillRect(0, 0, W, H);
      g.strokeStyle = 'rgba(200,210,230,.10)'; g.lineWidth = 2; for (let i = -H; i < W; i += 7) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + H * 0.6, H); g.stroke(); }
      for (let i = 0; i < 20; i++) { g.fillStyle = `rgba(255,255,255,${rnd() * 0.06})`; g.fillRect(rnd() * W, rnd() * H, 300, 40 + rnd() * 200); }
    },
    madera: (g, W, H, rnd) => { g.fillStyle = '#9a6a3e'; g.fillRect(0, 0, W, H); for (let y = 0; y < H; y += 3) { g.fillStyle = `rgba(60,30,10,${0.04 + rnd() * 0.14})`; g.fillRect(0, y, W, 2 + rnd() * 2); } },
    negro: (g, W, H) => { g.fillStyle = '#141416'; g.fillRect(0, 0, W, H); },
    blanco: (g, W, H) => { const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#efece7'); gr.addColorStop(1, '#d6d2cb'); g.fillStyle = gr; g.fillRect(0, 0, W, H); },
    gris: (g, W, H, rnd) => { g.fillStyle = '#7d7f84'; g.fillRect(0, 0, W, H); for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(0,0,0,${rnd() * 0.1})`; g.fillRect(rnd() * W, rnd() * H, 3, 3); } },
  };

  // Foto de "iPhone" de 1500×2000 con la carta en perspectiva.
  window.__fotoT = async (im, o = {}) => {
    const rnd = rndF(o.seed || 11), Wp = 1500, Hp = 2000;
    const c = document.createElement('canvas'); c.width = Wp; c.height = Hp;
    const g = c.getContext('2d', { willReadFrequently: true });
    (typeof o.bg === 'function' ? o.bg : fondos[o.bg || 'negro'])(g, Wp, Hp, rnd);
    const ch = (o.fill || 0.7) * Hp, cw = ch * 63 / 88, cx = Wp / 2 + (o.dx || 0) * Wp, cy = Hp / 2 + (o.dy || 0) * Hp;
    const ang = (o.deg || 0) * Math.PI / 180, ca = Math.cos(ang), sa = Math.sin(ang), pj = o.persp || 0;
    const base = [[-cw / 2, -ch / 2], [cw / 2, -ch / 2], [cw / 2, ch / 2], [-cw / 2, ch / 2]];
    const sesgo = [[pj * 0.6, pj * 0.2], [-pj * 0.6, pj * 0.2], [pj * 0.15, -pj * 0.1], [-pj * 0.15, -pj * 0.1]];
    const real = base.map(([u, v], i) => { const x = u + sesgo[i][0] * ch, y = v + sesgo[i][1] * ch; return [cx + x * ca - y * sa, cy + x * sa + y * ca]; });
    // lo que hay DEBAJO de la carta (otra carta, un libro, el borde de la mesa…)
    if (o.bajo) o.bajo(g, real, ch, cw, rnd, { cx, cy, ang, otraIm: o.otraIm });
    // sombra
    g.save(); g.fillStyle = 'rgba(0,0,0,.35)'; g.filter = 'blur(16px)'; g.beginPath(); real.forEach(([x, y], i) => i ? g.lineTo(x + 8, y + 12) : g.moveTo(x + 8, y + 12)); g.closePath(); g.fill(); g.restore();
    // la carta por homografía inversa (esquinas redondeadas)
    const src = document.createElement('canvas'); src.width = 630; src.height = 880;
    const sg = src.getContext('2d'); sg.beginPath(); sg.roundRect(0, 0, 630, 880, 30); sg.clip(); sg.drawImage(im, 0, 0, 630, 880);
    const sd = sg.getImageData(0, 0, 630, 880).data;
    const Hm = homography(real, [[0, 0], [630, 0], [630, 880], [0, 880]]);
    const xs = real.map(p => p[0]), ys = real.map(p => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(Wp - 1, Math.ceil(Math.max(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(Hp - 1, Math.ceil(Math.max(...ys)));
    const id = g.getImageData(0, 0, Wp, Hp), d = id.data, gain = o.gain || 1;
    // supermuestreo 2×2: el canto queda con antialias como en una foto real
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      let r = 0, gg = 0, b = 0, n = 0;
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const X = x + ox, Y = y + oy, den = Hm[6] * X + Hm[7] * Y + 1, u = (Hm[0] * X + Hm[1] * Y + Hm[2]) / den, v = (Hm[3] * X + Hm[4] * Y + Hm[5]) / den;
        if (u < 0 || v < 0 || u >= 630 || v >= 880) continue;
        const k = ((v | 0) * 630 + (u | 0)) * 4; if (sd[k + 3] < 128) continue;
        r += sd[k]; gg += sd[k + 1]; b += sd[k + 2]; n++;
      }
      if (!n) continue;
      const o2 = (y * Wp + x) * 4, f = n / 4;
      d[o2] = d[o2] * (1 - f) + r / 4 * gain; d[o2 + 1] = d[o2 + 1] * (1 - f) + gg / 4 * gain; d[o2 + 2] = d[o2 + 2] * (1 - f) + b / 4 * gain;
    }
    g.putImageData(id, 0, 0);
    // el canto de la carta (su grosor) como una raya fina más oscura: se nota sobre otra carta
    if (o.canto) { g.save(); g.strokeStyle = 'rgba(25,25,30,.5)'; g.lineWidth = 2.2; g.beginPath(); real.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.stroke(); g.restore(); }
    // lo que hay ENCIMA de la carta (toploader, vidrio, dedos, otra carta tapando un poco…)
    if (o.encima) o.encima(g, real, ch, cw, rnd, { cx, cy, ang, otraIm: o.otraIm });
    // funda blanda: plástico algo más grande, con un filo claro y un reflejo
    if (o.funda) {
      g.save(); g.translate(cx, cy); g.rotate(ang);
      const m = ch * 0.025;
      g.strokeStyle = 'rgba(235,240,250,.45)'; g.lineWidth = 3; g.fillStyle = 'rgba(230,235,245,.07)';
      g.beginPath(); g.rect(-cw / 2 - m, -ch / 2 - m * 0.6, cw + 2 * m, ch + m * 3); g.fill(); g.stroke();
      const rf = g.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2); rf.addColorStop(0.35, 'rgba(255,255,255,0)'); rf.addColorStop(0.45, 'rgba(255,255,255,.18)'); rf.addColorStop(0.55, 'rgba(255,255,255,0)');
      g.fillStyle = rf; g.fillRect(-cw / 2 - m, -ch / 2 - m, cw + 2 * m, ch + 3 * m); g.restore();
    }
    // reflejo de una lámpara sobre la carta (banda clara en diagonal)
    if (o.reflejo) {
      g.save(); g.translate(cx, cy); g.rotate(ang + 0.6);
      const rf = g.createLinearGradient(-ch * 0.15, 0, ch * 0.15, 0); rf.addColorStop(0, 'rgba(255,255,255,0)'); rf.addColorStop(0.5, `rgba(255,255,255,${o.reflejo})`); rf.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rf; g.fillRect(-ch * 0.15, -ch * 0.6, ch * 0.3, ch * 1.2); g.restore();
    }
    // dedos sujetando la carta por la esquina de abajo a la izquierda
    if (o.mano) {
      const [hx, hy] = real[3];
      g.save(); g.fillStyle = '#c98f6c'; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 16;
      g.beginPath(); g.ellipse(hx - ch * 0.02, hy + ch * 0.01, ch * 0.07, ch * 0.04, -0.6, 0, 7); g.fill();
      g.beginPath(); g.ellipse(hx - ch * 0.12, hy + ch * 0.12, ch * 0.14, ch * 0.11, -0.6, 0, 7); g.fill(); g.restore();
    }
    // luz desigual, desenfoque, ruido y JPEG
    const rg = g.createRadialGradient(Wp * 0.3, Hp * 0.2, 50, Wp * 0.5, Hp * 0.5, Hp * 0.9); rg.addColorStop(0, 'rgba(255,255,255,.10)'); rg.addColorStop(1, 'rgba(0,0,0,.22)');
    g.fillStyle = rg; g.fillRect(0, 0, Wp, Hp);
    const c2 = document.createElement('canvas'); c2.width = Wp; c2.height = Hp; const g2 = c2.getContext('2d', { willReadFrequently: true });
    g2.filter = `blur(${o.blur ?? 1.0}px)${o.oscuro ? ' brightness(' + o.oscuro + ')' : ''}`; g2.drawImage(c, 0, 0); g2.filter = 'none';
    const id2 = g2.getImageData(0, 0, Wp, Hp), d2 = id2.data;
    for (let i = 0; i < d2.length; i += 4) { const n = (rnd() - 0.5) * (o.noise ?? 10); d2[i] += n; d2[i + 1] += n; d2[i + 2] += n; }
    g2.putImageData(id2, 0, 0);
    const im2 = new Image(); im2.src = c2.toDataURL('image/jpeg', 0.85); await im2.decode(); g2.drawImage(im2, 0, 0);
    return { data: g2.getImageData(0, 0, Wp, Hp).data, w: Wp, h: Hp, real, canvas: c2 };
  };

  window.__prepT = async () => {
    window.__CT = [];
    for (const [nombre, p, L, R, T, B, bo, br] of [
      ['amarilla 55/53', 'swsh/swsh1/138', 30, 25, 28, 25, ['#f2cf3a', '#e3bd2a'], 0],
      ['amarilla 62/50', 'base/base1/4', 34, 21, 27, 27, ['#f3d23c', '#e8c22e'], 0],
      ['plateada 50/56', 'me/30th/149', 26, 26, 28, 22, ['#a6a8ac', '#8d8f93'], 0],
      ['dorada brillos 52/48', 'swsh/swsh1/138', 27, 25, 24, 26, ['#c9a640', '#8a7330'], 12000],
      ['plateada brillos 57/52', 'sv/sv03.5/199', 31, 23, 28, 26, ['#b0b2b6', '#96989c'], 15000],
      ['azul oscura 50/58', 'sm/sm115/60', 27, 27, 30, 22, ['#25304a', '#1b2438'], 0],
    ]) window.__CT.push([nombre, await __cartaT(p, L, R, T, B, bo, br)]);
    window.__ESC = [
      { n: 'piel recta', bg: 'piel', fill: 0.65 },
      { n: 'piel girada', bg: 'piel', fill: 0.6, deg: 8, persp: 0.02 },
      { n: 'piel en funda', bg: 'piel', fill: 0.6, deg: -4, funda: true },
      { n: 'jeans', bg: 'jeans', fill: 0.6, deg: -6, persp: 0.03 },
      { n: 'madera', bg: 'madera', fill: 0.7, deg: 3 },
      { n: 'negro', bg: 'negro', fill: 0.75 },
      { n: 'negro funda', bg: 'negro', fill: 0.7, funda: true, deg: 5 },
      { n: 'blanco', bg: 'blanco', fill: 0.6, deg: -3 },
      { n: 'gris perspectiva', bg: 'gris', fill: 0.65, persp: 0.05, deg: 10 },
      { n: 'muy cerca', bg: 'piel', fill: 0.88, deg: 2 },
    ];
  };

  const P = f => ({ lr: f.iL / (f.iL + f.iR) * 100, tb: f.iT / (f.iT + f.iB) * 100 });
  window.__errEsq = (pts, real) => {
    if (!pts) return 999;
    const hc = Math.hypot(real[3][0] - real[0][0], real[3][1] - real[0][1]);
    let best = 999;
    for (let r = 0; r < 4; r++) { let m = 0; for (let i = 0; i < 4; i++) { const p = pts[(i + r) % 4], q = real[i]; m = Math.max(m, Math.hypot(p[0] - q[0], p[1] - q[1])); } best = Math.min(best, m); }
    return best / hc * 100;
  };
  // muestra = qué vería Diego: número (si no es "no pude medir") y si la app lo da por seguro
  window.__runT = async (filtro = {}) => {
    const filas = [], tot = { n: 0, muestra: 0, malMostrado: 0, sinMedir: 0, esq: [] };
    for (const [nc, card] of __CT) {
      if (filtro.carta && !nc.includes(filtro.carta)) continue;
      for (const e of __ESC) {
        if (filtro.esc && !e.n.includes(filtro.esc)) continue;
        const ph = await __fotoT(card.im, { ...e, seed: 7 + nc.length * 13 + e.n.length + (filtro.semilla || 0) });
        const r = __dbgApp.medir(ph.data, ph.w, ph.h, 'front', filtro.oficial ? card.oficial : null);
        tot.n++;
        if (!r || !r.auto) { filas.push(`${nc} · ${e.n}: NO LA ENCONTRÓ`); tot.sinMedir++; continue; }
        const ee = __errEsq(r.pts, ph.real); tot.esq.push(ee);
        const f = P(r.auto.frame), err = Math.max(Math.abs(f.lr - card.truth.lr), Math.abs(f.tb - card.truth.tb));
        const muestra = !r.auto.incoherente && (filtro.estricto ? r.auto.seguro : true);
        if (muestra) { tot.muestra++; if (err > 1) tot.malMostrado++; } else tot.sinMedir++;
        filas.push(`${err > 1 && muestra ? '❌' : err > 1 ? '·' : '✅'} ${nc} · ${e.n}: real ${card.truth.lr.toFixed(1)}/${card.truth.tb.toFixed(1)} app ${f.lr.toFixed(1)}/${f.tb.toFixed(1)} (err ${err.toFixed(1)}) esquinas ${ee.toFixed(2)}% mm ${(((r.auto.frame.iL + r.auto.frame.iR) * 0.63 - (r.auto.frame.iT + r.auto.frame.iB) * 0.88)).toFixed(2)} ${r.auto.metodo || ''}${r.auto.seguro ? ' seg' : ''}${r.auto.confirmada ? ' conf' : ''}${r.auto.incoherente ? ' NO-MEDIDO' : ''} [${r.how}]`);
      }
    }
    const esqMal = tot.esq.filter(x => x > 0.3).length;
    return `fotos ${tot.n} · muestra número ${tot.muestra} · MAL MOSTRADOS ${tot.malMostrado} · sin medir ${tot.sinMedir} · contorno >0,3%: ${esqMal}\n` + filas.join('\n');
  };
  // segunda tanda (para no ajustar a la medida del banco): otras cartas, centrados extremos y escenas al azar
  window.__prepT2 = async (semilla = 99) => {
    const rnd = rndF(semilla);
    window.__CT = [];
    for (const [nombre, p, L, R, T, B, bo, br] of [
      ['amarilla 70/30', 'swsh/swsh1/138', 38, 16, 27, 27, ['#f2cf3a', '#e3bd2a'], 0],
      ['amarilla 50/65', 'sm/sm115/60', 27, 27, 35, 19, ['#f3d23c', '#e8c22e'], 0],
      ['plateada 58/58', 'base/base1/4', 31, 22, 30, 22, ['#b4b6ba', '#9a9ca0'], 0],
      ['dorada brillos 60/45', 'me/30th/149', 32, 21, 22, 27, ['#c9a640', '#8a7330'], 14000],
      ['blanca 53/53', 'sv/sv03.5/199', 28, 25, 28, 25, ['#ecebe8', '#dcdbd8'], 0],
      ['negra 55/50', 'swsh/swsh1/138', 29, 24, 26, 26, ['#26262a', '#1a1a1d'], 0],
    ]) window.__CT.push([nombre, await __cartaT(p, L, R, T, B, bo, br, Math.round(rnd() * 1000))]);
    const bgs = ['piel', 'jeans', 'madera', 'negro', 'blanco', 'gris'];
    window.__ESC = [];
    for (let i = 0; i < 10; i++) window.__ESC.push({ n: 'azar ' + i, bg: bgs[Math.floor(rnd() * bgs.length)], fill: 0.5 + rnd() * 0.38, deg: (rnd() - 0.5) * 24, persp: rnd() * 0.05, funda: rnd() < 0.25, dx: (rnd() - 0.5) * 0.1, dy: (rnd() - 0.5) * 0.1, blur: 0.6 + rnd() * 1.2, noise: 6 + rnd() * 10 });
  };
  // tercera tanda: lo más difícil (reflejo, dedos, perspectiva fuerte, poca luz, muy chica)
  window.__prepT3 = () => {
    window.__ESC = [
      { n: 'reflejo fuerte', bg: 'negro', fill: 0.7, reflejo: 0.55 },
      { n: 'reflejo en piel', bg: 'piel', fill: 0.65, reflejo: 0.4, deg: 6 },
      { n: 'dedos en la esquina', bg: 'madera', fill: 0.6, mano: true, deg: -5 },
      { n: 'dedos sobre piel', bg: 'jeans', fill: 0.6, mano: true, deg: 4 },
      { n: 'perspectiva fuerte', bg: 'negro', fill: 0.65, persp: 0.09, deg: 8 },
      { n: 'poca luz', bg: 'madera', fill: 0.65, oscuro: 0.55, noise: 22 },
      { n: 'chica (40%)', bg: 'gris', fill: 0.4, dx: 0.1 },
      { n: 'movida', bg: 'negro', fill: 0.7, blur: 2.6 },
      { n: 'funda + reflejo', bg: 'negro', fill: 0.65, funda: true, reflejo: 0.35 },
      { n: 'girada 30°', bg: 'madera', fill: 0.55, deg: 30 },
    ];
  };
  // dibuja un caso: rojo = carta verdadera, verde = lo que encontró, celeste = recorte final
  window.__ver = async (ci, ei, zoom) => {
    const [nc, card] = __CT[ci], e = __ESC[ei];
    const ph = await __fotoT(card.im, { ...e, seed: 7 + nc.length * 13 + e.n.length });
    const r = __dbgApp.medir(ph.data, ph.w, ph.h, 'front');
    const c = ph.canvas.getContext('2d');
    const poly = (q, col, w) => { if (!q) return; c.lineWidth = w; c.strokeStyle = col; c.beginPath(); q.forEach((p, i) => i ? c.lineTo(...p) : c.moveTo(...p)); c.closePath(); c.stroke(); };
    poly(ph.real, 'red', 3); if (r) { poly(r.quad0, 'lime', 2); poly(r.pts, 'cyan', 1); }
    let out = ph.canvas;
    if (zoom) { const [x, y, w] = zoom; const z = document.createElement('canvas'); z.width = 800; z.height = 800; z.getContext('2d').drawImage(ph.canvas, x, y, w, w, 0, 0, 800, 800); out = z; }
    let im = document.getElementById('__v'); if (!im) { im = document.createElement('img'); im.id = '__v'; im.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;height:100vh;background:#000'; document.body.appendChild(im); }
    im.src = out.toDataURL('image/jpeg', 0.85);
    return r && { real: ph.real.map(p => p.map(Math.round)), q0: r.quad0.map(p => p.map(Math.round)), pts: r.pts.map(p => p.map(Math.round)), how: r.how, frame: r.auto && r.auto.frame, metodo: r.auto && r.auto.metodo };
  };
})();
