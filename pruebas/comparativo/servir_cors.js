// Sirve .local_test/comparativo con CORS (solo desarrollo, solo localhost): para subir las MISMAS fotos
// del set a los pre-gradeadores web desde el navegador. Uso: node pruebas/comparativo/servir_cors.js
const http = require('http'), fs = require('fs'), path = require('path');
const DIR = path.join(__dirname, '..', '..', '.local_test', 'comparativo');
http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Allow-Headers', '*');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  // puente: una página que manda la foto pedida a la ventana que la abrió (postMessage no lo frena el CSP)
  if (req.url.startsWith('/puente')) {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    return res.end(`<script>window.addEventListener('message', async e => { const b = await (await fetch('/' + e.data + '.jpg')).arrayBuffer(); e.source.postMessage({ n: e.data, b }, '*', [b]); }); (window.opener || window.parent).postMessage('puente-listo', '*');</script>`);
  }
  const f = path.join(DIR, path.basename(decodeURIComponent(req.url.split('?')[0])));
  if (!f.startsWith(DIR + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.json') ? 'application/json' : 'image/jpeg' });
  fs.createReadStream(f).pipe(res);
}).listen(8766, '127.0.0.1', () => console.log('comparativo en http://localhost:8766'));
