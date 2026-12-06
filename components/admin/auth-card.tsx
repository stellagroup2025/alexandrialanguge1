'use client'

import Image from 'next/image'
import { useI18n } from './i18n'
import { LanguageSwitch } from './language-switch'

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const { t } = useI18n()
  return (
    <main className='min-h-screen flex flex-col items-center justify-center gap-4 px-4 py-10 bg-gradient-to-b from-white to-rose-light'>
      <LanguageSwitch />
      <div className='w-full max-w-sm rounded-2xl border bg-white p-6 sm:p-8 shadow-sm'>
        <div className='flex flex-col items-center text-center mb-6'>
          <Image src='/LogoAlexandria.png' alt='Alexandria Language' width={56} height={56} priority className='w-14 h-14 object-contain mb-3' />
          <h1 className='text-xl font-semibold'>{t(title)}</h1>
          {subtitle && <p className='text-sm text-muted-foreground mt-1'>{t(subtitle)}</p>}
        </div>
        {children}
      </div>
    </main>
  )
}
