'use client'

import { useState } from 'react'
import { Loader2, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  addTimeOffAction,
  deleteTimeOffAction,
  savePackageAction,
  saveSettingsAction,
  saveTemplateAction,
} from '@/app/admin/actions/settings'
import { formatCents } from '@/lib/admin/money'
import { formatDateNumeric } from '@/lib/admin/dates'
import { TEMPLATE_VARIABLES } from '@/lib/admin/whatsapp'
import { Field, MoneyInput } from './ui'
import { useServerAction } from './use-server-action'
import { useI18n } from './i18n'

export function GeneralSettingsForm({
  initial,
}: {
  initial: {
    teacher_name: string
    business_name: string
    default_price_cents: number
    default_duration_min: number
    default_country_code: string
    default_meeting_url: string | null
    low_package_threshold: number
  }
}) {
  const { run, pending } = useServerAction()
  const { t } = useI18n()
  const [v, setV] = useState(initial)
  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => setV((p) => ({ ...p, [k]: val }))

  return (
    <form
      className='space-y-3 rounded-xl border bg-white p-4'
      onSubmit={async (e) => {
        e.preventDefault()
        await run(
          () =>
            saveSettingsAction({
              teacherName: v.teacher_name,
              businessName: v.business_name,
              defaultPriceCents: v.default_price_cents,
              defaultDurationMin: v.default_duration_min,
              defaultCountryCode: v.default_country_code,
              defaultMeetingUrl: v.default_meeting_url,
              lowPackageThreshold: v.low_package_threshold,
            }),
          { success: 'Ajustes guardados.' },
        )
      }}
    >
      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Tu nombre' htmlFor='set-teacher'>
          <Input id='set-teacher' value={v.teacher_name} onChange={(e) => set('teacher_name', e.target.value)} className='h-11' />
        </Field>
        <Field label='Nombre de la academia' htmlFor='set-business'>
          <Input id='set-business' value={v.business_name} onChange={(e) => set('business_name', e.target.value)} className='h-11' />
        </Field>
        <Field label='Tarifa habitual' htmlFor='set-price'>
          <MoneyInput id='set-price' valueCents={v.default_price_cents} onChange={(c) => set('default_price_cents', c ?? 0)} />
        </Field>
        <Field label='Duración habitual (min)' htmlFor='set-duration'>
          <Input id='set-duration' type='number' min={5} max={600} step={5} value={v.default_duration_min} onChange={(e) => set('default_duration_min', Number(e.target.value))} className='h-11' />
        </Field>
        <Field label='Prefijo telefónico por defecto' htmlFor='set-cc' hint='34 = España'>
          <Input id='set-cc' inputMode='numeric' value={v.default_country_code} onChange={(e) => set('default_country_code', e.target.value.replace(/\D/g, ''))} className='h-11' />
        </Field>
        <Field label='Avisar cuando queden (sesiones de bono)' htmlFor='set-low'>
          <Input id='set-low' type='number' min={0} max={50} value={v.low_package_threshold} onChange={(e) => set('low_package_threshold', Number(e.target.value))} className='h-11' />
        </Field>
      </div>
      <Field label='Enlace de videollamada habitual' htmlFor='set-url' hint='Se usa si el alumno no tiene uno propio.'>
        <Input id='set-url' type='url' placeholder='https://' value={v.default_meeting_url ?? ''} onChange={(e) => set('default_meeting_url', e.target.value || null)} className='h-11' />
      </Field>
      <Button type='submit' className='h-11 rounded-full' disabled={pending}>
        {pending && <Loader2 className='animate-spin' />} {t('Guardar')}
      </Button>
    </form>
  )
}

export function TemplateEditor({ template }: { template: { key: string; name: string; body: string } }) {
  const { run, pending } = useServerAction()
  const { t } = useI18n()
  const [body, setBody] = useState(template.body)
  const dirty = body !== template.body
  return (
    <div className='rounded-xl border bg-white p-3 space-y-2'>
      <label htmlFor={`tpl-${template.key}`} className='text-sm font-medium'>
        {template.name}
      </label>
      <Textarea id={`tpl-${template.key}`} rows={3} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} />
      {dirty && (
        <Button
          size='sm'
          className='rounded-full'
          disabled={pending}
          onClick={() => run(() => saveTemplateAction({ key: template.key, name: template.name, body }), { success: 'Plantilla guardada.' })}
        >
          {pending && <Loader2 className='animate-spin' />} {t('Guardar')}
        </Button>
      )}
    </div>
  )
}

export function TemplateVariablesHelp() {
  const { t } = useI18n()
  return (
    <p className='text-xs text-muted-foreground'>
      {t('Variables disponibles:')}{' '}
      {TEMPLATE_VARIABLES.map((v) => (
        <code key={v.key} className='mr-1 rounded bg-muted px-1'>
          {`{${v.key}}`}
        </code>
      ))}
    </p>
  )
}

export function PackagesEditor({
  packages,
}: {
  packages: { id: string; name: string; sessions: number; price_cents: number; valid_days: number | null; active: boolean }[]
}) {
  const { run, pending } = useServerAction()
  const { t } = useI18n()
  const [name, setName] = useState('')
  const [sessions, setSessions] = useState(10)
  const [price, setPrice] = useState<number | null>(null)
  const [validDays, setValidDays] = useState<number | ''>('')

  return (
    <div className='space-y-3'>
      {packages.length > 0 && (
        <ul className='divide-y rounded-xl border bg-white text-sm'>
          {packages.map((p) => (
            <li key={p.id} className='flex items-center justify-between gap-2 px-4 py-2.5'>
              <span className={p.active ? '' : 'opacity-50'}>
                {p.name} · {t('{n} clases', { n: p.sessions })} · {formatCents(p.price_cents)}
                {p.valid_days ? ` · ${t('{n} días', { n: p.valid_days })}` : ''}
              </span>
              <Button
                size='sm'
                variant='ghost'
                className='h-8 text-xs'
                disabled={pending}
                onClick={() =>
                  run(
                    () =>
                      savePackageAction({
                        id: p.id,
                        name: p.name,
                        sessions: p.sessions,
                        priceCents: p.price_cents,
                        validDays: p.valid_days,
                        active: !p.active,
                      }),
                    { success: p.active ? 'Bono desactivado.' : 'Bono activado.' },
                  )
                }
              >
                {p.active ? t('Desactivar') : t('Activar')}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className='grid grid-cols-2 sm:grid-cols-5 gap-2 items-end rounded-xl border bg-white p-3'
        onSubmit={async (e) => {
          e.preventDefault()
          if (price === null) return
          const r = await run(
            () => savePackageAction({ name, sessions, priceCents: price, validDays: validDays === '' ? null : validDays, active: true }),
            { success: 'Bono creado.' },
          )
          if (r?.ok) {
            setName('')
            setPrice(null)
          }
        }}
      >
        <Field label='Nombre' htmlFor='pkg-name'>
          <Input id='pkg-name' value={name} onChange={(e) => setName(e.target.value)} className='h-11' placeholder={t('Bono 10 clases')} />
        </Field>
        <Field label='Clases' htmlFor='pkg-sessions'>
          <Input id='pkg-sessions' type='number' min={1} max={200} value={sessions} onChange={(e) => setSessions(Number(e.target.value))} className='h-11' />
        </Field>
        <Field label='Precio' htmlFor='pkg-price'>
          <MoneyInput id='pkg-price' valueCents={price} onChange={setPrice} />
        </Field>
        <Field label='Validez (días)' htmlFor='pkg-valid'>
          <Input id='pkg-valid' type='number' min={1} max={1000} value={validDays} onChange={(e) => setValidDays(e.target.value ? Number(e.target.value) : '')} className='h-11' placeholder={t('Sin límite')} />
        </Field>
        <Button type='submit' className='h-11 rounded-full col-span-2 sm:col-span-1' disabled={pending || !name || price === null}>
          {t('Añadir')}
        </Button>
      </form>
    </div>
  )
}

export function TimeOffEditor({ items }: { items: { id: string; starts_on: string; ends_on: string; reason: string }[] }) {
  const { run, pending } = useServerAction()
  const { t, lang } = useI18n()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [reason, setReason] = useState(() => t('Vacaciones'))
  const [cancel, setCancel] = useState(true)

  return (
    <div className='space-y-3'>
      {items.length > 0 && (
        <ul className='divide-y rounded-xl border bg-white text-sm'>
          {items.map((item) => (
            <li key={item.id} className='flex items-center justify-between gap-2 px-4 py-2'>
              <span>
                {formatDateNumeric(item.starts_on, lang)}
                {item.ends_on !== item.starts_on && ` – ${formatDateNumeric(item.ends_on, lang)}`} · {item.reason}
              </span>
              <Button
                size='icon'
                variant='ghost'
                className='h-8 w-8'
                aria-label={t('Eliminar')}
                disabled={pending}
                onClick={() => run(() => deleteTimeOffAction({ id: item.id }), { success: 'Eliminado. Las clases canceladas no se restauran solas.' })}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form
        className='space-y-3 rounded-xl border bg-white p-3'
        onSubmit={async (e) => {
          e.preventDefault()
          const r = await run(() => addTimeOffAction({ startsOn: from, endsOn: to || from, reason, cancelLessons: cancel }), {
            success: (res) =>
              res.ok
                ? 'cancelled' in res && res.cancelled
                  ? `${t('Guardado.')} ${t('{n} clase(s) canceladas.', { n: res.cancelled })}`
                  : 'Guardado.'
                : null,
          })
          if (r?.ok) {
            setFrom('')
            setTo('')
          }
        }}
      >
        <div className='grid grid-cols-2 sm:grid-cols-3 gap-2'>
          <Field label='Desde' htmlFor='to-from'>
            <Input id='to-from' type='date' value={from} onChange={(e) => setFrom(e.target.value)} className='h-11' required />
          </Field>
          <Field label='Hasta' htmlFor='to-to'>
            <Input id='to-to' type='date' value={to} min={from} onChange={(e) => setTo(e.target.value)} className='h-11' />
          </Field>
          <Field label='Motivo' htmlFor='to-reason'>
            <Input id='to-reason' value={reason} onChange={(e) => setReason(e.target.value)} className='h-11' maxLength={120} />
          </Field>
        </div>
        <label className='flex items-center gap-2 text-sm'>
          <input type='checkbox' checked={cancel} onChange={(e) => setCancel(e.target.checked)} /> {t('Cancelar las clases programadas en esas fechas')}
        </label>
        <Button type='submit' className='h-11 rounded-full' disabled={pending || !from}>
          {t('Añadir días no laborables')}
        </Button>
      </form>
    </div>
  )
}
