import type { Metadata } from 'next'
import Link from 'next/link'
import { KeyRound, LogOut } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/context'
import { todayIso } from '@/lib/admin/dates'
import { signOutAction } from '@/app/admin/actions/settings'
import {
  GeneralSettingsForm,
  PackagesEditor,
  TemplateEditor,
  TemplateVariablesHelp,
  TimeOffEditor,
} from '@/components/admin/settings-forms'
import { PageHeader, Section } from '@/components/admin/ui'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = { title: 'Ajustes' }

export default async function SettingsPage() {
  const ctx = await requireAdmin()
  const [templates, packages, timeOff] = await Promise.all([
    ctx.supabase.from('message_templates').select('key, name, body').eq('workspace_id', ctx.workspaceId).order('name'),
    ctx.supabase.from('packages').select('id, name, sessions, price_cents, valid_days, active').eq('workspace_id', ctx.workspaceId).order('sessions'),
    ctx.supabase
      .from('time_off')
      .select('id, starts_on, ends_on, reason')
      .eq('workspace_id', ctx.workspaceId)
      .gte('ends_on', todayIso(ctx.timezone))
      .order('starts_on'),
  ])

  return (
    <>
      <PageHeader title='Ajustes' subtitle={`Zona horaria: ${ctx.timezone}`} />

      <Section title='Preferencias' className='mt-0'>
        <GeneralSettingsForm initial={ctx.settings} />
      </Section>

      <Section title='Vacaciones y días no laborables'>
        <TimeOffEditor items={timeOff.data ?? []} />
      </Section>

      <Section title='Bonos'>
        <PackagesEditor packages={packages.data ?? []} />
      </Section>

      <Section title='Plantillas de WhatsApp'>
        <div className='space-y-2'>
          <TemplateVariablesHelp />
          {(templates.data ?? []).map((t) => (
            <TemplateEditor key={t.key} template={t} />
          ))}
        </div>
      </Section>

      <Section title='Cuenta'>
        <div className='rounded-xl border bg-white p-4 space-y-3 text-sm'>
          <p>
            Sesión iniciada como <span className='font-medium'>{ctx.email}</span>
          </p>
          <div className='flex flex-wrap gap-2'>
            <Button asChild variant='outline' className='h-10 rounded-full'>
              <Link href='/admin/restablecer'>
                <KeyRound aria-hidden /> Cambiar contraseña
              </Link>
            </Button>
            <form action={signOutAction}>
              <Button type='submit' variant='outline' className='h-10 rounded-full'>
                <LogOut aria-hidden /> Cerrar sesión
              </Button>
            </form>
          </div>
        </div>
      </Section>
    </>
  )
}
