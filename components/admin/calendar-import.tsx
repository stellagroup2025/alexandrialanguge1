'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { CalendarDays, Check, FileUp, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { importCalendarAction } from '@/app/admin/actions/import'
import { planImport, type ImportGroup, type ImportPlan, type ImportSeries } from '@/lib/admin/calendar-import'
import { formatDateTime, formatDayShort, WEEKDAYS } from '@/lib/admin/dates'
import { icsFromZip, parseIcs } from '@/lib/admin/ics'
import { calendarHref } from '@/lib/admin/panel-href'
import { useAdminData } from './admin-data'
import { Field, MoneyInput, NativeSelect, Notice } from './ui'

type Choice = { include: boolean; studentId: string; firstName: string; lastName: string }
type Totals = { students: number; reused: number; lessons: number; alreadyThere: number }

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

function describeSeries(s: ImportSeries) {
  const days = s.weekdays.map((d) => WEEKDAYS[d - 1].label.toLowerCase())
  const list = days.length > 1 ? `${days.slice(0, -1).join(', ')} y ${days[days.length - 1]}` : days[0]
  const every = s.intervalWeeks === 1 ? 'cada semana' : `cada ${s.intervalWeeks} semanas`
  const until = s.until ? `, hasta el ${formatDayShort(s.until)}` : ''
  return `${list[0].toUpperCase()}${list.slice(1)} a las ${s.time} · ${s.durationMin} min · ${every}, desde el ${formatDayShort(s.startsOn)}${until}`
}

/**
 * Importar desde Google Calendar: el archivo se lee aquí, en el navegador, y
 * no se guarda. Sólo se guardan los alumnos y clases que se confirmen.
 */
export function CalendarImport() {
  const data = useAdminData()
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

  const byName = useMemo(() => {
    const m = new Map<string, string>()
    for (const s of data.students) m.set(plain(`${s.first_name} ${s.last_name}`), s.id)
    return m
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
          studentId: byName.get(plain(`${g.firstName} ${g.lastName}`)) ?? '',
          firstName: g.firstName,
          lastName: g.lastName,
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
    const sum: Totals = { students: 0, reused: 0, lessons: 0, alreadyThere: 0 }
    setProgress({ done: 0, total: selected.length })
    // Por tandas: cada llamada al servidor es corta y, si algo falla, repetir no duplica.
    for (let i = 0; i < selected.length; i += BATCH) {
      const batch = selected.slice(i, i + BATCH).map((g) => {
        const c = choices[g.key]
        return {
          studentId: c.studentId || null,
          firstName: c.firstName,
          lastName: c.lastName,
          email: c.studentId ? null : g.email,
          meetingUrl: c.studentId ? null : g.meetingUrl,
          series: g.series,
          singles: g.singles,
        }
      })
      const r = await importCalendarAction({ priceCents, teacherId: teacherId || null, groups: batch })
      if (!r.ok) {
        setSaveError(
          `${r.error} Se importaron ${i} de ${selected.length}. Corrígelo y vuelve a pulsar «Importar»: lo ya importado no se duplica.`,
        )
        setProgress(null)
        return
      }
      sum.students += r.students
      sum.reused += r.reused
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
          <p className='font-medium'>Importación terminada.</p>
          <p>
            {totals.students} alumno{totals.students === 1 ? '' : 's'} nuevo{totals.students === 1 ? '' : 's'}
            {totals.reused > 0 && ` y ${totals.reused} que ya tenías`} · {totals.lessons} clase{totals.lessons === 1 ? '' : 's'} nueva
            {totals.lessons === 1 ? '' : 's'} en el calendario
            {totals.alreadyThere > 0 && ` · ${totals.alreadyThere} ya estaban y no se han duplicado`}.
          </p>
        </Notice>
        <p className='text-sm text-muted-foreground'>
          Revisa en cada alumno su teléfono y cómo paga. A partir de ahora, crea y mueve las clases aquí, en el panel.
        </p>
        <Button asChild className='h-11 rounded-full w-full'>
          <Link href={calendarHref(sp)} scroll={false}>
            <CalendarDays aria-hidden /> Ver el calendario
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
            En el ordenador, abre <strong>Google Calendar</strong> → ⚙️ <strong>Configuración</strong> →{' '}
            <strong>Importar y exportar</strong>.
          </li>
          <li>
            Pulsa <strong>Exportar</strong>: se descarga un archivo <strong>.zip</strong>.
          </li>
          <li>Súbelo aquí tal cual. Verás lo que se va a importar antes de guardar nada.</li>
        </ol>
        <label
          htmlFor='ics-file'
          className='flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed bg-white p-6 text-center hover:bg-accent'
        >
          {reading ? <Loader2 className='h-6 w-6 animate-spin' aria-hidden /> : <FileUp className='h-6 w-6' aria-hidden />}
          <span className='font-medium'>{reading ? 'Leyendo…' : 'Elegir el archivo (.zip o .ics)'}</span>
          <input
            id='ics-file'
            type='file'
            accept='.zip,.ics,text/calendar,application/zip'
            multiple
            className='sr-only'
            onChange={(e) => onFiles(e.target.files)}
          />
        </label>
        {readError && <Notice tone='danger'>{readError}</Notice>}
        <p className='text-xs text-muted-foreground'>
          El archivo se lee en este dispositivo y no se guarda. Sólo se importan las clases de hoy en adelante; lo pasado no se toca.
        </p>
      </div>
    )
  }

  const suggested = plan.groups.filter((g) => g.suggested)
  const others = plan.groups.filter((g) => !g.suggested)
  const { skipped } = plan
  const skippedText = [
    skipped.past && `${skipped.past} ya pasados`,
    skipped.allDay && `${skipped.allDay} de día entero`,
    skipped.cancelled && `${skipped.cancelled} cancelados`,
    skipped.unsupported && `${skipped.unsupported} que se repiten de otra forma (cada mes…): créalos a mano`,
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
        Marca lo que son clases y revisa el nombre de cada alumno. Si ya lo tienes en el panel, elígelo en «Alumno».
      </p>
      {skippedText.length > 0 && <p className='text-xs text-muted-foreground'>No se importan: {skippedText.join(' · ')}.</p>}

      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Precio por clase' htmlFor='import-price' hint='Para los alumnos nuevos. Luego lo puedes cambiar en cada uno.'>
          <MoneyInput id='import-price' valueCents={priceCents} onChange={setPriceCents} />
        </Field>
        {data.role !== 'teacher' && data.teachers.length > 0 && (
          <Field label='Profesor/a de los alumnos nuevos' htmlFor='import-teacher'>
            <NativeSelect id='import-teacher' value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
              <option value=''>Sin asignar</option>
              {data.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
      </div>

      {suggested.length > 0 ? (
        <ul className='space-y-2'>{suggested.map(row)}</ul>
      ) : (
        <Notice tone='info'>No hay nada que se repita. Si alguno de los eventos de abajo es una clase, márcalo.</Notice>
      )}

      {others.length > 0 && (
        <details className='rounded-xl border bg-white' open={suggested.length === 0}>
          <summary className='cursor-pointer p-3 text-sm font-medium'>
            Otros eventos sueltos ({others.length}): márcalos si alguno es una clase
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
              <Loader2 className='animate-spin' aria-hidden /> Importando {progress.done} de {progress.total}…
            </>
          ) : (
            <>
              <Check aria-hidden /> Importar {selected.length} alumno{selected.length === 1 ? '' : 's'}
            </>
          )}
        </Button>
        <Button variant='outline' className='h-12 rounded-full' disabled={!!progress} onClick={() => setPlan(null)}>
          Elegir otro archivo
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
  students: { id: string; first_name: string; last_name: string }[]
  timezone: string
  onChange: (c: Partial<Choice>) => void
}) {
  const id = `import-${g.key.replace(/[^a-z0-9]/g, '-')}`
  const changes = g.series.reduce((n, s) => n + s.exceptions.length, 0)
  return (
    <li className={`rounded-xl border bg-white p-3 text-sm space-y-2 ${c.include ? '' : 'opacity-70'}`}>
      <label className='flex items-start gap-2'>
        <input
          type='checkbox'
          className='mt-1 h-4 w-4'
          checked={c.include}
          onChange={(e) => onChange({ include: e.target.checked })}
          aria-label={`Importar «${g.title}»`}
        />
        <span className='min-w-0'>
          <span className='font-medium'>{g.title}</span>
          <span className='block text-muted-foreground'>
            {g.series.map((s, i) => (
              <span key={i} className='block'>
                {describeSeries(s)}
              </span>
            ))}
            {g.singles.length > 0 && (
              <span className='block'>
                {g.singles.length === 1
                  ? `1 clase: ${formatDateTime(g.singles[0].start, timezone)}`
                  : `${g.singles.length} clases sueltas, la primera ${formatDateTime(g.singles[0].start, timezone)}`}
              </span>
            )}
            {changes > 0 && <span className='block'>Con {changes} cambio{changes === 1 ? '' : 's'} (clases movidas o quitadas)</span>}
            {(g.email || g.meetingUrl) && (
              <span className='block'>{[g.email, g.meetingUrl && 'enlace de videollamada'].filter(Boolean).join(' · ')}</span>
            )}
          </span>
        </span>
      </label>
      {c.include && (
        <div className='grid gap-2 sm:grid-cols-3'>
          <Field label='Alumno' htmlFor={`${id}-student`}>
            <NativeSelect id={`${id}-student`} value={c.studentId} onChange={(e) => onChange({ studentId: e.target.value })}>
              <option value=''>Nuevo alumno</option>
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
        </div>
      )}
    </li>
  )
}
