// Interfaz del pre-gradeador por lotes. Usa las funciones de core.js.
// La misma lógica sirve para la versión de computadora (index.html) y la de celular (movil.html).
// Las fotos viven solo en memoria. En disco solo se guardan números y veredictos.

if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const vid = $('vid'), ov = $('ov'), octx = ov.getContext('2d');
  const cv = $('cv'), ctx = cv.getContext('2d');          // foto congelada (vista)
  const wc = $('wc'), wctx = wc.getContext('2d');         // carta enderezada
  const fz = document.createElement('canvas'), fctx = fz.getContext('2d'); // foto completa, solo memoria
  wc.width = W; wc.height = H;

  const KEY = 'pregrade_lotes_v2';
  const DEFAULT_FRAME = { iL: 6, iR: 6, iT: 8, iB: 19 };
  let cards = JSON.parse(localStorage.getItem(KEY) || '[]');
  let curId = cards.length ? cards[cards.length - 1].id : null;
  let side = 'front';
  let stream = null, guide = null, frozen = false, tapping = false, pts = [];
  const baseMem = {};   // `${id}:${side}` -> Uint8ClampedArray (solo memoria, nunca se guarda)

  const cur = () => cards.find(c => c.id === curId) || null;
  const save = () => localStorage.setItem(KEY, JSON.stringify(cards));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = v => v.toFixed(1) + '%';
  const setStep = t => { $('step').textContent = t; };
  const toView = (x, y) => [x * cv.width / fz.width, y * cv.height / fz.height];
  const toFz = (x, y) => [x * fz.width / cv.width, y * fz.height / cv.height];

  function readSliders() { return { iL: +$('iL').value, iR: +$('iR').value, iT: +$('iT').value, iB: +$('iB').value }; }
  function writeSliders(f) {
    ['iL', 'iR', 'iT', 'iB'].forEach(id => { $(id).value = f[id]; $(id + 'v').textContent = f[id]; });
  }
  function pxFrame(f) { return { l: f.iL * W / 100, r: f.iR * W / 100, t: f.iT * H / 100, b: f.iB * H / 100 }; }

  // ----- Lotes -----

  function newCard() {
    const name = $('nombre').value.trim() || `Carta ${cards.length + 1}`;
    const c = { id: Date.now().toString(36), nombre: name, fecha: new Date().toISOString().slice(0, 16).replace('T', ' '), sides: { front: null, back: null } };
    cards.push(c);
    curId = c.id;
    $('nombre').value = '';
    save();
    selectSide('front');
    startCam();
  }

  function selectCard(id) {
    curId = id;
    $('cardName').value = cur().nombre;
    selectSide('front');
  }

  function deleteCard(id) {
    const c = cards.find(x => x.id === id);
    if (!c || !confirm(`¿Borrar "${c.nombre}"?`)) return;
    cards = cards.filter(x => x.id !== id);
    delete baseMem[id + ':front']; delete baseMem[id + ':back'];
    if (curId === id) curId = cards.length ? cards[cards.length - 1].id : null;
    save(); refreshAll();
  }

  function selectSide(s) {
    side = s;
    $('sideFront').classList.toggle('on', s === 'front');
    $('sideBack').classList.toggle('on', s === 'back');
    const c = cur();
    if (!c) { wctx.clearRect(0, 0, W, H); refreshAll(); return; }
    const ent = c.sides[s];
    writeSliders(ent ? ent.frame : DEFAULT_FRAME);
    drawWarp();
    if (!ent) setStep(`Captura el ${s === 'front' ? 'frente' : 'dorso'} de "${c.nombre}".`);
    else if (!baseMem[c.id + ':' + s]) setStep('Lado guardado. Para ajustar el marco, repite la foto de este lado.');
    refreshAll();
  }

  // ----- Cámara -----

  async function startCam() {
    if (!cur()) { setStep('Crea una carta nueva primero.'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      vid.srcObject = stream;
      await vid.play();
      frozen = false;
      vid.hidden = false; cv.hidden = true; ov.hidden = false;
      $('capture').disabled = false;
      setStep(`Alinea el ${side === 'front' ? 'frente' : 'dorso'} dentro del marco verde y pulsa Capturar.`);
      drawGuide();
    } catch (e) {
      setStep(`No se pudo abrir la cámara (${e.name}). Usa "Elegir foto" como alternativa.`);
    }
  }

  function stopCam() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    vid.srcObject = null;
  }

  function drawGuide() {
    if (!stream) return;
    const vw = vid.videoWidth, vh = vid.videoHeight;
    if (vw) {
      if (ov.width !== vw || ov.height !== vh) { ov.width = vw; ov.height = vh; }
      const gh = vh * 0.78, gw = gh * 63 / 88;
      guide = { gx: (vw - gw) / 2, gy: (vh - gh) / 2, gw, gh };
      octx.clearRect(0, 0, vw, vh);
      octx.strokeStyle = '#22c55e'; octx.lineWidth = Math.max(3, vw / 300);
      octx.setLineDash([12, 8]); octx.strokeRect(guide.gx, guide.gy, gw, gh); octx.setLineDash([]);
    }
    requestAnimationFrame(drawGuide);
  }

  function captureFrame() {
    if (!stream || !guide) return;
    fz.width = vid.videoWidth; fz.height = vid.videoHeight;
    fctx.drawImage(vid, 0, 0, fz.width, fz.height);
    stopCam();
    frozen = true;
    vid.hidden = true; ov.hidden = true; cv.hidden = false;
    $('capture').disabled = true;
    const g = guide;
    pts = [[g.gx, g.gy], [g.gx + g.gw, g.gy], [g.gx + g.gw, g.gy + g.gh], [g.gx, g.gy + g.gh]];
    showFrozen();
    processSide();
  }

  function showFrozen() {
    const scale = Math.min(1, 900 / fz.width);
    cv.width = Math.round(fz.width * scale); cv.height = Math.round(fz.height * scale);
    ctx.drawImage(fz, 0, 0, cv.width, cv.height);
    ctx.fillStyle = '#ef4444';
    pts.forEach(([x, y]) => { const p = toView(x, y); ctx.beginPath(); ctx.arc(p[0], p[1], 6, 0, Math.PI * 2); ctx.fill(); });
    if (pts.length === 4) {
      ctx.strokeStyle = '#22c55e'; ctx.lineWidth = 2; ctx.beginPath();
      pts.forEach(([x, y], i) => { const p = toView(x, y); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
      ctx.closePath(); ctx.stroke();
    }
  }

  // Analiza el lado actual y lo guarda en la carta activa.
  function processSide() {
    const c = cur();
    if (!c || pts.length !== 4) return;
    const data = fctx.getImageData(0, 0, fz.width, fz.height).data;
    const base = new Uint8ClampedArray(warpImage(data, fz.width, fz.height, pts));
    const frame = readSliders();
    const quality = qualityCheck(base);
    const res = analyze(base, pxFrame(frame));
    c.sides[side] = { res, quality, frame };
    baseMem[c.id + ':' + side] = base;
    save();
    writeSliders(frame);
    drawWarp();
    refreshAll();
    setStep(`${side === 'front' ? 'Frente' : 'Dorso'} analizado. Ajusta el marco si hace falta, o captura el otro lado.`);
  }

  function drawWarp() {
    const c = cur();
    const base = c && baseMem[c.id + ':' + side];
    if (!base) { wctx.clearRect(0, 0, W, H); return; }
    wctx.putImageData(new ImageData(base, W, H), 0, 0);
    const f = pxFrame(readSliders());
    wctx.strokeStyle = '#22c55e'; wctx.lineWidth = 2;
    wctx.strokeRect(f.l, f.t, W - f.l - f.r, H - f.t - f.b);
  }

  // Tocar las esquinas a mano.
  $('tap').onclick = () => {
    if (!frozen) { setStep('Primero captura o elige una foto.'); return; }
    tapping = true; pts = []; showFrozen();
    setStep('Toca las 4 esquinas: superior izquierda, superior derecha, inferior derecha, inferior izquierda.');
  };
  cv.onclick = e => {
    if (!tapping || pts.length >= 4) return;
    const r = cv.getBoundingClientRect();
    pts.push(toFz((e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height));
    showFrozen();
    if (pts.length === 4) { tapping = false; processSide(); }
  };

  $('capture').onclick = captureFrame;
  $('start').onclick = startCam;
  $('retake').onclick = () => {
    frozen = false; pts = []; tapping = false;
    const c = cur();
    if (c) { c.sides[side] = null; delete baseMem[c.id + ':' + side]; save(); }
    wctx.clearRect(0, 0, W, H);
    cv.hidden = true;
    startCam();
  };

  // Elegir foto del dispositivo (alternativa a la cámara en vivo).
  $('file').onchange = e => {
    const f = e.target.files[0];
    if (!f || !cur()) return;
    const im = new Image();
    im.onload = () => {
      stopCam();
      fz.width = im.width; fz.height = im.height;
      fctx.drawImage(im, 0, 0);
      frozen = true; vid.hidden = true; ov.hidden = true; cv.hidden = false;
      guide = { gx: im.width * 0.2, gy: im.height * 0.1, gw: im.width * 0.6, gh: im.height * 0.8 };
      pts = [[guide.gx, guide.gy], [guide.gx + guide.gw, guide.gy], [guide.gx + guide.gw, guide.gy + guide.gh], [guide.gx, guide.gy + guide.gh]];
      showFrozen();
      setStep('Foto cargada. Si la carta no cuadra, pulsa "Ajustar esquinas".');
      processSide();
      e.target.value = '';
    };
    im.src = URL.createObjectURL(f);
  };

  // Marco de la ilustración: recalcula con la foto ya guardada en memoria.
  ['iL', 'iR', 'iT', 'iB'].forEach(id => {
    $(id).addEventListener('input', () => {
      $(id + 'v').textContent = $(id).value;
      const c = cur();
      const ent = c && c.sides[side];
      if (!ent) return;
      ent.frame = readSliders();
      const base = baseMem[c.id + ':' + side];
      if (base) ent.res = analyze(base, pxFrame(ent.frame));
      save(); drawWarp(); refreshAll();
    });
  });

  $('sideFront').onclick = () => selectSide('front');
  $('sideBack').onclick = () => selectSide('back');
  $('newCard').onclick = newCard;
  $('cardName').onchange = e => { const c = cur(); if (c) { c.nombre = e.target.value.trim() || c.nombre; save(); refreshAll(); } };
  $('del').onclick = () => { if (curId) deleteCard(curId); };

  // ----- Resultados: PSA y Beckett en secciones separadas -----

  function gradeTable(g) {
    const filas = g.filas.map(f => `<tr>
      <td>${esc(f.criterio)}</td><td>${esc(f.valor)}</td>
      <td>${esc(f.requisito)}</td>
      <td style="color:${f.ok ? '#22c55e' : '#ef4444'}"><strong>${f.ok ? 'Sí' : 'No'}</strong></td></tr>`).join('');
    const conf = g.confirmado === null ? 'Ninguna nota confirmada por la foto' : `${g.confirmado}`;
    const techo = g.techo === null ? '—' : `${g.techo}`;
    return `
      <p><strong>Confirmado por la foto:</strong> ${esc(conf)}<br>
         <strong>Techo posible:</strong> ${esc(techo)} <span class="muted">(si la superficie y los detalles que la foto no ve están perfectos)</span></p>
      <table><tr><th>Criterio</th><th>Medida</th><th>Requisito</th><th>Cumple</th></tr>${filas}</table>
      <p class="muted">${esc(g.nota)}</p>`;
  }

  function renderRes() {
    const c = cur();
    if (!c) { $('psa').innerHTML = ''; $('bgs').innerHTML = ''; $('gate').innerHTML = '<p>Crea una carta nueva para empezar.</p>'; return; }
    // Primero: calidad de la foto. Si falla, no se muestran notas.
    const issues = [...(c.sides.front ? c.sides.front.quality.issues : []), ...(c.sides.back ? c.sides.back.quality.issues : [])];
    if (!c.sides.front) {
      $('gate').innerHTML = `<p><strong>${esc(c.nombre)}</strong></p><p>Captura el frente para empezar.</p>`;
      $('psa').innerHTML = ''; $('bgs').innerHTML = ''; return;
    }
    if (issues.length) {
      $('gate').innerHTML = `<p><strong>${esc(c.nombre)}</strong></p>
        <div class="big" style="color:#fbbf24">REPETIR FOTO</div>
        <ul>${issues.map(i => `<li>${esc(i.msg)}</li>`).join('')}</ul>`;
      $('psa').innerHTML = ''; $('bgs').innerHTML = ''; return;
    }
    const ok = b => b ? '✔' : '✘';
    const lista = `<ul class="checks">
      <li>${ok(c.ident)} Carta identificada${c.ident ? ': ' + esc(identText(c.ident)) : ' (usa el buscador)'}</li>
      <li>${ok(c.sides.front)} Frente capturado</li>
      <li>${ok(c.sides.back)} Dorso capturado (obligatorio para PSA y Beckett)</li>
    </ul>`;
    $('gate').innerHTML = `<p><strong>${esc(c.nombre)}</strong></p>${lista}`;
    const psa = gradePSA(c.sides), bgs = gradeBGS(c.sides);
    $('psa').innerHTML = `<h4>PSA</h4>${gradeTable(psa)}`;
    $('bgs').innerHTML = `<h4>Beckett (BGS)</h4>${gradeTable(bgs)}`;
    // Errores de cada lado (sin mezclar calificadoras).
    const def = [];
    ['front', 'back'].forEach(k => {
      const s = c.sides[k];
      if (!s) return;
      defects(s.res).forEach(d => def.push({ lado: k === 'front' ? 'Frente' : 'Dorso', ...d }));
    });
    $('defs').innerHTML = def.length
      ? '<ul>' + def.map(d => `<li><strong>${esc(d.lado)} · ${esc(d.tipo)}:</strong> ${esc(d.nota)}</li>`).join('') + '</ul>'
      : '<p>Ningún defecto evidente en las fotos.</p>';
  }

  function renderList() {
    if (!cards.length) { $('list').innerHTML = '<p>Sin cartas todavía.</p>'; return; }
    const rows = [...cards].reverse().map(c => {
      const psa = c.sides.front && !c.sides.front.quality.issues.length ? gradePSA(c.sides) : null;
      const bgs = c.sides.front && !c.sides.front.quality.issues.length ? gradeBGS(c.sides) : null;
      const fmt = g => g ? `${g.confirmado ?? '—'} / ${g.techo ?? '—'}` : '—';
      return `<tr class="${c.id === curId ? 'sel' : ''}" data-id="${c.id}">
        <td>${esc(c.nombre)}</td><td>${fmt(psa)}</td><td>${fmt(bgs)}</td></tr>`;
    }).join('');
    $('list').innerHTML = `<table><tr><th>Carta</th><th>PSA (conf./techo)</th><th>Beckett (conf./techo)</th></tr>${rows}</table>`;
    $('list').querySelectorAll('tr[data-id]').forEach(tr => tr.onclick = () => selectCard(tr.dataset.id));
  }

  function refreshAll() {
    const c = cur();
    $('sideFront').textContent = 'Frente' + (c && c.sides.front ? ` (${c.sides.front.res.overall})` : '');
    $('sideBack').textContent = 'Dorso' + (c && c.sides.back ? ` (${c.sides.back.res.overall})` : '');
    if (c && document.activeElement !== $('cardName')) $('cardName').value = c.nombre;
    renderRes();
    renderList();
    $('cardCount').textContent = `${cards.length} carta(s) en el lote`;
  }

  // ----- Exportar (PSA y Beckett en columnas separadas) -----

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
  }

  $('exportJson').onclick = () => {
    const out = cards.map(c => ({
      nombre: c.nombre, fecha: c.fecha,
      psa: c.sides.front ? gradePSA(c.sides) : null,
      beckett: c.sides.front ? gradeBGS(c.sides) : null,
    }));
    download('pregrade_lote.json', JSON.stringify(out, null, 2), 'application/json');
  };
  $('exportCsv').onclick = () => {
    const head = ['nombre', 'fecha', 'PSA_confirmado', 'PSA_techo', 'BGS_confirmado', 'BGS_techo', 'centrado_frente_pct', 'centrado_dorso_pct'];
    const lines = cards.filter(c => c.sides.front).map(c => {
      const p = gradePSA(c.sides), g = gradeBGS(c.sides);
      const f = c.sides.front, b = c.sides.back;
      return [c.nombre, c.fecha, p.confirmado ?? '', p.techo ?? '', g.confirmado ?? '', g.techo ?? '',
        Math.max(f.res.lr, f.res.tb).toFixed(1), b ? Math.max(b.res.lr, b.res.tb).toFixed(1) : ''
      ].map(x => `"${String(x).replace(/"/g, '""')}"`).join(',');
    });
    download('pregrade_lote.csv', [head.join(','), ...lines].join('\n'), 'text/csv');
  };

  // ----- Buscador de cartas (estilo PriceCharting: escribes unas letras y eliges de la lista) -----

  let searchTimer = null, lastList = [], searchSeq = 0;

  function identText(id) {
    return `${id.name} · ${id.number}${id.printedTotal ? '/' + id.printedTotal : ''} · ${id.setName}`;
  }

  async function searchCards(term) {
    const q = buildCardQuery(term);
    const seq = ++searchSeq;
    if (!q) { lastList = []; $('sugerencias').innerHTML = ''; return; }
    $('sugerencias').innerHTML = '<p class="muted">Buscando…</p>';
    try {
      const url = `${CARD_API}?q=${encodeURIComponent(q)}&pageSize=24&orderBy=name&select=id,name,number,rarity,set,images`;
      const r = await fetch(url);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (seq !== searchSeq) return;          // llegó una búsqueda más nueva
      const t = term.trim().toLowerCase();
      // Primero los nombres que empiezan por lo escrito; el comodín también trae palabras internas (p. ej. "Big Charm").
      lastList = (j.data || []).map(mapCard).sort((a, b) =>
        (b.name.toLowerCase().startsWith(t) ? 1 : 0) - (a.name.toLowerCase().startsWith(t) ? 1 : 0));
      renderSugerencias();
    } catch (e) {
      $('sugerencias').innerHTML = '<p class="muted">No pude consultar la base de cartas. Escribe el nombre a mano en "Nombre de la carta".</p>';
    }
  }

  function renderSugerencias() {
    if (!lastList.length) { $('sugerencias').innerHTML = '<p class="muted">Sin resultados para esas letras.</p>'; return; }
    $('sugerencias').innerHTML = lastList.map((c, i) => `
      <div class="sug" data-i="${i}">
        ${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : ''}
        <div><strong>${esc(c.name)}</strong><br>
          <span class="muted">${esc(c.number)}${c.printedTotal ? '/' + c.printedTotal : ''} · ${esc(c.setName)}</span></div>
      </div>`).join('');
    $('sugerencias').querySelectorAll('.sug').forEach(el => el.onclick = () => chooseCard(lastList[+el.dataset.i]));
  }

  function chooseCard(id) {
    if (!cur()) {                             // crea la carta sin abrir la cámara
      const nueva = { id: Date.now().toString(36), nombre: id.name, fecha: new Date().toISOString().slice(0, 16).replace('T', ' '), sides: { front: null, back: null } };
      cards.push(nueva); curId = nueva.id;
    }
    const c = cur();
    c.ident = id;
    c.nombre = identText(id);
    $('cardName').value = c.nombre;
    $('buscar').value = '';
    $('sugerencias').innerHTML = '';
    lastList = [];
    save(); refreshAll();
    setStep(`Carta identificada: ${id.name}. Ahora captura el frente y el dorso.`);
  }

  $('buscar').addEventListener('input', e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => searchCards(e.target.value), 350);
  });

  // Arranque.
  writeSliders(DEFAULT_FRAME);
  if (cur()) selectSide(side); else refreshAll();
  setStep(cur() ? 'Continúa con la carta actual o crea una nueva.' : 'Pulsa "Nueva carta" para empezar el lote.');
}
