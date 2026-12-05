'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createBrowserSupabase } from '@/lib/supabase/client'

export function safeNext(next: string | null) {
  // Sólo rutas internas del panel (evita redirecciones abiertas).
  return next && /^\/admin(?:[/?]|$)/.test(next) ? next : '/admin'
}

export function LoginForm() {
  const router = useRouter()
  const params = useSearchParams()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(
    params.get('error') === 'sin_acceso' ? 'Esta cuenta no tiene acceso al panel.' : null,
  )

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const supabase = createBrowserSupabase()
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) {
      setLoading(false)
      setError(
        error.status === 429
          ? 'Demasiados intentos. Espera unos minutos.'
          : 'Email o contraseña incorrectos.',
      )
      return
    }
    router.replace(safeNext(params.get('next')))
    router.refresh()
  }

  return (
    <form onSubmit={onSubmit} className='space-y-4' noValidate>
      <div className='space-y-1.5'>
        <Label htmlFor='email'>Email</Label>
        <Input
          id='email'
          type='email'
          autoComplete='username'
          inputMode='email'
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className='h-11'
        />
      </div>
      <div className='space-y-1.5'>
        <Label htmlFor='password'>Contraseña</Label>
        <Input
          id='password'
          type='password'
          autoComplete='current-password'
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className='h-11'
        />
      </div>
      {error && (
        <p role='alert' className='text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2'>
          {error}
        </p>
      )}
      <Button type='submit' className='w-full h-11 rounded-full' disabled={loading || !email || !password}>
        {loading && <Loader2 className='animate-spin' aria-hidden />}
        Entrar
      </Button>
      <p className='text-center text-sm'>
        <Link href='/admin/recuperar' className='text-primary underline-offset-4 hover:underline'>
          He olvidado mi contraseña
        </Link>
      </p>
    </form>
  )
}
