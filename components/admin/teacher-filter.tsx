'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { UserRound } from 'lucide-react'
import { calendarHref } from '@/lib/admin/panel-href'
import type { TeacherOption } from '@/lib/admin/roles'
import { cn } from '@/lib/utils'
import { useI18n } from './i18n'
import { startNavigation } from './navigation-progress'

/** Cuenta maestra y gerencia: ver el calendario de todos o de un profesor. */
export function TeacherFilter({ teachers, current }: { teachers: TeacherOption[]; current: string | null }) {
  const router = useRouter()
  const params = useSearchParams()
  const { t } = useI18n()

  return (
    <label
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium',
        current ? 'bg-primary text-primary-foreground border-primary' : 'bg-white',
      )}
    >
      <UserRound className='h-4 w-4' aria-hidden />
      <span className='sr-only'>{t('Profesor')}</span>
      <select
        value={current ?? ''}
        onChange={(e) => {
          startNavigation()
          router.push(calendarHref(params, { prof: e.target.value || null }), { scroll: false })
        }}
        className='bg-transparent outline-none'
      >
        <option value=''>{t('Todos los profesores')}</option>
        {teachers.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  )
}
