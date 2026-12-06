'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createBrowserSupabase } from '@/lib/supabase/client'
import { AuthCard } from '@/components/admin/auth-card'
import { useI18n } from '@/components/admin/i18n'

export default function RecoverPage() {
  const { t } = useI18n()
  const [email, setEmail] = useState('')
  const [state, setState] = useState<'idle' | 'loading' | 'sent'>('idle')

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setState('loading')
    const supabase = createBrowserSupabase()
    // Mismo mensaje exista o no la cuenta (no revelamos qué emails existen).
    await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/admin/auth/callback?next=/admin/restablecer`,
    })
    setState('sent')
  }

  return (
    <AuthCard title='Recuperar contraseña' subtitle='Te enviaremos un enlace para crear una nueva.'>
      {state === 'sent' ? (
        <div className='space-y-4 text-sm'>
          <p role='status' className='rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-emerald-900'>
            {t('Si el email corresponde a una cuenta del panel, recibirás un enlace en unos minutos.')}
          </p>
          <Link href='/admin/login' className='block text-center text-primary hover:underline'>
            {t('Volver al acceso')}
          </Link>
        </div>
      ) : (
        <form onSubmit={onSubmit} className='space-y-4'>
          <div className='space-y-1.5'>
            <Label htmlFor='email'>{t('Email')}</Label>
            <Input id='email' type='email' required value={email} onChange={(e) => setEmail(e.target.value)} className='h-11' />
          </div>
          <Button type='submit' className='w-full h-11 rounded-full' disabled={state === 'loading' || !email}>
            {state === 'loading' && <Loader2 className='animate-spin' aria-hidden />}
            {t('Enviar enlace')}
          </Button>
          <Link href='/admin/login' className='block text-center text-sm text-muted-foreground hover:underline'>
            {t('Volver')}
          </Link>
        </form>
      )}
    </AuthCard>
  )
}
