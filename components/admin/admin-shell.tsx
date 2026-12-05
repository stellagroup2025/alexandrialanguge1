'use client'

import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { CalendarDays, Home, LogOut, Settings, Users, Wallet, WifiOff } from 'lucide-react'
import { cn } from '@/lib/utils'
import { signOutAction } from '@/app/admin/actions/settings'

const NAV = [
  { href: '/admin', label: 'Hoy', icon: Home, exact: true },
  { href: '/admin/agenda', label: 'Agenda', icon: CalendarDays },
  { href: '/admin/alumnos', label: 'Alumnos', icon: Users },
  { href: '/admin/cobros', label: 'Cobros', icon: Wallet },
  { href: '/admin/ajustes', label: 'Ajustes', icon: Settings },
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

export function AdminShell({ children, workspaceName }: { children: React.ReactNode; workspaceName: string }) {
  const pathname = usePathname()
  const online = useOnline()
  const isActive = (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href))

  return (
    <div className='min-h-screen md:flex'>
      {/* Navegación lateral (escritorio) */}
      <aside className='hidden md:flex md:w-56 lg:w-60 flex-col border-r bg-white sticky top-0 h-screen'>
        <div className='flex items-center gap-2 px-5 h-16 border-b'>
          <Image src='/LogoAlexandria.png' alt='' width={32} height={32} className='w-8 h-8 object-contain' />
          <div className='min-w-0'>
            <p className='text-sm font-semibold leading-tight truncate'>{workspaceName || 'Panel'}</p>
            <p className='text-xs text-muted-foreground'>Panel privado</p>
          </div>
        </div>
        <nav aria-label='Panel' className='flex-1 p-3 space-y-1'>
          {NAV.map((item) => {
            const active = isActive(item.href, item.exact)
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  active ? 'bg-primary text-primary-foreground' : 'text-foreground/80 hover:bg-accent',
                )}
              >
                <item.icon className='h-4 w-4' aria-hidden />
                {item.label}
              </Link>
            )
          })}
        </nav>
        <form action={signOutAction} className='p-3 border-t'>
          <button
            type='submit'
            className='flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-muted-foreground hover:bg-accent'
          >
            <LogOut className='h-4 w-4' aria-hidden /> Cerrar sesión
          </button>
        </form>
      </aside>

      <div className='flex-1 min-w-0'>
        {!online && (
          <div role='status' className='sticky top-0 z-40 flex items-center justify-center gap-2 bg-amber-100 text-amber-900 text-sm py-2 px-4'>
            <WifiOff className='h-4 w-4' aria-hidden /> Sin conexión: los cambios no se guardarán hasta que vuelva.
          </div>
        )}
        <main className='mx-auto w-full max-w-5xl px-4 sm:px-6 pt-4 md:pt-8 pb-safe-nav'>{children}</main>
      </div>

      {/* Navegación inferior (móvil) */}
      <nav
        aria-label='Panel'
        className='bottom-nav md:hidden fixed bottom-0 inset-x-0 z-40 border-t bg-white/95 backdrop-blur grid grid-cols-5'
      >
        {NAV.map((item) => {
          const active = isActive(item.href, item.exact)
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 py-2 min-h-[56px] text-[11px] font-medium',
                active ? 'text-primary' : 'text-muted-foreground',
              )}
            >
              <item.icon className={cn('h-5 w-5', active && 'stroke-[2.5]')} aria-hidden />
              {item.label}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
