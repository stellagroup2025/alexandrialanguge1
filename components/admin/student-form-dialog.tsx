'use client'

import { isStudentColor, STUDENT_COLORS, STUDENT_COLOR_LABEL } from '@/lib/admin/student-colors'
import { STUDENT_COLOR_CLASS } from './student-color'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { saveStudentAction } from '@/app/admin/actions/students'
import { saveLessonAction } from '@/app/admin/actions/lessons'
import { BILLING_MODE_LABEL, LEVELS, PAYMENT_METHOD_LABEL, RECEIVED_METHODS, type BillingMode } from '@/lib/admin/labels'
import { isoWeekday, todayIso } from '@/lib/admin/dates'
import { cn } from '@/lib/utils'
import { Field, MoneyInput, NativeSelect, Sheet } from './ui'
import { WeekdayPicker } from './lesson-form-dialog'
import { useServerAction } from './use-server-action'
import { startNavigation } from './navigation-progress'
import { usePanelLinks } from './panel-sheet'
import { useAdminData } from './admin-data'
import { useI18n } from './i18n'
import { DEFAULT_SCHOOL_TOWN, hasLocalHolidays } from '@/lib/admin/school-calendar'

export type StudentFormValues = {
  id?: string
  first_name: string
  last_name: string
  phone: string | null
  email: string | null
  level: string | null
  /** Color en el calendario (null = automático). */
  color?: string | null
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
  /** Profesor/a del alumno. Sólo lo eligen la cuenta maestra y la gerencia. */
  teacher_id?: string | null
  /** Municipio del colegio (fiestas locales). Si no viene, Madrid. */
  school_town?: string | null
}

export function StudentFormDialog({
  open,
  onOpenChange,
  initial,
  timezone,
  defaults,
  slot,
  stayAfterCreate,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  initial?: StudentFormValues
  timezone: string
  defaults: { priceCents: number; durationMin: number }
  /** Hueco del calendario desde el que se crea: precarga su primera clase. */
  slot?: { date: string; time: string }
  /** No abrir la ficha al crear (se queda en el calendario). */
  stayAfterCreate?: boolean
  /** Se llama con el id del alumno recién creado (p. ej. para enlazar un contacto de la web). */
  onCreated?: (id: string) => void | Promise<void>
}) {
  const { t } = useI18n()
  const router = useRouter()
  const links = usePanelLinks()
  const { run, pending } = useServerAction()
  const data = useAdminData()
  // Quien ve a todos elige profesor; un profesor/a crea siempre alumnos suyos.
  const pickTeacher = data.role !== 'teacher' && data.teachers.length > 0
  const defaultTeacher =
    data.role === 'manager' ? data.userId : data.teachers.length === 1 ? data.teachers[0].id : null
  const isEdit = !!initial?.id
  const [v, setV] = useState<StudentFormValues>(() => blank(defaults, defaultTeacher))
  const [withSchedule, setWithSchedule] = useState(false)
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [time, setTime] = useState('17:00')
  const [freq, setFreq] = useState<'once' | 'weekly' | 'biweekly'>('weekly')
  const [startsOn, setStartsOn] = useState(todayIso(timezone))
  const [showMore, setShowMore] = useState(false)

  useEffect(() => {
    if (open) {
      setV(initial ? { school_town: DEFAULT_SCHOOL_TOWN, ...initial } : blank(defaults, defaultTeacher))
      setWithSchedule(!!slot)
      const d = slot?.date ?? todayIso(timezone)
      setStartsOn(d)
      setWeekdays([isoWeekday(d)])
      setTime(slot?.time ?? '17:00')
      setFreq(slot ? 'once' : 'weekly')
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
          color: isStudentColor(v.color) ? v.color : null,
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
          schoolTown: v.school_town ?? null,
          ...(pickTeacher ? { teacherId: v.teacher_id ?? null } : {}),
          schedule:
            !isEdit && withSchedule && freq !== 'once'
              ? { freq, intervalWeeks: freq === 'biweekly' ? 2 : 1, weekdays, time, startsOn, lessonType: 'Individual' }
              : null,
        }),
      {
        success: (res) =>
          res.ok
            ? isEdit
              ? 'Alumno actualizado.'
              : `${res.created ? t('Alumno creado con {n} clases programadas.', { n: res.created }) : t('Alumno creado.')}${
                  res.overlaps?.length ? ` ${t('Atención: {n} clases se solapan.', { n: res.overlaps.length })}` : ''
                }${res.room ? ` ${res.room}` : ''}`
            : null,
      },
    )
    if (!r?.ok) return
    // "Sólo esta clase": se crea el alumno y luego su clase suelta.
    if (!isEdit && withSchedule && freq === 'once' && 'id' in r && r.id) {
      const lr = await run(
        () =>
          saveLessonAction({
            id: null,
            studentId: r.id as string,
            date: startsOn,
            time,
            durationMin: v.default_duration_min,
            priceCents: v.default_price_cents,
            lessonType: 'Individual',
            meetingUrl: null,
            notes: null,
            scope: 'single',
            repeat: { freq: 'none', intervalWeeks: 1, weekdays: [isoWeekday(startsOn)], until: null },
            force: true,
          }),
        { success: 'Clase creada.' },
      )
      if (!lr?.ok) return
    }
    if (!isEdit && onCreated && 'id' in r && r.id) await onCreated(r.id as string)
    onOpenChange(false)
    if (!isEdit && !stayAfterCreate && 'id' in r && r.id) {
      startNavigation()
      router.push(links.student(r.id as string), { scroll: false })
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
          {pickTeacher && (
            <Field label='Profesor/a' htmlFor='st-teacher' hint='Sólo esa persona (y la gerencia) verá a este alumno.'>
              <NativeSelect id='st-teacher' value={v.teacher_id ?? ''} onChange={(e) => set('teacher_id', e.target.value || null)}>
                <option value=''>{t('Sin asignar')}</option>
                {data.teachers.map((tc) => (
                  <option key={tc.id} value={tc.id}>
                    {tc.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
          <Field label='Teléfono (WhatsApp)' htmlFor='st-phone' hint='Con prefijo si no es de España: +44…'>
            <Input id='st-phone' type='tel' inputMode='tel' value={v.phone ?? ''} onChange={(e) => set('phone', e.target.value || null)} className='h-11' placeholder='600 000 000' />
          </Field>
          <Field label='Email (alumno o familia) *' htmlFor='st-email'>
            <Input id='st-email' type='email' required value={v.email ?? ''} onChange={(e) => set('email', e.target.value || null)} className='h-11' maxLength={200} />
          </Field>
          <Field
            label='Municipio del colegio'
            htmlFor='st-town'
            hint={
              hasLocalHolidays(v.school_town)
                ? 'Para avisarte de sus días sin cole, también de las fiestas locales.'
                : 'Se avisará de los días sin cole de toda la Comunidad; las fiestas locales de este municipio aún no están.'
            }
          >
            <Input id='st-town' value={v.school_town ?? ''} onChange={(e) => set('school_town', e.target.value || null)} className='h-11' maxLength={80} placeholder={DEFAULT_SCHOOL_TOWN} />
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
                  {t(PAYMENT_METHOD_LABEL[m])}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>

        <fieldset>
          <legend className='text-sm font-medium'>{t('Color en el calendario')}</legend>
          <div className='mt-1.5 flex flex-wrap items-center gap-1.5'>
            <button
              type='button'
              aria-pressed={!isStudentColor(v.color)}
              onClick={() => set('color', null)}
              className={cn('h-8 rounded-full border px-3 text-xs', !isStudentColor(v.color) ? 'border-primary bg-primary text-primary-foreground' : 'bg-white hover:bg-accent')}
            >
              {t('Automático')}
            </button>
            {STUDENT_COLORS.map((c) => (
              <button
                key={c}
                type='button'
                aria-pressed={v.color === c}
                aria-label={t(STUDENT_COLOR_LABEL[c])}
                title={t(STUDENT_COLOR_LABEL[c])}
                onClick={() => set('color', c)}
                className={cn('h-8 w-8 rounded-full border-2 ring-offset-1', STUDENT_COLOR_CLASS[c].swatch, v.color === c ? 'ring-2 ring-foreground' : 'hover:ring-2 hover:ring-foreground/30')}
              />
            ))}
          </div>
        </fieldset>

        <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
          <Field label='Modalidad de pago' htmlFor='st-billing'>
            <NativeSelect id='st-billing' value={v.billing_mode} onChange={(e) => set('billing_mode', e.target.value as BillingMode)}>
              {Object.entries(BILLING_MODE_LABEL).map(([k, label]) => (
                <option key={k} value={k}>
                  {t(label)}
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
              {slot ? t('Crear también su clase') : t('Programar sus clases fijas ahora')}
            </label>
            {withSchedule && (
              <>
                {freq !== 'once' && <WeekdayPicker value={weekdays} onChange={setWeekdays} />}
                <div className='grid grid-cols-3 gap-3'>
                  <Field label='Hora' htmlFor='st-time'>
                    <Input id='st-time' type='time' step={300} value={time} onChange={(e) => setTime(e.target.value)} className='h-11' />
                  </Field>
                  <Field label='Frecuencia' htmlFor='st-freq'>
                    <NativeSelect id='st-freq' value={freq} onChange={(e) => setFreq(e.target.value as 'once' | 'weekly' | 'biweekly')}>
                      <option value='once'>{t('Sólo una vez')}</option>
                      <option value='weekly'>{t('Semanal')}</option>
                      <option value='biweekly'>{t('Quincenal')}</option>
                    </NativeSelect>
                  </Field>
                  <Field label={freq === 'once' ? 'Día' : 'Empieza'} htmlFor='st-start'>
                    <Input id='st-start' type='date' value={startsOn} onChange={(e) => setStartsOn(e.target.value)} className='h-11' />
                  </Field>
                </div>
              </>
            )}
          </fieldset>
        )}

        <button type='button' className='text-sm text-primary underline-offset-4 hover:underline' onClick={() => setShowMore((s) => !s)}>
          {showMore ? t('Ocultar') : t('Más datos')} {t('(objetivos, notas, responsable de pago)')}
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
            {t('Cancelar')}
          </Button>
          <Button
            className='h-12 rounded-full sm:flex-1 text-base'
            onClick={submit}
            disabled={pending || !v.first_name.trim() || (withSchedule && freq !== 'once' && weekdays.length === 0)}
          >
            {pending && <Loader2 className='animate-spin' aria-hidden />}
            {isEdit ? t('Guardar cambios') : t('Crear alumno')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}

function blank(defaults: { priceCents: number; durationMin: number }, teacherId: string | null): StudentFormValues {
  return {
    teacher_id: teacherId,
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
    school_town: DEFAULT_SCHOOL_TOWN,
  }
}
