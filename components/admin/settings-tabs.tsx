'use client'

import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import { useI18n } from './i18n'

export type SettingsTab = {
  key: string
  /** Nombre corto del apartado (menú). */
  label: string
  /** Título del apartado; si falta, el nombre corto. */
  title?: string
  icon: React.ReactNode
  content: React.ReactNode
}

/**
 * Ajustes por apartados: menú a la izquierda en ordenador y fila de pestañas en
 * móvil. Todos los apartados siguen montados para no perder lo que se esté
 * escribiendo al cambiar de uno a otro.
 */
export function SettingsTabs({ tabs, initial }: { tabs: SettingsTab[]; initial?: string }) {
  const { t } = useI18n()
  const [active, setActive] = useState(tabs.some((x) => x.key === initial) ? initial! : tabs[0].key)

  // En móvil las pestañas van en una fila que se desliza: la activa, siempre a la vista.
  useEffect(() => {
    document.getElementById(`ajustes-tab-${active}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])

  return (
    <div className='md:grid md:grid-cols-[12.5rem_minmax(0,1fr)] md:gap-6'>
      <div
        role='tablist'
        aria-label={t('Apartados')}
        className='-mx-1 mb-4 flex gap-1 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:sticky md:top-0 md:mx-0 md:mb-0 md:flex-col md:self-start md:overflow-visible md:px-0 md:pb-0'
      >
        {tabs.map((tab) => {
          const on = tab.key === active
          return (
            <button
              key={tab.key}
              type='button'
              role='tab'
              id={`ajustes-tab-${tab.key}`}
              aria-selected={on}
              aria-controls={`ajustes-panel-${tab.key}`}
              onClick={() => setActive(tab.key)}
              className={cn(
                'flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0',
                'md:rounded-lg md:border-transparent md:px-3 md:py-2 md:text-left',
                on ? 'border-primary bg-primary text-primary-foreground md:border-primary' : 'bg-white hover:bg-accent md:bg-transparent',
              )}
            >
              {tab.icon}
              {t(tab.label)}
            </button>
          )
        })}
      </div>
      <div className='min-w-0'>
        {tabs.map((tab) => (
          <section
            key={tab.key}
            role='tabpanel'
            id={`ajustes-panel-${tab.key}`}
            aria-labelledby={`ajustes-tab-${tab.key}`}
            hidden={tab.key !== active}
          >
            <h2 className='mb-3 text-base font-semibold'>{t(tab.title ?? tab.label)}</h2>
            {tab.content}
          </section>
        ))}
      </div>
    </div>
  )
}
