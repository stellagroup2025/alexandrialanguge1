import 'server-only'
import type { AdminContext } from '@/lib/admin/context'
import { createAdminClient } from '@/lib/supabase/admin'
import { redactForLog } from '@/lib/admin/errors'
import { interpolate, type T } from '@/lib/i18n/core'
import { IntegrationError, missingEnv, PROVIDER_LABEL, VIDEO_PROVIDERS, type VideoProvider } from './config'
import { googleCreateSpace, googleListConferences, googleListParticipants, meetParticipantToRow } from './google'
import { getAccessToken, setConnectionError } from './store'
import { zoomCreateMeeting, type ZoomParticipantEvent } from './zoom'

export type VideoStatus = {
  provider: VideoProvider
  label: string
  /** sin_configurar: faltan variables en el servidor; error: la conexión falló y hay que reconectar. */
  status: 'sin_configurar' | 'desconectado' | 'conectado' | 'error'
  missing: string[]
  email: string | null
  connectedAt: string | null
  lastError: string | null
  lastSyncAt: string | null
}

export async function loadVideoStatus(ctx: AdminContext): Promise<VideoStatus[]> {
  const { data, error } = await ctx.supabase
    .from('video_connections')
    .select('provider, account_email, connected_at, last_error, last_sync_at')
    .eq('workspace_id', ctx.workspaceId)
  if (error) throw new Error(error.message)
  // Los tokens no se pueden leer desde la sesión: sólo se mira si existen.
  let withTokens = new Set<string>()
  if (data?.length) {
    const { data: creds, error: e2 } = await createAdminClient()
      .from('video_credentials')
      .select('provider')
      .eq('workspace_id', ctx.workspaceId)
    if (e2) throw new Error(e2.message)
    withTokens = new Set((creds ?? []).map((x) => x.provider))
  }
  return VIDEO_PROVIDERS.map((provider) => {
    const c = data?.find((x) => x.provider === provider)
    const missing = missingEnv(provider)
    // Una conexión sin tokens no llegó a completarse.
    const incomplete = !!c && !withTokens.has(provider)
    return {
      provider,
      label: PROVIDER_LABEL[provider],
      status: missing.length ? 'sin_configurar' : !c ? 'desconectado' : c.last_error || incomplete ? 'error' : 'conectado',
      missing,
      email: c?.account_email ?? null,
      connectedAt: c?.connected_at ?? null,
      lastError: c?.last_error ?? (incomplete ? 'La conexión no se completó. Vuelve a conectar.' : null),
      lastSyncAt: c?.last_sync_at ?? null,
    }
  })
}

/** Crea la sala permanente del alumno en Zoom o Meet y la guarda en su ficha. */
export async function createStudentRoom(ctx: AdminContext, studentId: string, provider: VideoProvider) {
  if (missingEnv(provider).length) throw new IntegrationError('{provider} no está configurado.', 'not_configured', { provider: PROVIDER_LABEL[provider] })
  const { data: student, error } = await ctx.supabase
    .from('students')
    .select('id, first_name, last_name, meeting_provider')
    .eq('workspace_id', ctx.workspaceId)
    .eq('id', studentId)
    .single()
  if (error) throw error
  if (student.meeting_provider) throw new IntegrationError('Este alumno ya tiene una sala creada.')

  const token = await getAccessToken(ctx.workspaceId, provider)
  const topic = `Clases de inglés · ${student.first_name}`
  const room = provider === 'zoom' ? await zoomCreateMeeting(token, topic) : await googleCreateSpace(token)

  const { error: e2 } = await ctx.supabase
    .from('students')
    .update({ meeting_provider: provider, meeting_external_id: room.externalId, meeting_url: room.url })
    .eq('workspace_id', ctx.workspaceId)
    .eq('id', studentId)
  if (e2) throw e2
  return room
}

/**
 * Evento de Zoom ya verificado. Sólo se guarda si la reunión es la sala de un
 * alumno: de las demás reuniones de la cuenta no se guarda nada.
 */
export async function recordZoomEvent(evt: ZoomParticipantEvent) {
  const db = createAdminClient()
  const { data: conns, error } = await db
    .from('video_connections')
    .select('workspace_id, account_email')
    .eq('provider', 'zoom')
    .eq('account_id', evt.accountId)
  if (error) throw new Error(error.message)

  let stored = 0
  for (const c of conns ?? []) {
    const { data: student } = await db
      .from('students')
      .select('id')
      .eq('workspace_id', c.workspace_id)
      .eq('meeting_provider', 'zoom')
      .eq('meeting_external_id', evt.meetingId)
      .maybeSingle()
    if (!student) continue

    if (evt.kind === 'joined') {
      const { error: e } = await db.from('meeting_participations').upsert(
        {
          workspace_id: c.workspace_id,
          provider: 'zoom',
          external_meeting_id: evt.meetingId,
          student_id: student.id,
          participant_key: evt.participantKey,
          display_name: evt.displayName,
          is_host: evt.isHost({ userId: null, email: c.account_email }),
          joined_at: evt.at.toISOString(),
        },
        { onConflict: 'provider,external_meeting_id,participant_key,joined_at', ignoreDuplicates: true },
      )
      if (e) throw new Error(e.message)
      stored++
    } else {
      const { data: openRow } = await db
        .from('meeting_participations')
        .select('id')
        .eq('workspace_id', c.workspace_id)
        .eq('provider', 'zoom')
        .eq('external_meeting_id', evt.meetingId)
        .eq('participant_key', evt.participantKey)
        .is('left_at', null)
        .lte('joined_at', evt.at.toISOString())
        .order('joined_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (!openRow) continue
      const { error: e } = await db.from('meeting_participations').update({ left_at: evt.at.toISOString() }).eq('id', openRow.id)
      if (e) throw new Error(e.message)
      stored++
    }
  }
  return stored
}

const SYNC_EVERY_MS = 10 * 60_000

/**
 * Meet no avisa: se pregunta por las reuniones de las salas de los alumnos.
 * Como mucho cada 10 minutos salvo que se fuerce.
 */
export async function syncGoogleAttendance(workspaceId: string, opts: { force?: boolean } = {}) {
  const db = createAdminClient()
  const { data: conn } = await db
    .from('video_connections')
    .select('account_id, connected_at, last_sync_at')
    .eq('workspace_id', workspaceId)
    .eq('provider', 'google_meet')
    .maybeSingle()
  if (!conn || missingEnv('google_meet').length) return { synced: false, added: 0 }
  const now = new Date()
  if (!opts.force && conn.last_sync_at && now.getTime() - Date.parse(conn.last_sync_at) < SYNC_EVERY_MS)
    return { synced: false, added: 0 }

  const { data: students, error } = await db
    .from('students')
    .select('id, meeting_external_id')
    .eq('workspace_id', workspaceId)
    .eq('meeting_provider', 'google_meet')
  if (error) throw new Error(error.message)

  const floor = Math.max(Date.parse(conn.connected_at), now.getTime() - 14 * 86_400_000)
  const since = new Date(Math.max(floor, conn.last_sync_at ? Date.parse(conn.last_sync_at) - 86_400_000 : floor))

  let added = 0
  try {
    const token = await getAccessToken(workspaceId, 'google_meet')
    for (const s of students ?? []) {
      if (!s.meeting_external_id) continue
      const conferences = await googleListConferences(token, s.meeting_external_id, since)
      for (const conf of conferences) {
        const people = await googleListParticipants(token, conf.name)
        const rows = people
          .map((p) => meetParticipantToRow(p, conn.account_id ?? '', now))
          .filter((r): r is NonNullable<typeof r> => r !== null)
          .map((r) => ({
            ...r,
            workspace_id: workspaceId,
            provider: 'google_meet' as const,
            external_meeting_id: s.meeting_external_id!,
            student_id: s.id,
          }))
        if (!rows.length) continue
        const { error: e, count } = await db
          .from('meeting_participations')
          .upsert(rows, { onConflict: 'provider,external_meeting_id,participant_key,joined_at', count: 'exact' })
        if (e) throw new Error(e.message)
        added += count ?? rows.length
      }
    }
  } catch (e) {
    if (!(e instanceof IntegrationError && e.code === 'reconnect'))
      await setConnectionError(workspaceId, 'google_meet', e instanceof Error ? e.message : String(e))
    throw e
  }
  await db
    .from('video_connections')
    .update({ last_sync_at: now.toISOString(), last_error: null })
    .eq('workspace_id', workspaceId)
    .eq('provider', 'google_meet')
  return { synced: true, added }
}

/**
 * Mensaje para la profesora a partir de un error de integración (sin detalles
 * internos). `t` lo traduce al idioma del panel (por defecto, en español).
 */
export function integrationErrorMessage(e: unknown, t: T = interpolate): string {
  if (e instanceof IntegrationError) return t(e.key, e.vars)
  console.error('[video]', redactForLog(e))
  return t('No se ha podido completar con el servicio de videollamadas. Inténtalo de nuevo.')
}
