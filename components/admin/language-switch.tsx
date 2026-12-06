'use client'

import { useRouter } from 'next/navigation'
import { useTransition } from 'react'
import { toast } from 'sonner'
import { Languages } from 'lucide-react'
import { cn } from '@/lib/utils'
import { setLanguageAction } from '@/app/admin/actions/i18n'
import { LANGS, type Lang } from '@/lib/i18n/core'
import { useI18n } from './i18n'

const SHORT: Record<Lang, string> = { es: 'ES', en: 'EN' }
const NAME: Record<Lang, string> = { es: 'Español', en: 'English' }

/** Selector ES / EN del panel. Se guarda en este dispositivo. */
export function LanguageSwitch({ className }: { className?: string }) {
  const { lang, t } = useI18n()
  const router = useRouter()
  const [pending, start] = useTransition()
  return (
    <div role='group' aria-label={t('Idioma')} className={cn('flex items-center rounded-full border bg-white p-0.5', pending && 'opacity-60', className)}>
      <Languages className='mx-1.5 h-4 w-4 text-muted-foreground' aria-hidden />
      {LANGS.map((l) => (
        <button
          key={l}
          type='button'
          lang={l}
          aria-pressed={lang === l}
          aria-label={NAME[l]}
          disabled={pending}
          onClick={() => {
            if (l === lang) return
            start(async () => {
              const r = await setLanguageAction(l)
              if (!r.ok) {
                toast.error(t(r.error))
                return
              }
              router.refresh()
            })
          }}
          className={cn(
            'rounded-full px-2.5 py-1 text-xs font-semibold',
            lang === l ? 'bg-primary text-primary-foreground' : 'text-foreground/70 hover:bg-accent',
          )}
        >
          {SHORT[l]}
        </button>
      ))}
    </div>
  )
}
