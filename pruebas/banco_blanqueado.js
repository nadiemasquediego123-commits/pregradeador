// Banco de BLANQUEADO (solo desarrollo): cartas simuladas con desgaste blanco conocido en bordes y
// esquinas (puntitos, tramos, puntas peladas) → foto de "iPhone" → la app encuentra la carta, la endereza
// y marca el blanqueado → se compara con lo que se pintó.
// Cargar en movil.html servido en local (necesita banco_total.js para __cartaT/__fotoT):
//   await import('/pruebas/banco_total.js?'+Date.now()); await import('/pruebas/banco_blanqueado.js?'+Date.now());
//   await __prepB(); console.log(await __runB())
// Lo que importa: que vea el desgaste que hay (aciertos) y que NO invente desgaste en cartas limpias.
(() => {
  const rndF = seed => { let s = seed || 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
  const CW = 630, CH = 880, RC = 30;   // carta simulada: 0,1 mm por px; radio de esquina 3 mm

  // pinta el desgaste sobre la carta (dentro de su silueta redondeada) y devuelve la lista de lo pintado
  const pintar = async (im, defs, seed) => {
    const rnd = rndF(seed);
    const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g = c.getContext('2d');
    g.beginPath(); g.roundRect(0, 0, CW, CH, RC); g.clip(); g.drawImage(im, 0, 0, CW, CH);
    const blanco = () => `rgba(${236 + rnd() * 16},${234 + rnd() * 16},${226 + rnd() * 18},${0.8 + rnd() * 0.2})`;
    for (const d of defs) {
      if (d.tipo === 'punto' || d.tipo === 'tramo') {
        const horiz = d.lado === 'top' || d.lado === 'bottom', L = horiz ? CW : CH;
        const a = d.pos * L - (d.tipo === 'punto' ? d.r : d.len / 2), b = d.pos * L + (d.tipo === 'punto' ? d.r : d.len / 2);
        for (let u = Math.floor(a); u <= Math.ceil(b); u++) {
          // profundidad: semicírculo (punto) o irregular (tramo)
          const prof = d.tipo === 'punto' ? Math.sqrt(Math.max(0, d.r * d.r - (u - d.pos * L) ** 2)) : d.prof * (0.5 + rnd());
          if (prof <= 0.2) continue;
          g.fillStyle = blanco();
          if (d.lado === 'top') g.fillRect(u, 0, 1, prof);
          else if (d.lado === 'bottom') g.fillRect(u, CH - prof, 1, prof);
          else if (d.lado === 'left') g.fillRect(0, u, prof, 1);
          else g.fillRect(CW - prof, u, prof, 1);
        }
      } else if (d.tipo === 'esquina') {
        // punta pelada: anillo blanco por dentro del canto redondeado
        const cx = d.esq[1] === 'L' ? RC : CW - RC, cy = d.esq[0] === 'T' ? RC : CH - RC;
        const a0 = { TL: Math.PI, TR: 1.5 * Math.PI, BR: 0, BL: 0.5 * Math.PI }[d.esq];
        for (let k = 0; k <= 60; k++) {
          const t = a0 + (0.5 * Math.PI) * (0.5 + (k / 60 - 0.5) * d.arco);
          const pr = d.prof * (0.6 + rnd() * 0.8);
          g.strokeStyle = blanco(); g.lineWidth = pr;
          g.beginPath(); g.arc(cx, cy, RC - pr / 2, t, t + 0.5 * Math.PI / 60 * d.arco + 0.01); g.stroke();
        }
      }
    }
    const o = new Image(); o.src = c.toDataURL(); await o.decode();
    return o;
  };

  // desgaste al azar: n defectos, tamaños realistas (0,2–1 mm de profundidad)
  const defectosAzar = (rnd, n) => {
    const out = [], lados = ['top', 'bottom', 'left', 'right'], esqs = ['TL', 'TR', 'BR', 'BL'];
    for (let i = 0; i < n; i++) {
      const t = rnd();
      if (t < 0.45) out.push({ tipo: 'punto', lado: lados[Math.floor(rnd() * 4)], pos: 0.15 + rnd() * 0.7, r: 2 + rnd() * 5 });
      else if (t < 0.75) out.push({ tipo: 'tramo', lado: lados[Math.floor(rnd() * 4)], pos: 0.2 + rnd() * 0.6, len: 25 + rnd() * 120, prof: 1 + rnd() * 2.5 });
      else out.push({ tipo: 'esquina', esq: esqs[Math.floor(rnd() * 4)], arco: 0.4 + rnd() * 0.6, prof: 1.5 + rnd() * 3 });
    }
    // sin dos defectos en el mismo sitio (para poder contar aciertos)
    return out.filter((d, i) => !out.slice(0, i).some(e => (d.esq && d.esq === e.esq) || (d.lado && d.lado === e.lado && Math.abs(d.pos - e.pos) < 0.15)));
  };

  window.__prepB = async (semilla = 5) => {
    const rnd = rndF(semilla);
    window.__CB = [];
    const frentes = [
      ['amarilla', 'swsh/swsh1/138', ['#f2cf3a', '#e3bd2a']],
      ['plateada', 'me/30th/149', ['#a6a8ac', '#8d8f93']],
      ['azul oscura', 'sm/sm115/60', ['#25304a', '#1b2438']],
      ['dorada brillos', 'swsh/swsh1/138', ['#c9a640', '#8a7330'], 12000],   // borde con brillos: no confundirlos con desgaste
    ];
    for (const [nombre, p, bo, br] of frentes) {
      const base = (await __cartaT(p, 27, 26, 27, 26, bo, br || 0)).im;
      __CB.push({ nombre: nombre + ' limpia', im: base, defs: [] });
      for (let k = 0; k < 3; k++) { const defs = defectosAzar(rnd, 4); __CB.push({ nombre: `${nombre} gastada ${k + 1}`, im: await pintar(base, defs, 100 + k), defs }); }
    }
    // dorso (azul): el blanqueado es lo que más se ve en el dorso
    try {
      const im = new Image(); im.src = '/.local_test/back.jpg'; await im.decode();
      const c = document.createElement('canvas'); c.width = CW; c.height = CH; c.getContext('2d').drawImage(im, 0, 0, CW, CH);
      const base = new Image(); base.src = c.toDataURL(); await base.decode();
      __CB.push({ nombre: 'dorso limpio', im: base, defs: [], dorso: true });
      for (let k = 0; k < 3; k++) { const defs = defectosAzar(rnd, 5); __CB.push({ nombre: `dorso gastado ${k + 1}`, im: await pintar(base, defs, 200 + k), defs, dorso: true }); }
    } catch (e) { console.warn('sin dorso de prueba', e); }
    window.__ESCB = [
      { n: 'negro', bg: 'negro', fill: 0.7 },
      { n: 'madera', bg: 'madera', fill: 0.68, deg: 4 },
      { n: 'piel', bg: 'piel', fill: 0.7, deg: -3 },
      { n: 'jeans', bg: 'jeans', fill: 0.65, deg: 7, persp: 0.02 },
      { n: 'blanco', bg: 'blanco', fill: 0.7 },
    ];
    return __CB.length + ' cartas × ' + __ESCB.length + ' escenas';
  };

  // ¿la marca corresponde a este defecto? (posiciones normalizadas 0..1 de la carta)
  const casa = (m, d) => {
    if (d.tipo === 'esquina') {
      const ex = d.esq[1] === 'L' ? 0 : 1, ey = d.esq[0] === 'T' ? 0 : 1;
      return Math.hypot(m.x - ex, (m.y - ey) * 1.4) < 0.12;
    }
    const horiz = d.lado === 'top' || d.lado === 'bottom';
    const ex = horiz ? d.pos : (d.lado === 'left' ? 0 : 1), ey = horiz ? (d.lado === 'top' ? 0 : 1) : d.pos;
    const half = (m.len || 0) / 2 + 0.06 + (d.len || 0) / (horiz ? CW : CH) / 2;
    return horiz ? Math.abs(m.y - ey) < 0.05 && Math.abs(m.x - ex) < half : Math.abs(m.x - ex) < 0.05 && Math.abs(m.y - ey) < half;
  };

  // corre el banco: cada carta en cada escena; cuenta defectos vistos y marcas inventadas
  window.__runB = async (filtro = {}) => {
    const filas = [], tot = { defs: 0, vistos: 0, inventadas: 0, limpias: 0, limpiasConMarca: 0, porTipo: {} };
    for (const card of __CB) {
      if (filtro.carta && !card.nombre.includes(filtro.carta)) continue;
      for (const e of __ESCB) {
        if (filtro.esc && !e.n.includes(filtro.esc)) continue;
        const ph = await __fotoT(card.im, { ...e, seed: 3 + card.nombre.length * 7 + e.n.length });
        const q = detectCardQuad(ph.data, ph.w, ph.h, true);
        const r = __dbgApp.medir(ph.data, ph.w, ph.h, card.dorso ? 'back' : 'front');
        if (!r) { filas.push(`${card.nombre} · ${e.n}: NO LA ENCONTRÓ`); continue; }
        // la app no da por bueno un recorte con la forma deformada (avisa "estirada"): no se cuenta
        if (cardShape(r.pts).ratioErr > 0.04) { filas.push(`⚠️ ${card.nombre} · ${e.n}: recorte dudoso (la app avisa) [${r.how}]`); continue; }
        let marks;
        if (filtro.app) {   // el camino REAL de la app (procesar): incluye "cantos sin confirmar"
          const ra = __dbgApp.procesarFoto(ph.data, ph.w, ph.h, card.dorso ? 'back' : 'front');
          marks = ((ra && ra.lado.marks) || []).filter(m => m.tipo !== 'Superficie' && m.tipo !== 'Aviso');
        } else {
          const base = new Uint8ClampedArray(warpImage(ph.data, ph.w, ph.h, r.pts));
          const mesa = q ? q.bg : null;
          const res = { corners: ['TL', 'TR', 'BR', 'BL'].map(k => cornerWhitening(base, k, null, mesa)) };
          marks = defectMap(base, res, null, null, mesa).filter(m => m.tipo !== 'Superficie' && m.tipo !== 'Aviso');
        }
        const usadas = new Set(); let vistos = 0;
        for (const d of card.defs) {
          const k = d.tipo + (d.tipo === 'punto' ? (d.r < 3.5 ? ' chico' : ' grande') : '');
          tot.porTipo[k] = tot.porTipo[k] || [0, 0]; tot.porTipo[k][1]++;
          const i = marks.findIndex(m => casa(m, d));
          if (i >= 0) { vistos++; usadas.add(i); tot.porTipo[k][0]++; }
          // varios defectos pueden caer en la misma marca larga
          marks.forEach((m, j) => { if (casa(m, d)) usadas.add(j); });
        }
        const inventadas = marks.filter((m, j) => !usadas.has(j));
        tot.defs += card.defs.length; tot.vistos += vistos; tot.inventadas += inventadas.length;
        if (!card.defs.length) { tot.limpias++; if (marks.length) tot.limpiasConMarca++; }
        const ok = vistos === card.defs.length && !inventadas.length;
        filas.push(`${ok ? '✅' : '·'} ${card.nombre} · ${e.n}: vistos ${vistos}/${card.defs.length}${inventadas.length ? ` · INVENTADAS ${inventadas.length}: ${inventadas.map(m => m.donde + ' ' + m.detalle).join('; ')}` : ''}${vistos < card.defs.length ? ' · no vio: ' + card.defs.filter(d => !marks.some(m => casa(m, d))).map(d => d.tipo + ' ' + (d.lado || d.esq) + (d.r ? ' r' + d.r.toFixed(1) : d.prof ? ' p' + d.prof.toFixed(1) : '')).join(', ') : ''} [${r.how}]`);
      }
    }
    const tipos = Object.entries(tot.porTipo).map(([k, [a, n]]) => `${k} ${a}/${n}`).join(' · ');
    return `defectos vistos ${tot.vistos}/${tot.defs} (${(tot.vistos / Math.max(1, tot.defs) * 100).toFixed(0)}%) · ${tipos}\nmarcas INVENTADAS ${tot.inventadas} · cartas limpias con alguna marca ${tot.limpiasConMarca}/${tot.limpias}\n` + filas.join('\n');
  };
})();
