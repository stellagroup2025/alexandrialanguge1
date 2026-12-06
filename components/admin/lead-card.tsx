'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Archive, ArchiveRestore, Check, Mail, MessageCircle, Phone, Trash2, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { deleteLeadAction, linkLeadToStudentAction, setLeadStatusAction } from '@/app/admin/actions/leads'
import { formatDateTime } from '@/lib/admin/dates'
import type { Tone } from '@/lib/admin/lesson-logic'
import { whatsappLink } from '@/lib/admin/whatsapp'
import type { Enums } from '@/lib/supabase/database.types'
import { useAdminData } from './admin-data'
import { usePanelLinks } from './panel-sheet'
import { StudentFormDialog } from './student-form-dialog'
import { StatusPill } from './ui'
import { useServerAction } from './use-server-action'
import { useI18n } from './i18n'

export type Lead = {
  id: string
  name: string
  email: string | null
  phone: string | null
  message: string | null
  status: Enums<'lead_status'>
  created_at: string
  student_id: string | null
}

const STATUS: Record<Lead['status'], { label: string; tone: Tone }> = {
  new: { label: 'Nuevo', tone: 'warning' },
  contacted: { label: 'Contactado', tone: 'info' },
  trial: { label: 'Clase de prueba', tone: 'info' },
  converted: { label: 'Ya es alumno', tone: 'success' },
  archived: { label: 'Archivado', tone: 'neutral' },
}

export function LeadCard({ lead, timezone }: { lead: Lead; timezone: string }) {
  const { t, lang } = useI18n()
  const data = useAdminData()
  const links = usePanelLinks()
  const { run, pending } = useServerAction()
  const [creating, setCreating] = useState(false)
  const st = STATUS[lead.status]
  const [first, ...rest] = lead.name.trim().split(/\s+/)

  const setStatus = (status: 'new' | 'contacted' | 'archived', msg: string) =>
    run(() => setLeadStatusAction({ id: lead.id, status }), { success: msg })

  async function remove() {
    if (!window.confirm(t('¿Borrar el contacto de {name}? Se eliminan su mensaje y sus datos. No se puede deshacer.', { name: lead.name }))) return
    await run(() => deleteLeadAction({ id: lead.id }), { success: 'Contacto borrado.' })
  }

  return (
    <article className='rounded-xl border bg-white p-3' aria-label={t('Contacto de {name}', { name: lead.name })}>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='min-w-0'>
          <p className='font-medium truncate'>{lead.name}</p>
          <p className='text-xs text-zinc-500'>{formatDateTime(lead.created_at, timezone, lang)}</p>
        </div>
        <StatusPill tone={st.tone}>{t(st.label)}</StatusPill>
      </div>

      {lead.message && <p className='mt-2 whitespace-pre-wrap break-words text-sm text-zinc-800'>{lead.message}</p>}

      <div className='mt-3 flex flex-wrap gap-2'>
        {lead.phone && (
          <Button asChild size='sm' variant='outline' className='h-9'>
            <a href={whatsappLink(lead.phone, `Hola ${first}, te escribo desde Alexandria Language por tu mensaje en la web.`)} target='_blank' rel='noreferrer'>
              <MessageCircle aria-hidden /> WhatsApp
            </a>
          </Button>
        )}
        {lead.email && (
          <Button asChild size='sm' variant='outline' className='h-9'>
            <a href={`mailto:${lead.email}`}>
              <Mail aria-hidden /> {lead.email}
            </a>
          </Button>
        )}
        {lead.phone && (
          <Button asChild size='sm' variant='outline' className='h-9'>
            <a href={`tel:${lead.phone}`}>
              <Phone aria-hidden /> {lead.phone}
            </a>
          </Button>
        )}
      </div>

      <div className='mt-2 flex flex-wrap gap-2 border-t pt-2'>
        {lead.status === 'new' && (
          <Button size='sm' variant='secondary' className='h-9' disabled={pending} onClick={() => setStatus('contacted', 'Marcado como contactado.')}>
            <Check aria-hidden /> {t('Marcar contactado')}
          </Button>
        )}
        {lead.student_id ? (
          <Button asChild size='sm' variant='secondary' className='h-9'>
            <Link href={links.student(lead.student_id)} scroll={false}>
              {t('Ver ficha del alumno')}
            </Link>
          </Button>
        ) : (
          lead.status !== 'archived' && (
            <Button size='sm' variant='secondary' className='h-9' disabled={pending} onClick={() => setCreating(true)}>
              <UserPlus aria-hidden /> {t('Dar de alta como alumno')}
            </Button>
          )
        )}
        {lead.status === 'archived' ? (
          <Button size='sm' variant='ghost' className='h-9' disabled={pending} onClick={() => setStatus('contacted', 'Contacto recuperado.')}>
            <ArchiveRestore aria-hidden /> {t('Recuperar')}
          </Button>
        ) : (
          <Button size='sm' variant='ghost' className='h-9' disabled={pending} onClick={() => setStatus('archived', 'Contacto archivado.')}>
            <Archive aria-hidden /> {t('Archivar')}
          </Button>
        )}
        <Button size='sm' variant='ghost' className='h-9 text-red-700 hover:text-red-800' disabled={pending} onClick={remove}>
          <Trash2 aria-hidden /> {t('Borrar')}
        </Button>
      </div>

      {creating && (
        <StudentFormDialog
          open
          onOpenChange={setCreating}
          timezone={timezone}
          defaults={data.defaults}
          initial={{
            first_name: first ?? '',
            last_name: rest.join(' '),
            phone: lead.phone,
            email: lead.email,
            level: null,
            goals: null,
            default_price_cents: data.defaults.priceCents,
            default_duration_min: data.defaults.durationMin,
            billing_mode: 'per_lesson',
            monthly_fee_cents: null,
            preferred_payment_method: 'bizum',
            meeting_url: null,
            private_notes: null,
            payer_name: null,
            payer_phone: null,
          }}
          onCreated={async (studentId) => {
            await run(() => linkLeadToStudentAction({ id: lead.id, studentId }), { refresh: false })
          }}
        />
      )}
    </article>
  )
}
