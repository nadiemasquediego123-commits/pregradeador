// Banco de SUPERFICIE (solo desarrollo): la carta impresa = su imagen oficial (con un leve corrimiento de
// impresión y otro tono), con defectos conocidos pintados encima (manchas, rayones, marcas claras), o limpia.
// Se fotografía en varias escenas y se compara con la oficial como lo hace la app.
// Cargar: await import('/pruebas/banco_total.js?'+Date.now()); await import('/pruebas/banco_superficie.js?'+Date.now());
//   await __prepS(); console.log(await __runS())
(() => {
  const rndF = s => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const CARTAS = ['swsh/swsh1/138', 'sv/sv03.5/199', 'sm/sm115/60', 'swsh/swsh12.5/160', 'sv/sv03/125', 'xy/xy1/1'];
  const cargar = async path => { const im = new Image(); im.crossOrigin = 'anonymous'; im.src = `https://assets.tcgdex.net/en/${path}/high.png`; await im.decode(); return im; };
  const DEF = {
    limpia: () => [],
    mancha: (g, r) => { const x = 140 + r() * 350, y = 200 + r() * 480, rad = 9 + r() * 10; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(90,60,30,.55)'); gr.addColorStop(1, 'rgba(90,60,30,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); return [{ tipo: 'mancha', x: x / 630, y: y / 880 }]; },
    rayon: (g, r) => { const x = 120 + r() * 300, y = 180 + r() * 450, a = r() * 3, L = 90 + r() * 120; g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); return [{ tipo: 'rayón', x: (x + Math.cos(a) * L / 2) / 630, y: (y + Math.sin(a) * L / 2) / 880, seg: [x / 630, y / 880, (x + Math.cos(a) * L) / 630, (y + Math.sin(a) * L) / 880] }]; },
    rayonFino: (g, r) => { const x = 120 + r() * 300, y = 180 + r() * 450, a = r() * 3, L = 60 + r() * 80; g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); return [{ tipo: 'rayón', x: (x + Math.cos(a) * L / 2) / 630, y: (y + Math.sin(a) * L / 2) / 880, seg: [x / 630, y / 880, (x + Math.cos(a) * L) / 630, (y + Math.sin(a) * L) / 880] }]; },
    marcaClara: (g, r) => { const x = 140 + r() * 350, y = 200 + r() * 480; g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(x, y, 7, 5, r() * 3, 0, 7); g.fill(); return [{ tipo: 'marca clara', x: x / 630, y: y / 880 }]; },
  };
  window.__ESCS = [
    { n: 'negro', bg: 'negro', fill: 0.72 },
    { n: 'madera girada', bg: 'madera', fill: 0.68, deg: 4 },
    { n: 'gris funda', bg: 'gris', fill: 0.68, funda: true, deg: -3 },
  ];
  window.__prepS = async () => {
    window.__CS = [];
    let seed = 11;
    for (const path of CARTAS) {
      const of = await cargar(path);
      for (const tipo of Object.keys(DEF)) {
        const r = rndF(seed += 7);
        const c = document.createElement('canvas'); c.width = 630; c.height = 880; const g = c.getContext('2d');
        g.beginPath(); g.roundRect(0, 0, 630, 880, 30); g.clip();
        // impresión: leve corrimiento y tono algo distinto a la imagen oficial
        g.filter = `brightness(${0.95 + r() * 0.1}) saturate(${0.92 + r() * 0.12})`;
        g.drawImage(of, -2 + r() * 4, -2 + r() * 4, 630, 880); g.filter = 'none';
        const verdad = DEF[tipo](g, r);
        const im = new Image(); im.src = c.toDataURL(); await im.decode();
        __CS.push({ nombre: `${path.split('/').pop()} ${tipo}`, path, tipo, im, of, verdad });
      }
    }
    return __CS.length + ' cartas';
  };
  window.__runS = async (f = {}) => {
    const filas = [], tot = { n: 0, limpias: 0, inventadas: 0, conDef: 0, vistos: 0, noConcl: 0 };
    for (const k of __CS) {
      if (f.carta && !k.nombre.includes(f.carta)) continue;
      for (const e of __ESCS) {
        if (f.esc && !e.n.includes(f.esc)) continue;
        const ph = await __fotoT(k.im, { ...e, seed: 9 + k.nombre.length * 5 + e.n.length });
        const r = __dbgApp.superficie(ph.data, ph.w, ph.h, k.of);
        tot.n++;
        if (!r || !r.concluyente) { tot.noConcl++; filas.push(`· ${k.nombre} · ${e.n}: no concluyente (calco ${r && r.alineado}, reflejo ${r && r.reflejo && r.reflejo.toFixed(2)}, ruido ${r && r.ruido})`); continue; }
        // un defecto se da por visto si algo detectado cae a ≤ 4 % de él
        const dSeg = (px, py, [ax, ay, bx, by]) => { const vx = bx - ax, vy = (by - ay) * 880 / 630, wx = px - ax, wy = (py - ay) * 880 / 630, t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / (vx * vx + vy * vy))); return Math.hypot(wx - t * vx, wy - t * vy); };
        const cerca = (d, v) => v.seg ? dSeg(d.x, d.y, v.seg) <= 0.03 : Math.abs(d.x - v.x) <= 0.04 + d.w / 2 && Math.abs(d.y - v.y) <= 0.04 + d.h / 2;
        const vistos = k.verdad.filter(v => r.defectos.some(d => cerca(d, v)));
        const inventados = r.defectos.filter(d => !k.verdad.some(v => cerca(d, v)));
        if (k.tipo === 'limpia') tot.limpias++; else { tot.conDef++; tot.vistos += vistos.length ? 1 : 0; }
        tot.inventadas += inventados.length; if (k.tipo === 'limpia' && inventados.length) tot.limpiasMal = (tot.limpiasMal || 0) + 1;
        const ok = vistos.length === k.verdad.length && !inventados.length;
        if (!f.soloMal || !ok) filas.push(`${ok ? '✅' : '❌'} ${k.nombre} · ${e.n}: vistos ${vistos.length}/${k.verdad.length}, inventados ${inventados.length}${vistos.length ? ' {' + r.defectos.filter(d => k.verdad.some(v => cerca(d, v))).map(d => d.tipo + ' ' + d.nivel + ' f' + d.fuerza + ' p' + d.px).join(', ') + '}' : ''}${inventados.length ? ' [' + inventados.map(d => `${d.tipo} ${(d.x * 100).toFixed(0)},${(d.y * 100).toFixed(0)} f${d.fuerza} p${d.px} ${d.nivel}`).join('; ') + ']' : ''} (calco ${r.alineado}, ruido ${r.ruido})`);
      }
    }
    return `fotos ${tot.n} · no concluyentes ${tot.noConcl} · con defecto vistos ${tot.vistos}/${tot.conDef} · limpias ${tot.limpias} · inventados ${tot.inventadas} (limpias con algo inventado ${tot.limpiasMal || 0})\n` + filas.join('\n');
  };
})();
