/**
 * CSV compatible con Excel en español: separador ";", coma decimal y BOM UTF-8.
 * Se neutralizan fórmulas (=, +, -, @) para evitar inyección en hojas de cálculo.
 */
export function csvCell(value: string | number | null | undefined) {
  if (value === null || value === undefined) return ''
  let s = String(value)
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`
  if (/[";\n\r]/.test(s)) s = `"${s.replace(/"/g, '""')}"`
  return s
}

export function centsToCsv(cents: number) {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return `${sign}${Math.floor(abs / 100)},${String(abs % 100).padStart(2, '0')}`
}

export function toCsv(header: string[], rows: (string | number | null)[][]) {
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n'
}
