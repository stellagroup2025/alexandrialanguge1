'use client'

import { createContext, useContext } from 'react'
import type { Template } from './whatsapp-dialog'
import type { StudentOption } from './lesson-form-dialog'
import type { Role, TeacherOption } from '@/lib/admin/roles'

export type AdminData = {
  timezone: string
  templates: Template[]
  students: StudentOption[]
  role: Role
  userId: string
  /** Gerente y profesores con acceso (vacío para los profesores). */
  teachers: TeacherOption[]
  defaults: { priceCents: number; durationMin: number; meetingUrl: string | null }
}

const Ctx = createContext<AdminData | null>(null)

export function AdminDataProvider({ value, children }: { value: AdminData; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAdminData() {
  const v = useContext(Ctx)
  if (!v) throw new Error('AdminDataProvider no encontrado')
  return v
}
