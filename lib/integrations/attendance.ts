/**
 * Asistencia de una clase a partir de las conexiones a la sala del alumno.
 * Sólo informa: nunca marca la clase como dada ni cobra nada por sí misma.
 */
export type Participation = {
  is_host: boolean
  joined_at: string
  left_at: string | null
}

export type Attendance =
  | { state: 'in_call'; minutes: number; firstJoin: string }
  | { state: 'connected'; minutes: number; firstJoin: string }
  | { state: 'absent' }

/** Margen alrededor de la clase en el que una conexión cuenta para ella. */
export const ATTENDANCE_MARGIN_MIN = 30

export function lessonAttendance(
  lesson: { starts_at: string; ends_at: string },
  participations: Participation[],
  opts: {
    now: Date
    /** Desde cuándo hay integración conectada (antes no se sabe nada). */
    trackedSince: Date
    /** Hasta cuándo hay datos: ahora con Zoom (webhook), la última sincronización con Meet. */
    dataUntil: Date
  },
): Attendance | null {
  const margin = ATTENDANCE_MARGIN_MIN * 60_000
  const start = Date.parse(lesson.starts_at)
  const end = Date.parse(lesson.ends_at)
  const from = start - margin
  const to = end + margin
  const now = opts.now.getTime()
  if (now < from) return null

  const intervals: [number, number][] = []
  let open = false
  let firstJoin = Infinity
  for (const p of participations) {
    if (p.is_host) continue
    const a = Date.parse(p.joined_at)
    const b = p.left_at ? Date.parse(p.left_at) : Math.min(now, to)
    if (b < from || a > to) continue
    if (!p.left_at && now <= to) open = true
    firstJoin = Math.min(firstJoin, a)
    intervals.push([Math.max(a, from), Math.min(b, to)])
  }

  if (intervals.length) {
    intervals.sort((x, y) => x[0] - y[0])
    let total = 0
    let [cs, ce] = intervals[0]
    for (const [s, e] of intervals.slice(1)) {
      if (s <= ce) ce = Math.max(ce, e)
      else {
        total += ce - cs
        ;[cs, ce] = [s, e]
      }
    }
    total += ce - cs
    const minutes = Math.round(total / 60_000)
    const joined = new Date(firstJoin).toISOString()
    return open ? { state: 'in_call', minutes, firstJoin: joined } : { state: 'connected', minutes, firstJoin: joined }
  }

  // "No se conectó" sólo cuando la clase ha terminado y hay datos de todo su horario.
  if (now < end) return null
  if (opts.trackedSince.getTime() > start || opts.dataUntil.getTime() < end) return null
  return { state: 'absent' }
}

export function attendanceLabel(a: Attendance): string {
  if (a.state === 'absent') return 'No se conectó'
  if (a.state === 'in_call') return `En la llamada · ${a.minutes} min`
  return `Se conectó · ${a.minutes} min`
}
