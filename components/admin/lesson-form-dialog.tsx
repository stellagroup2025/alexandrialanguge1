'use client'

import { useEffect, useState } from 'react'
import { Loader2, Search, User, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { saveGroupLessonAction, saveLessonAction } from '@/app/admin/actions/lessons'
import { addDays, formatDateTime, isoWeekday, todayIso, weekdays as weekdaysFor, zonedParts } from '@/lib/admin/dates'
import { formatCents } from '@/lib/admin/money'
import { useI18n } from './i18n'
import { Field, MoneyInput, NativeSelect, Notice, Sheet } from './ui'
import { useServerAction } from './use-server-action'

export type StudentOption = {
  id: string
  first_name: string
  last_name: string
  default_price_cents: number
  default_duration_min: number
  meeting_url?: string | null
  email?: string | null
  color?: string | null
  school_town?: string | null
}

export type LessonFormInitial = {
  id?: string
  studentId?: string
  startsAt?: string
  durationMin?: number
  priceCents?: number
  lessonType?: string
  meetingUrl?: string | null
  notes?: string | null
  seriesId?: string | null
}

type Freq = 'none' | 'weekly' | 'biweekly' | 'custom'

export function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  const { t, lang } = useI18n()
  return (
    <div className='flex gap-1.5' role='group' aria-label={t('Días de la semana')}>
      {weekdaysFor(lang).map((d) => {
        const on = value.includes(d.value)
        return (
          <button
            key={d.value}
            type='button'
            aria-pressed={on}
            aria-label={d.label}
            onClick={() => onChange(on ? value.filter((x) => x !== d.value) : [...value, d.value].sort())}
            className={cn(
              'h-10 w-10 rounded-full border text-sm font-medium',
              on ? 'bg-primary text-primary-foreground border-primary' : 'bg-white',
            )}
          >
            {d.short}
          </button>
        )
      })}
    </div>
  )
}

export function LessonFormDialog({
  open,
  onOpenChange,
  mode,
  initial,
  students,
  timezone,
  defaultDate,
  defaultTime,
  defaults,
  onNewStudent,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: 'create' | 'edit' | 'duplicate'
  initial?: LessonFormInitial
  students: StudentOption[]
  timezone: string
  defaultDate?: string
  defaultTime?: string
  defaults: { priceCents: number; durationMin: number }
  /** Si se indica, el selector ofrece "Nuevo alumno…" (alta sin salir del calendario). */
  onNewStudent?: (date: string, time: string) => void
}) {
  const { t, lang } = useI18n()
  const { run, pending } = useServerAction()
  const [studentId, setStudentId] = useState('')
  const [date, setDate] = useState('')
  const [time, setTime] = useState('17:00')
  const [duration, setDuration] = useState(defaults.durationMin)
  const [price, setPrice] = useState<number | null>(defaults.priceCents)
  const [lessonType, setLessonType] = useState('Individual')
  const [meetingUrl, setMeetingUrl] = useState('')
  const [freq, setFreq] = useState<Freq>('none')
  const [interval, setInterval] = useState(3)
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [until, setUntil] = useState('')
  const [scope, setScope] = useState<'single' | 'future'>('single')
  const [overlap, setOverlap] = useState<string | null>(null)
  // Clase en grupo (sólo al crear): varios alumnos, mismo precio por alumno.
  const [group, setGroup] = useState(false)
  const [groupIds, setGroupIds] = useState<string[]>([])
  const [query, setQuery] = useState('')

  useEffect(() => {
    if (!open) return
    const parts = initial?.startsAt ? zonedParts(initial.startsAt, timezone) : null
    const baseDate =
      mode === 'duplicate' && parts ? addDays(parts.date, 7) : (parts?.date ?? defaultDate ?? todayIso(timezone))
    setStudentId(initial?.studentId ?? '')
    setDate(baseDate)
    setTime(parts?.time ?? defaultTime ?? '17:00')
    const st = students.find((x) => x.id === initial?.studentId)
    setDuration(initial?.durationMin ?? st?.default_duration_min ?? defaults.durationMin)
    setPrice(initial?.priceCents ?? st?.default_price_cents ?? defaults.priceCents)
    setLessonType(initial?.lessonType ?? 'Individual')
    setMeetingUrl(initial?.meetingUrl ?? '')
    setFreq('none')
    setWeekdays([isoWeekday(baseDate)])
    setUntil('')
    setScope('single')
    setOverlap(null)
    setGroup(false)
    setGroupIds([])
    setQuery('')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function pickStudent(id: string) {
    if (id === '__new') {
      onNewStudent?.(date, time)
      return
    }
    setStudentId(id)
    const s = students.find((x) => x.id === id)
    if (s && mode === 'create') {
      setDuration(s.default_duration_min)
      setPrice(s.default_price_cents)
    }
  }

  function switchGroup(on: boolean) {
    setGroup(on)
    setOverlap(null)
    if (on) {
      setLessonType((lt) => (lt === 'Individual' ? 'Grupo' : lt))
      setGroupIds(studentId ? [studentId] : [])
    } else {
      setLessonType((lt) => (lt === 'Grupo' ? 'Individual' : lt))
    }
  }

  async function submit(force = false) {
    if (price === null) return
    if (group ? groupIds.length < 2 : !studentId) return
    const repeat = {
      freq: mode === 'create' ? freq : ('none' as Freq),
      intervalWeeks: freq === 'custom' ? interval : freq === 'biweekly' ? 2 : 1,
      weekdays: scope === 'future' ? [isoWeekday(date)] : weekdays,
      until: until || null,
    }
    const r = await run(
      () =>
        group
          ? saveGroupLessonAction({
              studentIds: groupIds,
              date,
              time,
              durationMin: duration,
              priceCents: price,
              lessonType,
              meetingUrl: meetingUrl || null,
              repeat,
              force,
            })
          : saveLessonAction({
          id: mode === 'edit' ? initial?.id : null,
          studentId,
          date,
          time,
          durationMin: duration,
          priceCents: price,
          lessonType,
          meetingUrl: meetingUrl || null,
          notes: mode === 'edit' ? (initial?.notes ?? null) : null,
          scope,
          repeat,
          force,
        }),
      {
        silentError: true,
        success: (res) => {
          if (!res.ok) return null
          if (group)
            return `${t('Clase en grupo creada: {n} alumnos', { n: groupIds.length })}${res.created && res.created > groupIds.length ? ` · ${t('{n} clases', { n: res.created })}` : ''}.`
          if (res.created && res.created > 1) {
            const o = res.overlaps?.length ? ` ${t('Atención: {n} se solapan con otras clases.', { n: res.overlaps.length })}` : ''
            return `${t('{n} clases creadas.', { n: res.created })}${o}`
          }
          return mode === 'edit' ? t('Clase actualizada.') : t('Clase creada.')
        },
      },
    )
    if (!r) return
    if (r.ok) onOpenChange(false)
    else if (r.code === 'overlap') setOverlap(t(r.error ?? 'Se solapa con otra clase.'))
    else {
      setOverlap(null)
      toast.error(t(r.error ?? 'No se ha podido guardar.'))
    }
  }

  const title = mode === 'edit' ? t('Editar / reprogramar') : mode === 'duplicate' ? t('Duplicar clase') : t('Nueva clase')
  const isSeries = mode === 'edit' && !!initial?.seriesId

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !pending && onOpenChange(o)}
      title={title}
      description={
        mode === 'edit' && initial?.startsAt ? t('Ahora: {when}', { when: formatDateTime(initial.startsAt, timezone, lang) }) : undefined
      }
    >
      <div className='space-y-4'>
        {mode === 'create' && (
          <div role='radiogroup' aria-label={t('Tipo de clase')} className='grid grid-cols-2 gap-1 rounded-full border bg-muted p-1'>
            {(
              [
                [false, 'Un alumno', User],
                [true, 'En grupo', Users],
              ] as const
            ).map(([on, label, Icon]) => (
              <button
                key={label}
                type='button'
                role='radio'
                aria-checked={group === on}
                onClick={() => switchGroup(on)}
                className={cn(
                  'flex h-10 items-center justify-center gap-1.5 rounded-full text-sm font-medium',
                  group === on ? 'bg-white shadow-sm' : 'text-muted-foreground',
                )}
              >
                <Icon className='h-4 w-4' aria-hidden /> {t(label)}
              </button>
            ))}
          </div>
        )}

        {group ? (
          <fieldset className='space-y-2'>
            <legend className='mb-1 flex w-full items-center justify-between text-sm font-medium'>
              {t('Alumnos del grupo')}
              <span className={cn('text-xs font-normal', groupIds.length >= 2 ? 'text-emerald-700' : 'text-muted-foreground')}>
                {t('{n} elegidos', { n: groupIds.length })}
                {groupIds.length < 2 && ` · ${t('mínimo 2')}`}
              </span>
            </legend>
            {groupIds.length > 0 && (
              <div className='flex flex-wrap gap-1.5'>
                {groupIds.map((id) => {
                  const st = students.find((x) => x.id === id)
                  return (
                    <button
                      key={id}
                      type='button'
                      onClick={() => setGroupIds(groupIds.filter((x) => x !== id))}
                      className='inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/5 px-2.5 py-1 text-sm'
                      aria-label={t('Quitar a {name} del grupo', { name: st?.first_name ?? t('alumno') })}
                    >
                      {st ? `${st.first_name} ${st.last_name}` : t('Alumno')} <span aria-hidden>×</span>
                    </button>
                  )
                })}
              </div>
            )}
            <div className='relative'>
              <Search className='pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground' aria-hidden />
              <input
                type='search'
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Buscar alumno')}
                aria-label={t('Buscar alumno para el grupo')}
                className='h-10 w-full rounded-md border border-input bg-white pl-8 pr-2 text-sm'
              />
            </div>
            <ul className='max-h-48 overflow-y-auto rounded-xl border bg-white' aria-label={t('Elegir alumnos')}>
              {students
                .filter((x) => `${x.first_name} ${x.last_name}`.toLowerCase().includes(query.trim().toLowerCase()))
                .map((x) => (
                  <li key={x.id}>
                    <label className='flex min-h-[40px] cursor-pointer items-center gap-2 px-3 text-sm hover:bg-accent'>
                      <input
                        type='checkbox'
                        checked={groupIds.includes(x.id)}
                        onChange={(e) => setGroupIds(e.target.checked ? [...groupIds, x.id] : groupIds.filter((id) => id !== x.id))}
                        className='accent-[hsl(var(--primary))]'
                      />
                      {x.first_name} {x.last_name}
                    </label>
                  </li>
                ))}
            </ul>
          </fieldset>
        ) : (
          <Field label='Alumno' htmlFor='lf-student'>
            <NativeSelect id='lf-student' value={studentId} onChange={(e) => pickStudent(e.target.value)}>
              <option value=''>{t('Elige alumno…')}</option>
              {onNewStudent && <option value='__new'>{t('+ Nuevo alumno…')}</option>}
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.first_name} {s.last_name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}

        <div className='grid grid-cols-2 gap-3'>
          <Field label='Fecha' htmlFor='lf-date'>
            <Input id='lf-date' type='date' value={date} onChange={(e) => setDate(e.target.value)} className='h-11' />
          </Field>
          <Field label='Hora' htmlFor='lf-time'>
            <Input id='lf-time' type='time' step={300} value={time} onChange={(e) => setTime(e.target.value)} className='h-11' />
          </Field>
          <Field label='Duración (min)' htmlFor='lf-duration'>
            <Input
              id='lf-duration'
              type='number'
              inputMode='numeric'
              min={5}
              max={600}
              step={5}
              value={duration}
              onChange={(e) => setDuration(Number(e.target.value))}
              className='h-11 tabular'
            />
          </Field>
          <Field label={group ? t('Precio por alumno') : t('Precio')} htmlFor='lf-price'>
            <MoneyInput id='lf-price' valueCents={price} onChange={setPrice} />
          </Field>
        </div>

        <div className='grid grid-cols-2 gap-3'>
          <Field label='Tipo de clase' htmlFor='lf-type'>
            <Input id='lf-type' value={lessonType} maxLength={60} onChange={(e) => setLessonType(e.target.value)} className='h-11' list='lesson-types' />
            <datalist id='lesson-types'>
              <option value='Individual' />
              <option value='Conversación' />
              <option value='Preparación examen' />
              <option value='Clase de prueba' />
              <option value='Grupo' />
            </datalist>
          </Field>
          <Field label='Videollamada (opcional)' htmlFor='lf-url'>
            <Input id='lf-url' type='url' placeholder='https://' value={meetingUrl} onChange={(e) => setMeetingUrl(e.target.value)} className='h-11' />
          </Field>
        </div>

        {mode === 'create' && (
          <fieldset className='space-y-3 rounded-xl border p-3'>
            <legend className='px-1 text-sm font-medium'>{t('Repetir')}</legend>
            <NativeSelect aria-label={t('Frecuencia')} value={freq} onChange={(e) => setFreq(e.target.value as Freq)}>
              <option value='none'>{t('No se repite')}</option>
              <option value='weekly'>{t('Cada semana')}</option>
              <option value='biweekly'>{t('Cada dos semanas')}</option>
              <option value='custom'>{t('Cada N semanas…')}</option>
            </NativeSelect>
            {freq !== 'none' && (
              <>
                {freq === 'custom' && (
                  <Field label='Cada cuántas semanas' htmlFor='lf-interval'>
                    <Input id='lf-interval' type='number' min={1} max={8} value={interval} onChange={(e) => setInterval(Number(e.target.value))} className='h-11 w-24' />
                  </Field>
                )}
                <WeekdayPicker value={weekdays} onChange={setWeekdays} />
                <Field label='Hasta (opcional)' htmlFor='lf-until' hint='Sin fecha: se repite indefinidamente (se programan 12 semanas vista).'>
                  <Input id='lf-until' type='date' value={until} min={date} onChange={(e) => setUntil(e.target.value)} className='h-11' />
                </Field>
              </>
            )}
          </fieldset>
        )}

        {isSeries && (
          <fieldset className='space-y-2'>
            <legend className='text-sm font-medium mb-1'>{t('Aplicar a')}</legend>
            {(
              [
                ['single', 'Sólo esta clase'],
                ['future', 'Esta y todas las siguientes de la serie'],
              ] as const
            ).map(([v, label]) => (
              <label key={v} className='flex items-center gap-2 text-sm min-h-[40px]'>
                <input type='radio' name='lf-scope' checked={scope === v} onChange={() => setScope(v)} />
                {t(label)}
              </label>
            ))}
            {scope === 'future' && (
              <p className='text-xs text-muted-foreground'>{t('Las clases ya realizadas no se modifican.')}</p>
            )}
          </fieldset>
        )}

        {group && groupIds.length >= 2 && price !== null && (
          <p className='text-sm text-muted-foreground'>
            {t(
              'Se crea una clase para cada alumno a la misma hora ({n} × {price} = {total}). Cada uno se cobra y se finaliza por separado; en el calendario salen juntas.',
              { n: groupIds.length, price: formatCents(price), total: formatCents(price * groupIds.length) },
            )}
          </p>
        )}

        {overlap && (
          <Notice>
            {overlap}
            <div className='mt-2'>
              <Button size='sm' variant='outline' onClick={() => submit(true)} disabled={pending}>
                {t('Guardar igualmente')}
              </Button>
            </div>
          </Notice>
        )}

        <div className='flex flex-col-reverse sm:flex-row gap-2'>
          <Button variant='outline' className='h-11 rounded-full sm:flex-1' onClick={() => onOpenChange(false)} disabled={pending}>
            {t('Cancelar')}
          </Button>
          <Button
            className='h-12 rounded-full sm:flex-1 text-base'
            onClick={() => submit(false)}
            disabled={pending || (group ? groupIds.length < 2 : !studentId) || !date || !time || price === null || (freq !== 'none' && weekdays.length === 0)}
          >
            {pending && <Loader2 className='animate-spin' aria-hidden />}
            {t('Guardar')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
