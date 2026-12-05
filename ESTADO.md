# Estado del proyecto: pre-gradeador Pokémon

Pega este documento al inicio de un chat nuevo para continuar.

## Qué existe
- App web (sin servidor, las fotos no salen del navegador):
  - Computadora: https://nadiemasquediego123-commits.github.io/pregradeador/
  - Celular: https://nadiemasquediego123-commits.github.io/pregradeador/movil.html
- Repositorio: github.com/nadiemasquediego123-commits/pregradeador (rama main)
- Funciona: captura de foto completa, detección de esquinas arrastrables, buscador por nombre y luego por impresiones (API pokemontcg.io), cálculo PSA y BGS por separado, nota aproximada con decimales, exportar JSON/CSV.
- Worker de IA (carpeta worker/): subido pero NO desplegado. Requiere clave de API de pago. Decisión: no usarlo porque quieres algo gratis.

## Umbrales de calificación (provisionales, de fuentes de terceros)
- PSA 10: frente ≤55/45, dorso ≤75/25. PSA 9: frente ≤60/40, dorso ≤90/10. PSA 8: frente ≤65/35, dorso ≤90/10.
- BGS Black Label 10: frente 50/50, dorso 55/45 (tabla que el usuario pegó; origen no verificado).
- BGS Pristine 10: frente 50/50, dorso 55/45 (tabla del usuario); regla de subgrados (3 en 10 y 1 en 9.5) sin verificar.
- BGS 9: frente ≤60/40, dorso ≤65/35.
- PSA y Beckett bloquean el acceso automático (403). Sin su texto oficial no se puede confirmar nada.

## Pruebas
- Scripts de prueba en la carpeta temporal de la sesión (prueba.ts, prueba_calif.ts, prueba_aprox.ts, prueba_enc.ts). Pasan, salvo que la API de cartas responde 500 a ratos.
- No probado en navegador real con cámara ni con una carta real.

## Investigación en curso (skill de gradeo)
- yt-dlp instalado (pip). Node.js 26 y Playwright con Chromium instalados.
- Subtítulos en inglés de 65 videos de YouTube descargados (22,3 h de 24,5 h buscadas). Carpeta: C:\Users\nadie\subs_test\subs (117 archivos .vtt).
- Faltan ~78 h para llegar a 100 h: recorrer canales completos (Legend of Luke, Fredy Cards, Slabnomics, Sports Card Investor, Pokemon Classics...). Los subtítulos en español dan error 429.
- TikTok e Instagram: pendiente; el usuario va a iniciar sesión él mismo en una ventana de Playwright.
- Pendiente: workflow de investigación, auditorías en Opus (dos pasadas), prototipos de diseñadores (creativo, UI, UX), y que el usuario apruebe cada etapa antes de avanzar.

## Decisiones del usuario
- Idioma: español siempre.
- No pagar API: solo tokens de la aplicación.
- Orquestación con Workflow (autorizado una vez, para la investigación).
- Quiere que el criterio de gradeo se base en una skill construida con investigación.
- Quiere que cada etapa se le pregunte antes de avanzar.

## Próximo paso
1. Terminar de descargar subtítulos hasta ~100 h (canales completos).
2. Luego: TikTok/Instagram con sesión del usuario en Playwright.
3. Luego: workflow de investigación → auditoría Opus ×2 → diseños → revisión del usuario.
