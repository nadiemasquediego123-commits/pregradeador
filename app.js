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
  const refMem = {};    // id de la carta -> { base, sig } imagen oficial enderezada | 'cargando' | null
  const FULL = [[0, 0], [W, 0], [W, H], [0, H]];

  const cur = () => cards.find(c => c.id === curId) || null;
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(cards)); }
    catch (e) { // sin espacio: se borran miniaturas de las cartas más viejas, de a una, hasta que quepa
      for (const c of cards) {
        if (c.id === curId) continue;
        let quito = false;
        // primero el dorso; el frente solo si la carta ya tiene su imagen oficial (si no, es su miniatura)
        for (const k of ['back', 'front']) {
          if (!c.sides[k] || !c.sides[k].thumb) continue;
          if (k === 'front' && !(c.ident && c.ident.image)) continue;
          delete c.sides[k].thumb; quito = true;
        }
        if (!quito) continue;
        try { localStorage.setItem(KEY, JSON.stringify(cards)); return; } catch (e2) { /* sigue con la siguiente */ }
      }
      for (const c of cards) for (const k of ['front', 'back']) if (c.sides[k] && c.sides[k].thumb && c.id !== curId) delete c.sides[k].thumb;
      try { localStorage.setItem(KEY, JSON.stringify(cards)); } catch (e3) { /* sin espacio */ }
    }
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const toView = (x, y) => [x * cv.width / fz.width, y * cv.height / fz.height];
  const toFz = (x, y) => [x * fz.width / cv.width, y * fz.height / cv.height];
  const identText = id => `${id.name} · ${id.number}${id.printedTotal ? '/' + id.printedTotal : ''} · ${id.setName}`;
  const NOMBRE = localStorage.getItem('pregrade_nombre') || 'Diego';
  const camMsg = t => {
    const el = $('camMsg');
    if (el.textContent !== t) { el.textContent = t; el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    el.hidden = !t;
  };
  // saludo según la hora
  function saludo() {
    const h = new Date().getHours();
    const s = h < 6 ? '¡Hola' : h < 12 ? '¡Buenos días' : h < 20 ? '¡Buenas tardes' : '¡Buenas noches';
    const el = $('hola'); if (el) el.innerHTML = `${s}, ${esc(NOMBRE)}! <span class="wave">👋</span>`;
  }
  // confeti suave (solo decoración)
  function confeti() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const box = document.createElement('div'); box.className = 'confeti';
    const col = ['#6d4aff', '#9b7bff', '#facc15', '#22c55e', '#f472b6', '#38bdf8'];
    for (let i = 0; i < 36; i++) {
      const p = document.createElement('i');
      p.style.left = Math.random() * 100 + '%'; p.style.background = col[i % col.length];
      p.style.animationDelay = Math.random() * 0.25 + 's'; p.style.setProperty('--x', (Math.random() * 160 - 80) + 'px');
      p.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg');
      box.appendChild(p);
    }
    document.body.appendChild(box); setTimeout(() => box.remove(), 2200);
  }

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
    if (v === 'inicio') { saludo(); renderRecientes(); }
    animar($('v-' + v));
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
    if (n !== 1) volverA = n;
    $('pasoFoto').hidden = !(n === 2 || n === 3);
    $('paso4').hidden = n !== 4;
    if (n === 2 || n === 3) openSide(n === 2 ? 'front' : 'back');
    else stopCam();
    pintarIdent();
    animar(n === 1 ? $('paso1') : n === 4 ? $('paso4') : $('pasoFoto'));
    if (n === 1) setTimeout(() => $('buscar').focus(), 50);
    if (n === 4) renderResult();
    window.scrollTo(0, 0);
  }

  function animar(el) { if (!el) return; el.classList.remove('entra'); void el.offsetWidth; el.classList.add('entra'); }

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
    // primero se elige la carta (o se salta): con la carta conocida la medida no depende de adivinarla
    volverA = 2; go('escanear'); goStep(1);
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

  // ----- Escaneo -----
  // La cámara busca la carta varias veces por segundo, dibuja su contorno y, cuando está bien
  // encuadrada y quieta ~1 s, toma la foto sola. Si la foto sale bien, pasa solo al siguiente paso.

  const ov = $('ov'), octx = ov.getContext('2d');
  const sm = document.createElement('canvas'), smctx = sm.getContext('2d', { willReadFrequently: true });
  let liveTimer = null, liveQuad = null, stable = 0, autoNext = null;
  const STABLE_NEED = 5;

  function toast(t) {
    const el = document.createElement('div'); el.className = 'toast'; el.textContent = t;
    document.body.appendChild(el); setTimeout(() => el.remove(), 1600);
  }

  function openSide(s) {
    side = s;
    const c = cur();
    if (!c) return;
    clearTimeout(autoNext);
    const front = s === 'front';
    $('fotoTitulo').textContent = front ? 'Primero, el frente 📸' : '¡Ahora el dorso! 🔄';
    $('fotoAyuda').textContent = front
      ? 'Pon la carta sobre algo oscuro y liso, y saca la foto desde arriba con la cámara de tu teléfono.'
      : 'Dale la vuelta a la carta y saca la foto igual. Ya casi terminamos.';
    $('tomarTxt').textContent = front ? 'Tomar la foto del frente' : 'Tomar la foto del dorso';
    $('saltarDorso').hidden = front;
    $('guiaFoto').open = front && !localStorage.getItem('pregrade_guia_vista');
    if (front && !c.ident) { lector().catch(() => {}); dexSets().catch(() => {}); }   // se adelanta la carga del lector
    loadRef(c);
    if (fzSide !== s || fzCard !== c.id) { fz.width = 0; pts = []; frozen = false; }
    const ent = c.sides[s];
    writeSliders(ent ? ent.frame : FRAME0);
    if (ent && baseMem[c.id + ':' + s]) { showReview(); return; }
    frozen = false; pts = [];
    $('modoCaptura').hidden = false; $('modoRevision').hidden = true;
    // v54: visor con recuadro guía (Diego: "al tomar la foto, un recuadro para la foto ideal"). Solo sirve
    // para encuadrar: la foto que se mide es la más nítida de una ráfaga a la resolución más alta que da
    // la cámara, y pasa por el mismo camino que una foto subida (achicada a 2000 px). Si el teléfono no deja
    // abrir la cámara aquí, queda la cámara del teléfono (#fileCam) como antes.
    stopCam(); camMsg('');
    const enVivo = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && !globalThis.__sinVisor;
    $('camBox').hidden = !enVivo; $('capture').hidden = !enVivo; $('camGuiaAyuda').hidden = !enVivo;
    $('tomarNativa').classList.toggle('secundaria', enVivo);
    $('tomarTxt').textContent = enVivo ? 'Usar la cámara del teléfono' : (front ? 'Tomar la foto del frente' : 'Tomar la foto del dorso');
    if (enVivo) { $('guiaFoto').open = false; startCam(); }   // con el visor, la guía es el recuadro
  }

  let camAR = [3, 4], bigQ = null, mesaColor = null;   // mesaColor: color de la mesa de la última foto
  function insideQuad(p, Q) {
    let sg = 0;
    for (let i = 0; i < 4; i++) { const a = Q[i], b = Q[(i + 1) % 4]; const c = Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])); if (c) { if (sg && c !== sg) return false; sg = c; } }
    return true;
  }
  function fitCam(vw, vh) {
    camAR = [vw, vh];
    const box = $('camBox');
    if (!box.classList.contains('live')) return;
    const avail = box.parentElement.clientWidth;
    const maxH = Math.max(300, window.innerHeight * 0.62);
    const w = Math.min(avail, maxH * vw / vh);
    box.style.width = w + 'px'; box.style.height = (w * vh / vw) + 'px';
    const p = guiaCorners(vw, vh), g = $('guia').style;
    g.left = p[0][0] / vw * 100 + '%'; g.top = p[0][1] / vh * 100 + '%';
    g.width = (p[1][0] - p[0][0]) / vw * 100 + '%'; g.height = (p[2][1] - p[1][1]) / vh * 100 + '%';
  }
  window.addEventListener('resize', () => fitCam(camAR[0], camAR[1]));
  // Recuadro de la foto ideal: la carta ocupa ~2/3 del alto de la foto, centrada, con fondo a los 4 lados
  // (así se ve el canto entero y la carta queda de ~1300 px de alto en la foto que se mide).
  function guiaCorners(vw, vh) {
    let ch = vh * 0.68, cw = ch * 63 / 88;
    if (cw > vw * 0.74) { cw = vw * 0.74; ch = cw * 88 / 63; }
    const x0 = (vw - cw) / 2, y0 = (vh - ch) / 2;
    return [[x0, y0], [x0 + cw, y0], [x0 + cw, y0 + ch], [x0, y0 + ch]];
  }
  // ¿La carta encontrada calza con el recuadro? tamaño (área) y centro, en fracción del recuadro
  function calceGuia(q, sw, sh) {
    if (!q || !q.valid || !q.pts) return null;
    const g = guiaCorners(sw, sh), ga = (g[1][0] - g[0][0]) * (g[2][1] - g[1][1]);
    const k = quadArea(q.pts) / ga;
    const cx = q.pts.reduce((a, p) => a + p[0], 0) / 4, cy = q.pts.reduce((a, p) => a + p[1], 0) / 4;
    const dx = (cx - sw / 2) / (g[1][0] - g[0][0]), dy = (cy - sh / 2) / (g[2][1] - g[1][1]);
    return { k, dx, dy };
  }

  async function startCam() {
    bigQ = null;
    $('camVacia').hidden = true;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 4032 }, height: { ideal: 3024 } },
        audio: false,
      });
      vid.srcObject = stream;
      await vid.play();
      vid.hidden = false;
      fitCam(vid.videoWidth || 3, vid.videoHeight || 4);
      $('capture').disabled = false;
      camMsg('Pon la carta dentro del recuadro 👇');
      $('guia').hidden = false;
      stable = 0; liveQuad = null;
      clearInterval(liveTimer); liveTimer = setInterval(liveTick, 180);
    } catch (e) {
      // sin permiso o sin cámara aquí: queda la cámara del teléfono como botón principal
      vid.hidden = true; $('guia').hidden = true;
      $('camBox').hidden = true; $('capture').hidden = true; $('camGuiaAyuda').hidden = true;
      $('tomarNativa').classList.remove('secundaria');
      $('tomarTxt').textContent = side === 'front' ? 'Tomar la foto del frente' : 'Tomar la foto del dorso';
      camMsg(''); $('capture').disabled = true;
    }
  }

  function stopCam() {
    clearInterval(liveTimer); liveTimer = null;
    cancelAnimationFrame(ovRaf); ovRaf = 0; ovShown = null; ovTarget = null; ovMeta = null;
    octx.clearRect(0, 0, ov.width, ov.height);
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
    vid.srcObject = null;
  }

  // Un vistazo rápido al video: dónde está la carta y si está lista.
  function liveTick() {
    if (!stream || !vid.videoWidth) return;
    const vw = vid.videoWidth, vh = vid.videoHeight, k = Math.min(1, 360 / Math.max(vw, vh));
    sm.width = Math.round(vw * k); sm.height = Math.round(vh * k);
    smctx.drawImage(vid, 0, 0, sm.width, sm.height);
    const sdata = smctx.getImageData(0, 0, sm.width, sm.height).data;
    let q = detectCardQuad(sdata, sm.width, sm.height, true);   // afinado también en vivo (~25 ms)
    const lref = side === 'back' ? BACK_SIG : (refOf(cur()) || {}).sig;
    if (!q || !q.valid) {   // contorno abierto (un dedo, cosas alrededor): por los 4 bordes rectos
      const b = bestCardQuad(sdata, sm.width, sm.height, q, lref);
      if (b.pts) q = { ...(q || {}), pts: b.pts, valid: true, bg: q ? q.bg : [30, 30, 30], area: quadArea(b.pts) / (sm.width * sm.height), touch: 0 };
    }
    // forma de carta (63×88): si quedó corto, le falta un trozo (sobre la piel se pierde el encabezado)
    if (q && q.valid) { const c2 = completarProporcion(sdata, sm.width, sm.height, q.pts); if (c2 !== q.pts) q = { ...q, pts: c2, area: quadArea(c2) / (sm.width * sm.height) }; }
    // con un dibujo conocido (el dorso, o el frente ya reconocido) el contorno se ajusta a la carta entera (~4 ms)
    if (q && q.valid && lref) { const m = matchReference(sdata, sm.width, sm.height, q.pts, lref, q.bg); if (m && m.sim > 0.5) q = { ...q, pts: m.pts }; }
    // Si de un cuadro a otro "se encoge" hacia adentro de la carta que ya tenía (agarró el borde interior),
    // se mantiene la carta entera unos instantes en vez de saltar.
    if (q && q.valid && bigQ && bigQ.age < 6 && quadArea(q.pts) < quadArea(bigQ.pts) * 0.94 && quadArea(q.pts) > quadArea(bigQ.pts) * 0.6 && q.pts.every(p => insideQuad(p, bigQ.pts))) {
      q = { ...q, pts: bigQ.pts }; bigQ.age++;
    } else if (q && q.valid) bigQ = { pts: q.pts, age: 0 };
    let adv = framingAdvice(q);
    const cg = calceGuia(q, sm.width, sm.height), gEl = $('guia');
    if (cg && adv.msg !== 'Pon el celular paralelo a la carta (no de lado)') {
      if (cg.k < 0.72) adv = { ok: false, msg: 'Acércate hasta llenar el recuadro' };
      else if (cg.k > 1.3) adv = { ok: false, msg: 'Aléjate un poco: la carta se sale del recuadro' };
      else if (Math.abs(cg.dx) > 0.14 || Math.abs(cg.dy) > 0.12) adv = { ok: false, msg: 'Centra la carta en el recuadro' };
      else if (adv.ok) adv = { ok: true, msg: '¡Perfecto! No te muevas…' };
    }
    gEl.classList.toggle('bien', adv.ok); gEl.classList.toggle('cerca', !adv.ok && !!cg);
    $('guiaTxt').textContent = adv.ok ? '¡Así está perfecto!' : cg ? adv.msg : (side === 'front' ? 'Pon el frente dentro del recuadro' : 'Pon el dorso dentro del recuadro');
    const moved = q && liveQuad ? quadMoved(q.pts, liveQuad, sm.width, sm.height) : 1;
    liveQuad = q ? q.pts : null;
    stable = adv.ok && moved < 0.02 ? stable + 1 : (adv.ok ? 1 : 0);
    // contorno sobre el video: se mueve suave hacia donde está la carta (no a saltos)
    ovMeta = { sw: sm.width, sh: sm.height, ok: adv.ok, valid: !!(q && q.valid) };
    ovTarget = q && q.pts && (q.valid || q.reason) ? q.pts.map(p => [p[0], p[1]]) : null;
    if (!ovRaf) ovRaf = requestAnimationFrame(pintarOverlay);
    camMsg('');   // el aviso va sobre el recuadro
    if (adv.ok && stable >= 2) $('guiaTxt').textContent = '¡Perfecto! Quieto… 📸';
    $('capture').style.setProperty('--p', Math.min(100, stable / STABLE_NEED * 100) + '%');
    if (stable >= STABLE_NEED) captureFrame(true);
  }

  let ovTarget = null, ovShown = null, ovMeta = null, ovRaf = 0;
  function pintarOverlay() {
    ovRaf = 0;
    if (!stream || !ovMeta) { ovShown = null; return; }
    const r = ov.getBoundingClientRect();
    if (ov.width !== Math.round(r.width) || ov.height !== Math.round(r.height)) { ov.width = Math.round(r.width); ov.height = Math.round(r.height); }
    octx.clearRect(0, 0, ov.width, ov.height);
    if (ovTarget) {
      const lejos = !ovShown || ovShown.some((p, i) => Math.hypot(p[0] - ovTarget[i][0], p[1] - ovTarget[i][1]) > ovMeta.sw * 0.25);
      ovShown = lejos ? ovTarget.map(p => [p[0], p[1]]) : ovShown.map((p, i) => [p[0] + (ovTarget[i][0] - p[0]) * 0.28, p[1] + (ovTarget[i][1] - p[1]) * 0.28]);
      const sx = ov.width / ovMeta.sw, sy = ov.height / ovMeta.sh;
      octx.beginPath();
      ovShown.forEach(([x, y], i) => i ? octx.lineTo(x * sx, y * sy) : octx.moveTo(x * sx, y * sy));
      octx.closePath();
      octx.lineJoin = 'round';
      octx.lineWidth = 4; octx.strokeStyle = ovMeta.ok ? '#22c55e' : ovMeta.valid ? 'rgba(255,255,255,.85)' : 'rgba(255,200,0,.6)';
      octx.fillStyle = ovMeta.ok ? 'rgba(34,197,94,.15)' : 'rgba(255,255,255,.06)';
      octx.fill(); octx.stroke();
    } else ovShown = null;
    ovRaf = requestAnimationFrame(pintarOverlay);
  }

  let capturando = false;
  async function captureFrame(auto) {
    if (!stream || capturando) return;
    capturando = true;
    clearInterval(liveTimer); liveTimer = null;
    camMsg('📸 ¡Foto! Quieto un momento…');
    const vw = vid.videoWidth, vh = vid.videoHeight;
    const hint0 = liveQuad ? liveQuad.map(([x, y]) => [x / sm.width, y / sm.height]) : null;
    // ráfaga de 6 cuadros: se queda el más nítido (el temblor de la mano o el enfoque desenfocan alguno)
    const caja = hint0 ? [Math.min(...hint0.map(p => p[0])), Math.min(...hint0.map(p => p[1])), Math.max(...hint0.map(p => p[0])), Math.max(...hint0.map(p => p[1]))] : [0.2, 0.2, 0.8, 0.8];
    const t = document.createElement('canvas'), tc = t.getContext('2d', { willReadFrequently: true });
    t.width = 480; t.height = Math.round(480 * (caja[3] - caja[1]) * vh / ((caja[2] - caja[0]) * vw)) || 480;
    let mejor = null;
    for (let i = 0; i < 6; i++) {
      if (i) await new Promise(r => setTimeout(r, 90));
      const c = document.createElement('canvas'); c.width = vw; c.height = vh;
      c.getContext('2d').drawImage(vid, 0, 0, vw, vh);
      tc.drawImage(c, caja[0] * vw, caja[1] * vh, (caja[2] - caja[0]) * vw, (caja[3] - caja[1]) * vh, 0, 0, t.width, t.height);
      const n = nitidez(tc.getImageData(0, 0, t.width, t.height).data, t.width, t.height);
      if (!mejor || n > mejor.n) mejor = { c, n };
    }
    stopCam();
    capturando = false;
    $('capture').style.setProperty('--p', '0%');
    const k = Math.min(1, 2000 / Math.max(vw, vh));
    fz.width = Math.round(vw * k); fz.height = Math.round(vh * k);
    fctx.imageSmoothingEnabled = true; fctx.imageSmoothingQuality = 'high';
    fctx.drawImage(mejor.c, 0, 0, fz.width, fz.height);
    const hint = hint0 ? hint0.map(([x, y]) => [x * fz.width, y * fz.height]) : null;
    camMsg('Buscando la carta en tu foto… 🔎');
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
    autoDetect(hint, true);
  }
  // nitidez: energía del gradiente (Laplaciano) en gris
  function nitidez(d, w, h) {
    let s = 0;
    for (let y = 1; y < h - 1; y += 2) for (let x = 1; x < w - 1; x += 2) {
      const g = i => d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11, i = (y * w + x) * 4;
      const l = 4 * g(i) - g(i - 4) - g(i + 4) - g(i - w * 4) - g(i + w * 4);
      s += l * l;
    }
    return s;
  }

  // v55: último control del recuadro: tiene que ser la CARTA (ni la mica ni el toploader ni solo el centro).
  function cartaExacta(s, data, w, h, p, ref) {
    if (globalThis.__sinBanda) return p;
    if (s === 'back') { const r = dorsoPorBorde(data, w, h, p); if (r) return r.pts; }
    else if (ref && ref.base) { const r = frentePorBorde(data, w, h, p, ref); if (r) return r.pts; }
    else { const r = frenteSinRef(data, w, h, p); if (r) { r.pts.crecido = true; return r.pts; } }
    return p;
  }

  // Encuentra la carta en la foto (afinando bordes), la endereza y, si todo salió bien, sigue solo.
  function autoDetect(hint, fromScan) {
    fzSide = side; fzCard = curId;
    marcoVisto = null;
    const data = fctx.getImageData(0, 0, fz.width, fz.height).data;
    let q = detectCardQuad(data, fz.width, fz.height, true);
    mesaColor = q ? q.bg : null;
    // contorno + los 4 bordes rectos: sirve aunque un dedo tape una esquina o esté en funda rígida
    const ref = side === 'front' ? refOf(cur()) : { sig: BACK_SIG };
    const elegido = bestCardQuad(data, fz.width, fz.height, q, ref && ref.sig);
    let found = !!elegido.pts;
    let p = elegido.pts;
    if (!p && hint && plausibleCardBox(hint)) { const hq = orderQuad(hint); p = refineQuad(data, fz.width, fz.height, hq, q ? q.bg : [30, 30, 30]) || hq; found = true; }
    // Con la imagen oficial: confirma que es la carta entera (no solo el interior) y la pone derecha.
    // el dorso es siempre el mismo diseño: su huella sirve de referencia aunque no sepamos la carta
    if (p && ref) {
      const m = matchReference(data, fz.width, fz.height, p, ref.sig, q ? q.bg : [30, 30, 30]);
      if (m && m.sim > 0.3) p = m.pts;
    }
    if (p) p = cartaExacta(side, data, fz.width, fz.height, p, ref);
    const entera = p ? null : fullImageCorners(fz.width, fz.height);
    pts = p || entera || defaultCorners(fz.width, fz.height);
    frozen = true;
    processSide();
    const c = cur(), ent = c && c.sides[side];
    if (side === 'front' && c && !c.identManual) reconocer(c);
    else if (side === 'front' && c && c.ident) { recordarCarta(c); Promise.resolve(loadRef(c)).then(() => rehacerFrente(c)).catch(() => {}); }
    const forma = found ? cardShape(pts) : null;
    const estirada = !!(forma && forma.ratioErr > 0.04);
    const limpio = found && !estirada && ent && !ent.quality.issues.length && ent.frameAuto && ent.frameSeguro;
    // si algo quedó dudoso, puede ser por no conocer aún la carta: al reconocerla se revisa y sigue sola
    esperaAvance = found && !estirada && fromScan !== false && !limpio && side === 'front' && c ? c.id : null;
    if (limpio && fromScan !== false) {
      showReview();
      toast(side === 'front' ? `¡Listo el frente, ${NOMBRE}! ✨` : '¡Dorso listo! Preparando tu resultado… 🎉');
      localStorage.setItem('pregrade_guia_vista', '1');
      autoNext = setTimeout(() => { if (step === (side === "front" ? 2 : 3)) goStep(side === "front" ? 3 : 4); }, 2700);
      return;
    }
    showReview(estirada ? `${NOMBRE}, la carta se ve un poco más larga de lo normal: puede estar dentro de una funda o el teléfono quedó inclinado. Para medir el centrado exacto, sácala de la funda, ponla sobre algo oscuro y liso, y toma la foto con el teléfono derecho encima.`
      : found ? 'Échale un vistazo a la foto antes de seguir.'
      : entera ? 'Parece que la foto ya venía recortada justo a la carta, así que la usé entera.'
      : 'Uy, no encontré bien la carta. ¿Probamos de nuevo sobre algo oscuro, con la carta entera en la foto?');
  }

  function showReview(msg) {
    vid.hidden = true; $('camBox').hidden = true; $('camBox').classList.remove('live');
    const b = $('camBox').style; b.width = ''; b.height = '';
    $('modoCaptura').hidden = true; $('modoRevision').hidden = false;
    if (fz.width && pts.length === 4) showFrozen();
    camMsg('');
    drawWarp();
    renderQuality(msg);
  }

  function renderQuality(msg) {
    const c = cur(), ent = c && c.sides[side];
    if (!ent) { $('calidad').innerHTML = ''; return; }
    const issues = ent.quality.issues;
    const LADO = { iL: 'izquierdo', iR: 'derecho', iT: 'de arriba', iB: 'de abajo' };
    const dud = (ent.frameDudosos || []).map(k => LADO[k]);
    const marco = !ent.frameAuto
      ? `<div class="note mid" style="margin-top:8px"><span>📐</span><div>No logré ver bien dónde termina el borde de color, así que el centrado es aproximado. ¿La escaneamos de nuevo con buena luz, sobre algo de otro color que el borde y con la carta entera en la foto?</div></div>`
      : dud.length >= 2
      ? `<div class="note mid" style="margin-top:8px"><span>📐</span><div><strong>La carta se confunde con lo que hay debajo.</strong> Los cantos casi no se ven, así que el centrado no es exacto. Escanéala de nuevo sobre algo que contraste con el borde (por ejemplo, una tela negra o una hoja blanca).</div></div>`
      : dud.length
      ? `<div class="note mid" style="margin-top:8px"><span>📐</span><div>El canto ${dud.join(' y el ')} casi no se distingue de la mesa, así que el centrado puede variar un poco. Sobre algo que contraste con el borde queda exacto.</div></div>`
      : `<div class="note ok" style="margin-top:8px"><span>📐</span><div>Ya medí el centrado por ti, al detalle.</div></div>`;
    $('calidad').innerHTML = (msg ? `<div class="note info" style="margin-bottom:8px"><span>ℹ️</span><div>${esc(msg)}</div></div>` : '') + (issues.length
      ? `<div class="note bad"><span>🙈</span><div><strong>Mejor sacamos otra foto</strong><br>${issues.map(i => esc(i.msg)).join('<br>')}</div></div>`
      : `<div class="note ok"><span>✅</span><div><strong>¡Quedó genial!</strong> Se ve nítida y con buena luz.</div></div>`) + marco;
    $('siguiente').textContent = issues.length ? 'Seguir de todos modos →' : (side === 'front' ? 'Siguiente: el dorso →' : 'Ver mi resultado →');
  }

  // La foto con el contorno verde. Cuando cambia, el contorno se desliza hasta su lugar
  // (desde el cuadro guía la primera vez): se ve cómo se acomoda solo a la carta.
  let marcoVisto = null, marcoRaf = 0, revelaT = 0;
  function showFrozen() {
    if (!fz.width || !fz.height) return;
    const scale = Math.min(1, 900 / fz.width);
    cv.width = Math.round(fz.width * scale); cv.height = Math.round(fz.height * scale);
    if (pts.length !== 4) { ctx.drawImage(fz, 0, 0, cv.width, cv.height); return; }
    const hasta = pts.map(p => [p[0], p[1]]);
    const primera = !marcoVisto;
    const desde = marcoVisto || defaultCorners(fz.width, fz.height);
    clearTimeout(revelaT);
    if (primera) $('revela').classList.remove('listo');
    const quieto = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dur = quieto ? 0 : marcoVisto ? 350 : 750, t0 = performance.now();
    cancelAnimationFrame(marcoRaf);
    const ease = t => 1 - Math.pow(1 - t, 3);
    const paso = now => {
      if (!fz.width || !fz.height) return;   // ya se cambió de foto o de paso
      const t = dur ? Math.min(1, (now - t0) / dur) : 1, e = ease(t);
      const q = desde.map((p, i) => [p[0] + (hasta[i][0] - p[0]) * e, p[1] + (hasta[i][1] - p[1]) * e]);
      ctx.drawImage(fz, 0, 0, cv.width, cv.height);
      // fuera de la carta, un poco más oscuro: resalta lo que se va a medir
      ctx.save(); ctx.fillStyle = `rgba(0,0,0,${0.35 * e})`; ctx.beginPath(); ctx.rect(0, 0, cv.width, cv.height);
      q.slice().reverse().forEach(([x, y], i) => { const v = toView(x, y); i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1]); });
      ctx.closePath(); ctx.fill('evenodd'); ctx.restore();
      ctx.strokeStyle = '#22c55e'; ctx.lineWidth = Math.max(3, cv.width / 220); ctx.lineJoin = 'round'; ctx.beginPath();
      q.forEach(([x, y], i) => { const v = toView(x, y); i ? ctx.lineTo(v[0], v[1]) : ctx.moveTo(v[0], v[1]); });
      ctx.closePath(); ctx.stroke();
      if (t < 1) marcoRaf = requestAnimationFrame(paso);
      else { marcoVisto = hasta; if (primera) revelaT = setTimeout(() => { $('revela').classList.add('listo'); dibujarMarcoInterior(true); }, quieto ? 0 : 500); }
    };
    if (dur) marcoRaf = requestAnimationFrame(paso); else paso(t0);
  }

  const fotoFrente = {};   // id de la carta -> { data, w, h, pts, mesa } (solo memoria, para rehacer el frente)
  function processSide() {
    const c = cur();
    if (!c || pts.length !== 4 || !fz.width) return;
    const data = fctx.getImageData(0, 0, fz.width, fz.height).data;
    const pts0 = pts.map(p => [p[0], p[1]]);   // el recorte de la foto tal cual: todo se rehace desde aquí
    pts = procesar(c, side, data, fz.width, fz.height, pts, mesaColor);
    if (side === 'front') fotoFrente[c.id] = { data, w: fz.width, h: fz.height, pts, pts0, mesa: mesaColor, huella: huellaFoto(data), giro: false };
    else { for (const k in fotoLado) if (!k.startsWith(c.id + ':')) delete fotoLado[k]; fotoLado[c.id + ':' + side] = { data, w: fz.width, h: fz.height, pts }; }
    if (fz.width) showFrozen();
    drawWarp();
  }

  // Endereza, mide el centrado (corrigiendo el recorte si hace falta) y analiza. Devuelve el recorte final.
  function procesar(c, s, data, w, h, quad, mesa) {
    let base = new Uint8ClampedArray(warpImage(data, w, h, quad));
    const auto = autoFrame(c, s, data, w, h, quad, base);
    if (auto && auto.pts && auto.pts !== quad) {
      quad = auto.pts.map(p => [p[0], p[1]]);
      base = new Uint8ClampedArray(warpImage(data, w, h, quad));
    }
    const ref = refBaseFor(c, s, base);
    const frame = auto ? auto.frame : { ...FRAME_FALLBACK };
    if (s === side) writeSliders(frame);
    // recorte sin confirmar (sin centrado medido y sin las 4 esquinas redondas de una carta): no se revisa
    // el blanqueado, porque lo "blanco" podría ser la mesa, el dibujo o un brillo
    const cantosDudosos = !(auto && auto.fino && auto.seguro) && esquinasRedondas(data, w, h, quad).redondas < 3;
    const res = analyze(base, pxFrame(frame), ref, mesa, cantosDudosos);
    c.sides[s] = { res, cantosDudosos, quality: qualityCheck(base, ref), frame, frameAuto: !!(auto && auto.fino),
      frameSeguro: !!(auto && auto.fino && auto.seguro), confirmada: !!(auto && auto.confirmada), incoherente: !!(auto && auto.incoherente) || (s === 'front' && !(auto && auto.fino)), motivoSinMedir: auto && auto.motivo || null, frameDudosos: auto && auto.dudosos || [], mesa, metodo: auto && auto.metodo || 'aprox', aprox: auto && auto.aprox || 0,
      dibujo: auto && auto.dibujo ? { dx: +auto.dibujo.dx.toFixed(2), dy: +auto.dibujo.dy.toFixed(2), sx: auto.dibujo.sx, sy: auto.dibujo.sy, score: +auto.dibujo.score.toFixed(3) } : null,
      marks: zoomMarcas(defectMap(base, res, pxFrame(frame), ref, mesa), base, s === 'front' && !ref), thumb: miniatura(base) };
    baseMem[c.id + ':' + s] = base;
    save();
    return quad;
  }

  // Borde interior (centrado) sin intervención: 1) detectFrame en la copia enderezada da una primera
  // idea; 2) measureCentering lo mide en la foto original con precisión de fracción de píxel. Si la
  // primera idea falla, se usa como guía dónde está el borde interior en la imagen oficial de esa carta
  // (con más tolerancia, porque cada impresión está corrida distinto) y, en último caso, el típico.
  // Diferencia (en puntos de centrado, p. ej. 54 vs 56 = 2) entre dos medidas, en el peor eje.
  function difCentrado(a, b) {
    const r = (p, q) => p / (p + q) * 100;
    return Math.max(Math.abs(r(a.iL, a.iR) - r(b.iL, b.iR)), Math.abs(r(a.iT, a.iB) - r(b.iT, b.iB)));
  }
  // La carta tiene que verse grande en la foto: con la carta chica cada franja mide pocos píxeles y un
  // píxel de error ya mueve el centrado ~2 puntos (en el banco: carta al 40 % de la foto → 7 puntos mal).
  const ALTO_MIN = 900;
  function autoFrame(c, s, data, sw, sh, quad, base) {
    let r;
    const crecido = !!quad.crecido;
    const confirmada = esquinasRedondas(data, sw, sh, quad).redondas >= 3;
    const deMica = esDeMica(quad);
    MARGEN_CANTO = deMica ? 2 : confirmada ? 5 : 12;
    // con las esquinas ya confirmadas, una franja de otro color pegada a un solo lado (la página de un libro,
    // el filo de algo) se quita antes de medir
    // v52 — carta SIN BORDE liso (Mew RGB del 30 aniversario y otras con el dibujo hasta el canto): no hay
    // borde que medir. Se probó medir la línea fina del marco (marcoPorLinea) y erraba hasta 3 puntos: no se
    // usa. Solo vale una medida por lado entero segura o confirmada por el calco oficial; si no, sin número.
    const sinBordeTex = s === 'front' && !!base && sinBordeLiso(base).sinBorde;
    if (confirmada && !deMica) { const q2 = quitarFranjaAjena(data, sw, sh, quad); if (q2 !== quad && esquinasRedondas(data, sw, sh, q2).redondas >= 3) { quad = q2; base = new Uint8ClampedArray(warpImage(data, sw, sh, quad)); } }
    try { r = autoFrame0(c, s, data, sw, sh, quad, base); } finally { MARGEN_CANTO = 12; }
    if (confirmada && !deMica && r && r.pts) { const q3 = quitarFranjaAjena(data, sw, sh, r.pts); if (q3 !== r.pts && esquinasRedondas(data, sw, sh, q3).redondas >= 3) { MARGEN_CANTO = 2; try { const r2 = autoFrame0(c, s, data, sw, sh, q3, new Uint8ClampedArray(warpImage(data, sw, sh, q3))); if (r2) r = r2; } finally { MARGEN_CANTO = 12; } } }
    // v52: la medida fina pudo correr el recuadro hacia el filo de la mica o un brillo. Si el recuadro nuevo cae
    // peor en el canto que el de entrada, se vuelve al de entrada y no se da número (el borde se midió desde
    // un canto equivocado)
    if (s === 'front' && r && r.pts && r.pts !== quad) {
      const hq = (Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) + Math.hypot(quad[2][0] - quad[1][0], quad[2][1] - quad[1][1])) / 2;
      const mov = Math.max(...r.pts.map((p, i) => Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1])));
      if (mov > 0.005 * hq) {
        const sIn = puntajeCanto(data, sw, sh, quad), sOut = puntajeCanto(data, sw, sh, r.pts);
        if (sIn > sOut + 0.5) r = { ...r, pts: quad, seguro: false, dudosos: ['centrado'], incoherente: true, motivo: r.motivo || null };
      }
    }
    // v55: la medida fina no puede llevar el recuadro fuera de donde empieza el borde (al filo de la mica o
    // del toploader): si el de entrada sí empieza en el borde y el nuevo no, se vuelve al de entrada sin número
    if (r && r.pts && r.pts !== quad) {
      const esB = s === 'back' ? AZUL_DORSO : (() => { const rf = refOf(c), cb = (rf && rf.base && colorBordeOficial(rf.base, rf.frame)) || colorBordeDentro(data, sw, sh, quad); if (!cb) return null; const f = esColorDe(cb); f.medida = (r, g, b) => -(Math.abs(r - cb[0]) + Math.abs(g - cb[1]) + Math.abs(b - cb[2])); return f; })();
      const hq = (Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) + Math.hypot(quad[2][0] - quad[1][0], quad[2][1] - quad[1][1])) / 2;
      const mov = Math.max(...r.pts.map((p, i) => Math.hypot(p[0] - quad[i][0], p[1] - quad[i][1])));
      if (esB && mov > 1.0 && !globalThis.__sinGuardia) {
        const op = s === 'back' ? { medida: (r, g, b) => b - Math.max(r, g) } : { frac: 0.8, tolPx: 1.5, medida: esB.medida };
        const ok0 = cantoPorBanda(data, sw, sh, quad, esB, op);
        // para acusar mica el corrimiento tiene que ser mayor que lo borroso del canto: en fotos reales el filo
        // del cartón ocupa 2–5 px y la medida fina lo pone un poco distinto sin que haya mica
        const bN = ok0 && porBanda(data, sw, sh, r.pts, esB, s === 'back' ? { ...op, anchoK: globalThis.__anchoKG ?? 0.8 } : op), b0 = ok0 && porBanda(data, sw, sh, quad, esB, op);
        if (ok0 && bN && !b0)
          r = { ...r, pts: quad, seguro: false, dudosos: ['centrado'], incoherente: true, motivo: r.motivo || 'mica' };
      }
    }
    // agrandado sin la imagen oficial (tomaba solo el centro): el recorte sí, el número espera a reconocerla
    if (r && crecido && s === 'front' && !(refOf(c) && refOf(c).base)) r = { ...r, seguro: false, dudosos: ['centrado'], incoherente: true, motivo: r.motivo || 'sinref' };
    if (!r || r.incoherente) return r;
    // sin borde liso y sin la línea del marco: solo vale si el calco de la imagen oficial lo confirmó
    // y además lo que se midió como borde es del mismo color que el dibujo de adentro (no hay borde de verdad;
    // en doradas y plateadas con brillos la franja del borde sí es distinta del dibujo y se mide normal)
    let sinBorde = false;
    if (sinBordeTex && r.frame) {
      const b2 = r.pts && r.pts !== quad ? new Uint8ClampedArray(warpImage(data, sw, sh, r.pts)) : base;
      const dv = Object.values(bordeDistinto(b2, r.frame).difs).sort((a, b) => a - b);
      sinBorde = (dv[1] + dv[2]) / 2 < 80;
    }
    if (sinBorde && !r.confirmada && !(r.metodo === 'lado' && r.seguro)) return { ...r, seguro: false, dudosos: ['centrado'], incoherente: true, motivo: 'sinborde' };
    // el borde impreso suma entre ~2 mm (Sun & Moon) y ~9,5 mm (era EX) por eje, según el diseño: fuera de
    // eso es que se sumó otra cosa (otra carta pegada, el filo de un toploader) o se cortó
    if (s === 'front') {
      const lr = (r.frame.iL + r.frame.iR) * 0.63, tb = (r.frame.iT + r.frame.iB) * 0.88;
      if (lr > 10.5 || tb > 10.5 || lr < 1.5 || tb < 1.5) return { ...r, seguro: false, dudosos: ['centrado'], incoherente: true, motivo: 'ancho' };
    }
    const q = r.pts || quad, alto = (Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]) + Math.hypot(q[2][0] - q[1][0], q[2][1] - q[1][1])) / 2;
    return alto >= ALTO_MIN ? r : { ...r, seguro: false, dudosos: ['centrado'], incoherente: true, motivo: 'chica' };
  }
  // DORSO: el reverso es igual en todas las cartas: borde azul de ~3,15 mm a los lados y ~3,54 mm arriba y
  // abajo (con la carta perfecta). Se mide por lado entero (promedia 80 líneas, el remolino se borra) y se
  // confirma con la medida línea a línea; solo se da número si las dos coinciden, cuadran con el tamaño
  // del dibujo del reverso y el recuadro cae sobre el canto real.
  const FRAME_DORSO = { iL: 5, iR: 5, iT: 4.02, iB: 4.02 };
  function autoDorso(data, sw, sh, quad, base) {
    const mm = f => ({ lr: (f.iL + f.iR) * 0.63, tb: (f.iT + f.iB) * 0.88 });
    const cuadraDorso = f => { const m = mm(f); return Math.abs(m.lr - 6.3) <= 0.7 && Math.abs(m.tb - 7.07) <= 0.7 && Math.abs(m.tb - m.lr - 0.77) <= 0.6; };
    const g0 = detectFrame(base), todas = [];
    for (const [guess, tol] of [[g0, 2], [FRAME_DORSO, 3.5]]) {
      if (!guess) continue;
      const m = measureCentering(data, sw, sh, quad, guess, tol);
      if (m && Object.values(m.frame).every(v => v > 0.5 && v < 20)) todas.push(m);
    }
    const pts = (todas.find(m => m.pts) || {}).pts || quad;
    const cantoDudoso = todas.length > 0 && todas.every(m => m.dudosos.some(k => ['iL', 'iR', 'iT', 'iB'].includes(k)));
    const le = medirLadoEntero(data, sw, sh, pts, true);
    const fina = le ? measureCentering(data, sw, sh, pts, le.frame, 0.8) : null;
    const dif = le && fina ? difCentrado(le.frame, fina.frame) : 99;
    const firme = ladosFirmes(data, sw, sh, pts).ok;
    // v53 (banco de 319 fotos reales de eBay): el control del recuadro (ladosFirmes) tapaba 60 dorsos bien
    // medidos (56 de 60 revisados a ojo: marco justo en el fin del borde azul). En fotos reales los cantos
    // no siempre dan una recta nítida (sombras, mesa con textura, luz cálida). Otra prueba igual de firme
    // contra fundas y mesa: entre el canto y el marco medido, a los 4 lados, tiene que verse AZUL (el borde
    // del reverso). Si el recuadro cayó en el filo de una funda o en la mesa, esa franja es plástico/mesa.
    const azul = le ? bordeAzulDorso(data, sw, sh, pts, le.frame) : false;
    const seguro = !!(le && le.seguro && le.coherente && cuadraDorso(le.frame) && dif <= 0.8 && ((!cantoDudoso && firme) || azul));
    const base0 = le || todas[0];
    if (!base0) return null;
    // el dibujo del reverso tiene un filo más claro por dentro: el salto se ve ~0,4 px (≈0,04 mm) más adentro
    // de donde empieza el dibujo a la izquierda, derecha y arriba (abajo no). Medido al subpíxel en el reverso.
    const CORR = { iL: 0.40 / W * 100, iR: 0.38 / W * 100, iT: 0.34 / H * 100, iB: 0.01 / H * 100 };
    const frameC = {}; for (const k in base0.frame) frameC[k] = +(base0.frame[k] - CORR[k]).toFixed(3);
    const motivo = seguro ? null : !le ? 'sinlado' : !cuadraDorso(le.frame) ? 'tamaño' : dif > 0.8 ? 'discrepan' : cantoDudoso ? 'canto' : !firme ? 'recuadro' : !cuadraDorso(le.frame) ? 'tamaño' : dif > 0.8 ? 'discrepan' : 'dudoso';
    if (window.__dbgDorso) console.log('dorso', JSON.stringify({ le: le && le.frame, leSeg: le && le.seguro, coh: le && le.coherente, fina: fina && fina.frame, dif, firme, cantoDudoso, motivo }));
    return { frame: frameC, fino: true, seguro, dudosos: seguro ? [] : ['centrado'], pts, metodo: 'lado', estable: seguro, incoherente: !seguro, motivo, confirmada: seguro };
  }
  function autoFrame0(c, s, data, sw, sh, quad, base) {
    if (s === 'back') return autoDorso(data, sw, sh, quad, base);
    // Con la imagen oficial: el dibujo mide siempre lo mismo y al imprimirse solo se corre. Cuánto se
    // corrió respecto a la oficial dice el grosor de cada franja, aunque el borde se confunda con el
    // dibujo (arte completo, plateadas, holo). El canto visible solo afina si coincide.
    const ro = s === 'front' ? refOf(c) : null;
    // 0) medida GENERAL, igual para cualquier carta: en la foto original se busca cada canto y dónde
    // termina cada franja de color, por separado. Si queda segura, es la que vale; la imagen oficial
    // solo se usa cuando hace falta (arte completo, borde que se confunde con el dibujo, foto dudosa).
    // Se mide desde dos puntos de partida distintos: si las dos medidas no coinciden, el borde de esta
    // carta engaña al método general (bordes con textura, holo, arte completo) y no se usa.
    let gen = null, lado = null, cantoDudoso = false, genArranques = false;
    const candColor = [];
    // v53 (banco de fotos reales): segunda prueba independiente con el color del borde. Línea por línea,
    // el borde tiene que ser de un color parejo hasta el marco medido (±0,6 px), el mismo a los 4 lados, y
    // por fuera del canto otra cosa. En 170 frentes reales aceptó 5, todas bien medidas (revisadas a ojo).
    const porColor = () => {
      if (globalThis.__sinColor) return null;
      for (const c of candColor) if (bordeColorFrente(data, sw, sh, c.pts, c.frame).ok)
        return { frame: c.frame, fino: true, seguro: true, dudosos: [], pts: c.pts, metodo: 'color', estable: true, incoherente: false, confirmada: true };
      return null;
    };
    if (s === 'front') {
      const g0 = detectFrame(base), ms = [], todas = [];
      for (const [guess, tol] of [[g0, 2], [FRAME_FALLBACK, 3.5]]) {
        if (!guess) continue;
        const m = measureCentering(data, sw, sh, quad, guess, tol, 0, true);   // frente: borde igual a los 4 lados
        if (m) todas.push(m);
        if (m && Object.values(m.frame).every(v => v > 0.8 && v < 20) && (m.seguro || m.coherente === false)) ms.push(m);
      }
      // ¿se ve el canto de la carta en los 4 lados? (borde oscuro sobre mesa oscura, plateado sobre blanco):
      // si no, no se sabe dónde termina la carta y ninguna medida directa es confiable
      cantoDudoso = todas.length > 0 && todas.every(m => m.dudosos.some(k => ['iL', 'iR', 'iT', 'iB'].includes(k)));
      // El borde impreso mide lo mismo en mm a los 4 lados (el centrado solo lo reparte distinto): la
      // suma izquierda+derecha debe ser igual a arriba+abajo. Si no, se midió mal (brillos holo, texto).
      const coherente = m => m.coherente !== false && Math.abs((m.frame.iL + m.frame.iR) * 0.63 - (m.frame.iT + m.frame.iB) * 0.88) <= 0.6;
      const estable = ms.length === 2 && difCentrado(ms[0].frame, ms[1].frame) <= 1 && coherente(ms[0]);
      genArranques = estable && !cantoDudoso;
      const estable2 = estable && !cantoDudoso;
      // sin medida segura NO se da número: "No pude medir bien" (mejor eso que un centrado que no es)
      if (ms.length) gen = { frame: ms[0].frame, fino: true, seguro: estable2, dudosos: estable2 ? [] : ['centrado'], pts: ms[0].pts, metodo: 'general', estable: estable2, incoherente: !estable2 };
      // Medida por LADO ENTERO (promedia ~80 líneas alineadas a su canto): los brillos del borde
      // (glitter, holo) se borran y queda la recta donde termina el borde. En el banco de bordes con
      // brillos, cuando es segura no falló nunca (error máx. 0,4), y la general "estable" se equivocaba
      // hasta 8 puntos. Se mide sobre el canto ya corregido.
      const ptsL = ms.length && ms[0].pts ? ms[0].pts : quad;
      const le = cantoDudoso ? null : medirLadoEntero(data, sw, sh, ptsL);
      // v53: candidatos para la prueba del color del borde (fotos reales), por si nada más queda seguro
      // (sin la regla izq+der = arr+abj: las cartas viejas no la cumplen y la prueba ya mira cada lado al px)
      for (const m of todas) if (Object.values(m.frame).every(v => v > 0.8 && v < 20)) candColor.push({ frame: m.frame, pts: m.pts || quad });
      if (le) candColor.push({ frame: le.frame, pts: ptsL });
      // y se confirma midiendo línea a línea justo ahí: con un borde muy fino y brillos (85/15 dorado) el
      // lado entero se corrió 2 puntos y la medida línea a línea no lo acompañaba (en las buenas: ≤0,2)
      const fnL = le && le.seguro ? measureCentering(data, sw, sh, ptsL, le.frame, 0.8, 0, true) : null;
      if (le && le.seguro && fnL && difCentrado(fnL.frame, le.frame) <= 0.8) lado = { frame: le.frame, fino: true, seguro: true, dudosos: [], pts: ptsL, metodo: 'lado', estable: true, incoherente: false };
      // (el lado entero aunque no se haya confirmado sirve de testigo: si choca con la general, alguna falla)
      const testigo = lado || (le && le.seguro ? le : null);
      if (gen && estable && testigo && difCentrado(gen.frame, testigo.frame) > 1.5) {
        // no coinciden: la general se dejó engañar por un brillo o un texto del borde
        gen = { ...gen, estable: false, seguro: false, dudosos: ['centrado'], incoherente: true };
      } else if (gen && estable && lado) gen = { ...gen, confirmada: true };
      if (gen && estable && !lado && testigo && fnL && difCentrado(fnL.frame, testigo.frame) > 0.8) {
        // el lado entero no se confirmó línea a línea: zona difícil (brillos, borde fino); la general sola no basta
        gen = { ...gen, estable: false, seguro: false, dudosos: ['centrado'], incoherente: true };
      }
      if (!(ro && ro.frameFino && ro.base)) {
        // sin carta elegida no hay calco que avise de un recuadro mal puesto: cada lado del recuadro
        // tiene que caer sobre el canto real; si no, no se da número
        const firme = q => ladosFirmes(data, sw, sh, q).ok;
        if (gen && gen.estable) { if (firme(gen.pts || quad)) return gen; gen = { ...gen, estable: false, seguro: false, dudosos: ['centrado'], incoherente: true }; }
        if (lado) { if (firme(lado.pts)) return lado; lado = null; }
        const pc = porColor(); if (pc) return pc;
      }
    }
    const promedioCon = (frame, pts, cuadra) => {
      const g0 = gen && gen.frame && genArranques ? gen : null;
      if (!g0 || !cuadra || difCentrado(g0.frame, frame) > 3) return null;
      const fr = {}; for (const kk in frame) fr[kk] = +((frame[kk] + g0.frame[kk]) / 2).toFixed(2);
      return { frame: fr, fino: true, seguro: true, dudosos: [], pts: g0.pts || pts, metodo: 'promedio', incoherente: false, aprox: +(difCentrado(g0.frame, frame) / 2).toFixed(1) };
    };
    if (ro && ro.frameFino && ro.base) {
      // 1) calcar el dibujo oficial por zonas (corrige recortes torcidos o comidos) y buscar el canto
      const reg = artRegister(base, ro.base, data, sw, sh, quad);
      if (reg && reg.n >= 10 && reg.score >= 0.5) {
        const k = cantoPorDibujo(data, sw, sh, reg.aFoto);
        const rf = ro.frameFino;
        // cada canto por separado (k.x.a / k.x.b): la carta real puede medir 1–3 px distinto de la oficial
        const ax = k.x.a ?? k.x.e, bx = k.x.b ?? k.x.e, ay = k.y.a ?? k.y.e, by = k.y.b ?? k.y.e;
        const frame = { iL: rf.iL - ax / W * 100, iR: rf.iR + bx / W * 100, iT: rf.iT - ay / H * 100, iB: rf.iB + by / H * 100 };
        const bien = k.x.fuerza >= 12 && k.y.fuerza >= 12 && Object.values(frame).every(v => v > 0.3 && v < 20);
        if (bien) {
          for (const kk in frame) frame[kk] = +frame[kk].toFixed(2);
          const pts = [[ax, ay], [W + bx, ay], [W + bx, H + by], [ax, H + by]].map(([u, v]) => reg.aFoto(u, v));
          const cuadra = Math.abs((frame.iL + frame.iR) * 0.63 - (frame.iT + frame.iB) * 0.88) <= 0.6;
          // la general manda si es estable y coincide con el calco oficial (±1,5 puntos)
          if (gen && gen.estable && difCentrado(gen.frame, frame) <= 1.5) return { ...gen, confirmada: true };
          if (lado && difCentrado(lado.frame, frame) <= 1.5) return { ...lado, confirmada: true };
          // el calco no cuadra con la regla del borde, pero el lado entero sí es seguro: vale el lado entero
          if (lado && !cuadra) return lado;
          // v50 (comparativo con otras apps): la medida general (estable en sus dos arranques) y el calco
          // oficial no coinciden al ±1,5 pero sí al ±3: las dos miden la misma carta con 1–2 puntos de
          // diferencia. Antes no se daba número (6 de 12 cartas limpias del set quedaban "sin medir", y las
          // otras apps siempre dan uno). Ahora se da el PROMEDIO marcado como aproximado (±la mitad de la
          // diferencia): en el set el promedio quedó a ≤1 punto de la verdad en las 6.
          const pr = promedioCon(frame, pts, cuadra); if (pr) return pr;
          // el calco SOLO (sin una medida directa que lo confirme) no da número: en el banco acertó 1 vez y
          // se pasó 1–1,6 puntos otras 2; si choca con una medida directa, alguna de las dos se equivoca.
          const vale = false;
          return { frame, fino: true, seguro: vale, dudosos: vale ? [] : ['centrado'], pts, metodo: 'oficial', incoherente: !vale, dibujo: { dx: -k.x.e, dy: -k.y.e, sx: 1, sy: 1, score: reg.score, zonas: reg.n } };
        }
      }
      // El calco no calzó con la foto: con la carta elegida eso suele querer decir que el recuadro está
      // mal (agarró una funda, cortó un trozo). Solo vale si las DOS medidas directas coinciden.
      if (gen && gen.estable && lado && difCentrado(gen.frame, lado.frame) <= 1.5) return { ...gen, confirmada: true };
      if (gen && gen.estable) gen = { ...gen, estable: false, seguro: false, dudosos: ['centrado'], incoherente: true };
      if (lado && !(gen && gen.frame && difCentrado(gen.frame, lado.frame) <= 1.5)) lado = null;
      if (lado) return lado;
      // 2) si no se pudo calcar: comparar el dibujo entero (corrimiento y tamaño)
      const warpDe = q => new Uint8ClampedArray(warpImage(data, sw, sh, q));
      const m0 = measureCentering(data, sw, sh, quad, ro.frameFino, 3.5);
      let q2 = m0 && m0.pts ? m0.pts : quad, b2 = q2 === quad ? base : warpDe(q2);
      let fit = artFit(b2, ro.base);
      if (fit.score >= 0.4) {
        // si el dibujo se ve más grande o más chico que el oficial, el recorte se comió un canto o
        // agarró de más: se corrige por el lado cuyo canto se ve mejor
        const malX = Math.abs(fit.sx - 1) >= 0.008, malY = Math.abs(fit.sy - 1) >= 0.008;
        if (malX || malY) {
          const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], q2);
          const aFoto = (u, v) => { const k = Hm[6] * u + Hm[7] * v + 1; return [(Hm[0] * u + Hm[1] * v + Hm[2]) / k, (Hm[3] * u + Hm[4] * v + Hm[5]) / k]; };
          const xs = malX ? [[0, fit.sx * W], [W - fit.sx * W, W]] : [[0, W]];
          const ys = malY ? [[0, fit.sy * H], [H - fit.sy * H, H]] : [[0, H]];
          let mejor = null;
          for (const [x0, x1] of xs) for (const [y0, y1] of ys) {
            const p = [aFoto(x0, y0), aFoto(x1, y0), aFoto(x1, y1), aFoto(x0, y1)];
            if (!p.every(([x, y]) => x >= 0 && y >= 0 && x < sw && y < sh)) continue;
            const e = edgeContrast(data, sw, sh, p), v = e.score + e.mean / 200;
            if (!mejor || v > mejor.v) mejor = { p, v };
          }
          if (mejor) {
            const m1 = measureCentering(data, sw, sh, mejor.p, ro.frameFino, 3.5);
            q2 = m1 && m1.pts ? m1.pts : mejor.p; b2 = warpDe(q2);
            fit = artFit(b2, ro.base);
          }
        }
      }
      if (fit.score >= 0.45) {
        // corrimiento de la impresión respecto al canto, en px de la oficial
        const ox = (W / 2 * (1 - fit.sx) + fit.dx) / fit.sx, oy = (H / 2 * (1 - fit.sy) + fit.dy) / fit.sy;
        const rf = ro.frameFino;
        const imp = { iL: rf.iL + ox / W * 100, iR: rf.iR - ox / W * 100, iT: rf.iT + oy / H * 100, iB: rf.iB - oy / H * 100 };
        if (Object.values(imp).every(v => v > 0.3 && v < 20)) {
          const m = measureCentering(data, sw, sh, q2, imp, 0.8);
          // el canto visible solo afina el corrimiento si los dos lados de cada par están de acuerdo
          // (así la suma de las dos franjas sigue siendo la del dibujo oficial)
          const frame = {};
          for (const [a, b] of [['iL', 'iR'], ['iT', 'iB']]) {
            let d = 0;
            if (m) {
              const da = m.frame[a] - imp[a], db = imp[b] - m.frame[b];
              if (Math.abs(da) <= 0.35 && Math.abs(db) <= 0.35 && Math.abs(da - db) <= 0.25) d = (da + db) / 2;
            }
            frame[a] = +(imp[a] + d).toFixed(2); frame[b] = +(imp[b] - d).toFixed(2);
          }
          const vale2 = false;   // igual que el calco: solo no basta
          const pr = promedioCon(frame, q2, Math.abs((frame.iL + frame.iR) * 0.63 - (frame.iT + frame.iB) * 0.88) <= 0.6); if (pr) return pr;
          return { frame, fino: true, seguro: vale2, dudosos: [], pts: q2, dibujo: fit, metodo: 'oficial', incoherente: !vale2 };
        }
      }
    }
    if (lado) return lado;
    if (gen && !gen.seguro) { const pc = porColor(); if (pc) return pc; }
    if (gen) return gen;                                   // general sin confirmar: queda como dudosa
    const tries = [];
    const g = detectFrame(base);
    if (g) tries.push([g, 2]);
    const r = s === 'front' ? refOf(c) : null;
    if (r && r.frame) tries.push([r.frame, 2.5]);
    tries.push([FRAME_FALLBACK, 3.5]);
    for (const [guess, tol] of tries) {
      const m = measureCentering(data, sw, sh, quad, guess, tol);
      if (m && Object.values(m.frame).every(v => v > 0.8 && v < 20))
        return { frame: m.frame, fino: true, seguro: m.seguro, dudosos: m.dudosos, pts: m.pts, incoherente: s === 'front' && !m.seguro };
    }
    return g ? { frame: g, fino: false, seguro: false, dudosos: [], incoherente: s === 'front' } : null;
  }

  // Miniatura JPEG de la carta enderezada (para el esquema de defectos). Solo en este dispositivo.
  const mini = document.createElement('canvas');
  function miniatura(base) {
    const full = document.createElement('canvas'); full.width = W; full.height = H;
    full.getContext('2d').putImageData(new ImageData(base, W, H), 0, 0);
    mini.width = 270; mini.height = Math.round(270 * H / W);
    mini.getContext('2d').drawImage(full, 0, 0, mini.width, mini.height);
    return mini.toDataURL('image/jpeg', 0.72);
  }

  // Zoom de cada blanqueado (esquina o borde), recortado de la carta enderezada: así se ve con los
  // propios ojos qué encontró y dónde. Un círculo punteado rodea la zona.
  function zoomMarcas(marks, base, sinOficial) {
    const full = document.createElement('canvas'); full.width = W; full.height = H;
    full.getContext('2d').putImageData(new ImageData(base, W, H), 0, 0);
    let n = 0;
    for (const m of marks) {
      if ((m.tipo !== 'Esquina' && m.tipo !== 'Borde') || n >= 10) continue;
      n++;
      const largoPx = m.tipo === 'Borde' ? (m.len || 0) * (m.horiz ? W : H) : 0;
      const lado = Math.min(150, Math.max(46, largoPx + 26));
      // el canto queda a un tercio del recuadro (se ve algo de mesa oscura afuera y el borde adentro)
      let cx = m.px * W, cy = m.py * H;
      const fuera = lado * 0.3;
      if (m.tipo === 'Esquina') { cx = m.x ? W - fuera * 1.2 : fuera * 1.2; cy = m.y ? H - fuera * 1.2 : fuera * 1.2; }
      else if (m.horiz) cy = m.y ? H - fuera : fuera;
      else cx = m.x ? W - fuera : fuera;
      const x0 = cx - lado / 2, y0 = cy - lado / 2;
      const S = 180, z = document.createElement('canvas'); z.width = S; z.height = S;
      const g = z.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.fillStyle = '#16131f'; g.fillRect(0, 0, S, S);
      const k = S / lado;
      g.drawImage(full, 0, 0, W, H, -x0 * k, -y0 * k, W * k, H * k);
      const mx = (m.px * W - x0) * k, my = (m.py * H - y0) * k;
      const rx = m.tipo === 'Borde' && m.horiz ? largoPx / 2 * k + 12 : 22, ry = m.tipo === 'Borde' && !m.horiz ? largoPx / 2 * k + 12 : 22;
      g.strokeStyle = m.sev === 'bad' ? '#ff3b3b' : '#ffb020'; g.lineWidth = 3; g.setLineDash([7, 5]);
      g.beginPath(); g.ellipse(mx, my, Math.min(rx, S / 2 - 3), Math.min(ry, S / 2 - 3), 0, 0, Math.PI * 2); g.stroke();
      m.zoom = z.toDataURL('image/jpeg', 0.8);
      // sin la imagen oficial no puedo descartar que sea un detalle blanco del DIBUJO que llega al canto
      if (sinOficial) { m.sev = 'mid'; m.detalle += ' — ojo: no reconocí la carta, así que no pude compararla con la oficial; si en tu carta el dibujo llega hasta el filo en ese lugar, puede ser parte del dibujo. Míralo en el zoom'; }
    }
    return marks;
  }

  // Carta enderezada con el borde interior medido. Al aparecer, el rectángulo verde se encoge
  // desde el canto de la carta hasta el borde interior: se ve cómo se acomoda.
  let interiorVisto = null, interiorRaf = 0;
  function drawWarp() { dibujarMarcoInterior(false); }
  function dibujarMarcoInterior(desdeCanto) {
    const c = cur();
    const base = c && baseMem[c.id + ':' + side];
    cancelAnimationFrame(interiorRaf);
    if (!base) { wctx.clearRect(0, 0, W, H); interiorVisto = null; return; }
    const img = new ImageData(base, W, H);
    // el frente se mide con la imagen oficial: mientras se reconoce la carta no se muestra una
    // medición provisional (era la que se veía "corrida" si se avanzaba antes de tiempo)
    const ie = identEstado[c.id];
    const general = c.sides.front && ['general', 'lado', 'linea'].includes(c.sides.front.metodo) && c.sides.front.frameSeguro;
    if (side === 'front' && !c.ident && !general && (!ie || ie.st === 'buscando')) {
      wctx.putImageData(img, 0, 0); interiorVisto = null;
      $('centTxt').innerHTML = 'Reconociendo tu carta para medir sus franjas con su imagen oficial… 🔎';
      return;
    }
    const f = pxFrame(readSliders());
    const hasta = [f.l, f.t, W - f.r, H - f.b];
    const desde = desdeCanto || !interiorVisto ? [0, 0, W, H] : interiorVisto;
    const quieto = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dur = quieto || (!desdeCanto && interiorVisto && desde.every((v, i) => Math.abs(v - hasta[i]) < 0.5)) ? 0 : 550, t0 = performance.now();
    const paso = now => {
      const t = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - Math.pow(1 - t, 3);
      const r = desde.map((v, i) => v + (hasta[i] - v) * e);
      wctx.putImageData(img, 0, 0);
      // el borde que se mide (entre el canto y el verde), apenas teñido para que se vea qué se compara
      wctx.save(); wctx.globalAlpha = 0.22 * e; wctx.fillStyle = '#facc15'; wctx.beginPath();
      wctx.rect(0, 0, W, H); wctx.rect(r[0], r[1], r[2] - r[0], r[3] - r[1]); wctx.fill('evenodd'); wctx.restore();
      // canto de la carta (naranja) y fin del borde (verde)
      wctx.strokeStyle = 'rgba(245,158,11,.95)'; wctx.lineWidth = 3; wctx.setLineDash([10, 7]);
      wctx.beginPath(); wctx.roundRect(1.5, 1.5, W - 3, H - 3, 22); wctx.stroke(); wctx.setLineDash([]);
      wctx.strokeStyle = 'rgba(34,197,94,.95)'; wctx.lineWidth = 3;
      wctx.strokeRect(r[0], r[1], r[2] - r[0], r[3] - r[1]);
      if (t >= 1) etiquetasBorde(f);
      if (t < 1) interiorRaf = requestAnimationFrame(paso); else interiorVisto = hasta;
    };
    if (dur) interiorRaf = requestAnimationFrame(paso); else paso(t0);
    const ent = c.sides[side];
    if (ent && ent.incoherente && side === 'back') $('centTxt').innerHTML = ent.motivoSinMedir === 'chica'
      ? `⚠️ <strong>El dorso salió muy chico en la foto</strong>, así que no te doy su centrado. Repite la foto <strong>más cerca</strong> (la carta ocupando unos dos tercios de la foto).`
      : `⚠️ <strong>No pude medir bien el centrado del dorso</strong>, así que no lo uso para la nota (no te doy un número que no sea el real). Repite la foto del dorso sin funda, derecha y sobre algo liso de un color distinto al azul (blanco, gris o madera clara).`;
    else if (ent && ent.incoherente && side === 'front' && ent.motivoSinMedir === 'chica') $('centTxt').innerHTML = `⚠️ <strong>La carta salió muy chica en la foto</strong>, así que no te doy el centrado: cada franja del borde mide tan pocos puntos de la foto que un error mínimo ya cambia el resultado. Repite la foto <strong>más cerca</strong>: que la carta ocupe unos dos tercios de la foto (con un poco de fondo alrededor).`;
    else if (ent && ent.incoherente && side === 'front' && ent.motivoSinMedir === 'sinborde') $('centTxt').innerHTML = `⚠️ <strong>Esta carta no tiene borde liso</strong> (el dibujo llega hasta el canto, como los Mew RGB del 30 aniversario), así que no hay franja de borde que medir y en esta foto no pude confirmar el centrado de forma segura. No te doy un número que no sea el real. Si lo quieres exacto, usa <strong>✋ Frente a mano</strong> en el resultado: pon el rectángulo de afuera en el canto y el de adentro sobre la <strong>línea fina del marco</strong> (en el Mew azul, la roja).`;
    else if (ent && ent.incoherente && side === 'front') $('centTxt').innerHTML = `⚠️ <strong>No pude medir bien el centrado en esta foto</strong>, así que no te doy un número que no sea el real. Pasa cuando el canto de la carta casi no se distingue del fondo o el borde tiene brillos que se confunden. ${c.ident ? 'Revisa que la versión elegida sea la exacta, o repite' : 'Elige la carta exacta arriba, o repite'} la foto sin funda, sobre algo liso de un color distinto al borde de la carta (oscuro si el borde es claro).`;
    else if (ent) $('centTxt').innerHTML = `Centrado: izquierda-derecha <strong>${ratio(ent.res.lr)}</strong> · arriba-abajo <strong>${ratio(ent.res.tb)}</strong>`
      + (ent.aprox ? `<br><small>≈ aproximado (±${String(ent.aprox).replace('.', ',')} puntos): mis dos formas de medir dieron números un poco distintos y te doy el promedio. Si está justo en el límite de una nota, mídelo a mano.</small>` : '')
      + `<span class="leyenda"><span class="ley canto"></span>canto de la carta <span class="ley fin"></span>fin del borde · comparo lo ancho del borde (amarillo) en cada lado</span>`;
  }

  // Cuánto borde tiene cada lado, en %, escrito sobre el propio borde (cada par suma 100).
  function etiquetasBorde(f) {
    const pct = (a, b) => Math.round(a / (a + b) * 100);
    const lab = [[pct(f.l, f.r), f.l / 2, H / 2], [pct(f.r, f.l), W - f.r / 2, H / 2], [pct(f.t, f.b), W / 2, f.t / 2], [pct(f.b, f.t), W / 2, H - f.b / 2]];
    wctx.save(); wctx.font = '700 22px Nunito, system-ui, sans-serif'; wctx.textAlign = 'center'; wctx.textBaseline = 'middle';
    for (const [v, x, y] of lab) {
      const tx = v + '%', w = wctx.measureText(tx).width + 14;
      const cx = Math.min(W - w / 2 - 2, Math.max(w / 2 + 2, x)), cy = Math.min(H - 16, Math.max(16, y));
      wctx.fillStyle = 'rgba(17,24,39,.82)'; wctx.beginPath(); wctx.roundRect(cx - w / 2, cy - 15, w, 30, 15); wctx.fill();
      wctx.fillStyle = '#fff'; wctx.fillText(tx, cx, cy + 1);
    }
    wctx.restore();
  }

  function setFrame(f, persist) {
    writeSliders(f);
    const c = cur(), ent = c && c.sides[side];
    if (!ent) return;
    ent.frame = f;
    const base = baseMem[c.id + ':' + side];
    if (base) { const ref = refBaseFor(c, side, base); ent.res = analyze(base, pxFrame(f), ref, ent.mesa, !!ent.cantosDudosos); ent.marks = zoomMarcas(defectMap(base, ent.res, pxFrame(f), ref, ent.mesa), base, side === 'front' && !ref); }
    drawWarp();
    if (persist) save();
  }

  // ----- Editor a mano del centrado: dos rectángulos -----
  // Verde (círculos) = canto de la carta; azul (cuadrados) = donde termina el borde impreso. Se arrastra
  // cada lado; mientras se arrastra, una lupa muestra la foto original ampliada. Al soltar, la línea se
  // pega al salto de color más claro que tenga cerca (el verde busca más lejos que el azul).
  const fotoLado = {};   // id:lado -> { data, w, h, pts } (solo memoria)
  function fotoDeLado(c, s) { return (s === 'front' && fotoFrente[c.id]) || fotoLado[c.id + ':' + s] || null; }
  function abrirEditor(s0) {
    const sd = s0 || side, c = cur(), ent = c && c.sides[sd], foto = c && fotoDeLado(c, sd);
    if (!ent || !foto) { toast('Toma la foto de nuevo para poder ajustarla a mano'); return; }
    const M = 40, EW = W + 2 * M, EH = H + 2 * M;
    const Hm = homography([[0, 0], [W, 0], [W, H], [0, H]], foto.pts);
    const aFoto = (u, v) => { const k = Hm[6] * u + Hm[7] * v + 1; return [(Hm[0] * u + Hm[1] * v + Hm[2]) / k, (Hm[3] * u + Hm[4] * v + Hm[5]) / k]; };
    const bil = (x, y) => {
      if (x < 0 || y < 0 || x >= foto.w - 1 || y >= foto.h - 1) return [235, 235, 240];
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = (y0 * foto.w + x0) * 4, j = i + foto.w * 4, d = foto.data, o = [0, 0, 0];
      for (let q = 0; q < 3; q++) o[q] = (d[i + q] * (1 - fx) + d[i + 4 + q] * fx) * (1 - fy) + (d[j + q] * (1 - fx) + d[j + 4 + q] * fx) * fy;
      return o;
    };
    // la carta enderezada con M px de foto alrededor (para ver el fondo y poder correr el canto hacia afuera)
    const ext = document.createElement('canvas'); ext.width = EW; ext.height = EH;
    const ex = ext.getContext('2d'), img = ex.createImageData(EW, EH);
    for (let y = 0; y < EH; y++) for (let x = 0; x < EW; x++) {
      const [px, py] = aFoto(x - M + 0.5, y - M + 0.5), c3 = bil(px - 0.5, py - 0.5), o = (y * EW + x) * 4;
      img.data[o] = c3[0]; img.data[o + 1] = c3[1]; img.data[o + 2] = c3[2]; img.data[o + 3] = 255;
    }
    ex.putImageData(img, 0, 0);
    const lum = (x, y) => { const xi = Math.max(0, Math.min(EW - 1, Math.round(x))), yi = Math.max(0, Math.min(EH - 1, Math.round(y))), o = (yi * EW + xi) * 4; return img.data[o] + img.data[o + 1] + img.data[o + 2]; };
    const f0 = pxFrame(ent.frame);
    const ini = { o: { l: 0, t: 0, r: W, b: H }, i: { l: f0.l, t: f0.t, r: W - f0.r, b: H - f0.b } };
    let st = JSON.parse(JSON.stringify(ini));
    const dorso = sd === 'back';

    const ov = document.createElement('div'); ov.className = 'editor';
    ov.innerHTML = `<div class="wrap">
      <h2>Ajustar el centrado a mano</h2>
      <p class="tiny">Arrastra cada línea. <b style="color:#16a34a">Verde (●)</b>: el canto de la carta. <b style="color:#2563eb">Azul (■)</b>: donde termina el borde ${dorso ? 'azul y empieza el dibujo' : 'y empieza el dibujo'}. Al soltar, la línea se pega sola al borde más nítido que tenga cerca.</p>
      <div class="edLienzo"><canvas width="${EW}" height="${EH}"></canvas></div>
      <div class="edFino"><span class="edElegida"></span><button class="light" data-mv="-1">−</button><button class="light" data-mv="1">+</button></div>
      <div class="edCifras"></div>
      <label class="edOpc"><input type="checkbox" id="edOcultar"> Ocultar cifras mientras ajusto</label>
      <label class="edOpc"><input type="checkbox" id="edPegar" checked> Pegar la línea al borde al soltar</label>
      <div class="row" style="margin-top:10px"><button class="light" data-ed="reset">↺ Volver a lo automático</button><button class="light" data-ed="cancel">Cancelar</button></div>
      <button data-ed="ok" style="margin-top:8px;width:100%">✅ Usar este centrado</button>
    </div>`;
    document.body.appendChild(ov); document.body.classList.add('sinScroll');
    const cv2 = ov.querySelector('canvas'), g = cv2.getContext('2d'), cifras = ov.querySelector('.edCifras');
    cv2.style.maxWidth = `calc(64vh * ${EW / EH})`;
    let drag = null, elegida = { rect: 'i', lado: 'l' };   // drag: { rect:'o'|'i', lado:'l'|'t'|'r'|'b', px, py }
    const NOMBRE_LINEA = { o: 'Verde (canto)', i: 'Azul (fin del borde)' }, NOMBRE_LADO = { l: 'izquierda', r: 'derecha', t: 'arriba', b: 'abajo' };
    const mmX = 63 / W, mmY = 88 / H;
    const medidas = () => {
      const o = st.o, i = st.i, sx = W / (o.r - o.l), sy = H / (o.b - o.t);
      const L = (i.l - o.l) * sx, R = (o.r - i.r) * sx, T = (i.t - o.t) * sy, B = (o.b - i.b) * sy;
      return { L, R, T, B, lr: L / (L + R) * 100, tb: T / (T + B) * 100 };
    };
    const pinta = () => {
      g.drawImage(ext, 0, 0);
      const o = st.o, i = st.i, X = u => u + M, Y = v => v + M;
      g.save(); g.fillStyle = 'rgba(250,204,21,.16)'; g.beginPath(); g.rect(X(o.l), Y(o.t), o.r - o.l, o.b - o.t); g.rect(X(i.l), Y(i.t), i.r - i.l, i.b - i.t); g.fill('evenodd'); g.restore();
      g.lineWidth = 2; g.strokeStyle = '#16a34a'; g.strokeRect(X(o.l), Y(o.t), o.r - o.l, o.b - o.t);
      g.strokeStyle = '#2563eb'; g.strokeRect(X(i.l), Y(i.t), i.r - i.l, i.b - i.t);
      const asas = (r, redondo, col) => {
        const pts2 = [[X(r.l), Y((r.t + r.b) / 2)], [X(r.r), Y((r.t + r.b) / 2)], [X((r.l + r.r) / 2), Y(r.t)], [X((r.l + r.r) / 2), Y(r.b)]];
        for (const [x, y] of pts2) { g.fillStyle = col; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); if (redondo) g.arc(x, y, 11, 0, 7); else g.rect(x - 10, y - 10, 20, 20); g.fill(); g.stroke(); }
      };
      asas(o, true, '#16a34a'); asas(i, false, '#2563eb');
      const m = medidas(), ocultar = drag && ov.querySelector('#edOcultar').checked;
      if (!ocultar) {
        g.save(); g.font = '700 20px Nunito, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        const et = (tx, x, y) => { const w = g.measureText(tx).width + 14; g.fillStyle = 'rgba(17,24,39,.8)'; g.beginPath(); g.roundRect(x - w / 2, y - 14, w, 28, 14); g.fill(); g.fillStyle = '#fff'; g.fillText(tx, x, y + 1); };
        et(Math.round(m.lr) + '%', X(i.l) + 42, Y(H / 2)); et(Math.round(100 - m.lr) + '%', X(i.r) - 42, Y(H / 2));
        et(Math.round(m.tb) + '%', X(W / 2), Y(i.t) + 30); et(Math.round(100 - m.tb) + '%', X(W / 2), Y(i.b) - 30);
        g.restore();
      }
      cifras.hidden = !!ocultar;
      ov.querySelector('.edElegida').textContent = `${NOMBRE_LINEA[elegida.rect]} · ${NOMBRE_LADO[elegida.lado]}: mover 0,03 mm`;
      const ex2 = explicarCentrado({ iL: m.L / W * 100, iR: m.R / W * 100, iT: m.T / H * 100, iB: m.B / H * 100 }, dorso);
      cifras.innerHTML = `<div class="edFila"><span>Izq.-der.</span><b>${m.lr.toFixed(1)}/${(100 - m.lr).toFixed(1)}</b><small>${(m.L * mmX).toFixed(2)} mm · ${(m.R * mmX).toFixed(2)} mm</small></div>
        <div class="edFila"><span>Arr.-abajo</span><b>${m.tb.toFixed(1)}/${(100 - m.tb).toFixed(1)}</b><small>${(m.T * mmY).toFixed(2)} mm · ${(m.B * mmY).toFixed(2)} mm</small></div>
        <div class="edFila"><span>Tope por centrado</span><b>PSA ${ex2.psaMax}</b><small>Beckett ${esc(ex2.bgsTope)} · TAG ${ex2.tag.nota} · CGC ${ex2.cgc.nota}</small></div>`;
      if (drag) lupa(drag.px, drag.py);
    };
    // lupa: la foto ampliada ×4 alrededor del dedo, con las líneas, en la esquina contraria
    const lupa = (px, py) => {
      const R = 74, Z = 4, cx = px < EW / 2 ? EW - R - 10 : R + 10, cy = py < EH / 2 ? EH - R - 10 : R + 10;
      g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
      g.imageSmoothingEnabled = false;
      g.drawImage(cv2, px - R / Z, py - R / Z, 2 * R / Z, 2 * R / Z, cx - R, cy - R, 2 * R, 2 * R);
      g.restore();
      g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
      g.strokeStyle = 'rgba(17,24,39,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx - 8, cy); g.lineTo(cx + 8, cy); g.moveTo(cx, cy - 8); g.lineTo(cx, cy + 8); g.stroke();
    };
    const aLienzo = e => { const r = cv2.getBoundingClientRect(); return [(e.clientX - r.left) * EW / r.width, (e.clientY - r.top) * EH / r.height, EW / r.width]; };
    const LADOS = ['l', 'r', 't', 'b'];
    cv2.addEventListener('pointerdown', e => {
      const [x, y, k] = aLienzo(e);
      let mejor = null;
      for (const rect of ['i', 'o']) for (const lado of LADOS) {
        const r = st[rect], vert = lado === 'l' || lado === 'r';
        const pos = vert ? r[lado] + M : r[lado] + M, a0 = (vert ? r.t : r.l) + M, a1 = (vert ? r.b : r.r) + M;
        const along = vert ? y : x, d = Math.abs((vert ? x : y) - pos) + Math.max(0, a0 - along, along - a1);
        if (d <= 26 * Math.max(1, k) && (!mejor || d < mejor.d)) mejor = { rect, lado, d };
      }
      if (!mejor) return;
      e.preventDefault(); cv2.setPointerCapture(e.pointerId);
      drag = { rect: mejor.rect, lado: mejor.lado, px: x, py: y, x0: x, y0: y, v0: st[mejor.rect][mejor.lado] }; elegida = { rect: mejor.rect, lado: mejor.lado }; pinta();
    });
    cv2.addEventListener('pointermove', e => {
      if (!drag) return;
      // movimiento fino: la línea avanza un tercio de lo que se mueve el dedo (la lupa muestra dónde cae)
      const [x, y] = aLienzo(e), vert = drag.lado === 'l' || drag.lado === 'r', v = drag.v0 + ((vert ? x - drag.x0 : y - drag.y0)) / 3;
      const o = st.o, i = st.i, lim = { o: { l: [-M, i.l - 2], r: [i.r + 2, W + M], t: [-M, i.t - 2], b: [i.b + 2, H + M] }, i: { l: [o.l + 2, i.r - 50], r: [i.l + 50, o.r - 2], t: [o.t + 2, i.b - 50], b: [i.t + 50, o.b - 2] } }[drag.rect][drag.lado];
      st[drag.rect][drag.lado] = Math.max(lim[0], Math.min(lim[1], v));
      drag.px = x; drag.py = y; pinta();
    });
    // pegar al salto de color más fuerte cerca (perfil promediado a lo largo del 60 % central del lado)
    const pegar = (rect, lado) => {
      const r = st[rect], vert = lado === 'l' || lado === 'r', p0 = r[lado], rad = rect === 'o' ? 7 : 3, paso = 0.25;
      const a0 = vert ? r.t + (r.b - r.t) * 0.2 : r.l + (r.r - r.l) * 0.2, a1 = vert ? r.t + (r.b - r.t) * 0.8 : r.l + (r.r - r.l) * 0.8;
      const perfil = p => { let s = 0, n = 0; for (let a = a0; a <= a1; a += 3) { s += vert ? lum(p + M, a + M) : lum(a + M, p + M); n++; } return s / n; };
      let mejor = null;
      for (let p = p0 - rad; p <= p0 + rad; p += paso) {
        const gq = Math.abs(perfil(p + 1) - perfil(p - 1));
        if (!mejor || gq > mejor.g) mejor = { p, g: gq };
      }
      if (mejor && mejor.g >= 12) r[lado] = mejor.p;
    };
    const suelta = () => {
      if (!drag) return;
      if (ov.querySelector('#edPegar').checked) pegar(drag.rect, drag.lado);
      drag = null; pinta();
    };
    cv2.addEventListener('pointerup', suelta); cv2.addEventListener('pointercancel', suelta);
    ov.querySelector('#edOcultar').addEventListener('change', pinta);
    const cerrar = () => { ov.remove(); document.body.classList.remove('sinScroll'); };
    ov.addEventListener('click', e => {
      const a = e.target.closest('[data-ed],[data-mv]'); if (!a) return;
      if (a.dataset.mv) { const r = st[elegida.rect], lado = elegida.lado; r[lado] += +a.dataset.mv * 0.25; pinta(); return; }
      if (a.dataset.ed === 'reset') { st = JSON.parse(JSON.stringify(ini)); pinta(); }
      else if (a.dataset.ed === 'cancel') cerrar();
      else if (a.dataset.ed === 'ok') {
        const o = st.o, nuevos = [aFoto(o.l, o.t), aFoto(o.r, o.t), aFoto(o.r, o.b), aFoto(o.l, o.b)], m = medidas();
        const frame = { iL: +(m.L / W * 100).toFixed(3), iR: +(m.R / W * 100).toFixed(3), iT: +(m.T / H * 100).toFixed(3), iB: +(m.B / H * 100).toFixed(3) };
        cerrar(); aplicarManual(c, sd, foto, nuevos, frame);
      }
    });
    pinta();
  }
  function aplicarManual(c, s, foto, nuevos, frame) {
    const ent = c.sides[s]; if (!ent) return;
    foto.pts = nuevos;
    const base = new Uint8ClampedArray(warpImage(foto.data, foto.w, foto.h, nuevos));
    baseMem[c.id + ':' + s] = base;
    const ref = refBaseFor(c, s, base);
    Object.assign(ent, { frame, cantosDudosos: false, res: analyze(base, pxFrame(frame), ref, ent.mesa), quality: qualityCheck(base, ref), incoherente: false, motivoSinMedir: null, aprox: 0,
      metodo: 'manual', manual: true, frameAuto: false, frameSeguro: true, confirmada: false, frameDudosos: [], thumb: miniatura(base) });
    ent.marks = zoomMarcas(defectMap(base, ent.res, pxFrame(frame), ref, ent.mesa), base, s === 'front' && !ref);
    if (s === side && fzCard === c.id && fzSide === s) { pts = nuevos.map(p => [p[0], p[1]]); if (!$('modoRevision').hidden) showFrozen(); }
    writeSliders(frame); interiorVisto = null;
    save();
    if (step === 4) renderResult(); else { drawWarp(); renderQuality(); }
    toast('Centrado ajustado a mano ✋');
  }

  // ----- Reconocer la carta desde la foto -----
  // 1) Lee el nombre y el número con OCR (Tesseract, en el teléfono). 2) Pide a TCGdex las cartas con
  // ese nombre y/o ese número. 3) Compara la foto con la imagen oficial de cada una y se queda con la más
  // parecida. Si hay dudas, muestra las mejores para tocar la correcta. La foto no sale del teléfono.

  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  let volverA = 2, tessWorker = null, esperaAvance = null;
  const identEstado = {};   // id de la carta -> { st: 'buscando'|'ok'|'dudas'|'nada'|'nombre', top? }
  function cargarScript(src) {
    return new Promise((ok, no) => { const el = document.createElement('script'); el.src = src; el.onload = ok; el.onerror = no; document.head.appendChild(el); });
  }
  function lector() {
    if (!tessWorker) {
      tessWorker = (async () => { if (!window.Tesseract) await cargarScript(TESS); return Tesseract.createWorker('eng'); })();
      tessWorker.catch(() => { tessWorker = null; });
    }
    return tessWorker;
  }
  // gris con contraste estirado: el OCR lee mejor
  function grisContraste(r) {
    const d = r.data, n = r.w * r.h, g = new Float32Array(n);
    for (let i = 0; i < n; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
    const srt = Float32Array.from(g).sort(), lo = srt[(n * 0.02) | 0], hi = srt[(n * 0.98) | 0];
    for (let i = 0; i < n; i++) { const v = clamp((g[i] - lo) / (hi - lo + 1) * 255, 0, 255); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; }
    return r;
  }
  // Lee una zona de la carta (fracciones) con un modo de Tesseract: 7 = una línea, 6 = bloque.
  // solo la tinta oscura (el nombre va en negro casi siempre): borra fondos de colores, holo y dibujos
  function soloOscuro(r) {
    const d = r.data;
    for (let i = 0; i < d.length; i += 4) { const v = Math.max(d[i], d[i + 1], d[i + 2]) < 110 ? 0 : 255; d[i] = d[i + 1] = d[i + 2] = v; }
    return r;
  }
  async function leerZona(data, w, h, quad, box, psm, ancho = 900, modo = 'gris') {
    const wk = await lector();
    const r0 = warpRegion(data, w, h, quad, box, ancho), r = modo === 'oscuro' ? soloOscuro(r0) : grisContraste(r0);
    const cvs = document.createElement('canvas'); cvs.width = r.w; cvs.height = r.h;
    cvs.getContext('2d').putImageData(new ImageData(r.data, r.w, r.h), 0, 0);
    await wk.setParameters({ tessedit_pageseg_mode: psm });
    return (await wk.recognize(cvs)).data.text || '';
  }
  // El nombre se lee varias veces: con letras de tamaño "normal" para el OCR (las muy grandes las lee
  // mal) y en una franja más alta solo con la tinta oscura (aguanta un recorte algo corrido, la funda y
  // fondos de colores). Si ninguna palabra sale en dos lecturas, se lee dos veces más (texto suelto y en
  // grande). Las palabras repetidas pesan más al buscar (ver candidatos).
  async function leerNombre(data, w, h, quad) {
    const t = [await leerZona(data, w, h, quad, [0.05, 0.025, 0.8, 0.1], '7', 450),
      await leerZona(data, w, h, quad, [0, -0.02, 0.9, 0.17], '6', 450, 'oscuro')];
    const veces = {};
    for (const x of t) for (const p of new Set(parseCardText(x, '').words.map(v => v.toLowerCase()))) veces[p] = (veces[p] || 0) + 1;
    if (!Object.values(veces).some(v => v >= 2)) {
      t.push(await leerZona(data, w, h, quad, [0, -0.02, 0.9, 0.17], '11', 450));
      t.push(await leerZona(data, w, h, quad, [0.05, 0.025, 0.7, 0.1], '7'));
    }
    return t.join(' | ');
  }
  async function leerNumero(data, w, h, quad) {
    return [await leerZona(data, w, h, quad, [0, 0.925, 0.42, 0.995], '6', 1000), await leerZona(data, w, h, quad, [0.58, 0.925, 1, 0.995], '6', 1000)].join(' ');
  }
  // Imagen de TCGplayer de una carta (por su número de producto en TCGdex), para las que TCGdex no tiene.
  const tcgpImg = {};
  async function imagenTcgplayer(id) {
    if (tcgpImg[id]) return tcgpImg[id];
    let out = { low: null, high: null };
    try {
      const det = await fetchJSON(`${TCGDEX}/cards/${encodeURIComponent(id)}`, 2);
      const v = (det.variants_detailed || []).find(x => x.thirdParty && x.thirdParty.tcgplayer);
      if (v) { const b = 'https://tcgplayer-cdn.tcgplayer.com/product/' + v.thirdParty.tcgplayer; out = { low: b + '_200w.jpg', high: b + '_in_1000x1000.jpg' }; }
    } catch (e) { return out; }   // falló internet: no se guarda, la próxima vez se vuelve a intentar
    return (tcgpImg[id] = out);
  }
  // Firma de la imagen oficial de una candidata: se guarda y, si no carga, se reintenta (antes, una
  // imagen que tardaba dejaba la carta sin reconocer y el resultado cambiaba de una vez a otra)
  const firmas = {};
  function firmaDe(url) {
    if (!firmas[url]) {
      firmas[url] = (async () => {
        let err;
        for (let i = 0; i < 3; i++) {
          try { return await firmaDe1(url); } catch (e) { err = e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
        }
        throw err;
      })();
      firmas[url].catch(() => { delete firmas[url]; });
    }
    return firmas[url];
  }
  async function firmaDe1(url) {
    const im = new Image(); im.crossOrigin = 'anonymous'; im.src = url;
    await Promise.race([im.decode(), new Promise((_, no) => setTimeout(() => no(new Error('lenta')), 12000))]);
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    return quadSignature(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, [[0, 0], [c.width, 0], [c.width, c.height], [0, c.height]]);
  }
  const bigr = t => { const a = String(t).toLowerCase().replace(/[^a-z0-9]/g, ''), o = new Set(); for (let i = 0; i < a.length - 1; i++) o.add(a.slice(i, i + 2)); return o; };
  function parecidoNombre(nombre, palabras) {
    let best = 0;
    for (const w of nombre.split(/\s+/)) for (const p of palabras) {
      const A = bigr(w), B = bigr(p); if (!A.size || !B.size) continue;
      let k = 0; for (const x of A) if (B.has(x)) k++;
      best = Math.max(best, 2 * k / (A.size + B.size));
    }
    return best;
  }
  async function candidatos(t) {
    const sets = await dexSets().catch(() => ({}));
    const setDe = c => sets[c.id.slice(0, c.id.lastIndexOf('-'))] || {};
    const pedidos = [];
    if (t.number) pedidos.push(fetchJSON(`${TCGDEX}/cards?localId=${encodeURIComponent(t.number)}`, 2).then(l => l.map(c => ({ ...c, porNumero: true }))));
    // las palabras leídas en más de una lectura primero; luego las más largas
    const veces = {}; for (const w of t.words) { const k = w.toLowerCase().replace(/[’']s$/, '').replace(/[^a-zà-ÿ0-9.\-]/g, ''); veces[k] = (veces[k] || 0) + 1; }
    const pal = Object.keys(veces).filter(w => w.length >= 3).sort((a, b) => veces[b] - veces[a] || b.length - a.length).slice(0, 4);
    for (const w of pal) {
      pedidos.push(fetchJSON(`${TCGDEX}/cards?name=${encodeURIComponent(w)}`, 2));
      // OCR con letras mal leídas ("Charizad"): también el comienzo y el final de la palabra
      if (w.length >= 6) { pedidos.push(fetchJSON(`${TCGDEX}/cards?name=${encodeURIComponent(w.slice(0, 4))}`, 2)); pedidos.push(fetchJSON(`${TCGDEX}/cards?name=${encodeURIComponent(w.slice(-4))}`, 2)); }
    }
    const todos = new Map();
    for (const r of await Promise.allSettled(pedidos)) if (r.status === 'fulfilled') for (const c of r.value || []) {
      if (c.image ? c.image.includes('/tcgp/') : /^(A\d|B\d|P-A)/i.test(c.id)) continue;   // cartas del juego de celular: no
      const prev = todos.get(c.id); todos.set(c.id, { ...c, porNumero: c.porNumero || (prev && prev.porNumero) });
    }
    const lista = [...todos.values()].map(c => {
      const st = setDe(c), tot = st.cardCount ? st.cardCount.official : null;
      let pr = parecidoNombre(c.name, t.words);
      if (t.number && sameNumber(c.localId, t.number)) pr += 1;
      if (t.total && tot && sameNumber(String(tot), t.total)) pr += 0.5;
      return { c, st, pr };
    }).sort((a, b) => b.pr - a.pr);
    return lista.slice(0, 220);
  }
  // Compara la foto con la imagen oficial de cada candidata (10 a la vez).
  async function compararImagenes(firma, lista, t) {
    const res = []; let i = 0;
    const trabajo = async () => {
      while (i < lista.length) {
        const it = lista[i++];
        try {
          // sin imagen en TCGdex (promos nuevas): la de TCGplayer
          if (!it.c.image && !it.c.imgAlt) it.c.imgAlt = (await imagenTcgplayer(it.c.id)).low;
          const url = it.c.image ? it.c.image + '/low.webp' : it.c.imgAlt;
          if (!url) continue;
          const s = await firmaDe(url);
          const a = sigSim(firma, s, false), b = sigSim(firma, s, true);
          res.push({ ...it, sim: Math.max(a, b), deCabeza: b > a });
        } catch (e) { /* imagen que no carga */ }
      }
    };
    await Promise.all(Array.from({ length: 10 }, trabajo));
    // a igual imagen (reimpresiones), gana la que tiene el número leído
    res.forEach(r => { r.punt = r.sim + (t.number && sameNumber(r.c.localId, t.number) ? 0.03 : 0) + (r.c.porNumero ? 0.01 : 0); });
    return res.sort((a, b) => b.punt - a.punt);
  }
  // clara: muy parecida y sin rival cercano; o, con funda/holo/reflejos (parecido más bajo), muy por
  // encima de todas las demás candidatas
  const claro = res => res[0] && ((res[0].sim >= 0.78 && (!res[1] || res[0].punt - res[1].punt >= 0.025)) ||
    (res[0].sim >= 0.42 && res.length >= 3 && res[0].punt - res[1].punt >= 0.15));

  async function reconocer(c) {
    const foto = fotoFrente[c.id];
    if (!foto) return;
    // ¿esta misma foto ya se reconoció antes? entonces es esa carta, sin depender de internet ni del OCR
    const ya = foto.huella && jget(HUELLAS, {})[foto.huella];
    if (ya && ya.ident && !c.identManual) {
      if (ya.giro !== !!foto.giro) girarFrente(c);
      identEstado[c.id] = { st: 'ok', top: [{ ident: ya.ident }] };
      fijarCarta(c, ya.ident, false);
      pintarIdent();
      return;
    }
    await reconocer1(c);
    // si falló (una imagen que no cargó, internet lento), se intenta otra vez antes de rendirse
    const e = identEstado[c.id];
    if (e && e.st !== 'ok' && !c.identManual && !c.ident) await reconocer1(c);
    if (c.id === curId && step === 4) renderResult();
    if (c.id === curId && side === 'front' && !c.ident) drawWarp();   // no se reconoció: se muestra lo medido
  }
  async function reconocer1(c) {
    const foto = fotoFrente[c.id];
    if (!foto) return;
    identEstado[c.id] = { st: 'buscando' }; pintarIdent();
    try {
      const { data, w, h } = foto;
      let quad = foto.pts;
      const firma = quadSignature(data, w, h, quad);
      // 1) el nombre (letras grandes): casi siempre basta con eso y la comparación de imágenes
      let t = parseCardText(await leerNombre(data, w, h, quad), '');
      if (!t.words.length) {                                   // ¿de cabeza? se lee girada
        const g = [quad[2], quad[3], quad[0], quad[1]];
        const t2 = parseCardText(await leerNombre(data, w, h, g), '');
        if (t2.words.length) { t = t2; quad = g; }
      }
      let res = t.words.length ? await compararImagenes(firma, await candidatos(t), t) : [];
      // 2) el número de abajo (p. ej. 149/128): se lee siempre. Confirma la carta exacta entre
      //    reimpresiones y, si el nombre no se leyó, basta con él para encontrarla.
      const n = parseCardText('', await leerNumero(data, w, h, quad));
      if (n.number) {
        t = { ...t, number: n.number, total: n.total };
        const coincide = r => sameNumber(r.c.localId, n.number);
        if (!claro(res) || !coincide(res[0])) {
          const ya = new Set(res.map(r => r.c.id));
          const extra = (await candidatos({ words: [], number: n.number, total: n.total })).filter(x => !ya.has(x.c.id));
          res = [...res, ...await compararImagenes(firma, extra, t)];
        }
        const totalOk = r => n.total && r.st && r.st.cardCount && sameNumber(String(r.st.cardCount.official), n.total);
        res.forEach(r => { r.punt = r.sim + (coincide(r) ? 0.04 : 0) + (coincide(r) && totalOk(r) ? 0.02 : 0); });
        res.sort((a, b) => b.punt - a.punt);
      }
      identEstado[c.id] = { ...(identEstado[c.id] || {}), numLeido: n.number ? n.number + (n.total ? '/' + n.total : '') : null };
      if (c.identManual) return;                                 // el usuario ya eligió otra
      const top = res.slice(0, 6).map(r => ({ ident: identDe(r.c, r.st), sim: r.sim, deCabeza: r.deCabeza }));
      // con parecido general bajo (funda, reflejos) no basta con ganarle a las demás: su dibujo tiene que
      // calzar zona por zona sobre la foto
      if (claro(res) && (res[0].sim >= 0.78 || await calcaBien(foto, top[0]))) {
        identEstado[c.id] = { st: 'ok', top, numLeido: n.number ? n.number + (n.total ? '/' + n.total : '') : null };
        if (top[0].deCabeza) girarFrente(c);
        fijarCarta(c, top[0].ident, false);
      } else {
        // con dudas: se calca el dibujo de cada candidata sobre la foto; si el dibujo de una coincide
        // zona por zona, es esa (el parecido general falla en fotos chicas o borrosas)
        const calcada = await calcarCandidatas(foto, top);
        if (c.identManual) return;
        if (calcada) {
          identEstado[c.id] = { st: 'ok', top: [calcada, ...top.filter(x => x !== calcada)], numLeido: n.number ? n.number + (n.total ? '/' + n.total : '') : null };
          if (calcada.deCabeza) girarFrente(c);
          fijarCarta(c, calcada.ident, false);
        } else identEstado[c.id] = top.length && top[0].sim >= 0.4 ? { st: 'dudas', top } : { st: 'nada', leido: t };
      }
    } catch (e) { identEstado[c.id] = { st: 'nada' }; }
    pintarIdent();
  }
  // ¿Cuál versión exacta? Muchas cartas se reimprimen con el MISMO dibujo (otra expansión, otro
  // número). Con el recorte ya bueno: se lee el número otra vez, se calca el dibujo de cada versión
  // parecida sobre la foto y se compara la franja de abajo (número, símbolo y código de expansión).
  const versionVista = {};
  async function confirmarVersion(c) {
    const foto = fotoFrente[c.id];
    if (!foto || !c.ident || c.identManual || versionVista[c.id] === c.ident.id) return;
    versionVista[c.id] = c.ident.id;
    const actual = c.ident;
    try {
      let num = null;
      try { num = parseCardText('', await leerNumero(foto.data, foto.w, foto.h, foto.pts)).number; } catch (e) { /* sin número */ }
      if (num) identEstado[c.id] = { ...(identEstado[c.id] || {}), numLeido: num };
      const [lista, sets] = await Promise.all([fetchJSON(`${TCGDEX}/cards?name=${encodeURIComponent(actual.name)}`, 2).catch(() => []), dexSets().catch(() => ({}))]);
      const setDe = x => sets[x.id.slice(0, x.id.lastIndexOf('-'))] || {};
      const mismas = (lista || []).filter(x => x.name.toLowerCase() === actual.name.toLowerCase() && !(x.image ? x.image.includes('/tcgp/') : /^(A\d|B\d|P-A)/i.test(x.id)));
      if (!mismas.some(x => x.id === actual.id)) mismas.push({ id: actual.id, localId: actual.number, name: actual.name, image: actual.image && actual.image.includes('assets.tcgdex') ? actual.image.replace(/\/low\.webp$/, '') : undefined, imgAlt: actual.image });
      const firma = quadSignature(foto.data, foto.w, foto.h, foto.pts);
      const sims = await compararImagenes(firma, mismas.map(x => ({ c: x, st: setDe(x) })), { number: num });
      const simAct = (sims.find(r => r.c.id === actual.id) || { sim: 0 }).sim;
      const hermanas = sims.filter(r => r.sim >= simAct - 0.1).slice(0, 7);
      if (!hermanas.some(r => r.c.id === actual.id)) hermanas.push({ c: mismas.find(x => x.id === actual.id), st: {} });
      if (hermanas.length < 2) return;
      const a = new Uint8ClampedArray(warpImage(foto.data, foto.w, foto.h, foto.pts));
      const res = [];
      for (const r of hermanas) {
        const id = r.c.id === actual.id ? actual : identDe(r.c, r.st);
        await loadRef({ ident: id });
        const ref = refMem[id.id]; if (!ref || ref === 'cargando' || !ref.base) continue;
        const reg = artRegister(a, ref.base, foto.data, foto.w, foto.h, foto.pts);
        if (!reg) { res.push({ id, p: 0 }); continue; }
        const abajo = parecidoZona(foto.data, foto.w, foto.h, reg.aFoto, ref.base, [0.03, 0.9, 0.97, 0.985]);
        const p = reg.score + abajo + (num && sameNumber(id.number, num) ? 0.15 : 0);
        res.push({ id, p, n: reg.n, abajo, reg, base: ref.base });
      }
      res.sort((x, y) => y.p - x.p);
      const yo = res.find(x => x.id.id === actual.id);
      let mejor = res[0];
      // lo que las hace distintas (número, símbolo, sello) manda: si apunta a una, es esa; si no, no se cambia
      const calzan = res.filter(x => x.reg && x.n >= 14 && x.reg.score >= 0.55);
      if (calzan.length >= 2) {
        const dif = difVersiones(foto.data, foto.w, foto.h, calzan.map(x => ({ aFoto: x.reg.aFoto, base: x.base })));
        mejor = dif.gana >= 0 ? calzan[dif.gana] : yo;
        if (mejor && yo && mejor !== yo) mejor = { ...mejor, p: Math.max(mejor.p, yo.p + 1) };
      }
      if (mejor && mejor.id.id !== actual.id && (!yo || mejor.p > yo.p + 0.06) && mejor.n >= 12 && c.ident === actual && !c.identManual) {
        identEstado[c.id] = { ...(identEstado[c.id] || {}), st: 'ok', top: [{ ident: mejor.id }], version: `Es la de ${mejor.id.setName} #${mejor.id.number} (comparé ${res.length} versiones con el mismo dibujo)` };
        fijarCarta(c, mejor.id, false);
      } else if (res.length > 1) {
        identEstado[c.id] = { ...(identEstado[c.id] || {}), version: `Comparé ${res.length} versiones con el mismo dibujo: es esta` };
        pintarIdent();
      }
    } catch (e) { /* si falla, queda la elegida */ }
  }
  async function calcaBien(foto, t) {
    try {
      await loadRef({ ident: t.ident });
      const r = refMem[t.ident.id]; if (!r || r === 'cargando' || !r.base) return false;
      const q = t.deCabeza ? [foto.pts[2], foto.pts[3], foto.pts[0], foto.pts[1]] : foto.pts;
      const reg = artRegister(new Uint8ClampedArray(warpImage(foto.data, foto.w, foto.h, q)), r.base, foto.data, foto.w, foto.h, q);
      return !!reg && reg.n >= 14 && reg.score >= 0.55;
    } catch (e) { return false; }
  }
  async function calcarCandidatas(foto, top) {
    const res = [];
    for (const t of top.slice(0, 4)) {
      if (!t.sim || t.sim < 0.3) continue;
      await loadRef({ ident: t.ident });
      const r = refMem[t.ident.id]; if (!r || r === 'cargando' || !r.base) continue;
      const q = t.deCabeza ? [foto.pts[2], foto.pts[3], foto.pts[0], foto.pts[1]] : foto.pts;
      const a = new Uint8ClampedArray(warpImage(foto.data, foto.w, foto.h, q));
      const reg = artRegister(a, r.base, foto.data, foto.w, foto.h, q);
      res.push({ t, n: reg ? reg.n : 0, score: reg ? reg.score : 0, reg, base: r.base });
    }
    res.sort((a, b) => b.n - a.n);
    const [m, s] = res;
    if (m && m.n >= 14 && m.score >= 0.55 && (!s || m.n >= s.n + 6)) return m.t;
    // el mismo dibujo calza en varias (reimpresiones): se decide por lo que las hace distintas
    const mismas = res.filter(x => m && x.n >= 14 && x.score >= 0.55 && x.n >= m.n - 6);
    if (mismas.length >= 2) {
      const dif = difVersiones(foto.data, foto.w, foto.h, mismas.map(x => ({ aFoto: x.reg.aFoto, base: x.base })));
      if (window.__dbgApp) window.__ultimoCalco = { dif, ids: mismas.map(x => x.t.ident.id) };
      if (dif.gana >= 0) return mismas[dif.gana].t;
    }
    return null;
  }
  function identDe(c, st) {
    return { id: c.id, name: c.name, number: c.localId, printedTotal: st && st.cardCount ? st.cardCount.official : null,
      setName: (st && st.name) || c.id.slice(0, c.id.lastIndexOf('-')), rarity: '', image: c.image ? c.image + '/low.webp' : (c.imgAlt || '') };
  }
  // Fija la carta, baja su imagen oficial y vuelve a procesar el frente con ella (recorte, centrado, blanqueado).
  // Cartas sin imagen en TCGdex (p. ej. promos nuevas): se busca la de TCGplayer y se guarda.
  const buscandoImg = new Set();
  function completarImagen(c) {
    const id = c.ident;
    if (!id || id.image || buscandoImg.has(id.id)) return;
    buscandoImg.add(id.id);
    imagenTcgplayer(id.id).then(o => {
      buscandoImg.delete(id.id);
      if (!o.low) return;
      for (const x of cards) if (x.ident && x.ident.id === id.id && !x.ident.image) x.ident.image = o.low;
      save(); pintarIdent();
      if (view === 'inicio') renderRecientes(); else if (view === 'cartas') renderList();
      else if (c.id === curId && step === 4) renderResult();
    });
  }
  function fijarCarta(c, id, aMano) {
    c.ident = id; c.nombre = identText(id); c.identManual = !!aMano;
    completarImagen(c);
    if (aMano) identEstado[c.id] = { st: 'ok', top: [{ ident: id }] };
    recordarCarta(c);
    save(); pintarIdent();
    Promise.resolve(loadRef(c)).then(() => rehacerFrente(c));
  }
  function rehacerFrente(c) {
    const foto = fotoFrente[c.id], ref = refOf(c);
    if (!foto || !ref) return;
    // siempre desde el recorte original de la foto: así la misma foto da siempre el mismo resultado
    foto.pts = (foto.pts0 || foto.pts).map(p => [p[0], p[1]]);
    const m = matchReference(foto.data, foto.w, foto.h, foto.pts, ref.sig, foto.mesa || [30, 30, 30]);
    if (m && m.sim > 0.3) foto.pts = m.pts;
    foto.pts = cartaExacta('front', foto.data, foto.w, foto.h, foto.pts, ref);
    foto.pts = procesar(c, 'front', foto.data, foto.w, foto.h, foto.pts, foto.mesa);
    if (c.id === curId) {
      if (side === 'front' && fzCard === c.id && fzSide === 'front') { pts = foto.pts; if (!$('modoRevision').hidden) { showFrozen(); renderQuality(); } dibujarMarcoInterior(true); }
      const ent = c.sides.front;
      if (esperaAvance === c.id && step === 2 && side === 'front' && ent && !ent.quality.issues.length && ent.frameAuto && ent.frameSeguro) {
        esperaAvance = null;
        toast(`¡Listo el frente, ${NOMBRE}! ✨`); localStorage.setItem('pregrade_guia_vista', '1');
        clearTimeout(autoNext);
        autoNext = setTimeout(() => { if (step === 2) goStep(3); }, 1300);
      }
      if (step === 4) renderResult();
    }
    confirmarVersion(c);
  }
  function girarFrente(c) {
    const foto = fotoFrente[c.id]; if (!foto) return;
    foto.pts = [foto.pts[2], foto.pts[3], foto.pts[0], foto.pts[1]];
    if (foto.pts0) foto.pts0 = [foto.pts0[2], foto.pts0[3], foto.pts0[0], foto.pts0[1]];
    foto.giro = !foto.giro;
  }
  // Huella de la foto (mismos píxeles → misma huella) y la carta que ya se reconoció en ella: la
  // misma foto se reconoce siempre igual, aunque internet o el OCR fallen la segunda vez.
  function huellaFoto(d) {
    let h = 2166136261;
    const paso = Math.max(4, Math.floor(d.length / 200000) * 4 + 4);
    for (let i = 0; i < d.length; i += paso) { h ^= d[i] + (d[i + 1] << 8) + (d[i + 2] << 16); h = Math.imul(h, 16777619) >>> 0; }
    return d.length + ':' + h.toString(36);
  }
  const HUELLAS = 'pregrade_huellas';
  function recordarCarta(c) {
    const foto = fotoFrente[c.id]; if (!foto || !foto.huella || !c.ident) return;
    const m = jget(HUELLAS, {}); m[foto.huella] = { ident: c.ident, giro: !!foto.giro, t: Date.now() };
    const ks = Object.keys(m); if (ks.length > 300) ks.sort((a, b) => m[a].t - m[b].t).slice(0, ks.length - 300).forEach(k => delete m[k]);
    localStorage.setItem(HUELLAS, JSON.stringify(m));
  }
  function pintarIdent() {
    const box = $('identBox'), c = cur();
    if (!box) return;
    const e = c && identEstado[c.id];
    box.hidden = !(c && step >= 2 && (e || c.ident));
    if (box.hidden) return;
    const cambiar = `<button class="ghost" id="identOtra" style="flex:none">¿No es? Cambiar</button>`;
    if (e && e.st === 'buscando') box.innerHTML = `<div class="note info buscando"><span class="lupa">🔎</span><div><strong>Déjame ver qué carta es…</strong><br>Leo su nombre y la comparo con las cartas oficiales.</div></div>`;
    else if (c.ident && (!e || e.st === 'ok')) box.innerHTML = `<div class="ident">${c.ident.image || (c.sides.front && c.sides.front.thumb) ? miniCarta(c, false) : ''}<div><span class="soft tiny">¡La encontré! Es</span><br><strong>${esc(c.ident.name)}</strong><br><span class="soft">#${esc(c.ident.number)}${c.ident.printedTotal ? '/' + esc(c.ident.printedTotal) : ''} · ${esc(c.ident.setName)}</span>${e && (e.version || e.numLeido) ? `<br><span class="tiny soft">${e.numLeido ? `Número leído en tu foto: ${esc(e.numLeido)}` : ''}${e.version && e.numLeido ? ' · ' : ''}${e.version ? esc(e.version) : ''}</span>` : ''}</div>${cambiar}</div>`;
    else if (e && e.st === 'dudas') box.innerHTML = `<div class="note mid"><span>🤔</span><div><strong>Hay varias muy parecidas.</strong> ¿Cuál es la tuya? Tócala.</div></div><div class="picks" style="margin-top:8px">${e.top.map((t, i) => `<button class="pick" data-k="${i}"><img src="${esc(t.ident.image)}" alt="" loading="lazy"><strong>${esc(t.ident.name)}</strong><span>${esc(t.ident.setName)}</span><span class="num">#${esc(t.ident.number)}</span></button>`).join('')}</div><button class="ghost" id="identOtra" style="display:block;margin:8px auto 0">No está: buscar por nombre</button>`;
    else if (e && e.st === 'nombre') box.innerHTML = `<div class="ident"><div><span class="soft tiny">Carta</span><br><strong>${esc(c.nombre)}</strong></div>${cambiar}</div>`;
    else box.innerHTML = `<div class="note mid"><span>🔎</span><div><strong>Esta vez no la reconocí.</strong> Escríbeme su nombre y la busco enseguida.</div></div><button class="light" id="identOtra" style="margin-top:8px">Buscar por nombre</button>`;
    if ($('identOtra')) $('identOtra').onclick = () => { volverA = step; goStep(1); };
    box.querySelectorAll('.pick[data-k]').forEach(el => el.onclick = () => { const t = e.top[+el.dataset.k]; identEstado[c.id] = { st: 'ok', top: [t] }; fijarCarta(c, t.ident, true); });
  }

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
    fijarCarta(c, id, true);
    found = []; setSug(''); $('buscar').value = '';
    goStep(volverA || 2);
  }

  function useName(n) {
    const c = cur();
    if (n && n.trim()) { c.nombre = n.trim(); c.identManual = true; c.ident = null; identEstado[c.id] = { st: 'nombre' }; }
    save(); pintarIdent();
    goStep(volverA || 2);
  }

  if ($('saltarCarta')) $('saltarCarta').onclick = () => { found = []; setSug(''); $('buscar').value = ''; goStep(volverA || 2); };
  $('buscar').addEventListener('input', e => {
    clearTimeout(searchTimer);
    const term = e.target.value;
    searchTimer = setTimeout(() => searchNames(term), 350);
  });
  $('buscar').addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(searchTimer); e.target.blur(); searchNames(e.target.value); } });

  // ----- Imagen oficial de la carta -----
  // Se descarga de TCGdex al elegir la carta. Sirve para: saber qué partes claras junto al canto son
  // diseño (y no blanqueado), confirmar que el recorte tomó la carta entera y ponerla derecha.
  const refOf = c => { const r = c && c.ident && refMem[c.ident.id]; return r && r !== 'cargando' ? r : null; };
  // Solo se usa si la foto se parece de verdad a la oficial (si se eligió otra carta, no se usa).
  function refBaseFor(c, s, base) {
    const r = s === 'front' ? refOf(c) : null;
    if (!r) return null;
    return sigSim(quadSignature(base, W, H, FULL), r.sig) > 0.35 ? r.base : null;
  }
  // referencia (imagen oficial ya cargada) → dibujo enderezado, huella y grosor de sus franjas
  function refDesdeImagen(im) {
    const cnv = document.createElement('canvas'); cnv.width = im.naturalWidth; cnv.height = im.naturalHeight;
    const g = cnv.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    const data = g.getImageData(0, 0, cnv.width, cnv.height).data;
    const box = [[0, 0], [cnv.width, 0], [cnv.width, cnv.height], [0, cnv.height]];
    const rb = new Uint8ClampedArray(warpImage(data, cnv.width, cnv.height, box));
    // borde interior de la oficial, medido como en una foto: con un margen oscuro alrededor (pegado
    // al borde de la imagen la medición del canto falla)
    const P = 40, cm = document.createElement('canvas'); cm.width = cnv.width + 2 * P; cm.height = cnv.height + 2 * P;
    const gm = cm.getContext('2d', { willReadFrequently: true }); gm.fillStyle = '#111'; gm.fillRect(0, 0, cm.width, cm.height); gm.drawImage(im, P, P);
    const mo = measureCentering(gm.getImageData(0, 0, cm.width, cm.height).data, cm.width, cm.height,
      [[P, P], [P + cnv.width, P], [P + cnv.width, P + cnv.height], [P, P + cnv.height]], FRAME_FALLBACK, 3.5);
    const fino0 = mo && Object.values(mo.frame).every(v => v > 0.8 && v < 20) ? { ...mo.frame } : null;
    // en la imagen oficial (limpia) el borde se mide mejor por su color; el diseño digital está
    // centrado, así que una diferencia de un píxel entre lados es de la imagen, no de la carta
    const limpio = bordeOficial(data, cnv.width, cnv.height);
    let fino = null;
    // 1º) por lado entero (vale también con bordes de brillos, donde bordeOficial no encuentra nada): la
    // imagen oficial está centrada, así que se acepta si sale pareja y cuadra; se promedia cada par
    const ag = medirAgregado(gm.getImageData(0, 0, cm.width, cm.height).data, cm.width, cm.height,
      [[P, P], [P + cnv.width, P], [P + cnv.width, P + cnv.height], [P, P + cnv.height]], 1.2);
    if (ag && ag.coherente && Math.abs(ag.frame.iL - ag.frame.iR) <= 0.35 && Math.abs(ag.frame.iT - ag.frame.iB) <= 0.35 && Object.values(ag.frame).every(v => v > 0.8 && v < 20)) {
      const lr = (ag.frame.iL + ag.frame.iR) / 2, tb = (ag.frame.iT + ag.frame.iB) / 2;
      fino = { iL: lr, iR: lr, iT: tb, iB: tb };
    } else if (['iL', 'iR', 'iT', 'iB'].every(k => limpio[k] != null && limpio[k] > 0.8 && limpio[k] < 20)) fino = { iL: limpio.iL, iR: limpio.iR, iT: limpio.iT, iB: limpio.iB };
    else if (fino0) {
      fino = fino0;
      for (const [a, b] of [['iL', 'iR'], ['iT', 'iB']]) {
        if (limpio[a] != null && limpio[b] != null) { fino[a] = limpio[a]; fino[b] = limpio[b]; }
        else if (Math.abs(fino[a] - fino[b]) <= 0.5) fino[a] = fino[b] = (fino[a] + fino[b]) / 2;
      }
    }
    return { base: rb, sig: quadSignature(data, cnv.width, cnv.height, box), frame: fino || detectFrame(rb), frameFino: fino };
  }
  async function loadRef(c) {
    const id = c && c.ident; if (!id || !id.id) return;
    const k = id.id;
    if (refMem[k] !== undefined) return refProm[k];
    refMem[k] = 'cargando';
    let fin; refProm[k] = new Promise(r => { fin = r; });
    try {
      const det = await dexDetail(id);
      let src = det && det.image ? det.image + '/high.png' : null;
      if (!src && det) src = (await imagenTcgplayer(det.id)).high;   // promos nuevas sin imagen en TCGdex
      if (!src) throw new Error('sin imagen');
      const im = new Image(); im.crossOrigin = 'anonymous'; im.src = src;
      await im.decode();
      refMem[k] = refDesdeImagen(im);
    } catch (e) { refMem[k] = null; fin(); return; }
    // si el frente ya estaba escaneado, se vuelve a medir con la oficial
    for (const cc of cards) if (cc.ident && cc.ident.id === k && !fotoFrente[cc.id]) reanalyze(cc, 'front');
    fin();
  }
  const refProm = {};
  function reanalyze(c, s) {
    const base = baseMem[c.id + ':' + s], ent = c.sides[s];
    if (!base || !ent) return;
    const ref = refBaseFor(c, s, base);
    ent.res = analyze(base, pxFrame(ent.frame), ref, ent.mesa, !!ent.cantosDudosos);
    ent.quality = qualityCheck(base, ref);
    ent.marks = zoomMarcas(defectMap(base, ent.res, pxFrame(ent.frame), ref, ent.mesa), base, s === 'front' && !ref);
    save();
    if (c.id === curId) { if (step === 4) renderResult(); else if (side === s && !$('modoRevision').hidden) { drawWarp(); renderQuality(); } }
  }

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
  // PriceCharting con la clave de API de la cuenta de pago de Diego (solo queda en su teléfono).
  // Precios en centavos. Para cartas: loose = sin graduar, graded = 9, box-only = 9.5,
  // manual-only = PSA 10, bgs-10 = BGS 10, condition-17 = CGC 10, condition-18 = SGC 10.
  const PCTOKEN = 'pregrade_pricecharting_token';
  const pcToken = () => localStorage.getItem(PCTOKEN) || '';
  const PC_CAMPOS = { 'loose-price': 'Sin graduar', 'graded-price': 'PSA 9', 'box-only-price': 'Grado 9.5', 'manual-only-price': 'PSA 10', 'bgs-10-price': 'BGS 10', 'condition-17-price': 'CGC 10', 'condition-18-price': 'SGC 10' };
  async function pcPrecios(ident) {
    const t = pcToken(); if (!t) return null;
    const ck = 'pc:' + ident.id, cache = jget(PCACHE, {});
    if (cache[ck] && Date.now() - cache[ck].t < 12 * 3600e3) return cache[ck].v;
    const base = 'https://www.pricecharting.com/api';
    const pide = async url => { const r = await fetch(url); if (r.status === 401 || r.status === 403) throw new Error('clave'); if (!r.ok) throw new Error('red'); const j = await r.json(); if (j.status === 'error') throw new Error(/token|auth/i.test(j['error-message'] || '') ? 'clave' : 'red'); return j; };
    const q = `${ident.name} ${ident.number}`;
    const lista = await pide(`${base}/products?t=${encodeURIComponent(t)}&q=${encodeURIComponent(q)}`);
    const prods = (lista.products || []).filter(p => /pokemon/i.test(p['console-name'] || ''));
    const num = String(ident.number || '').replace(/^0+/, '');
    const set = String(ident.setName || '').toLowerCase().split(/\s+/).filter(w => w.length > 2);
    const punt = p => { const n = (p['product-name'] || '').toLowerCase(), cn = (p['console-name'] || '').toLowerCase();
      return (new RegExp('#0*' + num + '\\b').test(n) ? 2 : 0) + set.filter(w => cn.includes(w)).length * 0.5 + (n.includes(ident.name.toLowerCase().split(' ')[0]) ? 1 : 0); };
    prods.sort((a, b) => punt(b) - punt(a));
    if (!prods.length) return { noEncontrada: true };
    const p = await pide(`${base}/product?t=${encodeURIComponent(t)}&id=${encodeURIComponent(prods[0].id)}`);
    const v = { nombre: `${p['product-name']} · ${p['console-name']}`, id: p.id, precios: {}, volumen: p['sales-volume'] ?? null };
    for (const [k, g] of Object.entries(PC_CAMPOS)) if (p[k] != null && +p[k] > 0) v.precios[g] = +p[k] / 100;
    cache[ck] = { t: Date.now(), v }; localStorage.setItem(PCACHE, JSON.stringify(cache));
    return v;
  }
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
        const sets = await dexSets().catch(() => ({}));
        const same = list.filter(c => sameNumber(c.localId, ident.number));
        const norm = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const hit = same.find(c => { const st = sets[c.id.slice(0, c.id.lastIndexOf('-'))]; return st && norm(st.name) === norm(ident.setName); }) || same[0];
        if (!hit) return null;
        return fetchJSON(`${TCGDEX}/cards/${encodeURIComponent(hit.id)}`, 2);
      }
    });
  }

  async function pokeinvest(path, id) {
    const key = piKey();
    if (!key) return null;
    return cached(`pi:${path}:${id}`, 24, async () => {
      const r = await fetch(`https://www.pokeinvest.io/api/${path}/${encodeURIComponent(id)}`, { headers: { 'X-API-Key': key } });
      if (r.status === 401 || r.status === 403) throw new Error('clave');
      if (r.status === 429) throw new Error('limite');
      if (r.status === 404) return { noEncontrada: true };
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    });
  }

  // Busca el id de PokeInvest mandando el enlace de la imagen OFICIAL (no tu foto).
  async function piIdentify(url, ident) {
    const key = piKey();
    if (!key) return null;
    return cached('pi:identify:' + ident.id, 24 * 30, async () => {
      try {
        const r = await fetch('https://www.pokeinvest.io/api/identify', { method: 'POST', headers: { 'X-API-Key': key, 'Content-Type': 'application/json' }, body: JSON.stringify({ url }) });
        if (!r.ok) return null;
        const j = await r.json();
        const ok = (j.candidates || []).find(x => x.similarity >= 0.9 && String(x.name || '').includes('#' + String(ident.number).replace(/^0+/, '')));
        return ok ? ok.id : null;
      } catch (e) { return null; }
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
        let id = piId, pr = await pokeinvest('prices', id);
        if (pr && pr.noEncontrada && c.ident.image) {
          const otro = await piIdentify(c.ident.image.replace(/\/low\.webp$/, '/high.png'), c.ident);
          if (otro) { id = otro; pr = await pokeinvest('prices', id); }
        }
        const hi = pr && !pr.noEncontrada ? await pokeinvest('price-history', id) : null;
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
    let pc = null;
    if (pcToken()) {
      try { pc = await pcPrecios(c.ident); if (pc && pc.noEncontrada) { gErr = 'PriceCharting no encontró esta carta.'; pc = null; } }
      catch (e) { if (!box.isConnected) return; gErr = e.message === 'clave' ? 'Tu clave de PriceCharting no funciona (¿suscripción activa?). Revísala abajo.' : 'No pude conectar con PriceCharting ahora. Intenta más tarde.'; }
      if (!box.isConnected) return;
    }
    const table = Object.assign({}, graded || {});
    if (pc) for (const [g, usd] of Object.entries(pc.precios)) {
      const k = g === 'BGS 10' && !table['BGS 10 Black Label'] ? 'BGS 10 Black Label' : g;
      if (!table[k] || g === 'PSA 10') table[k] = { usd, fuente: 'PriceCharting', bgs10: g === 'BGS 10' };
    }
    if (table['Sin graduar']) table['Sin graduar'].fuente = 'ventas';
    else if (v && v.usd != null) table['Sin graduar'] = { usd: v.usd, low: v.usdLow, fuente: 'TCGplayer' };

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
    const q = encodeURIComponent(`${c.ident.name} ${c.ident.number} ${c.ident.setName}`);
    const ebay = extra => `https://www.ebay.com/sch/i.html?_nkw=${q}+${encodeURIComponent(extra)}&LH_Sold=1&LH_Complete=1`;
    // Los tres que importan: sin graduar, PSA 10 y BGS 10 Black Label
    const pcUrl = `https://www.pricecharting.com/search-products?type=prices&q=${encodeURIComponent(c.ident.name + ' ' + c.ident.setName + ' ' + c.ident.number)}`;
    // Sin cuentas ni claves: si no hay precio aquí, los enlaces abren las ventas reales de ese grado
    const grande = (g, titulo, emoji, sub) => {
      const x = table[g];
      const busca = g === 'Sin graduar' ? '' : g === 'BGS 10 Black Label' ? 'BGS 10 Black Label' : g;
      const pie = x ? (x.fuente === 'TCGplayer' ? 'precio de TCGplayer' : x.fuente === 'PriceCharting' ? `PriceCharting${x.bgs10 ? ' (BGS 10)' : ''}` : x.sales ? `${x.sales} venta${x.sales === 1 ? '' : 's'} reciente${x.sales === 1 ? '' : 's'}` : 'ventas recientes')
        : `<a href="${ebay(busca)}" target="_blank" rel="noopener">ventas en eBay</a> · <a href="${pcUrl}" target="_blank" rel="noopener">PriceCharting</a>`;
      const chg = x && x.change != null ? ` <span class="chg ${x.change >= 0 ? 'up' : 'down'}">${x.change >= 0 ? '▲' : '▼'} ${Math.abs(x.change).toFixed(0)}%</span>` : '';
      return `<div class="pbig${g === 'BGS 10 Black Label' ? ' negra' : ''}"><span class="pe">${emoji}</span><span class="pn">${titulo}</span>${sub ? `<span class="tiny">${sub}</span>` : ''}<strong>${x ? money(x.usd) : `<a href="${ebay(busca)}" target="_blank" rel="noopener" style="font-size:.8em">Ver ventas ›</a>`}</strong>${chg}<span class="tiny">${pie}</span></div>`;
    };
    const otros = Object.keys(table).filter(g => !['Sin graduar', 'PSA 10', 'BGS 10 Black Label'].includes(g))
      .sort((x, y) => GRADES.indexOf(x) - GRADES.indexOf(y));
    // Conectar la cuenta de PriceCharting de Diego (opcional, sin correo: solo su clave de API)
    const keyForm = `<details class="fine" style="margin-top:12px"${pcToken() ? '' : ''}><summary>${pcToken() ? '✓ PriceCharting conectado · cambiar' : 'Conectar mi cuenta de PriceCharting'}</summary>
      <p class="tiny">Con tu suscripción de pago de PriceCharting, la app muestra aquí PSA 10, BGS 10, CGC 10, PSA 9 y el volumen de ventas. En pricecharting.com entra a tu cuenta → <strong>Subscription</strong> / <strong>API</strong> y copia tu clave de API (40 letras y números). Pégala aquí una sola vez; queda guardada solo en este teléfono.</p>
      <div class="row"><input class="plain" id="pcKey" placeholder="Clave de API de PriceCharting" value="${esc(pcToken())}" autocomplete="off"><button id="pcSave" style="flex:none;width:auto">Guardar</button></div></details>
      ${pc ? `<p class="tiny">PriceCharting: ${esc(pc.nombre)}${pc.volumen != null ? ` · volumen de ventas: <strong>${esc(String(pc.volumen))}</strong>` : ''} · <a href="https://www.pricecharting.com/offers?product=${encodeURIComponent(pc.id)}" target="_blank" rel="noopener">ver en PriceCharting</a></p>` : ''}`;
    // Sin graduar: todos los promedios que da TCGdex (TCGplayer y Cardmarket) y dónde comprarla
    const qq = `${c.ident.name} ${c.ident.number}${c.ident.printedTotal ? '/' + c.ident.printedTotal : ''}`;
    const ebayQ = (extra, modo) => `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(qq + ' ' + c.ident.setName + (extra ? ' ' + extra : ''))}${modo === 'vendidas' ? '&LH_Sold=1&LH_Complete=1' : '&LH_BIN=1'}`;
    const usd = x => x != null ? money(x) : '—', eu = x => x != null ? eurMoney(x) : '—';
    const lnk = (href, txt) => `<a class="btn-link" href="${href}" target="_blank" rel="noopener">${txt}</a>`;
    const compraHtml = `
      <h3 style="margin:16px 0 8px">Sin graduar: promedios y dónde comprar</h3>
      ${v ? `<div class="ptabla">
        <div><span class="soft">TCGplayer (EE. UU.)</span><span>Precio de mercado <strong>${usd(v.usd)}</strong></span><span>Más barato ${usd(v.usdLow)} · Medio ${usd(v.usdMid)}${v.usdDirect != null ? ' · Direct ' + usd(v.usdDirect) : ''}</span></div>
        <div><span class="soft">Cardmarket (Europa)</span><span>Promedio del último día <strong>${eu(v.eur1)}</strong></span><span>Últimos 7 días ${eu(v.eur7)} · Últimos 30 días ${eu(v.eur30)}</span><span>Tendencia ${eu(v.eur)} · Más barato ${eu(v.eurLow)}</span></div>
      </div>` : '<p class="soft">TCGdex no tiene precios sin graduar de esta carta.</p>'}
      <div class="links-compra">
        ${v && v.tcgplayerId ? lnk(`https://www.tcgplayer.com/product/${v.tcgplayerId}`, '🛒 Comprar en TCGplayer') : ''}
        ${lnk(`https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${encodeURIComponent(c.ident.name + ' ' + c.ident.number)}`, '🛒 Comprar en Cardmarket')}
        ${lnk(ebayQ('', 'comprar'), '🛒 Comprar en eBay')}
        ${lnk(ebayQ('', 'vendidas'), '📈 Vendidas en eBay')}
      </div>
      <h3 style="margin:16px 0 8px">Graduadas: PSA 10 y BGS 10 Black Label</h3>
      <div class="ptabla">
        <div><span class="soft">💎 PSA 10</span><span class="links-compra">${lnk(ebayQ('PSA 10', 'vendidas'), '📈 Vendidas')} ${lnk(ebayQ('PSA 10', 'comprar'), '🛒 Comprar')}</span></div>
        <div><span class="soft">🖤 BGS 10 Black Label</span><span class="links-compra">${lnk(ebayQ('BGS 10 Black Label', 'vendidas'), '📈 Vendidas')} ${lnk(ebayQ('BGS 10 Black Label', 'comprar'), '🛒 Comprar')}</span></div>
        <div><span class="soft">Historial y ventas por semana/mes/año</span><span class="links-compra">${lnk(pcUrl, '📊 PriceCharting')}</span></div>
      </div>
      <p class="tiny">“Vendidas” muestra el precio real al que se vendió cada copia y cuántas se vendieron (eBay guarda los últimos 90 días). PriceCharting muestra el promedio y el volumen de ventas de cada grado por semana, mes y año. Esos números no los puedo traer a la app: ninguna fuente gratis y sin cuenta los entrega.</p>`;

    box.innerHTML = `
      <div class="row" style="align-items:center"><h3>💰 Cuánto vale</h3>${vars.length > 1 ? `<select id="pVar" class="plain" style="flex:none;width:auto;padding:6px 8px">${vars.map((x, i) => `<option value="${i}"${i === st.variant ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>` : ''}</div>
      ${ests.length ? `<div class="note ok" style="margin:10px 0"><span>💡</span><div>Según tu nota estimada: ${ests.map(x => `si sale <strong>PSA ${x.g}</strong> valdría cerca de <strong>${money(table[x.k].usd)}</strong>`).join('; ')}${table['Sin graduar'] ? `. Sin graduar vale ${money(table['Sin graduar'].usd)}` : ''}.</div></div>` : ''}
      <div class="ptop">${grande('Sin graduar', 'Raw', '🃏', 'sin graduar')}${grande('PSA 10', 'PSA 10', '💎', 'Gem Mint')}${grande('BGS 10 Black Label', 'BGS 10', '🖤', 'Black Label')}</div>
      ${otros.length ? `<details class="fine" style="margin-top:10px"><summary>Ver otros grados (${otros.length})</summary><div class="ptiles">${otros.map(tile).join('')}</div></details>` : ''}
      ${compraHtml}
      ${gErr ? `<div class="note mid" style="margin-top:10px"><span>⚠️</span><div>${esc(gErr)}</div></div>` : ''}
      ${opciones.length ? `<h3 style="margin:16px 0 8px">Cómo ha cambiado</h3>
        <div class="chips">${opciones.map(g => `<button class="chipb${g === st.grade ? ' on' : ''}" data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>
        ${hist ? `<div class="chips" style="margin-top:6px">${RANGES.map(([l, d]) => `<button class="chipb sm${d === st.range ? ' on' : ''}" data-r="${d}">${l}</button>`).join('')}</div>` : ''}
        ${ch != null ? `<p style="margin:10px 0 4px"><span class="chg big ${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '▲' : '▼'} ${Math.abs(ch).toFixed(1)}%</span> <span class="soft">en el periodo</span></p>` : ''}
        ${chartSvg(pts)}
        ${!hist ? '<p class="tiny">Esta gráfica se va llenando sola: cada día que abres la carta se guarda su precio.</p>' : ''}` : ''}
      ${keyForm}
      <p class="tiny" style="margin-top:8px">Sin graduar: TCGplayer y Cardmarket vía TCGdex${graded || hist ? ' · Graduadas e historial: <a href="https://www.pokeinvest.io" target="_blank" rel="noopener">Prices by PokeInvest</a>' : ''} · PSA 10 y BGS 10: ventas vendidas en <a href="${ebay('PSA 10')}" target="_blank" rel="noopener">eBay</a> y <a href="${pcUrl}" target="_blank" rel="noopener">PriceCharting</a>. Precios de referencia, cambian a diario.</p>`;

    if ($('pVar')) $('pVar').onchange = e => { st.variant = +e.target.value; st.grade = null; loadPrices(c); };
    box.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { st.grade = b.dataset.g; loadPrices(c); });
    box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { st.range = b.dataset.r === 'null' ? null : +b.dataset.r; loadPrices(c); });
    if ($('pcSave')) $('pcSave').onclick = () => {
      const k = $('pcKey').value.trim();
      if (k) localStorage.setItem(PCTOKEN, k); else localStorage.removeItem(PCTOKEN);
      const all = jget(PCACHE, {}); Object.keys(all).filter(x => x.startsWith('pc:')).forEach(x => delete all[x]); localStorage.setItem(PCACHE, JSON.stringify(all));
      toast(k ? `¡Listo, ${NOMBRE}! Buscando tus precios en PriceCharting… 📊` : 'Quité la clave de PriceCharting.');
      loadPrices(c);
    };
    if ($('piSave')) $('piSave').onclick = () => {
      const k = $('piKey').value.trim();
      if (k) localStorage.setItem(PKEY, k); else localStorage.removeItem(PKEY);
      const all = jget(PCACHE, {}); Object.keys(all).filter(x => x.startsWith('pi:')).forEach(x => delete all[x]); localStorage.setItem(PCACHE, JSON.stringify(all));
      diagSel = -1; wireDiag(c);
    loadPrices(c);
    };
    wireChart(box);
  }

  // ----- Resultado -----

  const tone = n => n >= 9 ? 'ok' : n >= 8 ? 'mid' : 'bad';
  const toneColor = t => ({ ok: '#16a34a', mid: '#d97706', bad: '#dc2626' }[t]);
  const palabra = n => n >= 9.5 ? 'Casi perfecta' : n >= 9 ? 'Excelente' : n >= 8 ? 'Muy buena' : n >= 7 ? 'Buena' : 'Con desgaste';
  const ratio = v => `${Math.round(v)}/${100 - Math.round(v)}`;

  function ring(n, t, txt) {
    const R = 46, C = 2 * Math.PI * R, f = clamp(n / 10, 0, 1);
    return `<svg width="116" height="116" viewBox="0 0 116 116">
      <circle cx="58" cy="58" r="${R}" fill="none" stroke="#ebe7f5" stroke-width="12"/>
      <circle cx="58" cy="58" r="${R}" fill="none" stroke="${toneColor(t)}" stroke-width="12" stroke-linecap="round"
        stroke-dasharray="${C * f} ${C}" transform="rotate(-90 58 58)"/>
      <text x="58" y="${txt != null ? 65 : 66}" text-anchor="middle" font-size="${txt != null ? 22 : 30}" font-weight="800" fill="#1f1a33">${txt != null ? txt : n.toFixed(1)}</text></svg>`;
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

  // Miniatura de la carta: la imagen oficial; si no hay o no carga, la foto que sacaste tú (enderezada).
  function miniCarta(c, lazy) {
    const tuya = (c.sides.front && c.sides.front.thumb) || (c.sides.back && c.sides.back.thumb) || '';
    const of = c.ident && c.ident.image;
    const ph = `<div class="ph">🃏</div>`;
    if (!of && !tuya) return ph;
    const src = of || tuya;
    const alt = of && tuya ? ` data-tuya="${esc(tuya)}"` : '';
    return `<img src="${esc(src)}" alt=""${lazy ? ' loading="lazy"' : ''}${alt} onerror="if(this.dataset.tuya){this.src=this.dataset.tuya;this.removeAttribute('data-tuya')}else{this.outerHTML='<div class=&quot;ph&quot;>🃏</div>'}">`;
  }

  function cardHead(c) {
    const img = miniCarta(c, false);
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

  // Dibujo de la carta (frente y dorso) con cada detalle marcado donde está.
  let diagModo = 'foto', diagSel = -1;
  const SEV = { bad: '#dc2626', mid: '#f59e0b', info: '#6d4aff' };
  const QUE_ES = {
    Esquina: 'La punta se ve blanca: se gastó la tinta y asoma el cartón. Es desgaste real: PSA y Beckett lo miran con lupa y hasta un puntito chico puede quitar el 10.',
    Borde: 'El filo se ve blanco en ese tramo: se gastó la tinta del canto (blanqueado). Para un 10 los 4 bordes tienen que estar limpios; un puntito suele dejarla en 9 y un tramo largo baja más.',
    Superficie: 'Hay algo distinto en esa zona: puede ser un rayón, una mancha, una huella o solo un reflejo. Mírala con una lámpara de lado.',
    Aviso: 'No baja la nota: es solo para que sepas qué tan seguro es el escaneo de esta parte.',
    Centrado: 'El dibujo no está en el medio: un borde de color es más ancho que el otro. Viene así de fábrica.',
  };

  function marcasDe(c) {
    const out = [];
    ['front', 'back'].forEach(k => {
      const s = c.sides[k];
      if (!s) return;
      const lado = k === 'front' ? 'Frente' : 'Dorso';
      const lim = k === 'front' ? 60 : 75;
      const big = Math.max(s.res.lr, s.res.tb);
      if (big > lim - 5) {
        const lrPeor = s.res.lr >= s.res.tb, f = s.frame || FRAME_FALLBACK;
        const anchoIzq = f.iL > f.iR, anchoArr = f.iT > f.iB;
        out.push({ lado, k, tipo: 'Centrado', sev: big > lim ? 'bad' : 'mid',
          donde: lrPeor ? `Más borde a la ${anchoIzq ? 'izquierda' : 'derecha'}` : `Más borde ${anchoArr ? 'arriba' : 'abajo'}`,
          detalle: `${ratio(big)} (${k === 'front' ? 'PSA 10 pide 55/45 en el frente' : 'PSA 10 pide 75/25 en el dorso'})`, centro: true, lrPeor });
      }
      (s.marks || []).forEach(m => out.push({ lado, k, ...m }));
    });
    return out;
  }

  function cartaSvg(c, k, marcas) {
    const s = c.sides[k];
    const VW = 630, VH = 880, R = 32;
    if (!s) return `<svg viewBox="0 0 ${VW} ${VH}"><rect x="4" y="4" width="${VW - 8}" height="${VH - 8}" rx="${R}" fill="#f4f2fa" stroke="#cfc8e8" stroke-width="6" stroke-dasharray="20 14"/><text x="${VW / 2}" y="${VH / 2}" text-anchor="middle" font-size="44" fill="#8a84a3">Sin escanear</text></svg>`;
    const f = s.frame || FRAME_FALLBACK;
    const fx = f.iL / 100 * VW, fy = f.iT / 100 * VH, fw = VW - fx - f.iR / 100 * VW, fh = VH - fy - f.iB / 100 * VH;
    const foto = diagModo === 'foto' && s.thumb;
    let g = `<defs><clipPath id="clip${k}"><rect x="0" y="0" width="${VW}" height="${VH}" rx="${R}"/></clipPath></defs>`;
    g += foto
      ? `<image href="${s.thumb}" x="0" y="0" width="${VW}" height="${VH}" clip-path="url(#clip${k})" opacity=".92"/>`
      : `<rect x="0" y="0" width="${VW}" height="${VH}" rx="${R}" fill="#fff"/>`;
    g += `<rect x="3" y="3" width="${VW - 6}" height="${VH - 6}" rx="${R}" fill="none" stroke="#1f1a33" stroke-width="6"/>`;
    g += `<rect x="${fx}" y="${fy}" width="${fw}" height="${fh}" rx="10" fill="${foto ? 'none' : '#f1eefb'}" stroke="${foto ? 'rgba(255,255,255,.9)' : '#b9b0dc'}" stroke-width="4" stroke-dasharray="${foto ? '14 10' : '0'}"/>`;
    if (!foto) g += `<text x="${VW / 2}" y="${VH / 2}" text-anchor="middle" font-size="40" fill="#b9b0dc">${k === 'front' ? 'FRENTE' : 'DORSO'}</text>`;
    marcas.forEach(m => {
      const col = SEV[m.sev] || SEV.mid, sel = m.i === diagSel, sw = sel ? 14 : 10;
      let shape = '', bx, by;
      if (m.centro) {
        // flechas mostrando el borde más ancho y el más angosto
        if (m.lrPeor) {
          const y = VH / 2;
          shape = `<rect x="0" y="${y - 60}" width="${fx}" height="120" fill="${col}" fill-opacity=".55"/><rect x="${fx + fw}" y="${y - 60}" width="${VW - fx - fw}" height="120" fill="${col}" fill-opacity=".55"/>`;
          bx = VW / 2; by = y - 70;
        } else {
          const x = VW / 2;
          shape = `<rect x="${x - 60}" y="0" width="120" height="${fy}" fill="${col}" fill-opacity=".55"/><rect x="${x - 60}" y="${fy + fh}" width="120" height="${VH - fy - fh}" fill="${col}" fill-opacity=".55"/>`;
          bx = x + 70; by = VH / 2;
        }
      } else if (m.tipo === 'Esquina') {
        const cx = m.x * VW, cy = m.y * VH;
        shape = `<circle cx="${cx}" cy="${cy}" r="${sel ? 78 : 66}" fill="${col}" fill-opacity=".22" stroke="${col}" stroke-width="${sw}"/>`;
        bx = cx + (m.x ? -95 : 95); by = cy + (m.y ? -95 : 95);
      } else if (m.tipo === 'Aviso') {
        bx = VW / 2; by = -40;
      } else if (m.tipo === 'Borde') {
        const L = Math.max(0.12, m.len || 0.2);
        if (m.horiz) {
          const x1 = (m.x - L / 2) * VW, x2 = (m.x + L / 2) * VW, y = m.y * (VH - 8) + 4;
          shape = `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${col}" stroke-width="${sw + 8}" stroke-linecap="round"/>`;
          bx = m.x * VW; by = m.y ? VH - 80 : 80;
        } else {
          const y1 = (m.y - L / 2) * VH, y2 = (m.y + L / 2) * VH, x = m.x * (VW - 8) + 4;
          shape = `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="${col}" stroke-width="${sw + 8}" stroke-linecap="round"/>`;
          bx = m.x ? VW - 80 : 80; by = m.y * VH;
        }
      } else {
        const x = (m.x - m.w / 2) * VW, y = (m.y - m.h / 2) * VH;
        shape = `<rect x="${x}" y="${y}" width="${m.w * VW}" height="${m.h * VH}" rx="14" fill="${col}" fill-opacity=".18" stroke="${col}" stroke-width="${sw - 2}" stroke-dasharray="18 10"/>`;
        bx = m.x * VW; by = m.y * VH;
      }
      g += `<g class="mk" data-i="${m.i}">${shape}<circle cx="${bx}" cy="${by}" r="34" fill="${col}" stroke="#fff" stroke-width="6"/><text x="${bx}" y="${by + 14}" text-anchor="middle" font-size="40" font-weight="800" fill="#fff">${m.i + 1}</text></g>`;
    });
    return `<svg viewBox="-80 -80 ${VW + 160} ${VH + 160}">${g}</svg>`;
  }

  function diagramas(c) {
    const ms = marcasDe(c).map((m, i) => ({ ...m, i }));
    const hayFoto = ['front', 'back'].some(k => c.sides[k] && c.sides[k].thumb);
    if (!hayFoto) diagModo = 'dibujo';
    return `<h3>Dónde están los detalles</h3>
      <p class="soft" style="margin:4px 0 12px">${ms.length ? `Encontramos ${ms.length === 1 ? '1 detalle' : ms.length + ' detalles'}. Toca un número para ver qué es.` : 'No vimos detalles en el escaneo. Igual revisa la superficie con una lámpara de lado.'}</p>
      ${hayFoto ? `<div class="vtoggle"><div class="seg" style="width:220px"><button data-modo="foto" class="${diagModo === 'foto' ? 'on' : ''}">Tu foto</button><button data-modo="dibujo" class="${diagModo === 'dibujo' ? 'on' : ''}">Dibujo</button></div></div>` : ''}
      <div class="diag" style="margin-top:10px">
        <figure><figcaption>Frente</figcaption>${cartaSvg(c, 'front', ms.filter(m => m.k === 'front'))}</figure>
        <figure><figcaption>Dorso</figcaption>${cartaSvg(c, 'back', ms.filter(m => m.k === 'back'))}</figure>
      </div>
      ${ms.length ? `<ul class="legend">${ms.map(m => `<li data-i="${m.i}" class="${m.i === diagSel ? 'on' : ''}"><span class="n" style="background:${SEV[m.sev] || SEV.mid}">${m.i + 1}</span><div><strong>${esc(m.lado)} · ${esc(m.tipo)}: ${esc(m.donde)}</strong><br><span class="soft">${esc(m.detalle)}. ${esc(QUE_ES[m.tipo] || '')}</span>${m.zoom ? `<img class="zoom" src="${m.zoom}" alt="Zoom del detalle ${m.i + 1}">` : ''}</div></li>`).join('')}</ul>
      <p class="tiny" style="margin-top:8px"><span style="color:${SEV.bad}">●</span> baja la nota &nbsp; <span style="color:${SEV.mid}">●</span> leve o por confirmar</p>` : ''}`;
  }

  function wireDiag(c) {
    const box = $('diagBox');
    if (!box) return;
    const redraw = () => { box.innerHTML = diagramas(c); wireDiag(c); };
    box.querySelectorAll('[data-modo]').forEach(b => b.onclick = () => { diagModo = b.dataset.modo; redraw(); });
    box.querySelectorAll('.mk, .legend li').forEach(el => el.onclick = () => { const i = +el.dataset.i; diagSel = diagSel === i ? -1 : i; redraw(); });
  }

  // Todas las fotos guardadas de la misma carta (mismo id oficial).
  function revisiones(c) {
    const vacio = { combinado: false, html: '', sides: c.sides, n: 1 };
    if (!c.ident) return vacio;
    // solo fotos medidas con la versión actual (las de antes usaban otra medida y no se mezclan)
    const todas = cards.filter(x => x.ident && x.ident.id === c.ident.id && x.sides.front && x.sides.front.res && x.sides.front.metodo);
    if (todas.length < 2) return vacio;
    const cF = x => Math.max(x.sides.front.res.lr, x.sides.front.res.tb);
    const lrs = todas.map(x => x.sides.front.res.lr), tbs = todas.map(x => x.sides.front.res.tb);
    const abre = a => Math.max(...a) - Math.min(...a);
    // Hasta 2,5 puntos de diferencia es la misma copia fotografiada otra vez; más, son copias distintas.
    const misma = abre(lrs) <= 2.5 && abre(tbs) <= 2.5;
    const med = a => a.reduce((s, v) => s + v, 0) / a.length;
    const r1 = x => `${x.toFixed(1)}/${(100 - x).toFixed(1)}`;
    const conDorso = todas.filter(x => x.sides.back && x.sides.back.res && !x.sides.back.incoherente);
    let sides = c.sides;
    if (misma) {
      const front = { ...c.sides.front, res: { ...c.sides.front.res, lr: med(lrs), tb: med(tbs) } };
      let back = c.sides.back;
      if (conDorso.length) {
        const base = back || conDorso[conDorso.length - 1].sides.back;
        back = { ...base, res: { ...base.res, lr: med(conDorso.map(x => x.sides.back.res.lr)), tb: med(conDorso.map(x => x.sides.back.res.tb)) } };
      }
      sides = { front, back };
    }
    const mejor = todas.reduce((m, x) => cF(x) < cF(m) ? x : m, todas[0]);
    const filas = todas.map(x => {
      const pp = gradePSA(x.sides.back ? x.sides : { front: x.sides.front, back: { res: { ...x.sides.front.res, lr: 50, tb: 50 } } });
      return `<tr${x.id === c.id ? ' style="font-weight:700"' : ''}><td>${esc(x.fecha.slice(5))}${x.id === c.id ? ' (esta)' : ''}</td><td>${r1(cF(x))}</td><td>${x.sides.back && x.sides.back.res ? r1(Math.max(x.sides.back.res.lr, x.sides.back.res.tb)) : '—'}</td><td>${pp && pp.techo ? 'PSA ' + pp.techo : 'menos de 9'}${!misma && x.id === mejor.id ? ' ⭐' : ''}</td></tr>`;
    }).join('');
    const pie = misma
      ? `<p class="tiny">Miden casi igual, así que son fotos de la <strong>misma carta</strong>: uso el promedio (frente ${r1(Math.max(med(lrs), med(tbs)))}) para tu nota. Así no importa cuál foto salió un poquito mejor o peor.</p>`
      : `<p class="tiny">Miden muy distinto, así que parecen <strong>copias distintas</strong> de la carta. La mejor centrada es la del ⭐ (${esc(mejor.fecha.slice(5))}): esa es la que mandaría.</p>`;
    const html = `<div class="box"><h3>Tus fotos de esta carta (${todas.length})</h3>
      <table class="ptabla"><tr><th>Foto</th><th>Frente</th><th>Dorso</th><th>Nota</th></tr>${filas}</table>${pie}</div>`;
    return { combinado: misma, html, sides, n: todas.length };
  }

  // "¿Está bien centrada?": la verdad lado por lado, en mm, contra lo que piden PSA 10 y Beckett 10.
  // La barra es el borde total de cada dirección: la raya entre los dos colores es donde queda el
  // dibujo; las líneas punteadas son el límite de PSA 10 (45–55 en el frente, 25–75 en el dorso).
  function conTechoPSA(ap, p) {
    if (!ap || !p) return ap;
    const t = p.techo != null ? p.techo : 8;
    if (ap.nota <= t) return ap;
    return { ...ap, nota: t, rango: [Math.min(ap.rango[0], t), t] };
  }
  function cajaCentrado(c) {
    const partes = [];
    for (const k of ['front', 'back']) {
      const sd = c.sides[k];
      if (!sd || !sd.frame || (k === 'front' && sd.incoherente) || (k === 'back' && sd.incoherente)) continue;
      const ex = explicarCentrado(sd.frame, k === 'back');
      if (!ex) continue;
      const lim = k === 'back' ? 25 : 45;
      const icono = { bien: '✅', raya: '⚖️', mal: '❌' }[ex.estado];
      const barras = ex.ejes.map(e => {
        const pa = e.a.mm / (e.a.mm + e.b.mm) * 100, col = { bien: '#22c55e', raya: '#f59e0b', mal: '#ef4444' }[e.estado];
        return `<div class="cent-eje"><div class="cent-tit"><strong>${esc(e.eje)}</strong> <span style="color:${col};font-weight:800">${esc(e.ratio)}</span></div>
          <div class="cent-barra"><span style="width:${pa.toFixed(1)}%;background:${col}"></span><span style="width:${(100 - pa).toFixed(1)}%;background:${col}66"></span>
            <i style="left:${lim}%"></i><i style="left:${100 - lim}%"></i></div>
          <div class="cent-pie"><span>${esc(e.a.nombre)} ${e.a.mm.toFixed(2).replace('.', ',')} mm</span><span>${esc(e.b.nombre)} ${e.b.mm.toFixed(2).replace('.', ',')} mm</span></div>
          <ul class="avisos">${e.frases.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
      }).join('');
      const topes = `<div class="topes">
          <div><span>Tope PSA</span><b>${ex.psaMax}</b></div>
          <div><span>Tope Beckett</span><b>${esc(ex.bgsTope)}</b></div>
          <div><span>Tope TAG</span><b>${ex.tag.nota}</b><small>~${ex.tag.score}/1000</small></div>
          <div><span>Tope CGC</span><b>${ex.cgc.nota}</b></div></div>
        <p class="tiny">Solo por centrado (peor eje ${ex.peor.toFixed(1).replace('.', ',')}/${(100 - ex.peor).toFixed(1).replace('.', ',')}). ${esc(ex.tag.req)} Esquinas, bordes y superficie pueden bajarlo.</p>`;
      partes.push(`<h4 style="margin:12px 0 4px">${icono} ${k === 'front' ? 'Frente' : 'Dorso'}</h4><p>${esc(ex.resumen)}</p>${topes}${barras}`);
    }
    if (!partes.length) return '';
    return `<div class="box veredicto"><h3>¿Está bien centrada? La verdad, lado por lado</h3>
      <p class="tiny">El centrado compara lo ancho del borde en lados opuestos. 50/50 = perfecto. PSA 10 acepta hasta 55/45 de frente y 75/25 de dorso; PSA 9 hasta 60/40 y 90/10; Beckett 10 pide 50/50 de frente y 55/45 de dorso. En la barra, la raya entre los dos colores tiene que quedar entre las líneas punteadas para PSA 10.</p>
      ${partes.join('')}</div>`;
  }
  function renderResult() {
    { const c0 = cur(); dorsoConFoto(!!(c0 && c0.sides && c0.sides.back)); }
    const c = cur(), out = $('resultado');
    if (!c || !c.sides.front) { out.innerHTML = '<div class="box"><p>Falta la foto del frente.</p></div>'; return; }
    const issues = [];
    ['front', 'back'].forEach(k => { const s = c.sides[k]; if (s) s.quality.issues.forEach(i => issues.push((k === 'front' ? 'Frente: ' : 'Dorso: ') + i.msg)); });
    // Varias fotos de la misma carta: si miden casi igual son la MISMA copia y se promedian (más
    // fotos = medida más segura); si difieren mucho son copias distintas y se dice cuál mandar.
    const rev = revisiones(c);
    const sidesUsar = limpiarDorso(rev.combinado ? rev.sides : c.sides);
    // Sin dorso: nota provisional "si el dorso sale bien" (el dorso casi nunca limita: PSA 10 pide 75/25).
    const sidesProv = sidesUsar.back ? sidesUsar : { front: sidesUsar.front, back: { res: { ...sidesUsar.front.res, lr: 50, tb: 50 } } };
    const sinDorsoAun = !sidesUsar.back;
    const p = gradePSA(sidesProv), b = gradeBGS(sidesProv), k = gradeCGC(sidesProv);
    const rec0 = sinDorsoAun ? recomendacion(gradePSA(sidesUsar), gradeBGS(sidesUsar), gradeCGC(sidesUsar)) : recomendacion(p, b, k);
    // la nota grande no puede prometer más que lo que PSA daría con lo que vi (sin falsas ilusiones)
    let ap = conTechoPSA(approxScore(sidesUsar), p);
    { const t0 = topeAuto(c); if (t0) { const m = t0.psa + 0.4; if (ap.nota > m) ap = { ...ap, nota: m, rango: [Math.min(ap.rango[0], m - 0.6), m] }; } }
    const f = sidesUsar.front.res, d = sidesUsar.back ? sidesUsar.back.res : null;
    // Margen de la medida: entre fotos distintas de la misma carta el centrado varía ~±0,6 puntos.
    const MARGEN = rev.combinado ? 0.6 : 1.0;
    const centF0 = Math.max(f.lr, f.tb);
    const limite = centF0 > 55 - MARGEN && centF0 <= 55 + MARGEN;
    let rec = rec0;
    if (!sinDorsoAun && limite && (rec.estado === 'enviar' || rec.estado === 'dudosa')) {
      rec = { estado: 'limite', titulo: 'En el límite del 10 en PSA',
        pasos: [`El centrado del frente (${centF0.toFixed(1)}/${(100 - centF0).toFixed(1)}) está justo en la raya de PSA 10 (55/45): puede salir 10 o 9.`,
          'Mándala si un 9 también te sirve; si solo te vale un 10, busca otra copia mejor centrada.', ...rec0.pasos.slice(1)] };
    }
    // Opinión sincera y ESTRICTA apuntando al 10 (PSA y Beckett): mandar a gradear es una inversión, así
    // que una carta en el límite cuenta como que no llega. Manda sobre la recomendación anterior.
    const marcas0 = ['front', 'back'].flatMap(kk => (c.sides[kk] && c.sides[kk].marks) || []).filter(x => !/Centrado|Aviso/.test(x.tipo || ''));
    const op = opinionSincera(sidesUsar, marcas0.filter(x => x.sev === 'bad').length, marcas0.filter(x => x.sev !== 'bad').length, MARGEN);
    if (!sinDorsoAun && op) {
      rec = { estado: op.decision === 'si' ? 'enviar' : 'no', titulo: op.titulo,
        pasos: op.decision === 'si'
          ? [op.bgs10 ? 'Mándala a PSA; en Beckett también tiene opción de 10, pero es más arriesgado.' : 'Mándala a PSA: en Beckett el 10 pide 50/50 y no llega.', 'Antes de mandarla, revisa la superficie con luz de lado y lupa: rayones finos o líneas de impresión no salen en la foto y bajan el 10.', 'Mándala en funda nueva y toploader o card saver, sin cinta.']
          : [...op.razones, 'Si crees que la foto salió mal (reflejo, funda, luz), repítela antes de decidir.'] };
    }
    let t = { enviar: 'ok', dudosa: 'mid', no: 'bad', falta: 'mid', limite: 'mid' }[rec.estado];
    const defs = [];
    ['front', 'back'].forEach(kk => { const s = c.sides[kk]; if (s) defects(s.res).forEach(x => defs.push({ lado: kk === 'front' ? 'Frente' : 'Dorso', ...x })); });

    // ----- veredicto claro: ¿la mando o no? -----
    const ie = identEstado[c.id];
    // con la medida general la nota no depende de saber la carta; con la oficial, sí
    const general = ['general', 'lado', 'manual', 'linea'].includes(c.sides.front.metodo) && c.sides.front.frameSeguro;
    const reconociendo = !general && !c.ident && ie && ie.st === 'buscando';
    const sinCarta = !general && !c.ident && !reconociendo;
    const notaDe = g => g.techo === null ? 'menos de 9' : (g.etiqueta || String(g.techo));
    const medidaMala = c.sides.front.incoherente && !rev.combinado;
    // NOTA PRECISA (la más probable, buena o mala) en PSA y Beckett, con lo que la limita
    // lo que marcaste tú (y lo que vio la revisión automática) entra en la subnota de ESA parte: la nota
    // final sale de las mismas 4 partes que se muestran, nunca de un tope aparte (v51)
    const tAuto = topeAuto(c);
    const np = !medidaMala && !sinCarta && !reconociendo ? notaPrecisa(sidesUsar, tAuto ? tAuto.partes : {}, supLimpiaDe(c)) : null;
    // la opinión "¿la mando buscando el 10?" no puede decir que sí si la nota más probable no es 10
    if (op && np && np.psa < 10 && op.psa10) {
      const lim = np.desglose.filter(d => d.psa === np.psa && d.psa < 10)[0] || np.desglose.find(d => d.psa < 10);
      op.psa10 = false; op.bgs10 = false; op.decision = 'no'; op.puntaje = Math.min(op.puntaje, np.psa >= 9 ? 4 : 2);
      op.titulo = np.psa >= 9 ? 'No la mandaría buscando el 10' : 'No la mandaría';
      op.psaTxt = `No: ${lim ? lim.parte.toLowerCase() + ' — ' + lim.por : 'no llega'}.`;
      op.bgsTxt = 'No: si no llega al 10 de PSA, tampoco al de Beckett.';
      if (!sinDorsoAun) rec = { estado: 'no', titulo: op.titulo, pasos: [op.psaTxt] };
    }
    t = { enviar: 'ok', dudosa: 'mid', no: 'bad', falta: 'mid', limite: 'mid' }[rec.estado];
    const n1 = v => String(v).replace('.', ',');
    const notaLinea = np ? `<p>Nota más probable${sinDorsoAun ? ' <span class="soft">(si el dorso sale bien centrado)</span>' : ''}: <strong>PSA ${np.psa}${np.psaAlt != null ? ` (podría ser ${np.psaAlt})` : ''} · Beckett ${esc(np.bgsEtiqueta)}</strong></p>
        <table class="desglose"><tr><th>Parte</th><th>PSA</th><th>Beckett</th><th>Por qué</th></tr>${np.desglose.map(d => `<tr class="${d.psa === np.psa && d.psa < 10 ? 'manda' : ''}"><td><b>${d.parte}</b></td><td>${d.psa}</td><td>${n1(d.bgs)}</td><td>${esc(d.por)}</td></tr>`).join('')}</table>
        <p class="tiny"><b>Cómo sale la nota:</b> PSA pone la nota de la PEOR parte (marcada en la tabla)${np.razonesPSA.some(x => /más de un defecto/.test(x)) ? ' y, si hay dos defectos menores, baja un punto más' : ''}. Beckett promedia sus 4 subnotas y no deja que la final pase en más de medio punto a la más baja.</p>
        <ul class="avisos">${[...np.razonesPSA.filter(x => !/^Lo que la deja/.test(x)).map(x => 'PSA: ' + x), ...np.razonesBGS.filter(x => !/^Subnotas:/.test(x)).map(x => 'Beckett: ' + x)].map(x => `<li>${esc(x)}</li>`).join('')}</ul>`
      : sinDorsoAun
      ? `<p>Si el dorso sale bien centrado: <strong>PSA ${esc(notaDe(p))} · BGS ${esc(notaDe(b))} · CGC ${esc(notaDe(k))}</strong>. <span class="soft">Súbelo para la nota final.</span></p>`
      : `<p>Nota que espero: <strong>PSA ${esc(notaDe(p))} · BGS ${esc(notaDe(b))} · CGC ${esc(notaDe(k))}</strong> <span class="soft">(general ${ap.nota.toFixed(1)}, entre ${ap.rango[0].toFixed(1)} y ${ap.rango[1].toFixed(1)})</span></p>`;
    const partes = Object.entries(ap.partes).filter(([, v]) => v != null).sort((x, y) => x[1] - y[1]);
    const nomParte = { centrado: 'el centrado', esquinas: 'las esquinas', bordes: 'los bordes', superficie: 'la superficie' };
    const peor = partes[0];
    const centF = Math.max(f.lr, f.tb), centD = d ? Math.max(d.lr, d.tb) : null;
    const avisos = [];
    const r1 = x => `${x.toFixed(1)}/${(100 - x).toFixed(1)}`;
    if (limite) avisos.push(`El centrado del frente es ${r1(centF)} (±${MARGEN.toFixed(1).replace('.', ',')}): está justo en la raya de PSA 10 (55/45). Fotos distintas de la misma carta pueden variar hasta un punto; el gradeador también la ve en el límite.`);
    else if (centF > 55) avisos.push(`El centrado del frente es ${r1(centF)}: pasa el límite de PSA 10 (55/45). Por eso no la veo como 10 en PSA.`);
    else if (centF >= 53.5) avisos.push(`El centrado del frente es ${r1(centF)}: entra en PSA 10 (55/45), pero justo.`);
    if (centD != null && centD > 75) avisos.push(`El centrado del dorso es ${r1(centD)}: pasa el límite de PSA 10 (75/25).`);
    const marcas = ['front', 'back'].flatMap(kk => (c.sides[kk] && c.sides[kk].marks) || []).filter(x => !/Centrado|Aviso/.test(x.tipo || ''));
    const malos = marcas.filter(x => x.sev === 'bad'), leves = marcas.filter(x => x.sev !== 'bad');
    if (malos.length) avisos.push(`${malos.length} detalle${malos.length > 1 ? 's' : ''} que baja${malos.length > 1 ? 'n' : ''} la nota (mira “Dónde están los detalles”).`);
    if (leves.length) avisos.push(`${leves.length} detalle${leves.length > 1 ? 's' : ''} leve${leves.length > 1 ? 's' : ''} por confirmar: míralo${leves.length > 1 ? 's' : ''} tú con una lámpara de lado.`);
    const decision = op && !sinDorsoAun ? (op.decision === 'si' ? ['ok', '✅ ' + op.titulo] : ['bad', '❌ ' + op.titulo]) : { enviar: ['ok', '✅ Sí, la mandaría a gradear'], dudosa: ['mid', '🤔 Solo si te conviene un 9'], no: ['bad', '❌ No la mandaría'], falta: ['mid', c.sides.back ? '📷 Repite la foto del dorso' : '📷 Falta la foto del dorso'], limite: ['mid', '⚖️ En el límite: puede salir 10 o 9'] }[rec.estado];
    const veredicto = medidaMala
      ? `<div class="box veredicto bad"><h3>Mi recomendación</h3><p><strong>No pude medir bien el centrado del frente de esta carta</strong>, así que no te doy una nota: prefiero decirte eso a darte un número falso.</p>
          ${c.sides.front.motivoSinMedir === 'chica' ? '<p><strong>La carta salió muy chica en la foto.</strong> Repítela más cerca: que ocupe unos dos tercios de la foto.</p>' : ''}
          <p class="tiny">Solo te doy el centrado cuando lo pude comprobar: el canto de la carta se ve claro en los 4 lados y el borde impreso mide lo mismo a los cuatro lados. En esta foto no se cumplió (canto que se confunde con el fondo, funda, o un borde con brillos).</p>
          <ul class="avisos"><li>${c.ident ? 'Revisa que la versión elegida arriba sea la exacta (mira el logo y el número de abajo).' : 'Elige la carta exacta arriba con “Buscar por nombre”: con su imagen oficial la mido calcándola.'}</li><li>Toma la foto sin funda, sobre algo liso de un color distinto al borde de la carta (oscuro si el borde es amarillo o plateado; claro si es azul o negro), con luz pareja.</li></ul></div>`
      : reconociendo
      ? `<div class="box veredicto mid"><h3>Mi recomendación</h3><p><strong>Todavía estoy reconociendo tu carta…</strong> En unos segundos te doy la nota final: sin saber cuál es no puedo medir sus franjas con precisión.</p></div>`
      : sinCarta
        ? `<div class="box veredicto bad"><h3>Mi recomendación</h3><p><strong>No pude reconocer cuál carta es</strong>, así que no te doy una nota final: sin su imagen oficial las franjas y el blanqueado se miden mal y el número podría salir distinto cada vez.</p><p>Elígela arriba con <strong>“¿No es? Cambiar”</strong> o en el buscador, o repite la foto del frente con más luz y la carta entera.</p></div>`
        : `<div class="box veredicto ${decision[0]}">
            <h3>Mi recomendación</h3>
            <div class="decision" style="color:${toneColor(decision[0])}">${decision[1]}</div>
            ${op && !sinDorsoAun ? `<p>Mi puntaje para mandarla buscando el 10: <strong style="color:${toneColor(op.puntaje >= 8 ? 'ok' : op.puntaje >= 5 ? 'mid' : 'bad')}">${op.puntaje}/10</strong></p>
            <ul class="avisos"><li><strong>¿PSA 10?</strong> ${esc(op.psaTxt)}</li><li><strong>¿Beckett 10?</strong> ${esc(op.bgsTxt)}</li></ul>` : ''}
            ${notaLinea}
            ${rev.combinado ? `<p class="tiny">✓ Medida con tus ${rev.n} fotos de esta carta (promedio): más fotos, más segura.</p>` : ''}
            ${rec.estado === 'limite' ? `<p>Lo que decide entre 10 y 9: <strong>el centrado del frente</strong>.</p>` : centF > 55 || (centD != null && centD > 75) ? `<p>Lo que la deja sin 10: <strong>el centrado${centF > 55 ? ' del frente' : ' del dorso'}</strong>.</p>`
              : np ? (np.psa < 10 ? `<p>Lo que la deja en PSA ${np.psa}: <strong>${np.desglose.filter(d => d.psa === Math.min(...np.desglose.map(x => x.psa))).map(d => d.parte.toLowerCase()).join(' y ')}</strong>.</p>` : '<p>No vi nada que le baje la nota en PSA.</p>')
              : peor && peor[1] < 9.95 ? `<p>Lo que más le baja la nota: <strong>${nomParte[peor[0]] || peor[0]} (${peor[1].toFixed(1)})</strong>.</p>` : '<p>No vi nada que le baje la nota.</p>'}
            ${avisos.length ? `<ul class="avisos">${avisos.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
            <p class="tiny">Es lo que se ve en tus fotos. Los rayones finos de la superficie no salen en foto: revísala con luz de lado antes de mandarla.</p>
          </div>`;

    out.innerHTML = `
      ${issues.length ?`<div class="note mid" style="margin-bottom:14px"><span>📷</span><div><strong>Alguna foto no salió bien</strong>, así que el resultado puede fallar.<br>${issues.map(esc).join('<br>')}</div></div>` : ''}
      <p class="saludo-res">${esc(NOMBRE)}, esto es lo que vi en tu carta 👇</p>
      <div class="box">
        ${cardHead(c)}
        <div class="ring" style="margin-top:16px">
          ${np ? ring(np.psa, tone(np.psa), 'PSA ' + np.psa) : ring(ap.nota, tone(ap.nota))}
          <div><span class="chip ${tone(np ? np.psa : ap.nota)}">${np ? 'Nota más probable' : palabra(ap.nota)}</span>
            <div class="verdict" style="color:${toneColor(medidaMala ? 'bad' : sinCarta || reconociendo ? 'mid' : t)}">${medidaMala ? 'Centrado sin medir' : sinCarta ? 'Nota provisional' : reconociendo ? 'Calculando…' : esc(rec.titulo)}</div>
            <p class="tiny">${np ? `Beckett ${esc(np.bgsEtiqueta)}${np.psaAlt != null ? ` · en la raya: podría salir PSA ${np.psaAlt}` : ''}${np.sinDorso ? (c.sides.back ? ' · sin el centrado del dorso es menos precisa' : ' · sin dorso es menos precisa') : ''}` : `Nota estimada ${ap.rango[0].toFixed(1)}–${ap.rango[1].toFixed(1)}${ap.sinDorso ? ' · sin dorso es menos precisa' : ''}`}</p></div>
        </div>
      </div>

      ${veredicto}

      ${medidaMala ? '' : cajaCentrado(c)}

      <div class="box noPrint">
        <h3>Ajustar e informe</h3>
        <p class="tiny">Si ves que alguna línea no cayó justo en el canto o en el fin del borde, corrígela tú: verás el centrado en % y en mm mientras la mueves, con lupa.</p>
        <div class="row">${['front', 'back'].filter(s => c.sides[s] && fotoDeLado(c, s)).map(s => `<button class="light" data-ajustar="${s}">✋ ${s === 'front' ? 'Frente' : 'Dorso'} a mano</button>`).join('') || '<span class="tiny">Para ajustar a mano, vuelve a tomar la foto (la foto original solo se guarda mientras la app está abierta).</span>'}</div>
        <div class="row" style="margin-top:8px"><button class="light" id="copiarInf">📋 Copiar informe</button><button class="light" id="pdfInf">🖨️ Guardar PDF</button></div>
        <p class="tiny">“Guardar PDF” abre la ventana de imprimir: elige “Guardar como PDF”.</p>
      </div>

      ${cajaAutoeval(c)}

      ${rev.html}

      ${colBox(c)}

      <div class="box" id="precioBox"></div>

      <div class="box">
        <h3>Qué hacer ahora</h3>
        <ol class="todo">${rec.pasos.map((x, i) => `<li><b>${i + 1}</b><span>${esc(x)}</span></li>`).join('')}</ol>
      </div>

      <h3 style="margin:4px 4px 10px">Lo que podría sacar en cada empresa</h3>
      <div class="cos" style="margin-bottom:14px">${coTile('PSA', p)}${coTile('BGS', b)}${coTile('CGC', k)}</div>
      ${sinDorsoAun ? `<p class="tiny" style="margin:-6px 4px 14px">${c.sides.back ? 'Provisional: no pude medir con seguridad el centrado del dorso y supone que sale bien. Repite la foto del dorso para confirmarlo.' : 'Provisional: supone que el dorso sale bien centrado. Súbelo para confirmarlo.'}</p>` : ''}

      <div class="grid2">
        <div class="box">
          <h3>Cómo está tu carta</h3>
          ${bar('Centrado', ap.partes.centrado)}${bar('Esquinas', ap.partes.esquinas)}${bar('Bordes', ap.partes.bordes)}${bar('Superficie', ap.partes.superficie)}
          <p class="tiny">La superficie se ve mal en foto: revísala tú con luz de lado.</p>
          <p class="tiny">${f.conOficial ? '✓ Esquinas y bordes comparados con la imagen oficial de la carta: lo claro que es parte del diseño no cuenta como blanqueado.' : 'Esquinas y bordes medidos sin la imagen oficial (elige la carta en el buscador para comparar con ella).'}</p>
          ${f.mesaClara ? '<p class="tiny">Escaneada sobre mesa clara: el blanqueado fino de los cantos se distingue peor de la mesa. Para confirmar esquinas y bordes, repite sobre un fondo oscuro.</p>' : ''}
        </div>
        <div class="box">
          <h3 style="margin-bottom:10px">Centrado</h3>
          <div class="cent">
            <div><div class="soft">Frente</div><div class="v">${r1(Math.max(f.lr, f.tb))}</div><div class="tiny">izq-der ${r1(f.lr)} · arriba-abajo ${r1(f.tb)} · margen ±${MARGEN.toFixed(1).replace('.', ',')}<br>PSA 10 pide 55/45 o mejor</div></div>
            <div><div class="soft">Dorso</div><div class="v">${d ? r1(Math.max(d.lr, d.tb)) : '—'}</div>${d ? `<div class="tiny">izq-der ${r1(d.lr)} · arriba-abajo ${r1(d.tb)}</div>` : ''}<div class="tiny">PSA 10 pide 75/25 o mejor</div></div>
          </div>
          <p class="tiny" style="margin-top:8px">${c.sides.front.manual ? '✋ Ajustado a mano por ti: el centrado sale de las líneas que pusiste.' : general ? (c.sides.front.metodo === 'linea' ? '📏 Carta sin borde liso (dibujo hasta el canto): medí la distancia del canto a la línea fina del marco impreso, en los 4 lados.' : c.sides.front.metodo === 'lado' ? '📏 Medido directo en tu foto, lado por lado entero: así los brillos del borde no me engañan.' : '📏 Medido directo en tu foto: cada canto y dónde termina cada franja, igual para cualquier carta.') + (c.sides.front.confirmada ? ' Lo confirmé con una segunda medida ✓' : '') : c.sides.front.metodo === 'oficial' ? '🖼️ El borde de esta carta engaña a la medida general (textura o dibujo hasta el filo): lo medí calcando su imagen oficial, filo por filo.' : '⚠️ Medida aproximada: elige la carta arriba para confirmarla con su imagen oficial.'}</p>
        </div>
      </div>

      <div class="box" id="diagBox">${diagramas(c, defs)}</div>

      <div class="box">
        <details class="tech"><summary>Ver detalle técnico ›</summary>
          ${techTable(p)}${techTable(b)}${techTable(k)}
        </details>
      </div>
      <p class="tiny" style="text-align:center;margin-bottom:14px">Criterios no oficiales: salen de unas 105 horas de videos de coleccionistas, no de las webs de PSA, Beckett o CGC.</p>`;
    if (rec.estado === 'enviar' && c.ident && renderResult.ultimo !== c.id) { renderResult.ultimo = c.id; setTimeout(confeti, 250); }
    const colClick = () => { toggleCol(c.id); $('colBtn').closest('.box').outerHTML = colBox(c); $('colBtn').onclick = colClick; };
    $('colBtn').onclick = colClick;
    diagSel = -1; wireDiag(c);
    wireAutoeval(c);
    out.querySelectorAll('[data-ajustar]').forEach(b => b.onclick = () => abrirEditor(b.dataset.ajustar));
    $('copiarInf').onclick = async () => { try { await navigator.clipboard.writeText(textoInforme(c, np, sidesUsar)); toast('Informe copiado 📋'); } catch (e) { toast('No pude copiar el informe'); } };
    $('pdfInf').onclick = () => window.print();
    loadPrices(c);
  }

  // Un dorso cuyo centrado no se pudo medir con seguridad no cuenta para la nota: es como no tener dorso
  // (se pide repetir esa foto). Así nunca se usa un centrado del dorso que no sea el real.
  function limpiarDorso(sides) {
    if (!sides || !sides.back || !sides.back.incoherente) return sides;
    return { front: sides.front };
  }

  // ----- Revísala tú: esquinas y superficie, como lo hace un gradeador con lupa y luz de lado -----
  // La foto no ve bien un blanqueado mínimo ni un rayón fino: lo que tú marcas pone un TOPE a la nota.
  const ESQ_OP = ['Afilada', 'Algo de blanco', 'Blanco claro'];
  const SUP_OP = ['Impecable', 'Rozaduras leves', 'Arañazos visibles', 'Arañazos claros'];
  const ESQ_NOM = ['Arriba izq.', 'Arriba der.', 'Abajo der.', 'Abajo izq.'];
  // ----- Superficie revisada sola: la foto enderezada contra la imagen oficial de la carta -----
  const huellaBase = b => { let h = 0; for (let i = 0; i < b.length; i += 4999) h = (h * 31 + b[i]) | 0; return h; };
  let supCalculando = null;
  function supAutoDe(c) {
    const ref = refOf(c), base = baseMem[c.id + ':front'];
    if (!c.ident || !ref || !ref.base || !base) return c.supAuto || null;
    const clave = c.ident.id + ':' + huellaBase(base);
    if (c.supAuto && c.supAuto.clave === clave) return c.supAuto;
    if (supCalculando !== c.id) {
      supCalculando = c.id;
      setTimeout(() => {
        try {
          const r = superficieAuto(base, ref.base);
          c.supAuto = { clave, concluyente: r.concluyente, conOficial: r.conOficial, reflejo: +r.reflejo.toFixed(3), demasiados: !!r.demasiados, alineado: r.alineado,
            defectos: r.defectos.map(d => ({ tipo: d.tipo, nivel: d.nivel, x: +d.x.toFixed(4), y: +d.y.toFixed(4), w: +d.w.toFixed(4), h: +d.h.toFixed(4), mm: d.mm, claro: d.claro })) };
          save();
        } catch (e) { c.supAuto = { clave, error: true, defectos: [] }; }
        supCalculando = null;
        if (c.id === curId && step === 4) { const y = window.scrollY; renderResult(); window.scrollTo(0, y); }
      }, 60);
    }
    return 'calculando';
  }
  function htmlSupAuto(c) {
    const sa = supAutoDe(c);
    const nota = '<p class="tiny">Lo que una foto NO ve: rayones muy finos (de menos de ~0,1 mm), líneas de impresión y abolladuras suaves. Esos solo se ven con la linterna del teléfono de lado, moviendo la carta despacio.</p>';
    if (sa === 'calculando') return '<div class="supAuto"><p><b>Revisando la superficie…</b> comparo tu carta con la imagen oficial, punto por punto.</p></div>';
    if (!sa) return `<div class="supAuto"><p class="soft">${c.ident ? 'Cargando la imagen oficial para revisar la superficie…' : 'Para revisar la superficie sola necesito saber qué carta es: elígela arriba.'}</p></div>`;
    if (sa.error || !sa.conOficial) return `<div class="supAuto"><p class="soft">No pude calzar tu foto con la imagen oficial, así que no revisé la superficie sola. Mírala tú con los filtros.</p>${nota}</div>`;
    if (!sa.concluyente) {
      const por = sa.reflejo >= 0.06 ? 'hay reflejos fuertes en la foto' : sa.demasiados ? 'la carta tiene holo o textura que la foto cambia mucho' : 'la foto no se parece lo suficiente a la imagen oficial (luz, holo o desenfoque)';
      return `<div class="supAuto"><p><b>No puedo concluir con esta foto:</b> ${por}. Sácala con luz pareja, sin reflejos, y vuelve a intentarlo.</p>${nota}</div>`;
    }
    if (!sa.defectos.length) return `<div class="supAuto ok"><p><b>No vi rayones ni manchas</b> comparando con la imagen oficial.</p>${nota}</div>`;
    const dondeVer = d => d.nivel === 'visible' ? 'se ve a simple vista' : d.tipo === 'rayón' ? 'sutil: se ve mejor en “Relieve”' : d.claro ? 'sutil: se ve mejor en “Negativo”' : 'sutil: se ve mejor en “Relieve”';
    return `<div class="supAuto mal"><p><b>Vi ${sa.defectos.length === 1 ? '1 detalle' : sa.defectos.length + ' detalles'}</b> que la imagen oficial no tiene (marcados en la carta):</p>
      <p class="tiny">Ojo: con una foto a veces confundo letras chicas, la trama de impresión o un brillo con un detalle. Por eso, sin confirmar, solo le quito el 10. Míralo tú con la linterna del teléfono de lado: si lo ves, márcalo abajo en tu revisión y ahí sí baja la nota.</p>
      <ol class="supLista">${sa.defectos.map(d => `<li class="${d.nivel}"><b>${d.tipo === 'rayón' ? 'Rayón' : d.tipo === 'mancha' ? 'Mancha o marca oscura' : 'Marca clara o rozadura'}</b> de ~${String(d.mm).replace('.', ',')} mm · ${dondeVer(d)}</li>`).join('')}</ol>${nota}</div>`;
  }
  function topeAuto(c) {
    // v51: cada tope va a SU parte (esquinas o superficie), para que la nota final y las subnotas cuadren
    const a = c.autoeval || {}, esq = Object.values(a.esq || {}), raz = [], partes = {};
    const pon = (k, psa, bgs, por) => { const t = partes[k]; if (!t || psa < t.psa) partes[k] = { psa, bgs: Math.min(bgs, t ? t.bgs : 10), por }; raz.push(por); };
    const claro = esq.filter(v => v === 2).length, algo = esq.filter(v => v === 1).length;
    if (claro >= 2) pon('esquinas', 7, 7.5, `marcaste blanco claro en ${claro} esquinas`);
    else if (claro === 1) pon('esquinas', 8, 8, 'marcaste blanco claro en una esquina');
    else if (algo >= 3) pon('esquinas', 8, 8.5, `marcaste algo de blanco en ${algo} esquinas`);
    else if (algo) pon('esquinas', 9, 9, `marcaste algo de blanco en ${algo === 1 ? 'una esquina' : algo + ' esquinas'}`);
    // lo que vio la revisión automática de la superficie (comparada con la imagen oficial)
    const sa = c.supAuto;
    if (sa && sa.concluyente && sa.defectos.length && a.sup == null) {
      const vis = sa.defectos.filter(d => d.nivel === 'visible').length, sut = sa.defectos.length - vis;
      // v50 (comparativo con 12 cartas de verdad conocida): la revisión automática marcó detalles en 8 cartas
      // de superficie LIMPIA. Como la foto sola no distingue un rayón real de letras chicas mal calzadas, lo
      // que ve sin confirmar deja la superficie en 9 (no 10) y pide revisarlo con la linterna; si Diego marca
      // el rayón o la mancha, ahí baja más.
      pon('superficie', 9, 9, `la revisión automática vio ${[vis ? `${vis} ${vis === 1 ? 'posible detalle' : 'posibles detalles'}` : '', sut ? `${sut} ${sut === 1 ? 'detalle sutil' : 'detalles sutiles'}` : ''].filter(Boolean).join(' y ')}: confírmalo con la linterna`);
    }
    const s = a.sup;
    if (s === 1) pon('superficie', 9, 9, 'marcaste rozaduras leves en la superficie');
    if (s === 2) pon('superficie', 8, 8, 'marcaste arañazos visibles');
    if (s === 3) pon('superficie', 6, 7, 'marcaste arañazos claros');
    if (!raz.length) return null;
    const vs = Object.values(partes);
    return { psa: Math.min(...vs.map(t => t.psa)), bgs: Math.min(...vs.map(t => t.bgs)), razones: raz, partes };
  }
  // superficie confirmada limpia: la revisión automática la comparó entera sin ver nada, o Diego marcó "Impecable"
  const supLimpiaDe = c => { const a = c.autoeval || {}; return a.sup === 0 || !!(a.sup == null && c.supAuto && c.supAuto.concluyente && !c.supAuto.defectos.length); };
  function cajaAutoeval(c) {
    const a = c.autoeval || {}, lados = ['front', 'back'].filter(s => baseMem[c.id + ':' + s]);
    if (!lados.length) return '';
    const t = topeAuto(c);
    const esq = lados.map(s => `<p class="soft" style="margin:10px 0 4px">${s === 'front' ? 'Frente' : 'Dorso'}</p><div class="aeEsq">${[0, 1, 2, 3].map(i => {
      const k = s + ':' + i, v = a.esq && a.esq[k];
      return `<div class="aeCelda"><canvas data-esq="${k}" width="180" height="180"></canvas><small>${ESQ_NOM[i]}</small>
        <div class="aeOps">${ESQ_OP.map((o, j) => `<button class="${v === j ? 'on' : ''}" data-ae="esq" data-k="${k}" data-v="${j}">${o}</button>`).join('')}</div></div>`;
    }).join('')}</div>`).join('');
    return `<div class="box" id="autoBox">
      <h3>Revísala tú (como un gradeador)</h3>
      <p class="tiny">La foto no ve un blanqueado mínimo ni un rayón fino. Mira cada esquina ampliada y la superficie con los filtros, y marca lo que ves: lo que marques pone un tope a la nota.</p>
      <h4 style="margin:10px 0 0">Esquinas</h4>${esq}
      <h4 style="margin:16px 0 6px">Superficie</h4>
      ${htmlSupAuto(c)}
      <div class="aeVistas">${['Normal', 'Negativo', 'Relieve'].map((n, i) => `<button class="${i ? 'light' : ''}" data-vista="${i}">${n}</button>`).join('')}</div>
      <canvas id="aeSup" width="${W}" height="${H}" style="width:100%;max-width:340px;display:block;margin:8px auto;border-radius:12px"></canvas>
      <p class="tiny">“Relieve” resalta rayones y abolladuras; “Negativo” hace saltar las marcas claras. Lo mejor: mira la carta real con la linterna del teléfono de lado, moviéndola despacio.</p>
      <div class="aeOps aeSupOps">${SUP_OP.map((o, j) => `<button class="${a.sup === j ? 'on' : ''}" data-ae="sup" data-v="${j}">${o}</button>`).join('')}</div>
      <div class="topes" style="margin-top:12px">${t ? `<div><span>Hasta esta nota</span><b>PSA ${t.psa}</b></div><div><span>Beckett</span><b>${String(t.bgs).replace('.', ',')}</b></div>` : '<div><span>Con lo que marcaste</span><b>sin tope</b></div>'}</div>
      ${t ? `<p class="tiny">Por lo que marcaste: ${esc(t.razones.join('; '))}.</p>` : ''}
    </div>`;
  }
  function wireAutoeval(c) {
    const box = $('autoBox'); if (!box) return;
    box.querySelectorAll('canvas[data-esq]').forEach(cv3 => {
      const [s, i] = cv3.dataset.esq.split(':'), base = baseMem[c.id + ':' + s];
      if (!base) return;
      const S = 64, x0 = +i === 1 || +i === 2 ? W - S : 0, y0 = +i >= 2 ? H - S : 0;
      const tmp = document.createElement('canvas'); tmp.width = S; tmp.height = S;
      const id = tmp.getContext('2d').createImageData(S, S);
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const o = ((y0 + y) * W + x0 + x) * 4, p = (y * S + x) * 4; id.data[p] = base[o]; id.data[p + 1] = base[o + 1]; id.data[p + 2] = base[o + 2]; id.data[p + 3] = 255; }
      tmp.getContext('2d').putImageData(id, 0, 0);
      const g = cv3.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(tmp, 0, 0, 180, 180);
    });
    const sup = $('aeSup'), baseF = baseMem[c.id + ':front'] || baseMem[c.id + ':back'];
    const vista = m => {
      if (!sup || !baseF) return;
      const im = new ImageData(W, H), d = im.data;
      const L = i => (baseF[i] * 0.3 + baseF[i + 1] * 0.59 + baseF[i + 2] * 0.11);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const o = (y * W + x) * 4;
        if (m === 0) { d[o] = baseF[o]; d[o + 1] = baseF[o + 1]; d[o + 2] = baseF[o + 2]; }
        else if (m === 1) { d[o] = 255 - baseF[o]; d[o + 1] = 255 - baseF[o + 1]; d[o + 2] = 255 - baseF[o + 2]; }
        else { const a = x > 0 && y > 0 ? L(o - (W + 1) * 4) : L(o), b = x < W - 1 && y < H - 1 ? L(o + (W + 1) * 4) : L(o), v = Math.max(0, Math.min(255, 128 + (b - a) * 3)); d[o] = d[o + 1] = d[o + 2] = v; }
        d[o + 3] = 255;
      }
      sup.getContext('2d').putImageData(im, 0, 0);
      const sa = c.supAuto;
      if (sa && sa.concluyente && baseF === baseMem[c.id + ':front']) {
        const g = sup.getContext('2d');
        sa.defectos.forEach((dd, i) => {
          const x = dd.x * W, y = dd.y * H, r = Math.max(14, Math.max(dd.w * W, dd.h * H) / 2 + 8);
          g.lineWidth = 4; g.strokeStyle = dd.nivel === 'visible' ? '#e53935' : '#fb8c00';
          g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
          g.fillStyle = g.strokeStyle; g.beginPath(); g.arc(x + r * 0.75, y - r * 0.75, 13, 0, 7); g.fill();
          g.fillStyle = '#fff'; g.font = 'bold 18px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(i + 1), x + r * 0.75, y - r * 0.75 + 1);
        });
      }
      box.querySelectorAll('[data-vista]').forEach(b => b.className = +b.dataset.vista === m ? '' : 'light');
    };
    vista(0);
    box.onclick = e => {
      const vb = e.target.closest('[data-vista]'); if (vb) { vista(+vb.dataset.vista); return; }
      const b = e.target.closest('[data-ae]'); if (!b) return;
      c.autoeval = c.autoeval || {};
      if (b.dataset.ae === 'esq') { c.autoeval.esq = c.autoeval.esq || {}; const v = +b.dataset.v; if (c.autoeval.esq[b.dataset.k] === v) delete c.autoeval.esq[b.dataset.k]; else c.autoeval.esq[b.dataset.k] = v; }
      else { const v = +b.dataset.v; c.autoeval.sup = c.autoeval.sup === v ? undefined : v; }
      save();
      const y = window.scrollY; renderResult(); window.scrollTo(0, y);
    };
  }

  // ----- Informe: copiar el texto o guardarlo como PDF (imprimir) -----
  function textoInforme(c, np, sidesUsar) {
    const f = sidesUsar.front, d = sidesUsar.back, r1 = x => `${x.toFixed(1)}/${(100 - x).toFixed(1)}`;
    const mm = (s, k) => { const fr = s.frame; return k === 'lr' ? `${(fr.iL * 0.63).toFixed(2)} mm / ${(fr.iR * 0.63).toFixed(2)} mm` : `${(fr.iT * 0.88).toFixed(2)} mm / ${(fr.iB * 0.88).toFixed(2)} mm`; };
    const rq = (s, k) => { const fr = s.frame, a = k === 'lr' ? fr.iL : fr.iT, b = k === 'lr' ? fr.iR : fr.iB; return r1(a / (a + b) * 100); };
    const nom = c.ident ? `${c.ident.name} · ${c.ident.setName} #${c.ident.number}` : (c.nombre || 'Carta');
    const L = [`Informe de pre-gradeo · ${nom}`, `Fecha: ${c.fecha}`, ''];
    if (f.incoherente) L.push('Frente: centrado sin medir (foto no segura).');
    else { const ex = explicarCentrado(f.frame, false); L.push(`Frente (izq/der, arriba/abajo): izq-der ${rq(f, 'lr')} (${mm(f, 'lr')}) · arriba-abajo ${rq(f, 'tb')} (${mm(f, 'tb')})${f.manual ? ' · ajustado a mano' : ''}`, `  Tope por centrado: PSA ${ex.psaMax} · Beckett ${ex.bgsTope} · TAG ${ex.tag.nota} (~${ex.tag.score}/1000) · CGC ${ex.cgc.nota}`); }
    if (d) { const ex = explicarCentrado(d.frame, true); L.push(`Dorso: izq-der ${rq(d, 'lr')} (${mm(d, 'lr')}) · arriba-abajo ${rq(d, 'tb')} (${mm(d, 'tb')})${d.manual ? ' · ajustado a mano' : ''}`, `  Tope por centrado: PSA ${ex.psaMax} · Beckett ${ex.bgsTope} · TAG ${ex.tag.nota} · CGC ${ex.cgc.nota}`); }
    else L.push(c.sides.back ? 'Dorso: centrado sin medir (repetir foto).' : 'Dorso: sin foto.');
    const t = topeAuto(c), a = c.autoeval || {};
    if (a.esq && Object.keys(a.esq).length) L.push('Esquinas (revisión propia): ' + Object.entries(a.esq).map(([k, v]) => `${k.startsWith('front') ? 'frente' : 'dorso'} ${ESQ_NOM[+k.split(':')[1]].toLowerCase()}: ${ESQ_OP[v].toLowerCase()}`).join(', '));
    if (a.sup != null) L.push('Superficie (revisión propia): ' + SUP_OP[a.sup].toLowerCase());
    if (t) L.push(`Tope por la revisión propia: PSA ${t.psa} · Beckett ${t.bgs}`);
    if (np) L.push('', `Nota más probable: PSA ${np.psa} · Beckett ${np.bgsEtiqueta}`);
    if (np && np.desglose) { L.push('Desglose (PSA pone la nota de la peor parte):'); np.desglose.forEach(d => L.push(`  ${d.parte}: PSA ${d.psa} · Beckett ${String(d.bgs).replace('.', ',')} — ${d.por}`)); }
    L.push('', 'Estimación desde fotos; criterios no oficiales.');
    return L.join('\n');
  }

  // ----- Listas -----

  function itemHtml(c, conBorrar) {
    completarImagen(c);
    const img = miniCarta(c, true);
    let right = '<span class="chip info">Sin terminar</span>', sub = c.fecha;
    if (c.sides.front) {
      const S = limpiarDorso(c.sides);
      const ap = conTechoPSA(approxScore(S), S.back ? gradePSA(S) : null);
      const rec = recomendacion(gradePSA(S), gradeBGS(S), gradeCGC(S));
      // v51: EXACTAMENTE la misma nota que en el resultado (mismas fotos combinadas, mismos topes por parte)
      const revL = revisiones(c), SL = limpiarDorso(revL.combinado ? revL.sides : c.sides), tL = topeAuto(c);
      const npL = !(c.sides.front.incoherente && !revL.combinado) ? notaPrecisa(SL, tL ? tL.partes : {}, supLimpiaDe(c)) : null;
      const psaL = npL ? npL.psa : null, notaL = tL ? Math.min(ap.nota, tL.psa + 0.4) : ap.nota;
      right = npL ? `<div class="score" style="color:${toneColor(tone(psaL))}">PSA ${psaL}</div>` : `<div class="score" style="color:${toneColor(tone(notaL))}">${notaL.toFixed(1)}</div>`;
      sub = rec.titulo;
      // igual que en el resultado: frente a ±1 punto de 55/45 es "en el límite"
      const cf = Math.max(c.sides.front.res.lr, c.sides.front.res.tb);
      if (S.back && (rec.estado === 'enviar' || rec.estado === 'dudosa') && cf > 54 && cf <= 56) sub = 'En el límite del 10 en PSA';
      // la misma opinión estricta que en el resultado (centrado sin medir → sin opinión)
      const mk = ['front', 'back'].flatMap(kk => (c.sides[kk] && c.sides[kk].marks) || []).filter(x => !/Centrado|Aviso/.test(x.tipo || ''));
      const op = S.back && !c.sides.front.incoherente ? opinionSincera(S, mk.filter(x => x.sev === 'bad').length, mk.filter(x => x.sev !== 'bad').length) : null;
      if (c.sides.front.incoherente) sub = 'Centrado sin medir';
      else if (op && npL && npL.psa < 10 && op.psa10) sub = `❌ ${npL.psa >= 9 ? 'No la mandaría buscando el 10' : 'No la mandaría'}`;
      else if (op) sub = `${op.decision === 'si' ? '✅' : '❌'} ${op.titulo} · ${op.puntaje}/10`;
    }
    const del = conBorrar ? `<button class="ghost star" data-col="${c.id}" aria-label="${c.col ? 'Quitar de mi colección' : 'Añadir a mi colección'}">${c.col ? '⭐' : '☆'}</button><button class="ghost" data-del="${c.id}" aria-label="Borrar">🗑</button>` : '';
    const setTxt = c.ident ? `<span class="tiny">${esc(c.ident.setName)} · #${esc(c.ident.number)}</span>` : '';
    return `<div class="item" data-id="${c.id}">${img}<div class="t"><strong>${!conBorrar && c.col ? '⭐ ' : ''}${esc(c.ident ? c.ident.name : c.nombre)}</strong>${setTxt}<span class="soft">${esc(sub)}</span></div>${right}${del}</div>`;
  }

  // ----- Pasarela de la portada: de TODAS tus cartas, las que por centrado pueden ser PSA 10 y/o Beckett 10 -----
  // Cada carta (misma carta reconocida = una sola, con su mejor foto) lleva su ficha: nombre, colección,
  // número, centrado de frente y dorso, y el tope por centrado en PSA, Beckett, CGC y TAG. Los colores
  // distinguen la casa: rojo PSA 10, dorado Beckett 10, negro Black Label. Rota sola cada pocos segundos.
  // Margen de la foto: ±1 punto, así que se pide 1 punto de holgura (PSA 54/46 en vez de 55/45; Beckett 51/49).
  function fichaCarta(c) {
    const f = c.sides.front;
    if (!f || !f.res || f.incoherente) return null;
    const S = limpiarDorso(c.sides), b = S.back && S.back.res && !S.back.incoherente ? S.back : null;
    const cf = Math.max(f.res.lr, f.res.tb), cb = b ? Math.max(b.res.lr, b.res.tb) : null;
    const xf = f.frame ? explicarCentrado(f.frame) : null, xb = b && b.frame ? explicarCentrado(b.frame, true) : null;
    const doble = f.res.lr > 52.5 && f.res.tb > 52.5;
    const t = topeAuto(c);
    const mk = ['front', 'back'].flatMap(k => (c.sides[k] && c.sides[k].marks) || []).filter(x => !/Centrado|Aviso/.test(x.tipo || ''));
    const malos = mk.filter(x => x.sev === 'bad').length, leves = mk.length - malos;
    const subs = ['front', 'back'].map(k => S[k] && S[k].res && S[k].res.sub).filter(Boolean);
    const todo10 = subs.length === 2 && subs.every(x => ['esquinas', 'bordes', 'superficie'].every(k => x[k] == null || x[k] >= 10));
    const psa = cf <= 54 && (cb == null || cb <= 74) && !doble && !(t && t.psa < 10);
    const psaRaya = !psa && cf <= 56 && (cb == null || cb <= 76) && !(t && t.psa < 10);
    const bgs = cf <= 51 && (cb == null || cb <= 55) && !(t && t.bgs < 10);
    const bl = bgs && cb != null && !malos && !leves && todo10 && !t;
    const r1 = x => { const v = Math.round(x * 10) / 10; return `${v.toFixed(1).replace('.', ',')}/${(100 - v).toFixed(1).replace('.', ',')}`; };
    return { c, cf, cb, psa, psaRaya, bgs, bl, doble, malos, leves, faltaDorso: cb == null, xf, xb, r1,
      bgsTope: xf ? (xb && parseFloat(xb.bgsTope) < parseFloat(xf.bgsTope) ? xb.bgsTope : xf.bgsTope) : null,
      psaTope: Math.min(xf ? xf.psaMax : 10, xb ? xb.psaMax : 10, t ? t.psa : 10),
      cgc: xf ? Math.min(xf.cgc.nota, xb ? xb.cgc.nota : 10) : null, tag: xf ? Math.min(xf.tag.score, xb ? xb.tag.score : 1000) : null };
  }
  let pasaTimer = null, pasaPausa = 0;
  function renderPasarela() {
    const box = $('pasarelaBox'); if (!box) return;
    if (pasaTimer) { clearInterval(pasaTimer); pasaTimer = null; }
    // misma carta reconocida varias veces: vale su mejor foto
    const por = new Map();
    for (const c of cards) {
      const fi = fichaCarta(c); if (!fi) continue;
      const k = c.ident && c.ident.id ? c.ident.id : c.id, o = por.get(k);
      if (!o || fi.cf < o.cf) por.set(k, fi);
    }
    const todas = [...por.values()];
    if (!todas.length) { box.hidden = true; return; }
    const peso = x => (x.bl ? 0 : x.bgs ? 1 : x.psa ? 2 : x.psaRaya ? 3 : 4) * 100 + x.cf;
    let lista = todas.filter(x => x.psa || x.bgs || x.psaRaya).sort((a, b) => peso(a) - peso(b));
    const hay = lista.length > 0;
    if (!hay) lista = todas.sort((a, b) => a.cf - b.cf).slice(0, 3);
    const nP = todas.filter(x => x.psa).length, nB = todas.filter(x => x.bgs).length;
    $('pasaTitulo').textContent = hay ? 'Tus candidatas al 10 ✨' : 'Las que están más cerca del 10';
    $('pasaPie').textContent = hay
      ? `Por centrado: ${nP} ${nP === 1 ? 'puede' : 'pueden'} ser PSA 10 y ${nB} Beckett 10, de ${todas.length} ${todas.length === 1 ? 'carta medida' : 'cartas medidas'}. Esquinas, bordes y superficie todavía pueden bajarla: revísalas en cada carta.`
      : `Ninguna de tus ${todas.length} cartas medidas llega al 10 por centrado (PSA pide 55/45 en el frente; Beckett, 50/50). Estas son las más cercanas.`;
    const chips = x => [x.psa ? '<span class="cz psa">PSA 10</span>' : x.psaRaya ? '<span class="cz psa raya">PSA 10 en la raya</span>' : '',
      x.bgs ? '<span class="cz bgs">Beckett 10</span>' : '', x.bl ? '<span class="cz bl">Black Label</span>' : '',
      !x.psa && !x.bgs && !x.psaRaya ? `<span class="cz gris">PSA ${x.psaTope} máx.</span>` : ''].join('');
    const clase = x => x.bl ? 'bl' : x.psa && x.bgs ? 'ambas' : x.bgs ? 'bgs' : x.psa || x.psaRaya ? 'psa' : 'gris';
    $('pasarela').innerHTML = lista.map(x => {
      const c = x.c, id = c.ident;
      const avisos = [x.faltaDorso ? 'falta medir el dorso' : '', x.doble ? 'corrida en diagonal' : '', x.malos ? `${x.malos} detalle${x.malos > 1 ? 's' : ''} marcado${x.malos > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
      return `<div class="pslide ${clase(x)}" data-id="${c.id}">${miniCarta(c, true)}<div class="pinfo">
        <strong>${esc(id ? id.name : c.nombre || 'Carta sin identificar')}</strong>
        <span class="tiny">${id ? `${esc(id.setName)} · #${esc(id.number)}${id.printedTotal ? '/' + esc(id.printedTotal) : ''}${id.rarity ? ' · ' + esc(id.rarity) : ''}` : 'Sin identificar'}</span>
        <div class="czs">${chips(x)}</div>
        <span class="tiny">Frente ${x.r1(x.cf)}${x.cb != null ? ` · Dorso ${x.r1(x.cb)}` : ''}</span>
        <span class="tiny">Tope por centrado: PSA ${x.psaTope} · Beckett ${String(x.bgsTope || '—').replace('.', ',')}${x.cgc ? ` · CGC ${x.cgc}` : ''}${x.tag ? ` · TAG ${x.tag}` : ''}</span>
        ${avisos ? `<span class="tiny aviso">⚠️ ${esc(avisos)}</span>` : ''}</div></div>`;
    }).join('');
    $('pasaPuntos').innerHTML = lista.length > 1 ? lista.map((_, i) => `<i class="${i ? '' : 'on'}"></i>`).join('') : '';
    box.hidden = false;
    const cont = $('pasarela');
    cont.querySelectorAll('.pslide').forEach(el => el.onclick = () => openCard(el.dataset.id));
    const marcar = () => { const i = Math.round(cont.scrollLeft / Math.max(1, cont.clientWidth)); $('pasaPuntos').querySelectorAll('i').forEach((p, j) => p.classList.toggle('on', j === i)); };
    cont.onscroll = marcar;
    cont.ontouchstart = cont.onmousedown = () => { pasaPausa = Date.now() + 8000; };
    if (lista.length > 1) pasaTimer = setInterval(() => {
      if (view !== 'inicio' || document.hidden || Date.now() < pasaPausa) return;
      const i = Math.round(cont.scrollLeft / Math.max(1, cont.clientWidth)), n = (i + 1) % lista.length;
      cont.scrollTo({ left: n * cont.clientWidth, behavior: 'smooth' });
    }, 4500);
  }

  function renderRecientes() {
    renderPasarela();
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
    $('list').innerHTML = [...lista].reverse().map(c => itemHtml(c, !selModo)).join('');
    pintarSel();
    $('list').querySelectorAll('.item').forEach(el => {
      // mantener el dedo apretado sobre una carta (~½ s) también entra al modo "borrar varias", con esa marcada
      let tm = null;
      el.onpointerdown = () => { clearTimeout(tm); tm = setTimeout(() => { if (selModo) return; selModo = true; elegidas.clear(); elegidas.add(el.dataset.id); largo = true; renderList(); if (navigator.vibrate) navigator.vibrate(20); }, 550); };
      el.onpointerup = el.onpointerleave = el.onpointercancel = () => clearTimeout(tm);
      el.oncontextmenu = e => { if (selModo) e.preventDefault(); };
    });
    $('list').querySelectorAll('.item').forEach(el => el.onclick = e => {
      if (largo) { largo = false; return; }
      // modo "borrar varias": cada toque marca o desmarca la carta
      if (selModo) { const id = el.dataset.id; if (elegidas.has(id)) elegidas.delete(id); else elegidas.add(id); pintarSel(); return; }
      const del = e.target.closest('[data-del]');
      if (del) { e.stopPropagation(); deleteCard(del.dataset.del); return; }
      const st = e.target.closest('[data-col]');
      if (st) { e.stopPropagation(); toggleCol(st.dataset.col); renderList(); renderRecientes(); return; }
      openCard(el.dataset.id);
    });
  }
  // ----- Borrar varias cartas de una vez: toca "Borrar varias", toca las cartas y "Borrar" -----
  let selModo = false, largo = false; const elegidas = new Set();
  function pintarSel() {
    $('selBar').hidden = !selModo; $('selModo').hidden = selModo || !cards.length;
    $('selN').textContent = `${elegidas.size} ${elegidas.size === 1 ? 'elegida' : 'elegidas'}`;
    $('selBorrar').disabled = !elegidas.size;
    $('selBorrar').textContent = elegidas.size ? `Borrar ${elegidas.size}` : 'Borrar';
    $('list').querySelectorAll('.item').forEach(el => { el.classList.toggle('sel', selModo && elegidas.has(el.dataset.id)); el.classList.toggle('selModo', selModo); });
  }
  $('selModo').onclick = () => { selModo = true; elegidas.clear(); renderList(); };
  $('selCancelar').onclick = () => { selModo = false; elegidas.clear(); renderList(); };
  $('selTodas').onclick = () => {
    const vis = [...$('list').querySelectorAll('.item')].map(el => el.dataset.id);
    if (vis.every(id => elegidas.has(id))) vis.forEach(id => elegidas.delete(id)); else vis.forEach(id => elegidas.add(id));
    pintarSel();
  };
  $('selBorrar').onclick = () => {
    const n = elegidas.size; if (!n || !confirm(`¿Borrar ${n} ${n === 1 ? 'carta' : 'cartas'} del historial? No se puede deshacer.`)) return;
    cards = cards.filter(x => !elegidas.has(x.id));
    for (const id of elegidas) { delete baseMem[id + ':front']; delete baseMem[id + ':back']; if (curId === id) curId = null; }
    elegidas.clear(); selModo = false; save(); renderList(); renderRecientes(); toast(`Listo: borré ${n} ${n === 1 ? 'carta' : 'cartas'}`);
  };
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
  $('atras').onclick = () => { const c0 = cur(); if (step === 1) { if (c0 && (c0.sides.front || c0.sides.back)) goStep(volverA || 2); else go('inicio'); } else if (step === 3) goStep(2); else go('inicio'); };
  $('capture').onclick = () => captureFrame(false);
  $('detect').onclick = () => { if (fz.width) { autoDetect(null, false); } };
  $('girar').onclick = () => {
    if (pts.length !== 4 || !fz.width) return;
    pts = [pts[2], pts[3], pts[0], pts[1]];          // 180°: la carta estaba de cabeza
    processSide(); showReview();
  };
  $('retake').onclick = () => {
    const c = cur();
    if (c) { c.sides[side] = null; delete baseMem[c.id + ':' + side]; save(); }
    fz.width = 0;
    openSide(side);
  };
  // solo en desarrollo (servido en local): acceso para el banco de pruebas
  if (/^(127\.0\.0\.1|localhost)$/.test(location.hostname)) window.__dbgApp = { identEstado, fotoFrente, leerNombre: (...a) => leerNombre(...a), leerNumero: (...a) => leerNumero(...a), goStep: n => goStep(n), startScan: () => startScan(), get pts() { return pts; }, get fz() { return fz; }, get cur() { return cur(); }, refOf: c => refOf(c),
    // banco de pruebas: el camino completo de una foto (encontrar la carta + medir el centrado), sin carta elegida
    medir: (data, w, h, s = 'front', refIm = null) => {
      // refIm: imagen "oficial" de la carta (como si Diego la hubiera elegido en el paso 1)
      const c = { sides: {} };
      if (refIm) { c.ident = { id: '__banco' }; refMem.__banco = refDesdeImagen(refIm); }
      const q = detectCardQuad(data, w, h, true), ref = s === 'front' ? (refIm ? refMem.__banco : null) : { sig: BACK_SIG };
      const el = bestCardQuad(data, w, h, q, ref && ref.sig);
      let p = el.pts; if (!p) return null;
      if (ref) { const m = matchReference(data, w, h, p, ref.sig, q ? q.bg : [30, 30, 30]); if (m && m.sim > 0.3) p = m.pts; }
      p = cartaExacta(s, data, w, h, p, ref);
      const base = new Uint8ClampedArray(warpImage(data, w, h, p));
      const auto = autoFrame(c, s, data, w, h, p, base);
      delete refMem.__banco;
      return { quad0: p, pts: auto && auto.pts || p, auto, how: el.how };
    },
    // banco de luz: el camino REAL de la app (recorte → procesar: centrado + esquinas + bordes) con una foto
    procesarFoto: (data, w, h, s = 'front', refIm = null) => {
      const c = { id: '__luz', sides: {} };
      if (refIm) { c.ident = { id: '__luz' }; refMem.__luz = refDesdeImagen(refIm); }
      try {
        const q = detectCardQuad(data, w, h, true), ref = s === 'front' ? (refIm ? refMem.__luz : null) : { sig: BACK_SIG };
        const el = bestCardQuad(data, w, h, q, ref && ref.sig);
        let p = el.pts; if (!p) return null;
        if (ref) { const m = matchReference(data, w, h, p, ref.sig, q ? q.bg : [30, 30, 30]); if (m && m.sim > 0.3) p = m.pts; }
        p = cartaExacta(s, data, w, h, p, ref);
        const fin = procesar(c, s, data, w, h, p, q ? q.bg : null);
        return { pts: fin, how: el.how, lado: c.sides[s] };
      } finally { delete refMem.__luz; delete baseMem['__luz:' + s]; }
    },
    // banco de reconocimiento: el camino completo de "¿qué carta es?" con una foto
    reconocerFoto: async (data, w, h) => {
      const q = detectCardQuad(data, w, h, true), el = bestCardQuad(data, w, h, q, null);
      if (!el.pts) return { st: 'sin carta' };
      const c = { id: '__rec' + Math.random().toString(36).slice(2), sides: {} };
      fotoFrente[c.id] = { data, w, h, pts: el.pts, pts0: el.pts, mesa: q ? q.bg : null, giro: false };
      window.__ultimoCalco = null;
      try { await reconocer1(c); if ((identEstado[c.id] || {}).st !== 'ok') await reconocer1(c); } finally { delete fotoFrente[c.id]; }   // como la app: un reintento
      const e = identEstado[c.id] || {}; delete identEstado[c.id];
      return { calco: window.__ultimoCalco, st: e.st, ident: c.ident || null, top: (e.top || []).slice(0, 4).map(x => x.ident && x.ident.id + ' ' + (x.sim != null ? x.sim.toFixed(2) : '')), numLeido: e.numLeido };
    },
    // banco de superficie: encontrar la carta, enderezarla y compararla con la oficial
    superficie: (data, w, h, refIm) => {
      const q = detectCardQuad(data, w, h, true), el = bestCardQuad(data, w, h, q, null);
      if (!el.pts) return null;
      const ref = refDesdeImagen(refIm), base = new Uint8ClampedArray(warpImage(data, w, h, el.pts));
      return superficieAuto(base, ref.base);
    },
    // banco de cartas ya gradeadas: el camino completo (encontrar, enderezar, medir, analizar) y la nota
    evaluar: (data, w, h) => {
      const q = detectCardQuad(data, w, h, true), el = bestCardQuad(data, w, h, q, null);
      if (!el.pts) return null;
      const c = { id: '__eval', sides: {} }, mesa = q ? q.bg : null;
      const fin = procesar(c, 'front', data, w, h, el.pts, mesa);
      delete baseMem['__eval:front'];
      const sd = c.sides.front, ap = approxScore({ front: sd });
      return { nota: ap && ap.nota, partes: ap && ap.partes, lr: sd.res.lr, tb: sd.res.tb, metodo: sd.metodo, incoherente: sd.incoherente,
        marcas: (sd.marks || []).filter(m => !/Centrado|Aviso/.test(m.tipo)).map(m => m.tipo + ': ' + (m.detalle || '')), how: el.how, pts: fin.map(p => p.map(Math.round)) };
    } };
  $('ajustarMano').onclick = () => abrirEditor();
  $('verFoto').onclick = () => { if (fz.width && pts.length === 4) { marcoVisto = null; showFrozen(); } };
  $('siguiente').onclick = () => goStep(side === 'front' ? 3 : 4);
  $('saltarDorso').onclick = () => goStep(4);
  $('otra').onclick = startScan;
  $('rehacerFrente').onclick = () => { const c = cur(); delete baseMem[c.id + ':front']; fz.width = 0; goStep(2); };
  $('rehacerDorso').onclick = () => { const c = cur(); delete baseMem[c.id + ':back']; fz.width = 0; goStep(3); };
  // Subir desde la galería. En el iPhone: la cámara en vivo se apaga al tocar el botón (libera
  // memoria y no se dispara sola al volver), la foto elegida se suelta del campo enseguida (si no,
  // elegir la misma otra vez no avisa nada) y si no se puede abrir se dice y se vuelve a la cámara.
  let eligiendoFoto = false, cargandoFoto = false;
  const reanudarCamara = () => { if ((step === 2 || step === 3) && !$('camBox').hidden && $('modoRevision').hidden && !stream) startCam(); };
  $('file').closest('#modoCaptura').querySelector('label[for="file"]').addEventListener('click', () => {
    if (cargandoFoto) return;
    eligiendoFoto = true; stopCam(); camMsg('Elige la foto de la carta 🖼️');
  });
  // si se cierra la galería sin elegir nada, vuelve la cámara
  const alVolver = () => {
    if (!eligiendoFoto) return;
    setTimeout(() => { if (eligiendoFoto && !cargandoFoto) { eligiendoFoto = false; camMsg(''); reanudarCamara(); } }, 1500);
  };
  window.addEventListener('focus', alVolver);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) alVolver(); });
  $('file').addEventListener('cancel', () => { eligiendoFoto = false; camMsg(''); reanudarCamara(); });

  function abrirImagen(fl) {
    return new Promise((ok, no) => {
      const url = URL.createObjectURL(fl), im = new Image();
      const fin = () => setTimeout(() => URL.revokeObjectURL(url), 1000);
      const t = setTimeout(() => { im.onload = im.onerror = null; fin(); no(new Error('tarda')); }, 20000);
      im.onload = () => { clearTimeout(t); fin(); im.width && im.height ? ok(im) : no(new Error('vacía')); };
      im.onerror = () => { clearTimeout(t); fin(); no(new Error('formato')); };
      im.decoding = 'async';
      im.src = url;
    }).catch(async err => {
      // segundo intento por otra vía (algunos formatos los abre mejor createImageBitmap)
      if (window.createImageBitmap) { try { return await createImageBitmap(fl, { imageOrientation: 'from-image' }); } catch (e) { } }
      throw err;
    });
  }

  const cargarFoto = async e => {
    const fl = e.target.files && e.target.files[0];
    e.target.value = '';              // soltar ya: así elegir la misma foto otra vez sí funciona
    eligiendoFoto = false;
    if (!fl) { reanudarCamara(); return; }
    if (!cur() || cargandoFoto) return;
    cargandoFoto = true;
    stopCam();
    camMsg('Abriendo tu foto… ⏳');
    toast('Abriendo tu foto… ⏳');
    try {
      const im = await abrirImagen(fl);
      const iw = im.naturalWidth || im.width, ih = im.naturalHeight || im.height;
      // las fotos del teléfono (4000 px) se achican a 2000 px: el brillo holo y el ruido fino no
      // confunden la búsqueda y alcanza de sobra para medir (la carta queda de ~1500 px de alto)
      const k = Math.min(1, 2000 / Math.max(iw, ih));
      fz.width = Math.round(iw * k); fz.height = Math.round(ih * k);
      fctx.imageSmoothingEnabled = true; fctx.imageSmoothingQuality = 'high';
      fctx.drawImage(im, 0, 0, fz.width, fz.height);
      if (im.close) im.close();
      camMsg('Buscando la carta en tu foto… 🔎');
      // dejar que se pinte el aviso antes del trabajo pesado
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
      autoDetect(null, true);
    } catch (err) {
      camMsg('');
      toast(`${NOMBRE}, no pude abrir esa foto 😕 Prueba otra vez o elige otra.`);
      reanudarCamara();
    } finally {
      cargandoFoto = false;
    }
  };

  $('file').onchange = cargarFoto;
  $('fileCam').onchange = cargarFoto;
  $('fileCam').addEventListener('cancel', () => { eligiendoFoto = false; camMsg(''); reanudarCamara(); });
  // la cámara del teléfono: el visor se apaga mientras (memoria del iPhone, y que no saque la foto solo)
  $('tomarNativa').addEventListener('click', () => { if (cargandoFoto) return; eligiendoFoto = true; stopCam(); });

  // Arranque.
  writeSliders(FRAME0);
  go('inicio');
}
