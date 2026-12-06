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

/**
 * En el ordenador, wa.me pasa por una pantalla previa de WhatsApp. Estos enlaces
 * oficiales la evitan: WhatsApp Web con el chat abierto, o la app de escritorio.
 * Sólo abren el chat con el texto escrito; el envío lo hace la persona.
 */
export function whatsappWebLink(phoneE164: string, text: string) {
  const digits = phoneE164.replace(/\D/g, '')
  return `https://web.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(text)}`
}

export function whatsappDesktopLink(phoneE164: string, text: string) {
  const digits = phoneE164.replace(/\D/g, '')
  return `whatsapp://send?phone=${digits}&text=${encodeURIComponent(text)}`
}

export type TemplateVars = Partial<
  Record<'nombre' | 'fecha' | 'hora' | 'duracion' | 'importe' | 'saldo' | 'detalle' | 'enlace' | 'sesiones' | 'clases', string>
>

export const TEMPLATE_VARIABLES: { key: keyof TemplateVars; label: string }[] = [
  { key: 'nombre', label: 'Nombre' },
  { key: 'fecha', label: 'Fecha' },
  { key: 'hora', label: 'Hora' },
  { key: 'duracion', label: 'Duración' },
  { key: 'importe', label: 'Importe' },
  { key: 'saldo', label: 'Saldo pendiente' },
  { key: 'detalle', label: 'Detalle de lo pendiente' },
  { key: 'enlace', label: 'Enlace de videollamada' },
  { key: 'sesiones', label: 'Sesiones restantes' },
  { key: 'clases', label: 'Clases del mes' },
]

/**
 * Sustituye {variable}. Las variables sin valor se eliminan y se limpian espacios.
 * Una línea que sólo tenía una variable vacía (p. ej. {detalle}) desaparece, y si
 * la anterior acababa en «:», pasa a acabar en «.».
 */
export function renderTemplate(body: string, vars: TemplateVars) {
  const value = (key: string) => (vars as Record<string, string | undefined>)[key] ?? ''
  const out: string[] = []
  for (const line of body.split('\n')) {
    const only = /^\s*\{(\w+)\}\s*$/.exec(line)
    if (only && !value(only[1]).trim()) {
      if (out.length) out[out.length - 1] = out[out.length - 1].replace(/:\s*$/, '.')
      continue
    }
    out.push(line.replace(/\{(\w+)\}/g, (_, key: string) => value(key)))
  }
  return out
    .join('\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/ {2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
