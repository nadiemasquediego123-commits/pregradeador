// Banco de bordes con brillos (glitter/holo) para el centrado del frente (solo desarrollo).
// Cargar en movil.html servido en local, después de banco_centrado.js:
//   await import('./pruebas/banco_centrado.js?'+Date.now()); await import('./pruebas/banco_brillos.js?'+Date.now());
//   await __prepG(); await __runG()
(() => {
  window.__synthG = async (path, L, R, T, B, borde, brillo, seed = 3) => {
    let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const im = new Image(); im.crossOrigin = 'anonymous'; im.src = `https://assets.tcgdex.net/en/${path}/high.png`; await im.decode();
    const c = document.createElement('canvas'); c.width = 630; c.height = 880; const g = c.getContext('2d');
    g.beginPath(); g.roundRect(0, 0, 630, 880, 30); g.clip();
    const gr = g.createLinearGradient(0, 0, 630, 880); gr.addColorStop(0, borde[0]); gr.addColorStop(1, borde[1]); g.fillStyle = gr; g.fillRect(0, 0, 630, 880);
    g.drawImage(im, 70, 110, 460, 420, L, T, 630 - L - R, 880 - T - B);
    for (let i = 0; i < brillo; i++) { const x = rnd() * 630, y = rnd() * 880; g.fillStyle = `hsl(${rnd() * 360},90%,${55 + rnd() * 40}%)`; const z = 1 + rnd() * 3; g.fillRect(x, y, z, z); }
    const o = new Image(); o.src = c.toDataURL(); await o.decode();
    return { im: o, truth: { lr: L / (L + R) * 100, tb: T / (T + B) * 100 } };
  };
  window.__prepG = async () => {
    window.__G = [];
    for (const [p, L, R, T, B, b] of [['me/30th/149', 26, 26, 28, 22, ['#a6a8ac', '#8d8f93']], ['base/base1/4', 30, 24, 33, 27, ['#f3d23c', '#e8c22e']], ['sm/sm115/60', 36, 24, 30, 30, ['#c9a640', '#8a7330']], ['sv/sv03.5/199', 30, 27, 31, 29, ['#b0b2b6', '#96989c']], ['swsh/swsh1/138', 22, 30, 25, 27, ['#b8963a', '#6f5a22']]])
      for (const br of [0, 6000, 20000]) __G.push([p + ' br' + br, await __synthG(p, L, R, T, B, b, br)]);
  };
  // compara la medida general (measureCentering ×2, como autoFrame) con medirAgregado
  window.__runG = async () => {
    const P = f => ({ lr: f.iL / (f.iL + f.iR) * 100, tb: f.iT / (f.iT + f.iB) * 100 });
    const E = (f, t) => Math.max(Math.abs(P(f).lr - t.lr), Math.abs(P(f).tb - t.tb));
    const lines = [], st = { gen: [], genOK: [], ag: [], agOK: [] };
    for (const [nm, card] of __G) for (const bg of ['negro', 'madera']) for (const deg of [0, 7]) {
      const ph = await __photo(card.im, bg, deg, { seed: deg + bg.length * 31 });
      const q = detectCardQuad(ph.data, 1200, 1600, true), pts = bestCardQuad(ph.data, 1200, 1600, q, null).pts;
      if (!pts) { lines.push(`${nm} ${bg} ${deg} NODET`); continue; }
      const base = new Uint8ClampedArray(warpImage(ph.data, 1200, 1600, pts)), ms = [];
      for (const [gs, tol] of [[detectFrame(base), 2], [FRAME_FALLBACK, 3.5]]) { if (!gs) continue; const m = measureCentering(ph.data, 1200, 1600, pts, gs, tol, 0, true); if (m && Object.values(m.frame).every(v => v > 0.8 && v < 20)) ms.push(m); }
      const coh = m => m.coherente !== false && Math.abs((m.frame.iL + m.frame.iR) * 0.63 - (m.frame.iT + m.frame.iB) * 0.88) <= 0.6;
      const estable = ms.length === 2 && E(ms[0].frame, P(ms[1].frame)) <= 1 && coh(ms[0]);
      const ag = medirAgregado(ph.data, 1200, 1600, pts);
      const eg = ms.length ? E(ms[0].frame, card.truth) : 99, ea = ag ? E(ag.frame, card.truth) : 99;
      st.gen.push(eg); if (estable) st.genOK.push(eg); st.ag.push(ea); if (ag && ag.seguro) st.agOK.push(ea);
      lines.push(`${nm} ${bg} ${deg}: general ${eg.toFixed(1)}${estable ? '✓' : ''} · lado entero ${ea.toFixed(1)}${ag && ag.seguro ? '✓' : ''}`);
    }
    const sm = a => a.length ? `n${a.length} media ${(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2)} máx ${Math.max(...a).toFixed(1)} >2:${a.filter(x => x > 2).length}` : '—';
    return [`general ${sm(st.gen)} | segura ${sm(st.genOK)}`, `lado entero ${sm(st.ag)} | segura ${sm(st.agOK)}`, ...lines].join('\n');
  };
})();
