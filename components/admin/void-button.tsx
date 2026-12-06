'use client'

import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { voidChargeAction, voidPaymentAction } from '@/app/admin/actions/payments'
import { endSeriesAction } from '@/app/admin/actions/lessons'
import { useI18n } from './i18n'
import { Field, Sheet } from './ui'
import { useServerAction } from './use-server-action'

/** Anula un pago o cargo (nunca se borra: queda registrado con el motivo). */
export function VoidButton({ kind, id, label }: { kind: 'payment' | 'charge'; id: string; label: string }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const { run, pending } = useServerAction()

  async function submit() {
    const r = await run(
      () => (kind === 'payment' ? voidPaymentAction({ paymentId: id, reason }) : voidChargeAction({ chargeId: id, reason })),
      { success: kind === 'payment' ? t('Pago anulado.') : t('Cargo anulado.') },
    )
    if (r?.ok) setOpen(false)
  }

  return (
    <>
      <Button variant='ghost' size='sm' className='h-8 text-xs text-muted-foreground' onClick={() => setOpen(true)}>
        {t('Anular')}
      </Button>
      {open && (
        <Sheet open onOpenChange={(o) => !pending && setOpen(o)} title={kind === 'payment' ? t('Anular pago') : t('Anular cargo')} description={label}>
          <div className='space-y-3'>
            <p className='text-sm text-muted-foreground'>
              {kind === 'payment'
                ? t('El pago dejará de contar y lo que cubría volverá a estar pendiente.')
                : t('El cargo dejará de contar. Si estaba pagado, ese dinero queda como saldo a favor.')}{' '}
              {t('Queda registrado en la auditoría.')}
            </p>
            <Field label='Motivo' htmlFor='void-reason'>
              <Input id='void-reason' value={reason} onChange={(e) => setReason(e.target.value)} className='h-11' maxLength={500} />
            </Field>
            <Button variant='destructive' className='w-full h-11 rounded-full' onClick={submit} disabled={pending || reason.trim().length < 3}>
              {pending && <Loader2 className='animate-spin' />} {t('Anular')}
            </Button>
          </div>
        </Sheet>
      )}
    </>
  )
}

export function EndSeriesButton({ ruleId, fromDate }: { ruleId: string; fromDate: string }) {
  const { t } = useI18n()
  const { run, pending } = useServerAction()
  return (
    <Button
      variant='ghost'
      size='sm'
      className='h-8 text-xs text-red-700'
      disabled={pending}
      onClick={async () => {
        if (!window.confirm(t('¿Terminar este horario? Se eliminarán las clases futuras aún no realizadas.'))) return
        await run(() => endSeriesAction({ ruleId, fromDate }), { success: t('Horario terminado.') })
      }}
    >
      {pending && <Loader2 className='animate-spin' />} {t('Terminar|horario')}
    </Button>
  )
}
