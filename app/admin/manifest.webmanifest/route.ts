// Manifiesto PWA del panel: al instalarlo desde el móvil abre directamente /admin.
// No hay service worker a propósito: así nunca se cachean datos personales ni
// financieros en el dispositivo (ver docs/SECURITY.md).
export function GET() {
  const manifest = {
    name: 'Panel · Alexandria Language',
    short_name: 'Panel',
    description: 'Gestión de clases, alumnos y cobros',
    start_url: '/admin',
    scope: '/admin',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#fbf7f7',
    theme_color: '#b54a4a',
    lang: 'es',
    icons: [
      { src: '/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/apple-icon.png', sizes: '180x180', type: 'image/png', purpose: 'any' },
    ],
  }
  return new Response(JSON.stringify(manifest), {
    headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' },
  })
}
