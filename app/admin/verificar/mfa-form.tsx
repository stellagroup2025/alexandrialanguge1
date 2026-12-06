'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Loader2, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createBrowserSupabase } from '@/lib/supabase/client'
import { safeNext } from '@/lib/admin/mfa'
import { useI18n } from '@/components/admin/i18n'

type State =
  | { step: 'cargando' }
  | { step: 'codigo'; factorId: string }
  | { step: 'alta'; factorId: string; qr: string; secret: string }
  | { step: 'no_activada' }
  | { step: 'error'; message: string }

/**
 * - Con la verificación activada: pide el código de 6 cifras.
 * - Sin activar (obligatoria, o porque se pidió desde Ajustes): QR para darla de alta.
 */
export function MfaForm({ required }: { required: boolean }) {
  const { t } = useI18n()
  const router = useRouter()
  const params = useSearchParams()
  const wantsEnroll = params.get('alta') === '1'
  const [state, setState] = useState<State>({ step: 'cargando' })
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    const supabase = createBrowserSupabase()
    const { data, error } = await supabase.auth.mfa.listFactors()
    if (error || !data) return setState({ step: 'error', message: t('No se ha podido comprobar la verificación. Recarga la página.') })
    const verified = data.totp[0]
    if (verified) return setState({ step: 'codigo', factorId: verified.id })
    if (!required && !wantsEnroll) return setState({ step: 'no_activada' })

    // Altas a medias de antes (se cerró la página sin terminar): se descartan.
    for (const f of data.all.filter((f) => f.status !== 'verified')) await supabase.auth.mfa.unenroll({ factorId: f.id })
    const { data: enrolled, error: e2 } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `Panel ${new Date().toISOString().slice(0, 16)}`,
      issuer: 'Alexandria Language',
    })
    if (e2 || !enrolled) return setState({ step: 'error', message: t('No se ha podido preparar la verificación. Recarga la página.') })
    setState({ step: 'alta', factorId: enrolled.id, qr: enrolled.totp.qr_code, secret: enrolled.totp.secret })
  }, [required, wantsEnroll, t])

  useEffect(() => {
    void load()
  }, [load])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (state.step !== 'codigo' && state.step !== 'alta') return
    setBusy(true)
    setError(null)
    const supabase = createBrowserSupabase()
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: state.factorId, code: code.replace(/\s/g, '') })
    if (error) {
      setBusy(false)
      setError(
        error.status === 429 ? t('Demasiados intentos. Espera unos minutos.') : t('Código incorrecto o caducado. Escribe el que aparece ahora en la app.'),
      )
      return
    }
    router.replace(safeNext(params.get('next')))
    router.refresh()
  }

  async function signOut() {
    await createBrowserSupabase().auth.signOut()
    router.replace('/admin/login')
  }

  if (state.step === 'cargando') {
    return (
      <p className='flex items-center justify-center gap-2 text-sm text-muted-foreground'>
        <Loader2 className='h-4 w-4 animate-spin' aria-hidden /> {t('Comprobando…')}
      </p>
    )
  }

  return (
    <div className='space-y-4'>
      {state.step === 'error' && <p className='text-sm text-red-700' role='alert'>{state.message}</p>}

      {state.step === 'no_activada' && (
        <p className='text-sm'>
          {t('La verificación en dos pasos no está activada. Puedes activarla en Ajustes → Cuenta.')}{' '}
          <a href='/admin' className='underline'>
            {t('Volver al panel')}
          </a>
        </p>
      )}

      {state.step === 'alta' && (
        <div className='space-y-3 text-sm'>
          <ol className='list-decimal pl-5 space-y-1'>
            <li>
              {t('Instala en el móvil una app de códigos (Google Authenticator, Microsoft Authenticator o la de contraseñas del iPhone).')}
            </li>
            <li>{t('Escanea este código con ella.')}</li>
            <li>{t('Escribe abajo el número de 6 cifras que te muestra.')}</li>
          </ol>
          <div className='flex justify-center'>
            {/* eslint-disable-next-line @next/next/no-img-element -- QR generado por Supabase como data: URL */}
            <img src={state.qr} alt={t('Código QR para la app de verificación')} width={180} height={180} className='rounded-lg border bg-white' />
          </div>
          <details>
            <summary className='cursor-pointer text-muted-foreground'>{t('¿No puedes escanearlo? Escribe esta clave')}</summary>
            <code className='mt-1 block break-all rounded bg-muted p-2 text-xs' data-testid='mfa-secret'>
              {state.secret}
            </code>
          </details>
        </div>
      )}

      {(state.step === 'codigo' || state.step === 'alta') && (
        <form onSubmit={onSubmit} className='space-y-3' noValidate>
          {state.step === 'codigo' && <p className='text-sm'>{t('Abre la app de códigos del móvil y escribe el número de «Alexandria Language».')}</p>}
          <div className='space-y-1.5'>
            <Label htmlFor='mfa-code'>{t('Código de 6 cifras')}</Label>
            <Input
              id='mfa-code'
              inputMode='numeric'
              autoComplete='one-time-code'
              pattern='[0-9 ]*'
              maxLength={7}
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className='h-11 text-center text-lg tracking-widest tabular'
            />
          </div>
          {error && (
            <p className='text-sm text-red-700' role='alert'>
              {error}
            </p>
          )}
          <Button type='submit' className='w-full h-11 rounded-full' disabled={busy || code.replace(/\s/g, '').length !== 6}>
            {busy && <Loader2 className='animate-spin' aria-hidden />} {state.step === 'alta' ? t('Activar') : t('Entrar')}
          </Button>
        </form>
      )}

      {state.step === 'codigo' && (
        <p className='text-xs text-muted-foreground'>
          {t('¿Has perdido el móvil? Quien administra el panel puede quitar la verificación (ver docs/SECURITY.md) para que vuelvas a activarla.')}
        </p>
      )}

      <Button type='button' variant='ghost' className='w-full h-10 rounded-full' onClick={signOut}>
        <LogOut aria-hidden /> {t('Cerrar sesión')}
      </Button>
    </div>
  )
}
