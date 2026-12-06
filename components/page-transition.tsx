'use client'

import type React from 'react'
import { motion } from 'framer-motion'
import { usePathname } from 'next/navigation'
import { useEffect, useRef } from 'react'

interface PageTransitionProps {
  children: React.ReactNode
}

export default function PageTransition({ children }: PageTransitionProps) {
  const pathname = usePathname()

  // Al cambiar de página, arriba. En la primera carga no: si ya se ha empezado
  // a bajar, la página saltaría arriba sola.
  // En iPhone/iPad la web pública baja dentro de `.web-scroll` (globals.css).
  const scroller = useRef<HTMLDivElement>(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    scroller.current?.scrollTo(0, 0)
    window.scrollTo(0, 0)
  }, [pathname])

  // Con la bajada dentro de la página, la ventana no debe moverse nunca. El
  // teclado del iPhone puede desplazarla al escribir: al cerrarlo, vuelve.
  useEffect(() => {
    if (!document.documentElement.hasAttribute('data-ios')) return
    const reset = () => {
      const el = document.activeElement
      if (el instanceof HTMLElement && el.matches('input, textarea, select, [contenteditable]')) return
      if (!scroller.current || getComputedStyle(scroller.current).overflowY !== 'auto') return
      if (window.scrollY !== 0) window.scrollTo(0, 0)
    }
    const later = () => window.setTimeout(reset, 120)
    document.addEventListener('focusout', later)
    window.visualViewport?.addEventListener('resize', later)
    return () => {
      document.removeEventListener('focusout', later)
      window.visualViewport?.removeEventListener('resize', later)
    }
  }, [])

  return (
    <div ref={scroller} className='web-scroll'>
      <motion.div
        key={pathname}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.3, ease: 'easeInOut' }}
        className='relative flex flex-col min-h-screen'
      >
        {children}
      </motion.div>
    </div>
  )
}
