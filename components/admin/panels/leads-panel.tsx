import Link from 'next/link'
import type { AdminContext } from '@/lib/admin/context'
import { panelHref } from '@/lib/admin/panel-href'
import { PanelSheet } from '@/components/admin/panel-sheet'
import { LeadCard } from '@/components/admin/lead-card'
import { EmptyState } from '@/components/admin/ui'
import { getI18n } from '@/lib/i18n/server'

/** Mensajes del formulario de contacto de la web. Archivados aparte (?p=archivados). */
export async function LeadsPanel({ ctx, sp }: { ctx: AdminContext; sp: Record<string, string | undefined> }) {
  const { t } = await getI18n()
  const archived = sp.p === 'archivados'
  let q = ctx.supabase
    .from('leads')
    .select('id, name, email, phone, message, status, created_at, student_id')
    .eq('workspace_id', ctx.workspaceId)
    .order('created_at', { ascending: false })
    .limit(200)
  q = archived ? q.eq('status', 'archived') : q.neq('status', 'archived')
  const { data, error } = await q
  if (error) throw error
  const leads = data ?? []

  return (
    <PanelSheet
      title={archived ? 'Contactos archivados' : 'Contactos de la web'}
      description='Mensajes del formulario de contacto. Responde por WhatsApp, email o teléfono y márcalos como contactados.'
    >
      <div className='mb-3 text-sm'>
        <Link href={panelHref(sp, 'contactos', archived ? {} : { p: 'archivados' })} scroll={false} className='text-sky-700 underline underline-offset-2'>
          {archived ? t('Ver los contactos activos') : t('Ver archivados')}
        </Link>
      </div>
      {leads.length === 0 ? (
        <EmptyState>{archived ? t('No hay contactos archivados.') : t('Aún no ha llegado ningún mensaje desde la web.')}</EmptyState>
      ) : (
        <ul className='space-y-2'>
          {leads.map((l) => (
            <li key={l.id}>
              <LeadCard lead={l} timezone={ctx.timezone} />
            </li>
          ))}
        </ul>
      )}
    </PanelSheet>
  )
}
