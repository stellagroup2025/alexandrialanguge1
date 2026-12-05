/**
 * WhatsApp v1: enlaces wa.me con el mensaje ya escrito. Abrir el enlace NO
 * significa que el mensaje se haya enviado; la usuaria lo marca a mano.
 */

/** Normaliza un teléfono a E.164 (+34600111222). Devuelve null si no es válido. */
export function normalizePhone(input: string | null | undefined, defaultCountryCode = '34'): string | null {
  if (!input) return null
  let s = input.trim().replace(/[\s().-]/g, '')
  if (!s) return null
  if (s.startsWith('00')) s = `+${s.slice(2)}`
  if (!s.startsWith('+')) s = `+${defaultCountryCode}${s}`
  return /^\+[1-9]\d{6,14}$/.test(s) ? s : null
}

export function whatsappLink(phoneE164: string, text: string) {
  const digits = phoneE164.replace(/\D/g, '')
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`
}

export type TemplateVars = Partial<
  Record<'nombre' | 'fecha' | 'hora' | 'duracion' | 'importe' | 'saldo' | 'enlace' | 'sesiones' | 'clases', string>
>

export const TEMPLATE_VARIABLES: { key: keyof TemplateVars; label: string }[] = [
  { key: 'nombre', label: 'Nombre' },
  { key: 'fecha', label: 'Fecha' },
  { key: 'hora', label: 'Hora' },
  { key: 'duracion', label: 'Duración' },
  { key: 'importe', label: 'Importe' },
  { key: 'saldo', label: 'Saldo pendiente' },
  { key: 'enlace', label: 'Enlace de videollamada' },
  { key: 'sesiones', label: 'Sesiones restantes' },
  { key: 'clases', label: 'Clases del mes' },
]

/** Sustituye {variable}. Las variables sin valor se eliminan y se limpian espacios. */
export function renderTemplate(body: string, vars: TemplateVars) {
  return body
    .replace(/\{(\w+)\}/g, (_, key: string) => (vars as Record<string, string | undefined>)[key] ?? '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/ {2,}/g, ' ')
    .trim()
}
