import 'server-only'
import { cookies } from 'next/headers'
import { DEFAULT_LANG, LANG_COOKIE, isLang, makeT, type Lang } from './core'

/** Idioma del panel en esta petición (cookie del dispositivo). */
export async function getLang(): Promise<Lang> {
  const v = (await cookies()).get(LANG_COOKIE)?.value
  return isLang(v) ? v : DEFAULT_LANG
}

/** Para componentes de servidor y acciones: `const { t, lang } = await getI18n()`. */
export async function getI18n() {
  const lang = await getLang()
  return { lang, t: makeT(lang) }
}
