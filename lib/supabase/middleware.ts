import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import type { Database } from './database.types'
import { getSupabaseEnv } from './env'
import { loadMfaRequired, mfaGate } from '@/lib/admin/mfa'

/** Rutas de /admin accesibles sin sesión. */
export const PUBLIC_ADMIN_PATHS = ['/admin/login', '/admin/recuperar', '/admin/auth/callback', '/admin/manifest.webmanifest']

/**
 * Refresca la sesión de Supabase y protege /admin. La autorización real se
 * vuelve a comprobar en cada página/acción del servidor y en la base de datos
 * (RLS); esto sólo evita mostrar pantallas a quien no ha iniciado sesión.
 */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })
  const env = getSupabaseEnv()
  if (!env) return withNoIndex(response)

  const supabase = createServerClient<Database>(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
        response = NextResponse.next({ request })
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options))
      },
    },
  })

  const {
    data: { user },
  } = await supabase.auth.getUser()

  const path = request.nextUrl.pathname
  const isPublic = PUBLIC_ADMIN_PATHS.some((p) => path === p || path.startsWith(`${p}/`))

  if (!user && !isPublic) {
    const auto = localAutologin(request, env.url)
    if (auto) {
      const { error } = await supabase.auth.signInWithPassword(auto)
      if (!error) {
        const redirect = NextResponse.redirect(request.nextUrl)
        response.cookies.getAll().forEach((c) => redirect.cookies.set(c))
        return withNoIndex(redirect)
      }
      console.warn('[panel] Entrada automática local fallida:', error.message)
    }
    const url = request.nextUrl.clone()
    url.pathname = '/admin/login'
    url.search = ''
    const target = path + request.nextUrl.search
    if (target !== '/admin') url.searchParams.set('next', target)
    const redirect = NextResponse.redirect(url)
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c))
    return withNoIndex(redirect)
  }

  // Con ?error= se queda en el login para mostrar el motivo (evita bucles).
  if (user && path === '/admin/login' && !request.nextUrl.searchParams.has('error')) {
    const url = request.nextUrl.clone()
    url.pathname = '/admin'
    url.search = ''
    const redirect = NextResponse.redirect(url)
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c))
    return withNoIndex(redirect)
  }

  // Verificación en dos pasos: sin ella no se pasa de aquí (la base de datos
  // también la exige, esto sólo lleva a la pantalla correcta).
  if (user && !isPublic && path !== '/admin/verificar') {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    const hasVerifiedFactor = (user.factors ?? []).some((f) => f.status === 'verified')
    const gate = mfaGate({
      currentLevel: aal?.currentLevel ?? null,
      hasVerifiedFactor,
      // Sólo hace falta saber el rol si aún no la tiene activada.
      required: hasVerifiedFactor || (await loadMfaRequired(supabase, user.id)),
    })
    if (gate !== 'ok') {
      const url = request.nextUrl.clone()
      url.pathname = '/admin/verificar'
      url.search = ''
      const target = path + request.nextUrl.search
      if (target !== '/admin') url.searchParams.set('next', target)
      const redirect = NextResponse.redirect(url)
      response.cookies.getAll().forEach((c) => redirect.cookies.set(c))
      return withNoIndex(redirect)
    }
  }

  return withNoIndex(response)
}

/**
 * SÓLO desarrollo en este ordenador: entra solo con una cuenta FICTICIA del
 * seed (ADMIN_AUTOLOGIN_EMAIL/PASSWORD en .env.local) para no escribir la
 * contraseña cada vez. Nunca actúa en producción (`next build` fija
 * NODE_ENV=production), ni contra un Supabase que no sea el local, ni desde
 * otra máquina, ni en las pruebas e2e (cookie `sin_autologin`).
 */
function localAutologin(request: NextRequest, supabaseUrl: string) {
  if (process.env.NODE_ENV !== 'development') return null
  const email = process.env.ADMIN_AUTOLOGIN_EMAIL
  const password = process.env.ADMIN_AUTOLOGIN_PASSWORD
  if (!email || !password) return null
  const local = (host: string) => host === 'localhost' || host === '127.0.0.1'
  if (!local(new URL(supabaseUrl).hostname) || !local(request.nextUrl.hostname)) return null
  if (request.cookies.has('sin_autologin')) return null
  return { email, password }
}

function withNoIndex(response: NextResponse) {
  response.headers.set('X-Robots-Tag', 'noindex, nofollow')
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('Referrer-Policy', 'same-origin')
  response.headers.set('X-Frame-Options', 'DENY')
  return response
}
