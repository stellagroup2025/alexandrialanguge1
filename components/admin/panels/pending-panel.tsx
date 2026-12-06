import type { AdminContext } from '@/lib/admin/context'
import { addDays, dayRangeUtc, todayIso } from '@/lib/admin/dates'
import { loadLessons } from '@/lib/admin/queries'
import { LessonCard } from '@/components/admin/lesson-card'
import { PanelSheet } from '@/components/admin/panel-sheet'
import { EmptyState } from '@/components/admin/ui'
import { getI18n } from '@/lib/i18n/server'

/** Clases pasadas que siguen sin finalizar (últimos 60 días), para cerrarlas de una vez. */
export async function PendingPanel({ ctx }: { ctx: AdminContext }) {
  const { t } = await getI18n()
  const today = todayIso(ctx.timezone)
  const nowIso = new Date().toISOString()
  const lessons = (await loadLessons(ctx, dayRangeUtc(addDays(today, -60), ctx.timezone).from, nowIso)).filter(
    (l) => l.status === 'scheduled' && l.ends_at < nowIso,
  )
  return (
    <PanelSheet title='Clases sin finalizar' description='Últimos 60 días. Finaliza cada una indicando cómo se cobra.'>
      {lessons.length === 0 ? (
        <EmptyState>{t('Todo al día: no quedan clases sin finalizar.')}</EmptyState>
      ) : (
        <div className='space-y-2'>
          {lessons.map((l) => (
            <LessonCard key={l.id} lesson={l} />
          ))}
        </div>
      )}
    </PanelSheet>
  )
}
