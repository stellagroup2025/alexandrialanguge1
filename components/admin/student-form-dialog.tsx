'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { saveStudentAction } from '@/app/admin/actions/students'
import { BILLING_MODE_LABEL, LEVELS, PAYMENT_METHOD_LABEL, RECEIVED_METHODS, type BillingMode } from '@/lib/admin/labels'
import { isoWeekday, todayIso } from '@/lib/admin/dates'
import { Field, MoneyInput, NativeSelect, Sheet } from './ui'
import { WeekdayPicker } from './lesson-form-dialog'
import { useServerAction } from './use-server-action'

export type StudentFormValues = {
  id?: string
  first_name: string
  last_name: string
  phone: string | null
  email: string | null
  level: string | null
  goals: string | null
  default_price_cents: number
  default_duration_min: number
  billing_mode: BillingMode
  monthly_fee_cents: number | null
  preferred_payment_method: string | null
  meeting_url: string | null
  private_notes: string | null
  payer_name: string | null
  payer_phone: string | null
}

export function StudentFormDialog({
  open,
  onOpenChange,
  initial,
  timezone,
  defaults,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial?: StudentFormValues
  timezone: string
  defaults: { priceCents: number; durationMin: number }
}) {
  const router = useRouter()
  const { run, pending } = useServerAction()
  const isEdit = !!initial?.id
  const [v, setV] = useState<StudentFormValues>(() => blank(defaults))
  const [withSchedule, setWithSchedule] = useState(false)
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [time, setTime] = useState('17:00')
  const [freq, setFreq] = useState<'weekly' | 'biweekly'>('weekly')
  const [startsOn, setStartsOn] = useState(todayIso(timezone))
  const [showMore, setShowMore] = useState(false)

  useEffect(() => {
    if (open) {
      setV(initial ?? blank(defaults))
      setWithSchedule(false)
      const t = todayIso(timezone)
      setStartsOn(t)
      setWeekdays([isoWeekday(t)])
      setShowMore(!!initial?.payer_name || !!initial?.goals)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const set = <K extends keyof StudentFormValues>(k: K, val: StudentFormValues[K]) => setV((p) => ({ ...p, [k]: val }))

  async function submit() {
    const r = await run(
      () =>
        saveStudentAction({
          id: v.id ?? null,
          firstName: v.first_name,
          lastName: v.last_name,
          phone: v.phone,
          email: v.email,
          level: (v.level || null) as never,
          goals: v.goals,
          defaultPriceCents: v.default_price_cents,
          defaultDurationMin: v.default_duration_min,
          billingMode: v.billing_mode,
          monthlyFeeCents: v.monthly_fee_cents,
          preferredPaymentMethod: (v.preferred_payment_method || null) as never,
          meetingUrl: v.meeting_url,
          privateNotes: v.private_notes,
          payerName: v.payer_name,
          payerPhone: v.payer_phone,
          schedule:
            !isEdit && withSchedule
              ? { freq, intervalWeeks: freq === 'biweekly' ? 2 : 1, weekdays, time, startsOn, lessonType: 'Individual' }
              : null,
        }),
      {
        success: (res) =>
          res.ok
            ? isEdit
              ? 'Alumno actualizado.'
              : `Alumno creado${res.created ? ` con ${res.created} clases programadas` : ''}.${
                  res.overlaps?.length ? ` Atención: ${res.overlaps.length} clases se solapan.` : ''
                }`
            : null,
      },
    )
    if (r?.ok) {
      onOpenChange(false)
      if (!isEdit && 'id' in r) router.push(`/admin/alumnos/${r.id}`)
    }
  }

  return (
    <Sheet open={open} onOpenChange={(o) => !pending && onOpenChange(o)} title={isEdit ? 'Editar alumno' : 'Nuevo alumno'} wide>
      <div className='space-y-4'>
        <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
          <Field label='Nombre *' htmlFor='st-first'>
            <Input id='st-first' value={v.first_name} onChange={(e) => set('first_name', e.target.value)} className='h-11' autoFocus maxLength={80} />
          </Field>
          <Field label='Apellidos' htmlFor='st-last'>
            <Input id='st-last' value={v.last_name} onChange={(e) => set('last_name', e.target.value)} className='h-11' maxLength={120} />
          </Field>
          <Field label='Teléfono (WhatsApp)' htmlFor='st-phone' hint='Con prefijo si no es de España: +44…'>
            <Input id='st-phone' type='tel' inputMode='tel' value={v.phone ?? ''} onChange={(e) => set('phone', e.target.value || null)} className='h-11' placeholder='600 000 000' />
          </Field>
          <Field label='Email (opcional)' htmlFor='st-email'>
            <Input id='st-email' type='email' value={v.email ?? ''} onChange={(e) => set('email', e.target.value || null)} className='h-11' />
          </Field>
        </div>

        <div className='grid grid-cols-2 sm:grid-cols-4 gap-3'>
          <Field label='Nivel' htmlFor='st-level'>
            <NativeSelect id='st-level' value={v.level ?? ''} onChange={(e) => set('level', e.target.value || null)}>
              <option value=''>—</option>
              {LEVELS.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </NativeSelect>
          </Field>
          <Field label='Duración (min)' htmlFor='st-dur'>
            <Input id='st-dur' type='number' min={5} max={600} step={5} value={v.default_duration_min} onChange={(e) => set('default_duration_min', Number(e.target.value))} className='h-11 tabular' />
          </Field>
          <Field label='Tarifa por clase' htmlFor='st-price'>
            <MoneyInput id='st-price' valueCents={v.default_price_cents} onChange={(c) => set('default_price_cents', c ?? 0)} />
          </Field>
          <Field label='Paga por' htmlFor='st-method'>
            <NativeSelect id='st-method' value={v.preferred_payment_method ?? ''} onChange={(e) => set('preferred_payment_method', e.target.value || null)}>
              <option value=''>—</option>
              {RECEIVED_METHODS.map((m) => (
                <option key={m} value={m}>
                  {PAYMENT_METHOD_LABEL[m]}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>

        <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
          <Field label='Modalidad de pago' htmlFor='st-billing'>
            <NativeSelect id='st-billing' value={v.billing_mode} onChange={(e) => set('billing_mode', e.target.value as BillingMode)}>
              {Object.entries(BILLING_MODE_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {v.billing_mode === 'monthly_fixed' ? (
            <Field label='Mensualidad' htmlFor='st-monthly'>
              <MoneyInput id='st-monthly' valueCents={v.monthly_fee_cents} onChange={(c) => set('monthly_fee_cents', c)} />
            </Field>
          ) : (
            <Field label='Enlace de videollamada' htmlFor='st-url'>
              <Input id='st-url' type='url' placeholder='https://' value={v.meeting_url ?? ''} onChange={(e) => set('meeting_url', e.target.value || null)} className='h-11' />
            </Field>
          )}
        </div>
        {v.billing_mode === 'monthly_fixed' && (
          <Field label='Enlace de videollamada' htmlFor='st-url2'>
            <Input id='st-url2' type='url' placeholder='https://' value={v.meeting_url ?? ''} onChange={(e) => set('meeting_url', e.target.value || null)} className='h-11' />
          </Field>
        )}

        {!isEdit && (
          <fieldset className='space-y-3 rounded-xl border p-3'>
            <label className='flex items-center gap-2 text-sm font-medium'>
              <input type='checkbox' checked={withSchedule} onChange={(e) => setWithSchedule(e.target.checked)} />
              Programar sus clases fijas ahora
            </label>
            {withSchedule && (
              <>
                <WeekdayPicker value={weekdays} onChange={setWeekdays} />
                <div className='grid grid-cols-3 gap-3'>
                  <Field label='Hora' htmlFor='st-time'>
                    <Input id='st-time' type='time' step={300} value={time} onChange={(e) => setTime(e.target.value)} className='h-11' />
                  </Field>
                  <Field label='Frecuencia' htmlFor='st-freq'>
                    <NativeSelect id='st-freq' value={freq} onChange={(e) => setFreq(e.target.value as 'weekly' | 'biweekly')}>
                      <option value='weekly'>Semanal</option>
                      <option value='biweekly'>Quincenal</option>
                    </NativeSelect>
                  </Field>
                  <Field label='Empieza' htmlFor='st-start'>
                    <Input id='st-start' type='date' value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className='h-11' />
                  </Field>
                </div>
              </>
            )}
          </fieldset>
        )}

        <button type='button' className='text-sm text-primary underline-offset-4 hover:underline' onClick={() => setShowMore((s) => !s)}>
          {showMore ? 'Ocultar' : 'Más datos'} (objetivos, notas, responsable de pago)
        </button>
        {showMore && (
          <div className='space-y-3'>
            <Field label='Objetivos' htmlFor='st-goals'>
              <Textarea id='st-goals' rows={2} value={v.goals ?? ''} onChange={(e) => set('goals', e.target.value || null)} maxLength={2000} />
            </Field>
            <Field label='Notas privadas' htmlFor='st-notes' hint='Sólo las ves tú. Evita datos sensibles innecesarios.'>
              <Textarea id='st-notes' rows={3} value={v.private_notes ?? ''} onChange={(e) => set('private_notes', e.target.value || null)} maxLength={8000} />
            </Field>
            <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
              <Field label='Responsable de pago' htmlFor='st-payer' hint='P. ej. madre/padre o empresa'>
                <Input id='st-payer' value={v.payer_name ?? ''} onChange={(e) => set('payer_name', e.target.value || null)} className='h-11' maxLength={160} />
              </Field>
              <Field label='Teléfono del responsable' htmlFor='st-payer-phone'>
                <Input id='st-payer-phone' type='tel' value={v.payer_phone ?? ''} onChange={(e) => set('payer_phone', e.target.value || null)} className='h-11' />
              </Field>
            </div>
          </div>
        )}

        <div className='flex flex-col-reverse sm:flex-row gap-2'>
          <Button variant='outline' className='h-11 rounded-full sm:flex-1' onClick={() => onOpenChange(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button
            className='h-12 rounded-full sm:flex-1 text-base'
            onClick={submit}
            disabled={pending || !v.first_name.trim() || (withSchedule && weekdays.length === 0)}
          >
            {pending && <Loader2 className='animate-spin' aria-hidden />}
            {isEdit ? 'Guardar cambios' : 'Crear alumno'}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

function blank(defaults: { priceCents: number; durationMin: number }): StudentFormValues {
  return {
    first_name: '',
    last_name: '',
    phone: null,
    email: null,
    level: null,
    goals: null,
    default_price_cents: defaults.priceCents,
    default_duration_min: defaults.durationMin,
    billing_mode: 'per_lesson',
    monthly_fee_cents: null,
    preferred_payment_method: 'bizum',
    meeting_url: null,
    private_notes: null,
    payer_name: null,
    payer_phone: null,
  }
}
