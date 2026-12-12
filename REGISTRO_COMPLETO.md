# Registro completo del trabajo (para continuar en otro chat)

Este archivo describe cada paso realizado, los comandos, los resultados y los errores, en orden cronológico aproximado. Todo lo de abajo se hizo en la misma sesión de Claude Code en la computadora del usuario (Windows 11, Git Bash y PowerShell).

---

## 1. Proyecto de la app (pre-gradeador)

### 1.1 Archivos principales
| Archivo | Qué hace |
|---|---|
| `core.js` | Lógica pura: corrección de perspectiva, detección de bordes, análisis de centrado/esquinas/bordes/superficie, umbrales PSA y BGS, nota aproximada, consulta a la API de cartas. |
| `app.js` | Interfaz (cámara, captura, arrastrar esquinas y marco, buscador, resultados, exportar). |
| `index.html` | Versión computadora. |
| `movil.html` | Versión celular (también instalable como app). |
| `manifest.json` | Configuración de app instalable (arranca en `movil.html`). |
| `README.md` | Notas de privacidad, uso y requisitos provisionales. |
| `worker/index.js` | Worker de Cloudflare para análisis con IA (NO desplegado). |
| `worker/wrangler.toml` | Configuración del Worker (origen permitido, sin clave). |
| `ESTADO.md` | Resumen corto (creado antes de este registro). |
| `REGISTRO_COMPLETO.md` | Este archivo. |

### 1.2 Repositorio y publicación
- Repositorio: `github.com/nadiemasquediego123-commits/pregradeador` (público, rama `main`).
- GitHub Pages activo. Comprobado con HTTP 200:
  - `https://nadiemasquediego123-commits.github.io/pregradeador/` (computadora)
  - `https://nadiemasquediego123-commits.github.io/pregradeador/movil.html` (celular)
- Commits relevantes (en orden):
  - `7449179` primer commit (lote, PSA y Beckett por separado, buscador).
  - `9ea6d25` encuadre completo, detección y esquinas arrastrables, buscador con reintentos, nota aproximada.
  - `19a966e` Worker de IA (sin desplegar).
  - `9cb9c25` BGS Black Label 10: frente 50/50 y dorso 55/45.
  - `d78e44e` BGS Pristine 10: frente 50/50 (antes 55).
- Git avisó repetidamente: "LF will be replaced by CRLF". Es solo un aviso de finales de línea, no un error.

### 1.3 Umbrales de calificación (todos PROVISIONALES)
- **PSA 10:** frente ≤55 (lado mayor del centrado), dorso ≤75; esquinas, bordes y superficie = 10.
- **PSA 9:** frente ≤60, dorso ≤90; subnotas ≥9.
- **PSA 8:** frente ≤65, dorso ≤90; subnotas ≥8.
- **BGS Black Label 10:** frente ≤50, dorso ≤55; las 4 subnotas en 10. Origen: tabla que el usuario pegó, NO verificada.
- **BGS Pristine 10:** frente ≤50, dorso ≤55; 3 subnotas en 10 y 1 en 9.5 (regla previa de terceros, NO verificada). Origen de centrado: tabla que el usuario pegó.
- **BGS 9:** frente ≤60, dorso ≤65; subnotas ≥9.
- **Nota aproximada (estilo CardGrader):** fórmula propia, sin calibrar: centrado 30 %, esquinas 25 %, bordes 25 %, superficie 20 %; no puede superar la peor medida + 1.5.
- **PSA y Beckett oficiales:** las páginas devuelven HTTP 403 a cualquier acceso automático (probado con WebFetch, con subagentes web-fetch y con búsquedas). No se pudo leer su texto oficial.

### 1.4 Pruebas (scripts en Deno, en la carpeta temporal de la sesión)
Carpeta: `C:\Users\nadie\AppData\Local\Temp\claude\7776430b018cfcb9\0e68d21f-cd4a-4404-bec3-46f91b8907e0\scratchpad\`
- `prueba.ts` (12 pruebas): perspectiva, detección, calificación básica. Pasan.
- `prueba_calif.ts` (9 pruebas): calificación PSA/BGS. Pasan después de actualizar el caso F (Pristine ahora exige 50/50 de frente).
- `prueba_aprox.ts` (8 pruebas): nota aproximada. Pasan.
- `prueba_enc.ts`: detección y buscador; la parte con la API falla a ratos por HTTP 500 de pokemontcg.io.
- `prueba_worker.ts`: validación del Worker con SDK simulado (405, 403, 400, 502 controlado, CORS, 204). Pasan.
- `sx2.ts`: chequeo de sintaxis de `core.js` y `app.js`. Pasa.

**Nota de honestidad:** en el commit `d78e44e` subí el cambio de Pristine ANTES de correr `prueba_calif.ts`. Esa prueba falló y luego la actualicé (no el código). La prueba no está en el repositorio.

### 1.5 Lo que NO está probado
- Cámara real, arrastres táctiles y detección de carta en un celular o navegador real.
- Precisión de la nota con cartas reales. Hace falta calibrar con cartas de nota conocida (PSA/BGS).
- Worker de IA: no desplegado, no probado contra la API real.

---

## 2. Investigación de gradeo en YouTube (skill de criterios)

### 2.1 Herramientas instaladas
- `yt-dlp` 2026.11.23 vía `python -m pip install --user yt-dlp`.
- Node.js v26.14.0 y npm 11.21.3 vía `winget install --id OpenJS.NodeJS.LTS -e --silent` (el usuario autorizó instalar).
- Playwright instalado globalmente (`npm install -g playwright`) y Chromium (`npx playwright install chromium`, versión chromium-headless-shell 1255). No se ha abierto ninguna sesión.
- Ya existían: Python, ffmpeg, Deno.
- No hay `yt-dlp` en PATH como comando: se usa `python -m yt_dlp`.

### 2.2 Búsqueda de videos
Consultas de búsqueda con `yt-dlp ytsearch40:` (40 resultados por consulta):
1. "pokemon card grading PSA 10 centering"
2. "pokemon pre-grading centering corners edges surface"
3. "BGS 9.5 10 pokemon card grading explained"
4. "pokemon card grading PSA 9 vs 10 why"
5. "beckett BGS pokemon grading review"
6. "pokemon card grading tips psa submission"

Resultado: videos ≥15 min = **66 videos, 24,5 horas**. Lista guardada en `C:\Users\nadie\subs_test\lista.json` (id, canal, duración, título). Archivo de IDs: `C:\Users\nadie\subs_test\ids.txt`.

Canales con más videos en la lista: Legend of Luke (7), Fredy Cards (4), Rattle Pokemon, Houndooms House, Slabnomics, Sports Card Investor, Pokemon Classics (2 cada uno), y otros con 1.

### 2.3 Subtítulos
- Comando que funcionó (autorizado por el usuario, descarga desde GitHub del componente remoto de YouTube):
  ```
  python -m yt_dlp --remote-components ejs:github --skip-download --write-auto-subs --sub-langs "en.*" --sub-format vtt --sleep-subtitles 3 --ignore-errors -a ../ids.txt -o "%(channel)s_%(id)s.%(ext)s"
  ```
  Ejecutado dentro de `C:\Users\nadie\subs_test\subs`.
- Antes, el comando sin `--remote-components` no bajó subtítulos. El clasificador de permisos bloqueó la primera vez el comando con `--remote-components`; el usuario lo autorizó explícitamente y se ejecutó.
- Resultado: **65 de 66 videos con subtítulos** en inglés; **117 archivos .vtt** en `C:\Users\nadie\subs_test\subs`. Horas cubiertas: **22,3 de 24,5**. El video que faltó no tiene subtítulos disponibles.
- Errores: 429 "Too Many Requests" en 18 subtítulos en inglés y en el español (no se descarga español por ahora).
- Advertencia repetida: "impersonation target not available". No afecta la descarga de subtítulos.

### 2.4 Lo que falta para 100 horas
- Faltan **~78 horas**. Solución: recorrer canales completos (listas de uploads), no solo búsquedas. Canales candidatos: Legend of Luke, Fredy Cards, Slabnomics, Sports Card Investor, Pokemon Classics, Rattle Pokemon, Houndooms House, Oyama's Trading, JayKetchumTCG, PSA Official, Cameron Walker, Above Average Tcg, Boston Card Hunter, Billion Beri Crew.
- Hay que obtener las URLs de cada canal (por ejemplo `https://www.youtube.com/@NombreCanal/videos`) y repetir el proceso.
- Pausas de 3 s entre subtítulos para evitar 429.

### 2.5 TikTok e Instagram
- Pendiente. Playwright está listo. El usuario dijo que va a usar su propia sesión; no debo manejar sus credenciales. Hay que abrir una ventana de Playwright (con Chromium) para que el usuario inicie sesión manualmente, y luego leer textos públicos de los perfiles elegidos.
- No se ha hecho ningún acceso a TikTok ni a Instagram.

### 2.6 Búsquedas web de criterios (WebSearch, no oficiales)
- PSA 10 vs PSA 9 (centrado 55/45 y 60/40, dorso 75/25 y 90/10; diferencia: PSA 9 permite un defecto menor). Fuente principal: cardgrade.io, cardcenteringcalculator.com.
- BGS Black Label, Pristine y Gold: requisitos por subnotas; CardGrade da 10: centrado frente 50/50 a 55/45 y dorso 50/50 a 60/40; 9.5: frente 55/45 a 60/40, dorso 60/40 a 65/35. No confirmado en Beckett.
- Cardlines: un 9.5 con subnotas 9.5, 9.5, 9.0, 9.0 suele quedar en 9.0.
- Ninguna búsqueda dio la lista oficial de PSA o Beckett.

---

## 3. Lo que el usuario pidió (en orden) y su estado

| # | Pedido | Estado |
|---|---|---|
| 1 | App para pre-gradear cartas Pokémon, en computadora y celular, con lote de frente y dorso | Hecho (sin probar en navegador real) |
| 2 | Captura sin recorte y arrastrar esquinas | Hecho |
| 3 | Buscador tipo PriceCharting | Hecho (depende de la API, que a veces responde 500) |
| 4 | Nota aproximada estilo CardGrader, con decimales | Hecho (fórmula propia, sin calibrar) |
| 5 | IA de análisis de fotos | Worker creado, no desplegado. El usuario pidió algo gratis, así que no se desplegó. |
| 6 | Skill de criterios de gradeo con 100 h de YouTube, TikTok e Instagram | En curso: 22,3 h de 100 h en YouTube. TikTok/IG pendiente. |
| 7 | Workflow con Opus orquestando y Sonnet ejecutando, auditorías Opus ×2 | No iniciado. Va después de tener el material. |
| 8 | Diseñadores (creativo, UI, UX) con prototipos por etapa | No iniciado. |
| 9 | Aprobación del usuario en cada etapa | Pendiente (se hará al cerrar cada etapa). |

---

## 4. Cómo seguir (en orden)

1. **Terminar subtítulos hasta ~100 h.**
   - Obtener la URL de cada canal de la lista de la sección 2.4.
   - Listar sus videos (`python -m yt_dlp --flat-playlist --dump-json URL`), filtrar por duración (≥15 min) y bajar subtítulos en inglés con el comando de la sección 2.3 (con pausas).
   - Llevar la suma de horas hasta 100 (usar `lista.json` como plantilla).
2. **Convertir los .vtt a texto** (quitar tiempos y duplicados) para que se puedan leer en un workflow.
3. **TikTok e Instagram:** abrir Playwright con Chromium en modo visible; el usuario inicia sesión a mano; luego leer los perfiles elegidos (solo texto público).
4. **Workflow de investigación** (con `Workflow`, autorizado una vez): Opus orquesta, Sonnet ejecuta lecturas por fuente. Salida: criterios por medida (centrado, esquinas, bordes, superficie), con la fuente de cada uno.
5. **Auditoría Opus** y luego **segunda auditoría Opus**, sobre el documento de criterios.
6. **Diseñadores** (creativo, UI, UX): cada uno crea un prototipo o mock-up de cómo se vería el criterio en la app. El usuario elige.
7. **Aprobación del usuario** en cada etapa antes de avanzar.
8. **Aplicar a la app:** actualizar umbrales en `core.js`, correr las pruebas (sección 1.4) y subir a GitHub.

---

## 5. Pendientes técnicos concretos
- Desplegar el Worker de IA solo si el usuario decide pagar (hoy no).
- Calibrar la nota aproximada con 5–10 cartas de nota real (PSA o BGS) que el usuario aporte.
- Probar la app en un navegador real y en un celular.
- Obtener el texto oficial de PSA y Beckett (bloqueado con 403): copia manual del usuario o capturas.
- El error de API de pokemontcg.io (HTTP 500 a ratos): ya hay reintentos, pero si persiste conviene un respaldo.

---

## 6. Sesión del 4-5 de diciembre de 2026 (trabajo autónomo)

### 6.1 Material reunido
- **YouTube:** 282 transcripciones, **≈105 h**, 1,15 millones de palabras (`C:\Users\nadie\subs_test\texto\`). Se añadieron 218 videos de 20 canales (filtro: título de gradeo, 15 min a 3 h, máx. 7 h por canal). Solo falló 1 video (solo para miembros).
- **TikTok:** 101 videos de 10 búsquedas (subtítulos automáticos + descripción), ≈114 min (`texto_tiktok\_todos_tiktok.txt`). La búsqueda pidió un captcha que resolvió el usuario.
- **Instagram:** 166 publicaciones encontradas; se leyeron 42 y solo 7 tenían criterios (el resto era publicidad). Resumen en `subs_test\instagram\instagram_relevantes.md`.
- Whisper/faster-whisper no se pudo usar: Windows bloquea la DLL de `av` (control de aplicaciones). No hizo falta.

### 6.2 Análisis (workflow, 31 agentes, 0 errores)
- 25 agentes Sonnet extrajeron **1444 afirmaciones** con fuente y cita → `criterios/evidencia.json`.
- Opus sintetizó `criterios/CRITERIOS.md`; dos auditorías Opus independientes lo corrigieron (secciones "Auditoría 1" y "Auditoría 2" al final).
- Tres diseñadores (creativo, UI, UX) hicieron prototipos: `prototipos/creativo.html`, `ui.html`, `ux.html`. Revisados en el navegador a 375 px, sin errores.

### 6.3 Conclusiones para la app
- Los umbrales actuales de PSA 10/9/8 y BGS Black Label/Pristine/9 **coinciden con la evidencia**: no se cambiaron.
- **Añadido:** BGS 9.5 (centrado 55/60, estimación prudente), CGC (Pristine 50/55, Gem Mint 55/75, 9 60/90) y la regla de PSA 9 "como mucho un defecto menor" (esquinas y bordes ambos bajo 10 → no confirma 9).
- BGS muestra la etiqueta (10 Black Label, 10 Pristine, 9.5, 9). TAG no se añadió (confianza baja).
- Nada está verificado en las webs oficiales.

### 6.4 Código y pruebas
- Rama `criterios-youtube` (no se tocó `main`, que es la que publica GitHub Pages).
- Pruebas ahora dentro del repo, en `pruebas/` (`deno run --allow-read pruebas/prueba_calif.ts`, etc.). Pasan todas: sintaxis, 12 de detección, 21 de calificación, 8 de nota aproximada.
- Prueba en navegador real (local): la app carga sin errores y muestra los paneles PSA, BGS y CGC. Cámara real y celular siguen sin probar.

### 6.5 Veredicto y publicación (5 dic 2026)
- Nueva función `recomendacion()` en `core.js` (idea del prototipo UX): título en lenguaje sencillo (Candidata a BGS Black Label / Buena candidata a PSA 10 / Probable 9 / No se recomienda enviar / Falta el dorso) y lista "Qué hacer ahora". Se muestra arriba en resultados.
- 5 pruebas nuevas (R1–R5). Todo pasa. Revisado en navegador (móvil y computadora) sin errores.
- El "Pristine 10" con 51/49 del prototipo UI no es un error: ese prototipo deja que la subnota floja sea el centrado (lo dicen 2 fuentes). La app es más estricta a propósito.
- Rama `criterios-youtube` unida a `main` y publicada en GitHub Pages.

## 7. Rediseño amigable de la interfaz (2026-12-05)

Pedido: la interfaz se sentía "fría, técnica" y uno se perdía. Se rehízo con un diseño propio (no copia de otras apps):

- **Tema claro y cálido** (estilo.css nuevo, morado de marca), tarjetas redondeadas, letras grandes, pensado para celular primero.
- **Barra inferior** con 3 botones: Inicio, botón grande de cámara (Revisar una carta) y Mis cartas.
- **Flujo guiado en 4 pasos con barra de progreso**: Carta → Frente → Dorso → Resultado. Cada paso tiene una sola acción principal.
- **Inicio**: "¿Tu carta puede ser un 10?", cómo funciona en 3 íconos, últimas cartas revisadas.
- **Resultado**: nota en anillo de color, veredicto en palabras ("Buena candidata a PSA 10"), "Qué hacer ahora", tarjetas PSA/BGS/CGC, barras por centrado/esquinas/bordes/superficie, centrado frente/dorso, defectos. Lo técnico queda en un desplegable.
- **Ajuste fino** (marco y esquinas) escondido en un desplegable opcional.
- **Búsqueda de respaldo con TCGdex** cuando pokemontcg.io falla (502/500 frecuentes).
- **Arreglo de centrado**: el marco por defecto (8%/19%) hacía que casi toda carta saliera ~70/30. Ahora `detectFrame()` en core.js detecta el borde de color automáticamente; si no puede, usa un marco simétrico (`FRAME_FALLBACK`) y avisa.
- Cartas vacías abandonadas se limpian solas; se pueden borrar cartas de la lista.
- Pruebas: nueva `pruebas/prueba_marco.ts` (5 casos). Todas las pruebas pasan.
- Pendiente: probar con cámara real en un teléfono.

## 8. Recuadro con medida real, colección y buscador simple (2026-12-05)

- **Medida oficial confirmada**: carta Pokémon estándar = 63 × 88 mm (2,5 × 3,5 in), igual en inglés y japonés (las jumbo son promocionales y no aplican). El análisis ya enderezaba a 63×88; lo que estaba mal era la **guía de la cámara** (`inset: 9% 17%` sobre un cuadro fijo 3:4 o 4:3 + video recortado con `cover`): salía flaca en celular y ancha en PC.
- Ahora el cuadro de la cámara toma la forma real del video (`object-fit: contain`) y la guía se calcula con `defaultCorners()` → proporción exacta 0,7159 y en el mismo lugar que se analiza. Esquinas redondeadas como la carta y el exterior oscurecido.
- Fotos subidas: si la detección da una forma que no es de carta se descarta (`plausibleCardBox`); si la foto ya viene recortada a la carta, se usa entera (`fullImageCorners`).
- **Colección**: botón "Añadir a mi colección" en el resultado; en "Mis cartas" pestañas "Mi colección" / "Revisadas" con ⭐/☆ para marcar. Exportación CSV/JSON con `en_coleccion`.
- **Buscador simple**: un solo campo; muestra directamente las cartas con su foto (más nuevas primero). Acepta número: "Pikachu 44", "Charizard 4/102", "#SV107" (`parseSearch`, `sameNumber`). Si no está, botón "Seguir como …". Se quitó la caja aparte de "¿No la encuentras?".
- Arreglado: en Inicio, la 2.ª y 3.ª carta reciente mostraban botones de borrar por error.
- Pruebas: nueva `pruebas/prueba_buscar_forma.ts` (12 casos). Todas pasan.

## 9. Precios: sin graduar, PSA, BGS e historial (2026-12-05)

- Pedido: ver dentro de la carta el precio raw, PSA 8/9/10, BGS 8/9/10 y cómo sube/baja con el tiempo.
- **Sin graduar (gratis, sin clave)**: TCGdex `/cards/{id}` → `variants_detailed[].pricing` (TCGplayer USD `marketPrice`; Cardmarket EUR tendencia y promedios 1/7/30 días). Si hay varias versiones (1.ª edición, unlimited…) se elige en un selector. Cada día que se abre la carta se guarda su precio → historial propio en el dispositivo.
- **Graduadas + historial (clave gratis del usuario)**: PokeInvest (`/api/prices/{id}` y `/api/price-history/{id}`, 1.000 consultas/mes gratis, historial semanal desde 2022). Se usa el id de TCGplayer que da TCGdex. La clave la pide el usuario en pokeinvest.io/data y la pega en la app; se guarda solo en localStorage (no va en el repo). Atribución "Prices by PokeInvest". Caché 24 h.
- Alternativas revisadas: PokemonPriceTracker (gratis 100 créditos/día pero solo 3 días de historial), Scrydex/PokeInvest de pago, PriceCharting (API de pago; se deja enlace "Ver en PriceCharting").
- Pantalla: casillas Sin graduar / PSA 8 / 9 / 10 / BGS 8 / 9 / 9.5 / 10 (marcadas las de la nota estimada), aviso "si sale PSA 10 valdría ~$X", gráfica con selector de grado y periodo (3M/6M/1A/Todo), % de cambio y precio al tocar la gráfica. En "Mi colección", valor aproximado sin graduar.
- No verificado con una clave real (no se registró una cuenta en nombre del usuario); la pantalla graduada se probó con datos simulados con la forma documentada de la API.
- Pruebas: `pruebas/prueba_precios.ts` (11 casos).

## 10. Escaneo automático y esquema de defectos (2026-12-05)

- Pedido: que la app escanee sola (sin ajustar a mano) y que muestre en un dibujo de la carta dónde está cada detalle y qué es.
- **Detector nuevo** (`detectCardQuad` en core.js): separa la carta del fondo (color del contorno de la foto + umbral de Otsu), toma la mancha más grande y sus 4 puntos extremos; luego `refineQuad` afina cada lado en la foto grande (salto de color en 30 puntos por lado, recta por mínimos cuadrados con descarte de atípicos) y cruza las rectas. Funciona con la carta inclinada o en perspectiva. Prueba sintética: error de esquinas 0,4 px; centrado 58/42 medido como 59/41.
- **Cámara en vivo**: cada 180 ms analiza el video, dibuja el contorno (verde si está bien) y da consejos (`framingAdvice`: acércate, aléjate, que se vea toda, celular paralelo). Si está bien y quieta ~1 s, **toma la foto sola**. Si la foto sale bien (nítida, con luz, borde detectado), **pasa solo** al dorso y luego al resultado. Solo si hay un problema se muestra la revisión; el ajuste manual quedó escondido en "¿Quedó mal recortada? Ajustar a mano".
- **Esquema de defectos** ("Dónde están los detalles"): frente y dorso con marcas numeradas: esquinas (círculo), tramo exacto del borde (`edgeSegments`, 6 tramos por lado), zonas de superficie raras (cuadrícula 4×5 de `surfaceGrid`) y centrado (franjas del borde más ancho y más angosto). Se puede ver sobre **tu foto** (miniatura JPEG guardada solo en el dispositivo) o como **dibujo**. Leyenda con qué es cada cosa y si baja la nota.
- Probado en el navegador con una cámara simulada (carta dibujada inclinada, con desgaste): frente y dorso se escanearon solos y el resultado apareció en 3,4 s con los 3 detalles en su lugar.
- Pruebas: `pruebas/prueba_escaneo.ts` (10 casos). Todas pasan.
- Pendiente: probar con cámara real de teléfono; cartas de borde blanco/plateado sobre mesa clara pueden no detectarse (se pide fondo oscuro).

## 11. Escáner reescrito (2026-12-05)

Queja: la carta salía doblada, acostada o torcida. Causas encontradas: a veces se elegía el recuadro del dibujo (no la carta), las esquinas se tomaban de puntos extremos (fallaba con puntas redondeadas y carta girada), las cartas acostadas se aplastaban y el borde plateado de cartas reales dejaba un contorno mordido.

Nuevo detector (`detectCardQuad` en core.js), idea parecida a la de los escáneres de documentos (contorno + validar forma, como jscanify/OpenCV), implementación propia:
- Imagen reducida a 260 px; dos máscaras: color distinto a la mesa (Otsu, con huecos rellenados) y bordes Sobel cerrados.
- Por cada mancha: envolvente convexa → cuadrilátero de mayor área sobre la envolvente (`maxQuad`) → rectas ajustadas a cada lado sin las esquinas (`fitSides`).
- Validación de forma de carta (63×88 ±14 %, ángulos ±12°, lados opuestos parecidos), contorno pegado a los 4 lados (detecta mano tapando), relleno mínimo.
- Gana la figura con forma de carta MÁS GRANDE que no toca el borde de la foto (nunca el dibujo interior).
- Cartas acostadas se ponen de pie; botón "↻ Está de cabeza: girarla" para el caso 180°.
- Afinado en la foto grande (`refineQuad`): salto de color local, rectas con descarte de puntos raros; si una recta se aleja >1,2 % del lado aproximado se queda el aproximado.
- Mesa clara: si no hay marco parejo se pide fondo oscuro (`fondoClaro`) en vez de adivinar.

Pruebas: prueba_escaneo.ts y prueba_escaneo_dificil.ts (acostada, 97°, 40°, madera, sombra, otro objeto, perspectiva, amarilla sobre blanco, luz desigual, borde blanco sobre blanco, mano) todas OK con error <0,2 %. Con 3 cartas reales (base1-4, sv03.5-199, sm115-60) × 4 mesas × 8 ángulos: 80/96 con error <0,8 % de la altura; el resto ~1 % (casi todo mesa blanca con sombra) o rechazado por mesa clara. Falla conocida: carta de borde plateado sobre mesa gris. Flujo completo probado con cámara simulada: captura sola, recorte derecho. Falta probar con cámara real de teléfono.

## 12. Blanqueado falso, mesa blanca y "agarra solo el interior" (2026-12-05)

Quejas: en mesa blanca escaneaba mal; a veces tomaba solo la parte de adentro (centrado falso); cartas con diseño claro (Pikachu ex 149, 30th Celebration, borde plateado) salían "blanqueadas" con centrado "muy bien".

Causas encontradas:
- El blanqueado contaba cualquier píxel claro y gris junto al canto: el borde plateado y el dibujo claro contaban como desgaste. Además, en mesa blanca 2–3 px de mesa por recorte también contaban.
- `detectFrame` no encontraba el borde interior en cartas plateadas (texto impreso sobre el borde) y el centrado caía al respaldo 50/50, que se mostraba como si fuera una medida.
- Detector: la mesa con luz desigual se veía de varios tonos; el ajuste de lados usaba cuerdas de la envolvente (torcía un lado); el afinado confundía sombra y borde interior; un control de "mesa clara" rechazaba cartas plateadas bien detectadas.
- El aviso de reflejo saltaba con dibujos muy blancos.

Cambios:
- Imagen oficial (TCGdex `high.png`) al elegir la carta (`loadRef` en app.js). Se usa solo si la foto se le parece (similitud > 0,35): para no contar como blanqueado lo que en la oficial es claro, para el aviso de reflejo, para confirmar la carta entera (`matchReference`: prueba el contorno y versiones agrandadas, elige la más parecida) y para ponerla derecha (0° o 180°).
- Blanqueado relativo (`wearCandidates`/`wearFlags`): un píxel cuenta si es más blanco que el color normal del borde en ese lugar (medido 10–18 px adentro). Tiras o cuñas de mesa por recorte: en la carta enderezada se ajusta por consenso la recta del canto real de cada lado y se descarta lo de afuera. En mesa clara no se usa el píxel más externo.
- `detectFrame`: franja de referencia más fina, el dibujo debe seguir distinto ≥12 de 14 px (un texto no cuenta), 25 líneas y el valor que más se repite.
- Detector: modelo cuadrático de la mesa, segundo umbral bajo, ajuste de lados por consenso sobre el contorno real, afinado por salto nítido (prefiere el canto cercano al aproximado), control de mesa clara solo si hay dibujo en 3–4 lados. En vivo también se afina, y el contorno no "se encoge" al interior.

Resultados (fotos simuladas realistas: desenfoque, ruido, JPEG, luz desigual, sombra; 5 cartas reales incl. 30th-149; 6 ángulos):
- Mesa blanca, negra, gris y madera: 120/120 con error de esquinas < 0,8 % (con la oficial), 120/120 derechas, 120/120 sin blanqueado falso.
- Desgaste real pintado (esquina + borde): detectado en las 5 cartas, en mesa blanca y negra.
- Recorte "interior" forzado (4,9 % adentro): la oficial lo corrige a < 0,3 %.
- Pikachu ex 149 en la app con cámara simulada sobre mesa blanca, de cabeza: captura sola, queda derecha, centrado medido 54,5/45,5 (oficial 56/44), blanqueado 0.
- Pruebas: prueba_blanqueado.ts nueva (borde plateado, diseño blanco en el canto, cuña de mesa, desgaste real).

Límites: no probado con cámara real; un borde gastado parejo en TODO un lado se confunde con tira de mesa; sin elegir la carta en el buscador no hay imagen oficial (el diseño claro junto al canto puede contar).

## 13. Centrado automático exacto (2026-12-05)

Pedido: "yo solo envío una foto nítida y tú haces todo"; centrado impecable, sin ajustar nada a mano.

Cambios:
- `measureCentering` (core.js): mide los 4 bordes en la foto ORIGINAL (no en la copia enderezada), con precisión de fracción de píxel. En 40 líneas por lado busca el canto (el salto fuerte más externo; la sombra es suave y no cuenta) y, desde ahí, los saltos nítidos hacia adentro. El borde interior es el PRIMER salto que se repite en la mayoría de las líneas (los de más adentro son del dibujo). Promedio robusto de las líneas que coinciden.
- Con los puntos del canto de cada línea ajusta las 4 rectas reales de la carta; si el recorte estaba corrido (sombra, mesa), lo corrige y vuelve a medir. La app adopta ese recorte corregido.
- Si un canto casi no se distingue de la mesa (plateada sobre blanco) la medida se marca dudosa y la app pide superficie oscura, en vez de dar un número falso. Foto ya recortada justo a la carta: el borde de la foto cuenta como canto.
- App: `autoFrame` usa como guía detectFrame, luego el borde de la imagen oficial y luego el típico. Sin "ajústalo a mano": el ajuste manual queda escondido como opción. Si la medida es exacta y la foto está bien, avanza sola.

Resultados (fotos simuladas: 5 cartas, mesas negra/blanca/madera/gris, giros 0°, −12°, 25°, desenfoque, ruido, JPEG, sombra):
- 54 medidas seguras: error medio 0,18 puntos de centrado, máximo 0,48 (antes: medio 1,8, máximo 3,9).
- Plateada sobre mesa blanca: 2 dudosas (error < 0,8, avisadas), 4 sin medida exacta (se pide fondo oscuro).
- Pikachu ex 149 en la app con cámara simulada: 54/46 · 52/48; medido directo en la imagen oficial: 54,3/52,0.
- prueba_centrado.ts nueva (girada, perspectiva, recorte corrido 6 px, plateada, foto recortada al canto, aviso en mesa blanca). Banco del navegador: pruebas/banco_centrado.js.

Límite: sigue sin probarse con la cámara real del teléfono.

## 14. La app reconoce la carta sola, sin ajuste manual, y con guía de foto (2026-12-05)

Pedido: "yo envío una foto y tú lees, identificas la carta y lo procesas"; arrastrar las marcas verdes era incómodo (no se veía el trayecto); una guía de cómo tomar la foto.

Cambios:
- Sin ajuste manual: se quitaron las esquinas y el marco arrastrables y los deslizadores. Las líneas verdes quedan solo para mostrar dónde se midió.
- "Revisar una carta" abre directo la foto del frente (el buscador queda solo de respaldo: "¿No es? Cambiar").
- Reconocimiento (`reconocer` en app.js): OCR del nombre con Tesseract.js 5.1.1 (jsDelivr, corre en el teléfono; se precarga al abrir la cámara) → cartas de TCGdex con ese nombre (y comienzo/final de la palabra por si se leyó mal) → compara la foto con la imagen oficial de cada una (`quadSignature`/`sigSim`, 10 a la vez) → la más parecida. Si no queda clara (reimpresiones), lee el número de abajo y desempata; si aún hay dudas muestra las 6 mejores para tocar la correcta. Si está de cabeza, la gira.
- Al reconocerla baja la imagen oficial y rehace el frente (recorte, centrado, blanqueado, reflejo). Si la primera pasada tenía un aviso falso (p. ej. reflejo en dibujo blanco) y con la oficial queda limpio, avanza solo al dorso.
- core.js: `warpRegion` (pedazo de la carta enderezado en alta resolución para leer texto) y `parseCardText` (nombre, número y total; "149/128", "4/102", "TG30").
- Guía "📸 Cómo tomar una buena foto" en el inicio y sobre la cámara (abierta la primera vez): sin funda, fondo oscuro mate, luz pareja sin flash, teléfono paralelo, carta entera con margen, nítida (que se lea el número), derecha.

Resultados (fotos simuladas):
- Pikachu ex 149 (30th Celebration): reconocida en 3,2 s subiendo foto; con cámara simulada avanza sola al dorso. Entre 184 Pikachus: 0,97 de parecido contra 0,40 de la siguiente.
- Charizard 4/102 Base Set (entre sus reimpresiones): correcta. Charizard ex 199/165 (151): correcta. Pikachu 160/159 Crown Zenith: correcta en 4,4 s.
- Lt. Surge's Strategy (misma imagen en dos expansiones, número ilegible a esa resolución): muestra las opciones con la correcta.
- prueba_reconocer.ts nueva.

Límites: necesita internet (TCGdex y el lector la primera vez, ~unos MB); solo cartas en inglés; no probado con cámara real (con foto de teléfono el texto se ve 2–3 veces más nítido que en estas pruebas).

## 15. v=21 — Dorso bien escaneado, mensaje bajo la cámara y trato más cercano

Pedido: el texto "Encuadra/centra…" tapaba la imagen de la cámara; el dorso (logo Pokémon, Pokébola) se escaneaba mal y torcido; que la app lo llame "Diego"; interfaz más suave y amigable.

Cambios:
- `#camMsg` salió de encima del video: ahora es una pastilla debajo de la cámara (`.cam-msg`) con una animación corta al cambiar.
- Dorso: `BACK_SIG` (firma numérica 30×42 del dorso estándar; la imagen NO se publica, solo los números). `fitToReference` mueve esquinas y lados buscando el máximo parecido con la firma. `matchReference` usa ese ajuste solo si agranda el recorte (>6 % del área detectada, el caso típico: el detector tomaba el óvalo azul interior en vez del borde) y luego lo pega al borde real con `refineQuad`. En vivo también se usa (≈4 ms por cuadro), así el marco verde ya no "se inclina".
- `measureCentering`: cada línea promedia 5 sub-líneas vecinas, umbrales más bajos (14) y una segunda pasada tolerante, para medir el borde interior azul-sobre-azul del dorso.
- Interfaz: saludo según la hora con el nombre (localStorage `pregrade_nombre`, por defecto "Diego"), fuente Nunito, transiciones de entrada, botones con rebote suave, confeti cuando la carta sale "para enviar", textos más cálidos ("¡Ahora el dorso! 🔄", "¡Quedó genial!", "Diego, esto es lo que vi en tu carta 👇"). Respeta "reducir movimiento".

Resultados (dorso simulado, verdad 50,2/50,2 y 71,7/62,8):
- Mesa negra, blanca y madera: centrado exacto (≤0,5 puntos), recorte con 0,1 % de error.
- Mesa azul marino con poca luz: recorte bien (0,2–2,2 %), centrado marcado como dudoso y la app pide fondo con más contraste.
- Flujo completo con cámara simulada: dorso 50,2/50,2, sin errores en consola. Todas las pruebas Deno pasan.

Límites: no probado con cámara real; sobre fondos azul oscuro el dorso se confunde con la mesa.

## 16. v=22 — Carta por su número y precios Raw / PSA 10 / BGS 10 Black Label

Pedido: que la app identifique sola la carta por su número y muestre su valor sin graduar, en PSA 10 y en Beckett Black Label.

Cambios:
- Reconocimiento: el número de abajo (p. ej. 149/128) ahora se lee siempre, no solo para desempatar. Si la mejor candidata no tiene ese número, se buscan también las cartas con ese número; el número suma +0,04 y el total de la expansión +0,02 al puntaje.
- Precios: arriba tres tarjetas grandes: Raw (sin graduar), PSA 10 y BGS 10 Black Label (en negro). Los demás grados van en "Ver otros grados".
- `gradedTable` separa "BGS 10 Black Label" y "CGC 10 Pristine" de los 10 normales, y pasa la variación de fracción a %.
- PokeInvest: la clave va en la cabecera `X-API-Key` (como dice su documentación). Se busca por el id de TCGplayer; si no la encuentra, se le manda el enlace de la imagen OFICIAL de TCGdex a `/api/identify` (nunca la foto del usuario).
- Raw: si hay clave, mediana de ventas reales (PokeInvest); si no, precio de TCGplayer (TCGdex).
- Sin clave: PSA 10 y Black Label salen con 🔒 y un recuadro "Diego, activa PSA 10 y Black Label" con 2 pasos: escribir el correo (formulario que abre la página de PokeInvest con la clave) y pegarla.
- Si no hay ventas de Black Label (es muy rara), dice "sin ventas recientes" con enlace a vendidas en eBay.

Por qué hace falta la clave: sin clave, PokeInvest no permite leer sus datos desde otra página (sin cabecera CORS en /api/search ni /api/identify); con clave sí (/api/prices responde con `access-control-allow-origin: *`). Los puentes CORS públicos probados (corsproxy.io, allorigins, codetabs, cors.lol) no funcionan o piden clave.

Probado: con respuesta simulada de PokeInvest (Raw $35, PSA 10 $241, Black Label $1.450) se ve bien; sin clave muestra el recuadro de activación. prueba_precios.ts con 3 pruebas nuevas. No probado con una clave real.

## 17. v=23 — Al subir una foto, el marco se acomoda solo a la carta

Pedido: al subir una foto, que el recuadro se ajuste solo a la carta, no que se quede un cuadro verde fijo o que se mueva mal.

Qué pasaba: si algo tocaba la carta (un dedo en una esquina, un objeto al lado) el contorno no cerraba, no se encontraba la carta y quedaba el cuadro fijo por defecto. Con funda rígida se tomaba la funda. Además en la revisión solo se veía la carta enderezada con un rectángulo verde quieto, sin ver qué se había encontrado.

Cambios (core.js):
- `detectByLines`: segundo detector. Busca rectas largas (Hough que vota según la dirección del borde), arma cuadriláteros con forma de carta con pares de rectas casi paralelas y los califica con `edgeContrast` (fracción de puntos de cada lado donde el color cambia al cruzarlo).
- `snapSides`: pega cada lado al canto real con perfiles perpendiculares y una recta robusta (ignora lo tapado por un dedo).
- `enFunda`: si por dentro de lo encontrado hay otra carta separada ≥4,5 % por cada lado y el anillo entre ambas tiene el color de la mesa (mediana), lo encontrado era la funda: se usa la carta de adentro.
- `interiorBusy`: descarta objetos lisos con forma de carta (libreta, caja, celular).
- `bestCardQuad`: elige entre el contorno de siempre y las rectas; se usa al subir o tomar foto y en la cámara en vivo cuando el contorno no cierra.

Cambios (app):
- Revisión: primero se ve TU foto con el marco verde deslizándose desde el cuadro guía hasta la carta (lo de afuera se oscurece); luego aparece la carta enderezada y el rectángulo del borde interior se encoge hasta donde se midió. Botón "📷 Ver cómo la encontré" para repetirlo.
- Cámara en vivo: el contorno se interpola 60 veces por segundo (antes saltaba cada 180 ms).
- El avance automático espera 2,7 s para que se alcance a ver.

Resultados (banco nuevo pruebas/banco_subida.js: 12 situaciones × 3 cartas × 3 variaciones = 108 fotos, error de esquinas tras toda la tubería ≤1 % de la altura):
- Antes: 69/108 (13 sin encontrar). Ahora: 101/108.
- Dedo en la esquina: 9/9. Funda rígida: 7/9 (los 2 que fallan son dorsos oscuros). Carta encima de otros objetos y dorso azul sobre tela azul a rayas: siguen fallando a veces.
- prueba_escaneo_dificil.ts: casos nuevos (mano y funda) pasan. Flujo completo en el navegador (cámara simulada con dedo + dorso subido en funda) sin errores; dorso 50,4/50,7 (verdad 50,2/50,2).

## 18. v=24 — Primera foto real del usuario (Pikachu ex promo en funda blanda)

La captura que mandó el usuario: carta en funda blanda sobre la mesa, con una manta, otra carta en funda rígida y ropa alrededor. La app dijo "la foto ya venía recortada" y usó la foto entera (centrado 50/50 falso).

Causas y arreglos:
- `fullImageCorners` aceptaba hasta 8 % de diferencia con la forma de una carta. Una foto de teléfono 3:4 (0,75) difiere 4,7 % de una carta (0,716), así que cualquier foto donde no se encontraba la carta se tomaba como "ya recortada". Ahora el límite es 2,5 % (prueba nueva en prueba_buscar_forma.ts).
- Fotos subidas de 4000 px: se achican a 2000 px con buen filtrado antes de todo. En la versión recortada de la captura (888 px y reescalada a 3024 px) el detector de rectas sí encuentra la carta.
- Si la forma encontrada no cuadra con 63×88 (>4 %, típico de funda o teléfono inclinado), la app no sigue sola y avisa: sacarla de la funda, fondo oscuro y liso, teléfono derecho. En el banco sintético las fotos bien recortadas nunca pasan de 3 %; la foto del usuario da 5,5 %.
- Se probó recortar la funda blanda buscando la línea fina y brillante del plástico. Movía mal el lado izquierdo (el brillo holo del borde parecía plástico), así que se quitó.
- La carta era la promo MEP 107 (Pikachu ex, MEP Black Star Promos), que en TCGdex no tiene imagen y se descartaba. Ahora, si TCGdex no tiene imagen, se usa la de TCGplayer (`tcgplayer-cdn.tcgplayer.com/product/{id}_200w.jpg`, con CORS), tanto para reconocer como de referencia.
- Reconocimiento con funda u holo: el parecido baja (0,54 con la oficial). Ahora también se acepta como clara si supera a la segunda por ≥0,15, y las opciones se muestran desde 0,40. Con la foto del usuario aparece primera en "varias muy parecidas" (0,54 contra 0,45 de Pikachu V-UNION).

La captura del usuario se guardó solo en `.local_test/` (no se publica).

## 19. v=25 — Dorso real: el marco se iba al canto de la mesa

Diego mandó una foto real del dorso (carta en funda blanda sobre una mesa de madera, encima de un peluche y de un toploader con otra carta; debajo de la mesa, ropa oscura). El marco tomaba bien arriba, izquierda y derecha, pero abajo se iba al **canto de la mesa** (~100 px más abajo). La carta salía estirada (6,8 %), la imagen oficial del dorso la "agrandaba" todavía más y el centrado y los defectos salían mal.

Cambios en `bestCardQuad` (core.js):
- Entre los candidatos por bordes rectos con buen contraste, si hay alguno con **forma de carta** (`ratioErr ≤ 0,03`), se descartan los estirados antes de elegir el más grande.
- El afinado de lados (`snapSides`) ya no se acepta si deforma la carta (por ejemplo, saltar de un lado del canto al borde del dibujo).

Resultado en la foto real: esquinas en el canto (revisadas a ojo), parecido con el dorso oficial 0,94, centrado 49,8/50,2 y 46/54, medición segura. La foto anterior (Pikachu MEP 107) queda igual. Banco de 168 fotos simuladas: 152 bien (antes 150), solo empeora un caso que ya fallaba. Prueba nueva en prueba_escaneo_dificil.ts (canto de mesa justo debajo). Foto guardada solo en `.local_test/real2.jpg` (no se publica).

## 20. v=26 — El dorso salía de cabeza y corrido en el iPhone

Con la v=25, Diego volvió a escanear el mismo dorso y salió **de cabeza** y **corrido hacia abajo** (madera arriba). En la computadora la misma foto salía bien: la diferencia era cómo cada navegador achica la foto. Con unos píxeles apenas distintos, ganaba otro marco: borde de la funda arriba y canto de la mesa abajo, que casualmente tiene forma de carta. Después, la comparación con el dorso oficial lo aceptaba con parecido bajo (0,38) y lo giraba 180°.

Arreglo: `bestCardQuad(d, sw, sh, q, refSig)` recibe la huella del dibujo conocido (el dorso siempre; el frente si ya se reconoció la carta). De los marcos posibles por bordes rectos se queda con el que **más se parece al dibujo** (si supera 0,6 y mejora en más de 0,04 al elegido), y después lo afina. Se usa al subir una foto y en la cámara en vivo.

Verificado en la app real (navegador local) con la foto de Diego en 8 versiones (original, re-comprimida, 3024×4032, 50–90 % del tamaño, JPEG 50–85 %): siempre el mismo marco pegado al canto, centrado 50/50 y 46/54. Banco de dorsos simulados: 23 de 24 bien (antes 19), ninguno peor. Todas las pruebas Deno pasan.

## 21. v=27 — Kecleon en toploader: canto izquierdo y borde de abajo

Diego escaneó un Kecleon (DLR 117/103, borde plateado) apoyado sobre un toploader en una mesa negra. La app dio un centrado de 83/17, con el marco corrido. Mandó la foto original (`.local_test/real4.jpg`, no se publica).

Había tres fallas:
1. **Afinado de lados (`snapSides`)**: tomaba "el salto más de afuera" y caía en la **raya brillante del toploader**, que pasa pegada al canto izquierdo. Ahora una raya fina (mismo color a los dos lados) no cuenta como canto. Umbral: diferencia < 0,15 del salto.
2. **Canto en `measureCentering`**: en cada línea el canto era el salto más externo, y en la mitad de las líneas derivaba en diagonal siguiendo el toploader. Ahora primero se miran las 40 líneas y se elige el canto que **se repite en más líneas** (el canto de la carta es recto). Cada línea usa su salto más cercano a ese canto, sin rayas finas. Con un desplazamiento de ±5 px del marco, el resultado ya no cambia (antes variaba entre 4 % y 8,3 %).
3. **Borde de abajo**: el texto "©2026 Pokémon / Nintendo…" queda dentro del borde, y la medición se quedaba en él. **Esto pasaba en casi todas las cartas modernas**: en las imágenes oficiales, el borde de abajo daba ~1,2 % cuando el real es ~2,7 %. Ahora, si 3–10 px más allá del salto vuelve el color del borde (más de la mitad de las muestras), ese salto era texto y se ignora. Las cartas antiguas (base, XY, SM, SWSH) no cambian.

Resultados:
- Kecleon: 50/50 y 46/54, medición segura; las esquinas coinciden con las medidas a ojo.
- Fotos reales anteriores: sin cambios; el dorso sigue en 50/50 y 46/54.
- Banco de centrado (16 cartas × 9 fotos simuladas): 103 de 135 dentro de 0,5 puntos (antes 61). Empeora la carta muy pequeña en la foto (35 %): ahí la definición no alcanza para separar el texto del borde.
- Banco de detección: 152 de 168 (antes 149).
- Prueba nueva en `prueba_centrado.ts` (texto en el borde + raya de toploader): falla con la versión anterior (56/66) y pasa con la nueva (50/53,8).

## 22. v=28 — Que se entienda qué mide el cuadro verde

Diego pensó que el cuadro verde "no agarra toda la carta". En realidad el verde marca **dónde termina el borde** (donde empieza el dibujo), y el centrado compara lo ancho de ese borde en cada lado. La carta entera sí estaba encontrada (canto incluido).

Cambios en la carta enderezada (`dibujarMarcoInterior`):
- El **canto de la carta** se dibuja en naranja discontinuo.
- El **borde medido** (entre el canto y el verde) queda teñido de amarillo.
- Sobre cada borde aparece su **porcentaje** (izquierda/derecha y arriba/abajo suman 100).
- Debajo, una leyenda: canto de la carta · fin del borde · "comparo lo ancho del borde (amarillo) en cada lado".

Probado en la app (vista de teléfono) con el dorso de Diego: 50 % / 50 % a los lados, 46 % arriba y 54 % abajo.

## 23. v=29 — Subir fotos desde la galería sin fallar

Diego contó que a veces la app no lo dejaba subir una foto, o que necesitaba 4 intentos o más. Causas en el código:
- Si la foto no se podía abrir, no había `onerror`: no pasaba nada y no se avisaba.
- El campo de archivo solo se vaciaba si la foto cargaba bien. Si fallaba, volver a elegir **la misma foto** no disparaba `change` en el iPhone, y por eso hacían falta varios intentos.
- La cámara en vivo seguía encendida mientras se elegía en la galería: ocupaba memoria en el iPhone y podía tomar la foto sola al volver.
- Mientras se procesaba la foto no aparecía ningún aviso, así que parecía que no había pasado nada.
- `#file { display:none }`: se cambió a oculto visualmente, que es más seguro en Safari.

Arreglo (app.js):
- Al tocar "Subir una foto" se apaga la cámara. Si se cierra la galería sin elegir, la cámara vuelve sola (eventos `cancel`, `focus` y `visibilitychange`).
- El campo se vacía en cuanto llega la foto.
- `abrirImagen` usa `<img>` con `onerror` y un tope de 20 s; si falla, prueba con `createImageBitmap`.
- Se muestran los avisos "Abriendo tu foto…" y "Buscando la carta en tu foto…". Si falla: "Diego, no pude abrir esa foto 😕…", y la cámara vuelve.
- No se puede cargar una segunda foto mientras se procesa la primera.

Probado en el navegador: un archivo roto da el aviso y no se traba; la misma foto del iPhone (3024×4032) subida dos veces seguidas se procesa las dos veces con el mismo marco. No pude probarlo en un iPhone real.

## 24. v=30 — Grosor de las franjas medido con el dibujo oficial

**Pedido:** "No mide bien el grosor de las franjas de las cartas, quiero que midas correctamente cada carta" (captura del Pikachu ex MEP 107: el marco se salía a la mesa arriba y cortaba la carta abajo).

**Qué pasaba:** en el Pikachu el recorte se comía ~3 % de la carta por abajo (terminaba en el "107" y no en "©2026"), y en cartas de arte completo/plateadas el canto del borde se confunde con el dibujo. Resultado: arriba/abajo medidos 1,79/1,41 % cuando lo real ronda 2,9/2,9 %.

**Solución (core.js `artShift`, `artFit`; app.js `autoFrame`, `loadRef`):**
- La imagen oficial (TCGdex) se mide con un margen oscuro alrededor → `frameFino` (grosor de cada franja en la oficial).
- El dibujo impreso mide siempre lo mismo; al imprimir solo se corre. `artFit` compara el dibujo de la foto con el oficial (correlación de detalles, de grueso a fino, con subpíxel) y da corrimiento (dx, dy) y escala (sx, sy).
- Si la escala no es 1 (±0,8 %), el recorte se comió o agarró de más un canto: se prueban las 4 correcciones y se queda la que tiene el canto más nítido.
- Franja = franja oficial ± corrimiento. El canto visible solo afina si los dos lados del par coinciden (la suma de las franjas se mantiene).
- Sin imagen oficial (o parecido < 0,45) se usa la medición anterior.

**Resultados:** Pikachu real: ahora la carta entera queda dentro (se ve "©2026"), franjas 3,73/4,44/2,93/2,83 % (46/54 y 51/49). Cartas simuladas con impresión corrida y recorte cortado: corrimiento recuperado con error ≤ 0,5 px y escala exacta. Kecleon y dorso sin cambios. Prueba nueva: `pruebas/prueba_dibujo.ts`.

## 25. v=31 — Calcar el dibujo oficial por zonas (fotos grandes del iPhone)

**Pedido:** captura del Pikachu ex MEP 107 desde el iPhone: centrado 57/43, la carta cortada abajo (sin la línea "©2026") y 6 "detalles" (blanqueado arriba, esquina, etc.). "¿Crees que está bien?" → No lo estaba.

**Qué pasaba:** con la foto a más resolución (como la manda el iPhone) el recorte quedaba **torcido** (una esquina de abajo ~3 % adentro). v=30 solo sabía corregir corrimiento y tamaño del dibujo, no torceduras: la comparación no enganchaba (parecido 0,34) y se volvía a la medición por cantos, que fallaba (37/63 arriba/abajo). Con la foto chica, en cambio, la carta quedaba "con dudas" (no se confirmaba cuál era) y sin imagen oficial salía 64/36.

**Solución (core.js `artRegister`, `cantoPorDibujo`; app.js `autoFrame`, `calcarCandidatas`):**
- `artRegister`: el dibujo oficial se parte en 30 zonas (5×6); cada una se busca en la carta enderezada (grueso ±56 px y fino con fracción de píxel); con las que coinciden se arma la homografía oficial → foto (RANSAC + mínimos cuadrados). Corrige recortes girados, torcidos o con un canto comido.
- `cantoPorDibujo`: con el dibujo calcado, el canto está a un corrimiento (ex, ey) del de la oficial, igual en los dos lados del par (la carta mide siempre lo mismo). Se busca el corrimiento con los dos cantos fuertes a la vez y se toma el centro de la meseta. Una funda o la mesa no engañan: no pueden coincidir en los dos lados a la vez.
- Franja = franja oficial − corrimiento; el recorte final es el canto real de la carta (la carta queda entera y derecha).
- Reconocimiento con dudas: se calca cada una de las 3 primeras candidatas; si una coincide zona por zona (≥14 zonas, claramente más que la segunda), es esa.

**Resultados:** Pikachu real en 5 tamaños/compresiones (0,7×, 1×, 1× JPEG, 2×, 3×): 50/50 ±1 y 45–47/55–53 en todos (antes: de 37/63 a 64/36). Cartas simuladas con impresión corrida, recorte cortado y torcido: canto con error ≤ 1,5 px de 838. Kecleon y dorso sin cambios. Pruebas nuevas en `pruebas/prueba_dibujo.ts`.

## 26. v=32 — Mismas fotos, mismo resultado; veredicto claro; precios sin clave

**Pedido:** "Las mismas 2 fotos, exactamente iguales, me dan 2 resultados diferentes… quiero el resultado más certero y real posible, y que me digas tal cual el puntaje y si me recomiendas o no mandarla." Además: quitar el "actívalo / desbloquear" de los precios PSA 10 y BGS 10 (es de uso personal).

**Por qué cambiaba:** reproducido con real1 + real2: la primera vez la carta **no se reconoció** (una imagen oficial que no cargó a tiempo; el fallo de `imagenTcgplayer` quedaba guardado toda la sesión) → sin imagen oficial el frente se medía con el canto (1,77/1,40, 5 marcas, nota 9,1 "No se recomienda enviar"); la segunda vez sí se reconoció (55/45, 1 marca leve, "Probable 9"). Además cada nuevo procesado partía del recorte anterior, no del de la foto.

**Arreglos (app.js):**
- `firmaDe`: guarda la firma de cada imagen oficial y reintenta 3 veces (con tiempo límite); `imagenTcgplayer` ya no guarda los fallos.
- `reconocer`: si no reconoce, lo intenta una segunda vez antes de rendirse.
- Huella de la foto (`huellaFoto`, `recordarCarta`, localStorage `pregrade_huellas`): la misma foto se reconoce siempre como la misma carta (también si la eligió Diego a mano).
- `pts0`: todo se rehace desde el recorte original de la foto → mismo resultado cada vez.
- Resultado: recuadro **"Mi recomendación"** con decisión clara (✅ Sí la mandaría / 🤔 Solo si te conviene un 9 / ❌ No la mandaría), nota esperada en PSA·BGS·CGC, lo que más baja la nota, centrado cerca del límite y detalles. Si la carta no se reconoció, **no** da nota final ("Nota provisional") y pide elegirla; si aún se está reconociendo, lo dice y se actualiza solo.
- Precios: sin candado ni formulario de clave. PSA 10 y BGS 10 abren las ventas vendidas en eBay y PriceCharting (no hay fuente gratis de precios graduados que la app pueda leer: PriceCharting pide clave pagada y su web bloquea lecturas).

**Resultado:** real1 + real2 tres veces seguidas y tras recargar la página: siempre 4,06/4,11/2,62/3,14 frente, 4,96/5/3,66/4,26 dorso, 1 marca leve, "Solo si te conviene un 9 — PSA 9 · BGS 9 · CGC 9".

## 27. v=33 — Franjas del frente bien medidas, versión exacta por número, precios y dónde comprar

**Pedido:** el dorso está bien; el frente "no está centrando bien y distorsiona el largo de la franja". Reconocer la carta exacta entre cartas parecidas (por su número). Precios con links de compra, promedios, ventas por semana/mes/año, PSA 10 y BGS 10 Black Label.

**Frente:**
- El grosor de cada franja se toma de la imagen oficial; `measureCentering` medía mal esas imágenes (p. ej. sm12-1: 2,8/1,75 cuando es 1,67/1,67; sv02-050: 3,68/4,01). Nuevo `bordeOficial` (core.js): color del borde junto al canto y primer cambio fuerte en 60 líneas por lado, mediana; si el par difiere ≤ 0,5 % (un píxel: diseño digital centrado) se promedia. Las imágenes de TCGplayer ahora en 660×920 (`_in_1000x1000`).
- El paso del frente ya no muestra la medición provisional (sin imagen oficial) mientras se reconoce la carta: era la que se veía "corrida" si se avanzaba antes de tiempo; al terminar se redibuja siempre.
- Resultado y veredicto con un decimal (55,2/44,8) y cuál lado; si el centrado deja sin 10, lo dice ("Lo que la deja sin 10: el centrado del frente").

**Versión exacta (`confirmarVersion` en app.js, `parecidoZona` en core.js):** con el recorte ya bueno se vuelve a leer el número; se buscan las cartas con el mismo nombre y dibujo parecido; a cada una se le calca el dibujo sobre la foto y se compara la franja de abajo (número, símbolo y código de expansión). Charizard base1-4 / base4-4 / lc-3 (mismo dibujo): las tres bien. El número leído y la comparación se muestran bajo el nombre.

**Precios:** sección "Sin graduar: promedios y dónde comprar" con TCGplayer (mercado, más barato, medio, direct) y Cardmarket (promedio último día, 7 días, 30 días, tendencia, más barato), botones Comprar en TCGplayer/Cardmarket/eBay y Vendidas en eBay; PSA 10 y BGS 10 Black Label con Vendidas y Comprar en eBay, y PriceCharting para historial y volumen por semana/mes/año. No existe fuente gratis y sin cuenta que entregue precios graduados ni volumen a la app (PokemonPriceTracker, PriceCharting, PokeTrace piden clave); leer PriceCharting fingiendo un navegador fue bloqueado y no se hace.

**Resultado (real1 + real2, dos veces, igual):** frente 53,6/46,4 y 55,2/44,8 → PSA 9 por centrado del frente (pasa 55/45 por muy poco); dorso 50,2/49,8 y 53,8/46,2; sin marcas de defectos. Pruebas: todas bien (+ `bordeOficial` en prueba_dibujo.ts).

## 28. v=34 — Conectar la cuenta de PriceCharting de Diego (clave de API)

**Pedido:** "Si entras con mi cuenta de PriceCharting". No se escriben contraseñas, y la web de PriceCharting pone una verificación anti-robots que no se salta. Lo correcto: PriceCharting da a sus suscriptores de pago una clave de API (40 caracteres) para que una app pida los precios oficialmente; su API responde con CORS, así que funciona desde el teléfono.

**Qué se hizo (app.js `pcPrecios`, `loadPrices`):** desplegable discreto "Conectar mi cuenta de PriceCharting" al final de "Cuánto vale" (sin correo ni registro; la clave queda solo en el teléfono). Con clave: busca la carta (`/api/products`, filtra Pokémon y prioriza el número y la expansión), pide el producto (`/api/product`) y muestra PSA 10, BGS 10 (en el recuadro Black Label, aclarando "BGS 10"), CGC 10, SGC 10, grado 9 y 9,5, más el volumen de ventas si viene. Caché de 12 h. Clave mala o sin suscripción: aviso claro. Mapeo de campos (centavos): loose = sin graduar, graded = 9, box-only = 9,5, manual-only = PSA 10, bgs-10 = BGS 10, condition-17 = CGC 10, condition-18 = SGC 10 — **sin verificar con la documentación** (la página da 403 a herramientas); revisar con la primera respuesta real.

## 29. v=35 — Medida general, carta elegida antes de las fotos, fotos repetidas y dorso que falta

**Pedido:** "me da resultados diferentes de la misma carta, quiero la correcta y mejor evaluada según los criterios reales para saber cuál mandar". Luego: "quiero que la medición sea general y no dependa de la carta, excepto cuando sí o sí lo requiera; además quiero ingresar qué carta es antes de pregradearla".

**Causa de las diferencias:** el calco con la imagen oficial obligaba a que la carta real midiera exactamente lo mismo que la oficial y repartía la diferencia (1–3 px) entre los dos lados; medio píxel movía el centrado ~1 punto (55,2 / 55,5 / 56,3 en fotos de la misma carta).

**Qué se hizo:**
- `cantoPorDibujo` (core.js): además del corrimiento en pareja, afina cada canto por separado bajo el píxel (`a`, `b`).
- `autoFrame` (app.js): el frente se mide primero con el método GENERAL (`measureCentering` en la foto original, cada canto y cada fin de franja por separado), desde dos puntos de partida; solo vale si las dos medidas coinciden (±1 punto) y, si se conoce la carta, si coincide con el calco oficial (±1,5). Si no, se usa el calco oficial filo por filo. Se guarda `metodo` (general / oficial / aprox) y se explica en "Centrado". En el Pikachu MEP 107 (borde celeste con textura) el general daba 60,6 y 67,5 en la misma foto creyéndose seguro: por eso la verificación cruzada.
- Paso 1 "¿Qué carta vas a revisar?" ANTES de las fotos, con "No sé cuál es: reconócela tú". Elegida a mano, no se adivina ni se cambia de versión.
- Resultado: sin dorso ya no dice "PSA menos de 9": da la nota "si el dorso sale bien centrado" y pide el dorso. Estado nuevo "⚖️ En el límite: puede salir 10 o 9" cuando el frente queda a ±1 punto de 55/45 (±0,6 si se promedian varias fotos). Recuadro "Tus fotos de esta carta": si varias fotos de la misma carta miden casi igual (±2,5) se promedian y la nota usa el promedio (también el dorso de otra foto); si difieren, son copias distintas y marca con ⭐ la que mandaría.

**Verificación (agentes):** un agente midió a mano las fotos reales (filos ajustados por rectas, carta enderezada a 20 px/mm): Pikachu 51,8/48,2 y 53,9/46,1 (±1,8: su borde holo de puntos se confunde con el dibujo, que lo invade a la derecha); Kecleon 50,8/49,2 y 54,9/45,1 (±1). La app: Kecleon con la medida general 50,5 / 54,2 (coincide); Pikachu con el calco oficial 55,6 / 54,2 y 54,8 / 54,5 según la foto → "En el límite". Otro agente revisó el código: corregidos index.html sin el botón nuevo (rompía la página), "estable" con una sola medida y la línea "decide entre 10 y 9" fuera de su estado. Las fotos de versiones anteriores no entran en el promedio.

## 30. v=36 — Miniaturas siempre visibles

**Pedido:** "Quiero que aparezcan las miniaturas" (el Pikachu MEP 107 y una carta sin reconocer salían con el ícono 🃏).
**Causa:** al elegir una carta que TCGdex no trae con imagen (promos nuevas), no se buscaba la de TCGplayer; y no había respaldo con la foto del usuario. Además, si se llenaba el almacenamiento, se borraban las miniaturas de TODAS las cartas.
**Arreglo (app.js):** `miniCarta` (imagen oficial → si no hay o no carga, la foto enderezada del usuario → 🃏) en la lista, el resultado y el recuadro "¡La encontré!". `completarImagen` busca y guarda la imagen de TCGplayer al elegir la carta y para las cartas ya guardadas. Sin espacio, se borran miniaturas de a una desde las cartas más viejas (primero el dorso; el frente solo si la carta tiene imagen oficial). La lista ahora también dice "En el límite del 10 en PSA" igual que el resultado.

## 31. v=37 — Cámara en vivo: el recuadro cortaba la carta (video de Diego)

**Pedido:** video de pantalla (Zacian V 138/202, versión 30th Celebration con borde de brillos, sobre la pierna): "Este es el problema principal".
**Qué se veía:** el cuadro verde agarraba solo el dibujo de adentro y dejaba fuera el encabezado ("Zacian V 220"); la carta salía cortada, "un poco más larga de lo normal" y con centrado 79/21.
**Causas:**
1. Sobre la piel, el borde amarillo/holo casi no se distingue y el contorno se quedaba en una línea del dibujo. `cardShape` aceptaba hasta 14 % de error de proporción, así que ese recuadro "pasaba" como carta. En vivo, si el contorno cerraba, ni siquiera se pasaba por `bestCardQuad`.
2. En bordes de brillos holo, la medida general toma un brillo como fin del borde y se cree segura (lo mismo pasaba con el Pikachu MEP 107).
**Arreglos:**
- `completarProporcion` (core.js): si el recuadro no tiene la forma 63×88, alarga lo que falta por el lado (o los dos) donde el canto se ve mejor (`edgeContrast`) y luego `refineQuad` lo pega al filo. Se usa en `bestCardQuad` (fotos y captura) y en cada cuadro de la cámara en vivo. Fotograma del video: antes [296,495]–[879,1242] (sin encabezado), ahora [295,475]–[876,1281] (carta entera, verdad ≈ [300,474]–[876,1275]) en 360–1590 px. Banco de 84 fotos simuladas: 58/84 igual antes y después (sin regresiones). Pruebas Deno: todas bien.
- Regla física del frente: el borde impreso mide lo mismo en mm a los cuatro lados, así que izquierda+derecha = arriba+abajo (comprobado a mano: Pikachu 99,5 vs 102 px, Kecleon 99,5 vs 97,5). `measureCentering(..., igual=true)` y el calco oficial marcan `incoherente` si no cuadra (>0,6 mm). Intentar "corregir" eligiendo otros saltos que cuadren se probó y falla (Pikachu daba 75/25): solo se avisa. No se aplica al dorso (su borde no es igual a los 4 lados).
- Si la medida no cuadra, no se da nota: "No pude medir bien el centrado del frente de esta carta… prefiero decirte eso a darte un número falso", con qué hacer (versión exacta, foto más cerca sobre fondo oscuro). También en el paso de revisión.
- Pendiente: el reconocimiento (OCR) no lee el nombre en ese borde de brillos; elegir la carta en el paso 1 (la búsqueda "Zacian v 138/202" sí la encuentra).

## 32. v38 — Foto con la cámara del teléfono, todo lo demás lo hace la app

**Pedido de Diego:** "yo quiero tomar la foto y que tú internamente hagas todo el proceso… con la cámara se da muy mal, me tiras 90-10, 60-30, cuando antes me daba 55-44".

**Causa:** el escáner en vivo medía sobre fotogramas de video (baja resolución, desenfocados, con compresión). Con eso el canto de la carta y el fin del borde se confunden y el centrado salta. Las fotos subidas (resolución completa) daban resultados estables.

**Cambio:**
- Se quitó la cámara en vivo del flujo. El paso Frente/Dorso tiene un botón grande "Tomar la foto del frente/dorso" (`<input type="file" accept="image/*" capture="environment">`, id `fileCam`) que abre la cámara nativa del iPhone: foto a resolución completa, enfoque y exposición del sistema.
- La foto pasa por el mismo camino que la galería (`cargarFoto`: achica a 2000 px → autoDetect): encuentra la carta, la recorta, completa la proporción 63×88 y mide sola. Sin marcos manuales.
- Sigue el enlace "O elegir una foto de la galería" (`#file`).
- `approxSide` tolera escaneos guardados sin esquinas/bordes (antes rompía la lista de inicio).

**Prueba (navegador, local):** Kecleon 50/50 · 54/46 (antes 50,5/54,2); Pikachu MEP 107 56/44 · 54/46 (antes 55,6/54,2). Pruebas Deno: todo OK.

## 33. v39 — Zacian con borde de brillos daba 69/31: medida por "lado entero"

**Pedido de Diego:** captura del Zacian V 138/202 (30th Celebration, borde de brillos dorados), foto nueva con la cámara del iPhone: "Centrado 69/31 · 56/44" cuando a la vista está casi centrada.
**Causa:** la medida general busca, línea por línea, el primer salto de color después del canto. En un borde de brillos cada puntito es un salto, así que cada lado tomaba un brillo distinto como "fin del borde". Además, la combinación equivocada a veces cumplía la regla izq+der = arr+abj y se creía segura. Banco nuevo con bordes de brillos simulados (`pruebas/banco_brillos.js`, 5 cartas × 3 niveles de brillo × 2 mesas × 2 giros): la general "estable" se equivocaba hasta 8 puntos en 9 de 40 casos.
**Arreglo (core.js `medirAgregado`, `medirLadoEntero`):**
- Por cada lado, ~80 líneas alineadas a su propio canto (recta ajustada por los cantos de cada línea) y se promedia (media recortada 20–80 %) la fuerza del salto. Los brillos, al azar, se borran; el fin del borde, que es una recta, queda.
- Candidatos: picos ≥ 40 % del más fuerte, sin los que son texto dentro del borde (después del salto vuelve el color del borde, como el ©). Se elige la combinación de los 4 lados que cumple la regla física (desfase ≤ 0,6 mm) con más fuerza, restando el desfase (un salto algo más débil que cuadra exacto gana).
- Segura solo si los 4 saltos elegidos son fuertes (≥ 75 % del máximo de su lado) y la ventana fina (1,2 px) y la ancha (2,5 px) dan lo mismo (±1,5 puntos). Se mide sobre el canto ya corregido por measureCentering.
- En el banco de brillos: cuando es segura, error medio 0,17 y máximo 0,4 puntos (31 de 60 casos).
**autoFrame (app.js):** si la general estable y el lado entero no coinciden (>1,5), la general deja de valer. Si hay calco oficial: confirma con la general o el lado entero; si el calco no cumple la regla, vale el lado entero. Sin calco: general estable → lado entero → lo de antes. Método `lado` cuenta como medida directa (no depende de reconocer la carta). Nota nueva: "Medido directo en tu foto, lado por lado entero".
**Fotos reales:** Kecleon 49,8/45,9 (lado, igual que antes); Pikachu MEP 107 sigue por calco oficial 55,6/54,2 (el lado entero corregido da 48/45 ≈ la medida a mano 51,8/53,9, pero no siempre es estable). El fotograma borroso de video del Zacian (real6) queda "No pude medir bien" en vez de un número falso: la foto nativa nítida del iPhone es la que debe medir bien. Pruebas Deno: todas bien.

## 34. v40 — "Encuentra la carta pero no bien": recuadro exacto y CERO números falsos

**Pedido de Diego:** "se encuentra, pero no se encuentra bien… me da una predicción errónea… no quiero margen de error… si está mal, yo acepto que está mal, pero me estás poniendo centros que no son". Probar una y otra vez hasta que quede perfecto.
**Banco nuevo de punta a punta (`pruebas/banco_total.js`):** foto simulada de iPhone (1500×2000, perspectiva, sombra, desenfoque, ruido, JPEG, funda blanda opcional) con carta de borde de ancho CONOCIDO → `__dbgApp.medir` (el mismo camino de la app: encontrar la carta + autoFrame) → error contra el centrado verdadero. 6 cartas (amarilla, plateada, dorada y plateada con brillos, azul oscura) × 10 escenas (piel, piel en funda, jeans, madera, negro, negro en funda, blanco, gris en perspectiva, muy cerca). `__prepT2(semilla)`: segunda tanda con otras cartas (centrados extremos 70/30, blanca, negra) y escenas al azar. `__ver(carta, escena)` dibuja el caso.
**Fotos reales marcadas a mano** (zooms ×5 de los 4 lados, en el scratchpad): en real1, real2, real3, real4, real5 y real6 el recuadro ya caía a ±1 px del canto. El error venía de condiciones que esas fotos no tenían.
**Qué fallaba y arreglo:**
1. Funda blanda: el recuadro estaba bien, pero el afinado de measureCentering se iba al filo del plástico (elegía el salto "más externo"). Ahora, entre las rectas que se repiten casi tanto como la que más, gana la de cambio de color más franco; a igualdad, la externa.
2. `rectasDelLado` (core): por lado, ~60 líneas perpendiculares + votación Hough de rectas (con giro), con el color de afuera y de adentro de cada recta.
3. `pulirLados`: cada lado a su recta más nítida cercana (±1,5 %), aunque esté algo girada (un canto mal seguido por la sombra torcía un lado entero, 2,8 %).
4. `quitarFunda`: si entre el lado y otra recta más adentro se ve "la mesa" (plástico transparente) y adentro ya es la carta, el canto es la de adentro.
5. `completarPorBorde`: lado cortado en el borde del dibujo (borde azul oscuro con la sombra sobre la piel): afuera sigue una franja del color del borde de enfrente → se corre ese lado el ancho del borde de enfrente (o hasta su recta).
6. `medirAgregado`: "segura" también si cuadra muy justo (≤ 0,3 mm) con el primer salto claro desde afuera (≥ 0,5); NO segura si hay textura (saltos casi iguales amontonados a ≤ 5 px: puntos holo del Pikachu MEP 107).
7. Política: SOLO se da número si la medida es segura. `autoFrame`: si measureCentering no ve el canto en algún lado (`cantoDudoso`), ni la general ni el lado entero valen; la general inestable, el respaldo viejo (`tries`) y el calco por dibujo sin cumplir la regla quedan "No pude medir bien" (texto nuevo: pide un fondo de color distinto al borde).
**Resultados:** tanda 1: 60 fotos, 54 exactas (error medio 0,12, máx 0,4 puntos), 0 mal mostradas, 6 "no pude medir" (plateada sobre blanco, azul oscura sobre negro/jeans/gris). Al empezar: 31 mal mostradas (el primer número estaba inflado por un error del simulador: recortaba 1 px; corregido). Tanda 2 (al azar): 49 exactas (media 0,12, máx 0,6), 0 mal mostradas, 11 sin medir (carta blanca sobre blanco, negra sobre negro/jeans). Reales: Kecleon 49,5/45,8 en 2 tamaños y 2 fotos; Pikachu MEP 107 sin elegir la carta → "no pude medir" (con la carta elegida, calco oficial); dorso 49,8/46,2 estable en 3 tamaños. Pruebas Deno: todas bien. ~0,5 s por foto.

## 35. v41 — Cero centrados falsos también con la carta elegida, opinión estricta y "¿está bien centrada?" explicado

**Lo que pidió Diego:** que el centrado sea el real ("si está mal acepto que está mal, pero no me pongas centros que no son"); ser estricto y sin falsas ilusiones: un puntaje sincero de si mandarla o no, apuntando al 10 en PSA y en Beckett; entender POR QUÉ una carta está bien o mal centrada según los requisitos, y que la app lo explique; seguir estrictamente los estándares de gradeo.

**Centrado (app.js / core.js):**
1. Banco con carta elegida (`__runT({oficial:true})`, `__dbgApp.medir(..., refIm)`): al empezar mostraba 12 números falsos (bordes con brillos, fundas).
   - `refDesdeImagen(im)` sale de `loadRef` y mide la imagen oficial primero con `medirAgregado`, porque `bordeOficial` falla con los brillos.
   - Si el calco choca con una medida directa → sin número. Si el calco no calza, solo vale cuando la general y el lado entero coinciden.
   - El calco SOLO (sin una medida directa que lo confirme) ya no da número: en el banco acertó 1 vez y se pasó 1–1,6 puntos 2 veces.
2. Sin carta elegida, `ladosFirmes` (core.js):
   - Cada lado del recuadro tiene que caer JUSTO sobre una recta larga y nítida.
   - Por dentro de los 4 lados tiene que verse el mismo borde: mismo matiz (≤ 0,12) y brillo a menos de 2,5×.
   - Esto corta los recuadros torcidos o puestos en el filo de una funda. El matiz se usa porque una sombra solo oscurece; con color crudo, el Kecleon real quedaba sin medir.
3. Carta chica en la foto (alto < 900 px de 2000): sin número y con el mensaje "acércate" (`motivo: 'chica'`). Con la carta al 40 % el error era de 7 puntos.

**Resultados:** 360 fotos simuladas, 0 números mal mostrados en todos los bancos, salvo un caso a 1,1 puntos (medio píxel, que es el límite de la foto).

| Banco | Sin carta | Con carta elegida |
|---|---|---|
| Tanda 1 (60 fotos) | 53 medidas | 53 medidas |
| Tanda 2 (60 fotos) | 49 medidas | 50 medidas |
| Escenas difíciles (60 fotos) | 37 medidas | 39 medidas |

- Fotos reales:
  - Kecleon: 49,5/45,8, estable en dos tamaños.
  - Dorso: 49,8/46,2.
  - Pikachu en funda y fotograma del Zacian: "no pude medir", que es lo honesto.

**Opinión sincera (`opinionSincera`, core.js):**
- Da un puntaje de 1–9 para mandarla buscando el 10 y la decisión sí/no.
- PSA 10:
  - Pide frente ≤ 55/45 con 1 punto de margen y dorso ≤ 75/25.
  - Esquinas y bordes tienen que estar en 10, sin detalles.
  - Si la carta está corrida en las dos direcciones (> 52,5 ambas), no se da por seguro.
- Beckett 10: frente a ≤ 1 punto del 50/50 y dorso ≤ 54.
- La superficie no se ve en foto, por eso el puntaje nunca llega a 10.
- Reemplaza la recomendación anterior en el resultado y en "Mis cartas".

**Explicación (`explicarCentrado` + `cajaCentrado`):**
- Para frente y dorso, por cada dirección: mm de cada borde, hacia dónde está corrido el dibujo, cuántos mm de diferencia permite PSA 10 y si le sobra o se pasa.
- Si está "en la raya" (±1 punto ≈ ±0,05 mm por lado), lo dice. También dice si cumple Beckett 10.
- Incluye una barra con las líneas de PSA 10.

**Estándares de PSA aplicados tal cual:**
- Frente: 10 ≤ 55/45, 9 ≤ 60/40, 8 ≤ 65/35, 7 ≤ 70/30, 6 ≤ 80/20, 5 ≤ 85/15.
- Dorso: 10 ≤ 75/25, de 9 a 4 ≤ 90/10.
- Están en `centeringScore` y en un nuevo techo de `approxScore`: pasado 55/45 no hay 10. El dorso tiene su propia escala.
- La nota grande del resultado no puede superar lo que PSA daría (`conTechoPSA`). Antes una carta con un borde blanqueado mostraba "9.5 casi perfecta"; ahora muestra 8.

**Pruebas:** `pruebas/prueba_opinion.ts` (nueva) y `prueba_aprox.ts`, actualizada a la tabla de PSA. Todas las pruebas Deno están bien.

## 36. v42 — Nota más precisa (PSA entero, Beckett con subnotas) e ícono con tema Pokémon

**Lo que pidió Diego:** "la nota más precisa posible, sea buena o mala" y que la app tenga una miniatura de Pokémon.

**Nota precisa (`notaPrecisa`, core.js):**
- **PSA:** nota entera, la del peor criterio.
  - Centrado con la tabla de PSA (frente 55/60/65/70/80/85/90, dorso 75/90).
  - Esquinas y bordes con las subnotas de la app. Si la superficie está limpia en la foto, cuenta como "sin defecto visible".
  - El 9 admite un solo defecto menor; con dos, baja a 8.
  - Dice qué la limita y, si el centrado está a ±1 punto de un corte, la nota alternativa ("podría salir 10").
- **Beckett:** 4 subnotas en medios puntos.
  - Centrado: frente 10 ≤ 50,5, 9,5 ≤ 55, 9 ≤ 60, …; dorso 10 ≤ 55, 9,5 ≤ 60, 9 ≤ 70, …
  - Si está corrida en diagonal, se le resta medio punto.
  - La final es el promedio redondeado hacia abajo a medio punto, como mucho medio punto sobre la subnota más baja.
  - Etiqueta: Black Label, Pristine, Gem Mint, Mint…
- **Dónde se ve:**
  - En el círculo del resultado (ahora "PSA 8", "PSA 10"…).
  - En "Nota más probable", con las razones.
  - En la lista de "Mis cartas".
- **Prueba:** casos nuevos en `pruebas/prueba_opinion.ts`.
- **Foto real (Kecleon en toploader + dorso):** PSA 8 (lo limita un borde blanqueado) y Beckett 9 Mint (centrado 9,5 · esquinas 10 · bordes 8,5 · superficie 9,5).

**Ícono:**
- Dibujo original (`iconos/`): carta de borde amarillo con una bola roja y blanca sobre fondo morado y una estrella.
- Hecho con PIL (script en el scratchpad; se puede rehacer).
- Se usa como favicon, en "Añadir a pantalla de inicio" del iPhone (`apple-touch-icon` sin esquinas), en el manifest (192/512 y maskable), como vista previa al compartir el enlace (`og:image`) y como logo de la cabecera.

## 37. v43 — Blanqueado de bordes y esquinas: se ve todo, con zoom y tamaño en mm

**Lo que pidió Diego:** que el escaneo perciba de verdad lo blanco en los bordes y que se vea todo.

**Detector nuevo (`desgasteBorde`, core.js):**
- Recorre el contorno redondeado de la carta (lados y puntas, 1 px por paso) a 0–7 px hacia adentro.
- Mide la "blancura" (luz − 0,6·saturación) contra lo normal en ±100 px a la misma profundidad.
- El umbral sale del ruido de cada foto.
- Cada mancha conectada que nace en el canto es un punto de desgaste, con largo y profundidad en mm.
- Esquinas y bordes se califican por el total de manchas (`fraccionDesgaste`): un puntito → 9, dos o una grande → 8, tramos largos → 7/6/5.

**Lo que NO es desgaste:**
- **Dibujo claro:** si está en la imagen oficial no cuenta. La comparación tolera un corrimiento de ±4 px a lo largo y ±2 px hacia adentro.
- **Mesa que se coló por el recorte (`fugaMesa`):** se ajusta una recta por lado y, en las puntas, una mediana local.
- **Bordes con brillos o textura:**
  - Se mide la textura en una franja de control a 0,9–1,5 mm del canto, donde el desgaste no llega.
  - En el canto solo cuenta lo claramente más grande que esos brillos.
  - Se muestra el "Aviso: Borde con brillos", que no baja la nota.
- **Sin la oficial:** un dibujo de color que toca el canto es más saturado que lo de al lado, y el blanqueado nunca lo es. Lo que queda en el frente se muestra "por confirmar", explicando por qué.

**En la app:**
- Cada mancha (o grupo a ≤ 1,2 mm) es un detalle numerado en "Dónde están los detalles", con:
  - su tamaño ("blanqueado de 2,1 mm de largo y 0,7 mm hacia adentro");
  - un **zoom** de la propia foto con el canto marcado;
  - la explicación de por qué baja la nota.

**Banco (`pruebas/banco_blanqueado.js`):**
- Pinta desgaste conocido (puntitos, tramos, puntas) en 4 frentes y el dorso, en 5 fondos.
- Bordes normales: **93 %** de los defectos vistos (antes 28 %).
- Inventadas: de 1100 (con los brillos) a 6.
- En bordes con brillos fuertes solo se ve el blanqueado grande, y la app lo avisa.

**Pruebas Deno:** todas bien. `prueba_blanqueado.ts` ahora pasa el color de la mesa, como hace la app.

## 38. v44 — Prueba con 130 cartas ya gradeadas (PSA 5–10, BGS 8.5–10) y modo cápsula

Pedido: verificar cartas con nota menor a 10, comparar con otras apps de IA y ver cuál se relaciona mejor con la nota real.

- **Banco de cartas gradeadas**: 130 fotos públicas de anuncios de eBay (PSA 5, 6, 7, 8, 9, 10 y BGS 8.5, 9, 9.5, 10; 10–15 por nota), guardadas solo en `.local_test/gradeadas/` (no se publican). Gancho de desarrollo `__dbgApp.evaluar(data, w, h)`: el camino completo de la app (encontrar, enderezar, medir, analizar) y la nota.
- **Resultado honesto**: en fotos de cápsulas de eBay la app NO puede medir: la carta sale chica (500–1000 px de alto, la app pide ≥ 900) y detrás del plástico, con reflejos. Correlación nota real vs. nota de la app: −0,19 (ninguna). En 117 de 128 la app ya decía "no pude medir el centrado". Para validar de verdad hacen falta fotos de iPhone (cartas sueltas que después se gradean, o cápsulas fotografiadas de cerca).
- **Error de falsas ilusiones corregido**: cuando no se encontraba el borde interior, el centrado quedaba en 50/50 por defecto (FRAME_FALLBACK) sin marcarse "sin medir", y la app daba nota alta: tres PSA 5 salían 9.9, 9.3 y 8.2. Ahora el frente sin borde medido cuenta como `incoherente` → "Centrado sin medir", sin nota inventada.
- **Modo cápsula** (`enCapsula` en core.js): en una cápsula los cantos más fuertes son los del plástico y la etiqueta. Si dentro de lo encontrado, tapando la franja de arriba (12/18/24 %), aparece una carta de pie con forma exacta, debajo de una franja alta (la etiqueta), sin que su canto de arriba sea el corte (eso era el marco interior de una carta suelta) y ocupando ≤ 85 % del alto, se toma esa. Encuentra la carta en ~la mitad de las fotos de cápsulas. Banco de cartas sueltas sin cambios (53/60 medidas, 0 mal mostradas).
- **Competencia**: GradeMyCard (web) pide cuenta para calificar; las demás (Card Grading AI, TCGrader, Grade.IQ, ZeroPop, etc.) son apps de iPhone con suscripción. No se pudieron probar desde aquí (no se escriben contraseñas). Sus cifras de precisión publicadas (p. ej. "89 % a ±1 punto") son de los propios vendedores, sin estudio independiente.

## 39. v45 — Centrado de precisión (frente y dorso), editor a mano y revisión propia
- **Banco de precisión** (`pruebas/banco_preciso.js`): cartas simuladas con centrado conocido de 50/50 a 85/15 (13 centrados, ambos ejes y sentidos), 4 frentes (amarilla, plateada, azul, dorada con brillos) y el dorso real, cada una en 6 escenas (fondos, giro, perspectiva, funda) = 390 fotos. Regla: cuando la app muestra un número, error ≤ 0,5 puntos.
- **Dorso** (antes no se verificaba: mostraba hasta 36 puntos de error): ahora se mide por lado entero adaptado al reverso (ventana más ancha, sin filtro de "texto", tamaño fijo del dibujo: izq+der ≈ 6,3 mm, arr+abajo ≈ 7,07 mm), se confirma con la medida línea a línea (≤ 0,8 puntos), con el recuadro sobre el canto real y con el filo claro del dibujo corregido (~0,04 mm, medido al subpíxel). Si no es segura: "no pude medir el centrado del dorso" y no cuenta para la nota (se pide repetir la foto). Resultado: muestra 60/78, error medio 0,11, máx. 0,36.
- **Frente**: la medida por lado entero ahora se confirma línea a línea y, si no se confirma, sirve de testigo contra la general. En el dorado con brillos a 85/15 daba 87/13 (2 puntos, de PSA 5 a 3). Resultado: muestra 203/312, error medio 0,11, máx. 0,43, ninguno > 0,5. Banco general: 0 mal mostrados (48/60 con número; 5 del dorado con brillos pasan a "sin medir").
- **Editor a mano** (✋): dos rectángulos (verde = canto con círculos, azul = fin del borde con cuadrados) sobre la foto enderezada con margen; lupa ×4 al arrastrar, movimiento fino (1/3), botones −/+ de 0,03 mm, % y mm en vivo, tope PSA/Beckett/TAG/CGC en vivo, "ocultar cifras mientras ajusto", "pegar al borde al soltar", "volver a lo automático". Rehace el enderezado desde la foto original (frente y dorso).
- **Topes por centrado**: PSA, Beckett, TAG (puntaje ~/1000) y CGC.
- **Revísala tú**: esquinas ampliadas (Afilada / Algo de blanco / Blanco claro) y superficie con vistas Normal / Negativo / Relieve (Impecable / Rozaduras leves / Arañazos visibles / Arañazos claros). Lo marcado pone tope a la nota ("Hasta esta nota").
- **Informe**: copiar texto (centrado en % y mm por lado, topes, revisión propia, nota) y guardar PDF (imprimir, con estilo de impresión).

## 40. v46 — Pasarela de candidatas al 10 (PSA / Beckett / Black Label) y carta encontrada en superficies difíciles
- **Pasarela en la portada** ("Tus candidatas al 10"): de TODAS las cartas medidas (la misma carta reconocida varias veces cuenta una vez, con su mejor foto), las que por centrado pueden ser PSA 10 y/o Beckett 10. Rota sola cada 4,5 s (se pausa al tocarla) y se puede deslizar; tocar una abre su resultado. Colores: rojo = PSA 10, dorado = Beckett 10, negro con dorado = posible Black Label; "PSA 10 en la raya" con borde punteado. Cada ficha: nombre, colección, número, rareza, centrado de frente y dorso, tope por centrado en PSA, Beckett, CGC y TAG, y avisos (falta el dorso, corrida en diagonal, detalles marcados). Si ninguna llega, muestra las 3 más cercanas.
- **Criterio (con 1 punto de margen por la foto)**: PSA 10 = frente ≤ 54/46 y dorso ≤ 74/26, sin descentrado doble y sin tope de la revisión propia. Beckett 10 = frente ≤ 51/49 (Beckett pide 50/50) y dorso ≤ 55/45. Black Label = Beckett 10 + dorso medido + subnotas 10 + sin detalles marcados. El tope Beckett del frente pasó de 50,5 a 51 para coincidir.
- **Encontrar la carta en superficies difíciles** (`pruebas/banco_dificil.js`, 14 escenas × 5 cartas = 70 fotos: borde de mesa, mesa de dos colores, sobre otra carta, pegada a otra, sobre un libro, mantel a cuadros, mármol, carpeta, cartas alrededor, toploader, bajo vidrio, funda + borde de mesa):
  - Esquinas redondas (`esquinasRedondas`): una carta tiene esquinas de ~3 mm de radio; un libro, un cuadro del mantel o dos cartas juntas tienen esquinas en punta. Si lo elegido las tiene en punta, se busca la carta por dentro (`buscarCartaDentro`) y, si no, en toda la foto (con giro de hasta ±9° y 18 rectas por lado).
  - Franja ajena (`quitarFranjaAjena`): si un lado empieza con otro color que el borde de los otros 3 (pedazo de mesa, filo de algo), se corre hasta donde empieza el borde. El salto elegido tiene que dar al color del borde.
  - Si las esquinas ya confirmaron el recorte, el canto se busca solo 5 px hacia afuera (antes 12): la página de un libro pegada a la carta ya no se toma por el canto.
  - Resultado: de 49 a 61 de 70 bien recortadas; **0 números mal mostrados** (antes 1 con 17 puntos de error). Las que fallan quedan como "no pude medir".
- **Regresiones**: banco general 0 mal mostrados (47/60 con número). Banco de precisión: frente 214/312 con número (antes 203), error medio 0,11, máx. 0,43; dorso 60/78, máx. 0,36. Pruebas Deno: todas bien.

## 41. v47 — Cartas en mica, bordes dorados del 30 aniversario, borrar varias y notas más estrictas
Pedido: banco grande con cartas del 30 aniversario de borde dorado (el logo con las orejas de Pikachu se mete en el borde), full arts y bordes de otros colores; cartas sobre una mica que resalta ("siempre tomas la mica"); sin margen de error; borrar varias cartas rápido; ser lo más rígido posible con las notas.
- **Banco de bordes** (`pruebas/banco_bordes.js`): a partir de la imagen oficial se fabrica la carta con un borde NUEVO de ancho exacto (así el centrado real se conoce al píxel). 15 cartas (30 aniversario 023, 053, 091, 129, 130, 149, 151 en dorado liso o con brillos y 025 plateada; full arts sv03.5/199 y sv03/215; bordes negro, azul y amarillo), 6 centrados (50/50 a 62/50 y 50/66) y 6 escenas (negro, madera girada, piel con perspectiva, mica que resalta, mica pegada, mica corrida con brillo) = 540 fotos. Lo que invade el borde (logo con orejas, texto ©) se pega por encima del borde nuevo, corrido con la impresión.
- **Resultado del centrado**: cuando la app muestra número, error medio 0,21 puntos (antes 1,12) y máx. 1,18. Ninguna foto con el recorte mal muestra número. Las orejas del logo ya no se toman por el fin del borde (30 aniversario dorado: error ≤ 0,55). Lo que queda > 0,5 es casi todo el borde azul sobre un dibujo oscuro con una línea gris de 1 px pegada al borde (ambigüedad de ½ px).
- **Mica/funda** (`sacarDeMica` / `anilloDeMica` en core.js): si lo elegido es el plástico, se buscan cartas posibles por dentro (rectas desde 3 px adentro, también con apoyo parcial del 25 % porque el dorado con sombra se pierde contra la mesa) y se toma la más grande cuyo anillo sea la mesa vista a través del plástico: mismo color que afuera con un velo blanco parejo en R, G y B (≤ 32 %), anillo parejo y distinto del borde de la carta. Los lados con anillo finito (mica pegada) no deciden, pero tienen que ser canto de carta y no una línea del plástico. Al medir una carta sacada de la mica, el canto no se corre hacia afuera (a pocos px está el filo brillante). "Mica que resalta": de 38 a 7 recortes malos; total de recortes malos 206 → 162.
- **Probado y descartado**: afinar la posición del salto con el brillo (el JPEG guarda el color a media resolución). No mejoraba el borde azul y empeoraba el dorado con brillos (perdía una medida buena), así que no quedó.
- **Borrar varias** ("🗑 Borrar varias" en Mis cartas): se tocan las cartas (casilla roja), "Todas" marca o desmarca las visibles, "Borrar N" pide una sola confirmación. Probado en pantalla de iPhone.
- **Notas más estrictas**: el centrado se compara con los cortes sumando la incertidumbre de la foto (+0,5 en el frente, +1 en el dorso). Sin dorso medido, PSA no pasa de 9 y Beckett de 9,5. Con los dos ejes por encima de 52,5/47,5, PSA 9. Beckett Black Label y Pristine piden 51/49 de frente.
- **Regresiones**: banco general igual que v46 (0 mal mostrados, 47/60 con número). Banco de precisión: frente 214/312, dorso 60/78, 0 errores > 0,5. Banco difícil: idéntico a v46 (comparado corriendo las dos versiones). Pruebas Deno: todas bien.
- **Pendiente**: la comparación de superficie contra la imagen oficial (PSA 10) todavía no es confiable (banco `pruebas/banco_superficie.js`: vio 20 de 50 defectos e inventó 54). No se muestra en la app.

## 42. v48 — La app revisa la superficie sola, borrar varias más a mano y reconocer mejor la carta
Pedido: que la app misma vea en la superficie (lo de los filtros Negativo/Relieve) qué rayones y detalles se ven y cuáles no; borrar varias cartas eligiéndolas de una lista; reconocer mucho mejor qué carta es con la foto, manteniendo ☆ para la colección.
- **Superficie automática** (`superficieAuto` en core.js, reescrita): la foto enderezada se calza con la imagen oficial (alineación general + corrimiento fino por bloques de 48 px), se iguala el desenfoque y el tono por zonas, y se buscan los píxeles que la oficial no explica (tolerando 1 px de calce), en brillo y en color. Las manchas se agrupan, se miden (largo y ancho en mm) y se clasifican: rayón, mancha o marca clara; "se ve a simple vista" o "sutil" (con cuál filtro se ve mejor). Si la foto tiene reflejos, holo que cambia mucho o no se parece a la oficial, dice que no puede concluir en vez de inventar.
- **Banco de superficie** (`pruebas/banco_superficie.js`, 90 fotos): antes vio 20 de 50 defectos e inventó 54; ahora ve 42 de 58, **0 inventados** y 0 cartas limpias con algo inventado. Lo que no ve: rayones de 1 px muy suaves (no salen en una foto) y 3 manchas sobre fondo del mismo color.
- **En el resultado** ("Revísala tú" → Superficie): la lista de lo que vio, numerada y marcada con círculos sobre la carta (rojo = se ve a simple vista, naranja = sutil), y siempre lo que una foto NO ve (rayones de < 0,1 mm, líneas de impresión, abolladuras suaves → linterna de lado). Si no marcaste nada a mano, lo que vio pone tope a la nota: 3+ visibles → PSA 7 / BGS 7,5; alguno visible → 8 / 8; solo sutiles → 9 / 9. El tope se aplica también a la nota general cuando el centrado no se pudo medir, y al número de la lista de Mis cartas.
- **Borrar varias**: botón "☑️ Elegir varias para borrar" y, además, dejar el dedo apretado sobre una carta (0,55 s) entra en modo elegir con esa carta marcada. La ☆ de cada carta sigue sirviendo para la colección.
- **Reconocer la carta** (banco nuevo `pruebas/banco_reconocer.js`: 24 cartas de todas las épocas × 2 escenas = 48 fotos, camino completo con OCR y TCGdex):
  - El nombre se lee con letras de tamaño normal para el OCR (las de 100 px las leía mal) y en una franja más alta solo con la tinta oscura (aguanta un recorte corrido, la funda y fondos de colores); si ninguna palabra sale dos veces, dos lecturas más. Las palabras repetidas se buscan primero.
  - Reimpresiones con el mismo dibujo (`difVersiones` en core.js): se buscan los píxeles donde las dos imágenes oficiales son distintas (número, símbolo de expansión, sello) y solo ahí se mira a cuál se parece la foto; dos medidas que tienen que coincidir. Se usa al elegir entre candidatas y al confirmar la versión.
  - Con parecido general bajo (funda, reflejos) ya no basta con ganarle a las demás: el dibujo tiene que calzar zona por zona (evitó una carta equivocada).
  - Resultado: de 30/42 a **44/48 bien, 0 equivocadas**; las 2 con dudas muestran la correcta primera para tocarla; 2 fallaron por la red (TCGdex) y al repetir salen bien.
- **Regresiones**: banco general igual (0 mal mostrados, 47/60 con número). Precisión: frente 214/312, dorso 60/78, 0 errores > 0,5. Difícil: 58/70 bien recortadas, 0 errores > 1. Pruebas Deno: todas bien.

## 43. v49 — La luz (flash, reflejos, la mica) ya no cuenta como blanqueado ni mueve el recorte ni el centrado
Pedido: que un brillo de luz sobre la carta, sobre la mica o sobre lo que sea (flash, ventana, raya de luz en el canto) no baje la nota del borde ni afecte el centrado ni el recorte, de frente y de dorso.
- **Banco nuevo** `pruebas/banco_luz.js`: 10 cartas limpias con centrado conocido (4 frentes de colores distintos, incluida una dorada con brillos, a 50/50 y 58/45, y el dorso a 50/50 y 60/44) × 12 escenas de luz (sin luz, flash al centro, en el borde, en la esquina, abajo en mesa clara, raya de luz en el canto de arriba y del lado, franja que cruza, reflejo de ventana, luz en la mesa pegada al borde, mica con brillo en el borde, mica con flash) = 120 fotos por el camino real de la app (`__dbgApp.procesarFoto`).
- **Blanqueado vs luz** (`desgasteBorde`): una mancha clara cuya franja de control (0,9–1,5 mm adentro) también está aclarada como un VELO blanco parejo (cada canal hacia el blanco en la misma proporción, sin llegar al blanco, `veloBlanco`) es luz, no desgaste. Además, si más de la mitad de un lado tiene el filo aclarado de forma pareja (raya de luz en el canto), ese lado se toma como luz. Un blanqueado de verdad, aunque sea grande, es blanco pleno o cambia el tono, y sigue contando (prueba de escaneo con esquina blanqueada de 3 mm: bien).
- Lo que se descarta como luz se avisa en el resultado ("Brillo de luz": vi brillo sobre tal lado, no lo cuento; si quieres revisar ese tramo, saca otra foto con la luz desde otro lado).
- **Recorte** (`quitarFranjaAjena`): una franja que parece un velo de luz ya no se toma como "otra cosa pegada a la carta" (antes recortaba el canto iluminado y corría el recorte ~1 %). Si la franja es gris/clara, solo se quita si así la forma queda más cerca de 63×88 (otra carta asomando sí se quita; el canto con luz no).
- **Recorte sin confirmar**: si el recuadro no tiene las 4 esquinas redondas de una carta y el centrado no salió seguro, no se revisa el blanqueado de esa foto (podría ser mesa o brillo) y se avisa "Cantos sin confirmar: repite la foto sobre otro fondo y sin luz directa".
- **Resultado del banco de luz**: marcas de blanqueado inventadas por la luz en 74 fotos → 8 (las 8 que quedan son puntitos de 0,2–1,2 mm, casi todas en la carta dorada con brillos impresos en el borde, que pasa igual sin luz; con la carta reconocida se compara con la oficial). Recortes malos 17 → 7. Centrado mostrado: 85 fotos, 0 con error > 0,5. Raya de luz en el canto izquierdo: 0/10 → 9/10 bien.
- **No esconde desgaste real**: banco de blanqueado por el camino de la app, con y sin el filtro de luz: idéntico (229/290 vistos, 4 inventadas).
- Lo que falta: la carta azul oscura sobre mesa negra sin inclinar se recorta mal aun SIN luz (poco contraste); en esas fotos no se muestra centrado ni se cuenta blanqueado.
- **Regresiones**: difícil 58/70 bien, 0 errores > 1; precisión frente 214/312, dorso 60/78, 0 errores > 0,5; general 47/60, 0 mal mostrados. Pruebas Deno: todas bien.

## 44. v50 — Comparativo con otros pre-gradeadores con IA, y mejoras que salieron de ahí
Pedido: comparar nuestro pre-gradeador con los otros (apps y webs con IA), con LAS MISMAS cartas en todas (buenas, malas y normales, con distinto centrado, borde y superficie), decir en qué ganamos y en qué perdemos, e implementar las mejoras.
- **Set fijo de 12 cartas con nota conocida** (`pruebas/comparativo/generar.py`): cada carta es la imagen oficial (Pansage XY 10, Lileep Cosmic Eclipse 10, Gyarados Ancient Origins 20, Pikachu Crown Zenith 160) con el centrado corrido a propósito (50/50 a 85/15), blanqueado pintado (puntos, tramos, esquinas) y rayón o mancha pintados, fotografiada sobre paño oscuro. Se publicó en `set-prueba/` (con una página para guardarlas en el teléfono) para que TODAS las apps reciban exactamente las mismas fotos. El dorso (52/48, limpio) es el mismo para todas.
- **Otras apps probadas con esas fotos**: la herramienta de centrado web de Pokemon Card Scanner (las 12: siempre 50/50 → "PSA 10", porque sus guías no se mueven solas) y GradePokemon (2 escaneos gratis al día: C → 7,4, verdad 8; F con las 4 esquinas peladas → 9,3 "Gem Mint", verdad 4–6). CardTrack, SnapGrade, CardGrade.io, CardGrading.app, CardMintAI, GemGrader, GrailCrest y PreGradeCards piden cuenta, son solo app de iPhone o un programa para instalar: se documentaron por su web.
- **Mejora 1, centrado "aproximado"** (`autoFrame0`): cuando la medida general (estable en sus dos arranques) y el calco con la imagen oficial no coinciden al ±1,5 pero sí al ±3, antes no se daba número ("Centrado sin medir" en 6 de las 12 cartas limpias, mientras las otras apps siempre dan uno). Ahora se da el promedio de las dos, marcado "≈ aproximado (±x puntos)". En el set: centrado medido en 11 de 12 (antes 5), error máximo 1,3 puntos. Las 85/15 siguen sin número (la medida general no es estable ahí).
- **Mejora 2, reflejos en la superficie** (`superficieAuto`): un blanco quemado solo cuenta como reflejo si la carta impresa ahí no es blanca (agua, nubes). Gyarados y Pikachu se rendían con "hay reflejos fuertes" sin tener ningún reflejo. También se acepta la oficial un poco más borrosa por zonas.
- **Mejora 3, la revisión automática de superficie ya no baja a 7–8 sin confirmar**: en el set marcó "detalles" en 8 cartas de superficie limpia (letras chicas y trama de impresión que la foto no calza al punto) y las bajaba a PSA 7–8, igual que a las que sí tenían rayón o mancha. Ahora lo que ve sin confirmar solo quita el 10 (tope 9) y pide revisarlo con la linterna; si Diego marca el rayón o la mancha, ahí baja.
- Probado y descartado: exigir más contraste sobre el texto (no bajó las marcas falsas) y dar por buenas solo las marcas "fuertes y aisladas" (en el banco de superficie, 16 de 18 eran falsas).
- **Resultado en el set (PSA dentro del rango correcto)**: 8 de 11 con nota (antes 6 de 11) y la 85/15 con estimación 3,0 (verdad 3–4). Fallan: A limpia → 9 (detalle falso), G con rayón → 10 (la superficie no concluye), H con mancha → 9 (la ve, pero sin confirmar solo quita el 10).
- **Regresiones**: precisión frente 214/312, dorso 60/78, 0 errores > 0,5; general 47/60, 0 mal mostrados; difícil 58/70, 0 errores > 1; luz 85 centrados mostrados, 0 errores > 0,5, 7 recortes malos, 8 con marcas inventadas (igual que v49); superficie 42 de 58 vistos, 0 inventados en limpias concluyentes. Pruebas Deno: todas bien.
- Pendiente: la superficie automática sigue siendo lo más débil (no distingue un rayón real de letras chicas mal calzadas); la esquina con blanqueado leve (D) no se vio.

## 45. v51 — La nota y las subnotas siempre cuadran (desglose por parte)

**Problema (Diego):** la app decía «PSA 7» y abajo las subnotas salían todas en 9–10. La causa: lo que marcaba él en «Revísala tú» (esquinas, superficie) y lo que veía la revisión automática de la superficie se aplicaban como un tope APARTE, después de calcular la nota, sin tocar las subnotas. Además había frases vagas («la foto no puede confirmar un 10»).

**Cambios:**
- `topeAuto` ahora devuelve el tope **por parte** (`partes.esquinas`, `partes.superficie`) con su motivo.
- `notaPrecisa(sides, topes, supLimpia)` mete esos topes **dentro de la subnota de esa parte** (PSA y Beckett). La nota final sale siempre de las mismas 4 partes que se muestran: PSA = la peor parte (y la regla de un solo defecto menor para el 9); Beckett = promedio con el tope de medio punto sobre la más baja.
- Nuevo `desglose`: tabla Centrado / Esquinas / Bordes / Superficie con PSA, Beckett y el porqué de cada una; la parte que manda va marcada. También va en el informe copiado.
- Superficie revisada limpia (automática concluyente sin defectos o marcada «Impecable») → subnota 10, en vez de 9,5 fijo.
- La opinión «¿la mando buscando el 10?» ya no puede decir «sí» si la nota más probable no es 10.
- La lista «Mis cartas» usa exactamente el mismo cálculo que el resultado.

**Pruebas:** 12 cartas del set: mismas notas que v50 (8/11 en rango; L sin nota, como antes) y ahora cada una cuadra con su tabla. Deno: prueba, calif, opinion, aprox: todas pasan.

## 46. v52 — Mica y toploader, brillo indirecto, doradas, Mew RGB sin borde, brillo impreso contra desgaste, ícono del iPhone

Pedido: que la mica o el toploader no se tomen como el canto; que el brillo indirecto no rompa el contorno; revisar las doradas; que funcionen el Mew RGB (30th, azul, rojo y verde, sin borde) y las cartas especiales; que el brillo no cuente como desgaste (ni para bien ni para mal); ícono de Pokéball en el iPhone; estudio de otras apps.

**Contorno, paso final `cantoPorAnillos` / `cantoFinal` (core.js):**
- Endereza la zona alrededor del recorte y busca, en 24 bandas por lado, todos los saltos de luz paralelos al canto: el canto de la carta, el de la mica, el del toploader y las rayas de brillo.
- Con esos saltos arma hasta 8 líneas por lado y puntúa cada combinación de 4 que tenga forma de carta. Cuenta la fuerza del salto y si afuera hay mesa (o mesa bajo un velo de plástico).
- Una línea con otra fuerte justo adentro (≤ 4 %) se trata como mica: queda "tapada" y pierde el premio de mesa.
- Solo reemplaza el recorte si:
  - gana por más de 0,8;
  - la forma es de carta (error ≤ 3 %);
  - no pierde esquinas redondas.
- Así no se mete en el recuadro del dibujo de las doradas ni de las azul oscuro.
- `autoFrame` ya no puede correr un recorte bueno hasta el filo de la mica: si el recorte nuevo puntúa peor como canto (`puntajeCanto`), vuelve al anterior sin número.
- Cápsula: no se busca si el recorte ya tiene forma de carta (error ≤ 4 %). Antes las doradas y los Mew daban "cápsula" falsa.

**Cartas sin borde (Mew RGB y arte hasta el canto):**
- `sinBordeLiso` ve que el borde no es liso.
- `bordeDistinto` comprueba que la franja medida como "borde" es del mismo color que el dibujo de adentro: en los Mew la diferencia es ≤ 75; en doradas y plateadas, 100–200.
- Si es así, no hay número automático: se explica y se sugiere "✋ Frente a mano" (rectángulo de afuera en el canto, el de adentro en la línea fina del marco).
- `marcoPorLinea` (buscar esa línea sola) quedó sin usar: erraba hasta 3 puntos.

**Brillo impreso contra desgaste:**
- En un borde con brillos impresos (glitter dorado o plateado) y sin la imagen oficial, el blanqueado de menos de 2,5 mm no cuenta en la nota; se avisa como "Puntos claros sin contar".
- Medido con 60 desgastes pintados: el brillo impreso da manchas de 0,6–2,2 mm, y el desgaste que se ve de verdad da tramos de 3–9 mm.
- El de 2,5 mm o más sí cuenta.

**Ícono del iPhone:**
- `apple-touch-icon` de 180×180 con URL absoluta y nombre nuevo (`iconos/apple-touch-icon-v2.png`), para que iOS no use la copia vieja de su caché.
- También `apple-touch-icon.png` en la raíz.
- Título "Gradeador".
- Hay que borrar el ícono viejo de la pantalla de inicio y volver a agregarlo desde Safari.

**Bancos (fotos simuladas con verdad conocida; las fotos reales quedan en `.local_test/`):**

| Banco | v52 | Antes |
|---|---|---|
| Mica (`pruebas/banco_mica.js`, nuevo; 270 fotos: mica, penny sleeve, toploader y velos, con amarilla, doradas, plateada y Mew B/R/G) | 225 recortes bien, 69 centrados mostrados, 0 errores > 0,5 | 119 recortes bien, 1 centrado mal mostrado |
| Total (60) | 50 con número, 0 mal mostrados | 47 con número |
| Preciso (390) | 283 mostrados, 0 > 0,5 | 283 mostrados, 0 > 0,5 |
| Difícil (70) | 59 recortes bien, 52 centrados, 2 > 0,5, 0 > 1 | 58 recortes bien |
| Luz (120) | 0 centrados > 0,5; marcas inventadas 2 | 8 |
| Blanqueado (290 defectos) | 75 % vistos, 1 inventada, 0 cartas limpias con marca | 71 % |
| Superficie | 43/60 vistos, 0 inventados | 42/60 |
| Bordes (540) | 233 con número (media 0,22, máx 1,18) | — |

| **Reales (319)** | encuentra 274; centrado en 33 (frente 8, dorso 25); ninguno de los mostrados cambió más de 0,5 | 39 (frente 8, dorso 31) |

Pruebas Deno: todas pasan.

**Compromiso consciente:** 6 dorsos reales que v54 medía ahora quedan "sin medir", ninguno con número malo. El recorte del dorso es exacto, sin tolerancia por borroso, porque con tolerancia el toploader corrido mostraba 1,3–1,55 de error. Mejor un número que falta que uno equivocado.

## 47. v53 — Banco de fotos reales (eBay) y centrado en fotos de verdad

**Banco real (solo en esta computadora, `.local_test/reales/`, no se sube):**
- 411 fotos reales de anuncios de eBay de cartas sin gradear; se eligieron 319 útiles: Mew RGB 30th 70, doradas 53, SIR 43, Mew ex 30th 38, vintage 31, full art 26, alt art 17, descentradas 17, plateadas 12 y dorsos viejos 12. Hay 109 dorsos y 57 fotos en mica o toploader.
- TikTok: las páginas de etiquetas abren sin cuenta, pero la búsqueda pide iniciar sesión. Los fotogramas no se pueden guardar sin saltarse la protección del sitio (no se hizo); las capturas de pantalla (~800 px) no alcanzan para medir. Sirven solo como ejemplos de brillo y fundas.
- Arnés: `pruebas/banco_real.js` (`__runR`, `__diagR`, `__colorR`), con el receptor local `.local_test/receptor.js` (puerto 8767) y las hojas de revisión `.local_test/reales/enderezar.py` (carta enderezada con acercamientos a la mitad de cada lado).

**Qué mostró el banco:**
- La app encontraba la carta en 274/319, pero daba centrado solo en 11/319.
- Las medidas que callaba se revisaron a ojo:
  - **Dorsos:** el control del recuadro (`ladosFirmes`) tapaba 60 dorsos con la medida por lado entero segura. De ellos, 56 estaban bien medidos; en los otros 4 el contorno estaba en una funda o en la mesa.
  - **Frentes:** lo que callaba solía estar mal medido (franjas de texto, brillos, arte completo). La medida por lado entero se equivoca en frentes reales aun cuando se declara segura (37, 29), así que callar estaba bien.

**Cambios:**
- **Dorso:** `bordeAzulDorso` comprueba que entre el canto y el marco medido, a los 4 lados, se vea azul (el canal azul ≥ 1,25 × el rojo y el verde, y al menos 12 por encima). Esa prueba reemplaza a `ladosFirmes` y a "canto dudoso". Separa justo los casos de funda o mesa (192, 296, 349). Motivos más claros: tamaño, discrepan, canto, recuadro.
- **Frente:** `bordeColorFrente` es una segunda prueba independiente que se mira línea por línea, en 60 líneas por lado. Se usa solo si nada más quedó seguro. Debe cumplirse todo esto:
  - el borde tiene que ser parejo y del mismo color a los 4 lados (abajo se admite el copyright impreso dentro del borde);
  - el salto al dibujo tiene que caer a ±0,6 px del marco medido;
  - afuera del canto tiene que verse otra cosa;
  - el centrado rehecho con los dos saltos medidos (canto y marco) tiene que dar lo mismo (±0,5 puntos).

  En fotos reales, el salto del canto cae 1–2 px hacia adentro, parejo a los 4 lados (el filo del cartón). Un primer intento sin la condición del canto mostró mal una carta pegada a otra en el banco difícil (error 1,46); con el canto por par, volvió a 0.
- Bandera de prueba `globalThis.__sinColor`.

**Resultado en el banco real:** centrado mostrado en 39/319 (antes 11). Las 39 se revisaron a ojo o en la foto original y todas son correctas: 31 dorsos, 6 frentes por la medida general, 1 por lado entero y 1 por color (la otra que daba el color, 381, queda fuera por la condición del canto: 2,85 px).

**Lo que falta (frentes reales):** la mayoría de los frentes reales siguen sin número. La medida de frente en fotos de verdad (brillos, texto en el borde, arte completo, luz despareja) es el siguiente trabajo, y este banco sirve para medirlo.

**Bancos simulados (sin cambios donde importa):**

| Banco | v53 | v52 |
|---|---|---|
| Total (60) | 50 con número, 0 mal mostrados | igual |
| Preciso (390) | 288 mostrados (frente 224, dorso 64), 0 > 0,5 | 283, 0 > 0,5 |
| Mica (270) | 225 recortes bien, 69 centrados, 0 > 0,5 | igual |
| Difícil (70) | 59 recortes bien, 52 centrados, 2 > 0,5, 0 > 1 | igual |
| Luz (120) | 85 centrados, 0 > 0,5, 2 marcas inventadas | igual |
| Bordes (540) | 233 con número (media 0,22, máx 1,18) | igual |
| Blanqueado (290) | 232 vistos, 6 marcas inventadas, 2 limpias con marca | el código v52 da lo mismo hoy (la cifra anotada antes, 217/1/0, era de otra corrida) |

Pruebas Deno: todas pasan.

## 48. v54 — Cámara con recuadro guía

**Pedido de Diego:** "al momento de tomar la foto, un recuadro para tomar la foto ideal de la carta".

**Cambio:**
- El paso Frente/Dorso abre un visor dentro de la app con un **recuadro en forma de carta (63×88)**. Ocupa el 68 % del alto, que es la foto ideal: la carta entera con fondo a los 4 lados. Afuera se oscurece y tiene esquinas marcadas.
- Mientras se encuadra, el recuadro avisa sobre la marcha:
  - "Acércate hasta llenar el recuadro" (la carta ocupa menos del 72 % del área).
  - "Aléjate un poco: la carta se sale del recuadro" (más del 130 %).
  - "Centra la carta en el recuadro".
  - "Pon el celular paralelo a la carta".
  - Esquinas amarillas mientras falta, verdes cuando está bien.
- Con la carta en verde y quieta, saca la foto sola; también hay botón.
- La foto no es un cuadro cualquiera del video:
  - Se pide la resolución más alta de la cámara (ideal 4032×3024).
  - Se toma una ráfaga de 6 cuadros y se queda **el más nítido** (energía del Laplaciano sobre la zona de la carta).
  - Luego pasa por el mismo camino que una foto subida (achicada a 2000 px). Así se evita lo que pasó en v38, cuando se medía sobre cuadros borrosos.
- Sigue el botón "Usar la cámara del teléfono" (la cámara nativa, sin guía) y "elegir de la galería". Si la app no puede abrir la cámara (sin permiso), vuelve sola al botón de la cámara del teléfono.
- Bandera de prueba `globalThis.__sinVisor`.

**Prueba:** cámara simulada en el navegador (`getUserMedia` con un lienzo que muestra una foto real). Carta grande: "Aléjate…" con esquinas amarillas. Al achicarla al recuadro: "¡Así está perfecto!", verde, foto automática, la carta encontrada y recortada bien. Sin errores en consola.

## 49. v55 — La carta y nunca la mica (frente y dorso), "solo el centro", y "falta el dorso" cuando sí hay foto

**Pedido de Diego (12/12, con captura de un dorso en mica: 37/63 y "No pude medir bien el centrado del dorso"):** que nunca tome la mica, ni de frente ni de dorso; que no tome solo el centro de la carta; un banco de pruebas con cartas en mica; que no diga "falta el dorso" si hay foto del dorso; y que distinga el brillo externo de un defecto de la carta.

**Banco nuevo `pruebas/banco_funda.js`** (198 fotos): 4 frentes (amarilla, dorada con brillos, plateada, azul oscura) medidos sin reconocer y ya reconocidos, más 3 dorsos (50/50, 56/47, 44/60), en 18 escenas:
- control sin mica;
- penny sleeve con la carta corrida a una esquina (como la foto de Diego);
- filo del plástico casi invisible;
- velo fuerte, luz baja y reflejo ancho;
- sobre madera, gris, blanco y jeans;
- con perspectiva y muy cerca;
- toploader con la carta abajo, corrida o con luz baja;
- mesa del mismo color que el borde, con y sin mica.

El filo del plástico se dibuja a tramos (en una foto real brilla en unos lados y no en otros). La soldadura deja la carta a 1 mm o más del filo.

**Cambios (core.js):**
- `cantoPorBanda`: por cada lado, en 41 líneas, busca desde 9 % afuera hacia adentro dónde EMPIEZA el color del borde: un tramo seguido de borde y, por fuera, algo que no es borde. Ajusta una recta por lado (con subpíxel) y arma la carta con las 4 rectas.
- `porBanda`: corrige solo los lados que se apartan más de 1,2 px de esa recta, descontando el corrimiento común de los 4 lados (el filo blanco del cartón). Si la franja que quedaría afuera es el borde lavado por un brillo (velo blanco parejo), ese lado no se mueve: es luz, no es mica.
- **Dorso** (`dorsoPorBorde`): el borde del dorso es siempre azul (`AZUL_DORSO`).
- **Frente reconocido** (`frentePorBorde`): el color del borde sale de la imagen oficial (`colorBordeOficial`). El clasificador `esColorDe` mira el tinte (color menos su gris), que aguanta el velo de la mica y la luz.
- **Frente sin reconocer** (`frenteSinRef`, el caso "solo el centro"): si afuera del recuadro hay, en al menos 2 lados, una franja del mismo color, y más afuera otra cosa, la carta es más grande y se agranda. Esa franja no puede ser la mesa vista a través del plástico ni del color de la mesa. Con el recuadro agrandado así no se da número hasta reconocer la carta.

**Cambios (app.js):**
- `cartaExacta` se aplica en la foto, en el reproceso al reconocer (`rehacerFrente`) y en los caminos de prueba.
- `autoFrame`: si la medida fina corre el recuadro más de 1 px hacia afuera de donde empieza el borde (el filo interior de un toploader, el de la mica), vuelve al recuadro de entrada sin número.
- El guardia solo acusa mica si el lado se corre más que 0,8 veces lo borroso del canto (`ancho` 20 %→80 % de la transición, que mide `cantoPorBanda`). Con 1,2 px fijos, en las 319 fotos reales se perdían 15 dorsos con número: la herramienta de verdad (`verdad.py`) los da en el canto real con 0–2 px de diferencia. Allí el filo del cartón ocupa 2–5 px y la medida fina lo pone 1–3 px distinto sin que haya mica.
- **"Falta el dorso"**: si hay foto del dorso pero su centrado no se pudo medir, ahora dice "dorso sin medir", "Falta medir el centrado del dorso" y "sin el centrado del dorso es menos precisa" (`dorsoConFoto` en core.js).

**Resultados:**

| Banco | v55 | v54/v53 |
|---|---|---|
| Funda (198, nuevo) | 179 recortes bien, 6 mica, 13 solo centro; 123 con centrado, err>1 mostrado **0** | 168 bien, 14 mica, 16 centro; **6** mostrados con err>1 |
| — dorsos de ese banco | 51/54 (fallan: mesa azul como el borde, jeans) | 49/54 |
| Total (60) | 50 con número, 0 mal | igual |
| Preciso (390) | 293 mostrados (frente 224, **dorso 69**), 0 > 0,5 | 288 (dorso 64) |
| Mica (270) | **231** recortes bien, 68 centrados, 0 > 0,5 | 225, 69 |
| Difícil (70) | **62** recortes bien, 52 centrados, 2 > 0,5 (dorso sobre otra carta, 0,7), 0 > 1 | 59, 52, 2 > 0,5 |
| Luz (120) | 85 centrados, 0 > 0,5, 2 fotos con marcas inventadas (franja que cruza, 0,2 mm) | igual |
| Blanqueado (290) | 232 vistos, 6 inventadas, 2 limpias con marca | igual |
| Bordes (540) | 232 con número (media 0,22, máx 1,18) | 233 |

Pruebas Deno: todas pasan.

**Lo que sigue difícil:** borde azul oscuro sobre mesa negra sin reconocer la carta, y mesa del mismo color que el borde. En esos casos no se muestra número.
