import type { Enums } from '@/lib/supabase/database.types'

export type BillingMode = Enums<'billing_mode'>
export type PaymentMethod = Enums<'payment_method'>
export type LessonStatus = Enums<'lesson_status'>
export type ConfirmationStatus = Enums<'confirmation_status'>
export type StudentStatus = Enums<'student_status'>

export const BILLING_MODE_LABEL: Record<BillingMode, string> = {
  per_lesson: 'Paga cada clase',
  monthly_settlement: 'Liquidación a fin de mes',
  monthly_fixed: 'Mensualidad fija',
  package: 'Bono de clases',
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  bizum: 'Bizum',
  cash: 'Efectivo',
  transfer: 'Transferencia',
  card: 'Tarjeta',
  other: 'Otro',
  opening_balance: 'Saldo inicial',
  adjustment: 'Ajuste',
}

/** Métodos que representan dinero realmente recibido. */
export const RECEIVED_METHODS = ['bizum', 'cash', 'transfer', 'card', 'other'] as const

export const STUDENT_STATUS_LABEL: Record<StudentStatus, string> = {
  active: 'Activo',
  paused: 'En pausa',
  archived: 'Archivado',
}

export const CONFIRMATION_LABEL: Record<ConfirmationStatus, string> = {
  unconfirmed: 'Sin confirmar',
  confirmed: 'Confirmada',
  declined: 'No puede asistir',
  change_requested: 'Pide cambio',
}

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const

export const FINISH_OPTIONS = [
  { value: 'bizum', label: 'Recibido por Bizum' },
  { value: 'cash', label: 'Recibido en efectivo' },
  { value: 'transfer', label: 'Recibido por transferencia' },
  { value: 'pending', label: 'Pendiente de cobro' },
  { value: 'monthly', label: 'Incluido en mensualidad' },
  { value: 'package', label: 'Incluido en bono' },
  { value: 'prepaid', label: 'Ya pagado anteriormente' },
  { value: 'free', label: 'Sin coste (p. ej. prueba)' },
] as const

export type FinishOption = (typeof FINISH_OPTIONS)[number]['value']

export function studentName(s: { first_name: string; last_name?: string | null } | null | undefined) {
  if (!s) return 'Alumno'
  return [s.first_name, s.last_name].filter(Boolean).join(' ')
}

export const WEEKDAY_LABELS: Record<number, string> = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  7: 'Domingo',
}
