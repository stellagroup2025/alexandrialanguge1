/**
 * Lector mínimo de archivos iCalendar (.ics), como los que exporta Google
 * Calendar. Sólo lo que hace falta para importar clases: eventos con su hora,
 * repetición semanal, excepciones, asistentes y enlace de videollamada.
 * Se ejecuta en el navegador: el archivo no sale del dispositivo.
 */
import { zonedToUtc } from './dates'

export type IcsTime = {
  /** AAAA-MM-DD tal como viene en el archivo. */
  date: string
  /** HH:MM, o null si es un evento de día entero. */
  time: string | null
  /** Zona del archivo (TZID) si la trae. */
  tz: string | null
  /** Hora en UTC (terminaba en Z). */
  utc: boolean
}

export type IcsGuest = { email: string; name: string | null }

export type IcsEvent = {
  uid: string
  /** Nombre del calendario del que viene (X-WR-CALNAME). */
  calendar: string | null
  summary: string
  start: IcsTime
  end: IcsTime | null
  /** Duración en minutos si viene como DURATION en vez de DTEND. */
  durationMin: number | null
  rrule: string | null
  exdates: IcsTime[]
  recurrenceId: IcsTime | null
  status: string | null
  location: string | null
  description: string | null
  conference: string | null
  organizer: string | null
  attendees: IcsGuest[]
}

type Prop = { name: string; params: Record<string, string>; value: string }

function unfold(text: string) {
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n[ \t]/g, '')
}

function parseLine(line: string): Prop | null {
  let inQuotes = false
  let colon = -1
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') inQuotes = !inQuotes
    else if (c === ':' && !inQuotes) {
      colon = i
      break
    }
  }
  if (colon < 0) return null
  const [rawName, ...rawParams] = line.slice(0, colon).split(';')
  const params: Record<string, string> = {}
  for (const p of rawParams) {
    const eq = p.indexOf('=')
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '')
  }
  return { name: rawName.toUpperCase(), params, value: line.slice(colon + 1) }
}

function unescapeText(v: string) {
  return v.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c))
}

/** Interpreta un valor de fecha u hora de iCalendar. */
export function parseIcsTime(value: string, params: Record<string, string> = {}): IcsTime | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim())
  if (!m) return null
  const date = `${m[1]}-${m[2]}-${m[3]}`
  if (!m[4] || params.VALUE === 'DATE') return { date, time: null, tz: null, utc: false }
  return { date, time: `${m[4]}:${m[5]}`, tz: m[7] ? null : (params.TZID ?? null), utc: !!m[7] }
}

function parseDuration(v: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim())
  if (!m) return null
  const [, , w, d, h, min] = m
  return Number(w ?? 0) * 7 * 1440 + Number(d ?? 0) * 1440 + Number(h ?? 0) * 60 + Number(min ?? 0)
}

const tzCache = new Map<string, boolean>()
function validTz(tz: string | null) {
  if (!tz) return false
  if (!tzCache.has(tz)) {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz })
      tzCache.set(tz, true)
    } catch {
      tzCache.set(tz, false)
    }
  }
  return tzCache.get(tz)!
}

/** Instante de un IcsTime con hora. Sin zona (o zona desconocida) usa `fallbackTz`. */
export function icsInstant(t: IcsTime, fallbackTz: string): Date {
  const time = t.time ?? '00:00'
  if (t.utc) {
    const [y, mo, d] = t.date.split('-').map(Number)
    const [hh, mm] = time.split(':').map(Number)
    return new Date(Date.UTC(y, mo - 1, d, hh, mm))
  }
  return zonedToUtc(t.date, time, validTz(t.tz) ? t.tz! : fallbackTz)
}

function emailOf(v: string) {
  const m = /mailto:([^\s;]+)/i.exec(v)
  return m ? m[1].toLowerCase() : null
}

/** Eventos de un archivo .ics. Ignora alarmas, zonas horarias y tareas. */
export function parseIcs(text: string): IcsEvent[] {
  const events: IcsEvent[] = []
  let calendar: string | null = null
  let cur: Partial<IcsEvent> | null = null
  let nested = 0
  for (const line of unfold(text).split('\n')) {
    if (!line) continue
    const p = parseLine(line)
    if (!p) continue
    if (p.name === 'BEGIN') {
      if (p.value.toUpperCase() === 'VEVENT' && !cur) cur = { exdates: [], attendees: [] }
      else if (cur) nested++
      continue
    }
    if (p.name === 'END') {
      if (cur && nested > 0) nested--
      else if (cur && p.value.toUpperCase() === 'VEVENT') {
        if (cur.start) {
          events.push({
            uid: cur.uid ?? `sin-uid-${events.length}`,
            calendar,
            summary: cur.summary ?? '',
            start: cur.start,
            end: cur.end ?? null,
            durationMin: cur.durationMin ?? null,
            rrule: cur.rrule ?? null,
            exdates: cur.exdates ?? [],
            recurrenceId: cur.recurrenceId ?? null,
            status: cur.status ?? null,
            location: cur.location ?? null,
            description: cur.description ?? null,
            conference: cur.conference ?? null,
            organizer: cur.organizer ?? null,
            attendees: cur.attendees ?? [],
          })
        }
        cur = null
      }
      continue
    }
    if (!cur && p.name === 'X-WR-CALNAME') calendar = unescapeText(p.value).trim() || null
    if (!cur || nested > 0) continue
    switch (p.name) {
      case 'UID':
        cur.uid = p.value
        break
      case 'SUMMARY':
        cur.summary = unescapeText(p.value).trim()
        break
      case 'DTSTART':
        cur.start = parseIcsTime(p.value, p.params) ?? undefined
        break
      case 'DTEND':
        cur.end = parseIcsTime(p.value, p.params)
        break
      case 'DURATION':
        cur.durationMin = parseDuration(p.value)
        break
      case 'RRULE':
        cur.rrule = p.value
        break
      case 'EXDATE':
        for (const v of p.value.split(',')) {
          const t = parseIcsTime(v, p.params)
          if (t) cur.exdates!.push(t)
        }
        break
      case 'RECURRENCE-ID':
        cur.recurrenceId = parseIcsTime(p.value, p.params)
        break
      case 'STATUS':
        cur.status = p.value.toUpperCase()
        break
      case 'LOCATION':
        cur.location = unescapeText(p.value)
        break
      case 'DESCRIPTION':
        cur.description = unescapeText(p.value)
        break
      case 'X-GOOGLE-CONFERENCE':
        cur.conference = p.value
        break
      case 'ORGANIZER':
        cur.organizer = emailOf(p.value)
        break
      case 'ATTENDEE': {
        const e = emailOf(p.value)
        // CN suele ser el nombre completo; si es el propio email, no aporta.
        const cn = p.params.CN?.trim() || null
        if (e) cur.attendees!.push({ email: e, name: cn && cn.toLowerCase() !== e && !cn.includes('@') ? cn : null })
        break
      }
    }
  }
  return events
}

/** Campos de una RRULE (FREQ=WEEKLY;BYDAY=TU,TH…). */
export function parseRrule(rrule: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of rrule.split(';')) {
    const eq = part.indexOf('=')
    if (eq > 0) out[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1)
  }
  return out
}

// ---------------------------------------------------------------------------
// .zip (Google Calendar exporta un .zip con un .ics por calendario)
// ---------------------------------------------------------------------------

/** Extrae los .ics de un .zip con las APIs del navegador (sin librerías). */
export async function icsFromZip(buffer: ArrayBuffer): Promise<string[]> {
  const view = new DataView(buffer)
  // Fin del directorio central: firma 0x06054b50 cerca del final.
  let eocd = -1
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new Error('El archivo .zip no es válido.')
  const count = view.getUint16(eocd + 10, true)
  let p = view.getUint32(eocd + 16, true)
  const texts: string[] = []
  const decoder = new TextDecoder('utf-8')
  for (let n = 0; n < count; n++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('El archivo .zip no es válido.')
    const method = view.getUint16(p + 10, true)
    const compSize = view.getUint32(p + 20, true)
    const nameLen = view.getUint16(p + 28, true)
    const extraLen = view.getUint16(p + 30, true)
    const commentLen = view.getUint16(p + 32, true)
    const localOffset = view.getUint32(p + 42, true)
    const name = decoder.decode(new Uint8Array(buffer, p + 46, nameLen))
    p += 46 + nameLen + extraLen + commentLen
    if (!/\.ics$/i.test(name)) continue
    const localNameLen = view.getUint16(localOffset + 26, true)
    const localExtraLen = view.getUint16(localOffset + 28, true)
    const data = new Uint8Array(buffer, localOffset + 30 + localNameLen + localExtraLen, compSize)
    if (method === 0) texts.push(decoder.decode(data))
    else if (method === 8) {
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
      texts.push(await new Response(stream).text())
    } else throw new Error('El .zip usa una compresión que no se puede leer. Descomprímelo y sube el .ics.')
  }
  return texts
}
