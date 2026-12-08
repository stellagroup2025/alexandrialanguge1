import { NextResponse, type NextRequest } from 'next/server'
import { getActionContext } from '@/lib/admin/context'
import { redactForLog } from '@/lib/admin/errors'
import { getI18n } from '@/lib/i18n/server'
import { getSiteUrl } from '@/lib/supabase/env'
import { providerCredentials } from '@/lib/integrations/config'
import { googleExchangeCode, googleGetMe } from '@/lib/integrations/google'
import { calendarRedirectUri } from '@/lib/integrations/google-calendar'
import { disconnectCalendar, ensureCalendar, markCalendarDirty, saveCalendarConnection, scheduleCalendarSync } from '@/lib/integrations/calendar-sync'
import { STATE_COOKIE, STATE_COOKIE_OPTIONS, stateMatches } from '@/lib/integrations/oauth-state'
import { integrationErrorMessage } from '@/lib/integrations/service'

/**
 * Paso 2: Google vuelve con un código. Se cambia por tokens (cifrados), se crea
 * (o se reutiliza) el calendario «Clases» y se empiezan a copiar las clases.
 */
export async function GET(request: NextRequest) {
  const back = (result: 'conectado' | 'error' | 'cancelado' | 'sin_configurar', msg?: string) => {
    const u = new URL('/admin', request.url)
    u.searchParams.set('panel', 'ajustes')
    u.searchParams.set('video', `calendario-${result}`)
    if (msg) u.searchParams.set('video_msg', redactForLog(msg).slice(0, 200))
    const res = NextResponse.redirect(u)
    res.cookies.set(STATE_COOKIE, '', { ...STATE_COOKIE_OPTIONS, maxAge: 0 })
    return res
  }

  const ctx = await getActionContext()
  if (!ctx) return NextResponse.redirect(new URL('/admin/login?error=sin_acceso', request.url))
  const { t } = await getI18n()

  const sp = request.nextUrl.searchParams
  if (sp.get('error')) return back('cancelado')
  if (!stateMatches(request.cookies.get(STATE_COOKIE)?.value, sp.get('state'), 'google_calendar'))
    return back('error', t('La conexión ha caducado o no es válida. Vuelve a pulsar «Conectar».'))
  const code = sp.get('code')
  if (!code) return back('error', t('No se recibió el permiso.'))

  const creds = providerCredentials('google_meet')
  if (!creds) return back('sin_configurar')

  // Al reconectar una conexión completa no se deshace nada si algo falla (su
  // calendario sigue ahí); una a medias, sí.
  const { data: existing } = await ctx.supabase
    .from('calendar_connections')
    .select('calendar_id')
    .eq('workspace_id', ctx.workspaceId)
    .eq('user_id', ctx.userId)
    .maybeSingle()
  try {
    const tokens = await googleExchangeCode({
      clientId: creds.clientId,
      clientSecret: creds.clientSecret,
      code,
      redirectUri: calendarRedirectUri(getSiteUrl()),
    })
    if (!tokens.refreshToken)
      return back('error', t('Google no dio permiso permanente. Quita el acceso de la app en tu cuenta de Google y vuelve a conectar.'))
    const me = await googleGetMe(tokens.accessToken)
    await saveCalendarConnection(ctx.workspaceId, ctx.userId, { accountId: me.accountId, email: me.email }, tokens)
    await ensureCalendar(ctx.workspaceId, ctx.userId, ctx.timezone)
    await markCalendarDirty(ctx.workspaceId)
    scheduleCalendarSync(ctx.workspaceId)
    return back('conectado')
  } catch (e) {
    // Una conexión sin calendario no sirve de nada: se deshace (p. ej. si no marcó la
    // casilla de Calendar o falló el cifrado), también la que quedó a medias antes.
    if (!existing?.calendar_id) await disconnectCalendar(ctx.workspaceId, ctx.userId).catch(() => {})
    return back('error', integrationErrorMessage(e, t))
  }
}
