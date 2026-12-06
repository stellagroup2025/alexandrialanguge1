import { describe, expect, it } from 'vitest'
import { STUDENT_COLORS, pickStudentColor, studentColor } from '@/lib/admin/student-colors'

describe('pickStudentColor', () => {
  it('sin alumnos, el primero de la lista', () => {
    expect(pickStudentColor([])).toBe(STUDENT_COLORS[0])
  })

  it('no repite color mientras queden libres', () => {
    const students: { id: string; color: string }[] = []
    for (let i = 0; i < STUDENT_COLORS.length; i++) students.push({ id: `s${i}`, color: pickStudentColor(students) })
    expect(new Set(students.map((s) => s.color)).size).toBe(STUDENT_COLORS.length)
  })

  it('con todos usados, el que menos veces sale', () => {
    const all = STUDENT_COLORS.map((color, i) => ({ id: `s${i}`, color }))
    const extra = STUDENT_COLORS.filter((c) => c !== 'pink').map((color, i) => ({ id: `x${i}`, color }))
    expect(pickStudentColor([...all, ...extra])).toBe('pink')
  })

  it('cuenta también el color de reserva de quien no tiene uno guardado', () => {
    const legacy = { id: 'sin-color', color: null }
    expect(pickStudentColor([legacy])).not.toBe(studentColor(legacy))
  })
})
