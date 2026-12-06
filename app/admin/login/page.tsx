import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LoginForm } from './login-form'
import { AuthCard } from '@/components/admin/auth-card'

export const metadata: Metadata = { title: 'Acceso' }

export default function LoginPage() {
  return (
    <AuthCard title='Acceso al panel' subtitle='Sólo para la administración de la academia.'>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthCard>
  )
}
