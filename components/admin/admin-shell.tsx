'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Settings, Users, Wallet, WifiOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PanelKey } from '@/lib/admin/panel-href'
import { NavigationProgress } from './navigation-progress'
import { usePanelLinks } from './panel-sheet'
import { useI18n } from './i18n'
import { LanguageSwitch } from './language-switch'

const NAV: { key: PanelKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'alumnos', label: 'Alumnos', icon: Users },
  { key: 'cobros', label: 'Cobros', icon: Wallet },
  { key: 'ajustes', label: 'Ajustes', icon: Settings },
]

function useOnline() {
  const [online, setOnline] = useState(true)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}

/** Una sola pantalla: cabecera mínima y el calendario. El resto se abre encima. */
export function AdminShell({ children, workspaceName }: { children: React.ReactNode; workspaceName: string }) {
  const online = useOnline()
  const links = usePanelLinks()
  const current = useSearchParams().get('panel')
  const { t } = useI18n()

  return (
    <div className='min-h-screen'>
      <NavigationProgress />
      <header className='sticky top-0 z-30 border-b bg-white/95 backdrop-blur'>
        <div className='mx-auto flex h-14 max-w-[110rem] items-center gap-2 px-3 sm:px-6'>
          <Link href={links.calendar()} scroll={false} className='flex min-w-0 items-center gap-2' aria-label={t('Calendario')}>
            <Image src='/LogoAlexandria.png' alt='' width={32} height={32} className='h-8 w-8 object-contain' />
            <span className='hidden sm:block truncate text-sm font-semibold'>{workspaceName || 'Panel'}</span>
          </Link>
          <LanguageSwitch className='ml-auto hidden sm:flex' />
          <nav aria-label={t('Panel')} className='ml-auto sm:ml-0 flex items-center gap-1'>
            {NAV.map((item) => (
              <Link
                key={item.key}
                href={links.panel(item.key)}
                scroll={false}
                aria-current={current === item.key ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-medium',
                  current === item.key ? 'bg-primary text-primary-foreground' : 'text-foreground/80 hover:bg-accent',
                )}
              >
                <item.icon className='h-4 w-4' aria-hidden />
                <span className={item.key === 'ajustes' ? 'sr-only sm:not-sr-only' : undefined}>{t(item.label)}</span>
              </Link>
            ))}
          </nav>
        </div>
        {!online && (
          <div role='status' className='flex items-center justify-center gap-2 bg-amber-100 text-amber-900 text-sm py-2 px-4'>
            <WifiOff className='h-4 w-4' aria-hidden /> {t('Sin conexión: los cambios no se guardarán hasta que vuelva.')}
          </div>
        )}
      </header>
      <main className='mx-auto w-full max-w-[110rem] px-3 sm:px-6 pt-3 md:pt-5 pb-24'>{children}</main>
    </div>
  )
}
