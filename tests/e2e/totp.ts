import { createHmac } from 'node:crypto'

/** Código TOTP (RFC 6238, 6 cifras, 30 s) como el de Google Authenticator. Sólo pruebas. */
function base32(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const ch of secret.replace(/=+$/, '').toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0')
  const bytes: number[] = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}

export function totp(secret: string, step = Math.floor(Date.now() / 30_000)) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const h = createHmac('sha1', base32(secret)).update(counter).digest()
  const o = h[h.length - 1] & 0xf
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]
  return String(n % 1_000_000).padStart(6, '0')
}

/** Espera a un intervalo de 30 s distinto del ya usado (el servidor puede rechazar repetir código). */
export async function freshTotp(secret: string, usedStep: number | null) {
  while (usedStep !== null && Math.floor(Date.now() / 30_000) <= usedStep) await new Promise((r) => setTimeout(r, 500))
  const step = Math.floor(Date.now() / 30_000)
  return { code: totp(secret, step), step }
}
