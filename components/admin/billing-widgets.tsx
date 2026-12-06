'use client'

import { useState } from 'react'
import { CalendarPlus, Euro, Loader2, MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { generateMonthlyAction } from '@/app/admin/actions/payments'
import { formatCents } from '@/lib/admin/money'
import { formatMonthYear } from '@/lib/admin/dates'
import type { PaymentMethod } from '@/lib/admin/labels'
import { useAdminData } from './admin-data'
import { PaymentDialog } from './payment-dialog'
import { useServerAction } from './use-server-action'
import { WhatsAppDialog } from './whatsapp-dialog'

export function DebtActions({
  student,
}: {
  student: {
    id: string
    first_name: string
    phone: string | null
    email?: string | null
    balance_cents: number
    preferred_payment_method: PaymentMethod | null
  }
}) {
  const data = useAdminData()
  const [dialog, setDialog] = useState<'pay' | 'wa' | null>(null)
  return (
    <div className='flex gap-1.5'>
      <Button size='sm' variant='outline' className='h-9 rounded-full' onClick={() => setDialog('wa')} aria-label={`Recordar pago a ${student.first_name}`}>
        <MessageCircle aria-hidden />
      </Button>
      <Button size='sm' className='h-9 rounded-full' onClick={() => setDialog('pay')}>
        <Euro aria-hidden /> Cobrar
      </Button>
      {dialog === 'pay' && <PaymentDialog open onOpenChange={(o) => !o && setDialog(null)} timezone={data.timezone} student={student} />}
      {dialog === 'wa' && (
        <WhatsAppDialog
          open
          onOpenChange={(o) => !o && setDialog(null)}
          student={student}
          templates={data.templates}
          vars={{ nombre: student.first_name, saldo: formatCents(student.balance_cents) }}
          defaultTemplate='payment_pending'
        />
      )}
    </div>
  )
}

export function GenerateMonthlyButton({ month, missing }: { month: string; missing: number }) {
  const { run, pending } = useServerAction()
  return (
    <Button
      variant={missing > 0 ? 'default' : 'outline'}
      className='h-10 rounded-full'
      disabled={pending}
      onClick={() =>
        run(() => generateMonthlyAction({ month }), {
          success: (r) => (r.ok ? (r.created ? `${r.created} mensualidad(es) generadas.` : 'Ya estaban todas generadas.') : null),
        })
      }
    >
      {pending ? <Loader2 className='animate-spin' /> : <CalendarPlus aria-hidden />}
      Generar mensualidades de {formatMonthYear(month)}
      {missing > 0 && ` (${missing})`}
    </Button>
  )
}
