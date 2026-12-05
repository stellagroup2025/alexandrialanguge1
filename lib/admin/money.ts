/**
 * Dinero en céntimos enteros. Nunca se usan decimales binarios para calcular:
 * el texto que escribe la usuaria se convierte a céntimos analizando la cadena.
 */

const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })

export function formatCents(cents: number | null | undefined) {
  return eur.format((cents ?? 0) / 100)
}

/** "20", "20,5", "20.50", "1.234,56" → céntimos. Devuelve null si no es válido. */
export function parseEurosToCents(input: string | number | null | undefined): number | null {
  if (input === null || input === undefined) return null
  let s = String(input).trim().replace(/\s|€/g, '')
  if (!s) return null
  const negative = s.startsWith('-')
  if (negative) s = s.slice(1)

  const hasComma = s.includes(',')
  const hasDot = s.includes('.')
  let intPart = s
  let decPart = ''
  if (hasComma || hasDot) {
    // Separador decimal: el último que aparece si hay de los dos tipos; si sólo
    // hay puntos y el último grupo tiene 3 cifras, son separadores de miles
    // ("1.234"). Una coma sola con 3 cifras ("12,345") es ambigua y se rechaza.
    let decSep: string | null
    if (hasComma && hasDot) decSep = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.'
    else {
      const sep = hasComma ? ',' : '.'
      const tail = s.slice(s.lastIndexOf(sep) + 1)
      const count = s.split(sep).length - 1
      if (tail.length === 3) {
        if (sep === ',' && count === 1) return null
        decSep = null
      } else decSep = count === 1 ? sep : null
      if (decSep === null && tail.length !== 3) return null
    }
    if (decSep) {
      const idx = s.lastIndexOf(decSep)
      intPart = s.slice(0, idx)
      decPart = s.slice(idx + 1)
    }
    // Los separadores de miles deben agrupar de 3 en 3 ("1.234.567").
    const thousandsSep = decSep === ',' ? '.' : decSep === '.' ? ',' : hasComma ? ',' : '.'
    if (intPart.includes(decSep ?? '\u0000')) return null
    if (intPart.includes(thousandsSep)) {
      if (!/^\d{1,3}(?:[.,]\d{3})+$/.test(intPart) || intPart.includes(thousandsSep === ',' ? '.' : ',')) return null
    }
    intPart = intPart.replace(/[.,]/g, '')
  }
  if (!/^\d+$/.test(intPart || '0') || !/^\d{0,2}$/.test(decPart)) return null
  const cents = Number(intPart || '0') * 100 + Number((decPart + '00').slice(0, 2))
  if (!Number.isSafeInteger(cents)) return null
  return negative ? -cents : cents
}

/** Céntimos → texto editable ("20,50"). */
export function centsToInput(cents: number | null | undefined) {
  const c = cents ?? 0
  const sign = c < 0 ? '-' : ''
  const abs = Math.abs(c)
  const euros = Math.floor(abs / 100)
  const rest = abs % 100
  return rest === 0 ? `${sign}${euros}` : `${sign}${euros},${String(rest).padStart(2, '0')}`
}
