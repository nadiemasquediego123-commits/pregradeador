// Interfaz del pre-gradeador: recorrido guiado (carta → frente → dorso → resultado).
// Usa las funciones de core.js. Sirve para index.html (computadora) y movil.html (celular).
// Las fotos viven solo en memoria. En el navegador solo se guardan números y la identificación de la carta.

if (typeof document !== 'undefined') {
  const $ = id => document.getElementById(id);
  const vid = $('vid');
  const cv = $('cv'), ctx = cv.getContext('2d');          // foto completa con esquinas arrastrables
  const wc = $('wc'), wctx = wc.getContext('2d');         // carta enderezada con marco arrastrable
  const fz = document.createElement('canvas'), fctx = fz.getContext('2d'); // foto completa, solo memoria
  wc.width = W; wc.height = H;

  const KEY = 'pregrade_lotes_v2';
  const FRAME0 = FRAME_FALLBACK;
  let cards = JSON.parse(localStorage.getItem(KEY) || '[]');
  let curId = null;
  let side = 'front', step = 1, view = 'inicio';
  let stream = null, frozen = false, pts = [], drag = -1, fdrag = null, fzSide = null, fzCard = null, msgTimer = null;
  let lastTerm = '', searchTimer = null, searchSeq = 0;
  const baseMem = {};   // `${id}:${side}` -> Uint8ClampedArray (solo memoria)

  const cur = () => cards.find(c => c.id === curId) || null;
  const save = () => localStorage.setItem(KEY, JSON.stringify(cards));
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const toView = (x, y) => [x * cv.width / fz.width, y * cv.height / fz.height];
  const toFz = (x, y) => [x * fz.width / cv.width, y * fz.height / cv.height];
  const identText = id => `${id.name} · ${id.number}${id.printedTotal ? '/' + id.printedTotal : ''} · ${id.setName}`;
  const camMsg = t => { $('camMsg').textContent = t; $('camMsg').hidden = !t; };

  function readSliders() { return { iL: +$('iL').value, iR: +$('iR').value, iT: +$('iT').value, iB: +$('iB').value }; }
  function writeSliders(f) { ['iL', 'iR', 'iT', 'iB'].forEach(id => { $(id).value = f[id]; $(id + 'v').textContent = (+f[id]).toFixed(1); }); }
  function pxFrame(f) { return { l: f.iL * W / 100, r: f.iR * W / 100, t: f.iT * H / 100, b: f.iB * H / 100 }; }

  // ----- Navegación -----

  function go(v) {
    view = v;
    ['inicio', 'escanear', 'cartas'].forEach(k => { $('v-' + k).hidden = k !== v; });
    $('tabInicio').classList.toggle('on', v === 'inicio');
    $('tabCartas').classList.toggle('on', v === 'cartas');
    $('atras').hidden = v !== 'escanear';
    $('titulo').textContent = { inicio: 'Pre-gradeador', escanear: 'Revisar carta', cartas: 'Mis cartas' }[v];
    if (v !== 'escanear') { stopCam(); limpiarVacias(); }
    if (v === 'inicio') renderRecientes();
    if (v === 'cartas') { filtro = cards.some(c => c.col) ? 'col' : 'todas'; renderList(); }
    window.scrollTo(0, 0);
  }

  function goStep(n) {
    step = n;
    $('steps').querySelectorAll('div').forEach(d => {
      const s = +d.dataset.s;
      d.className = s < n ? 'done' : s === n ? 'now' : '';
    });
    $('paso1').hidden = n !== 1;
    $('pasoFoto').hidden = !(n === 2 || n === 3);
    $('paso4').hidden = n !== 4;
    if (n === 2 || n === 3) openSide(n === 2 ? 'front' : 'back');
    else stopCam();
    if (n === 1) setTimeout(() => $('buscar').focus(), 50);
    if (n === 4) renderResult();
    window.scrollTo(0, 0);
  }

  function makeCard(name) {
    return { id: Date.now().toString(36), nombre: name, fecha: new Date().toISOString().slice(0, 16).replace('T', ' '), sides: { front: null, back: null } };
  }

  // Quita cartas abandonadas antes de elegirlas o fotografiarlas.
  function limpiarVacias() { cards = cards.filter(c => c.ident || c.sides.front || c.sides.back || c.id === curId && view === 'escanear'); save(); }

  function startScan() {
    curId = null; limpiarVacias();
    const c = makeCard(`Carta ${cards.length + 1}`);
    cards.push(c); curId = c.id; save();
    $('buscar').value = ''; setSug('');
    go('escanear'); goStep(1);
  }

  function openCard(id) {
    curId = id;
    const c = cur();
    go('escanear');
    goStep(c.sides.front ? 4 : 2);
  }

  function deleteCard(id) {
    const c = cards.find(x => x.id === id);
    if (!c || !confirm(`¿Borrar "${c.nombre}"?`)) return;
    cards = cards.filter(x => x.id !== id);
    delete baseMem[id + ':front']; delete baseMem[id + ':back'];
    if (curId === id) curId = null;
    save(); renderList(); renderRecientes();
  }

  // ----- Fotos -----

  function openSide(s) {
    side = s;
    const c = cur();
    if (!c) return;
    const front = s === 'front';
    $('fotoTitulo').textContent = front ? 'Foto del frente' : 'Foto del dorso';
    $('fotoAyuda').textContent = front
      ? 'Pon la carta sobre una mesa oscura, con buena luz y sin reflejos. Que se vea entera, con todo el borde.'
      : 'Dale la vuelta a la carta y tómale una foto igual. El dorso también cuenta para la nota.';
    $('saltarDorso').hidden = front;
    // La foto completa en memoria es de un solo lado: si cambias de lado, se descarta.
    if (fzSide !== s || fzCard !== c.id) { fz.width = 0; pts = []; frozen = false; }
    const ent = c.sides[s];
    writeSliders(ent ? ent.frame : FRAME0);
    if (ent && baseMem[c.id + ':' + s]) { showReview(); return; }
    // Sin foto en memoria: empezar captura.
    frozen = false; pts = [];
    $('modoCaptura').hidden = false; $('modoRevision').hidden = true;
    cv.hidden = true; $('guia').hidden = false;
    $('camBox').classList.add('live');
    fitCam(3, 4);
    startCam();
  }

  // El recuadro de la cámara toma la forma del video y la guía la forma real de la carta (63 x 88 mm),
  // en el mismo lugar que las esquinas por defecto (así lo que encuadras es lo que se analiza).
  let camAR = [3, 4];
  function fitCam(vw, vh) {
    camAR = [vw, vh];
    const box = $('camBox');
    if (!box.classList.contains('live')) return;
    const avail = box.parentElement.clientWidth;
    const maxH = Math.max(300, window.innerHeight * 0.6);
    const w = Math.min(avail, maxH * vw / vh);
    box.style.width = w + 'px'; box.style.height = (w * vh / vw) + 'px';
    const p = defaultCorners(vw, vh), g = $('guia').style;
    g.left = p[0][0] / vw * 100 + '%'; g.top = p[0][1] / vh * 100 + '%';
    g.width = (p[1][0] - p[0][0]) / vw * 100 + '%'; g.height = (p[2][1] - p[1][1]) / vh * 100 + '%';
  }
  function unfitCam() { const b = $('camBox').style; b.width = ''; b.height = ''; }
  window.addEventListener('resize', () => fitCam(camAR[0], camAR[1]));

  async function startCam() {
    $('camVacia').hidden = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      vid.srcObject = stream;
      await vid.play();
      vid.hidden = false;
      fitCam(vid.videoWidth || 3, vid.videoHeight || 4);
      $('capture').disabled = false;
      camMsg('Encuadra la carta dentro del recuadro y toca el botón');
    } catch (e) {
      vid.hidden = true; $('guia').hidden = true;
      $('camVacia').hidden = false; camMsg('');
      $('capture').disabled = true;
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
    autoDetect();
  }

  function autoDetect() {
    fzSide = side; fzCard = curId;
    const data = fctx.getImageData(0, 0, fz.width, fz.height).data;
    let box = detectCardBox(data, fz.width, fz.height);
    if (!plausibleCardBox(box)) box = null;          // si no tiene forma de carta 63x88, no sirve
    const entera = box ? null : fullImageCorners(fz.width, fz.height); // foto ya recortada a la carta
    pts = box || entera || defaultCorners(fz.width, fz.height);
    frozen = true;
    processSide();
    showReview(box ? 'Carta encontrada. Si una esquina roja no cae en el borde, arrástrala.'
      : entera ? 'La foto ya es la carta entera. Si sobra algo, arrastra las esquinas rojas.'
      : 'No encontré la carta sola: arrastra las 4 esquinas rojas a los bordes.');
  }

  function showReview(msg) {
    vid.hidden = true; cv.hidden = false; $('guia').hidden = true; $('camVacia').hidden = true;
    $('camBox').classList.remove('live'); unfitCam();
    $('modoCaptura').hidden = true; $('modoRevision').hidden = false;
    if (fz.width && pts.length === 4) showFrozen();
    else { cv.width = W; cv.height = H; const b = baseMem[curId + ':' + side]; if (b) ctx.putImageData(new ImageData(b, W, H), 0, 0); }
    camMsg(msg || '');
    clearTimeout(msgTimer); msgTimer = setTimeout(() => camMsg(''), 4500); // que no tape las esquinas
    drawWarp();
    renderQuality();
  }

  function renderQuality() {
    const c = cur(), ent = c && c.sides[side];
    if (!ent) { $('calidad').innerHTML = ''; return; }
    const issues = ent.quality.issues;
    const marco = ent.frameAuto === false
      ? `<div class="note mid" style="margin-top:8px"><span>📐</span><div>No vi bien dónde termina el borde de color. Abre <strong>Ajuste fino</strong> y pon el marco verde en el borde interior para que el centrado salga exacto.</div></div>` : '';
    $('calidad').innerHTML = (issues.length
      ? `<div class="note bad"><span>⚠️</span><div><strong>Mejor repite la foto</strong><br>${issues.map(i => esc(i.msg)).join('<br>')}</div></div>`
      : `<div class="note ok"><span>✅</span><div><strong>Foto lista.</strong> Se ve nítida y con buena luz.</div></div>`) + marco;
    $('siguiente').textContent = issues.length ? 'Seguir de todos modos →' : (side === 'front' ? 'Siguiente: el dorso →' : 'Ver mi resultado →');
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

  cv.addEventListener('pointerdown', e => {
    camMsg('');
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
  cv.addEventListener('pointerup', () => { if (drag < 0) return; drag = -1; processSide(); renderQuality(); });
  cv.addEventListener('pointercancel', () => { drag = -1; });

  function processSide() {
    const c = cur();
    if (!c || pts.length !== 4 || !fz.width) return;
    const data = fctx.getImageData(0, 0, fz.width, fz.height).data;
    const base = new Uint8ClampedArray(warpImage(data, fz.width, fz.height, pts));
    // Borde interior detectado solo; si no se distingue, marco típico y aviso para ajustarlo.
    const auto = detectFrame(base);
    const frame = auto || { ...FRAME_FALLBACK };
    writeSliders(frame);
    c.sides[side] = { res: analyze(base, pxFrame(frame)), quality: qualityCheck(base), frame, frameAuto: !!auto };
    baseMem[c.id + ':' + side] = base;
    save();
    drawWarp();
  }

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
    wctx.fillStyle = '#22c55e'; wctx.strokeStyle = '#111'; wctx.lineWidth = 3;
    Object.values(frameHandles()).forEach(([x, y]) => { wctx.beginPath(); wctx.arc(x, y, 14, 0, Math.PI * 2); wctx.fill(); wctx.stroke(); });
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
    $(id).addEventListener('input', () => setFrame(readSliders(), true));
  });

  // ----- Buscador de cartas (nombres → impresiones con número) -----

  const FIELDS = 'id,name,number,rarity,set,images';
  const CHEV = '<span class="chev">›</span>';

  async function fetchJSON(url, tries = 3) {
    let last = null;
    for (let k = 0; k < tries; k++) {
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

  // Respaldo: TCGdex (gratis, sin clave) si pokemontcg.io falla. Tras un fallo se usa directo el respaldo.
  const TCGDEX = 'https://api.tcgdex.net/v2/en';
  let dexSetsCache = null, usarRespaldo = false;
  async function dexSets() {
    if (!dexSetsCache) dexSetsCache = Object.fromEntries((await fetchJSON(TCGDEX + '/sets', 2)).map((s, i) => [s.id, { ...s, orden: i }]));
    return dexSetsCache;
  }
  async function dexCards(filter) {
    const [list, sets] = await Promise.all([fetchJSON(`${TCGDEX}/cards?name=${encodeURIComponent(filter)}`, 2), dexSets()]);
    const orden = c => { const st = sets[c.id.slice(0, c.id.lastIndexOf('-'))]; return st ? st.orden : -1; };
    return [...list].sort((a, b) => orden(b) - orden(a)).map(c => {
      const sid = c.id.slice(0, c.id.lastIndexOf('-'));
      const st = sets[sid] || {};
      return { id: c.id, name: c.name, number: c.localId, printedTotal: st.cardCount ? st.cardCount.official : null,
        setName: st.name || sid, rarity: '', image: c.image ? c.image + '/low.webp' : '' };
    });
  }
  // Busca cartas: primero pokemontcg.io; si falla, TCGdex.
  async function buscarCartas(q, dexFilter, pageSize) {
    if (!usarRespaldo) {
      try { return ((await fetchJSON(`${CARD_API}?q=${encodeURIComponent(q)}&pageSize=${pageSize}&orderBy=-set.releaseDate&select=${FIELDS}`, 2)).data || []).map(mapCard); }
      catch (e) { usarRespaldo = true; }
    }
    return dexCards(dexFilter);
  }

  // Buscador simple: escribes el nombre (y si quieres el número) y ves las cartas con su foto.
  let found = [], shown = 0;
  const PAGE = 24;

  function pickHtml(c, i) {
    return `<button class="pick" data-i="${i}">
      ${c.image ? `<img src="${esc(c.image)}" alt="" loading="lazy">` : '<div class="ph">🃏</div>'}
      <strong>${esc(c.name)}</strong>
      <span>${esc(c.setName)}</span>
      <span class="num">#${esc(c.number)}${c.printedTotal ? '/' + c.printedTotal : ''}</span></button>`;
  }

  function renderFound() {
    const term = lastTerm.trim();
    const seguir = `<button class="light" id="usarTexto" style="margin-top:12px">¿No está? Seguir como “${esc(term)}”</button>`;
    if (!found.length) {
      setSug(`<div class="note info" style="margin-top:6px"><span>🔎</span><div>No encontré “${esc(term)}”. Revisa cómo se escribe (en inglés, como sale en la carta) o sigue sin elegir.</div></div>${seguir}`);
    } else {
      shown = Math.min(found.length, Math.max(shown, PAGE));
      setSug(`<p class="soft" style="margin:4px 2px 10px">${found.length === 1 ? '1 carta' : found.length + ' cartas'} · toca la tuya</p>
        <div class="picks">${found.slice(0, shown).map(pickHtml).join('')}</div>
        ${shown < found.length ? `<button class="ghost" id="masCartas" style="display:block;margin:10px auto">Ver más (${found.length - shown})</button>` : ''}
        ${found.length > 8 ? '<p class="tiny" style="text-align:center">Truco: escribe también el número de abajo de la carta, por ejemplo “Pikachu 44”.</p>' : ''}
        ${seguir}`);
      $('sugerencias').querySelectorAll('.pick').forEach(el => el.onclick = () => chooseCard(found[+el.dataset.i]));
      if ($('masCartas')) $('masCartas').onclick = () => { shown += PAGE; renderFound(); };
    }
    $('usarTexto').onclick = () => useName(term);
  }

  async function searchNames(term) {
    lastTerm = term;
    const { name, number } = parseSearch(term);
    const seq = ++searchSeq;
    if (name.length < 2) { found = []; setSug(number ? '<p class="soft">Escribe también el nombre, por ejemplo “Pikachu 44”.</p>' : ''); return; }
    setSug('<p class="soft">Buscando…</p>');
    const words = name.split(' ');
    // Con número se lo pedimos también a la base (así no se pierde entre cientos de versiones).
    const query = async n => {
      if (number && !usarRespaldo) {
        const r = await buscarCartas(`name:"${n}*" number:${number}`, n, 250);
        if (r.length || usarRespaldo) return r;
      }
      return buscarCartas(`name:"${n}*"`, n, 250);
    };
    try {
      let list = await query(name), extra = [];
      // "pikachu vivid voltage": si el nombre completo no existe, busca la primera palabra y filtra por el resto.
      if (!list.length && words.length > 1) { list = await query(words[0]); extra = words.slice(1).map(w => w.toLowerCase()); }
      if (seq !== searchSeq) return;
      if (extra.length) list = list.filter(c => extra.every(w => (c.name + ' ' + c.setName).toLowerCase().includes(w)));
      if (number) list = list.filter(c => sameNumber(c.number, number));
      found = list; shown = 0;
      renderFound();
    } catch (e) {
      if (seq === searchSeq) setSug(`<div class="note mid"><span>📡</span><div>La base de cartas no responde ahora. Espera unos segundos y vuelve a escribir.</div></div><button class="light" id="usarTexto" style="margin-top:12px">Seguir como “${esc(term.trim())}”</button>`);
      if ($('usarTexto')) $('usarTexto').onclick = () => useName(term.trim());
    }
  }

  function chooseCard(id) {
    const c = cur();
    c.ident = id;
    c.nombre = identText(id);
    found = []; setSug(''); $('buscar').value = '';
    save();
    goStep(2);
  }

  function useName(n) {
    const c = cur();
    if (n && n.trim()) c.nombre = n.trim();
    save();
    goStep(2);
  }

  $('buscar').addEventListener('input', e => {
    clearTimeout(searchTimer);
    const term = e.target.value;
    searchTimer = setTimeout(() => searchNames(term), 350);
  });
  $('buscar').addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(searchTimer); e.target.blur(); searchNames(e.target.value); } });

  // ----- Precios -----
  // Sin graduar: TCGdex (gratis). Graduadas + historial: PokeInvest con la clave gratis del usuario
  // (se guarda solo en este dispositivo). Cada día que ves una carta se anota su precio para tu propio historial.

  const PKEY = 'pregrade_pokeinvest_key', PCACHE = 'pregrade_precios_v1', PHIST = 'pregrade_hist_precios_v1';
  const GRADES = ['Sin graduar', 'PSA 8', 'PSA 9', 'PSA 10', 'BGS 8', 'BGS 9', 'BGS 9.5', 'BGS 10', 'CGC 10'];
  const RANGES = [['3M', 91], ['6M', 182], ['1A', 365], ['Todo', null]];
  const money = v => v == null ? '—' : '$' + (v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(2));
  const eurMoney = v => v == null ? '—' : '€' + (v >= 100 ? Math.round(v) : v.toFixed(2));
  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const piKey = () => localStorage.getItem(PKEY) || '';
  const priceState = {};   // por carta: { variant, grade, range }

  async function cached(key, hours, fn) {
    const all = jget(PCACHE, {});
    const hit = all[key];
    if (hit && Date.now() - hit.t < hours * 36e5) return hit.d;
    const d = await fn();
    const fresh = jget(PCACHE, {});
    fresh[key] = { t: Date.now(), d };
    // no dejar crecer la caché sin límite
    const keys = Object.keys(fresh).sort((a, b) => fresh[b].t - fresh[a].t);
    keys.slice(150).forEach(k => delete fresh[k]);
    localStorage.setItem(PCACHE, JSON.stringify(fresh));
    return d;
  }

  // Ficha de TCGdex de la carta elegida (si vino de pokemontcg.io con otro id, se busca por nombre y número).
  async function dexDetail(ident) {
    return cached('dex:' + ident.id, 12, async () => {
      try { return await fetchJSON(`${TCGDEX}/cards/${encodeURIComponent(ident.id)}`, 1); }
      catch (e) {
        const list = await fetchJSON(`${TCGDEX}/cards?name=${encodeURIComponent('eq:' + ident.name)}`, 2);
        const hit = list.find(c => sameNumber(c.localId, ident.number) && (!ident.setName || true));
        if (!hit) return null;
        return fetchJSON(`${TCGDEX}/cards/${encodeURIComponent(hit.id)}`, 2);
      }
    });
  }

  async function pokeinvest(path, id) {
    const key = piKey();
    if (!key) return null;
    return cached(`pi:${path}:${id}`, 24, async () => {
      const r = await fetch(`https://www.pokeinvest.io/api/${path}/${encodeURIComponent(id)}?api_key=${encodeURIComponent(key)}`);
      if (r.status === 401 || r.status === 403) throw new Error('clave');
      if (r.status === 429) throw new Error('limite');
      if (r.status === 404) return { noEncontrada: true };
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  // Tu propio historial: un punto por día con el precio sin graduar (USD).
  function anotarPrecio(cardKey, usd) {
    if (usd == null) return [];
    const all = jget(PHIST, {}), hoy = new Date().toISOString().slice(0, 10);
    const arr = all[cardKey] || [];
    if (!arr.length || arr[arr.length - 1].d !== hoy) arr.push({ d: hoy, v: usd });
    else arr[arr.length - 1].v = usd;
    all[cardKey] = arr.slice(-400);
    localStorage.setItem(PHIST, JSON.stringify(all));
    return all[cardKey].map(p => ({ t: Date.parse(p.d), v: p.v }));
  }

  function chartSvg(pts) {
    if (!pts || pts.length < 2) return '<p class="soft" style="text-align:center;padding:24px 0">Todavía no hay suficiente historial para dibujar la gráfica.</p>';
    const Wd = 320, Ht = 150, P = 6;
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
    const vs = pts.map(p => p.v), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || hi * 0.1 || 1;
    const X = t => P + (t - t0) / ((t1 - t0) || 1) * (Wd - 2 * P);
    const Y = v => Ht - P - (v - lo) / span * (Ht - 2 * P - 14);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.v).toFixed(1)}`).join('');
    const up = pts[pts.length - 1].v >= pts[0].v, col = up ? '#16a34a' : '#dc2626';
    const fmt = t => new Date(t).toLocaleDateString('es', { month: 'short', year: '2-digit' });
    return `<svg class="chart" viewBox="0 0 ${Wd} ${Ht + 18}" data-pts='${JSON.stringify(pts.map(p => [p.t, p.v]))}'>
      <defs><linearGradient id="gArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".25"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
      <path d="${line}L${X(t1).toFixed(1)},${Ht - P}L${X(t0).toFixed(1)},${Ht - P}Z" fill="url(#gArea)"/>
      <path d="${line}" fill="none" stroke="${col}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      <text x="${P}" y="12" class="ax">${money(hi)}</text><text x="${P}" y="${Ht - P - 4}" class="ax">${money(lo)}</text>
      <text x="${P}" y="${Ht + 14}" class="ax">${fmt(t0)}</text><text x="${Wd - P}" y="${Ht + 14}" class="ax" text-anchor="end">${fmt(t1)}</text>
      <line class="cur" x1="0" x2="0" y1="${P}" y2="${Ht - P}" stroke="#6d4aff" stroke-width="1" visibility="hidden"/>
      <circle class="cur" r="4.5" fill="#6d4aff" stroke="#fff" stroke-width="2" visibility="hidden"/>
    </svg><div class="chart-tip soft" id="chartTip">Toca la gráfica para ver el precio de cada fecha.</div>`;
  }

  function wireChart(box) {
    const svg = box.querySelector('svg.chart');
    if (!svg) return;
    const pts = JSON.parse(svg.dataset.pts), Wd = 320, P = 6;
    const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
    const vs = pts.map(p => p[1]), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || hi * 0.1 || 1, Ht = 150;
    const show = e => {
      const r = svg.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * Wd;
      const t = t0 + (x - P) / (Wd - 2 * P) * ((t1 - t0) || 1);
      let best = pts[0]; for (const p of pts) if (Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
      const cx = P + (best[0] - t0) / ((t1 - t0) || 1) * (Wd - 2 * P), cy = Ht - P - (best[1] - lo) / span * (Ht - 2 * P - 14);
      const [ln, dot] = svg.querySelectorAll('.cur');
      ln.setAttribute('x1', cx); ln.setAttribute('x2', cx); ln.setAttribute('visibility', 'visible');
      dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); dot.setAttribute('visibility', 'visible');
      box.querySelector('#chartTip').innerHTML = `<strong>${money(best[1])}</strong> · ${new Date(best[0]).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}`;
    };
    svg.addEventListener('pointerdown', show);
    svg.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'mouse') show(e); });
  }

  async function loadPrices(c) {
    const box = $('precioBox');
    if (!box) return;
    if (!c.ident) {
      box.innerHTML = `<h3>💰 Cuánto vale</h3><p class="soft">Para ver el precio, la carta tiene que estar elegida en el buscador (paso “Carta”).</p>`;
      return;
    }
    const st = priceState[c.id] || (priceState[c.id] = { variant: 0, grade: null, range: 365 });
    box.innerHTML = '<h3>💰 Cuánto vale</h3><p class="soft">Buscando precios…</p>';
    let dex = null, vars = [];
    try { dex = await dexDetail(c.ident); vars = rawVariants(dex); } catch (e) { /* sin precio sin graduar */ }
    if (!box.isConnected) return;
    const v = vars[st.variant] || vars[0] || null;
    const own = v ? anotarPrecio(c.ident.id + ':' + st.variant, v.usd) : [];
    if (v && v.usd != null) { c.precio = v.usd; save(); }

    let graded = null, hist = null, gErr = '';
    const piId = (v && v.tcgplayerId) || c.ident.id;
    if (piKey()) {
      try {
        const [pr, hi] = await Promise.all([pokeinvest('prices', piId), pokeinvest('price-history', piId)]);
        if (pr && !pr.noEncontrada) graded = gradedTable(pr);
        if (hi && !hi.noEncontrada) hist = historySeries(hi);
        if (pr && pr.noEncontrada) gErr = 'PokeInvest no tiene precios graduados de esta carta.';
      } catch (e) {
        if (!box.isConnected) return;
        gErr = e.message === 'clave' ? 'Tu clave de PokeInvest no funciona. Revísala abajo.'
          : e.message === 'limite' ? 'Llegaste al límite gratis de PokeInvest de este mes.'
          : 'No pude conectar con PokeInvest ahora. Intenta más tarde.';
      }
    }
    const table = Object.assign({}, graded || {});
    if (v && v.usd != null) table['Sin graduar'] = { usd: v.usd, low: v.usdLow, fuente: 'TCGplayer' };

    // Serie a mostrar: historial de PokeInvest si hay; si no, tu propio historial sin graduar.
    const series = Object.assign({}, hist || {});
    if (!series['Sin graduar'] && own.length) series['Sin graduar'] = own;
    const opciones = GRADES.filter(g => series[g]).concat(Object.keys(series).filter(g => !GRADES.includes(g)));
    if (!st.grade || !series[st.grade]) st.grade = series['PSA 10'] ? 'PSA 10' : opciones[0] || null;
    const full = st.grade ? series[st.grade] : [];
    const pts = full && full.length ? lastDays(full, st.range, full[full.length - 1].t) : [];
    const ch = pctChange(pts);

    const pEst = gradePSA(c.sides);
    const ests = [...new Set([pEst.techo, pEst.confirmado].filter(g => g != null))]
      .map(g => ({ g, k: gradeKey('PSA', g) })).filter(x => table[x.k]);
    const estKey = ests.length ? ests[0].k : null;

    const tile = g => {
      const x = table[g];
      const chg = x && x.change != null ? `<span class="chg ${x.change >= 0 ? 'up' : 'down'}">${x.change >= 0 ? '▲' : '▼'} ${Math.abs(x.change).toFixed(0)}%</span>` : '';
      return `<div class="pt${ests.some(x => x.k === g) ? ' mine' : ''}"><span class="soft">${g}</span><strong>${x ? money(x.usd) : '—'}</strong>${chg}</div>`;
    };
    const keyForm = `<details class="fine"${piKey() ? '' : ' open'}><summary>${piKey() ? 'Cambiar clave de PokeInvest' : 'Ver precios PSA y BGS (gratis)'}</summary>
      ${piKey() ? '' : `<p class="soft">Para ver PSA 8/9/10, BGS 8/9/10 y cómo sube o baja el precio desde 2022, necesitas una clave gratis de PokeInvest (1.000 consultas al mes):</p>
      <ol class="soft" style="padding-left:20px;margin:6px 0"><li>Abre <a href="https://www.pokeinvest.io/data" target="_blank" rel="noopener">pokeinvest.io/data</a> y pide la clave gratis con tu correo.</li><li>Copia la clave y pégala aquí.</li></ol>`}
      <div class="row"><input class="plain" id="piKey" placeholder="Pega tu clave aquí" value="${esc(piKey())}" autocomplete="off"><button id="piSave" style="flex:none;width:auto">Guardar</button></div>
      <p class="tiny">La clave se guarda solo en este dispositivo.</p></details>`;

    box.innerHTML = `
      <div class="row" style="align-items:center"><h3>💰 Cuánto vale</h3>${vars.length > 1 ? `<select id="pVar" class="plain" style="flex:none;width:auto;padding:6px 8px">${vars.map((x, i) => `<option value="${i}"${i === st.variant ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>` : ''}</div>
      ${!v && !graded ? '<p class="soft">No encontré precios para esta carta.</p>' : ''}
      ${ests.length ? `<div class="note ok" style="margin:10px 0"><span>💡</span><div>Según tu nota estimada: ${ests.map(x => `si sale <strong>PSA ${x.g}</strong> valdría cerca de <strong>${money(table[x.k].usd)}</strong>`).join('; ')}${table['Sin graduar'] ? `. Sin graduar vale ${money(table['Sin graduar'].usd)}` : ''}.</div></div>` : ''}
      <div class="ptiles">${tile('Sin graduar')}${tile('PSA 8')}${tile('PSA 9')}${tile('PSA 10')}${tile('BGS 8')}${tile('BGS 9')}${table['BGS 9.5'] ? tile('BGS 9.5') : ''}${tile('BGS 10')}${table['CGC 10'] ? tile('CGC 10') : ''}</div>
      ${v && v.eur != null ? `<p class="tiny" style="margin-top:8px">Europa (Cardmarket): ${eurMoney(v.eur)} · promedio 7 días ${eurMoney(v.eur7)} · 30 días ${eurMoney(v.eur30)}</p>` : ''}
      ${gErr ? `<div class="note mid" style="margin-top:10px"><span>⚠️</span><div>${esc(gErr)}</div></div>` : ''}
      ${opciones.length ? `<h3 style="margin:16px 0 8px">Cómo ha cambiado</h3>
        <div class="chips">${opciones.map(g => `<button class="chipb${g === st.grade ? ' on' : ''}" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>
        ${hist ? `<div class="chips" style="margin-top:6px">${RANGES.map(([l, d]) => `<button class="chipb sm${d === st.range ? ' on' : ''}" data-r="${d}">${l}</button>`).join('')}</div>` : ''}
        ${ch != null ? `<p style="margin:10px 0 4px"><span class="chg big ${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}%</span> <span class="soft">en el periodo</span></p>` : ''}
        ${chartSvg(pts)}
        ${!hist ? '<p class="tiny">Esta gráfica se va llenando sola: cada día que abres la carta se guarda su precio. Con la clave de PokeInvest ves el historial completo desde 2022.</p>' : ''}` : ''}
      ${keyForm}
      <p class="tiny" style="margin-top:8px">Sin graduar: TCGplayer y Cardmarket vía TCGdex${graded || hist ? ' · Graduadas e historial: <a href="https://www.pokeinvest.io" target="_blank" rel="noopener">Prices by PokeInvest</a>' : ''} · <a href="https://www.pricecharting.com/search-products?type=prices&q=${encodeURIComponent(c.ident.name + ' ' + c.ident.setName + ' ' + c.ident.number)}" target="_blank" rel="noopener">Ver en PriceCharting</a>. Precios de referencia, cambian a diario.</p>`;

    if ($('pVar')) $('pVar').onchange = e => { st.variant = +e.target.value; st.grade = null; loadPrices(c); };
    box.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { st.grade = b.dataset.g; loadPrices(c); });
    box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { st.range = b.dataset.r === 'null' ? null : +b.dataset.r; loadPrices(c); });
    $('piSave').onclick = () => {
      const k = $('piKey').value.trim();
      if (k) localStorage.setItem(PKEY, k); else localStorage.removeItem(PKEY);
      const all = jget(PCACHE, {}); Object.keys(all).filter(x => x.startsWith('pi:')).forEach(x => delete all[x]); localStorage.setItem(PCACHE, JSON.stringify(all));
      loadPrices(c);
    };
    wireChart(box);
  }

  // ----- Resultado -----

  const tone = n => n >= 9 ? 'ok' : n >= 8 ? 'mid' : 'bad';
  const toneColor = t => ({ ok: '#16a34a', mid: '#d97706', bad: '#dc2626' }[t]);
  const palabra = n => n >= 9.5 ? 'Casi perfecta' : n >= 9 ? 'Excelente' : n >= 8 ? 'Muy buena' : n >= 7 ? 'Buena' : 'Con desgaste';
  const ratio = v => `${Math.round(v)}/${100 - Math.round(v)}`;

  function ring(n, t) {
    const R = 46, C = 2 * Math.PI * R, f = clamp(n / 10, 0, 1);
    return `<svg width="116" height="116" viewBox="0 0 116 116">
      <circle cx="58" cy="58" r="${R}" fill="none" stroke="#ebe7f5" stroke-width="12"/>
      <circle cx="58" cy="58" r="${R}" fill="none" stroke="${toneColor(t)}" stroke-width="12" stroke-linecap="round"
        stroke-dasharray="${C * f} ${C}" transform="rotate(-90 58 58)"/>
      <text x="58" y="66" text-anchor="middle" font-size="30" font-weight="800" fill="#1f1a33">${n.toFixed(1)}</text></svg>`;
  }

  function coTile(nombre, g) {
    const val = g.techo === null ? '—' : (g.etiqueta ? g.etiqueta.split(' ')[0] : String(g.techo));
    const lab = g.techo === null ? 'No llega a 9' : (g.etiqueta ? g.etiqueta.replace(/^[\d.]+\s*/, '') || 'posible' : 'posible');
    const t = g.techo === null ? 'bad' : g.techo >= 10 ? 'ok' : g.techo >= 9 ? 'mid' : 'bad';
    return `<div class="co ${t}"><div class="name">${esc(nombre)}</div><div class="g">${esc(val)}</div><div class="lab">${esc(lab)}</div></div>`;
  }

  function bar(nombre, v) {
    const t = tone(v);
    return `<div class="bar"><div class="top2"><span>${esc(nombre)}</span><strong style="color:${toneColor(t)}">${v.toFixed(1)}</strong></div>
      <div class="track"><div class="fill" style="width:${clamp(v * 10, 4, 100)}%;background:${toneColor(t)}"></div></div></div>`;
  }

  function techTable(g) {
    const filas = g.filas.map(f => `<tr><td>${esc(f.criterio)}</td><td>${esc(f.valor)}</td><td>${esc(f.requisito)}</td>
      <td style="color:${f.ok ? '#16a34a' : '#dc2626'}"><strong>${f.ok ? 'Sí' : 'No'}</strong></td></tr>`).join('');
    return `<h3>${esc(g.nombre)}</h3>
      <p class="soft">Seguro por la foto: <strong>${g.confirmado ?? 'ninguna'}</strong> · Máximo posible: <strong>${esc(g.etiqueta || (g.techo ?? '—'))}</strong></p>
      <table><tr><th>Criterio</th><th>Medida</th><th>Requisito</th><th>¿Cumple?</th></tr>${filas}</table>
      <p class="tiny">${esc(g.nota)}</p>`;
  }

  function cardHead(c) {
    const img = c.ident && c.ident.image ? `<img src="${esc(c.ident.image)}" alt="">` : `<div class="ph">🃏</div>`;
    const sub = c.ident ? `${esc(c.ident.setName)} · #${esc(c.ident.number)}` : 'Carta sin identificar';
    return `<div class="res-head">${img}<div><h3>${esc(c.ident ? c.ident.name : c.nombre)}</h3><p class="soft">${sub}</p></div></div>`;
  }

  function colBox(c) {
    return c.col
      ? `<div class="box colbox on"><span class="big">⭐</span><div><strong>Está en tu colección</strong><br><span class="soft">La ves en “Mis cartas”.</span></div><button class="ghost" id="colBtn">Quitar</button></div>`
      : `<div class="box colbox"><span class="big">☆</span><div><strong>¿Es tuya?</strong><br><span class="soft">Guárdala para tenerla a mano.</span></div><button id="colBtn" style="width:auto">Añadir a mi colección</button></div>`;
  }
  function toggleCol(id) {
    const c = cards.find(x => x.id === id);
    if (!c) return;
    c.col = !c.col; save();
  }

  function renderResult() {
    const c = cur(), out = $('resultado');
    if (!c || !c.sides.front) { out.innerHTML = '<div class="box"><p>Falta la foto del frente.</p></div>'; return; }
    const issues = [];
    ['front', 'back'].forEach(k => { const s = c.sides[k]; if (s) s.quality.issues.forEach(i => issues.push((k === 'front' ? 'Frente: ' : 'Dorso: ') + i.msg)); });
    const p = gradePSA(c.sides), b = gradeBGS(c.sides), k = gradeCGC(c.sides);
    const rec = recomendacion(p, b, k);
    const ap = approxScore(c.sides);
    const t = { enviar: 'ok', dudosa: 'mid', no: 'bad', falta: 'mid' }[rec.estado];
    const f = c.sides.front.res, d = c.sides.back ? c.sides.back.res : null;
    const defs = [];
    ['front', 'back'].forEach(kk => { const s = c.sides[kk]; if (s) defects(s.res).forEach(x => defs.push({ lado: kk === 'front' ? 'Frente' : 'Dorso', ...x })); });

    out.innerHTML = `
      ${issues.length ? `<div class="note mid" style="margin-bottom:14px"><span>📷</span><div><strong>Alguna foto no salió bien</strong>, así que el resultado puede fallar.<br>${issues.map(esc).join('<br>')}</div></div>` : ''}
      <div class="box">
        ${cardHead(c)}
        <div class="ring" style="margin-top:16px">
          ${ring(ap.nota, tone(ap.nota))}
          <div><span class="chip ${tone(ap.nota)}">${palabra(ap.nota)}</span>
            <div class="verdict" style="color:${toneColor(t)}">${esc(rec.titulo)}</div>
            <p class="tiny">Nota estimada ${ap.rango[0].toFixed(1)}–${ap.rango[1].toFixed(1)}${ap.sinDorso ? ' · sin dorso es menos precisa' : ''}</p></div>
        </div>
      </div>

      ${colBox(c)}

      <div class="box" id="precioBox"></div>

      <div class="box">
        <h3>Qué hacer ahora</h3>
        <ol class="todo">${rec.pasos.map((x, i) => `<li><b>${i + 1}</b><span>${esc(x)}</span></li>`).join('')}</ol>
      </div>

      <h3 style="margin:4px 4px 10px">Lo que podría sacar en cada empresa</h3>
      <div class="cos" style="margin-bottom:14px">${coTile('PSA', p)}${coTile('BGS', b)}${coTile('CGC', k)}</div>

      <div class="grid2">
        <div class="box">
          <h3>Cómo está tu carta</h3>
          ${bar('Centrado', ap.partes.centrado)}${bar('Esquinas', ap.partes.esquinas)}${bar('Bordes', ap.partes.bordes)}${bar('Superficie', ap.partes.superficie)}
          <p class="tiny">La superficie se ve mal en foto: revísala tú con luz de lado.</p>
        </div>
        <div class="box">
          <h3 style="margin-bottom:10px">Centrado</h3>
          <div class="cent">
            <div><div class="soft">Frente</div><div class="v">${ratio(Math.max(f.lr, f.tb))}</div><div class="tiny">PSA 10 pide 55/45 o mejor</div></div>
            <div><div class="soft">Dorso</div><div class="v">${d ? ratio(Math.max(d.lr, d.tb)) : '—'}</div><div class="tiny">PSA 10 pide 75/25 o mejor</div></div>
          </div>
        </div>
      </div>

      <div class="box">
        <h3 style="margin-bottom:6px">Detalles encontrados</h3>
        ${defs.length ? `<ul class="defs">${defs.map(x => `<li><span class="dot" style="background:${x.corregible === 'foto' ? '#d97706' : '#dc2626'}"></span><div><strong>${esc(x.lado)} · ${esc(x.tipo)}</strong><br><span class="soft">${esc(x.nota)}</span></div></li>`).join('')}</ul>`
          : '<div class="note ok"><span>✨</span><div>No vimos defectos en las fotos.</div></div>'}
      </div>

      <div class="box">
        <details class="tech"><summary>Ver detalle técnico ›</summary>
          ${techTable(p)}${techTable(b)}${techTable(k)}
        </details>
      </div>
      <p class="tiny" style="text-align:center;margin-bottom:14px">Criterios no oficiales: salen de unas 105 horas de videos de coleccionistas, no de las webs de PSA, Beckett o CGC.</p>`;
    const colClick = () => { toggleCol(c.id); $('colBtn').closest('.box').outerHTML = colBox(c); $('colBtn').onclick = colClick; };
    $('colBtn').onclick = colClick;
    loadPrices(c);
  }

  // ----- Listas -----

  function itemHtml(c, conBorrar) {
    const img = c.ident && c.ident.image ? `<img src="${esc(c.ident.image)}" alt="" loading="lazy">` : `<div class="ph">🃏</div>`;
    let right = '<span class="chip info">Sin terminar</span>', sub = c.fecha;
    if (c.sides.front) {
      const ap = approxScore(c.sides);
      const rec = recomendacion(gradePSA(c.sides), gradeBGS(c.sides), gradeCGC(c.sides));
      right = `<div class="score" style="color:${toneColor(tone(ap.nota))}">${ap.nota.toFixed(1)}</div>`;
      sub = rec.titulo;
    }
    const del = conBorrar ? `<button class="ghost star" data-col="${c.id}" aria-label="${c.col ? 'Quitar de mi colección' : 'Añadir a mi colección'}">${c.col ? '⭐' : '☆'}</button><button class="ghost" data-del="${c.id}" aria-label="Borrar">🗑</button>` : '';
    const setTxt = c.ident ? `<span class="tiny">${esc(c.ident.setName)} · #${esc(c.ident.number)}</span>` : '';
    return `<div class="item" data-id="${c.id}">${img}<div class="t"><strong>${!conBorrar && c.col ? '⭐ ' : ''}${esc(c.ident ? c.ident.name : c.nombre)}</strong>${setTxt}<span class="soft">${esc(sub)}</span></div>${right}${del}</div>`;
  }

  function renderRecientes() {
    const last = [...cards].reverse().slice(0, 3);
    $('recientesBox').hidden = !last.length;
    $('recientes').innerHTML = last.map(c => itemHtml(c)).join('');
    $('recientes').querySelectorAll('.item').forEach(el => el.onclick = () => openCard(el.dataset.id));
  }

  let filtro = 'col';
  function renderList() {
    const enCol = cards.filter(c => c.col);
    $('fCol').textContent = `Mi colección (${enCol.length})`;
    $('fTodas').textContent = `Revisadas (${cards.length})`;
    $('fCol').classList.toggle('on', filtro === 'col');
    $('fTodas').classList.toggle('on', filtro === 'todas');
    const lista = filtro === 'col' ? enCol : cards;
    $('cardCount').textContent = filtro === 'col'
      ? 'Las cartas que marcaste como tuyas. Toca una para ver su resultado y su precio.' + (enCol.some(c => c.precio != null) ? ` Valor aprox. sin graduar: ${'$' + enCol.reduce((t, c) => t + (c.precio || 0), 0).toFixed(2)}.` : '')
      : 'Todas las cartas que revisaste. Toca ☆ para añadirla a tu colección.';
    if (!cards.length) {
      $('list').innerHTML = '<div class="empty-state">Todavía no revisaste ninguna carta.<br><br><button id="primera">Revisar mi primera carta</button></div>';
      $('primera').onclick = startScan;
      return;
    }
    if (!lista.length) {
      $('list').innerHTML = '<div class="empty-state">Tu colección está vacía.<br>Cuando veas el resultado de una carta, toca <strong>Añadir a mi colección</strong>, o toca ☆ en “Revisadas”.</div>';
      return;
    }
    $('list').innerHTML = [...lista].reverse().map(c => itemHtml(c, true)).join('');
    $('list').querySelectorAll('.item').forEach(el => el.onclick = e => {
      const del = e.target.closest('[data-del]');
      if (del) { e.stopPropagation(); deleteCard(del.dataset.del); return; }
      const st = e.target.closest('[data-col]');
      if (st) { e.stopPropagation(); toggleCol(st.dataset.col); renderList(); renderRecientes(); return; }
      openCard(el.dataset.id);
    });
  }
  $('fCol').onclick = () => { filtro = 'col'; renderList(); };
  $('fTodas').onclick = () => { filtro = 'todas'; renderList(); };

  // ----- Exportar -----

  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
  }

  $('exportJson').onclick = () => {
    const out = cards.map(c => ({
      nombre: c.nombre, fecha: c.fecha, en_coleccion: !!c.col, carta: c.ident || null,
      psa: c.sides.front ? gradePSA(c.sides) : null,
      beckett: c.sides.front ? gradeBGS(c.sides) : null,
      cgc: c.sides.front ? gradeCGC(c.sides) : null,
    }));
    download('pregrade_lote.json', JSON.stringify(out, null, 2), 'application/json');
  };
  $('exportCsv').onclick = () => {
    const head = ['nombre', 'fecha', 'en_coleccion', 'nota_estimada', 'PSA_confirmado', 'PSA_techo', 'BGS_confirmado', 'BGS_techo', 'CGC_confirmado', 'CGC_techo', 'centrado_frente_pct', 'centrado_dorso_pct'];
    const lines = cards.filter(c => c.sides.front).map(c => {
      const p = gradePSA(c.sides), g = gradeBGS(c.sides), k = gradeCGC(c.sides), ap = approxScore(c.sides);
      const f = c.sides.front, b = c.sides.back;
      return [c.nombre, c.fecha, c.col ? 'sí' : 'no', ap.nota.toFixed(1), p.confirmado ?? '', p.techo ?? '', g.confirmado ?? '', g.techo ?? '', k.confirmado ?? '', k.techo ?? '',
        Math.max(f.res.lr, f.res.tb).toFixed(1), b ? Math.max(b.res.lr, b.res.tb).toFixed(1) : ''
      ].map(x => `"${String(x).replace(/"/g, '""')}"`).join(',');
    });
    download('pregrade_lote.csv', [head.join(','), ...lines].join('\n'), 'text/csv');
  };

  // ----- Botones -----

  $('empezar').onclick = startScan;
  $('tabEscanear').onclick = startScan;
  $('tabInicio').onclick = () => go('inicio');
  $('tabCartas').onclick = () => go('cartas');
  $('verTodas').onclick = () => go('cartas');
  $('atras').onclick = () => { if (step > 1 && step < 4) goStep(step - 1); else go('inicio'); };
  $('capture').onclick = captureFrame;
  $('detect').onclick = () => { if (fz.width) { autoDetect(); } };
  $('retake').onclick = () => {
    const c = cur();
    if (c) { c.sides[side] = null; delete baseMem[c.id + ':' + side]; save(); }
    fz.width = 0;
    openSide(side);
  };
  $('siguiente').onclick = () => goStep(side === 'front' ? 3 : 4);
  $('saltarDorso').onclick = () => goStep(4);
  $('otra').onclick = startScan;
  $('rehacerFrente').onclick = () => { const c = cur(); delete baseMem[c.id + ':front']; fz.width = 0; goStep(2); };
  $('rehacerDorso').onclick = () => { const c = cur(); delete baseMem[c.id + ':back']; fz.width = 0; goStep(3); };
  $('file').onchange = e => {
    const fl = e.target.files[0];
    if (!fl || !cur()) return;
    const im = new Image();
    im.onload = () => {
      stopCam();
      fz.width = im.width; fz.height = im.height;
      fctx.drawImage(im, 0, 0);
      autoDetect();
      e.target.value = '';
    };
    im.src = URL.createObjectURL(fl);
  };

  // Arranque.
  writeSliders(FRAME0);
  go('inicio');
}
