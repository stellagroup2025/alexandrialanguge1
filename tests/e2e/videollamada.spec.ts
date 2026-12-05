import { createHmac } from 'node:crypto'
import { expect, test, type APIRequestContext } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { loadEnvConfig } from '@next/env'
import { login } from './helpers'

/**
 * Zoom SIMULADO: eventos firmados como los envía Zoom, contra el webhook local.
 * Requiere el seed (cuenta "cuenta-zoom-simulada", sala de Ana 80000000001) y en
 * .env.local: ZOOM_WEBHOOK_SECRET_TOKEN y SUPABASE_SERVICE_ROLE_KEY de prueba.
 */
loadEnvConfig(process.cwd())
const SECRET = process.env.ZOOM_WEBHOOK_SECRET_TOKEN
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY
const URL_SB = process.env.NEXT_PUBLIC_SUPABASE_URL
const WEBHOOK = '/api/integraciones/zoom/webhook'
const ROOM = '80000000001'

test.skip(!SECRET || !SERVICE || !URL_SB, 'Faltan variables de prueba de Zoom en .env.local')

function signed(body: object, secret = SECRET!) {
  const raw = JSON.stringify(body)
  const ts = String(Math.floor(Date.now() / 1000))
  const sig = 'v0=' + createHmac('sha256', secret).update(`v0:${ts}:${raw}`).digest('hex')
  return { data: raw, headers: { 'content-type': 'application/json', 'x-zm-signature': sig, 'x-zm-request-timestamp': ts } }
}

function participant(kind: 'joined' | 'left', at: Date, meetingId = ROOM) {
  return {
    event: `meeting.participant_${kind}`,
    event_ts: Date.now(),
    payload: {
      account_id: 'cuenta-zoom-simulada',
      object: {
        id: meetingId,
        host_id: 'host-simulado',
        participant: { participant_uuid: 'e2e-alumna', user_name: 'Alumna e2e', [kind === 'joined' ? 'join_time' : 'leave_time']: at.toISOString() },
      },
    },
  }
}

async function post(request: APIRequestContext, body: object, secret?: string) {
  return request.post(WEBHOOK, signed(body, secret))
}

test('el webhook sólo acepta eventos firmados y responde al reto de Zoom', async ({ request }) => {
  const ok = await post(request, { event: 'endpoint.url_validation', payload: { plainToken: 'abc' } })
  expect(ok.status()).toBe(200)
  expect(await ok.json()).toEqual({
    plainToken: 'abc',
    encryptedToken: createHmac('sha256', SECRET!).update('abc').digest('hex'),
  })
  const bad = await post(request, { event: 'endpoint.url_validation', payload: { plainToken: 'abc' } }, 'otro-secreto')
  expect(bad.status()).toBe(401)
})

test('Ana entra en su sala de Zoom y la clase lo muestra', async ({ page, request }) => {
  const db = createClient(URL_SB!, SERVICE!, { auth: { persistSession: false } })
  const { data: ana } = await db.from('students').select('id, workspace_id').eq('meeting_external_id', ROOM).single()

  // Clase de ayer a las 09:00 UTC (una hora) para que siempre esté en el pasado.
  const day = new Date(Date.now() - 86_400_000)
  const start = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), 9, 0))
  const end = new Date(start.getTime() + 3_600_000)
  const { data: lesson, error } = await db
    .from('lessons')
    .insert({ workspace_id: ana!.workspace_id, student_id: ana!.id, starts_at: start.toISOString(), ends_at: end.toISOString(), duration_min: 60, price_cents: 2000, lesson_type: 'Prueba Zoom' })
    .select('id')
    .single()
  expect(error).toBeNull()

  try {
    expect((await post(request, participant('joined', new Date(start.getTime() + 3 * 60_000)))).status()).toBe(200)
    expect((await post(request, participant('left', new Date(start.getTime() + 48 * 60_000)))).status()).toBe(200)
    // De una reunión que no es la sala de ningún alumno no se guarda nada.
    expect((await post(request, participant('joined', start, '123456789'))).status()).toBe(200)
    const { count } = await db.from('meeting_participations').select('id', { count: 'exact', head: true }).eq('external_meeting_id', '123456789')
    expect(count).toBe(0)

    const tz = 'Europe/Madrid'
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(start)
    const time = new Intl.DateTimeFormat('es-ES', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(start)
    await login(page, `/admin?v=dia&d=${date}`, /\/admin\?v=dia/)
    await page.getByRole('button', { name: new RegExp(`^Ana Ejemplo, ${time}, `) }).click()
    await expect(page.getByText('Se conectó · 45 min')).toBeVisible()
  } finally {
    await db.from('meeting_participations').delete().eq('participant_key', 'e2e-alumna')
    await db.from('lessons').delete().eq('id', lesson!.id)
  }
})
