// Banco de fotos "de teléfono" difíciles para probar la detección al SUBIR una foto (solo desarrollo).
// Cargar en movil.html servido en local:  await import('./pruebas/banco_subida.js?'+Date.now())
// window.__hard(img, opts) -> { data, w, h, real (esquinas verdaderas), canvas }
// window.__evalSubida(img, casos) -> errores de esquinas (% de la altura de la carta)
(() => {
  const rndF = seed => { let s = seed || 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

  window.__hard = async function (im, o = {}) {
    const rnd = rndF(o.seed || 11);
    const Wp = o.w || 1600, Hp = o.h || 1200;
    const c = document.createElement('canvas'); c.width = Wp; c.height = Hp;
    const g = c.getContext('2d', { willReadFrequently: true });
    // fondo
    const bg = o.bg || 'tela';
    if (bg === 'tela') { g.fillStyle = '#2c3a4f'; g.fillRect(0, 0, Wp, Hp); g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 6; for (let i = -Hp; i < Wp; i += 38) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + Hp, Hp); g.stroke(); } }
    else if (bg === 'madera') { g.fillStyle = '#8a5a33'; g.fillRect(0, 0, Wp, Hp); for (let y = 0; y < Hp; y += 3) { g.fillStyle = `rgba(60,30,10,${0.05 + rnd() * 0.12})`; g.fillRect(0, y, Wp, 2); } }
    else if (bg === 'blanco') { g.fillStyle = '#e9e6e1'; g.fillRect(0, 0, Wp, Hp); }
    else if (bg === 'negro') { g.fillStyle = '#121214'; g.fillRect(0, 0, Wp, Hp); }
    else { g.fillStyle = bg; g.fillRect(0, 0, Wp, Hp); }
    // objetos alrededor (escritorio): rectángulos de colores, un control, un vaso
    if (o.objetos) for (let i = 0; i < o.objetos; i++) {
      g.save(); g.translate(rnd() * Wp, rnd() * Hp); g.rotate(rnd() * 3);
      g.fillStyle = `hsl(${rnd() * 360},${40 + rnd() * 40}%,${25 + rnd() * 45}%)`;
      g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 18;
      const ww = 120 + rnd() * 300, hh = 60 + rnd() * 200; g.fillRect(-ww / 2, -hh / 2, ww, hh); g.restore();
    }
    // carta en perspectiva
    const ch = (o.fill || 0.75) * Hp, cw = ch * 63 / 88, cx = Wp / 2 + (o.dx || 0) * Wp, cy = Hp / 2 + (o.dy || 0) * Hp;
    const ang = (o.deg || 0) * Math.PI / 180, ca = Math.cos(ang), sa = Math.sin(ang);
    const pj = o.persp || 0;   // fracción de la altura que se mueven las esquinas (teléfono no paralelo)
    const base = [[-cw / 2, -ch / 2], [cw / 2, -ch / 2], [cw / 2, ch / 2], [-cw / 2, ch / 2]];
    const sesgo = [[pj * 0.6, pj * 0.2], [-pj * 0.6, pj * 0.2], [pj * 0.15, -pj * 0.1], [-pj * 0.15, -pj * 0.1]];
    const real = base.map(([u, v], i) => {
      const x = u + sesgo[i][0] * ch, y = v + sesgo[i][1] * ch;
      return [cx + x * ca - y * sa, cy + x * sa + y * ca];
    });
    // sombra de la carta
    g.save(); g.fillStyle = 'rgba(0,0,0,.35)'; g.filter = 'blur(14px)'; g.beginPath(); real.forEach(([x, y], i) => i ? g.lineTo(x + 8, y + 12) : g.moveTo(x + 8, y + 12)); g.closePath(); g.fill(); g.restore();
    // la carta (con esquinas redondeadas) por homografía inversa
    const src = document.createElement('canvas'); src.width = 600; src.height = 838;
    const sg = src.getContext('2d'); sg.beginPath(); sg.roundRect(0, 0, 600, 838, 28); sg.clip(); sg.drawImage(im, 0, 0, 600, 838);
    const sd = sg.getImageData(0, 0, 600, 838).data;
    const Hm = homography(real, [[0, 0], [600, 0], [600, 838], [0, 838]]);
    const xs = real.map(p => p[0]), ys = real.map(p => p[1]);
    const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(Wp - 1, Math.ceil(Math.max(...xs)));
    const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(Hp - 1, Math.ceil(Math.max(...ys)));
    const id = g.getImageData(0, 0, Wp, Hp), d = id.data;
    const gain = o.gain || 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const den = Hm[6] * x + Hm[7] * y + 1, u = (Hm[0] * x + Hm[1] * y + Hm[2]) / den, v = (Hm[3] * x + Hm[4] * y + Hm[5]) / den;
      if (u < 0 || v < 0 || u >= 599 || v >= 837) continue;
      const k = ((v | 0) * 600 + (u | 0)) * 4; if (sd[k + 3] < 128) continue;
      const o2 = (y * Wp + x) * 4; d[o2] = sd[k] * gain; d[o2 + 1] = sd[k + 1] * gain; d[o2 + 2] = sd[k + 2] * gain;
    }
    g.putImageData(id, 0, 0);
    // funda rígida (toploader): rectángulo más grande, claro y con reflejo
    if (o.funda) {
      g.save(); g.translate(cx, cy); g.rotate(ang);
      g.strokeStyle = 'rgba(230,240,255,.55)'; g.lineWidth = 5; g.fillStyle = 'rgba(220,235,255,.10)';
      g.beginPath(); g.roundRect(-cw / 2 - ch * 0.05, -ch / 2 - ch * 0.08, cw + ch * 0.1, ch * 1.13, 10); g.fill(); g.stroke();
      const rf = g.createLinearGradient(-cw / 2, -ch / 2, cw / 2, ch / 2); rf.addColorStop(0.3, 'rgba(255,255,255,0)'); rf.addColorStop(0.45, 'rgba(255,255,255,.25)'); rf.addColorStop(0.55, 'rgba(255,255,255,0)');
      g.fillStyle = rf; g.fillRect(-cw / 2, -ch / 2, cw, ch); g.restore();
    }
    // dedos sujetando la carta por una esquina
    if (o.mano) {
      const [hx, hy] = real[3];
      g.save(); g.fillStyle = '#d9a37f'; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 16;
      g.beginPath(); g.ellipse(hx - ch * 0.03, hy + ch * 0.02, ch * 0.09, ch * 0.05, -0.6, 0, 7); g.fill();
      g.beginPath(); g.ellipse(hx - ch * 0.12, hy + ch * 0.12, ch * 0.14, ch * 0.11, -0.6, 0, 7); g.fill(); g.restore();
    }
    // luz desigual + desenfoque + ruido + JPEG
    const rg = g.createRadialGradient(Wp * 0.25, Hp * 0.2, 50, Wp * 0.5, Hp * 0.5, Wp * 0.9); rg.addColorStop(0, 'rgba(255,255,255,.12)'); rg.addColorStop(1, 'rgba(0,0,0,.25)');
    g.fillStyle = rg; g.fillRect(0, 0, Wp, Hp);
    const c2 = document.createElement('canvas'); c2.width = Wp; c2.height = Hp; const g2 = c2.getContext('2d', { willReadFrequently: true });
    g2.filter = `blur(${o.blur ?? 1.2}px)`; g2.drawImage(c, 0, 0); g2.filter = 'none';
    const id2 = g2.getImageData(0, 0, Wp, Hp), d2 = id2.data;
    for (let i = 0; i < d2.length; i += 4) { const n = (rnd() - 0.5) * (o.noise ?? 12); d2[i] += n; d2[i + 1] += n; d2[i + 2] += n; }
    g2.putImageData(id2, 0, 0);
    const im2 = new Image(); im2.src = c2.toDataURL('image/jpeg', 0.85); await im2.decode(); g2.drawImage(im2, 0, 0);
    return { data: g2.getImageData(0, 0, Wp, Hp).data, w: Wp, h: Hp, real, canvas: c2 };
  };

  // Error de cada esquina en % de la altura de la carta (0 = perfecto).
  window.__err = (pts, real) => {
    if (!pts) return 999;
    const hc = Math.hypot(real[3][0] - real[0][0], real[3][1] - real[0][1]);
    // el orden puede venir girado: el mejor de los 4 giros
    let best = 999;
    for (let r = 0; r < 4; r++) { let m = 0; for (let i = 0; i < 4; i++) { const p = pts[(i + r) % 4], q = real[i]; m = Math.max(m, Math.hypot(p[0] - q[0], p[1] - q[1])); } best = Math.min(best, m); }
    return +(best / hc * 100).toFixed(1);
  };

  window.__CASOS = [
    { n: 'tela recta', bg: 'tela' },
    { n: 'tela girada 12°', bg: 'tela', deg: 12 },
    { n: 'perspectiva', bg: 'madera', persp: 0.06 },
    { n: 'perspectiva+giro', bg: 'tela', persp: 0.05, deg: -8 },
    { n: 'pequeña (35%)', bg: 'madera', fill: 0.35, dx: 0.1 },
    { n: 'escritorio con cosas', bg: 'madera', objetos: 6, fill: 0.55 },
    { n: 'mano en esquina', bg: 'negro', mano: true, fill: 0.6 },
    { n: 'funda rígida', bg: 'negro', funda: true, fill: 0.6 },
    { n: 'mesa blanca', bg: 'blanco', fill: 0.6, deg: 5 },
    { n: 'vertical 3:4', bg: 'tela', w: 1200, h: 1600, fill: 0.6, deg: 20 },
    { n: 'muy grande (4000px)', bg: 'madera', w: 4000, h: 3000, fill: 0.7, persp: 0.03 },
    { n: 'casi llena (92%)', bg: 'negro', fill: 0.92 },
  ];
})();
