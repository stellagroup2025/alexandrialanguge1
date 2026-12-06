'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { createBrowserSupabase } from '@/lib/supabase/client'
import type { MfaMode } from '@/lib/admin/mfa'
import { StatusPill } from './ui'

/** Estado de la verificación en dos pasos en Ajustes → Cuenta. */
export function MfaSettings({ factorId, mode }: { factorId: string | null; mode: MfaMode }) {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function disable() {
    if (!factorId) return
    if (!window.confirm('¿Desactivar la verificación en dos pasos? Bastará la contraseña para entrar al panel.')) return
    setBusy(true)
    const { error } = await createBrowserSupabase().auth.mfa.unenroll({ factorId })
    setBusy(false)
    if (error) return toast.error('No se ha podido desactivar. Inténtalo de nuevo.')
    toast.success('Verificación en dos pasos desactivada.')
    router.refresh()
  }

  return (
    <div className='flex flex-wrap items-center gap-2'>
      <ShieldCheck className='h-4 w-4' aria-hidden />
      <span>Verificación en dos pasos</span>
      {factorId ? (
        <StatusPill tone='success'>{mode === 'obligatoria' ? 'Activada (obligatoria)' : 'Activada'}</StatusPill>
      ) : (
        <StatusPill tone='warning'>Desactivada</StatusPill>
      )}
      {!factorId && (
        <Button asChild size='sm' className='h-9 rounded-full'>
          <a href={`/admin/verificar?alta=1&next=${encodeURIComponent('/admin?panel=ajustes')}`}>Activar</a>
        </Button>
      )}
      {factorId && mode === 'opcional' && (
        <Button variant='outline' size='sm' className='h-9 rounded-full' disabled={busy} onClick={disable}>
          Desactivar
        </Button>
      )}
    </div>
  )
}
