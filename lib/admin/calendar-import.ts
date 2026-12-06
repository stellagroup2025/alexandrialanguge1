/**
 * Importar el calendario de Google: convierte los eventos de un .ics en
 * alumnos con sus horarios fijos y clases sueltas, para revisarlos antes de
 * guardar. Sólo lo que está por venir: lo pasado no se importa (no hay que
 * finalizar ni cobrar clases antiguas).
 */
import { addDays, isoWeekday, zonedParts } from './dates'
import { icsInstant, parseRrule, type IcsEvent, type IcsGuest, type IcsTime } from './ics'

export type ImportException = {
  /** Inicio original (UTC) de la clase de la serie que se movió o se quitó. */
  originalStart: string
  /** Nueva hora si se movió; null si se quitó. */
  replacement: { start: string; durationMin: number } | null
}

export type ImportSeries = {
  /** Días ISO (1 = lunes) en la zona de la academia. */
  weekdays: number[]
  time: string
  intervalWeeks: number
  /** Primera clase a partir de hoy. */
  startsOn: string
  until: string | null
  durationMin: number
  exceptions: ImportException[]
}

export type ImportSingle = { start: string; durationMin: number }

export type Level = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'

export type ImportGroup = {
  key: string
  /** Primer título tal como estaba en el calendario. */
  title: string
  /** Todos los títulos distintos de sus eventos. */
  titles: string[]
  /** Calendarios de Google de los que vienen. */
  calendars: string[]
  firstName: string
  lastName: string
  email: string | null
  /** Invitados de sus eventos (sin la profesora). */
  guests: IcsGuest[]
  meetingUrl: string | null
  /** Nivel si aparece en el título (B2, C1…). */
  level: Level | null
  /** Notas/descripción de sus eventos, en texto. */
  notes: string | null
  series: ImportSeries[]
  singles: ImportSingle[]
  /** Propuesta inicial: parece una clase (se repite o hay varias). */
  suggested: boolean
}

export type ImportPlan = {
  groups: ImportGroup[]
  skipped: { past: number; allDay: number; cancelled: number; unsupported: number }
}

const BYDAY: Record<string, number> = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7 }

/** Palabras que acompañan al nombre en el título y no son parte de él. */
const NOISE = new Set([
  'clase', 'clases', 'class', 'lesson', 'leccion', 'tutoria', 'sesion', 'session',
  'ingles', 'english', 'espanol', 'spanish', 'frances', 'french', 'aleman', 'german', 'italiano',
  'conversacion', 'conversation', 'online', 'presencial', 'zoom', 'meet', 'particular', 'individual',
  'a1', 'a2', 'b1', 'b2', 'c1', 'c2', 'nivel',
])
const CONNECTORS = new Set(['con', 'de', 'del', 'a', 'para', 'with', 'y'])

function plain(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

function titleTokens(title: string) {
  return title
    .replace(/[\p{Extended_Pictographic}]/gu, ' ')
    .split(/[\s\-–—|:/·()[\],.]+/)
    .filter(Boolean)
}

/**
 * Palabras que aparecen en casi todos los títulos (p. ej. el nombre de la
 * profesora: «Ana B2 Alexandra», «Jorge - Alexandra»): no son del alumno.
 */
export function repeatedWords(titles: string[]): Set<string> {
  const unique = [...new Set(titles.map((t) => t.trim()).filter(Boolean))]
  const out = new Set<string>()
  if (unique.length < 3) return out
  const counts = new Map<string, number>()
  for (const t of unique) for (const w of new Set(titleTokens(t).map(plain))) counts.set(w, (counts.get(w) ?? 0) + 1)
  for (const [w, n] of counts) if (n >= 3 && n >= unique.length * 0.4 && !CONNECTORS.has(w)) out.add(w)
  return out
}

/** «Clase con Ana López - inglés B2» → «Ana López». */
export function nameFromTitle(title: string, extraNoise: Set<string> = new Set()): string {
  const kept = titleTokens(title).filter((t) => !NOISE.has(plain(t)) && !extraNoise.has(plain(t)))
  while (kept.length && CONNECTORS.has(plain(kept[0]))) kept.shift()
  while (kept.length && CONNECTORS.has(plain(kept[kept.length - 1]))) kept.pop()
  const name = kept.join(' ').trim()
  return name || title.trim()
}

export function splitName(name: string) {
  const [first = '', ...rest] = name.trim().split(/\s+/)
  return { firstName: first, lastName: rest.join(' ') }
}

const MEETING_URL = /https:\/\/[^\s<>"']*(?:zoom\.us|meet\.google\.com|teams\.microsoft\.com|teams\.live\.com)[^\s<>"']*/i

function meetingUrlOf(e: IcsEvent) {
  for (const v of [e.conference, e.location, e.description]) {
    const m = v ? MEETING_URL.exec(v) : null
    if (m) return m[0].replace(/[).,;]+$/, '')
  }
  return null
}

function mostCommon(values: (string | null)[]) {
  const counts = new Map<string, number>()
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1)
  let best: string | null = null
  let n = 0
  for (const [v, c] of counts) if (c > n) [best, n] = [v, c]
  return best
}

const LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2'])

/** Descripción de Google (a veces en HTML) como texto. */
export function descriptionText(v: string | null) {
  if (!v) return null
  const text = v
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return text || null
}

function levelOf(titles: string[]): Level | null {
  for (const t of titles) for (const w of titleTokens(t)) if (LEVELS.has(w.toUpperCase())) return w.toUpperCase() as Level
  return null
}

function minutesBetween(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / 60000)
}

function clampDuration(min: number | null, fallback: number) {
  if (!min || !Number.isFinite(min) || min < 5) return fallback
  return Math.min(600, min)
}

/** Fecha local (zona de la academia) del UNTIL de una RRULE. */
function untilDate(value: string, tz: string) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value)
  if (!m) return null
  const date = `${m[1]}-${m[2]}-${m[3]}`
  if (!m[4]) return date
  const t: IcsTime = { date, time: `${m[4]}:${m[5]}`, tz: null, utc: !!m[7] }
  return zonedParts(icsInstant(t, tz), tz).date
}

/** Fechas (locales) de una serie semanal desde `first` hasta `last` o `count`. */
function occurrences(first: string, weekdays: number[], interval: number, last: string | null, count: number | null, limit: string) {
  const out: string[] = []
  const anchor = addDays(first, 1 - isoWeekday(first))
  const end = last && last < limit ? last : limit
  for (let d = first; d <= end; d = addDays(d, 1)) {
    const week = Math.floor((Date.parse(d) - Date.parse(anchor)) / (7 * 86400000))
    if (week % interval !== 0 || !weekdays.includes(isoWeekday(d))) continue
    out.push(d)
    if (count && out.length >= count) break
  }
  return out
}

export function planImport(
  events: IcsEvent[],
  opts: { timezone: string; now?: Date; defaultDurationMin?: number },
): ImportPlan {
  const tz = opts.timezone
  const now = opts.now ?? new Date()
  const today = zonedParts(now, tz).date
  const fallbackDuration = opts.defaultDurationMin ?? 60
  const skipped = { past: 0, allDay: 0, cancelled: 0, unsupported: 0 }

  // Las clases movidas de una serie vienen como eventos aparte con RECURRENCE-ID.
  const overrides = new Map<string, IcsEvent[]>()
  const masters: IcsEvent[] = []
  for (const e of events) {
    if (e.recurrenceId) overrides.set(e.uid, [...(overrides.get(e.uid) ?? []), e])
    else masters.push(e)
  }
  const masterUids = new Set(masters.filter((e) => e.rrule).map((e) => e.uid))

  type Item = { e: IcsEvent; series?: ImportSeries; single?: ImportSingle }
  const items: Item[] = []

  const durationOf = (e: IcsEvent, start: Date) => {
    if (e.end?.time) return clampDuration(minutesBetween(start, icsInstant(e.end, tz)), fallbackDuration)
    return clampDuration(e.durationMin, fallbackDuration)
  }

  const asSingle = (e: IcsEvent) => {
    if (e.status === 'CANCELLED') return void skipped.cancelled++
    if (!e.start.time) return void skipped.allDay++
    const start = icsInstant(e.start, tz)
    if (start < now) return void skipped.past++
    items.push({ e, single: { start: start.toISOString(), durationMin: durationOf(e, start) } })
  }

  for (const e of masters) {
    if (!e.rrule) {
      asSingle(e)
      continue
    }
    if (e.status === 'CANCELLED') {
      skipped.cancelled++
      continue
    }
    if (!e.start.time) {
      skipped.allDay++
      continue
    }
    const r = parseRrule(e.rrule)
    const interval = Number(r.INTERVAL ?? 1)
    if (r.FREQ !== 'WEEKLY' || !Number.isInteger(interval) || interval < 1 || interval > 8) {
      skipped.unsupported++
      continue
    }
    const start = icsInstant(e.start, tz)
    const local = zonedParts(start, tz)
    // Los días de BYDAY están en la zona del evento; si el cambio de zona mueve el día, se ajustan.
    const shift = local.weekday - isoWeekday(e.start.date)
    const rawDays = r.BYDAY ? r.BYDAY.split(',').map((d) => BYDAY[d.replace(/^[+-]?\d+/, '')]).filter(Boolean) : [isoWeekday(e.start.date)]
    if (!rawDays.length) {
      skipped.unsupported++
      continue
    }
    const weekdays = [...new Set(rawDays.map((d) => ((d - 1 + shift + 7) % 7) + 1))].sort()
    const until = r.UNTIL ? untilDate(r.UNTIL, tz) : null
    const count = r.COUNT ? Number(r.COUNT) : null
    const limit = addDays(today, 3 * 366)
    const dates = occurrences(local.date, weekdays, interval, until, count, limit)
    const future = dates.filter((d) => d >= today)
    if (!future.length) {
      skipped.past++
      continue
    }
    const durationMin = durationOf(e, start)
    const exceptions: ImportException[] = []
    for (const x of e.exdates) {
      if (!x.time) continue
      const at = icsInstant(x, tz)
      if (at >= now) exceptions.push({ originalStart: at.toISOString(), replacement: null })
    }
    for (const o of overrides.get(e.uid) ?? []) {
      const at = icsInstant(o.recurrenceId!, tz)
      if (at < now) continue
      if (o.status === 'CANCELLED' || !o.start.time) exceptions.push({ originalStart: at.toISOString(), replacement: null })
      else {
        const s = icsInstant(o.start, tz)
        exceptions.push({ originalStart: at.toISOString(), replacement: { start: s.toISOString(), durationMin: durationOf(o, s) } })
      }
    }
    items.push({
      e,
      series: {
        weekdays,
        time: local.time,
        intervalWeeks: interval,
        startsOn: future[0],
        // Con COUNT, la última fecha calculada; con UNTIL, la indicada.
        until: count ? dates[dates.length - 1] : until,
        durationMin,
        exceptions,
      },
    })
  }

  // Cambios de una serie cuyo evento original no está en el archivo: clases sueltas.
  for (const [uid, list] of overrides) if (!masterUids.has(uid)) list.forEach(asSingle)

  // Agrupar por persona (nombre sacado del título, sin lo que se repite en todos).
  const repeated = repeatedWords(items.map((it) => it.e.summary))
  // La profesora: organizadora o invitada que aparece en casi todas las clases.
  const self = new Set(items.map((it) => it.e.organizer).filter((e): e is string => !!e))
  // (Se cuenta por alumno, no por evento: un alumno con muchas clases no es la profesora.)
  const keyOf = (it: Item) => plain(nameFromTitle(it.e.summary || 'Sin título', repeated))
  const guestIn = new Map<string, Set<string>>()
  for (const it of items) for (const a of it.e.attendees) guestIn.set(a.email, (guestIn.get(a.email) ?? new Set()).add(keyOf(it)))
  const people = new Set(items.map(keyOf)).size
  for (const [email, keys] of guestIn) if (keys.size >= 3 && keys.size >= people * 0.4) self.add(email)

  type Acc = { key: string; titles: Set<string>; calendars: Set<string>; guests: Map<string, IcsGuest>; emails: (string | null)[]; urls: (string | null)[]; notes: Set<string>; series: ImportSeries[]; singles: ImportSingle[]; name: string }
  const groups = new Map<string, Acc>()
  for (const it of items) {
    const title = it.e.summary || 'Sin título'
    const name = nameFromTitle(title, repeated)
    const key = plain(name)
    let g = groups.get(key)
    if (!g) {
      g = { key, titles: new Set(), calendars: new Set(), guests: new Map(), emails: [], urls: [], notes: new Set(), series: [], singles: [], name }
      groups.set(key, g)
    }
    g.titles.add(title)
    if (it.e.calendar) g.calendars.add(it.e.calendar)
    if (it.series) g.series.push(it.series)
    if (it.single) g.singles.push(it.single)
    const guests = it.e.attendees.filter((a) => !self.has(a.email))
    for (const x of guests) if (!g.guests.has(x.email) || (x.name && !g.guests.get(x.email)!.name)) g.guests.set(x.email, x)
    g.emails.push(guests.length === 1 ? guests[0].email : null)
    g.urls.push(meetingUrlOf(it.e))
    const note = descriptionText(it.e.description)
    if (note) g.notes.add(note)
  }

  const result: ImportGroup[] = [...groups.values()].map((g) => {
    const titles = [...g.titles]
    const guests = [...g.guests.values()]
    const email = mostCommon(g.emails) ?? (guests.length === 1 ? guests[0].email : null)
    // Si el invitado tiene nombre completo y coincide con el del título, se usa (trae apellidos).
    const guest = guests.find((x) => x.email === email)
    const fromTitle = splitName(g.name)
    const fromGuest = guest?.name ? splitName(guest.name) : null
    const useGuest = !!fromGuest && plain(fromGuest.firstName) === plain(fromTitle.firstName) && !!fromGuest.lastName
    const notes = [...g.notes].join('\n\n— — —\n\n')
    return {
      key: g.key,
      title: titles[0],
      titles,
      calendars: [...g.calendars],
      ...(useGuest ? fromGuest! : fromTitle),
      email,
      guests,
      meetingUrl: mostCommon(g.urls),
      level: levelOf(titles),
      notes: notes ? notes.slice(0, 4000) : null,
      series: g.series,
      singles: g.singles.sort((a, b) => a.start.localeCompare(b.start)),
      suggested: g.series.length > 0 || g.singles.length >= 2,
    }
  })
  result.sort((a, b) => Number(b.suggested) - Number(a.suggested) || a.firstName.localeCompare(b.firstName, 'es'))
  return { groups: result, skipped }
}
