'use client'

import { useState } from 'react'
import { CalendarPlus, ChevronLeft, ChevronRight, Euro, Loader2, Megaphone, MessageCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { generateMonthlyAction } from '@/app/admin/actions/payments'
import { formatCents } from '@/lib/admin/money'
import { formatMonthYear } from '@/lib/admin/dates'
import type { PaymentMethod } from '@/lib/admin/labels'
import { useAdminData } from './admin-data'
import { PaymentDialog } from './payment-dialog'
import { useServerAction } from './use-server-action'
import { Sheet } from './ui'
import { MessageComposer, WhatsAppDialog } from './whatsapp-dialog'

export function DebtActions({
  student,
  detalle,
}: {
  /** Líneas con lo que debe (para el mensaje de recobro). */
  detalle?: string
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
          vars={{ nombre: student.first_name, saldo: formatCents(student.balance_cents), detalle }}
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
      className='h-auto min-h-10 whitespace-normal rounded-full py-2'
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

export type Debtor = {
  student: { id: string; first_name: string; last_name: string | null; phone: string | null; email: string | null }
  balanceCents: number
  detalle: string
  reminded: string
}

/**
 * Recobro: recorre uno a uno a quienes deben, con el mensaje de pago pendiente
 * ya escrito. Cada uno se abre en WhatsApp o en el correo y lo envías tú.
 */
export function DunningButton({ debtors }: { debtors: Debtor[] }) {
  const data = useAdminData()
  // Lista fija mientras está abierto: al registrar mensajes la página se refresca.
  const [list, setList] = useState<Debtor[] | null>(null)
  const [i, setI] = useState(0)
  const reachable = debtors.filter((d) => d.student.phone || d.student.email)
  if (reachable.length === 0) return null
  const d = list?.[i]
  return (
    <>
      <Button
        className='h-10 rounded-full'
        onClick={() => {
          setList(reachable)
          setI(0)
        }}
      >
        <Megaphone aria-hidden /> Reclamar a todos ({reachable.length})
      </Button>
      {list && d && (
        <Sheet
          open
          onOpenChange={(o) => !o && setList(null)}
          title={`Reclamar pagos · ${i + 1} de ${list.length}`}
          description={`${[d.student.first_name, d.student.last_name].filter(Boolean).join(' ')} · debe ${formatCents(d.balanceCents)} · ${d.reminded}`}
        >
          <MessageComposer
            key={d.student.id}
            student={d.student}
            templates={data.templates}
            vars={{ nombre: d.student.first_name, saldo: formatCents(d.balanceCents), detalle: d.detalle }}
            defaultTemplate='payment_pending'
          />
          <div className='mt-4 flex gap-2'>
            <Button variant='outline' className='h-11 rounded-full flex-1' disabled={i === 0} onClick={() => setI(i - 1)}>
              <ChevronLeft aria-hidden /> Anterior
            </Button>
            {i < list.length - 1 ? (
              <Button variant='outline' className='h-11 rounded-full flex-1' onClick={() => setI(i + 1)}>
                Siguiente <ChevronRight aria-hidden />
              </Button>
            ) : (
              <Button variant='outline' className='h-11 rounded-full flex-1' onClick={() => setList(null)}>
                Terminar
              </Button>
            )}
          </div>
        </Sheet>
      )}
    </>
  )
}
