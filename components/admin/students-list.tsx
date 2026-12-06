'use client'

import { studentBlockClass } from './student-color'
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
  color: string | null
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

/** En ordenador la lista es una tabla; en móvil, una fila por alumno. */
const COLS = 'md:grid md:grid-cols-[minmax(0,1.7fr)_minmax(0,1.1fr)_minmax(0,1.2fr)_8.5rem_minmax(0,1fr)_1rem] md:items-center md:gap-3'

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
      <div className='flex flex-wrap items-center gap-2'>
        <div className='relative min-w-0 flex-1 lg:max-w-sm'>
          <Search className='absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground' aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('Buscar por nombre o teléfono')}
            aria-label={t('Buscar alumnos')}
            className='h-11 w-full rounded-full border border-input bg-white pl-9 pr-4 text-sm'
          />
        </div>
        {!q && (
          <div role='group' aria-label={t('Filtro')} className='order-3 flex w-full gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:order-none lg:w-auto'>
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
        <div className='lg:ml-auto'>
          <NewStudentButton timezone={timezone} defaults={defaults} />
        </div>
      </div>

      {list.length === 0 ? (
        <EmptyState>{q ? t('Ningún alumno coincide con la búsqueda.') : t('No hay alumnos en esta lista.')}</EmptyState>
      ) : (
        <div className='rounded-xl border bg-white'>
          <div aria-hidden className={cn('hidden border-b px-4 py-2 text-xs font-medium text-muted-foreground', COLS)}>
            <span>{t('Alumno')}</span>
            <span>{t('Cómo paga')}</span>
            <span>{t('Próxima clase')}</span>
            <span>{t('Teléfono')}</span>
            <span>{t('Saldo')}</span>
            <span />
          </div>
          <ul className='divide-y'>
            {list.map((s) => (
              <li key={s.id}>
                <Link href={links.student(s.id)} scroll={false} className={cn('flex items-center gap-3 px-3 py-2.5 hover:bg-accent/50 min-h-[60px] md:px-4', COLS)}>
                  <div className='flex min-w-0 flex-1 items-center gap-3'>
                    <div className={cn('h-9 w-9 shrink-0 rounded-full border flex items-center justify-center font-semibold text-sm', studentBlockClass(s))}>
                      {s.first_name.slice(0, 1)}
                      {s.last_name.slice(0, 1)}
                    </div>
                    <div className='min-w-0'>
                      <p className='font-medium truncate'>
                        {studentName(s)} {s.level && <span className='text-xs text-muted-foreground'>· {s.level}</span>}
                      </p>
                      <p className='text-xs text-muted-foreground truncate md:hidden'>
                        {t(BILLING_MODE_LABEL[s.billing_mode])}
                        {s.next_at ? ` · ${t('Próxima: {date}', { date: formatDateTime(s.next_at, timezone, lang) })}` : ''}
                      </p>
                    </div>
                  </div>
                  <p className='hidden truncate text-sm md:block'>{t(BILLING_MODE_LABEL[s.billing_mode])}</p>
                  <p className={cn('hidden truncate text-sm tabular md:block', !s.next_at && 'text-muted-foreground')}>
                    {s.next_at ? formatDateTime(s.next_at, timezone, lang) : '—'}
                  </p>
                  <p className={cn('hidden truncate text-sm tabular md:block', !s.phone && 'text-muted-foreground')}>{s.phone ?? '—'}</p>
                  <div className='flex flex-col items-end gap-1 md:flex-row md:flex-wrap md:items-center'>
                    {s.status !== 'active' && <StatusPill tone='neutral'>{t(STUDENT_STATUS_LABEL[s.status])}</StatusPill>}
                    {s.balance_cents > 0 && <StatusPill tone={s.overdue_cents > 0 ? 'danger' : 'warning'}>{t('Debe {amount}', { amount: formatCents(s.balance_cents) })}</StatusPill>}
                    {s.balance_cents < 0 && <StatusPill tone='success'>{t('A favor {amount}', { amount: formatCents(-s.balance_cents) })}</StatusPill>}
                    {s.balance_cents === 0 && s.status === 'active' && <span className='hidden text-sm text-muted-foreground md:inline'>{t('Al día')}</span>}
                  </div>
                  <ChevronRight className='h-4 w-4 text-muted-foreground' aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
