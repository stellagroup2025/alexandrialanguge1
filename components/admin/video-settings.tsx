'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Link2Off, Loader2, Plug, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { formatDateTime } from '@/lib/admin/dates'
import type { Tone } from '@/lib/admin/lesson-logic'
import { PROVIDER_LABEL, PROVIDER_SLUG, type VideoProvider } from '@/lib/integrations/config'
import type { VideoStatus } from '@/lib/integrations/service'
import {
  createStudentRoomAction,
  disconnectVideoAction,
  setAutoMeetingProviderAction,
  syncAttendanceAction,
  unlinkStudentRoomAction,
} from '@/app/admin/actions/video'
import { Notice, StatusPill } from './ui'
import { useServerAction } from './use-server-action'
import { useI18n } from './i18n'
import type { T } from '@/lib/i18n/core'

const STATUS: Record<VideoStatus['status'], { label: string; tone: Tone }> = {
  sin_configurar: { label: 'Sin configurar', tone: 'neutral' },
  desconectado: { label: 'Sin conectar', tone: 'neutral' },
  conectado: { label: 'Conectado', tone: 'success' },
  error: { label: 'Necesita reconectar', tone: 'danger' },
}

const FLASH: Record<string, { tone: Tone; text: (p: string, t: T) => string }> = {
  conectado: { tone: 'success', text: (p, t) => t('{provider} conectado. Ya puedes crear salas para tus alumnos.', { provider: p }) },
  cancelado: { tone: 'warning', text: (p, t) => t('No se ha conectado {provider}: se canceló el permiso.', { provider: p }) },
  error: { tone: 'danger', text: (p, t) => t('No se ha podido conectar {provider}.', { provider: p }) },
  sin_configurar: { tone: 'warning', text: (p, t) => t('{provider} aún no está configurado en el servidor.', { provider: p }) },
}

function flashFor(video: string | undefined, msg: string | undefined, t: T) {
  const m = video?.match(/^(zoom|google)-(conectado|cancelado|error|sin_configurar)$/)
  if (!m) return null
  const provider = m[1] === 'zoom' ? 'zoom' : 'google_meet'
  const f = FLASH[m[2]]
  return { tone: f.tone, text: `${f.text(PROVIDER_LABEL[provider], t)}${msg ? ` ${msg}` : ''}` }
}

export function VideoSettings({
  statuses,
  autoProvider,
  timezone,
  flash,
}: {
  statuses: VideoStatus[]
  autoProvider: VideoProvider | null
  timezone: string
  flash: { video?: string; msg?: string }
}) {
  const { run, pending } = useServerAction()
  const { t, lang } = useI18n()
  const connected = statuses.filter((s) => s.status === 'conectado').map((s) => s.provider)
  const message = flashFor(flash.video, flash.msg, t)

  async function disconnect(p: VideoProvider) {
    if (
      !window.confirm(
        t('¿Desconectar {provider}? Las salas de los alumnos siguen funcionando, pero el panel dejará de saber quién se conecta.', {
          provider: PROVIDER_LABEL[p],
        }),
      )
    )
      return
    await run(() => disconnectVideoAction({ provider: p }), { success: t('{provider} desconectado.', { provider: PROVIDER_LABEL[p] }) })
  }

  return (
    <div className='space-y-3'>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <p className='text-sm text-muted-foreground'>
        {t(
          'Cada alumno puede tener una sala fija de Zoom o Meet. Cuando entra, el panel lo apunta en su clase (sólo hora de entrada y salida; nada de grabaciones ni de lo que se habla). Es un aviso: nunca cobra ni marca la clase por sí solo.',
        )}
      </p>

      {statuses.map((s) => {
        const st = STATUS[s.status]
        const slug = PROVIDER_SLUG[s.provider]
        return (
          <div key={s.provider} className='rounded-xl border bg-white p-4 space-y-2 text-sm' data-testid={`video-${slug}`}>
            <div className='flex flex-wrap items-center gap-2'>
              <Video className='h-4 w-4' aria-hidden />
              <span className='font-medium'>{s.label}</span>
              <StatusPill tone={st.tone}>{t(st.label)}</StatusPill>
            </div>

            {s.status === 'sin_configurar' && (
              <div className='text-muted-foreground space-y-1'>
                <p>{t('Lo tiene que preparar quien instala el panel (una sola vez). Después aquí aparecerá el botón «Conectar».')}</p>
                <details>
                  <summary className='cursor-pointer'>{t('Detalles técnicos')}</summary>
                  <p className='mt-1'>
                    {t('Faltan variables en el servidor:')} <code className='text-xs'>{s.missing.join(', ')}</code>. {t('Pasos en')}{' '}
                    <code className='text-xs'>docs/INTEGRATIONS.md</code>.
                  </p>
                </details>
              </div>
            )}

            {(s.status === 'conectado' || s.status === 'error') && (
              <p className='text-muted-foreground'>
                {t('Cuenta:')} <span className='text-foreground'>{s.email ?? t('sin email')}</span>
                {s.provider === 'google_meet' && s.lastSyncAt && (
                  <> · {t('Última comprobación:')} {formatDateTime(s.lastSyncAt, timezone, lang)}</>
                )}
              </p>
            )}
            {s.status === 'error' && s.lastError && <p className='text-red-700'>{t(s.lastError)}</p>}

            <div className='flex flex-wrap gap-2'>
              {(s.status === 'desconectado' || s.status === 'error') && (
                <Button asChild className='h-10 rounded-full'>
                  {/* Enlace normal: el servidor redirige a la pantalla de permiso de Zoom/Google. */}
                  <a href={`/admin/integraciones/${slug}/conectar`}>
                    <Plug aria-hidden /> {s.status === 'error' ? t('Volver a conectar') : t('Conectar {provider}', { provider: s.label })}
                  </a>
                </Button>
              )}
              {(s.status === 'conectado' || s.status === 'error') && (
                <Button variant='outline' className='h-10 rounded-full' disabled={pending} onClick={() => disconnect(s.provider)}>
                  <Link2Off aria-hidden /> {t('Desconectar')}
                </Button>
              )}
            </div>
          </div>
        )
      })}

      {connected.length > 0 && (
        <fieldset className='rounded-xl border bg-white p-4 text-sm'>
          <legend className='px-1 font-medium'>{t('Al crear un alumno nuevo')}</legend>
          <div className='flex flex-wrap gap-2'>
            {([null, ...connected] as (VideoProvider | null)[]).map((p) => (
              <label
                key={p ?? 'none'}
                className={cn(
                  'flex items-center gap-2 rounded-lg border px-3 py-2 min-h-[44px] cursor-pointer',
                  autoProvider === p ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'bg-white',
                )}
              >
                <input
                  type='radio'
                  name='auto-meeting'
                  checked={autoProvider === p}
                  disabled={pending}
                  onChange={() =>
                    run(() => setAutoMeetingProviderAction({ provider: p }), { success: 'Guardado.' })
                  }
                  className='accent-[hsl(var(--primary))]'
                />
                {p ? t('Crear su sala de {provider}', { provider: PROVIDER_LABEL[p] }) : t('No crear sala')}
              </label>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  )
}

/** Bloque de la ficha del alumno: su sala fija de Zoom/Meet. */
export function StudentRoom({
  studentId,
  provider,
  url,
  available,
}: {
  studentId: string
  provider: VideoProvider | null
  url: string | null
  available: VideoProvider[]
}) {
  const { run, pending } = useServerAction()
  const { t } = useI18n()

  if (provider) {
    return (
      <div className='flex flex-wrap items-center gap-2 text-sm'>
        <StatusPill tone='success'>{t('Sala de {provider}', { provider: PROVIDER_LABEL[provider] })}</StatusPill>
        {url && (
          <a href={url} target='_blank' rel='noopener noreferrer' className='hover:underline break-all'>
            {url}
          </a>
        )}
        <Button
          variant='ghost'
          size='sm'
          className='h-9 rounded-full'
          disabled={pending}
          onClick={() => {
            if (!window.confirm(t('¿Quitar esta sala de la ficha? La reunión no se borra en {provider}.', { provider: PROVIDER_LABEL[provider] }))) return
            run(() => unlinkStudentRoomAction({ studentId }), { success: 'Sala quitada de la ficha.' })
          }}
        >
          {t('Quitar')}
        </Button>
      </div>
    )
  }
  if (!available.length) return null
  return (
    <div className='flex flex-wrap gap-2'>
      {available.map((p) => (
        <Button
          key={p}
          variant='outline'
          size='sm'
          className='h-10 rounded-full'
          disabled={pending}
          onClick={() =>
            run(() => createStudentRoomAction({ studentId, provider: p }), {
              success: t('Sala de {provider} creada. Comparte el enlace con el alumno.', { provider: PROVIDER_LABEL[p] }),
            })
          }
        >
          {pending ? <Loader2 className='animate-spin' aria-hidden /> : <Video aria-hidden />} {t('Crear sala de {provider}', { provider: PROVIDER_LABEL[p] })}
        </Button>
      ))}
    </div>
  )
}

/**
 * Google Meet no avisa al momento: al abrir el calendario se pregunta (como
 * mucho cada 10 min, lo controla el servidor) y se refresca si hay novedades.
 */
export function AttendanceSync() {
  const router = useRouter()
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    syncAttendanceAction()
      .then((r) => {
        if (r.ok && r.changed) router.refresh()
        else if (!r.ok) console.warn('[asistencia]', r.error)
      })
      .catch(() => {})
  }, [router])
  return null
}
