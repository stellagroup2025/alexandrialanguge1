import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redactForLog } from '@/lib/admin/errors'
import { recordZoomEvent } from '@/lib/integrations/service'
import { parseZoomParticipantEvent, verifyZoomSignature, zoomUrlValidation } from '@/lib/integrations/zoom'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Webhook de Zoom: entradas y salidas de las salas de los alumnos.
 * Sólo se acepta si la firma HMAC con el secreto del webhook es correcta.
 */
export async function POST(request: Request) {
  const secret = process.env.ZOOM_WEBHOOK_SECRET_TOKEN
  if (!secret) return NextResponse.json({ error: 'not_configured' }, { status: 503 })

  const raw = await request.text()
  const valid = verifyZoomSignature({
    secret,
    signature: request.headers.get('x-zm-signature'),
    timestamp: request.headers.get('x-zm-request-timestamp'),
    rawBody: raw,
  })
  if (!valid) return NextResponse.json({ error: 'invalid_signature' }, { status: 401 })

  let body: { event?: string; payload?: { plainToken?: string; account_id?: string; user_id?: string } }
  try {
    body = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  if (body.event === 'endpoint.url_validation' && body.payload?.plainToken) {
    return NextResponse.json(zoomUrlValidation(secret, body.payload.plainToken))
  }

  try {
    if (body.event === 'app_deauthorized' && body.payload?.account_id) {
      // La profesora quitó el permiso desde Zoom: se borran los tokens y se avisa en Ajustes.
      const db = createAdminClient()
      const { data: conns } = await db
        .from('video_connections')
        .select('workspace_id')
        .eq('provider', 'zoom')
        .eq('account_id', body.payload.account_id)
      for (const c of conns ?? []) {
        await db.from('video_credentials').delete().eq('workspace_id', c.workspace_id).eq('provider', 'zoom')
        await db
          .from('video_connections')
          .update({ last_error: 'Se quitó el permiso desde Zoom. Vuelve a conectar la cuenta.' })
          .eq('workspace_id', c.workspace_id)
          .eq('provider', 'zoom')
      }
      return NextResponse.json({ ok: true })
    }

    const evt = parseZoomParticipantEvent(body)
    if (evt) await recordZoomEvent(evt)
    return NextResponse.json({ ok: true })
  } catch (e) {
    // 500 para que Zoom reintente más tarde.
    console.error('[zoom webhook]', redactForLog(e))
    return NextResponse.json({ error: 'server_error' }, { status: 500 })
  }
}
