'use client'

import { CalendarDays, Link2Off, Loader2, Plug, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/lib/admin/dates'
import type { Tone } from '@/lib/admin/lesson-logic'
import type { CalendarStatus } from '@/lib/integrations/calendar-sync'
import { REMINDER_OPTIONS } from '@/lib/integrations/calendar-options'
import { disconnectCalendarAction, setCalendarReminderAction, syncCalendarNowAction } from '@/app/admin/actions/calendar'
import { Notice, StatusPill } from './ui'
import { useServerAction } from './use-server-action'
import { useI18n } from './i18n'
import type { T } from '@/lib/i18n/core'

const FLASH: Record<string, { tone: Tone; text: string }> = {
  conectado: { tone: 'success', text: 'Google Calendar conectado. Tus clases se están copiando al calendario «Clases».' },
  cancelado: { tone: 'warning', text: 'No se ha conectado Google Calendar: se canceló el permiso.' },
  error: { tone: 'danger', text: 'No se ha podido conectar Google Calendar.' },
  sin_configurar: { tone: 'warning', text: 'Google Calendar aún no está configurado en el servidor.' },
}

function reminderLabel(m: number | null, t: T) {
  if (m === null) return t('Sin aviso')
  if (m === 0) return t('A la hora de la clase')
  if (m === 1440) return t('1 día antes')
  if (m >= 60) return t('{n} h antes', { n: m / 60 })
  return t('{n} min antes', { n: m })
}

export function CalendarSettings({
  status,
  timezone,
  flash,
}: {
  status: CalendarStatus
  timezone: string
  flash: { video?: string; msg?: string }
}) {
  const { run, pending } = useServerAction()
  const { t, lang } = useI18n()
  const m = flash.video?.match(/^calendario-(conectado|cancelado|error|sin_configurar)$/)
  const message = m ? FLASH[m[1]] : null
  const mine = status.mine

  async function disconnect() {
    if (
      !window.confirm(
        t('¿Desconectar Google Calendar? Se borrará de tu Google el calendario «Clases» (es una copia: las clases siguen en el panel).'),
      )
    )
      return
    await run(() => disconnectCalendarAction(), { success: 'Google Calendar desconectado.' })
  }

  async function syncNow() {
    await run(() => syncCalendarNowAction(), {
      success: (r) =>
        r.ok && 'complete' in r
          ? r.complete
            ? t('Calendario al día ({n} cambios).', { n: r.created + r.deleted })
            : t('Copiados {n} cambios. Queda algo pendiente: se seguirá copiando solo.', { n: r.created + r.deleted })
          : null,
    })
  }

  return (
    <div className='space-y-3'>
      {message && (
        <Notice tone={message.tone}>
          {t(message.text)}
          {flash.msg ? ` ${flash.msg}` : ''}
        </Notice>
      )}
      <p className='text-sm text-muted-foreground'>
        {t(
          'Las clases que crees o cambies aquí aparecen solas en tu Google Calendar, en un calendario aparte llamado «Clases», con un aviso antes de cada una. Sólo en ese sentido: lo que cambies en Google no vuelve al panel. El panel sólo puede tocar ese calendario, no el resto de tu agenda.',
        )}
      </p>

      <div className='rounded-xl border bg-white p-4 space-y-3 text-sm' data-testid='google-calendar'>
        <div className='flex flex-wrap items-center gap-2'>
          <CalendarDays className='h-4 w-4' aria-hidden />
          <span className='font-medium'>Google Calendar</span>
          {!status.configured ? (
            <StatusPill tone='neutral'>{t('Sin configurar')}</StatusPill>
          ) : !mine ? (
            <StatusPill tone='neutral'>{t('Sin conectar')}</StatusPill>
          ) : mine.status === 'error' ? (
            <StatusPill tone='danger'>{t('Necesita reconectar')}</StatusPill>
          ) : status.pending || mine.syncError ? (
            <StatusPill tone='warning'>{t('Copiando cambios')}</StatusPill>
          ) : (
            <StatusPill tone='success'>{t('Al día')}</StatusPill>
          )}
        </div>

        {!status.configured && (
          <div className='text-muted-foreground space-y-1'>
            <p>{t('Lo tiene que preparar quien instala el panel (una sola vez). Después aquí aparecerá el botón «Conectar».')}</p>
            <details>
              <summary className='cursor-pointer'>{t('Detalles técnicos')}</summary>
              <p className='mt-1'>
                {t('Faltan variables en el servidor:')} <code className='text-xs'>{status.missing.join(', ')}</code>. {t('Pasos en')}{' '}
                <code className='text-xs'>docs/INTEGRATIONS.md</code>.
              </p>
            </details>
          </div>
        )}

        {status.configured && !mine && (
          <p className='text-muted-foreground'>
            {t('Conecta tu cuenta de Google. Al dar permiso, marca la casilla de Google Calendar.')}
          </p>
        )}

        {mine && (
          <>
            <p className='text-muted-foreground'>
              {t('Cuenta:')} <span className='text-foreground'>{mine.email ?? t('sin email')}</span>
              {mine.lastSyncAt && (
                <>
                  {' '}
                  · {t('Última copia:')} {formatDateTime(mine.lastSyncAt, timezone, lang)}
                </>
              )}
            </p>
            {mine.isDefault && (
              <p className='text-muted-foreground'>
                {t('Calendario principal: aquí van también las clases de quien no haya conectado su Google.')}
              </p>
            )}
            {mine.status === 'error' && mine.lastError && <p className='text-red-700'>{t(mine.lastError)}</p>}
            {mine.status !== 'error' && mine.syncError && (
              <p className='text-amber-800'>
                {t('No se pudo copiar alguna clase; se volverá a intentar:')} {mine.syncError}
              </p>
            )}
            <label className='flex flex-wrap items-center gap-2'>
              <span>{t('Aviso en Google')}</span>
              <select
                className='h-10 rounded-lg border bg-white px-2'
                value={mine.reminderMin === null ? '' : String(mine.reminderMin)}
                disabled={pending}
                onChange={(e) =>
                  run(() => setCalendarReminderAction({ minutes: e.target.value === '' ? null : Number(e.target.value) }), {
                    success: 'Guardado. Se cambia en todas tus clases.',
                  })
                }
              >
                {REMINDER_OPTIONS.map((o) => (
                  <option key={o ?? 'none'} value={o === null ? '' : String(o)}>
                    {reminderLabel(o, t)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        {status.configured && (
          <div className='flex flex-wrap gap-2'>
            {(!mine || mine.status === 'error') && (
              <Button asChild className='h-10 rounded-full'>
                {/* Enlace normal: el servidor redirige a la pantalla de permiso de Google. */}
                <a href='/admin/integraciones/calendario/conectar'>
                  <Plug aria-hidden /> {mine ? t('Volver a conectar') : t('Conectar Google Calendar')}
                </a>
              </Button>
            )}
            {mine && mine.status !== 'error' && (
              <Button variant='outline' className='h-10 rounded-full' disabled={pending} onClick={syncNow}>
                {pending ? <Loader2 className='animate-spin' aria-hidden /> : <RefreshCw aria-hidden />} {t('Copiar ahora')}
              </Button>
            )}
            {mine && (
              <Button variant='outline' className='h-10 rounded-full' disabled={pending} onClick={disconnect}>
                <Link2Off aria-hidden /> {t('Desconectar')}
              </Button>
            )}
          </div>
        )}
      </div>

      {status.others.length > 0 && (
        <div className='rounded-xl border bg-white p-4 text-sm space-y-2'>
          <p className='font-medium'>{t('Resto del equipo')}</p>
          <ul className='space-y-1'>
            {status.others.map((o) => (
              <li key={o.userId} className='flex flex-wrap items-center gap-2'>
                <span>{o.name || o.email || '—'}</span>
                {o.status === 'error' ? (
                  <StatusPill tone='danger'>{t('Necesita reconectar')}</StatusPill>
                ) : (
                  <StatusPill tone='success'>{t('Conectado')}</StatusPill>
                )}
                {o.isDefault && <span className='text-muted-foreground'>{t('Calendario principal')}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
