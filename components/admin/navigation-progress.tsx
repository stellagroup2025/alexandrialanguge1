'use client'

import { usePathname, useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useI18n } from './i18n'

const START_EVENT = 'admin:navigation-start'

/** Avisa a la barra de carga de una navegación hecha con router.push/replace. */
export function startNavigation() {
  window.dispatchEvent(new Event(START_EVENT))
}

type Phase = 'idle' | 'loading' | 'done'

/**
 * Barra fina arriba que aparece en cuanto se pulsa un enlace del panel y
 * termina cuando llega la página nueva: así el clic responde al momento
 * aunque el servidor tarde.
 */
export function NavigationProgress() {
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const [phase, setPhase] = useState<Phase>('idle')
  const { t } = useI18n()

  // Llegó la página nueva: completa la barra y la oculta.
  useEffect(() => {
    setPhase((p) => (p === 'loading' ? 'done' : p))
  }, [pathname, search])

  useEffect(() => {
    if (phase === 'done') {
      const t = window.setTimeout(() => setPhase('idle'), 300)
      return () => window.clearTimeout(t)
    }
    if (phase === 'loading') {
      // Por si la navegación no llega a cambiar la URL (error, misma página).
      const t = window.setTimeout(() => setPhase('idle'), 15000)
      return () => window.clearTimeout(t)
    }
  }, [phase])

  useEffect(() => {
    const start = () => setPhase('loading')
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as Element | null)?.closest?.('a')
      if (!a || !a.href || (a.target && a.target !== '_self') || a.hasAttribute('download')) return
      const url = new URL(a.href, window.location.href)
      if (url.origin !== window.location.origin) return
      // Mismo destino (o sólo cambia el #): no hay nada que cargar.
      if (url.pathname === window.location.pathname && url.search === window.location.search) return
      start()
    }
    // En captura: <Link> cancela el clic (preventDefault) antes de que suba al documento.
    document.addEventListener('click', onClick, true)
    window.addEventListener(START_EVENT, start)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.removeEventListener(START_EVENT, start)
    }
  }, [])

  if (phase === 'idle') return null
  return (
    <div role='progressbar' aria-label={t('Cargando')} className='pointer-events-none fixed inset-x-0 top-0 z-[100] h-1'>
      <div
        className='h-full bg-primary shadow-[0_0_8px] shadow-primary/60'
        style={
          phase === 'loading'
            ? { width: '85%', animation: 'admin-progress-in 8s cubic-bezier(0.1, 0.7, 0.2, 1)' }
            : { width: '100%', opacity: 0, transition: 'width 150ms ease-out, opacity 250ms ease-in 100ms' }
        }
      />
      <style>{'@keyframes admin-progress-in{from{width:0}to{width:85%}}'}</style>
    </div>
  )
}
