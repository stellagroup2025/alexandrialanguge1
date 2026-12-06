'use server'

import { cookies } from 'next/headers'
import { revalidatePath } from 'next/cache'
import { LANG_COOKIE, isLang } from '@/lib/i18n/core'

/** Cambia el idioma del panel en este dispositivo (también antes de entrar). */
export async function setLanguageAction(lang: string) {
  if (!isLang(lang)) return { ok: false as const, error: 'Idioma no válido.' }
  ;(await cookies()).set(LANG_COOKIE, lang, {
    path: '/admin',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  })
  revalidatePath('/admin', 'layout')
  return { ok: true as const }
}
