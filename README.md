# Pre-gradeador de cartas Pokémon (uso personal)

Estimación orientativa del estado de una carta a partir de fotos. **No reemplaza a PSA, BGS ni CGC.**

## Privacidad

- Las fotos se procesan solo en el navegador. No se suben a ningún servidor ni se guardan en disco.
- Los resultados se guardan en el almacenamiento local de cada navegador.
- El buscador de cartas consulta la API pública de pokemontcg.io solo con el texto que escribes.

## Uso

- `index.html`: versión de computadora.
- `movil.html`: versión de celular. Puedes añadirla a la pantalla de inicio desde el navegador.

La cámara requiere HTTPS (o `localhost`).

## Requisitos de calificadoras

Los requisitos de PSA y Beckett están marcados como **provisionales**: se tomaron de fuentes de terceros porque las páginas oficiales no pudieron consultarse. Revísalos antes de confiar en ellos.

## Pruebas

`core.js` incluye funciones puras que se pueden probar con Deno o Node. Las pruebas usadas durante el desarrollo cubren el enderezado, las medidas de centrado, el control de calidad, el veredicto, los requisitos de PSA y Beckett, y el buscador.
