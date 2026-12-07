import Link from 'next/link'
import { CalendarDays, CalendarOff, CircleUser, KeyRound, LogOut, MessageCircle, SlidersHorizontal, Ticket, Users, Video, Wallet } from 'lucide-react'
import type { AdminContext } from '@/lib/admin/context'
import { todayIso } from '@/lib/admin/dates'
import { signOutAction } from '@/app/admin/actions/settings'
import { GeneralSettingsForm, PackagesEditor, TemplateEditor, TemplateVariablesHelp, TimeOffEditor } from '@/components/admin/settings-forms'
import { PanelSheet } from '@/components/admin/panel-sheet'
import { SettingsTabs, type SettingsTab } from '@/components/admin/settings-tabs'
import { Button } from '@/components/ui/button'
import { CashCollectorForm } from '@/components/admin/cash-collector'
import { VideoSettings } from '@/components/admin/video-settings'
import { CalendarSettings } from '@/components/admin/calendar-settings'
import { loadCalendarStatus } from '@/lib/integrations/calendar-sync'
import { MfaSettings } from '@/components/admin/mfa-settings'
import { loadMfaRequired } from '@/lib/admin/mfa'
import { loadVideoStatus } from '@/lib/integrations/service'
import { loadTeam } from '@/lib/admin/queries'
import { TeamSettings } from '@/components/admin/team-settings'
import { ROLE_LABEL } from '@/lib/admin/roles'
import { getI18n } from '@/lib/i18n/server'
import { LanguageSwitch } from '@/components/admin/language-switch'

export async function SettingsPanel({
  ctx,
  flash,
  section,
}: {
  ctx: AdminContext
  flash: { video?: string; msg?: string }
  /** Apartado que se abre (`?s=`): general, video, efectivo, vacaciones, bonos, plantillas, equipo o cuenta. */
  section?: string
}) {
  const [templates, packages, timeOff, video, factors, mfaRequired, team, calendar] = await Promise.all([
    ctx.supabase.from('message_templates').select('key, name, body').eq('workspace_id', ctx.workspaceId).order('name'),
    ctx.supabase.from('packages').select('id, name, sessions, price_cents, valid_days, active').eq('workspace_id', ctx.workspaceId).order('sessions'),
    ctx.supabase.from('time_off').select('id, starts_on, ends_on, reason').eq('workspace_id', ctx.workspaceId).gte('ends_on', todayIso(ctx.timezone)).order('starts_on'),
    ctx.seesAll ? loadVideoStatus(ctx) : Promise.resolve([]),
    ctx.supabase.auth.mfa.listFactors(),
    loadMfaRequired(ctx.supabase, ctx.userId),
    loadTeam(ctx),
    loadCalendarStatus(ctx),
  ])
  const factorId = factors.data?.totp[0]?.id ?? null
  const { t } = await getI18n()

  const tabs: SettingsTab[] = []
  if (ctx.seesAll) {
    tabs.push(
      { key: 'general', label: 'Preferencias', icon: <SlidersHorizontal aria-hidden />, content: <GeneralSettingsForm initial={ctx.settings} /> },
      {
        key: 'video',
        label: 'Videollamadas',
        icon: <Video aria-hidden />,
        content: <VideoSettings statuses={video} autoProvider={ctx.settings.auto_meeting_provider} timezone={ctx.timezone} flash={flash} />,
      },
      {
        key: 'efectivo',
        label: 'Efectivo',
        title: 'Efectivo que recoge otra persona',
        icon: <Wallet aria-hidden />,
        content: <CashCollectorForm name={ctx.settings.cash_collector_name} phone={ctx.settings.cash_collector_phone} />,
      },
      {
        key: 'vacaciones',
        label: 'Vacaciones',
        title: 'Vacaciones y días no laborables',
        icon: <CalendarOff aria-hidden />,
        content: <TimeOffEditor items={timeOff.data ?? []} />,
      },
      { key: 'bonos', label: 'Bonos', icon: <Ticket aria-hidden />, content: <PackagesEditor packages={packages.data ?? []} /> },
      {
        key: 'plantillas',
        label: 'Plantillas',
        title: 'Plantillas de WhatsApp',
        icon: <MessageCircle aria-hidden />,
        content: (
          <div className='space-y-3'>
            <TemplateVariablesHelp />
            <div className='grid gap-2 lg:grid-cols-2'>
              {(templates.data ?? []).map((tpl) => (
                <TemplateEditor key={tpl.key} template={tpl} />
              ))}
            </div>
          </div>
        ),
      },
      { key: 'equipo', label: 'Equipo', icon: <Users aria-hidden />, content: <TeamSettings members={team} me={ctx.role} /> },
    )
  }
  // Google Calendar: cada persona conecta el suyo (también los profesores).
  tabs.splice(ctx.seesAll ? 2 : 0, 0, {
    key: 'calendario',
    label: 'Google Calendar',
    icon: <CalendarDays aria-hidden />,
    content: <CalendarSettings status={calendar} timezone={ctx.timezone} flash={flash} />,
  })
  tabs.push({
    key: 'cuenta',
    label: 'Cuenta',
    icon: <CircleUser aria-hidden />,
    content: (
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
    ),
  })

  return (
    <PanelSheet size='xl' title='Ajustes' description={t('Zona horaria: {tz}', { tz: ctx.timezone })}>
      <SettingsTabs tabs={tabs} initial={section ?? (flash.video?.startsWith('calendario-') ? 'calendario' : flash.video ? 'video' : undefined)} />
    </PanelSheet>
  )
}
