/**
 * Todo el panel vive en /admin: el calendario de fondo y, encima, un panel
 * (alumno, alumnos, cobros, ajustes, pendientes) indicado en la URL. Así el
 * botón "atrás" del móvil cierra el panel y se puede compartir/recargar.
 */
export type PanelKey = 'alumnos' | 'cobros' | 'ajustes' | 'pendientes' | 'contactos' | 'importar'

/** Parámetros del calendario que se conservan al abrir y cerrar paneles (vista, día, profesor, alumnos). */
const CALENDAR_KEYS = ['v', 'd', 'prof', 'al'] as const
/** Parámetros propios de los paneles (se quitan al cerrar). */
const PANEL_KEYS = ['panel', 'alumno', 'p', 'from', 'to', 'video', 'video_msg', 's'] as const

type Params = Record<string, string | undefined | null>

function build(params: Params) {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v)
  const qs = sp.toString()
  return qs ? `/admin?${qs}` : '/admin'
}

function pick(current: Params | URLSearchParams, keys: readonly string[]) {
  const get = (k: string) => (current instanceof URLSearchParams ? current.get(k) : current[k])
  return Object.fromEntries(keys.map((k) => [k, get(k) ?? undefined]))
}

/** URL del calendario (sin panel) con cambios de vista/fecha. */
export function calendarHref(current: Params | URLSearchParams, changes: Params = {}) {
  return build({ ...pick(current, CALENDAR_KEYS), ...changes })
}

/** URL que abre un panel conservando la vista del calendario. */
export function panelHref(current: Params | URLSearchParams, panel: PanelKey, extra: Params = {}) {
  return build({ ...pick(current, CALENDAR_KEYS), panel, ...extra })
}

export function studentHref(current: Params | URLSearchParams, studentId: string) {
  return build({ ...pick(current, CALENDAR_KEYS), alumno: studentId })
}

export function hasPanel(current: Params) {
  return PANEL_KEYS.some((k) => !!current[k])
}
