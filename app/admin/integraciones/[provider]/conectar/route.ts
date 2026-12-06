import { NextResponse, type NextRequest } from 'next/server'
import { getActionContext } from '@/lib/admin/context'
import { getSiteUrl } from '@/lib/supabase/env'
import { providerCredentials, providerFromSlug, redirectUri } from '@/lib/integrations/config'
import { googleAuthorizeUrl } from '@/lib/integrations/google'
import { newState, STATE_COOKIE, STATE_COOKIE_OPTIONS } from '@/lib/integrations/oauth-state'
import { zoomAuthorizeUrl } from '@/lib/integrations/zoom'

/** Paso 1: lleva a la profesora a la pantalla de permiso de Zoom o Google. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const provider = providerFromSlug((await params).provider)
  if (!provider) return new NextResponse('No encontrado', { status: 404 })

  const ctx = await getActionContext()
  if (!ctx) return NextResponse.redirect(new URL('/admin/login?error=sin_acceso', request.url))
  if (!ctx.seesAll) return NextResponse.redirect(new URL('/admin?panel=ajustes', request.url))

  const creds = providerCredentials(provider)
  if (!creds) return NextResponse.redirect(new URL('/admin?panel=ajustes&video=sin_configurar', request.url))

  const state = newState(provider)
  const back = redirectUri(provider, getSiteUrl())
  const url =
    provider === 'zoom' ? zoomAuthorizeUrl(creds.clientId, back, state) : googleAuthorizeUrl(creds.clientId, back, state)
  const res = NextResponse.redirect(url)
  res.cookies.set(STATE_COOKIE, state, STATE_COOKIE_OPTIONS)
  return res
}
