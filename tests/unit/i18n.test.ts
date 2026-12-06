import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { interpolate, isLang, translate } from '@/lib/i18n/core'
import { EN } from '@/lib/i18n/en'

describe('translate', () => {
  it('en español devuelve el texto tal cual', () => {
    expect(translate('es', 'Cobros')).toBe('Cobros')
    expect(translate('es', 'Hola {name}', { name: 'Ana' })).toBe('Hola Ana')
  })

  it('en inglés usa el diccionario y, si falta, el español', () => {
    expect(translate('en', 'Cobros')).toBe('Billing')
    expect(translate('en', 'Texto que no existe')).toBe('Texto que no existe')
  })

  it('usa el singular inglés cuando n es 1', () => {
    expect(translate('en', '{n} clases', { n: 1 })).toBe('1 lesson')
    expect(translate('en', '{n} clases', { n: 2 })).toBe('2 lessons')
    expect(translate('es', '{n} clases', { n: 1 })).toBe('1 clases')
  })

  it('el contexto tras | no se muestra', () => {
    expect(translate('es', 'Terminar|horario')).toBe('Terminar')
    expect(translate('en', 'Terminar|horario')).toBe('End')
  })

  it('sustituye variables y deja intactas las que no vienen', () => {
    expect(interpolate('{a} y {b}', { a: 1 })).toBe('1 y {b}')
  })

  it('sólo acepta es y en', () => {
    expect(isLang('en')).toBe(true)
    expect(isLang('fr')).toBe(false)
    expect(isLang(undefined)).toBe(false)
  })
})

/** Todos los `t('…')` del panel tienen traducción y las mismas {variables}. */
describe('diccionario inglés', () => {
  const ROOTS = ['components/admin', 'app/admin', 'lib/admin', 'lib/integrations']
  const files: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.tsx?$/.test(name)) files.push(p)
    }
  }
  ROOTS.forEach(walk)

  const keys = new Map<string, string>()
  const CALL = /\bt\(\s*(['"])((?:\\.|(?!\1).)*)\1/g
  for (const f of files) {
    const src = readFileSync(f, 'utf8')
    for (const m of src.matchAll(CALL)) {
      const key = m[2].replace(/\\(['"\\])/g, '$1')
      if (!keys.has(key)) keys.set(key, f)
    }
  }

  it('encuentra textos marcados', () => {
    expect(keys.size).toBeGreaterThan(50)
  })

  it('no falta ninguna traducción', () => {
    const missing = [...keys].filter(([k]) => !(k in EN)).map(([k, f]) => `${f}: ${k}`)
    expect(missing).toEqual([])
  })

  it('las traducciones conservan las mismas variables', () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',')
    const wrong = Object.entries(EN)
      .filter(([es, en]) => vars(es) !== vars(en))
      .map(([es, en]) => `${es} → ${en}`)
    expect(wrong).toEqual([])
  })
})
