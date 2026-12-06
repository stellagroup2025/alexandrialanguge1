'use client'

import { createContext, useContext } from 'react'
import type { Template } from './whatsapp-dialog'
import type { StudentOption } from './lesson-form-dialog'

export type AdminData = {
  timezone: string
  templates: Template[]
  students: StudentOption[]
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
