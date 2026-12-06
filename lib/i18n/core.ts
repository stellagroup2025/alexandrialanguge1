/**
 * Idiomas del panel (no de la web pública). El texto en español es la clave:
 * `t('Cobros')` devuelve «Billing» en inglés; si falta una traducción se ve
 * en español (nunca vacío). Los mensajes a alumnos (WhatsApp, emails) siguen
 * en el idioma de sus plantillas.
 */
import { EN } from './en'

export const LANGS = ['es', 'en'] as const
export type Lang = (typeof LANGS)[number]
export const DEFAULT_LANG: Lang = 'es'
/** Cookie con el idioma elegido en este dispositivo (no es un dato sensible). */
export const LANG_COOKIE = 'panel_lang'

export type Vars = Record<string, string | number>
export type T = (text: string, vars?: Vars) => string

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && (LANGS as readonly string[]).includes(v)
}

export function interpolate(text: string, vars?: Vars) {
  if (!vars) return text
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m))
}

/**
 * Clave con contexto: `t('Terminar|horario')` permite traducir distinto la
 * misma palabra; en español se ve «Terminar».
 * En inglés, si `n` es 1 y existe la entrada «texto|one», se usa el singular
 * (el español de esas claves ya está en plural y no se toca).
 */
export function translate(lang: Lang, text: string, vars?: Vars) {
  const one = lang === 'en' && vars && Number(vars.n) === 1 ? EN[`${text}|one`] : undefined
  const found = lang === 'en' ? (one ?? EN[text]) : undefined
  // «Terminar|horario»: el contexto tras «|» sólo distingue la clave; no se muestra.
  return interpolate(found ?? text.replace(/\|[a-z]+$/, ''), vars)
}

export function makeT(lang: Lang): T {
  return (text, vars) => translate(lang, text, vars)
}

/** Locale de Intl para fechas. */
export function intlLocale(lang: Lang = DEFAULT_LANG) {
  return lang === 'en' ? 'en-GB' : 'es-ES'
}
