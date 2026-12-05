/** @type {import('next').NextConfig} */
const nextConfig = {
  // Permite un segundo servidor de desarrollo en la misma carpeta sin pisar .next
  // (sólo si se define NEXT_DIST_DIR; por defecto, comportamiento de siempre).
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
