'use client'

import { useEffect, useRef, useState } from 'react'
import { Archive, ArchiveRestore, Euro, Loader2, MessageCircle, MoreHorizontal, Package, Pause, Pencil, Play, Scale, Trash2, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { eraseStudentDataAction, setStudentStatusAction } from '@/app/admin/actions/students'
import { adjustmentAction, refundAction, sellPackageAction } from '@/app/admin/actions/payments'
import { PAYMENT_METHOD_LABEL, RECEIVED_METHODS, type PaymentMethod, type StudentStatus } from '@/lib/admin/labels'
import { formatCents } from '@/lib/admin/money'
import { addDays, todayIso } from '@/lib/admin/dates'
import type { TemplateVars } from '@/lib/admin/whatsapp'
import { useAdminData } from './admin-data'
import { NewLessonButton } from './new-lesson-button'
import { PaymentDialog } from './payment-dialog'
import { StudentFormDialog, type StudentFormValues } from './student-form-dialog'
import { Field, MoneyInput, NativeSelect, newIdempotencyKey, Notice, Sheet } from './ui'
import { useServerAction } from './use-server-action'
import { WhatsAppDialog } from './whatsapp-dialog'
import { useI18n } from './i18n'

type Kind = 'pay' | 'wa' | 'edit' | 'package' | 'adjust' | 'refund' | 'erase' | null

export function StudentActions({
  student,
  status,
  erased = false,
  balanceCents,
  creditCents,
  packages,
  waVars,
}: {
  student: StudentFormValues & { id: string; preferred_payment_method: PaymentMethod | null }
  status: StudentStatus
  /** Datos personales ya borrados (derecho de supresión). */
  erased?: boolean
  balanceCents: number
  creditCents: number
  packages: { id: string; name: string; sessions: number; price_cents: number; valid_days: number | null }[]
  waVars: TemplateVars
}) {
  const { t } = useI18n()
  const data = useAdminData()
  const [dialog, setDialog] = useState<Kind>(null)
  const { run, pending } = useServerAction()
  const close = (o: boolean) => !o && setDialog(null)

  async function setStatus(s: StudentStatus) {
    if (s === 'archived' && !window.confirm(t('¿Archivar? Se eliminarán sus clases futuras programadas. El historial y los cobros se conservan.'))) return
    await run(() => setStudentStatusAction({ id: student.id, status: s }), {
      success: s === 'archived' ? 'Alumno archivado.' : s === 'paused' ? 'Alumno en pausa.' : 'Alumno reactivado.',
    })
  }

  return (
    <div className='flex flex-wrap gap-2'>
      <Button className='h-10 rounded-full' onClick={() => setDialog('pay')}>
        <Euro aria-hidden /> {t('Registrar pago')}
      </Button>
      <Button variant='outline' className='h-10 rounded-full' onClick={() => setDialog('wa')}>
        <MessageCircle aria-hidden /> {t('Mensaje')}
      </Button>
      {status !== 'archived' && <NewLessonButton studentId={student.id} label={t('Clase')} />}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant='outline' size='icon' className='h-10 w-10 rounded-full' aria-label={t('Más acciones')}>
            {pending ? <Loader2 className='animate-spin' /> : <MoreHorizontal />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-60'>
          <DropdownMenuItem onSelect={() => setDialog('edit')}>
            <Pencil /> {t('Editar datos')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog('package')}>
            <Package /> {t('Vender bono')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog('adjust')}>
            <Scale /> {t('Ajuste / saldo inicial')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog('refund')} disabled={creditCents <= 0}>
            <Undo2 /> {t('Devolver saldo a favor')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {status === 'active' && (
            <DropdownMenuItem onSelect={() => setStatus('paused')}>
              <Pause /> {t('Poner en pausa')}
            </DropdownMenuItem>
          )}
          {status !== 'active' && !erased && (
            <DropdownMenuItem onSelect={() => setStatus('active')}>
              {status === 'archived' ? <ArchiveRestore /> : <Play />} {status === 'archived' ? t('Recuperar') : t('Reactivar')}
            </DropdownMenuItem>
          )}
          {status !== 'archived' && (
            <DropdownMenuItem onSelect={() => setStatus('archived')} className='text-red-700 focus:text-red-700'>
              <Archive /> {t('Archivar')}
            </DropdownMenuItem>
          )}
          {status === 'archived' && !erased && data.role !== 'teacher' && (
            <DropdownMenuItem onSelect={() => setDialog('erase')} className='text-red-700 focus:text-red-700'>
              <Trash2 /> {t('Borrar datos personales')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {dialog === 'pay' && (
        <PaymentDialog
          open
          onOpenChange={close}
          timezone={data.timezone}
          student={{
            id: student.id,
            first_name: student.first_name,
            phone: student.phone,
            email: student.email,
            balance_cents: balanceCents,
            preferred_payment_method: student.preferred_payment_method,
          }}
        />
      )}
      {dialog === 'wa' && (
        <WhatsAppDialog
          open
          onOpenChange={close}
          student={{ id: student.id, first_name: student.first_name, phone: student.phone, email: student.email }}
          templates={data.templates}
          vars={waVars}
          defaultTemplate={balanceCents > 0 ? 'payment_pending' : 'reminder'}
        />
      )}
      {dialog === 'edit' && (
        <StudentFormDialog open onOpenChange={close} initial={student} timezone={data.timezone} defaults={data.defaults} />
      )}
      {dialog === 'package' && <SellPackageDialog studentId={student.id} packages={packages} onOpenChange={close} />}
      {dialog === 'adjust' && <AdjustmentDialog studentId={student.id} onOpenChange={close} />}
      {dialog === 'refund' && <RefundDialog studentId={student.id} creditCents={creditCents} onOpenChange={close} />}
      {dialog === 'erase' && <EraseDialog studentId={student.id} name={student.first_name} onOpenChange={close} />}
    </div>
  )
}

function SellPackageDialog({
  studentId,
  packages,
  onOpenChange,
}: {
  studentId: string
  packages: { id: string; name: string; sessions: number; price_cents: number; valid_days: number | null }[]
  onOpenChange: (o: boolean) => void
}) {
  const { t } = useI18n()
  const { timezone } = useAdminData()
  const { run, pending } = useServerAction()
  const keyRef = useRef(newIdempotencyKey())
  const [pkgId, setPkgId] = useState(packages[0]?.id ?? '')
  const [name, setName] = useState('')
  const [sessions, setSessions] = useState(10)
  const [price, setPrice] = useState<number | null>(null)
  const [expires, setExpires] = useState('')
  const [method, setMethod] = useState('')

  useEffect(() => {
    const p = packages.find((x) => x.id === pkgId)
    if (p) {
      setName(p.name)
      setSessions(p.sessions)
      setPrice(p.price_cents)
      setExpires(p.valid_days ? addDays(todayIso(timezone), p.valid_days) : '')
    }
  }, [pkgId, packages, timezone])

  async function submit() {
    if (price === null) return
    const r = await run(
      () =>
        sellPackageAction({
          studentId,
          packageId: pkgId || null,
          name,
          sessions,
          priceCents: price,
          expiresOn: expires || null,
          paymentMethod: method || null,
          idempotencyKey: keyRef.current,
        }),
      { success: 'Bono registrado.' },
    )
    if (r?.ok) onOpenChange(false)
  }

  return (
    <Sheet open onOpenChange={(o) => !pending && onOpenChange(o)} title='Vender bono'>
      <div className='space-y-3'>
        {packages.length > 0 && (
          <Field label='Bono' htmlFor='pk-id'>
            <NativeSelect id='pk-id' value={pkgId} onChange={(e) => setPkgId(e.target.value)}>
              {packages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {t('{n} clases', { n: p.sessions })} · {formatCents(p.price_cents)}
                </option>
              ))}
              <option value=''>{t('Personalizado…')}</option>
            </NativeSelect>
          </Field>
        )}
        <div className='grid grid-cols-2 gap-3'>
          <Field label='Nombre' htmlFor='pk-name'>
            <Input id='pk-name' value={name} onChange={(e) => setName(e.target.value)} className='h-11' maxLength={80} />
          </Field>
          <Field label='Sesiones' htmlFor='pk-sessions'>
            <Input id='pk-sessions' type='number' min={1} max={200} value={sessions} onChange={(e) => setSessions(Number(e.target.value))} className='h-11' />
          </Field>
          <Field label='Precio' htmlFor='pk-price'>
            <MoneyInput id='pk-price' valueCents={price} onChange={setPrice} />
          </Field>
          <Field label='Caduca (opcional)' htmlFor='pk-exp'>
            <Input id='pk-exp' type='date' value={expires} onChange={(e) => setExpires(e.target.value)} className='h-11' />
          </Field>
        </div>
        <Field label='¿Lo ha pagado ya?' htmlFor='pk-method'>
          <NativeSelect id='pk-method' value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value=''>{t('No, queda pendiente')}</option>
            {RECEIVED_METHODS.map((m) => (
              <option key={m} value={m}>
                {t('Sí, por {method}', { method: t(PAYMENT_METHOD_LABEL[m]).toLowerCase() })}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button className='w-full h-12 rounded-full' onClick={submit} disabled={pending || price === null || !name || sessions < 1}>
          {pending && <Loader2 className='animate-spin' />} {t('Guardar bono')}
        </Button>
      </div>
    </Sheet>
  )
}

function AdjustmentDialog({ studentId, onOpenChange }: { studentId: string; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n()
  const { run, pending } = useServerAction()
  const keyRef = useRef(newIdempotencyKey())
  const [direction, setDirection] = useState<'debt' | 'credit'>('debt')
  const [amount, setAmount] = useState<number | null>(null)
  const [reason, setReason] = useState('')
  const [opening, setOpening] = useState(false)

  async function submit() {
    if (!amount) return
    const r = await run(
      () =>
        adjustmentAction({
          studentId,
          amountCents: direction === 'debt' ? amount : -amount,
          reason,
          opening,
          idempotencyKey: keyRef.current,
        }),
      { success: 'Ajuste registrado.' },
    )
    if (r?.ok) onOpenChange(false)
  }

  return (
    <Sheet open onOpenChange={(o) => !pending && onOpenChange(o)} title='Ajuste de saldo' description='Queda registrado y auditado. No cuenta como dinero cobrado.'>
      <div className='space-y-3'>
        <div className='grid grid-cols-2 gap-2'>
          {(
            [
              ['debt', 'Debe más'],
              ['credit', 'Debe menos / a favor'],
            ] as const
          ).map(([v, label]) => (
            <label key={v} className='flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm min-h-[44px]'>
              <input type='radio' name='adj-dir' checked={direction === v} onChange={() => setDirection(v)} /> {t(label)}
            </label>
          ))}
        </div>
        <Field label='Importe' htmlFor='adj-amount'>
          <MoneyInput id='adj-amount' valueCents={amount} onChange={setAmount} />
        </Field>
        <Field label='Motivo' htmlFor='adj-reason'>
          <Input id='adj-reason' value={reason} onChange={(e) => setReason(e.target.value)} className='h-11' maxLength={200} placeholder={t('Ej.: saldo pendiente antes de usar el panel')} />
        </Field>
        <label className='flex items-center gap-2 text-sm'>
          <input type='checkbox' checked={opening} onChange={(e) => setOpening(e.target.checked)} /> {t('Es el saldo inicial (al empezar a usar el panel)')}
        </label>
        <Button className='w-full h-12 rounded-full' onClick={submit} disabled={pending || !amount || reason.trim().length < 3}>
          {pending && <Loader2 className='animate-spin' />} {t('Guardar ajuste')}
        </Button>
      </div>
    </Sheet>
  )
}

function RefundDialog({ studentId, creditCents, onOpenChange }: { studentId: string; creditCents: number; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n()
  const { run, pending } = useServerAction()
  const keyRef = useRef(newIdempotencyKey())
  const [amount, setAmount] = useState<number | null>(creditCents)
  const [method, setMethod] = useState('bizum')
  const [reason, setReason] = useState('')

  async function submit() {
    if (!amount) return
    const r = await run(
      () => refundAction({ studentId, amountCents: amount, method, reason, idempotencyKey: keyRef.current }),
      { success: 'Devolución registrada.' },
    )
    if (r?.ok) onOpenChange(false)
  }

  return (
    <Sheet open onOpenChange={(o) => !pending && onOpenChange(o)} title='Devolver saldo a favor' description={t('Disponible: {amount}', { amount: formatCents(creditCents) })}>
      <div className='space-y-3'>
        <Notice tone='info'>{t('Registra aquí el dinero que ya has devuelto al alumno. Se descuenta de lo cobrado en los informes.')}</Notice>
        <div className='grid grid-cols-2 gap-3'>
          <Field label='Importe' htmlFor='rf-amount'>
            <MoneyInput id='rf-amount' valueCents={amount} onChange={setAmount} />
          </Field>
          <Field label='Método' htmlFor='rf-method'>
            <NativeSelect id='rf-method' value={method} onChange={(e) => setMethod(e.target.value)}>
              {RECEIVED_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(PAYMENT_METHOD_LABEL[m])}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field label='Motivo' htmlFor='rf-reason'>
          <Input id='rf-reason' value={reason} onChange={(e) => setReason(e.target.value)} className='h-11' maxLength={200} />
        </Field>
        <Button
          className='w-full h-12 rounded-full'
          onClick={submit}
          disabled={pending || !amount || amount > creditCents || reason.trim().length < 3}
        >
          {pending && <Loader2 className='animate-spin' />} {t('Registrar devolución')}
        </Button>
      </div>
    </Sheet>
  )
}

/** Borrado de datos personales (derecho de supresión). Irreversible: se pide escribir BORRAR. */
function EraseDialog({ studentId, name, onOpenChange }: { studentId: string; name: string; onOpenChange: (o: boolean) => void }) {
  const { t } = useI18n()
  const [confirm, setConfirm] = useState('')
  const { run, pending } = useServerAction()

  async function submit() {
    const r = await run(() => eraseStudentDataAction({ id: studentId, confirm: confirm.trim() }), {
      success: 'Datos personales borrados.',
    })
    if (r?.ok) onOpenChange(false)
  }

  return (
    <Sheet open onOpenChange={(o) => !pending && onOpenChange(o)} title='Borrar datos personales' description={name}>
      <div className='space-y-3 text-sm'>
        <p>{t('Para cuando un alumno pide que se borren sus datos. Se borran para siempre:')}</p>
        <ul className='list-disc pl-5 space-y-0.5'>
          <li>{t('nombre (pasa a «Alumno borrado»), teléfono, email, objetivos y notas privadas;')}</li>
          <li>{t('datos del responsable de pago y enlace de videollamada;')}</li>
          <li>{t('notas de sus clases, mensajes de WhatsApp registrados y conexiones a la videollamada.')}</li>
        </ul>
        <p>
          {t('Se conservan, sin nombre, las fechas e importes de clases, cargos y pagos (los necesitas para tus cuentas).')}
        </p>
        <Notice tone='danger'>{t('No se puede deshacer. Las copias de seguridad de Supabase los guardan unos días más hasta que caducan.')}</Notice>
        <Field label='Escribe BORRAR para confirmar' htmlFor='erase-confirm'>
          <Input id='erase-confirm' value={confirm} onChange={(e) => setConfirm(e.target.value)} className='h-11' autoComplete='off' />
        </Field>
        <Button
          variant='destructive'
          className='w-full h-11 rounded-full'
          disabled={pending || confirm.trim() !== 'BORRAR'}
          onClick={submit}
        >
          {pending ? <Loader2 className='animate-spin' aria-hidden /> : <Trash2 aria-hidden />} {t('Borrar para siempre')}
        </Button>
      </div>
    </Sheet>
  )
}
