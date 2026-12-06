'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { CalendarDays, Check, ExternalLink, FileUp, Loader2, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { importCalendarAction } from '@/app/admin/actions/import'
import { planImport, type ImportGroup, type ImportPlan, type ImportSeries, type Level } from '@/lib/admin/calendar-import'
import { formatDateTime, formatDayShort, weekdays } from '@/lib/admin/dates'
import { icsFromZip, parseIcs } from '@/lib/admin/ics'
import { calendarHref } from '@/lib/admin/panel-href'
import type { StudentOption } from './lesson-form-dialog'
import { useAdminData } from './admin-data'
import { useI18n } from './i18n'
import type { Lang, T } from '@/lib/i18n/core'
import { Field, MoneyInput, NativeSelect, Notice } from './ui'

type Choice = { include: boolean; studentId: string; firstName: string; lastName: string; email: string; level: Level | '' }
type Totals = { students: number; reused: number; completed: number; lessons: number; alreadyThere: number }

const LEVEL_OPTIONS: Level[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2']

const BATCH = 5

function plain(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

async function readEvents(files: FileList) {
  const texts: string[] = []
  for (const f of Array.from(files)) {
    if (/\.zip$/i.test(f.name) || f.type.includes('zip')) texts.push(...(await icsFromZip(await f.arrayBuffer())))
    else texts.push(await f.text())
  }
  return texts.flatMap(parseIcs)
}

function describeSeries(s: ImportSeries, t: T, lang: Lang) {
  // En inglés los días van con mayúscula.
  const days = s.weekdays.map((d) => {
    const label = weekdays(lang)[d - 1].label
    return lang === 'en' ? label : label.toLowerCase()
  })
  const list = days.length > 1 ? t('{a} y {b}', { a: days.slice(0, -1).join(', '), b: days[days.length - 1] }) : days[0]
  const every = s.intervalWeeks === 1 ? t('cada semana') : t('cada {n} semanas', { n: s.intervalWeeks })
  const until = s.until ? t(', hasta el {date}', { date: formatDayShort(s.until, lang) }) : ''
  return t('{days} a las {time} · {min} min · {every}, desde el {date}{until}', {
    days: `${list[0].toUpperCase()}${list.slice(1)}`,
    time: s.time,
    min: s.durationMin,
    every,
    date: formatDayShort(s.startsOn, lang),
    until,
  })
}

/**
 * Importar desde Google Calendar: el archivo se lee aquí, en el navegador, y
 * no se guarda. Sólo se guardan los alumnos y clases que se confirmen.
 */
export function CalendarImport() {
  const data = useAdminData()
  const { t } = useI18n()
  const sp = useSearchParams()
  const [plan, setPlan] = useState<ImportPlan | null>(null)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [readError, setReadError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [priceCents, setPriceCents] = useState<number | null>(data.defaults.priceCents)
  const [teacherId, setTeacherId] = useState(
    data.role === 'manager' ? data.userId : (data.teachers.length === 1 ? data.teachers[0].id : ''),
  )
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [totals, setTotals] = useState<Totals | null>(null)

  // Alumno que ya está en el panel: mismo enlace de videollamada, email o nombre.
  const findExisting = useMemo(() => {
    const list: StudentOption[] = data.students
    return (g: ImportGroup) =>
      (g.meetingUrl && list.find((s) => s.meeting_url === g.meetingUrl)) ||
      (g.email && list.find((s) => plain(s.email ?? '') === g.email)) ||
      list.find((s) => plain(`${s.first_name} ${s.last_name}`) === plain(`${g.firstName} ${g.lastName}`)) ||
      list.find((s) => plain(s.first_name) === plain(g.firstName) && (!s.last_name || !g.lastName)) ||
      null
  }, [data.students])

  async function onFiles(files: FileList | null) {
    if (!files?.length) return
    setReading(true)
    setReadError(null)
    setTotals(null)
    try {
      const events = await readEvents(files)
      if (!events.length) throw new Error('No hay eventos en el archivo. ¿Es el que descargaste de Google Calendar?')
      const p = planImport(events, { timezone: data.timezone, defaultDurationMin: data.defaults.durationMin })
      const next: Record<string, Choice> = {}
      for (const g of p.groups) {
        next[g.key] = {
          include: g.suggested,
          studentId: findExisting(g)?.id ?? '',
          firstName: g.firstName,
          lastName: g.lastName,
          email: g.email ?? '',
          level: g.level ?? '',
        }
      }
      setChoices(next)
      setPlan(p)
    } catch (e) {
      setReadError(e instanceof Error ? e.message : 'No se ha podido leer el archivo.')
      setPlan(null)
    } finally {
      setReading(false)
    }
  }

  const selected = plan?.groups.filter((g) => choices[g.key]?.include) ?? []

  async function save() {
    if (!plan || priceCents === null) return
    setSaveError(null)
    const sum: Totals = { students: 0, reused: 0, completed: 0, lessons: 0, alreadyThere: 0 }
    setProgress({ done: 0, total: selected.length })
    // Por tandas: cada llamada al servidor es corta y, si algo falla, repetir no duplica.
    for (let i = 0; i < selected.length; i += BATCH) {
      const batch = selected.slice(i, i + BATCH).map((g) => {
        const c = choices[g.key]
        return {
          studentId: c.studentId || null,
          firstName: c.firstName,
          lastName: c.lastName,
          // Si ya existe, sólo se rellena lo que le falte.
          email: c.email.trim() || null,
          meetingUrl: g.meetingUrl,
          level: c.level || null,
          notes: g.notes,
          series: g.series,
          singles: g.singles,
        }
      })
      const r = await importCalendarAction({ priceCents, teacherId: teacherId || null, groups: batch })
      if (!r.ok) {
        setSaveError(
          `${t(r.error)} ${t('Se importaron {done} de {total}. Corrígelo y vuelve a pulsar «Importar»: lo ya importado no se duplica.', { done: i, total: selected.length })}`,
        )
        setProgress(null)
        return
      }
      sum.students += r.students
      sum.reused += r.reused
      sum.completed += r.completed
      sum.lessons += r.lessons
      sum.alreadyThere += r.alreadyThere
      setProgress({ done: Math.min(i + BATCH, selected.length), total: selected.length })
    }
    setProgress(null)
    setTotals(sum)
  }

  if (totals) {
    return (
      <div className='space-y-4'>
        <Notice tone='success'>
          <p className='font-medium'>{t('Importación terminada.')}</p>
          <p>
            {totals.students === 1 ? t('{n} alumno nuevo', { n: totals.students }) : t('{n} alumnos nuevos', { n: totals.students })}
            {totals.reused > 0 && ` ${t('y {n} que ya tenías', { n: totals.reused })}`} ·{' '}
            {totals.lessons === 1
              ? t('{n} clase nueva en el calendario', { n: totals.lessons })
              : t('{n} clases nuevas en el calendario', { n: totals.lessons })}
            {totals.completed > 0 &&
              ` · ${
                totals.completed === 1
                  ? t('{n} completado con datos que les faltaban', { n: totals.completed })
                  : t('{n} completados con datos que les faltaban', { n: totals.completed })
              }`}
            {totals.alreadyThere > 0 &&
              ` · ${t('{n} horarios o clases ya estaban y no se han duplicado', { n: totals.alreadyThere })}`}
            .
          </p>
        </Notice>
        <p className='text-sm text-muted-foreground'>
          {t('Revisa en cada alumno su teléfono y cómo paga. A partir de ahora, crea y mueve las clases aquí, en el panel.')}
        </p>
        <Button asChild className='h-11 rounded-full w-full'>
          <Link href={calendarHref(sp)} scroll={false}>
            <CalendarDays aria-hidden /> {t('Ver el calendario')}
          </Link>
        </Button>
      </div>
    )
  }

  if (!plan) {
    return (
      <div className='space-y-4 text-sm'>
        <ol className='list-decimal space-y-1.5 pl-5'>
          <li>
            {t('En el ordenador, abre')} <strong>Google Calendar</strong> → ⚙️ <strong>{t('Configuración')}</strong> →{' '}
            <strong>{t('Importar y exportar')}</strong>.
          </li>
          <li>
            {t('Pulsa')} <strong>{t('Exportar')}</strong>
            {t(': se descarga un archivo')} <strong>.zip</strong>.
          </li>
          <li>{t('Súbelo aquí tal cual. Verás lo que se va a importar antes de guardar nada.')}</li>
        </ol>
        <label
          htmlFor='ics-file'
          className='flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed bg-white p-6 text-center hover:bg-accent'
        >
          {reading ? <Loader2 className='h-6 w-6 animate-spin' aria-hidden /> : <FileUp className='h-6 w-6' aria-hidden />}
          <span className='font-medium'>{reading ? t('Leyendo…') : t('Elegir el archivo (.zip o .ics)')}</span>
          <input
            id='ics-file'
            type='file'
            accept='.zip,.ics,text/calendar,application/zip'
            multiple
            className='sr-only'
            onChange={(e) => onFiles(e.target.files)}
          />
        </label>
        {readError && <Notice tone='danger'>{t(readError)}</Notice>}
        <p className='text-xs text-muted-foreground'>
          {t('El archivo se lee en este dispositivo y no se guarda. Sólo se importan las clases de hoy en adelante; lo pasado no se toca.')}
        </p>
      </div>
    )
  }

  const suggested = plan.groups.filter((g) => g.suggested)
  const others = plan.groups.filter((g) => !g.suggested)
  const { skipped } = plan
  const skippedText = [
    skipped.past && t('{n} ya pasados', { n: skipped.past }),
    skipped.allDay && t('{n} de día entero', { n: skipped.allDay }),
    skipped.cancelled && t('{n} cancelados', { n: skipped.cancelled }),
    skipped.unsupported && t('{n} que se repiten de otra forma (cada mes…): créalos a mano', { n: skipped.unsupported }),
  ].filter(Boolean)

  const row = (g: ImportGroup) => (
    <GroupRow
      key={g.key}
      group={g}
      choice={choices[g.key]}
      students={data.students}
      timezone={data.timezone}
      onChange={(c) => setChoices((prev) => ({ ...prev, [g.key]: { ...prev[g.key], ...c } }))}
    />
  )

  return (
    <div className='space-y-4'>
      <p className='text-sm'>
        {t(
          'Marca lo que son clases y revisa los datos de cada alumno. Si ya está en el panel, sale elegido en «Alumno» y sólo se completa lo que le falte.',
        )}
      </p>
      {skippedText.length > 0 && <p className='text-xs text-muted-foreground'>{t('No se importan:')} {skippedText.join(' · ')}.</p>}

      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Precio por clase' htmlFor='import-price' hint='Para los alumnos nuevos. Luego lo puedes cambiar en cada uno.'>
          <MoneyInput id='import-price' valueCents={priceCents} onChange={setPriceCents} />
        </Field>
        {data.role !== 'teacher' && data.teachers.length > 0 && (
          <Field label='Profesor/a de los alumnos nuevos' htmlFor='import-teacher'>
            <NativeSelect id='import-teacher' value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
              <option value=''>{t('Sin asignar')}</option>
              {data.teachers.map((teacher) => (
                <option key={teacher.id} value={teacher.id}>
                  {teacher.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
      </div>

      {suggested.length > 0 ? (
        <ul className='space-y-2'>{suggested.map(row)}</ul>
      ) : (
        <Notice tone='info'>{t('No hay nada que se repita. Si alguno de los eventos de abajo es una clase, márcalo.')}</Notice>
      )}

      {others.length > 0 && (
        <details className='rounded-xl border bg-white' open={suggested.length === 0}>
          <summary className='cursor-pointer p-3 text-sm font-medium'>
            {t('Otros eventos sueltos ({n}): márcalos si alguno es una clase', { n: others.length })}
          </summary>
          <ul className='space-y-2 p-3 pt-0'>{others.map(row)}</ul>
        </details>
      )}

      {saveError && <Notice tone='danger'>{saveError}</Notice>}

      <div className='sticky bottom-0 -mx-1 flex flex-col gap-2 bg-background/95 px-1 py-3 backdrop-blur sm:flex-row'>
        <Button
          className='h-12 flex-1 rounded-full text-base'
          disabled={!selected.length || priceCents === null || !!progress}
          onClick={save}
        >
          {progress ? (
            <>
              <Loader2 className='animate-spin' aria-hidden /> {t('Importando {done} de {total}…', { done: progress.done, total: progress.total })}
            </>
          ) : (
            <>
              <Check aria-hidden />{' '}
              {selected.length === 1 ? t('Importar {n} alumno', { n: selected.length }) : t('Importar {n} alumnos', { n: selected.length })}
            </>
          )}
        </Button>
        <Button variant='outline' className='h-12 rounded-full' disabled={!!progress} onClick={() => setPlan(null)}>
          {t('Elegir otro archivo')}
        </Button>
      </div>
    </div>
  )
}

function GroupRow({
  group: g,
  choice: c,
  students,
  timezone,
  onChange,
}: {
  group: ImportGroup
  choice: Choice
  students: StudentOption[]
  timezone: string
  onChange: (c: Partial<Choice>) => void
}) {
  const { t, lang } = useI18n()
  const id = `import-${g.key.replace(/[^a-z0-9]/g, '-')}`
  const changes = g.series.reduce((n, s) => n + s.exceptions.length, 0)
  const existing = students.find((s) => s.id === c.studentId)
  return (
    <li className={`rounded-xl border bg-white p-3 text-sm space-y-2 ${c.include ? '' : 'opacity-70'}`}>
      <label className='flex items-start gap-2'>
        <input
          type='checkbox'
          className='mt-1 h-4 w-4'
          checked={c.include}
          onChange={(e) => onChange({ include: e.target.checked })}
          aria-label={t('Importar «{title}»', { title: g.title })}
        />
        <span className='min-w-0 flex-1'>
          <span className='font-medium'>{g.titles.map((title) => `«${title}»`).join(' · ')}</span>
          {g.calendars.length > 0 && (
            <span className='block text-xs text-muted-foreground'>{t('Calendario: {names}', { names: g.calendars.join(', ') })}</span>
          )}
        </span>
      </label>

      <dl className='grid gap-x-3 gap-y-1 pl-6 text-muted-foreground sm:grid-cols-[auto_1fr]'>
        {g.series.length > 0 && (
          <>
            <dt className='font-medium text-foreground'>{t('Horario')}</dt>
            <dd>
              {g.series.map((s, i) => (
                <span key={i} className='block'>
                  {describeSeries(s, t, lang)}
                </span>
              ))}
              {changes > 0 && (
                <span className='block'>
                  {changes === 1
                    ? t('Con {n} cambio (clases movidas o quitadas)', { n: changes })
                    : t('Con {n} cambios (clases movidas o quitadas)', { n: changes })}
                </span>
              )}
            </dd>
          </>
        )}
        {g.singles.length > 0 && (
          <>
            <dt className='font-medium text-foreground'>{t('Clases sueltas')}</dt>
            <dd>{g.singles.map((x) => formatDateTime(x.start, timezone, lang)).join(' · ')}</dd>
          </>
        )}
        {g.meetingUrl && (
          <>
            <dt className='font-medium text-foreground'>{t('Videollamada')}</dt>
            <dd className='min-w-0'>
              <a href={g.meetingUrl} target='_blank' rel='noopener noreferrer' className='inline-flex max-w-full items-center gap-1 text-sky-700 underline underline-offset-2'>
                <Video className='h-4 w-4 shrink-0' aria-hidden /> <span className='truncate'>{g.meetingUrl}</span>
                <ExternalLink className='h-3 w-3 shrink-0' aria-hidden />
              </a>
            </dd>
          </>
        )}
        {g.guests.length > 0 && (
          <>
            <dt className='font-medium text-foreground'>{t('Invitados')}</dt>
            <dd className='break-words'>{g.guests.map((x) => (x.name ? `${x.name} <${x.email}>` : x.email)).join(', ')}</dd>
          </>
        )}
      </dl>
      {g.notes && (
        <details className='ml-6 rounded-lg border bg-muted/40 px-3 py-2'>
          <summary className='cursor-pointer font-medium'>{t('Notas del evento (se guardan en sus notas privadas)')}</summary>
          <p className='mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-muted-foreground'>{g.notes}</p>
        </details>
      )}

      {c.include && (
        <div className='grid gap-2 pl-6 sm:grid-cols-2 lg:grid-cols-3'>
          <Field label='Alumno' htmlFor={`${id}-student`}>
            <NativeSelect id={`${id}-student`} value={c.studentId} onChange={(e) => onChange({ studentId: e.target.value })}>
              <option value=''>{t('Nuevo alumno')}</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.first_name} {s.last_name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {!c.studentId && (
            <>
              <Field label='Nombre' htmlFor={`${id}-first`}>
                <Input id={`${id}-first`} value={c.firstName} onChange={(e) => onChange({ firstName: e.target.value })} className='h-11' />
              </Field>
              <Field label='Apellidos' htmlFor={`${id}-last`}>
                <Input id={`${id}-last`} value={c.lastName} onChange={(e) => onChange({ lastName: e.target.value })} className='h-11' />
              </Field>
            </>
          )}
          <Field label='Email' htmlFor={`${id}-email`}>
            <Input
              id={`${id}-email`}
              type='email'
              list={g.guests.length ? `${id}-guests` : undefined}
              placeholder={g.guests.length > 1 ? t('Elige uno de los invitados') : undefined}
              value={c.email}
              onChange={(e) => onChange({ email: e.target.value })}
              className='h-11'
            />
            {g.guests.length > 0 && (
              <datalist id={`${id}-guests`}>
                {g.guests.map((x) => (
                  <option key={x.email} value={x.email}>
                    {x.name ?? x.email}
                  </option>
                ))}
              </datalist>
            )}
          </Field>
          <Field label='Nivel' htmlFor={`${id}-level`}>
            <NativeSelect id={`${id}-level`} value={c.level} onChange={(e) => onChange({ level: e.target.value as Level | '' })}>
              <option value=''>{t('Sin indicar')}</option>
              {LEVEL_OPTIONS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {existing && (
            <p className='text-xs text-muted-foreground sm:col-span-2 lg:col-span-3'>
              {t(
                'Ya está en el panel: se le añaden las clases y se completa lo que le falte (apellidos, email, enlace, nivel, notas). No se cambia nada de lo que ya tiene.',
              )}
            </p>
          )}
        </div>
      )}
    </li>
  )
}
