'use client'

import Link from 'next/link'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { ChevronLeft, ChevronRight, Plus, User, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  addDays,
  addMonths,
  formatDayLong,
  formatMonthYear,
  formatTime,
  formatWeekTitle,
  formatWeekdayShort,
  isoWeekNumber,
  startOfMonth,
  startOfWeek,
  weekdays,
  zonedParts,
} from '@/lib/admin/dates'
import { schoolDayOffAny } from '@/lib/admin/school-calendar'
import { lessonPaymentState, lessonStatusState } from '@/lib/admin/lesson-logic'
import { formatCents } from '@/lib/admin/money'
import { studentName } from '@/lib/admin/labels'
import { studentCalendarClass } from './student-color'
import type { LessonView } from '@/lib/admin/queries'
import { interpolate, type T } from '@/lib/i18n/core'
import { useAdminData } from './admin-data'
import { useI18n } from './i18n'
import { LessonCard } from './lesson-card'
import { LessonFormDialog } from './lesson-form-dialog'
import { usePanelLinks } from './panel-sheet'
import { StudentFormDialog } from './student-form-dialog'
import { Sheet } from './ui'

export type CalendarView = 'auto' | 'dia' | 'semana' | 'mes'
type TimeOff = { starts_on: string; ends_on: string; reason: string }

const PX_PER_MIN = 0.9 // 54 px por hora
const SLOT_MIN = 30

/** Estado de una clase en el calendario. */
type BlockState = 'scheduled' | 'unfinished' | 'pending' | 'done' | 'noshow' | 'cancelled'
type Look = { state: BlockState; label: string }

/** Estado de cada clase: siempre con texto; el color del bloque es el del alumno. */
function blockLook(l: LessonView, t: T = (s, v) => interpolate(s, v)): Look {
  if (l.status === 'cancelled') return { state: 'cancelled', label: t('Cancelada') }
  if (l.status === 'no_show') return { state: 'noshow', label: t('No asistió') }
  if (l.status === 'completed') {
    const pay = lessonPaymentState({ status: l.status, billing: l.billing, billingMode: l.student.billing_mode, charge: l.charge })
    if (pay.tone === 'warning') return { state: 'pending', label: `${t(pay.label)}${l.charge ? ` ${formatCents(l.charge.open_cents)}` : ''}` }
    return { state: 'done', label: `✓ ${t(pay.label)}` }
  }
  const st = lessonStatusState(l.status, l.starts_at)
  if (st.label === 'Sin finalizar') return { state: 'unfinished', label: t('Sin finalizar') }
  return { state: 'scheduled', label: l.confirmation_status === 'confirmed' ? t('Confirmada') : formatCents(l.price_cents) }
}

/** Punto de estado junto al texto: verde hecho, ámbar pendiente, rojo no asistió. */
const STATE_DOT: Record<BlockState, string | null> = {
  scheduled: null,
  unfinished: 'bg-amber-500',
  pending: 'bg-amber-500',
  done: 'bg-emerald-600',
  noshow: 'bg-red-600',
  cancelled: null,
}

/** Etiqueta de estado (ficha de un grupo): aquí el color sí es el del estado. */
const STATE_PILL: Record<BlockState, string> = {
  scheduled: 'bg-sky-50 border-sky-200 text-sky-900',
  unfinished: 'bg-amber-50 border-amber-400 border-dashed text-amber-950',
  pending: 'bg-amber-50 border-amber-300 text-amber-950',
  done: 'bg-emerald-50 border-emerald-300 text-emerald-950',
  noshow: 'bg-red-50 border-red-300 text-red-900',
  cancelled: 'bg-zinc-50 border-zinc-200 text-zinc-500 line-through',
}

/** Días sin cole de toda la Comunidad y fiestas locales de los municipios de los alumnos. */
function useSchoolOff() {
  const data = useAdminData()
  const towns = useMemo(() => [...new Set(data.students.map((s) => s.school_town ?? null))], [data.students])
  return useCallback((d: string) => schoolDayOffAny(d, towns), [towns])
}

function StateDot({ state }: { state: BlockState }) {
  const cls = STATE_DOT[state]
  return cls ? <span aria-hidden className={cn('mr-1 inline-block h-2 w-2 rounded-full align-[1px] ring-2 ring-white', cls)} /> : null
}

/**
 * Color del bloque: el del alumno (un grupo va en gris). La cancelada se apaga y
 * la que está sin finalizar lleva un contorno discontinuo ámbar por fuera del
 * bloque (se ve sobre cualquier color), porque pide acción.
 */
function itemClass(l: CalItem, state: BlockState) {
  if (state === 'cancelled') return 'bg-zinc-100 border-zinc-200 text-zinc-500 line-through'
  const base = l.members ? 'bg-slate-200 border-slate-300 border-l-4 border-l-slate-500 text-slate-900' : studentCalendarClass(l.student)
  return cn(base, state === 'unfinished' && 'outline-dashed outline-2 outline-offset-1 outline-amber-500')
}

/** Un bloque del calendario: una clase o, si es en grupo, las de todos sus alumnos. */
type CalItem = LessonView & { members?: LessonView[] }

/** Junta en un bloque las clases del mismo grupo a la misma hora. */
function mergeGroups(lessons: LessonView[]): CalItem[] {
  const out: CalItem[] = []
  const groups = new Map<string, LessonView[]>()
  for (const l of lessons) {
    if (!l.group_id) {
      out.push(l)
      continue
    }
    const key = `${l.group_id}|${l.starts_at}`
    const g = groups.get(key)
    if (g) g.push(l)
    else {
      const list = [l]
      groups.set(key, list)
      out.push({ ...l, members: list })
    }
  }
  return out.map((it) => {
    if (!it.members) return it
    if (it.members.length < 2) return { ...it.members[0] }
    const members = [...it.members].sort((a, b) => a.student.first_name.localeCompare(b.student.first_name, 'es'))
    const active = members.filter((m) => m.status !== 'cancelled')
    // El bloque ocupa lo que dure la más larga del grupo.
    return { ...members[0], members, status: active.length ? active[0].status : 'cancelled', duration_min: Math.max(...members.map((m) => m.duration_min)) }
  })
}

/** Nombre del bloque: el alumno o «Grupo: Ana, Luis…». */
function itemName(l: CalItem, full = false, t: T = (s, v) => interpolate(s, v)) {
  if (l.members) {
    const names = l.members.filter((m) => m.status !== 'cancelled').map((m) => m.student.first_name)
    return t('Grupo: {names}', { names: (names.length ? names : l.members.map((m) => m.student.first_name)).join(', ') })
  }
  return full ? studentName(l.student) : l.student.first_name
}

/** Aspecto de un grupo: manda lo que pide acción (sin finalizar, pendiente de cobro). */
function itemLook(l: CalItem, t: T = (s, v) => interpolate(s, v)): Look {
  if (!l.members) return blockLook(l, t)
  const active = l.members.filter((m) => m.status !== 'cancelled')
  if (!active.length) return { state: 'cancelled', label: t('Cancelada') }
  const looks = active.map((m) => blockLook(m, t))
  const unfinished = looks.filter((x) => x.state === 'unfinished').length
  if (unfinished) return { state: 'unfinished', label: t('Sin finalizar ({n}/{total})', { n: unfinished, total: active.length }) }
  const pending = looks.filter((x) => x.state === 'pending').length
  if (pending) return { state: 'pending', label: t('{n} por cobrar', { n: pending }) }
  if (active.every((m) => m.status === 'completed' || m.status === 'no_show'))
    return { state: looks[0].state, label: t('✓ Grupo de {n}', { n: active.length }) }
  const total = active.reduce((a, m) => a + m.price_cents, 0)
  return { state: looks[0].state, label: t('{n} alumnos · {amount}', { n: active.length, amount: formatCents(total) }) }
}

function minutesOf(iso: string, tz: string) {
  const [h, m] = zonedParts(iso, tz).time.split(':').map(Number)
  return h * 60 + m
}

type Placed = { lesson: CalItem; start: number; end: number; lane: number; lanes: number }

/** Reparte en carriles las clases que se solapan para que no se tapen. */
function layoutDay(lessons: CalItem[], tz: string): Placed[] {
  const items: Placed[] = lessons
    .map((l) => {
      const start = minutesOf(l.starts_at, tz)
      return { lesson: l, start, end: start + l.duration_min, lane: 0, lanes: 1 }
    })
    .sort((a, b) => a.start - b.start)
  const out: Placed[] = []
  let cluster: Placed[] = []
  let clusterEnd = -1
  const flush = () => {
    const laneEnds: number[] = []
    for (const it of cluster) {
      let lane = laneEnds.findIndex((e) => e <= it.start)
      if (lane < 0) {
        lane = laneEnds.length
        laneEnds.push(it.end)
      } else laneEnds[lane] = it.end
      it.lane = lane
    }
    for (const it of cluster) it.lanes = laneEnds.length
    out.push(...cluster)
    cluster = []
  }
  for (const it of items) {
    if (cluster.length && it.start >= clusterEnd) flush()
    cluster.push(it)
    clusterEnd = Math.max(clusterEnd, it.end)
  }
  if (cluster.length) flush()
  return out
}

export function Calendar({
  view,
  day,
  today,
  lessons,
  timeOff,
}: {
  view: CalendarView
  day: string
  today: string
  lessons: LessonView[]
  timeOff: TimeOff[]
}) {
  const data = useAdminData()
  const tz = data.timezone
  const links = usePanelLinks()
  const { t, lang } = useI18n()
  // Clase abierta. En ordenador, como en Google Calendar, la tarjeta sale pegada al
  // bloque que se ha pulsado (`anchor`); en móvil, en una hoja desde abajo.
  const [opened, setOpened] = useState<{ id: string; anchor: HTMLElement | null } | null>(null)
  const openLessonId = opened?.id ?? null
  const closedAt = useRef(0)
  const openAt = (id: string, el?: HTMLElement | null) =>
    setOpened({ id, anchor: el && window.matchMedia('(min-width: 768px)').matches ? el : null })
  const closeLesson = () => {
    closedAt.current = Date.now()
    setOpened(null)
  }
  const [slot, setSlot] = useState<{ date: string; time: string } | null>(null)
  const [newStudentSlot, setNewStudentSlot] = useState<{ date: string; time: string } | null>(null)

  const items = useMemo(() => mergeGroups(lessons), [lessons])
  const byDay = useMemo(() => {
    const map = new Map<string, CalItem[]>()
    for (const l of items) {
      const d = zonedParts(l.starts_at, tz).date
      map.set(d, [...(map.get(d) ?? []), l])
    }
    return map
  }, [items, tz])
  const offOn = (d: string) => timeOff.find((t) => d >= t.starts_on && d <= t.ends_on)
  const openLesson = items.find((l) => l.id === openLessonId) ?? null

  const weekStart = startOfWeek(day)
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  // Horario visible: 8:00–22:00, ampliado si hay clases fuera.
  const [startHour, endHour] = useMemo(() => {
    let lo = 8
    let hi = 22
    for (const l of lessons) {
      const s = minutesOf(l.starts_at, tz)
      lo = Math.min(lo, Math.floor(s / 60))
      hi = Math.max(hi, Math.ceil((s + l.duration_min) / 60))
    }
    return [lo, Math.min(24, hi)]
  }, [lessons, tz])

  const grid = (days: string[]) => (
    <TimeGrid
      days={days}
      byDay={byDay}
      today={today}
      tz={tz}
      startHour={startHour}
      endHour={endHour}
      offOn={offOn}
      onOpen={openAt}
      openId={openLessonId}
      // El clic que cierra la tarjeta no crea además una clase en el hueco.
      onSlot={(date, time) => Date.now() - closedAt.current > 400 && setSlot({ date, time })}
    />
  )

  const newLesson = () => setSlot({ date: day >= today ? day : today, time: '17:00' })

  return (
    <>
      {/* Columna izquierda (ordenador), como en Google Calendar: crear y mini mes. Los filtros y avisos los pone la página debajo. */}
      <aside className='hidden lg:col-start-1 lg:row-start-1 lg:block'>
        <button
          type='button'
          onClick={newLesson}
          className='inline-flex h-14 items-center gap-3 rounded-2xl border bg-white pl-4 pr-6 text-sm font-medium shadow-md transition-shadow hover:shadow-lg'
        >
          <Plus className='h-6 w-6 text-primary' aria-hidden /> {t('Crear')}
        </button>
        <MiniMonth day={day} today={today} view={view} />
      </aside>

    <div className='min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1'>
      <Toolbar view={view} day={day} today={today} onNew={newLesson} />

      {view === 'mes' ? (
        <MonthGrid day={day} today={today} byDay={byDay} offOn={offOn} tz={tz} onOpen={openAt} openId={openLessonId} />
      ) : view === 'dia' ? (
        <>
          <WeekStrip days={weekDays} day={day} today={today} byDay={byDay} view='dia' />
          {grid([day])}
        </>
      ) : view === 'semana' ? (
        <>
          <div className='hidden md:block'>{grid(weekDays)}</div>
          <div className='md:hidden'>
            <WeekList days={weekDays} today={today} byDay={byDay} offOn={offOn} tz={tz} onOpen={openAt} />
          </div>
        </>
      ) : (
        <>
          {/* Automático: semana en escritorio, día en móvil */}
          <div className='hidden md:block'>{grid(weekDays)}</div>
          <div className='md:hidden'>
            <WeekStrip days={weekDays} day={day} today={today} byDay={byDay} view='auto' />
            {grid([day])}
          </div>
        </>
      )}

      <p className='mt-2 text-xs text-muted-foreground'>{t('Toca una clase para gestionarla o un hueco libre para crear una.')}</p>

      {openLesson &&
        (() => {
          const title = `${formatDayLong(zonedParts(openLesson.starts_at, tz).date, lang)} · ${formatTime(openLesson.starts_at, tz)}`
          const group = openLesson.members
          const sheetBody = group ? (
            <GroupCard members={group} />
          ) : (
            <>
              <LessonCard lesson={openLesson} />
              <Button asChild variant='ghost' className='h-11 rounded-full w-full'>
                <Link href={links.student(openLesson.student.id)} scroll={false} onClick={closeLesson}>
                  <User aria-hidden /> {t('Ver todo sobre {name}', { name: openLesson.student.first_name })}
                </Link>
              </Button>
            </>
          )
          const anchor = opened?.anchor
          if (!anchor?.isConnected) {
            return (
              <Sheet open onOpenChange={(o) => !o && closeLesson()} title={title}>
                {sheetBody}
              </Sheet>
            )
          }
          return (
            <PopoverPrimitive.Root open onOpenChange={(o) => !o && closeLesson()}>
              <PopoverPrimitive.Anchor virtualRef={{ current: anchor }} />
              <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content
                  side='right'
                  align='start'
                  sideOffset={8}
                  collisionPadding={12}
                  aria-label={title}
                  // Lo que se abre desde la tarjeta (finalizar, menú, mensaje…) no la cierra.
                  onInteractOutside={(e) => {
                    const el = e.target as HTMLElement | null
                    if (el?.closest('[role="dialog"],[role="menu"],[data-sonner-toaster]')) e.preventDefault()
                  }}
                  className='z-50 w-[24rem] max-w-[calc(100vw-1.5rem)] max-h-[var(--radix-popover-content-available-height)] overflow-y-auto rounded-2xl border bg-white shadow-2xl outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95'
                >
                  {group ? (
                    <div className='p-4'>
                      <div className='mb-3 flex items-center gap-2'>
                        <p className='min-w-0 flex-1 truncate text-sm font-medium first-letter:uppercase'>{title}</p>
                        <PopoverPrimitive.Close
                          aria-label={t('Cerrar')}
                          className='-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground'
                        >
                          <X className='h-4 w-4' aria-hidden />
                        </PopoverPrimitive.Close>
                      </div>
                      <GroupCard members={group} />
                    </div>
                  ) : (
                    <LessonCard lesson={openLesson} variant='popover' onClose={closeLesson} />
                  )}
                </PopoverPrimitive.Content>
              </PopoverPrimitive.Portal>
            </PopoverPrimitive.Root>
          )
        })()}

      {slot && (
        <LessonFormDialog
          open
          onOpenChange={(o) => !o && setSlot(null)}
          mode='create'
          students={data.students}
          timezone={tz}
          defaultDate={slot.date}
          defaultTime={slot.time}
          defaults={data.defaults}
          onNewStudent={(date, time) => {
            setSlot(null)
            setNewStudentSlot({ date, time })
          }}
        />
      )}
      {newStudentSlot && (
        <StudentFormDialog
          open
          onOpenChange={(o) => !o && setNewStudentSlot(null)}
          timezone={tz}
          defaults={data.defaults}
          slot={newStudentSlot}
          stayAfterCreate
        />
      )}

      {/* Botón flotante en móvil */}
      <button
        type='button'
        onClick={newLesson}
        className='md:hidden fixed right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 h-14 w-14 rounded-full bg-primary text-primary-foreground shadow-lg flex items-center justify-center'
        aria-label={t('Nueva clase')}
      >
        <Plus className='h-6 w-6' aria-hidden />
      </button>
    </div>
    </>
  )
}

/** Mini mes de la columna izquierda: ir a cualquier día con un toque. */
function MiniMonth({ day, today, view }: { day: string; today: string; view: CalendarView }) {
  const links = usePanelLinks()
  const { t, lang } = useI18n()
  const [month, setMonth] = useState(startOfMonth(day))
  useEffect(() => setMonth(startOfMonth(day)), [day])
  const v = view === 'auto' ? undefined : view
  const first = startOfWeek(month)
  const weeks = Array.from({ length: 6 }, (_, i) => addDays(first, 7 * i))
  const selectedWeek = startOfWeek(day)
  const weekView = view === 'semana' || view === 'auto'

  return (
    <nav aria-label={t('Ir a una fecha')} className='mt-5'>
      <div className='flex items-center justify-between'>
        <p className='pl-1 text-sm font-medium first-letter:uppercase'>{formatMonthYear(month, lang)}</p>
        <div className='flex'>
          <button type='button' onClick={() => setMonth(addMonths(month, -1))} aria-label={t('Mes anterior')} className='flex h-7 w-7 items-center justify-center rounded-full hover:bg-accent'>
            <ChevronLeft className='h-4 w-4' aria-hidden />
          </button>
          <button type='button' onClick={() => setMonth(addMonths(month, 1))} aria-label={t('Mes siguiente')} className='flex h-7 w-7 items-center justify-center rounded-full hover:bg-accent'>
            <ChevronRight className='h-4 w-4' aria-hidden />
          </button>
        </div>
      </div>
      <div className='mt-1 grid grid-cols-[1.5rem_repeat(7,minmax(0,1fr))] items-center text-center text-xs'>
        <span />
        {weekdays(lang).map((w) => (
          <span key={w.value} className='py-1 text-[11px] text-muted-foreground' aria-hidden>
            {w.short.slice(0, 1).toUpperCase()}
          </span>
        ))}
        {weeks.map((ws) => (
          <Fragment key={ws}>
            <span className={cn('flex h-7 items-center justify-center rounded-l text-[10px] text-muted-foreground tabular', weekView && ws === selectedWeek ? 'bg-primary/10' : 'bg-muted/60')} aria-hidden>
              {isoWeekNumber(ws)}
            </span>
            {Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((d, i) => (
              <span key={d} className={cn('flex h-7 items-center justify-center', weekView && ws === selectedWeek && 'bg-primary/10', weekView && ws === selectedWeek && i === 6 && 'rounded-r')}>
                <Link
                  href={links.calendar({ v, d: d === today ? undefined : d })}
                  scroll={false}
                  title={formatDayLong(d, lang)}
                  aria-current={d === day ? 'date' : undefined}
                  className={cn(
                    'flex h-6 w-6 items-center justify-center rounded-full tabular hover:bg-accent',
                    !d.startsWith(month.slice(0, 7)) && 'text-muted-foreground/60',
                    d === day && d !== today && 'bg-primary/20 font-semibold text-primary',
                    d === today && 'bg-primary font-semibold text-primary-foreground hover:bg-primary',
                  )}
                >
                  {Number(d.slice(8))}
                </Link>
              </span>
            ))}
          </Fragment>
        ))}
      </div>
    </nav>
  )
}

function Toolbar({ view, day, today, onNew }: { view: CalendarView; day: string; today: string; onNew: () => void }) {
  const links = usePanelLinks()
  const { t, lang } = useI18n()
  const weekStart = startOfWeek(day)
  const v = view === 'auto' ? undefined : view
  const go = (d: string) => links.calendar({ v, d: d === today ? undefined : d })

  // Anterior/siguiente según la vista (en automático: semana en escritorio, día en móvil).
  const stepDay = (n: number) => go(addDays(day, n))
  const stepWeek = (n: number) => go(addDays(day, 7 * n))
  const stepMonth = (n: number) => go(addMonths(startOfMonth(day), n))

  const weekTitle = formatWeekTitle(weekStart, lang)
  const weekBadge = <span className='rounded-md bg-muted px-2 py-0.5 text-xs font-normal text-muted-foreground tabular whitespace-nowrap'>{t('Semana {n}', { n: isoWeekNumber(day) })}</span>
  const title =
    view === 'mes' ? formatMonthYear(day, lang) : view === 'dia' ? formatDayLong(day, lang) : view === 'semana' ? weekTitle : null

  const arrows = (prev: string, next: string, cls?: string) => (
    <div className={cn('flex', cls)}>
      <Button asChild variant='ghost' size='icon' className='h-10 w-10 rounded-full'>
        <Link href={prev} scroll={false} aria-label={t('Anterior')}>
          <ChevronLeft aria-hidden />
        </Link>
      </Button>
      <Button asChild variant='ghost' size='icon' className='h-10 w-10 rounded-full'>
        <Link href={next} scroll={false} aria-label={t('Siguiente')}>
          <ChevronRight aria-hidden />
        </Link>
      </Button>
    </div>
  )

  const viewLink = (key: 'dia' | 'semana' | 'mes', label: string) => {
    const active = view === key
    const autoActive = view === 'auto' && (key === 'dia' ? 'max-md:bg-primary max-md:text-primary-foreground' : key === 'semana' ? 'md:bg-primary md:text-primary-foreground' : '')
    return (
      <Link
        key={key}
        href={links.calendar({ v: key, d: day === today ? undefined : day })}
        scroll={false}
        aria-current={active ? 'page' : undefined}
        className={cn('rounded-full px-3 py-1.5 text-sm', active ? 'bg-primary text-primary-foreground' : 'hover:bg-accent', autoActive)}
      >
        {t(label)}
      </Link>
    )
  }

  return (
    <div className='mb-3 flex flex-wrap items-center gap-x-2 gap-y-2'>
      <Button asChild variant='outline' className='h-10 rounded-full px-5'>
        <Link href={links.calendar({ v })} scroll={false} aria-current={day === today ? 'date' : undefined}>
          {t('Hoy')}
        </Link>
      </Button>
      {view === 'auto' ? (
        <>
          {arrows(stepDay(-1), stepDay(1), 'md:hidden')}
          {arrows(stepWeek(-1), stepWeek(1), 'hidden md:flex')}
        </>
      ) : view === 'mes' ? (
        arrows(stepMonth(-1), stepMonth(1))
      ) : view === 'semana' ? (
        arrows(stepWeek(-1), stepWeek(1))
      ) : (
        arrows(stepDay(-1), stepDay(1))
      )}
      <h1 className='flex min-w-0 items-center gap-2 text-lg font-normal md:text-[22px]'>
        <span className='first-letter:uppercase'>
          {title ?? (
            <>
              <span className='inline-block first-letter:uppercase md:hidden'>{formatDayLong(day, lang)}</span>
              <span className='hidden first-letter:uppercase md:inline-block'>{weekTitle}</span>
            </>
          )}
        </span>
        {view !== 'mes' && <span className={cn('hidden', view === 'auto' ? 'md:inline-flex' : 'sm:inline-flex')}>{weekBadge}</span>}
      </h1>
      <div className='ml-auto flex items-center gap-2'>
        <nav aria-label={t('Vista del calendario')} className='flex gap-0.5 rounded-full border bg-white p-0.5'>
          {viewLink('dia', 'Día')}
          {viewLink('semana', 'Semana')}
          {viewLink('mes', 'Mes')}
        </nav>
        <Button className='hidden md:inline-flex lg:hidden h-10 rounded-full' onClick={onNew}>
          <Plus aria-hidden /> {t('Clase')}
        </Button>
      </div>
    </div>
  )
}

function WeekStrip({
  days,
  day,
  today,
  byDay,
  view,
}: {
  days: string[]
  day: string
  today: string
  byDay: Map<string, CalItem[]>
  view: 'dia' | 'auto'
}) {
  const links = usePanelLinks()
  const { t, lang } = useI18n()
  const wd = weekdays(lang)
  return (
    <nav aria-label={t('Días de la semana')} className='mb-2 grid grid-cols-7 gap-1'>
      {days.map((d, i) => {
        const n = (byDay.get(d) ?? []).filter((l) => l.status !== 'cancelled').length
        const active = d === day
        return (
          <Link
            key={d}
            href={links.calendar({ v: view === 'auto' ? undefined : 'dia', d: d === today ? undefined : d })}
            scroll={false}
            aria-current={active ? 'date' : undefined}
            aria-label={t('{day}: {n} clases', { day: formatDayLong(d, lang), n })}
            className={cn(
              'flex flex-col items-center rounded-xl py-1.5 text-xs',
              active ? 'bg-primary text-primary-foreground' : d === today ? 'bg-primary/10 text-primary' : 'bg-white border',
            )}
          >
            <span>{wd[i].short}</span>
            <span className='text-base font-semibold tabular leading-tight'>{Number(d.slice(8))}</span>
            <span className={cn('h-1.5 flex gap-0.5', n === 0 && 'invisible')} aria-hidden>
              {Array.from({ length: Math.min(n, 4) }, (_, k) => (
                <span key={k} className={cn('h-1.5 w-1.5 rounded-full', active ? 'bg-primary-foreground' : 'bg-primary')} />
              ))}
            </span>
          </Link>
        )
      })}
    </nav>
  )
}

function TimeGrid({
  days,
  byDay,
  today,
  tz,
  startHour,
  endHour,
  offOn,
  onOpen,
  openId,
  onSlot,
}: {
  days: string[]
  byDay: Map<string, CalItem[]>
  today: string
  tz: string
  startHour: number
  endHour: number
  offOn: (d: string) => TimeOff | undefined
  onOpen: (id: string, el?: HTMLElement | null) => void
  openId?: string | null
  onSlot: (date: string, time: string) => void
}) {
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i)
  const height = (endHour - startHour) * 60 * PX_PER_MIN
  const hourPx = 60 * PX_PER_MIN
  const multi = days.length > 1
  const rootRef = useRef<HTMLDivElement>(null)
  const firstDay = days[0]
  const { t, lang } = useI18n()
  const schoolOff = useSchoolOff()

  // Vista de un día (móvil): si la primera clase queda fuera de la pantalla, se acerca.
  useEffect(() => {
    if (multi) return
    const el = rootRef.current?.querySelector<HTMLElement>('[data-first-lesson]')
    if (el && el.getBoundingClientRect().top > window.innerHeight - 80) el.scrollIntoView({ block: 'center' })
  }, [multi, firstDay]) // sólo al cambiar de día

  // Línea de "ahora" (sólo en cliente para no desajustar la hidratación).
  const [now, setNow] = useState<{ date: string; min: number } | null>(null)
  useEffect(() => {
    const tick = () => {
      const p = zonedParts(new Date(), tz)
      const [h, m] = p.time.split(':').map(Number)
      setNow({ date: p.date, min: h * 60 + m })
    }
    tick()
    const t = window.setInterval(tick, 60_000)
    return () => window.clearInterval(t)
  }, [tz])

  return (
    <div ref={rootRef} className='rounded-2xl border bg-white overflow-clip'>
      {multi && (
        <div className='sticky top-14 z-20 grid rounded-t-2xl border-b bg-white' style={{ gridTemplateColumns: `3.5rem repeat(${days.length}, minmax(0, 1fr))` }}>
          <div />
          {days.map((d) => {
            const off = offOn(d)
            const school = schoolOff(d)
            return (
              <div key={d} className='min-w-0 border-l px-1 pb-1.5 pt-2 text-center'>
                <p className={cn('text-[11px] font-medium uppercase tracking-wide text-muted-foreground', d === today && 'text-primary')}>{formatWeekdayShort(d, lang)}</p>
                <p
                  className={cn(
                    'mx-auto mt-0.5 flex h-11 w-11 items-center justify-center rounded-full text-2xl tabular',
                    d === today && 'bg-primary text-primary-foreground',
                  )}
                >
                  {Number(d.slice(8))}
                </p>
                {/* Día no laborable: como un evento de todo el día. */}
                {off && <p className='mt-1 truncate rounded bg-sky-700 px-1.5 py-0.5 text-left text-[11px] font-medium text-white'>{off.reason}</p>}
                {/* Sin cole: aviso de que es fácil que cancelen. */}
                {school && (
                  <p className='mt-1 truncate rounded bg-violet-100 px-1.5 py-0.5 text-left text-[11px] font-medium text-violet-900' title={t('Sin cole: {reason}', { reason: t(school.label) })}>
                    {t(school.label)}
                  </p>
                )}
              </div>
            )
          })}
        </div>
      )}
      {!multi && offOn(days[0]) && (
        <p className='border-b bg-sky-50 px-3 py-1.5 text-sm text-sky-900'>{t('No laborable: {reason}', { reason: offOn(days[0])!.reason })}</p>
      )}
      {!multi && schoolOff(days[0]) && (
        <p className='border-b bg-violet-50 px-3 py-1.5 text-sm text-violet-900'>
          {t('Sin cole: {reason}. Es fácil que cancelen.', { reason: t(schoolOff(days[0])!.label) })}
        </p>
      )}
      <div className='grid relative' style={{ gridTemplateColumns: `${multi ? '3.5rem' : '3rem'} repeat(${days.length}, minmax(0, 1fr))` }}>
        <div className='relative' style={{ height }}>
          {hours.map((h, i) => (
            <span key={h} className='absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground tabular' style={{ top: i * hourPx }}>
              {i === 0 ? '' : `${String(h).padStart(2, '0')}:00`}
            </span>
          ))}
        </div>
        {days.map((d) => {
          const placed = layoutDay(byDay.get(d) ?? [], tz)
          return (
            <div
              key={d}
              data-day={d}
              className={cn('relative border-l cursor-pointer', offOn(d) && 'bg-sky-50/60', d === today && multi && 'bg-primary/[0.03]')}
              style={{
                height,
                backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${hourPx - 1}px, hsl(var(--border)) ${hourPx - 1}px, hsl(var(--border)) ${hourPx}px)`,
              }}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                const min = startHour * 60 + (e.clientY - rect.top) / PX_PER_MIN
                const rounded = Math.max(startHour * 60, Math.floor(min / SLOT_MIN) * SLOT_MIN)
                onSlot(d, `${String(Math.floor(rounded / 60)).padStart(2, '0')}:${String(rounded % 60).padStart(2, '0')}`)
              }}
              role='presentation'
            >
              {now && now.date === d && now.min >= startHour * 60 && now.min <= endHour * 60 && (
                <div className='pointer-events-none absolute inset-x-0 z-20 border-t-2 border-red-500' style={{ top: (now.min - startHour * 60) * PX_PER_MIN }} aria-hidden>
                  <span className='absolute -left-1 -top-[5px] h-2 w-2 rounded-full bg-red-500' />
                </div>
              )}
              {placed.map(({ lesson: l, start, lane, lanes }, idx) => {
                const look = itemLook(l, t)
                const h = Math.max(26, l.duration_min * PX_PER_MIN - 2)
                const time = formatTime(l.starts_at, tz)
                return (
                  <button
                    key={l.id}
                    type='button'
                    data-first-lesson={idx === 0 ? '' : undefined}
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpen(l.id, e.currentTarget)
                    }}
                    aria-label={`${itemName(l, true, t)}, ${time}, ${look.label}`}
                    aria-haspopup='dialog'
                    aria-expanded={l.id === openId}
                    className={cn(
                      'absolute z-10 overflow-hidden rounded-md border px-2 py-1 text-left text-xs leading-tight transition-shadow hover:brightness-95 hover:shadow-md focus-visible:ring-2 focus-visible:ring-primary',
                      itemClass(l, look.state),
                      l.id === openId && 'z-20 shadow-lg brightness-95',
                    )}
                    style={{
                      top: (start - startHour * 60) * PX_PER_MIN + 1,
                      height: h,
                      left: `calc(${(lane / lanes) * 100}% + 2px)`,
                      width: `calc(${100 / lanes}% - 4px)`,
                    }}
                  >
                    <span className='block truncate font-medium'>
                      {l.members ? itemName(l, false, t) : l.student.first_name}
                      {!multi && !l.members && ` ${l.student.last_name}`}
                      {/* Bloque corto: hora y estado en la misma línea (nunca sólo el color). */}
                      {h < 40 && (
                        <span className='font-normal opacity-90'>
                          , <span className='tabular'>{time}</span> · <StateDot state={look.state} />
                          {look.label}
                        </span>
                      )}
                    </span>
                    {h >= 40 && (
                      <span className='block truncate opacity-90'>
                        <span className='tabular'>{time}</span> · <StateDot state={look.state} />
                        {look.label}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function WeekList({
  days,
  today,
  byDay,
  offOn,
  tz,
  onOpen,
}: {
  days: string[]
  today: string
  byDay: Map<string, CalItem[]>
  offOn: (d: string) => TimeOff | undefined
  tz: string
  onOpen: (id: string) => void
}) {
  const { t, lang } = useI18n()
  const schoolOff = useSchoolOff()
  return (
    <div className='space-y-3'>
      {days.map((d) => {
        const ls = byDay.get(d) ?? []
        return (
          <section key={d}>
            <h2 className={cn('mb-1 text-sm font-semibold first-letter:uppercase', d === today ? 'text-primary' : 'text-muted-foreground')}>
              {formatDayLong(d, lang)}
              {offOn(d) && <span className='ml-1 font-normal text-sky-800'>· {offOn(d)!.reason}</span>}
              {schoolOff(d) && <span className='ml-1 font-normal text-violet-800'>· {t('Sin cole · {reason}', { reason: t(schoolOff(d)!.label) })}</span>}
            </h2>
            {ls.length === 0 ? (
              <p className='text-xs text-muted-foreground'>{t('Sin clases')}</p>
            ) : (
              <div className='space-y-1'>
                {ls.map((l) => {
                  const look = itemLook(l, t)
                  return (
                    <button
                      key={l.id}
                      type='button'
                      onClick={() => onOpen(l.id)}
                      className={cn('flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm', itemClass(l, look.state))}
                    >
                      <span className='tabular font-semibold'>{formatTime(l.starts_at, tz)}</span>
                      <span className='truncate flex-1'>{itemName(l, true, t)}</span>
                      <span className='text-xs whitespace-nowrap'>
                        <StateDot state={look.state} />
                        {look.label}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

function MonthGrid({
  day,
  today,
  byDay,
  offOn,
  tz,
  onOpen,
  openId,
}: {
  day: string
  today: string
  byDay: Map<string, CalItem[]>
  offOn: (d: string) => TimeOff | undefined
  tz: string
  onOpen: (id: string, el?: HTMLElement | null) => void
  openId?: string | null
}) {
  const links = usePanelLinks()
  const { t, lang } = useI18n()
  const schoolOff = useSchoolOff()
  const month = day.slice(0, 7)
  const from = startOfWeek(startOfMonth(day))
  const to = addDays(startOfWeek(addDays(addMonths(startOfMonth(day), 1), -1)), 7)
  const days: string[] = []
  for (let d = from; d < to; d = addDays(d, 1)) days.push(d)
  return (
    <div>
      <div className='grid grid-cols-7 gap-1 mb-1 text-center text-xs font-medium text-muted-foreground'>
        {weekdays(lang).map((w) => (
          <div key={w.value}>{w.short}</div>
        ))}
      </div>
      <div className='grid grid-cols-7 gap-1'>
        {days.map((d) => {
          const ls = (byDay.get(d) ?? []).filter((l) => l.status !== 'cancelled')
          const pending = ls.filter((l) => ['pending', 'unfinished'].includes(itemLook(l, t).state)).length
          const school = schoolOff(d)
          return (
            <div
              key={d}
              className={cn(
                'relative rounded-lg border p-1.5 min-h-[56px] sm:min-h-[88px] text-xs hover:border-primary/50',
                d.startsWith(month) ? 'bg-white' : 'bg-transparent opacity-50',
                d === today && 'border-primary ring-1 ring-primary',
                offOn(d) && 'bg-sky-50',
                !offOn(d) && school && d.startsWith(month) && 'bg-violet-50',
              )}
            >
              {/* Toda la casilla lleva al día; las clases, encima, abren su tarjeta. */}
              <Link
                href={links.calendar({ v: 'dia', d })}
                scroll={false}
                aria-label={`${t('{day}: {n} clases', { day: formatDayLong(d, lang), n: ls.length })}${pending ? t(', {n} pendientes', { n: pending }) : ''}`}
                className='absolute inset-0 rounded-lg'
              />
              <span className='font-semibold'>{Number(d.slice(8))}</span>
              {school && (
                <span className='hidden truncate text-[10px] leading-tight text-violet-800 sm:block' title={t('Sin cole: {reason}', { reason: t(school.label) })}>
                  {t(school.label)}
                </span>
              )}
              {ls.length > 0 && (
                <>
                  {/* Móvil: sólo el número. Ordenador: hora y alumno de cada clase. */}
                  <p className='mt-1 tabular sm:hidden'>
                    {ls.length}
                    {pending > 0 && <span className='block text-amber-800'>{t('{n} pend.', { n: pending })}</span>}
                  </p>
                  <ul className='mt-1 hidden space-y-0.5 sm:block'>
                    {ls.slice(0, 3).map((l) => {
                      const look = itemLook(l, t)
                      const time = formatTime(l.starts_at, tz)
                      return (
                        <li key={l.id}>
                          <button
                            type='button'
                            onClick={(e) => onOpen(l.id, e.currentTarget)}
                            aria-label={`${itemName(l, true, t)}, ${time}, ${look.label}`}
                            aria-haspopup='dialog'
                            aria-expanded={l.id === openId}
                            className={cn(
                              'relative block w-full truncate rounded border px-1 text-left tabular transition-shadow hover:brightness-95 hover:shadow focus-visible:ring-2 focus-visible:ring-primary',
                              itemClass(l, look.state),
                              l.id === openId && 'shadow-md brightness-95',
                            )}
                          >
                            <StateDot state={look.state} />
                            {time} {itemName(l, false, t)}
                          </button>
                        </li>
                      )
                    })}
                    {ls.length > 3 && <li className='px-1 text-muted-foreground'>{t('+{n} más', { n: ls.length - 3 })}</li>}
                  </ul>
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** Clase en grupo: cada alumno con su estado; al tocarlo se gestiona su clase. */
function GroupCard({ members }: { members: LessonView[] }) {
  const links = usePanelLinks()
  const { t } = useI18n()
  const [open, setOpen] = useState<string | null>(null)
  const active = members.filter((m) => m.status !== 'cancelled')
  const total = active.reduce((a, m) => a + m.price_cents, 0)
  return (
    <div className='space-y-3'>
      <p className='text-sm text-muted-foreground'>
        {active.length === 1
          ? t('Clase en grupo · {n} alumno · {amount} en total. Cada alumno se finaliza y se cobra por separado.', {
              n: active.length,
              amount: formatCents(total),
            })
          : t('Clase en grupo · {n} alumnos · {amount} en total. Cada alumno se finaliza y se cobra por separado.', {
              n: active.length,
              amount: formatCents(total),
            })}
      </p>
      <ul className='divide-y rounded-xl border bg-white' aria-label={t('Alumnos del grupo')}>
        {members.map((m) => {
          const look = blockLook(m, t)
          const isOpen = open === m.id
          return (
            <li key={m.id}>
              <button
                type='button'
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : m.id)}
                className='flex w-full items-center justify-between gap-2 px-4 py-3 text-left hover:bg-accent/50'
              >
                <span className='min-w-0'>
                  <span className='block font-medium truncate'>{studentName(m.student)}</span>
                  <span className='block text-xs text-muted-foreground tabular'>{formatCents(m.price_cents)}</span>
                </span>
                <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium', STATE_PILL[look.state])}>{look.label}</span>
              </button>
              {isOpen && (
                <div className='space-y-2 border-t bg-muted/30 p-3'>
                  <LessonCard lesson={m} />
                  <Button asChild variant='ghost' className='h-10 rounded-full w-full'>
                    <Link href={links.student(m.student.id)} scroll={false}>
                      <User aria-hidden /> {t('Ver todo sobre {name}', { name: m.student.first_name })}
                    </Link>
                  </Button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
