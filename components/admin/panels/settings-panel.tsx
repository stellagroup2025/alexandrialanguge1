import Link from 'next/link'
import { KeyRound, LogOut } from 'lucide-react'
import type { AdminContext } from '@/lib/admin/context'
import { todayIso } from '@/lib/admin/dates'
import { signOutAction } from '@/app/admin/actions/settings'
import { GeneralSettingsForm, PackagesEditor, TemplateEditor, TemplateVariablesHelp, TimeOffEditor } from '@/components/admin/settings-forms'
import { PanelSheet } from '@/components/admin/panel-sheet'
import { Section } from '@/components/admin/ui'
import { Button } from '@/components/ui/button'
import { CashCollectorForm } from '@/components/admin/cash-collector'
import { VideoSettings } from '@/components/admin/video-settings'
import { MfaSettings } from '@/components/admin/mfa-settings'
import { loadMfaRequired } from '@/lib/admin/mfa'
import { loadVideoStatus } from '@/lib/integrations/service'
import { loadTeam } from '@/lib/admin/queries'
import { TeamSettings } from '@/components/admin/team-settings'
import { ROLE_LABEL } from '@/lib/admin/roles'
import { getI18n } from '@/lib/i18n/server'
import { LanguageSwitch } from '@/components/admin/language-switch'

export async function SettingsPanel({ ctx, flash }: { ctx: AdminContext; flash: { video?: string; msg?: string } }) {
  const [templates, packages, timeOff, video, factors, mfaRequired, team] = await Promise.all([
    ctx.supabase.from('message_templates').select('key, name, body').eq('workspace_id', ctx.workspaceId).order('name'),
    ctx.supabase.from('packages').select('id, name, sessions, price_cents, valid_days, active').eq('workspace_id', ctx.workspaceId).order('sessions'),
    ctx.supabase.from('time_off').select('id, starts_on, ends_on, reason').eq('workspace_id', ctx.workspaceId).gte('ends_on', todayIso(ctx.timezone)).order('starts_on'),
    ctx.seesAll ? loadVideoStatus(ctx) : Promise.resolve([]),
    ctx.supabase.auth.mfa.listFactors(),
    loadMfaRequired(ctx.supabase, ctx.userId),
    loadTeam(ctx),
  ])
  const factorId = factors.data?.totp[0]?.id ?? null
  const { t } = await getI18n()

  return (
    <PanelSheet title='Ajustes' description={t('Zona horaria: {tz}', { tz: ctx.timezone })}>
      {ctx.seesAll && (
        <>
        <Section title='Preferencias' className='mt-0'>
          <GeneralSettingsForm initial={ctx.settings} />
        </Section>
        <Section title='Videollamadas' className='mt-2'>
          <VideoSettings
            statuses={video}
            autoProvider={ctx.settings.auto_meeting_provider}
            timezone={ctx.timezone}
            flash={flash}
          />
        </Section>
        <Section title='Efectivo que recoge otra persona' className='mt-2'>
          <CashCollectorForm name={ctx.settings.cash_collector_name} phone={ctx.settings.cash_collector_phone} />
        </Section>
        <Section title='Vacaciones y días no laborables' className='mt-2'>
          <TimeOffEditor items={timeOff.data ?? []} />
        </Section>
        <Section title='Bonos' className='mt-2'>
          <PackagesEditor packages={packages.data ?? []} />
        </Section>
        <Section title='Plantillas de WhatsApp' className='mt-2'>
          <div className='space-y-2'>
            <TemplateVariablesHelp />
            {(templates.data ?? []).map((tpl) => (
              <TemplateEditor key={tpl.key} template={tpl} />
            ))}
          </div>
        </Section>
        <Section title='Equipo' className='mt-2'>
          <TeamSettings members={team} me={ctx.role} />
        </Section>
        </>
      )}
      <Section title='Cuenta' className={ctx.seesAll ? 'mt-2' : 'mt-0'}>
        <div className='rounded-xl border bg-white p-4 space-y-3 text-sm'>
          <p>
            {t('Sesión iniciada como')} <span className='font-medium'>{ctx.email}</span> · {t(ROLE_LABEL[ctx.role])}
          </p>
          <div className='flex flex-wrap items-center gap-2'>
            <span>{t('Idioma del panel')}</span>
            <LanguageSwitch />
          </div>
          <MfaSettings factorId={factorId} required={mfaRequired} />
          <div className='flex flex-wrap gap-2'>
            <Button asChild variant='outline' className='h-10 rounded-full'>
              <Link href='/admin/restablecer'>
                <KeyRound aria-hidden /> {t('Cambiar contraseña')}
              </Link>
            </Button>
            <form action={signOutAction}>
              <Button type='submit' variant='outline' className='h-10 rounded-full'>
                <LogOut aria-hidden /> {t('Cerrar sesión')}
              </Button>
            </form>
          </div>
        </div>
      </Section>
    </PanelSheet>
  )
}
