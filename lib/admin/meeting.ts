/** Nombre del servicio de un enlace de videollamada, para mostrarlo en botones. */
export function meetingName(url: string) {
  const host = (() => {
    try {
      return new URL(url).hostname.toLowerCase()
    } catch {
      return ''
    }
  })()
  if (host === 'zoom.us' || host.endsWith('.zoom.us')) return 'Zoom'
  if (host === 'meet.google.com') return 'Google Meet'
  if (host.startsWith('teams.')) return 'Teams'
  return 'Videollamada'
}

/** Enlace corto para leerlo (sin contraseña ni parámetros): «us06web.zoom.us/j/81234567890». */
export function meetingShort(url: string) {
  try {
    const u = new URL(url)
    return `${u.hostname}${u.pathname}`.replace(/\/$/, '')
  } catch {
    return url
  }
}
