import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthCard } from '@/components/admin/auth-card'
import { loadMfaRequired } from '@/lib/admin/mfa'
import { createClient } from '@/lib/supabase/server'
import { MfaForm } from './mfa-form'

export const metadata: Metadata = { title: 'Verificación' }
// Depende de la sesión: nunca se genera estática.
export const dynamic = 'force-dynamic'

export default async function VerifyPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const required = user ? await loadMfaRequired(supabase, user.id) : false
  return (
    <AuthCard title='Verificación en dos pasos' subtitle='Protege los datos de tus alumnos aunque alguien sepa tu contraseña.'>
      <Suspense>
        <MfaForm required={required} />
      </Suspense>
    </AuthCard>
  )
}
