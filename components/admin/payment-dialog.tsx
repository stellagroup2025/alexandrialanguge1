'use client'

import { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { recordPaymentAction } from '@/app/admin/actions/payments'
import { RECEIVED_METHODS, PAYMENT_METHOD_LABEL, type PaymentMethod } from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { todayIso } from '@/lib/admin/dates'
import { useAdminData } from './admin-data'
import { useI18n } from './i18n'
import { WhatsAppDialog } from './whatsapp-dialog'
import { Field, MoneyInput, NativeSelect, newIdempotencyKey, Notice, Sheet } from './ui'
import { useServerAction } from './use-server-action'

export function PaymentDialog({
  student,
  open,
  onOpenChange,
  timezone,
  suggestedCents,
}: {
  student: {
    id: string
    first_name: string
    phone?: string | null
    email?: string | null
    balance_cents: number
    preferred_payment_method: PaymentMethod | null
  }
  open: boolean
  onOpenChange: (open: boolean) => void
  timezone: string
  suggestedCents?: number
}) {
  const { t } = useI18n()
  const initialMethod =
    student.preferred_payment_method && (RECEIVED_METHODS as readonly string[]).includes(student.preferred_payment_method)
      ? student.preferred_payment_method
      : 'bizum'
  const [amount, setAmount] = useState<number | null>(null)
  const [method, setMethod] = useState<string>(initialMethod)
  const [date, setDate] = useState(todayIso(timezone))
  const [notes, setNotes] = useState('')
  const keyRef = useRef(newIdempotencyKey())
  const { run, pending } = useServerAction()
  const data = useAdminData()
  // Tras guardar: importe cobrado, para ofrecer la confirmación al alumno.
  const [done, setDone] = useState<number | null>(null)

  useEffect(() => {
    if (open) {
      const debt = Math.max(0, student.balance_cents)
      setAmount(suggestedCents ?? (debt > 0 ? debt : null))
      setMethod(initialMethod)
      setDate(todayIso(timezone))
      setNotes('')
      setDone(null)
      keyRef.current = newIdempotencyKey()
    }
  }, [open, student.balance_cents, suggestedCents, initialMethod, timezone])

  async function submit() {
    if (!amount || amount <= 0) return
    const r = await run(
      () =>
        recordPaymentAction({
          studentId: student.id,
          amountCents: amount,
          method,
          date,
          notes: notes || null,
          idempotencyKey: keyRef.current,
        }),
      { success: t('Pago de {amount} registrado.', { amount: formatCents(amount) }) },
    )
    if (!r?.ok) return
    if (student.phone || student.email) setDone(amount)
    else onOpenChange(false)
  }

  const after = student.balance_cents - (amount ?? 0)

  if (done !== null) {
    return (
      <WhatsAppDialog
        open={open}
        onOpenChange={onOpenChange}
        student={{ id: student.id, first_name: student.first_name, phone: student.phone ?? null, email: student.email }}
        templates={data.templates}
        vars={{ nombre: student.first_name, importe: formatCents(done), saldo: formatCents(Math.max(0, after)) }}
        defaultTemplate='payment_received'
        intro={t('Pago de {amount} registrado. ¿Le mandas la confirmación?', { amount: formatCents(done) })}
      />
    )
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => !pending && onOpenChange(o)}
      title={t('Registrar pago · {name}', { name: student.first_name })}
      description={
        student.balance_cents > 0
          ? t('Pendiente: {amount}', { amount: formatCents(student.balance_cents) })
          : student.balance_cents < 0
            ? t('Saldo a favor: {amount}', { amount: formatCents(-student.balance_cents) })
            : t('Al día')
      }
    >
      <div className='space-y-4'>
        <Field label='Importe recibido' htmlFor='pay-amount'>
          <MoneyInput id='pay-amount' valueCents={amount} onChange={setAmount} autoFocus />
        </Field>
        <div className='grid grid-cols-2 gap-3'>
          <Field label='Método' htmlFor='pay-method'>
            <NativeSelect id='pay-method' value={method} onChange={(e) => setMethod(e.target.value)}>
              {RECEIVED_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(PAYMENT_METHOD_LABEL[m])}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label='Fecha' htmlFor='pay-date'>
            <Input id='pay-date' type='date' value={date} max={todayIso(timezone)} onChange={(e) => setDate(e.target.value)} className='h-11' />
          </Field>
        </div>
        <Field label='Nota (opcional)' htmlFor='pay-notes'>
          <Input id='pay-notes' value={notes} onChange={(e) => setNotes(e.target.value)} className='h-11' maxLength={500} />
        </Field>
        {amount !== null && amount > 0 && (
          <Notice tone={after > 0 ? 'warning' : 'info'}>
            {after > 0
              ? t('Quedará pendiente {amount} (pago parcial).', { amount: formatCents(after) })
              : after < 0
                ? t('Quedarán {amount} a favor para próximas clases.', { amount: formatCents(-after) })
                : t('Quedará al día.')}{' '}
            {t('Se aplica primero a las deudas más antiguas.')}
          </Notice>
        )}
        <div className='flex flex-col-reverse sm:flex-row gap-2'>
          <Button variant='outline' className='h-11 rounded-full sm:flex-1' onClick={() => onOpenChange(false)} disabled={pending}>
            {t('Cancelar')}
          </Button>
          <Button className='h-12 rounded-full sm:flex-1 text-base' onClick={submit} disabled={pending || !amount || amount <= 0}>
            {pending && <Loader2 className='animate-spin' aria-hidden />}
            {t('Guardar pago')}
          </Button>
        </div>
      </div>
    </Sheet>
  )
}
