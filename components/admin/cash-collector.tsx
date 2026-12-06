'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Check, ExternalLink, Loader2, MessageCircle, Pencil, Trash2, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { markCashSummarySentAction, saveCashCollectorAction } from '@/app/admin/actions/settings'
import { formatCents } from '@/lib/admin/money'
import { whatsappDesktopLink, whatsappLink, whatsappWebLink } from '@/lib/admin/whatsapp'
import { Field, Notice, Sheet } from './ui'
import { usePanelLinks } from './panel-sheet'
import { useServerAction } from './use-server-action'

/** «+34628994282» → «+34 628 99 42 82» (sólo para mostrarlo). */
function formatPhone(e164: string) {
  const m = /^\+34(\d{3})(\d{2})(\d{2})(\d{2})$/.exec(e164)
  return m ? `+34 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : e164
}

/** Ajustes → quién recoge el efectivo: se ve lo guardado y se edita aparte. */
export function CashCollectorForm({ name, phone }: { name: string | null; phone: string | null }) {
  const { run, pending } = useServerAction()
  const links = usePanelLinks()
  const saved = name && phone ? { name, phone } : null
  const [editing, setEditing] = useState(!saved)
  const [justSaved, setJustSaved] = useState(false)
  const [n, setN] = useState(name ?? '')
  const [p, setP] = useState(phone ?? '')

  if (saved && !editing) {
    return (
      <div className='rounded-xl border bg-white p-4 space-y-3' aria-label='Quién recoge el efectivo' role='group'>
        <div className='flex flex-wrap items-start justify-between gap-3'>
          <div className='flex min-w-0 items-center gap-3'>
            <span className='flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700'>
              <Wallet className='h-5 w-5' aria-hidden />
            </span>
            <div className='min-w-0'>
              <p className='font-semibold truncate'>{saved.name}</p>
              <p className='text-sm text-muted-foreground tabular'>WhatsApp {formatPhone(saved.phone)}</p>
            </div>
          </div>
          <span role='status' className='inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700'>
            <Check className='h-3.5 w-3.5' aria-hidden /> {justSaved ? 'Guardado' : 'Activo'}
          </span>
        </div>
        <p className='text-sm text-muted-foreground'>
          Cada fin de mes te avisaremos en el calendario para mandarle el resumen del efectivo. También puedes enviarlo ya desde{' '}
          <Link href={links.panel('cobros', { efectivo: '1' })} scroll={false} className='font-medium text-primary underline'>
            Cobros
          </Link>
          .
        </p>
        <div className='flex flex-wrap gap-2'>
          <Button
            variant='outline'
            className='h-10 rounded-full'
            onClick={() => {
              setN(saved.name)
              setP(formatPhone(saved.phone))
              setEditing(true)
            }}
          >
            <Pencil aria-hidden /> Editar
          </Button>
          <Button
            variant='ghost'
            className='h-10 rounded-full text-red-700 hover:text-red-800'
            disabled={pending}
            onClick={async () => {
              if (!window.confirm(`¿Quitar a ${saved.name}? Dejarás de recibir el aviso de fin de mes.`)) return
              const r = await run(() => saveCashCollectorAction({ name: '', phone: '' }), { success: 'Quitado.' })
              if (r?.ok) {
                setN('')
                setP('')
                setEditing(true)
              }
            }}
          >
            <Trash2 aria-hidden /> Quitar
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form
      aria-label='Quién recoge el efectivo'
      className='rounded-xl border bg-white p-4 space-y-3'
      onSubmit={async (e) => {
        e.preventDefault()
        const r = await run(() => saveCashCollectorAction({ name: n, phone: p }), { success: 'Guardado.' })
        if (r?.ok) {
          setJustSaved(true)
          setEditing(false)
        }
      }}
    >
      <p className='text-sm text-muted-foreground'>
        Si los pagos en efectivo los recoge otra persona, cada fin de mes el panel te avisa para mandarle por WhatsApp lo que tiene que
        recibir de cada alumno.
      </p>
      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Quién lo recoge' htmlFor='cash-name'>
          <Input id='cash-name' value={n} onChange={(e) => setN(e.target.value)} maxLength={80} className='h-11' required />
        </Field>
        <Field label='Teléfono (WhatsApp)' htmlFor='cash-phone'>
          <Input id='cash-phone' type='tel' value={p} onChange={(e) => setP(e.target.value)} maxLength={30} className='h-11' required />
        </Field>
      </div>
      <div className='flex flex-wrap gap-2'>
        <Button type='submit' className='h-11 rounded-full' disabled={pending}>
          {pending ? <Loader2 className='animate-spin' aria-hidden /> : <Check aria-hidden />} {saved ? 'Guardar cambios' : 'Guardar'}
        </Button>
        {saved && (
          <Button type='button' variant='outline' className='h-11 rounded-full' disabled={pending} onClick={() => setEditing(false)}>
            Cancelar
          </Button>
        )}
      </div>
    </form>
  )
}

/** Cobros → «Enviar resumen a X»: abre WhatsApp con el resumen ya escrito. */
export function CashSummaryButton({
  collectorName,
  collectorPhone,
  text,
  totalCents,
  unfinished,
  defaultOpen,
}: {
  collectorName: string
  collectorPhone: string
  text: string
  totalCents: number
  /** Clases sin finalizar de alumnos en efectivo: aún no salen en el resumen. */
  unfinished: number
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(!!defaultOpen)
  return (
    <>
      <Button className='h-10 rounded-full' onClick={() => setOpen(true)}>
        <Wallet aria-hidden /> Enviar resumen a {collectorName}
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title={`Resumen de efectivo para ${collectorName}`}>
        {open && (
          <CashSummaryComposer
            collectorPhone={collectorPhone}
            initialText={text}
            totalCents={totalCents}
            unfinished={unfinished}
          />
        )}
      </Sheet>
    </>
  )
}

function CashSummaryComposer({
  collectorPhone,
  initialText,
  totalCents,
  unfinished,
}: {
  collectorPhone: string
  initialText: string
  totalCents: number
  unfinished: number
}) {
  const { run, pending } = useServerAction()
  const [text, setText] = useState(initialText)
  const [opened, setOpened] = useState(false)
  const [sent, setSent] = useState(false)
  const [mobile, setMobile] = useState(true)
  useEffect(() => {
    setMobile(window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent))
  }, [])

  return (
    <div className='space-y-3'>
      {unfinished > 0 && (
        <Notice tone='warning'>
          Hay {unfinished} {unfinished === 1 ? 'clase' : 'clases'} sin finalizar de alumnos que pagan en efectivo. No salen en el resumen
          hasta que las finalices.
        </Notice>
      )}
      <p className='text-sm'>
        Total a recibir: <span className='font-semibold tabular'>{formatCents(totalCents)}</span>
      </p>
      <Field label='Mensaje (puedes editarlo)' htmlFor='cash-text'>
        <Textarea id='cash-text' value={text} onChange={(e) => setText(e.target.value)} rows={10} />
      </Field>
      <Button asChild className='w-full h-12 rounded-full bg-[#1f8f4e] hover:bg-[#1a7a43] text-base'>
        <a
          href={mobile ? whatsappLink(collectorPhone, text) : whatsappWebLink(collectorPhone, text)}
          target='_blank'
          rel='noopener noreferrer'
          onClick={() => setOpened(true)}
        >
          <MessageCircle aria-hidden /> {mobile ? 'Abrir WhatsApp' : 'Abrir en WhatsApp Web'} <ExternalLink className='opacity-70' aria-hidden />
        </a>
      </Button>
      {!mobile && (
        <Button asChild variant='outline' className='w-full h-11 rounded-full'>
          <a href={whatsappDesktopLink(collectorPhone, text)} onClick={() => setOpened(true)}>
            Abrir en la app de WhatsApp del ordenador
          </a>
        </Button>
      )}
      {opened && (
        <Button
          variant='outline'
          className='w-full h-11 rounded-full'
          disabled={sent || pending}
          onClick={async () => {
            const r = await run(() => markCashSummarySentAction(), { success: 'Marcado como enviado' })
            if (r?.ok) setSent(true)
          }}
        >
          <Check aria-hidden /> {sent ? 'Enviado' : 'Ya lo he enviado'}
        </Button>
      )}
    </div>
  )
}
