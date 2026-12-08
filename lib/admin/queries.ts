import 'server-only'
import type { AdminContext } from './context'
import type { Role, TeacherOption } from './roles'
import type { BillingMode, ConfirmationStatus, LessonStatus, PaymentMethod } from './labels'
import { addDays, todayIso } from './dates'
import { debtDetail, type OpenCharge } from './dunning'
import { lessonAttendance, ATTENDANCE_MARGIN_MIN, type Attendance } from '@/lib/integrations/attendance'
import type { VideoProvider } from '@/lib/integrations/config'

export type LessonView = {
  id: string
  starts_at: string
  ends_at: string
  duration_min: number
  price_cents: number
  lesson_type: string
  status: LessonStatus
  confirmation_status: ConfirmationStatus
  billing: string | null
  notes: string | null
  meeting_url: string | null
  series_id: string | null
  /** Clase en grupo: las de todos los alumnos de ese grupo comparten este id. */
  group_id: string | null
  charge: { amount_cents: number; open_cents: number } | null
  /** Conexión del alumno a su sala de Zoom/Meet (null si no se sabe). */
  attendance: Attendance | null
  student: {
    id: string
    first_name: string
    last_name: string
    phone: string | null
    email: string | null
    meeting_url: string | null
    meeting_provider: VideoProvider | null
    billing_mode: BillingMode
    preferred_payment_method: PaymentMethod | null
    /** Color elegido para el calendario (null = automático). */
    color: string | null
    /** Municipio del colegio (para sus fiestas locales). */
    school_town: string | null
    balance_cents: number
    credit_cents: number
    package_remaining: number
  }
}

const LESSON_SELECT =
  'id, starts_at, ends_at, duration_min, price_cents, lesson_type, status, confirmation_status, billing, notes, meeting_url, series_id, group_id, student_id, students(id, first_name, last_name, phone, email, meeting_url, meeting_provider, billing_mode, preferred_payment_method, color, school_town)'

/** Clases en un rango, enriquecidas con estado de cobro, saldo y bono del alumno. */
export async function loadLessons(
  ctx: AdminContext,
  fromUtc: string,
  toUtc: string,
  opts: { includeCancelled?: boolean; studentId?: string; studentIds?: string[]; teacherId?: string; limit?: number; ascending?: boolean } = {},
): Promise<LessonView[]> {
  const teacherStudents = opts.teacherId ? await studentIdsOf(ctx, opts.teacherId) : null
  if (teacherStudents && teacherStudents.length === 0) return []
  let q = ctx.supabase
    .from('lessons')
    .select(LESSON_SELECT)
    .eq('workspace_id', ctx.workspaceId)
    .gte('starts_at', fromUtc)
    .lt('starts_at', toUtc)
    .order('starts_at', { ascending: opts.ascending ?? true })
  if (!opts.includeCancelled) q = q.neq('status', 'cancelled')
  if (opts.studentId) q = q.eq('student_id', opts.studentId)
  if (opts.studentIds?.length) q = q.in('student_id', opts.studentIds)
  if (teacherStudents) q = q.in('student_id', teacherStudents)
  if (opts.limit) q = q.limit(opts.limit)
  const { data: lessons, error } = await q
  if (error) throw new Error(error.message)
  return enrichLessons(ctx, lessons ?? [])
}

/** Alumnos de un profesor (para filtrar el calendario de la gerencia). */
async function studentIdsOf(ctx: AdminContext, teacherId: string) {
  const { data, error } = await ctx.supabase
    .from('students')
    .select('id')
    .eq('workspace_id', ctx.workspaceId)
    .eq('teacher_id', teacherId)
  if (error) throw new Error(error.message)
  return (data ?? []).map((s) => s.id)
}

type RawLesson = {
  id: string
  starts_at: string
  ends_at: string
  duration_min: number
  price_cents: number
  lesson_type: string
  status: LessonStatus
  confirmation_status: ConfirmationStatus
  billing: string | null
  notes: string | null
  meeting_url: string | null
  series_id: string | null
  group_id: string | null
  student_id: string
  students: {
    id: string
    first_name: string
    last_name: string
    phone: string | null
    email: string | null
    meeting_url: string | null
    meeting_provider: VideoProvider | null
    billing_mode: BillingMode
    preferred_payment_method: PaymentMethod | null
    color: string | null
    school_town: string | null
  } | null
}

async function enrichLessons(ctx: AdminContext, lessons: RawLesson[]): Promise<LessonView[]> {
  if (lessons.length === 0) return []
  const lessonIds = lessons.map((l) => l.id)
  const studentIds = [...new Set(lessons.map((l) => l.student_id))]

  const [charges, balances, packages, attendance] = await Promise.all([
    ctx.supabase
      .from('charge_balances')
      .select('lesson_id, amount_cents, open_cents')
      .in('lesson_id', lessonIds)
      .is('voided_at', null),
    ctx.supabase.from('student_balances').select('student_id, balance_cents, credit_cents').in('student_id', studentIds),
    loadPackageRemaining(ctx, studentIds),
    loadAttendance(ctx, lessons),
  ])

  const chargeByLesson = new Map((charges.data ?? []).map((c) => [c.lesson_id as string, c]))
  const balanceByStudent = new Map((balances.data ?? []).map((b) => [b.student_id as string, b]))

  return lessons
    .filter((l) => l.students)
    .map((l) => {
      const s = l.students!
      const ch = chargeByLesson.get(l.id)
      const bal = balanceByStudent.get(s.id)
      return {
        id: l.id,
        starts_at: l.starts_at,
        ends_at: l.ends_at,
        duration_min: l.duration_min,
        price_cents: l.price_cents,
        lesson_type: l.lesson_type,
        status: l.status,
        confirmation_status: l.confirmation_status,
        billing: l.billing,
        notes: l.notes,
        meeting_url: l.meeting_url,
        series_id: l.series_id,
        group_id: l.group_id,
        charge: ch ? { amount_cents: ch.amount_cents ?? 0, open_cents: ch.open_cents ?? 0 } : null,
        attendance: attendance.get(l.id) ?? null,
        student: {
          ...s,
          balance_cents: bal?.balance_cents ?? 0,
          credit_cents: bal?.credit_cents ?? 0,
          package_remaining: packages.get(s.id) ?? 0,
        },
      }
    })
}

/**
 * Asistencia por clase según las conexiones a la sala del alumno. Sólo para
 * alumnos con sala de Zoom/Meet y con la cuenta conectada.
 */
async function loadAttendance(ctx: AdminContext, lessons: RawLesson[]): Promise<Map<string, Attendance>> {
  const out = new Map<string, Attendance>()
  const now = Date.now()
  const relevant = lessons.filter(
    (l) => l.status !== 'cancelled' && l.students?.meeting_provider && Date.parse(l.starts_at) - ATTENDANCE_MARGIN_MIN * 60_000 <= now,
  )
  if (!relevant.length) return out

  const { data: conns } = await ctx.supabase
    .from('video_connections')
    .select('provider, connected_at, last_sync_at')
    .eq('workspace_id', ctx.workspaceId)
  if (!conns?.length) return out

  const margin = ATTENDANCE_MARGIN_MIN * 60_000
  const from = new Date(Math.min(...relevant.map((l) => Date.parse(l.starts_at))) - margin - 6 * 3_600_000).toISOString()
  const to = new Date(Math.max(...relevant.map((l) => Date.parse(l.ends_at))) + margin).toISOString()
  const { data: parts, error } = await ctx.supabase
    .from('meeting_participations')
    .select('student_id, provider, is_host, joined_at, left_at')
    .eq('workspace_id', ctx.workspaceId)
    .in('student_id', [...new Set(relevant.map((l) => l.student_id))])
    .gte('joined_at', from)
    .lte('joined_at', to)
  if (error) throw new Error(error.message)

  for (const l of relevant) {
    const provider = l.students!.meeting_provider!
    const conn = conns.find((c) => c.provider === provider)
    if (!conn) continue
    const a = lessonAttendance(
      l,
      (parts ?? []).filter((p) => p.student_id === l.student_id && p.provider === provider),
      {
        now: new Date(now),
        trackedSince: new Date(conn.connected_at),
        // Zoom avisa al momento; Meet sólo sabe hasta la última sincronización.
        dataUntil: provider === 'zoom' ? new Date(now) : new Date(conn.last_sync_at ?? 0),
      },
    )
    if (a) out.set(l.id, a)
  }
  return out
}

/** Sesiones de bono disponibles (no caducadas) por alumno. */
export async function loadPackageRemaining(ctx: AdminContext, studentIds: string[]) {
  const map = new Map<string, number>()
  if (studentIds.length === 0) return map
  const today = todayIso(ctx.timezone)
  const { data } = await ctx.supabase
    .from('student_package_balances')
    .select('student_id, sessions_remaining, expires_on')
    .in('student_id', studentIds)
    .is('voided_at', null)
  for (const p of data ?? []) {
    if (p.expires_on && p.expires_on < today) continue
    map.set(p.student_id as string, (map.get(p.student_id as string) ?? 0) + Math.max(0, p.sessions_remaining ?? 0))
  }
  return map
}

export async function loadActiveStudents(ctx: AdminContext) {
  const { data } = await ctx.supabase
    .from('students')
    .select('id, first_name, last_name, default_price_cents, default_duration_min, meeting_url, email, status, color, school_town')
    .eq('workspace_id', ctx.workspaceId)
    .neq('status', 'archived')
    .order('first_name')
  return data ?? []
}

export async function loadTemplates(ctx: AdminContext) {
  const { data } = await ctx.supabase
    .from('message_templates')
    .select('key, name, body')
    .eq('workspace_id', ctx.workspaceId)
    .order('name')
  return data ?? []
}

export type TeamMember = {
  user_id: string
  email: string
  display_name: string | null
  role: Role
  disabled_at: string | null
  is_me: boolean
}

/** Equipo de la academia (sólo cuenta maestra y gerencia; el resto, vacío). */
export async function loadTeam(ctx: AdminContext): Promise<TeamMember[]> {
  if (!ctx.seesAll) return []
  const { data, error } = await ctx.supabase.rpc('team_members', { p_workspace_id: ctx.workspaceId })
  if (error) throw new Error(error.message)
  return (data ?? []).map((m) => ({ ...m, role: m.role === 'admin' ? 'manager' : (m.role as Role) }))
}

/** Quién puede tener alumnos: gerente y profesores con acceso. */
export function teacherOptions(team: TeamMember[]): TeacherOption[] {
  return team
    .filter((m) => (m.role === 'manager' || m.role === 'teacher') && !m.disabled_at)
    .map((m) => ({ id: m.user_id, name: m.display_name || m.email }))
}

/** Mantiene materializadas las series recurrentes ~12 semanas por delante. */
export async function ensureSeriesHorizon(ctx: AdminContext, untilIso?: string) {
  const horizon = untilIso ?? addDays(todayIso(ctx.timezone), 84)
  await ctx.supabase.rpc('extend_all_series', { p_workspace_id: ctx.workspaceId, p_until: horizon })
}

export async function loadTimeOff(ctx: AdminContext, fromIso: string, toIso: string) {
  const { data } = await ctx.supabase
    .from('time_off')
    .select('id, starts_on, ends_on, reason')
    .eq('workspace_id', ctx.workspaceId)
    .lte('starts_on', toIso)
    .gte('ends_on', fromIso)
    .order('starts_on')
  return data ?? []
}

/** Datos comunes que necesitan los diálogos del cliente. */
export async function loadAdminData(ctx: AdminContext) {
  const [templates, students, team] = await Promise.all([loadTemplates(ctx), loadActiveStudents(ctx), loadTeam(ctx)])
  return {
    timezone: ctx.timezone,
    templates,
    students,
    role: ctx.role,
    userId: ctx.userId,
    teachers: teacherOptions(team),
    defaults: {
      priceCents: ctx.settings.default_price_cents,
      durationMin: ctx.settings.default_duration_min,
      meetingUrl: ctx.settings.default_meeting_url,
    },
  }
}

export type DunningInfo = { detalle: string; lastReminderAt: string | null }

/** Para el recobro: detalle de lo pendiente y último recordatorio de pago de cada alumno. */
/** Cargos abiertos de cada alumno, con su descripción (para resúmenes y recobro). */
export async function loadOpenCharges(ctx: AdminContext, studentIds: string[]): Promise<Map<string, OpenCharge[]>> {
  const out = new Map<string, OpenCharge[]>()
  if (studentIds.length === 0) return out
  const open = await ctx.supabase
    .from('charge_balances')
    .select('charge_id, student_id, open_cents, due_date')
    .eq('workspace_id', ctx.workspaceId)
    .in('student_id', studentIds)
    .is('voided_at', null)
    .gt('open_cents', 0)
  if (open.error) throw open.error
  const chargeIds = (open.data ?? []).map((c) => c.charge_id as string)
  const { data: desc, error } = chargeIds.length
    ? await ctx.supabase.from('charges').select('id, description').in('id', chargeIds)
    : { data: [] as { id: string; description: string }[], error: null }
  if (error) throw error
  const descBy = new Map((desc ?? []).map((c) => [c.id, c.description]))
  for (const c of open.data ?? []) {
    const list = out.get(c.student_id as string) ?? []
    list.push({ description: descBy.get(c.charge_id as string) ?? 'Pendiente', due_date: c.due_date ?? '', open_cents: c.open_cents ?? 0 })
    out.set(c.student_id as string, list)
  }
  return out
}

export async function loadDunning(ctx: AdminContext, studentIds: string[]): Promise<Map<string, DunningInfo>> {
  const out = new Map<string, DunningInfo>()
  if (studentIds.length === 0) return out
  const [open, logs] = await Promise.all([
    ctx.supabase
      .from('charge_balances')
      .select('charge_id, student_id, open_cents, due_date')
      .eq('workspace_id', ctx.workspaceId)
      .in('student_id', studentIds)
      .is('voided_at', null)
      .gt('open_cents', 0),
    ctx.supabase
      .from('message_logs')
      .select('student_id, created_at')
      .eq('workspace_id', ctx.workspaceId)
      .eq('template_key', 'payment_pending')
      .in('student_id', studentIds)
      .order('created_at', { ascending: false })
      .limit(1000),
  ])
  if (open.error) throw open.error
  if (logs.error) throw logs.error
  const chargeIds = (open.data ?? []).map((c) => c.charge_id as string)
  const { data: desc, error } = chargeIds.length
    ? await ctx.supabase.from('charges').select('id, description').in('id', chargeIds)
    : { data: [] as { id: string; description: string }[], error: null }
  if (error) throw error
  const descBy = new Map((desc ?? []).map((c) => [c.id, c.description]))
  const byStudent = new Map<string, OpenCharge[]>()
  for (const c of open.data ?? []) {
    const list = byStudent.get(c.student_id as string) ?? []
    list.push({ description: descBy.get(c.charge_id as string) ?? 'Pendiente', due_date: c.due_date ?? '', open_cents: c.open_cents ?? 0 })
    byStudent.set(c.student_id as string, list)
  }
  const last = new Map<string, string>()
  for (const l of logs.data ?? []) if (l.student_id && !last.has(l.student_id)) last.set(l.student_id, l.created_at)
  for (const id of studentIds) out.set(id, { detalle: debtDetail(byStudent.get(id) ?? []), lastReminderAt: last.get(id) ?? null })
  return out
}
