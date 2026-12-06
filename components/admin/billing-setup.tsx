'use client'

import { useState } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { setStudentBillingAction } from '@/app/admin/actions/students'
import { BILLING_MODE_LABEL, PAYMENT_METHOD_LABEL, type BillingMode, type PaymentMethod } from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { MoneyInput, NativeSelect } from './ui'
import { useI18n } from './i18n'

export type BillingRow = {
  id: string
  name: string
  billingMode: BillingMode
  preferredPaymentMethod: PaymentMethod | null
  defaultPriceCents: number
  monthlyFeeCents: number | null
}

const METHODS = ['bizum', 'cash', 'transfer', 'card', 'other'] as const

/** Cobros → «Cómo paga cada alumno»: cada cambio se guarda solo. */
export function BillingSetup({ rows }: { rows: BillingRow[] }) {
  return (
    <ul className='divide-y rounded-xl border bg-white'>
      {rows.map((r) => (
        <BillingRowEditor key={r.id} row={r} />
      ))}
    </ul>
  )
}

function BillingRowEditor({ row }: { row: BillingRow }) {
  const { t } = useI18n()
  const [v, setV] = useState(row)
  // Último valor guardado: al salir de un importe sólo se guarda si cambió.
  const [saved, setSaved] = useState(row)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [msg, setMsg] = useState<string | null>(null)

  async function save(next: BillingRow) {
    setV(next)
    if (next.billingMode === 'monthly_fixed' && !next.monthlyFeeCents) {
      setState('error')
      setMsg(t('Indica el importe de la mensualidad.'))
      return
    }
    setState('saving')
    setMsg(null)
    const r = await setStudentBillingAction({
      id: next.id,
      billingMode: next.billingMode,
      preferredPaymentMethod: (METHODS as readonly string[]).includes(next.preferredPaymentMethod ?? '')
        ? (next.preferredPaymentMethod as (typeof METHODS)[number])
        : null,
      defaultPriceCents: next.defaultPriceCents,
      monthlyFeeCents: next.monthlyFeeCents,
    })
    if (!r.ok) {
      setState('error')
      setMsg(t(r.error))
      toast.error(`${row.name}: ${t(r.error)}`)
      return
    }
    setSaved(next)
    setState('saved')
    setMsg(r.lessons ? t('Guardado · {n} clase(s) próximas a {amount}', { n: r.lessons, amount: formatCents(next.defaultPriceCents) }) : t('Guardado'))
  }

  const perClass = v.billingMode === 'per_lesson' || v.billingMode === 'monthly_settlement'
  const base = `billing-${row.id}`

  return (
    <li className='px-4 py-3 space-y-2' aria-label={t('Cómo paga {name}', { name: row.name })}>
      <div className='flex items-center justify-between gap-2'>
        <p className='font-medium truncate'>{row.name}</p>
        <p
          role='status'
          className={
            state === 'error' ? 'text-xs text-red-700' : state === 'saved' ? 'text-xs text-emerald-700' : 'text-xs text-muted-foreground'
          }
        >
          {state === 'saving' && <Loader2 className='inline h-3 w-3 animate-spin' aria-hidden />}
          {state === 'saved' && <Check className='inline h-3 w-3' aria-hidden />} {state === 'saving' ? t('Guardando…') : msg}
        </p>
      </div>
      <div className='grid grid-cols-2 sm:grid-cols-[1.4fr_1fr_1fr] gap-2'>
        <div className='col-span-2 sm:col-span-1 text-xs text-muted-foreground'>
          <label htmlFor={`${base}-mode`}>{t('Modalidad')}</label>
          <NativeSelect
            id={`${base}-mode`}
            value={v.billingMode}
            onChange={(e) => save({ ...v, billingMode: e.target.value as BillingMode })}
            className='mt-1'
          >
            {Object.entries(BILLING_MODE_LABEL).map(([k, label]) => (
              <option key={k} value={k}>
                {t(label)}
              </option>
            ))}
          </NativeSelect>
        </div>
        <div className='text-xs text-muted-foreground'>
          <label htmlFor={`${base}-method`}>{t('Paga por')}</label>
          <NativeSelect
            id={`${base}-method`}
            value={v.preferredPaymentMethod ?? ''}
            onChange={(e) => save({ ...v, preferredPaymentMethod: (e.target.value || null) as PaymentMethod | null })}
            className='mt-1'
          >
            <option value=''>{t('Sin indicar')}</option>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {t(PAYMENT_METHOD_LABEL[m])}
              </option>
            ))}
          </NativeSelect>
        </div>
        {v.billingMode === 'monthly_fixed' ? (
          <div className='text-xs text-muted-foreground'>
            <label htmlFor={`${base}-fee`}>{t('Mensualidad')}</label>
            <MoneyInput
              id={`${base}-fee`}
              valueCents={v.monthlyFeeCents}
              onChange={(c) => setV({ ...v, monthlyFeeCents: c })}
              onBlur={() => (v.monthlyFeeCents !== saved.monthlyFeeCents || v.billingMode !== saved.billingMode) && save(v)}
              className='mt-1'
            />
          </div>
        ) : perClass ? (
          <div className='text-xs text-muted-foreground'>
            <label htmlFor={`${base}-price`}>{t('Tarifa por clase')}</label>
            <MoneyInput
              id={`${base}-price`}
              valueCents={v.defaultPriceCents}
              onChange={(c) => setV({ ...v, defaultPriceCents: c ?? 0 })}
              onBlur={() => v.defaultPriceCents !== saved.defaultPriceCents && save(v)}
              className='mt-1'
            />
          </div>
        ) : (
          <p className='self-end pb-3 text-xs text-muted-foreground'>{t('Se cobra al vender el bono.')}</p>
        )}
      </div>
    </li>
  )
}
