'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { calendarHref, panelHref, studentHref, type PanelKey } from '@/lib/admin/panel-href'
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

/** Panel superpuesto al calendario. Cerrarlo vuelve al calendario tal cual estaba. */
export function PanelSheet({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
  const router = useRouter()
  const sp = useSearchParams()
  return (
    <Sheet
      open
      wide
      onOpenChange={(open) => {
        if (!open) router.push(calendarHref(sp), { scroll: false })
      }}
      title={title}
      description={description}
    >
      {children}
    </Sheet>
  )
}
