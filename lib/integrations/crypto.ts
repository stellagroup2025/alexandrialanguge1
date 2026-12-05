import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

/**
 * Cifrado de los tokens OAuth antes de guardarlos (AES-256-GCM). La clave
 * (VIDEO_TOKEN_KEY, 32 bytes en base64) sólo existe en el servidor: aunque
 * alguien leyera la tabla, no podría usar los tokens.
 *
 * Generar una clave:  node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
 */
const VERSION = 'v1'

function keyFrom(base64Key: string) {
  const key = Buffer.from(base64Key, 'base64')
  if (key.length !== 32) throw new Error('VIDEO_TOKEN_KEY debe ser de 32 bytes en base64.')
  return key
}

export function encryptJson(value: unknown, base64Key: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', keyFrom(base64Key), iv)
  const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return `${VERSION}.${Buffer.concat([iv, tag, data]).toString('base64')}`
}

export function decryptJson<T>(payload: string, base64Key: string): T {
  const [version, body] = payload.split('.')
  if (version !== VERSION || !body) throw new Error('Formato de token cifrado desconocido.')
  const raw = Buffer.from(body, 'base64')
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(base64Key), raw.subarray(0, 12))
  decipher.setAuthTag(raw.subarray(12, 28))
  const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
  return JSON.parse(text) as T
}
