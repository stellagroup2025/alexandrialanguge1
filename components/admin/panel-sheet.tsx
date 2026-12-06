'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { calendarHref, panelHref, studentHref, type PanelKey } from '@/lib/admin/panel-href'
import { startNavigation } from './navigation-progress'
import { Sheet } from './ui'

/** Enlaces a paneles que conservan la vista actual del calendario. */
export function usePanelLinks() {
  const sp = useSearchParams()
  return {
    student: (id: string) => studentHref(sp, id),
    panel: (key: PanelKey, extra?: Record<string, string>) => panelHref(sp, key, extra),
    calendar: (changes?: Record<string, string | undefined>) => calendarHref(sp, changes),
  }
}

/**
 * Panel superpuesto al calendario. Cerrarlo vuelve al calendario tal cual estaba:
 * se cierra al momento, sin esperar a que el servidor devuelva la página.
 */
export function PanelSheet({
  title,
  description,
  children,
  size,
}: {
  title: string
  description?: React.ReactNode
  children: React.ReactNode
  /** 'xl' para los paneles principales (Alumnos, ficha del alumno, Cobros, Ajustes): mismo tamaño. */
  size?: 'xl'
}) {
  const router = useRouter()
  const sp = useSearchParams()
  const [closed, setClosed] = useState(false)
  return (
    <Sheet
      open={!closed}
      wide={size ?? true}
      onOpenChange={(open) => {
        if (open) return
        setClosed(true)
        startNavigation()
        router.push(calendarHref(sp), { scroll: false })
      }}
      title={title}
      description={description}
    >
      {children}
    </Sheet>
  )
}
