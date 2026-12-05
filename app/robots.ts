import type { MetadataRoute } from 'next'

// La web pública sigue indexándose igual; el panel privado queda excluido.
// (La protección real del panel es la autenticación, no este fichero.)
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/admin', '/admin/'] },
  }
}
