/**
 * Recobro: qué se debe (para el mensaje) y cuándo se reclamó por última vez.
 * Funciones puras, sin acceso a la base de datos.
 */
import { formatCents } from './money'
import { daysBetween, zonedParts } from './dates'
import { interpolate, type T } from '@/lib/i18n/core'

export type OpenCharge = { description: string; due_date: string; open_cents: number }

/** Líneas «· Clase 30/11/2026 18:00: 20,00 €», de la más antigua a la más reciente. */
export function debtDetail(charges: OpenCharge[], max = 10): string {
  const open = charges.filter((c) => c.open_cents > 0).sort((a, b) => (a.due_date < b.due_date ? -1 : a.due_date > b.due_date ? 1 : 0))
  const lines = open.slice(0, max).map((c) => `· ${c.description}: ${formatCents(c.open_cents)}`)
  if (open.length > max) lines.push(`· y ${open.length - max} más`)
  return lines.join('\n')
}

/** «Sin reclamar», «Reclamado hoy», «Reclamado ayer» o «Reclamado hace N días». */
export function reminderAge(lastIso: string | null | undefined, today: string, tz: string, t: T = (s, v) => interpolate(s, v)): string {
  if (!lastIso) return t('Sin reclamar')
  const days = daysBetween(zonedParts(lastIso, tz).date, today)
  if (days <= 0) return t('Reclamado hoy')
  if (days === 1) return t('Reclamado ayer')
  return t('Reclamado hace {n} días', { n: days })
}
