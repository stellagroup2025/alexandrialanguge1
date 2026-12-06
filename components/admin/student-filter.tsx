'use client'

import { StudentDot } from './student-color'
import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { ChevronDown, Search, Users } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { calendarHref } from '@/lib/admin/panel-href'
import { cn } from '@/lib/utils'
import { useI18n } from './i18n'
import { startNavigation } from './navigation-progress'

type Option = { id: string; first_name: string; last_name: string }

/** Ver en el calendario sólo las clases de uno o varios alumnos (?al=id,id). */
export function StudentFilter({ students, selected }: { students: Option[]; selected: string[] }) {
  const router = useRouter()
  const params = useSearchParams()
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  // La casilla se marca al instante; la URL (y las clases) llegan después.
  const [current, setCurrent] = useState(selected)
  const key = selected.join(',')
  useEffect(() => setCurrent(key ? key.split(',') : []), [key])
  const chosen = new Set(current)
  const name = (s: Option) => [s.first_name, s.last_name].filter(Boolean).join(' ')
  const q = query.trim().toLowerCase()
  const visible = q ? students.filter((s) => name(s).toLowerCase().includes(q)) : students

  function go(ids: string[]) {
    setCurrent(ids)
    startNavigation()
    router.push(calendarHref(params, { al: ids.length ? ids.join(',') : null }), { scroll: false })
  }

  const label =
    selected.length === 0
      ? t('Todos los alumnos')
      : selected.length === 1
        ? name(students.find((s) => s.id === selected[0]) ?? { id: '', first_name: t('1 alumno'), last_name: '' })
        : t('{n} alumnos', { n: selected.length })

  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium',
          selected.length ? 'bg-primary text-primary-foreground border-primary' : 'bg-white',
        )}
        aria-label={t('Filtrar por alumno: {label}', { label })}
      >
        <Users className='h-4 w-4' aria-hidden />
        {label}
        <ChevronDown className='h-4 w-4 opacity-70' aria-hidden />
      </PopoverTrigger>
      <PopoverContent align='start' className='w-72 p-2'>
        <div className='relative mb-2'>
          <Search className='pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground' aria-hidden />
          <input
            type='search'
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Buscar alumno')}
            aria-label={t('Buscar alumno')}
            className='h-10 w-full rounded-md border border-input bg-white pl-8 pr-2 text-sm'
          />
        </div>
        <ul className='max-h-72 overflow-y-auto' aria-label={t('Alumnos')}>
          {visible.map((s) => (
            <li key={s.id}>
              <label className='flex min-h-[40px] cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-accent'>
                <input
                  type='checkbox'
                  checked={chosen.has(s.id)}
                  onChange={(e) => go(e.target.checked ? [...current, s.id] : current.filter((id) => id !== s.id))}
                  className='accent-[hsl(var(--primary))]'
                />
                <StudentDot student={s} />
                {name(s)}
              </label>
            </li>
          ))}
          {visible.length === 0 && <li className='px-2 py-3 text-sm text-muted-foreground'>{t('Ningún alumno con ese nombre.')}</li>}
        </ul>
        {current.length > 0 && (
          <button type='button' onClick={() => go([])} className='mt-2 h-10 w-full rounded-full border text-sm font-medium hover:bg-accent'>
            {t('Ver todos los alumnos')}
          </button>
        )}
      </PopoverContent>
    </Popover>
  )
}
