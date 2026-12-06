'use client'

import { createContext, useContext, useMemo } from 'react'
import { DEFAULT_LANG, makeT, type Lang, type T } from '@/lib/i18n/core'

const I18nContext = createContext<{ lang: Lang; t: T }>({ lang: DEFAULT_LANG, t: makeT(DEFAULT_LANG) })

export function I18nProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  const value = useMemo(() => ({ lang, t: makeT(lang) }), [lang])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

/** En componentes de cliente: `const { t, lang } = useI18n()`. */
export function useI18n() {
  return useContext(I18nContext)
}
