import type { Metadata, Viewport } from 'next'
import { Toaster } from 'sonner'
import { I18nProvider } from '@/components/admin/i18n'
import { getLang } from '@/lib/i18n/server'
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

export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang()
  return (
    <I18nProvider lang={lang}>
      <div className='admin-root min-h-screen' lang={lang}>
        {children}
        <Toaster position='top-center' richColors closeButton />
      </div>
    </I18nProvider>
  )
}
