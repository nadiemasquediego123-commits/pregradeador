// Interfaz del pre-gradeador por lotes. Usa las funciones de core.js.
// La misma lógica sirve para la versión de computadora (index.html) y la de celular (movil.html).
// Las fotos viven solo en memoria. En disco solo se guardan números, veredictos y la identificación de la carta.

if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const vid = $('vid');
  const cv = $('cv'), ctx = cv.getContext('2d');          // foto completa: vista y esquinas arrastrables
  const wc = $('wc'), wctx = wc.getContext('2d');         // carta enderezada: marco arrastrable
  const fz = document.createElement('canvas'), fctx = fz.getContext('2d'); // foto completa, solo memoria
  wc.width = W; wc.height = H;

  const KEY = 'pregrade_lotes_v2';
  const FRAME0 = { iL: 6, iR: 6, iT: 8, iB: 19 };
  let cards = JSON.parse(localStorage.getItem(KEY) || '[]');
  let curId = cards.length ? cards[cards.length - 1].id : null;
  let side = 'front';
  let stream = null, frozen = false, pts = [], drag = -1, fdrag = null;
  let names = [], lastTerm = '', searchTimer = null, searchSeq = 0;
  const baseMem = {};   // `${id}:${side}` -> Uint8ClampedArray (solo memoria)

  const cur = () => cards.find(c => c.id === curId) || null;
  const save = () => localStorage.setItem(KEY, JSON.stringify(cards));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = v => v.toFixed(1) + '%';
  const setStep = t => { $('step').textContent = t; };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const toView = (x, y) => [x * cv.width / fz.width, y * cv.height / fz.height];
  const toFz = (x, y) => [x * fz.width / cv.width, y * fz.height / cv.height];
  const identText = id => `${id.name} · ${id.number}${id.printedTotal ? '/' + id.printedTotal : ''} · ${id.setName}`;

  function readSliders() { return { iL: +$('iL').value, iR: +$('iR').value, iT: +$('iT').value, iB: +$('iB').value }; }
  function writeSliders(f) { ['iL', 'iR', 'iT', 'iB'].forEach(id => { $(id).value = f[id]; $(id + 'v').textContent = f[id]; }); }
  function pxFrame(f) { return { l: f.iL * W / 100, r: f.iR * W / 100, t: f.iT * H / 100, b: f.iB * H / 100 }; }

  // ----- Lotes -----

  function makeCard(name) {
    return { id: Date.now().toString(36), nombre: name, fecha: new Date().toISOString().slice(0, 16).replace('T', ' '), sides: { front: null, back: null } };
  }

  function newCard() {
    const c = makeCard($('nombre').value.trim() || `Carta ${cards.length + 1}`);
    cards.push(c); curId = c.id;
    $('nombre').value = '';
    save(); selectSide('front'); startCam();
  }

  function selectCard(id) { curId = id; selectSide('front'); }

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
    writeSliders(ent ? ent.frame : FRAME0);
    drawWarp();
    if (!ent) setStep(`Captura el ${s === 'front' ? 'frente' : 'dorso'} de "${c.nombre}".`);
    else if (!baseMem[c.id + ':' + s]) setStep('Lado guardado. Repite la foto de este lado si quieres volver a medirlo.');
    refreshAll();
  }

  // ----- Cámara (imagen completa, sin recorte) -----

  async function startCam() {
    if (!cur()) { setStep('Crea una carta o elige una del buscador primero.'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      vid.srcObject = stream;
      await vid.play();
      frozen = false;
      vid.hidden = false; cv.hidden = true;
      $('capture').disabled = false;
      setStep(`Encuadra TODA la carta en la imagen (incluido el borde) y pulsa Capturar.`);
    } catch (e) {
      setStep(`No se pudo abrir la cámara (${e.name}). Usa "Elegir foto" como alternativa.`);
    }
  }

  function stopCam() {
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    vid.srcObject = null;
  }

  function captureFrame() {
    if (!stream) return;
    fz.width = vid.videoWidth; fz.height = vid.videoHeight;
    fctx.drawImage(vid, 0, 0, fz.width, fz.height);
    stopCam();
    frozen = true;
    vid.hidden = true; cv.hidden = false;
    $('capture').disabled = true;
    autoDetect();
  }

  // Detecta la carta; si no la distingue, usa una carta centrada por defecto que puedes arrastrar.
  function autoDetect() {
    const data = fctx.getImageData(0, 0, fz.width, fz.height).data;
    const box = detectCardBox(data, fz.width, fz.height);
    pts = box || defaultCorners(fz.width, fz.height);
    showFrozen();
    processSide();
    setStep(box
      ? 'Carta detectada. Si alguna esquina no coincide con el borde real, arrástrala hasta ponerla.'
      : 'No detecté la carta sola. Arrastra las 4 esquinas rojas hasta los bordes de la carta.');
  }

  function showFrozen() {
    const scale = Math.min(1, 900 / fz.width);
    cv.width = Math.round(fz.width * scale); cv.height = Math.round(fz.height * scale);
    ctx.drawImage(fz, 0, 0, cv.width, cv.height);
    if (pts.length !== 4) return;
    ctx.strokeStyle = '#22c55e'; ctx.lineWidth = Math.max(2, cv.width / 300); ctx.beginPath();
    pts.forEach(([x, y], i) => { const p = toView(x, y); i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); });
    ctx.closePath(); ctx.stroke();
    const r = Math.max(10, cv.width / 60);
    ctx.fillStyle = '#ef4444'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
    pts.forEach(([x, y]) => { const p = toView(x, y); ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); });
  }

  function cvPoint(e) { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; }

  // Arrastrar las esquinas sobre la foto completa.
  cv.addEventListener('pointerdown', e => {
    if (!frozen || pts.length !== 4) return;
    const [x, y] = cvPoint(e);
    let best = -1, bd = Infinity;
    pts.forEach((q, i) => { const v = toView(q[0], q[1]); const d = Math.hypot(v[0] - x, v[1] - y); if (d < bd) { bd = d; best = i; } });
    if (bd <= Math.max(60, cv.width / 12)) { drag = best; cv.setPointerCapture(e.pointerId); e.preventDefault(); }
  });
  cv.addEventListener('pointermove', e => {
    if (drag < 0) return;
    const [x, y] = cvPoint(e);
    pts[drag] = toFz(x, y);
    showFrozen();
  });
  cv.addEventListener('pointerup', () => { if (drag < 0) return; drag = -1; processSide(); });
  cv.addEventListener('pointercancel', () => { drag = -1; });

  // Analiza el lado actual con las esquinas actuales.
  function processSide() {
    const c = cur();
    if (!c || pts.length !== 4 || !fz.width) return;
    const data = fctx.getImageData(0, 0, fz.width, fz.height).data;
    const base = new Uint8ClampedArray(warpImage(data, fz.width, fz.height, pts));
    const frame = readSliders();
    c.sides[side] = { res: analyze(base, pxFrame(frame)), quality: qualityCheck(base), frame };
    baseMem[c.id + ':' + side] = base;
    save();
    drawWarp();
    refreshAll();
  }

  // Carta enderezada con el marco de la ilustración. Puedes arrastrar sus 4 líneas.
  function frameHandles() {
    const f = pxFrame(readSliders());
    return { L: [f.l, H / 2], R: [W - f.r, H / 2], T: [W / 2, f.t], B: [W / 2, H - f.b] };
  }

  function drawWarp() {
    const c = cur();
    const base = c && baseMem[c.id + ':' + side];
    if (!base) { wctx.clearRect(0, 0, W, H); return; }
    wctx.putImageData(new ImageData(base, W, H), 0, 0);
    const f = pxFrame(readSliders());
    wctx.strokeStyle = '#22c55e'; wctx.lineWidth = 3;
    wctx.strokeRect(f.l, f.t, W - f.l - f.r, H - f.t - f.b);
    const hs = frameHandles();
    wctx.fillStyle = '#22c55e'; wctx.strokeStyle = '#111'; wctx.lineWidth = 3;
    Object.values(hs).forEach(([x, y]) => { wctx.beginPath(); wctx.arc(x, y, 14, 0, Math.PI * 2); wctx.fill(); wctx.stroke(); });
  }

  function wcPoint(e) { const r = wc.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; }

  function setFrame(f, persist) {
    writeSliders(f);
    const c = cur(), ent = c && c.sides[side];
    if (!ent) return;
    ent.frame = f;
    const base = baseMem[c.id + ':' + side];
    if (base) ent.res = analyze(base, pxFrame(f));
    drawWarp();
    if (persist) save();
    refreshAll();
  }

  wc.addEventListener('pointerdown', e => {
    const c = cur();
    if (!c || !c.sides[side]) return;
    const [x, y] = wcPoint(e);
    const hs = frameHandles();
    let best = null, bd = Infinity;
    for (const k of Object.keys(hs)) { const d = Math.hypot(hs[k][0] - x, hs[k][1] - y); if (d < bd) { bd = d; best = k; } }
    if (bd <= 60) { fdrag = best; wc.setPointerCapture(e.pointerId); e.preventDefault(); }
  });
  wc.addEventListener('pointermove', e => {
    if (!fdrag) return;
    const [x, y] = wcPoint(e);
    const f = readSliders();
    if (fdrag === 'L') f.iL = clamp(x / W * 100, 0, 20);
    if (fdrag === 'R') f.iR = clamp((W - x) / W * 100, 0, 20);
    if (fdrag === 'T') f.iT = clamp(y / H * 100, 0, 20);
    if (fdrag === 'B') f.iB = clamp((H - y) / H * 100, 0, 25);
    setFrame(f, false);
  });
  wc.addEventListener('pointerup', () => { if (!fdrag) return; fdrag = null; save(); });

  ['iL', 'iR', 'iT', 'iB'].forEach(id => {
    $(id).addEventListener('input', () => { $(id + 'v').textContent = $(id).value; setFrame(readSliders(), true); });
  });

  // ----- Buscador tipo PriceCharting: nombres -> impresiones con número -----

  const FIELDS = 'id,name,number,rarity,set,images';

  // Reintenta: la API a veces responde 500 y luego funciona.
  async function fetchJSON(url) {
    let last = null;
    for (let k = 0; k < 3; k++) {
      try {
        const r = await fetch(url);
        if (r.ok) return await r.json();
        last = new Error('HTTP ' + r.status);
      } catch (e) { last = e; }
      await new Promise(s => setTimeout(s, 1000 * (k + 1)));
    }
    throw last;
  }

  function setSug(html) { $('sugerencias').innerHTML = html; }

  function renderNames() {
    if (!names.length) {
      setSug(`<p class="muted">Sin resultados para “${esc(lastTerm)}”.</p>
        <button id="usarTexto" class="sec">Usar “${esc(lastTerm)}” como nombre</button>`);
      $('usarTexto').onclick = () => { if (!cur()) { const c = makeCard(lastTerm); cards.push(c); curId = c.id; save(); } cur().nombre = lastTerm; save(); refreshAll(); $('buscar').value = ''; setSug(''); };
      return;
    }
    setSug(names.map((n, i) => `<div class="sug" data-i="${i}"><strong>${esc(n.name)}</strong></div>`).join(''));
    $('sugerencias').querySelectorAll('.sug').forEach(el => el.onclick = () => loadPrintings(names[+el.dataset.i].name));
  }

  function searchNames(term) {
    lastTerm = term;
    const q = buildCardQuery(term);
    const seq = ++searchSeq;
    if (!q) { names = []; setSug(''); return; }
    setSug('<p class="muted">Buscando…</p>');
    fetchJSON(`${CARD_API}?q=${encodeURIComponent(q)}&pageSize=100&select=${FIELDS}`)
      .then(j => {
        if (seq !== searchSeq) return;
        names = sortNames(uniqueNames((j.data || []).map(mapCard)), term);
        renderNames();
      })
      .catch(() => setSug('<p class="muted">La base de cartas no responde ahora. Espera unos segundos y vuelve a escribir.</p>'));
  }

  // Todas las impresiones de un nombre exacto, con su número y set.
  function loadPrintings(name) {
    setSug('<p class="muted">Cargando impresiones de ' + esc(name) + '…</p>');
    const exact = name.replace(/["*:]/g, '');
    fetchJSON(`${CARD_API}?q=${encodeURIComponent(`name:"${exact}"`)}&pageSize=250&select=${FIELDS}`)
      .then(j => {
        const list = sortPrintings((j.data || []).map(mapCard).filter(c => c.name === name));
        setSug(`<div class="sug"><button id="volver" class="sec">← Otros nombres</button></div>` +
          list.map((c, i) => `<div class="sug" data-i="${i}">
            ${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : ''}
            <div><strong>${esc(c.number)}${c.printedTotal ? '/' + c.printedTotal : ''}</strong> · ${esc(c.setName)}<br>
            <span class="muted">${esc(c.name)}${c.rarity ? ' · ' + esc(c.rarity) : ''}</span></div></div>`).join(''));
        $('volver').onclick = () => renderNames();
        $('sugerencias').querySelectorAll('.sug[data-i]').forEach(el => el.onclick = () => chooseCard(list[+el.dataset.i]));
      })
      .catch(() => setSug('<p class="muted">No pude cargar las impresiones. Intenta de nuevo.</p>'));
  }

  function chooseCard(id) {
    if (!cur()) { const c = makeCard(id.name); cards.push(c); curId = c.id; }
    const c = cur();
    c.ident = id;
    c.nombre = identText(id);
    $('buscar').value = '';
    setSug(''); names = [];
    save(); refreshAll();
    setStep(`Carta identificada: ${identText(id)}. Ahora captura el frente y el dorso.`);
  }

  $('buscar').addEventListener('input', e => {
    clearTimeout(searchTimer);
    const term = e.target.value;
    searchTimer = setTimeout(() => searchNames(term), 350);
  });

  // ----- Botones -----

  $('capture').onclick = captureFrame;
  $('start').onclick = startCam;
  $('detect').onclick = () => { if (frozen) autoDetect(); else setStep('Primero captura la foto.'); };
  $('retake').onclick = () => {
    frozen = false; pts = []; drag = -1;
    const c = cur();
    if (c) { c.sides[side] = null; delete baseMem[c.id + ':' + side]; save(); }
    wctx.clearRect(0, 0, W, H);
    cv.hidden = true;
    startCam();
  };
  $('file').onchange = e => {
    const f = e.target.files[0];
    if (!f || !cur()) return;
    const im = new Image();
    im.onload = () => {
      stopCam();
      fz.width = im.width; fz.height = im.height;
      fctx.drawImage(im, 0, 0);
      frozen = true; vid.hidden = true; cv.hidden = false;
      autoDetect();
      e.target.value = '';
    };
    im.src = URL.createObjectURL(f);
  };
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
    const techo = g.techo === null ? '—' : (g.etiqueta || `${g.techo}`);
    return `
      <p><strong>Confirmado por la foto:</strong> ${esc(conf)}<br>
         <strong>Techo posible:</strong> ${esc(techo)} <span class="muted">(si la superficie y los detalles que la foto no ve están perfectos)</span></p>
      <table><tr><th>Criterio</th><th>Medida</th><th>Requisito</th><th>Cumple</th></tr>${filas}</table>
      <p class="muted">${esc(g.nota)}</p>`;
  }

  function renderRes() {
    const c = cur();
    $('aprox').innerHTML = '';
    if (!c) { $('gate').innerHTML = '<p>Crea una carta o elige una del buscador para empezar.</p>'; $('psa').innerHTML = ''; $('bgs').innerHTML = ''; if ($('cgc')) $('cgc').innerHTML = ''; $('defs').innerHTML = ''; return; }
    const ok = b => b ? '✔' : '✘';
    const lista = `<ul class="checks">
      <li>${ok(c.ident)} Carta identificada${c.ident ? ': ' + esc(identText(c.ident)) : ' (usa el buscador)'}</li>
      <li>${ok(c.sides.front)} Frente capturado</li>
      <li>${ok(c.sides.back)} Dorso capturado (obligatorio para PSA y Beckett)</li>
    </ul>`;
    const issues = [...(c.sides.front ? c.sides.front.quality.issues : []), ...(c.sides.back ? c.sides.back.quality.issues : [])];
    if (!c.sides.front) { $('gate').innerHTML = `<p><strong>${esc(c.nombre)}</strong></p>${lista}`; $('psa').innerHTML = ''; $('bgs').innerHTML = ''; if ($('cgc')) $('cgc').innerHTML = ''; $('defs').innerHTML = ''; return; }
    if (issues.length) {
      $('gate').innerHTML = `<p><strong>${esc(c.nombre)}</strong></p>${lista}
        <div class="big" style="color:#fbbf24">REPETIR FOTO</div>
        <ul>${issues.map(i => `<li>${esc(i.msg)}</li>`).join('')}</ul>`;
      $('psa').innerHTML = ''; $('bgs').innerHTML = ''; if ($('cgc')) $('cgc').innerHTML = ''; $('defs').innerHTML = ''; return;
    }
    const rec = recomendacion(gradePSA(c.sides), gradeBGS(c.sides), gradeCGC(c.sides));
    const recColor = { enviar: '#22c55e', dudosa: '#fbbf24', no: '#ef4444', falta: '#999' }[rec.estado];
    $('gate').innerHTML = `<p><strong>${esc(c.nombre)}</strong></p>${lista}
      <div class="big" style="color:${recColor}">${esc(rec.titulo)}</div>
      <p><strong>Qué hacer ahora</strong></p>
      <ol>${rec.pasos.map(x => `<li>${esc(x)}</li>`).join('')}</ol>
      <p class="muted">Criterios no oficiales: salen de ~105 h de videos de coleccionistas, no de las webs de PSA, Beckett o CGC.</p>`;
    const ap = approxScore(c.sides);
    const p = ap.partes;
    $('aprox').innerHTML = `<h4>Nota aproximada (estilo CardGrader)</h4>
      <div class="big">${ap.nota.toFixed(1)} <span class="muted">rango ${ap.rango[0].toFixed(1)}–${ap.rango[1].toFixed(1)}</span></div>
      <p class="muted">Estimación propia con decimales. <strong>No es una nota de PSA ni de Beckett</strong>, ni la de CardGrader. ${ap.sinDorso ? 'Sin dorso el rango es más amplio.' : ''}</p>
      <table><tr><th>Medida</th><th>Nota</th></tr>
        <tr><td>Centrado (peor cara)</td><td>${p.centrado.toFixed(1)}</td></tr>
        <tr><td>Esquinas</td><td>${p.esquinas.toFixed(1)}</td></tr>
        <tr><td>Bordes</td><td>${p.bordes.toFixed(1)}</td></tr>
        <tr><td>Superficie</td><td>${p.superficie.toFixed(1)}</td></tr></table>`;
    $('psa').innerHTML = `<h4>PSA</h4>${gradeTable(gradePSA(c.sides))}`;
    $('bgs').innerHTML = `<h4>Beckett (BGS)</h4>${gradeTable(gradeBGS(c.sides))}`;
    if ($('cgc')) $('cgc').innerHTML = `<h4>CGC</h4>${gradeTable(gradeCGC(c.sides))}`;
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
    const fmt = g => g ? `${g.confirmado ?? '—'} / ${g.techo ?? '—'}` : '—';
    const rows = [...cards].reverse().map(c => {
      const ok = c.sides.front && !c.sides.front.quality.issues.length;
      return `<tr class="${c.id === curId ? 'sel' : ''}" data-id="${c.id}">
        <td>${esc(c.nombre)}</td><td>${fmt(ok ? gradePSA(c.sides) : null)}</td><td>${fmt(ok ? gradeBGS(c.sides) : null)}</td></tr>`;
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
      nombre: c.nombre, fecha: c.fecha, carta: c.ident || null,
      psa: c.sides.front ? gradePSA(c.sides) : null,
      beckett: c.sides.front ? gradeBGS(c.sides) : null,
      cgc: c.sides.front ? gradeCGC(c.sides) : null,
    }));
    download('pregrade_lote.json', JSON.stringify(out, null, 2), 'application/json');
  };
  $('exportCsv').onclick = () => {
    const head = ['nombre', 'fecha', 'PSA_confirmado', 'PSA_techo', 'BGS_confirmado', 'BGS_techo', 'CGC_confirmado', 'CGC_techo', 'centrado_frente_pct', 'centrado_dorso_pct'];
    const lines = cards.filter(c => c.sides.front).map(c => {
      const p = gradePSA(c.sides), g = gradeBGS(c.sides), k = gradeCGC(c.sides);
      const f = c.sides.front, b = c.sides.back;
      return [c.nombre, c.fecha, p.confirmado ?? '', p.techo ?? '', g.confirmado ?? '', g.techo ?? '', k.confirmado ?? '', k.techo ?? '',
        Math.max(f.res.lr, f.res.tb).toFixed(1), b ? Math.max(b.res.lr, b.res.tb).toFixed(1) : ''
      ].map(x => `"${String(x).replace(/"/g, '""')}"`).join(',');
    });
    download('pregrade_lote.csv', [head.join(','), ...lines].join('\n'), 'text/csv');
  };

  // Arranque.
  writeSliders(FRAME0);
  if (cur()) selectSide(side); else refreshAll();
  setStep(cur() ? 'Continúa con la carta actual o elige otra.' : 'Busca la carta por nombre o pulsa "Nueva carta".');
}
