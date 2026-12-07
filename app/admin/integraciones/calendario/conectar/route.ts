import { NextResponse, type NextRequest } from 'next/server'
import { getActionContext } from '@/lib/admin/context'
import { getSiteUrl } from '@/lib/supabase/env'
import { providerCredentials } from '@/lib/integrations/config'
import { calendarAuthorizeUrl, calendarRedirectUri } from '@/lib/integrations/google-calendar'
import { newState, STATE_COOKIE, STATE_COOKIE_OPTIONS } from '@/lib/integrations/oauth-state'

/**
 * Paso 1: lleva a la pantalla de permiso de Google Calendar. Cada miembro
 * conecta SU Google (ahí irán las clases de sus alumnos).
 */
export async function GET(request: NextRequest) {
  const ctx = await getActionContext()
  if (!ctx) return NextResponse.redirect(new URL('/admin/login?error=sin_acceso', request.url))

  const creds = providerCredentials('google_meet')
  if (!creds) return NextResponse.redirect(new URL('/admin?panel=ajustes&video=calendario-sin_configurar', request.url))

  const state = newState('google_calendar')
  const res = NextResponse.redirect(calendarAuthorizeUrl(creds.clientId, calendarRedirectUri(getSiteUrl()), state))
  res.cookies.set(STATE_COOKIE, state, STATE_COOKIE_OPTIONS)
  return res
}
