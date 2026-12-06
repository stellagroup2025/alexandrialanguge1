'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { ChevronRight, Search } from 'lucide-react'
import { cn } from '@/lib/utils'
import { BILLING_MODE_LABEL, STUDENT_STATUS_LABEL, studentName, type BillingMode, type StudentStatus } from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { formatDateTime } from '@/lib/admin/dates'
import { NewStudentButton } from './new-student-button'
import { usePanelLinks } from './panel-sheet'
import { EmptyState, StatusPill } from './ui'
import { useI18n } from './i18n'

type Row = {
  id: string
  first_name: string
  last_name: string
  phone: string | null
  level: string | null
  billing_mode: BillingMode
  status: StudentStatus
  balance_cents: number
  overdue_cents: number
  next_at: string | null
}

const FILTERS = [
  { key: 'activos', label: 'Activos', test: (r: Row) => r.status === 'active' },
  { key: 'deben', label: 'Deben', test: (r: Row) => r.balance_cents > 0 },
  { key: 'pausa', label: 'En pausa', test: (r: Row) => r.status === 'paused' },
  { key: 'archivados', label: 'Archivados', test: (r: Row) => r.status === 'archived' },
] as const

const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export function StudentsList({
  rows,
  timezone,
  defaults,
}: {
  rows: Row[]
  timezone: string
  defaults: { priceCents: number; durationMin: number }
}) {
  const { t, lang } = useI18n()
  const links = usePanelLinks()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('activos')

  const list = useMemo(() => {
    const nq = normalize(q.trim())
    const digits = q.replace(/\D/g, '')
    const f = FILTERS.find((x) => x.key === filter)!
    return rows.filter((r) => {
      if (nq) {
        const hit = normalize(`${r.first_name} ${r.last_name}`).includes(nq) || (digits.length >= 3 && (r.phone ?? '').includes(digits))
        // Al buscar se ignoran los filtros, salvo que los archivados sólo salen en su filtro.
        return hit && (r.status !== 'archived' || filter === 'archivados')
      }
      return f.test(r)
    })
  }, [rows, q, filter])

  return (
    <div className='space-y-3'>
      <div className='flex gap-2'>
        <div className='relative flex-1'>
          <Search className='absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground' aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Buscar por nombre o teléfono')}
            aria-label={t('Buscar alumnos')}
            className='h-11 w-full rounded-full border border-input bg-white pl-9 pr-4 text-sm'
          />
        </div>
        <NewStudentButton timezone={timezone} defaults={defaults} />
      </div>

      {!q && (
        <div role='group' aria-label={t('Filtro')} className='flex gap-1 overflow-x-auto'>
          {FILTERS.map((f) => {
            const n = rows.filter(f.test).length
            return (
              <button
                key={f.key}
                type='button'
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-sm whitespace-nowrap',
                  filter === f.key ? 'bg-primary text-primary-foreground border-primary' : 'bg-white hover:bg-accent',
                )}
              >
                {t(f.label)} <span className='tabular opacity-80'>{n}</span>
              </button>
            )
          })}
        </div>
      )}

      {list.length === 0 ? (
        <EmptyState>{q ? t('Ningún alumno coincide con la búsqueda.') : t('No hay alumnos en esta lista.')}</EmptyState>
      ) : (
        <ul className='divide-y rounded-xl border bg-white'>
          {list.map((s) => (
            <li key={s.id}>
              <Link href={links.student(s.id)} scroll={false} className='flex items-center gap-3 px-3 py-2.5 hover:bg-accent/50 min-h-[60px]'>
                <div className='h-9 w-9 shrink-0 rounded-full bg-secondary flex items-center justify-center font-semibold text-sm'>
                  {s.first_name.slice(0, 1)}
                  {s.last_name.slice(0, 1)}
                </div>
                <div className='min-w-0 flex-1'>
                  <p className='font-medium truncate'>
                    {studentName(s)} {s.level && <span className='text-xs text-muted-foreground'>· {s.level}</span>}
                  </p>
                  <p className='text-xs text-muted-foreground truncate'>
                    {t(BILLING_MODE_LABEL[s.billing_mode])}
                    {s.next_at ? ` · ${t('Próxima: {date}', { date: formatDateTime(s.next_at, timezone, lang) })}` : ''}
                  </p>
                </div>
                <div className='flex flex-col items-end gap-1'>
                  {s.status !== 'active' && <StatusPill tone='neutral'>{t(STUDENT_STATUS_LABEL[s.status])}</StatusPill>}
                  {s.balance_cents > 0 && <StatusPill tone={s.overdue_cents > 0 ? 'danger' : 'warning'}>{t('Debe {amount}', { amount: formatCents(s.balance_cents) })}</StatusPill>}
                  {s.balance_cents < 0 && <StatusPill tone='success'>{t('A favor {amount}', { amount: formatCents(-s.balance_cents) })}</StatusPill>}
                </div>
                <ChevronRight className='h-4 w-4 text-muted-foreground' aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
