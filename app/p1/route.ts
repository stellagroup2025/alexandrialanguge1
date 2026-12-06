// Página de prueba temporal (HTML puro, sin la web) para aislar un fallo de iPhone.
const HTML = "<!doctype html>\n<html lang=\"es\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<meta name=\"robots\" content=\"noindex, nofollow\">\n<title>Prueba 1</title>\n<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif}section{height:700px;display:flex;align-items:center;justify-content:center;font-size:28px;color:#333}section:nth-child(odd){background:#f2e9e9}section:nth-child(even){background:#fff}footer{background:#1e1e1e;color:#fff;padding:48px 16px;text-align:center;font-size:20px}h1{margin:0;padding:24px 16px;font-size:22px;background:#d46a6a;color:#fff;text-align:center}</style>\n</head>\n<body>\n<h1>PRUEBA 1: página simple, sin nada nuestro</h1>\n<main><section>Prueba 1 · bloque 1</section><section>Prueba 1 · bloque 2</section><section>Prueba 1 · bloque 3</section><section>Prueba 1 · bloque 4</section><section>Prueba 1 · bloque 5</section><section>Prueba 1 · bloque 6</section><section>Prueba 1 · bloque 7</section><section>Prueba 1 · bloque 8</section></main>\n<footer>FIN DE LA PRUEBA 1<br>Si puedes bajar más allá de aquí, esta prueba FALLA</footer>\n</body>\n</html>\n"

export function GET() {
  return new Response(HTML, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex, nofollow', 'cache-control': 'no-store' },
  })
}
