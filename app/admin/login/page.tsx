import type { Metadata } from 'next'
import { Suspense } from 'react'
import { LoginForm } from './login-form'
import { AuthCard } from '@/components/admin/auth-card'
import { getI18n } from '@/lib/i18n/server'

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n()
  return { title: t('Acceso') }
}

export default function LoginPage() {
  return (
    <AuthCard title='Acceso al panel' subtitle='Sólo para la administración de la academia.'>
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthCard>
  )
}
