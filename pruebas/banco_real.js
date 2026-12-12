// Banco de FOTOS REALES (anuncios públicos de eBay, guardadas solo en .local_test/reales/, no se publican).
// Cada foto pasa por el camino real de la app (procesarFoto). Se guarda, por receptor local (puerto 8767),
// una miniatura con lo que encontró la app: el contorno (verde) y, si muestra centrado, el marco medido (magenta).
// Uso (en movil.html servido en localhost):  await import('/pruebas/banco_real.js'); await __runR();
(() => {
  const RECEPTOR = 'http://localhost:8767/guardar';
  const cargar = src => new Promise((ok, mal) => { const im = new Image(); im.onload = () => ok(im); im.onerror = mal; im.src = src; });
  const datos = im => {
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    return { data: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height };
  };
  // punto del marco (en % de la carta enderezada) llevado a la foto con el cuadrilátero
  const enFoto = (q, u, v) => {
    const [a, b, c, d] = q;   // TL TR BR BL
    const top = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], bot = [d[0] + (c[0] - d[0]) * u, d[1] + (c[1] - d[1]) * u];
    return [top[0] + (bot[0] - top[0]) * v, top[1] + (bot[1] - top[1]) * v];
  };
  const miniatura = async (im, r, nombre, rotulo) => {
    const S = 520 / Math.max(im.naturalWidth, im.naturalHeight);
    const c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * S); c.height = Math.round(im.naturalHeight * S) + 22;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(im, 0, 22, c.width, c.height - 22);
    x.fillStyle = '#c00'; x.font = 'bold 14px sans-serif'; x.fillText(rotulo, 3, 16);
    const P = p => [p[0] * S, p[1] * S + 22];
    if (r && r.pts) {
      x.strokeStyle = '#0f0'; x.lineWidth = 2; x.beginPath(); r.pts.map(P).forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.stroke();
      const L = r.lado, f = L && L.frame;
      if (f && f.iL != null) {
        // marco en % de la carta enderezada: magenta = la app lo muestra; amarillo = lo midió pero no lo muestra
        const u1 = f.iL / 100, u2 = 1 - f.iR / 100, v1 = f.iT / 100, v2 = 1 - f.iB / 100;
        x.strokeStyle = L.frameAuto && !L.incoherente ? '#f0f' : '#fd0'; x.lineWidth = 1.5; x.beginPath();
        [[u1, v1], [u2, v1], [u2, v2], [u1, v2]].map(([u, v]) => P(enFoto(r.pts, u, v))).forEach((p, i) => i ? x.lineTo(...p) : x.moveTo(...p)); x.closePath(); x.stroke();
      }
    }
    const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
    await fetch(`${RECEPTOR}?carpeta=revision&nombre=${nombre}`, { method: 'POST', body: b });
  };
  window.__runR = async (filtro = {}) => {
    const lista = await (await fetch('/.local_test/reales/banco_real.json?' + Date.now())).json();
    const res = [];
    window.__RRprog = 0;
    for (const e of lista) {
      if (filtro.cat && e.cat !== filtro.cat) continue;
      if (filtro.desde != null && e.i < filtro.desde) continue;
      const im = await cargar('/.local_test/reales/' + e.f);
      const { data, w, h } = datos(im);
      let r = null, err = null;
      try { r = __dbgApp.procesarFoto(data, w, h, e.lado); } catch (x) { err = String(x); }
      const L = r && r.lado, f = L && L.frame;
      const P = L && L.res ? { lr: L.res.lr, tb: L.res.tb } : null;
      const muestra = !!(L && L.frameAuto && !L.incoherente);
      const marcas = L ? (L.marks || []).filter(m => !/Centrado|Aviso/.test(m.tipo || '')).length : 0;
      const ap = L ? approxScore(e.lado === 'front' ? { front: L } : { front: L }) : null;
      const fila = { i: e.i, cat: e.cat, lado: e.lado, funda: e.funda, mano: e.mano, ok: !!r, how: r && r.how, muestra,
        lr: P && +P.lr.toFixed(1), tb: P && +P.tb.toFixed(1), metodo: L && L.metodo, motivo: L && L.motivoSinMedir, seguro: L && L.frameSeguro, dudosos: L && L.frameDudosos, fino: L && L.frameAuto,
        fr: f && f.iL != null ? [f.iL, f.iR, f.iT, f.iB].map(v => +v.toFixed(2)) : null, pts: r && r.pts ? r.pts.map(p => p.map(v => Math.round(v))) : null, marcas, nota: ap && ap.nota, err };
      res.push(fila);
      const rot = `${e.i} ${e.lado === 'back' ? 'D' : 'F'} ${r ? (muestra ? `${fila.lr}/${fila.tb}` : `(${fila.lr}/${fila.tb}) ${fila.motivo || ''}`) : 'NO ENCONTRÓ'} m${marcas}`;
      await miniatura(im, r, String(e.i).padStart(3, '0') + '.jpg', rot);
      window.__RRprog++;
    }
    await fetch(`${RECEPTOR}?carpeta=revision&nombre=resultados.json`, { method: 'POST', body: JSON.stringify(res) });
    window.__RRres = res;
    const n = res.length, enc = res.filter(x => x.ok).length, mu = res.filter(x => x.muestra).length;
    return `fotos ${n} · encontró ${enc} · muestra centrado ${mu} · con marcas ${res.filter(x => x.marcas).length}`;
  };
})();
