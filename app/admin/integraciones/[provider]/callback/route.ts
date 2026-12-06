import { NextResponse, type NextRequest } from 'next/server'
import { getActionContext } from '@/lib/admin/context'
import { redactForLog } from '@/lib/admin/errors'
import { getI18n } from '@/lib/i18n/server'
import { getSiteUrl } from '@/lib/supabase/env'
import { PROVIDER_SLUG, providerCredentials, providerFromSlug, redirectUri } from '@/lib/integrations/config'
import { googleExchangeCode, googleGetMe } from '@/lib/integrations/google'
import { STATE_COOKIE, STATE_COOKIE_OPTIONS, stateMatches } from '@/lib/integrations/oauth-state'
import { integrationErrorMessage } from '@/lib/integrations/service'
import { saveConnection } from '@/lib/integrations/store'
import { zoomExchangeCode, zoomGetMe } from '@/lib/integrations/zoom'

/** Paso 2: Zoom/Google vuelve aquí con un código; se cambia por tokens y se guardan cifrados. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const provider = providerFromSlug((await params).provider)
  if (!provider) return new NextResponse('No encontrado', { status: 404 })

  const back = (result: 'conectado' | 'error' | 'cancelado' | 'sin_configurar', msg?: string) => {
    const u = new URL('/admin', request.url)
    u.searchParams.set('panel', 'ajustes')
    u.searchParams.set('video', `${PROVIDER_SLUG[provider]}-${result}`)
    if (msg) u.searchParams.set('video_msg', redactForLog(msg).slice(0, 200))
    const res = NextResponse.redirect(u)
    res.cookies.set(STATE_COOKIE, '', { ...STATE_COOKIE_OPTIONS, maxAge: 0 })
    return res
  }

  const ctx = await getActionContext()
  if (!ctx) return NextResponse.redirect(new URL('/admin/login?error=sin_acceso', request.url))
  if (!ctx.seesAll) return NextResponse.redirect(new URL('/admin?panel=ajustes', request.url))
  // El mensaje viaja en la URL ya en el idioma del panel.
  const { t } = await getI18n()

  const sp = request.nextUrl.searchParams
  if (sp.get('error')) return back('cancelado')
  if (!stateMatches(request.cookies.get(STATE_COOKIE)?.value, sp.get('state'), provider))
    return back('error', t('La conexión ha caducado o no es válida. Vuelve a pulsar «Conectar».'))
  const code = sp.get('code')
  if (!code) return back('error', t('No se recibió el permiso.'))

  const creds = providerCredentials(provider)
  if (!creds) return back('sin_configurar')

  try {
    const p = { clientId: creds.clientId, clientSecret: creds.clientSecret, code, redirectUri: redirectUri(provider, getSiteUrl()) }
    const tokens = provider === 'zoom' ? await zoomExchangeCode(p) : await googleExchangeCode(p)
    const me = provider === 'zoom' ? await zoomGetMe(tokens.accessToken) : await googleGetMe(tokens.accessToken)
    if (provider === 'google_meet' && !tokens.refreshToken)
      return back('error', t('Google no dio permiso permanente. Quita el acceso de la app en tu cuenta de Google y vuelve a conectar.'))
    await saveConnection(ctx.workspaceId, provider, { accountId: me.accountId, email: me.email }, ctx.userId, tokens)
    return back('conectado')
  } catch (e) {
    return back('error', integrationErrorMessage(e, t))
  }
}
