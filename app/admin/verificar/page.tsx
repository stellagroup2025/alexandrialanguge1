import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthCard } from '@/components/admin/auth-card'
import { mfaMode } from '@/lib/admin/mfa'
import { MfaForm } from './mfa-form'

export const metadata: Metadata = { title: 'Verificación' }

export default function VerifyPage() {
  return (
    <AuthCard title='Verificación en dos pasos' subtitle='Protege los datos de tus alumnos aunque alguien sepa tu contraseña.'>
      <Suspense>
        <MfaForm required={mfaMode() === 'obligatoria'} />
      </Suspense>
    </AuthCard>
  )
}
