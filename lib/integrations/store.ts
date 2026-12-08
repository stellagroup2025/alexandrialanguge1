import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { redactForLog } from '@/lib/admin/errors'
import { IntegrationError, isValidTokenKey, providerCredentials, type OAuthTokens, type VideoProvider } from './config'
import { decryptJson, encryptJson } from './crypto'
import { googleRefresh, googleRevoke } from './google'
import { zoomRefresh, zoomRevoke } from './zoom'

/** Tokens cifrados de cada conexión. Sólo servidor. */

function tokenKey() {
  const key = process.env.VIDEO_TOKEN_KEY
  if (!isValidTokenKey(key))
    throw new IntegrationError('VIDEO_TOKEN_KEY falta o no es válida en el servidor (debe ser de 32 bytes en base64).', 'not_configured')
  return key.trim()
}

function creds(provider: VideoProvider) {
  const c = providerCredentials(provider)
  if (!c) throw new IntegrationError('La integración no está configurada en el servidor.', 'not_configured')
  return c
}

export async function saveConnection(
  workspaceId: string,
  provider: VideoProvider,
  account: { accountId: string; email: string | null },
  connectedBy: string,
  tokens: OAuthTokens,
) {
  // Se cifra antes de escribir nada: si falla, no queda una conexión sin tokens.
  const ciphertext = encryptJson(tokens, tokenKey())
  const db = createAdminClient()
  const { error } = await db.from('video_connections').upsert(
    {
      workspace_id: workspaceId,
      provider,
      account_id: account.accountId,
      account_email: account.email,
      connected_by: connectedBy,
      connected_at: new Date().toISOString(),
      last_error: null,
    },
    { onConflict: 'workspace_id,provider' },
  )
  if (error) throw new Error(error.message)
  const { error: e2 } = await db.from('video_credentials').upsert(
    {
      workspace_id: workspaceId,
      provider,
      token_ciphertext: ciphertext,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'workspace_id,provider' },
  )
  if (e2) throw new Error(e2.message)
}

export async function setConnectionError(workspaceId: string, provider: VideoProvider, message: string | null) {
  await createAdminClient()
    .from('video_connections')
    .update({ last_error: message ? redactForLog(message).slice(0, 500) : null })
    .eq('workspace_id', workspaceId)
    .eq('provider', provider)
}

/** Token de acceso válido; lo renueva si caduca. Si no se puede, marca la conexión con error. */
export async function getAccessToken(workspaceId: string, provider: VideoProvider): Promise<string> {
  const db = createAdminClient()
  const { data, error } = await db
    .from('video_credentials')
    .select('token_ciphertext')
    .eq('workspace_id', workspaceId)
    .eq('provider', provider)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new IntegrationError('No hay ninguna cuenta conectada. Conéctala en Ajustes.', 'not_connected')

  const tokens = decryptJson<OAuthTokens>(data.token_ciphertext, tokenKey())
  if (tokens.expiresAt - 60_000 > Date.now()) return tokens.accessToken
  if (!tokens.refreshToken) {
    await setConnectionError(workspaceId, provider, 'La sesión ha caducado. Vuelve a conectar la cuenta.')
    throw new IntegrationError('La sesión con la cuenta ha caducado. Vuelve a conectarla en Ajustes.', 'reconnect')
  }
  try {
    const c = creds(provider)
    const fresh =
      provider === 'zoom'
        ? await zoomRefresh({ clientId: c.clientId, clientSecret: c.clientSecret, refreshToken: tokens.refreshToken })
        : await googleRefresh({ clientId: c.clientId, clientSecret: c.clientSecret, refreshToken: tokens.refreshToken })
    await db
      .from('video_credentials')
      .update({ token_ciphertext: encryptJson(fresh, tokenKey()), updated_at: new Date().toISOString() })
      .eq('workspace_id', workspaceId)
      .eq('provider', provider)
    return fresh.accessToken
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    await setConnectionError(workspaceId, provider, msg)
    if (e instanceof IntegrationError && e.code === 'reconnect')
      throw new IntegrationError('La cuenta ya no da permiso. Vuelve a conectarla en Ajustes.', 'reconnect')
    throw e
  }
}

/** Desconecta: revoca el permiso (si se puede) y borra conexión y tokens. */
export async function deleteConnection(workspaceId: string, provider: VideoProvider) {
  const db = createAdminClient()
  const { data } = await db
    .from('video_credentials')
    .select('token_ciphertext')
    .eq('workspace_id', workspaceId)
    .eq('provider', provider)
    .maybeSingle()
  if (data) {
    try {
      const tokens = decryptJson<OAuthTokens>(data.token_ciphertext, tokenKey())
      const c = providerCredentials(provider)
      const token = tokens.refreshToken ?? tokens.accessToken
      if (provider === 'google_meet') await googleRevoke(token)
      else if (c) await zoomRevoke({ clientId: c.clientId, clientSecret: c.clientSecret, token })
    } catch (e) {
      // Revocar es "lo mejor posible": se borra igualmente y se avisa en el registro.
      console.error('[video] no se pudo revocar el permiso', redactForLog(e))
    }
  }
  const { error } = await db.from('video_connections').delete().eq('workspace_id', workspaceId).eq('provider', provider)
  if (error) throw new Error(error.message)
}
