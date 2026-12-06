import type { Metadata, Viewport } from 'next'
import { Toaster } from 'sonner'
import './admin.css'

export const metadata: Metadata = {
  title: { default: 'Panel · Alexandria Language', template: '%s · Panel' },
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  manifest: '/admin/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Panel', statusBarStyle: 'default' },
}

export const viewport: Viewport = {
  themeColor: '#b54a4a',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className='admin-root min-h-screen'>
      {children}
      <Toaster position='top-center' richColors closeButton />
    </div>
  )
}
