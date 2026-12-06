// Envía al webhook un evento de Zoom SIMULADO y firmado igual que lo firma Zoom.
// Sirve para probar la asistencia sin cuenta de Zoom (en local o en preview).
//
//   node scripts/zoom-evento-simulado.mjs validacion
//   node scripts/zoom-evento-simulado.mjs entra 80000000001 2026-12-05T18:31:00Z
//   node scripts/zoom-evento-simulado.mjs sale  80000000001 2026-12-05T19:24:00Z
//
// Lee ZOOM_WEBHOOK_SECRET_TOKEN de .env.local. URL por defecto: http://localhost:3100.
// La cuenta simulada del seed es "cuenta-zoom-simulada" y la sala de Ana, 80000000001.
import { createHmac } from 'node:crypto'
import nextEnv from '@next/env'

nextEnv.loadEnvConfig(process.cwd())
const [kind, meetingId, at, participant = 'participante-simulado'] = process.argv.slice(2)
const secret = process.env.ZOOM_WEBHOOK_SECRET_TOKEN
const base = process.env.WEBHOOK_BASE_URL ?? 'http://localhost:3100'
const account = process.env.ZOOM_SIM_ACCOUNT_ID ?? 'cuenta-zoom-simulada'

if (!secret) {
  console.error('Falta ZOOM_WEBHOOK_SECRET_TOKEN en .env.local')
  process.exit(1)
}
if (!['validacion', 'entra', 'sale'].includes(kind) || (kind !== 'validacion' && (!meetingId || !at))) {
  console.error('Uso: validacion | entra <reunión> <fecha ISO> | sale <reunión> <fecha ISO> [participante]')
  process.exit(1)
}

const body =
  kind === 'validacion'
    ? { event: 'endpoint.url_validation', event_ts: Date.now(), payload: { plainToken: 'token-de-prueba' } }
    : {
        event: kind === 'entra' ? 'meeting.participant_joined' : 'meeting.participant_left',
        event_ts: Date.now(),
        payload: {
          account_id: account,
          object: {
            id: meetingId,
            host_id: 'anfitriona-simulada',
            participant: {
              participant_uuid: participant,
              user_name: 'Participante simulado',
              [kind === 'entra' ? 'join_time' : 'leave_time']: new Date(at).toISOString(),
            },
          },
        },
      }

const raw = JSON.stringify(body)
const ts = String(Math.floor(Date.now() / 1000))
const signature = 'v0=' + createHmac('sha256', secret).update(`v0:${ts}:${raw}`).digest('hex')
const res = await fetch(`${base}/api/integraciones/zoom/webhook`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-zm-signature': signature, 'x-zm-request-timestamp': ts },
  body: raw,
})
console.log(res.status, await res.text())
