'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createBrowserSupabase } from '@/lib/supabase/client'
import { AuthCard } from '@/components/admin/auth-card'
import { useI18n } from '@/components/admin/i18n'

export default function ResetPasswordPage() {
  const { t } = useI18n()
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    if (password.length < 10) return setError(t('Mínimo 10 caracteres.'))
    if (password !== repeat) return setError(t('Las contraseñas no coinciden.'))
    setLoading(true)
    const { error } = await createBrowserSupabase().auth.updateUser({ password })
    setLoading(false)
    if (error) {
      setError(
        error.code === 'reauthentication_needed'
          ? t('Por seguridad, vuelve a iniciar sesión o usa "He olvidado mi contraseña".')
          : error.code === 'same_password'
            ? t('La nueva contraseña debe ser distinta de la anterior.')
            : t('No se pudo cambiar la contraseña. Prueba con otra más segura.'),
      )
      return
    }
    toast.success(t('Contraseña actualizada'))
    router.replace('/admin')
  }

  return (
    <AuthCard title='Nueva contraseña' subtitle='Mínimo 10 caracteres.'>
      <form onSubmit={onSubmit} className='space-y-4'>
        <div className='space-y-1.5'>
          <Label htmlFor='pw'>{t('Nueva contraseña')}</Label>
          <Input id='pw' type='password' autoComplete='new-password' value={password} onChange={(e) => setPassword(e.target.value)} className='h-11' />
        </div>
        <div className='space-y-1.5'>
          <Label htmlFor='pw2'>{t('Repítela')}</Label>
          <Input id='pw2' type='password' autoComplete='new-password' value={repeat} onChange={(e) => setRepeat(e.target.value)} className='h-11' />
        </div>
        {error && (
          <p role='alert' className='text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2'>
            {error}
          </p>
        )}
        <Button type='submit' className='w-full h-11 rounded-full' disabled={loading}>
          {loading && <Loader2 className='animate-spin' aria-hidden />}
          {t('Guardar')}
        </Button>
      </form>
    </AuthCard>
  )
}
