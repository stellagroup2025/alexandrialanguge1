import { describe, expect, it } from 'vitest'
import { redactForLog } from '@/lib/admin/errors'
import { loadMfaRequired, mfaGate, mfaMode, mfaRequired, safeNext } from '@/lib/admin/mfa'

describe('registros del servidor sin datos personales', () => {
  it('quita emails y teléfonos', () => {
    const out = redactForLog(new Error('No se pudo avisar a ana.garcia@gmail.com en el +34 600 123 456'))
    expect(out).not.toMatch(/ana\.garcia|600 123 456/)
    expect(out).toContain('[email]')
    expect(out).toContain('[número]')
  })
  it('quita los valores de errores de Postgres pero deja lo útil', () => {
    expect(redactForLog({ code: '23505', message: 'Key (workspace_id, phone)=(1abc, +34600000001) already exists.' })).toBe(
      '[23505] Key (workspace_id, phone)=([valor]) already exists.',
    )
    expect(redactForLog({ message: 'invalid input syntax for type uuid: "Ana López"' })).toBe(
      'invalid input syntax for type uuid: "[valor]"',
    )
    expect(redactForLog('Failing row contains (Ana, López, +34600000001)')).toBe('Failing row contains ([fila])')
    expect(redactForLog({ code: '42501', message: 'permission denied for table students' })).toBe(
      '[42501] permission denied for table students',
    )
  })
  it('no confunde fechas ni identificadores con teléfonos', () => {
    expect(redactForLog('clase 2026-12-05T18:31:00Z id 1a8420bc-24b0-466b')).toBe('clase 2026-12-05T18:31:00Z id 1a8420bc-24b0-466b')
  })
  it('limita la longitud', () => {
    expect(redactForLog('x'.repeat(1000)).length).toBe(300)
  })
})

describe('verificación en dos pasos', () => {
  it('obligatoria salvo que se diga lo contrario', () => {
    expect(mfaMode({})).toBe('obligatoria')
    expect(mfaMode({ ADMIN_MFA: 'no' })).toBe('obligatoria')
    expect(mfaMode({ ADMIN_MFA: 'opcional' })).toBe('opcional')
  })
  it('sólo es obligatoria para la cuenta maestra', () => {
    expect(mfaRequired({ mode: 'obligatoria', isOwner: true })).toBe(true)
    expect(mfaRequired({ mode: 'obligatoria', isOwner: false })).toBe(false)
    expect(mfaRequired({ mode: 'opcional', isOwner: true })).toBe(false)
  })
  it('si no se puede comprobar el rol, se exige', async () => {
    const fake = (result: { data: unknown[] | null; error: unknown }) =>
      ({ from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ limit: async () => result }) }) }) }) }) as never
    expect(await loadMfaRequired(fake({ data: [{ role: 'owner' }], error: null }), 'u', 'obligatoria')).toBe(true)
    expect(await loadMfaRequired(fake({ data: [], error: null }), 'u', 'obligatoria')).toBe(false)
    expect(await loadMfaRequired(fake({ data: null, error: { message: 'caída' } }), 'u', 'obligatoria')).toBe(true)
    expect(await loadMfaRequired(fake({ data: [{ role: 'owner' }], error: null }), 'u', 'opcional')).toBe(false)
  })
  it('decide la pantalla', () => {
    expect(mfaGate({ currentLevel: 'aal1', hasVerifiedFactor: true, required: false })).toBe('verificar')
    expect(mfaGate({ currentLevel: 'aal2', hasVerifiedFactor: true, required: true })).toBe('ok')
    expect(mfaGate({ currentLevel: 'aal1', hasVerifiedFactor: false, required: true })).toBe('activar')
    expect(mfaGate({ currentLevel: 'aal1', hasVerifiedFactor: false, required: false })).toBe('ok')
    expect(mfaGate({ currentLevel: null, hasVerifiedFactor: true, required: false })).toBe('verificar')
  })
  it('sólo redirige dentro del panel', () => {
    expect(safeNext('/admin?panel=cobros')).toBe('/admin?panel=cobros')
    expect(safeNext('https://malo.example/admin')).toBe('/admin')
    expect(safeNext('//malo.example')).toBe('/admin')
    expect(safeNext('/administrador')).toBe('/admin')
    expect(safeNext('/admin/verificar?next=x')).toBe('/admin')
    expect(safeNext(null)).toBe('/admin')
  })
})
