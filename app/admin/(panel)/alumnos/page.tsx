import type { Metadata } from 'next'
import Link from 'next/link'
import { ChevronRight, Search } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/context'
import { BILLING_MODE_LABEL, STUDENT_STATUS_LABEL, studentName, type StudentStatus } from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { formatDateTime } from '@/lib/admin/dates'
import { NewStudentButton } from '@/components/admin/new-student-button'
import { EmptyState, PageHeader, StatusPill } from '@/components/admin/ui'
import { cn } from '@/lib/utils'

export const metadata: Metadata = { title: 'Alumnos' }

const FILTERS: { key: string; label: string; statuses: StudentStatus[] }[] = [
  { key: 'activos', label: 'Activos', statuses: ['active'] },
  { key: 'pausa', label: 'En pausa', statuses: ['paused'] },
  { key: 'archivados', label: 'Archivados', statuses: ['archived'] },
  { key: 'deben', label: 'Con deuda', statuses: ['active', 'paused', 'archived'] },
]

export default async function StudentsPage({ searchParams }: { searchParams: Promise<{ q?: string; f?: string }> }) {
  const ctx = await requireAdmin()
  const sp = await searchParams
  const filter = FILTERS.find((f) => f.key === sp.f) ?? FILTERS[0]
  const q = (sp.q ?? '').trim().slice(0, 80)

  let query = ctx.supabase
    .from('students')
    .select('id, first_name, last_name, phone, level, billing_mode, status')
    .eq('workspace_id', ctx.workspaceId)
    .in('status', filter.statuses)
    .order('first_name')
  if (q) {
    const safe = q.replace(/[%,()*]/g, ' ')
    query = query.or(`first_name.ilike.%${safe}%,last_name.ilike.%${safe}%,phone.ilike.%${safe.replace(/\s/g, '')}%`)
  }
  const { data: students } = await query
  const ids = (students ?? []).map((s) => s.id)

  const [balances, nextLessons] = await Promise.all([
    ids.length
      ? ctx.supabase.from('student_balances').select('student_id, balance_cents, overdue_cents').in('student_id', ids)
      : Promise.resolve({ data: [] as { student_id: string; balance_cents: number; overdue_cents: number }[] }),
    ids.length
      ? ctx.supabase
          .from('lessons')
          .select('student_id, starts_at')
          .in('student_id', ids)
          .eq('status', 'scheduled')
          .gte('starts_at', new Date().toISOString())
          .order('starts_at')
          .limit(500)
      : Promise.resolve({ data: [] as { student_id: string; starts_at: string }[] }),
  ])
  const bal = new Map((balances.data ?? []).map((b) => [b.student_id as string, b]))
  const nextBy = new Map<string, string>()
  for (const l of nextLessons.data ?? []) if (!nextBy.has(l.student_id)) nextBy.set(l.student_id, l.starts_at)

  const list = (students ?? []).filter((s) => filter.key !== 'deben' || (bal.get(s.id)?.balance_cents ?? 0) > 0)

  return (
    <>
      <PageHeader
        title='Alumnos'
        subtitle={`${list.length} ${filter.label.toLowerCase()}`}
        actions={
          <NewStudentButton
            timezone={ctx.timezone}
            defaults={{ priceCents: ctx.settings.default_price_cents, durationMin: ctx.settings.default_duration_min }}
          />
        }
      />

      <form className='relative mb-3' role='search'>
        <Search className='absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground' aria-hidden />
        <input
          name='q'
          defaultValue={q}
          placeholder='Buscar por nombre o teléfono'
          aria-label='Buscar alumnos'
          className='h-11 w-full rounded-full border border-input bg-white pl-9 pr-4 text-sm'
        />
        <input type='hidden' name='f' value={filter.key} />
      </form>

      <nav aria-label='Filtro' className='mb-4 flex gap-1 overflow-x-auto'>
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/admin/alumnos?f=${f.key}${q ? `&q=${encodeURIComponent(q)}` : ''}`}
            aria-current={filter.key === f.key ? 'page' : undefined}
            className={cn(
              'rounded-full border px-3 py-1.5 text-sm whitespace-nowrap',
              filter.key === f.key ? 'bg-primary text-primary-foreground border-primary' : 'bg-white hover:bg-accent',
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {list.length === 0 ? (
        <EmptyState>{q ? 'Ningún alumno coincide con la búsqueda.' : 'Todavía no hay alumnos en esta lista.'}</EmptyState>
      ) : (
        <ul className='divide-y rounded-xl border bg-white'>
          {list.map((s) => {
            const b = bal.get(s.id)
            const next = nextBy.get(s.id)
            return (
              <li key={s.id}>
                <Link href={`/admin/alumnos/${s.id}`} className='flex items-center gap-3 px-4 py-3 hover:bg-accent/50 min-h-[64px]'>
                  <div className='h-10 w-10 shrink-0 rounded-full bg-secondary flex items-center justify-center font-semibold text-sm'>
                    {s.first_name.slice(0, 1)}
                    {s.last_name.slice(0, 1)}
                  </div>
                  <div className='min-w-0 flex-1'>
                    <p className='font-medium truncate'>
                      {studentName(s)} {s.level && <span className='text-xs text-muted-foreground'>· {s.level}</span>}
                    </p>
                    <p className='text-xs text-muted-foreground truncate'>
                      {BILLING_MODE_LABEL[s.billing_mode]}
                      {next ? ` · Próxima: ${formatDateTime(next, ctx.timezone)}` : ''}
                    </p>
                  </div>
                  <div className='flex flex-col items-end gap-1'>
                    {s.status !== 'active' && <StatusPill tone='neutral'>{STUDENT_STATUS_LABEL[s.status]}</StatusPill>}
                    {(b?.balance_cents ?? 0) > 0 && (
                      <StatusPill tone={(b?.overdue_cents ?? 0) > 0 ? 'danger' : 'warning'}>Debe {formatCents(b!.balance_cents)}</StatusPill>
                    )}
                    {(b?.balance_cents ?? 0) < 0 && <StatusPill tone='success'>A favor {formatCents(-(b?.balance_cents ?? 0))}</StatusPill>}
                  </div>
                  <ChevronRight className='h-4 w-4 text-muted-foreground' aria-hidden />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
