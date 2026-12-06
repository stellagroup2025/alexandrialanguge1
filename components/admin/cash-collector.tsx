'use client'

import { useEffect, useState } from 'react'
import { Check, ExternalLink, Loader2, MessageCircle, Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { markCashSummarySentAction, saveCashCollectorAction } from '@/app/admin/actions/settings'
import { formatCents } from '@/lib/admin/money'
import { whatsappDesktopLink, whatsappLink, whatsappWebLink } from '@/lib/admin/whatsapp'
import { Field, Notice, Sheet } from './ui'
import { useServerAction } from './use-server-action'

/** Ajustes → quién recoge el efectivo. */
export function CashCollectorForm({ name, phone }: { name: string | null; phone: string | null }) {
  const { run, pending } = useServerAction()
  const [n, setN] = useState(name ?? '')
  const [p, setP] = useState(phone ?? '')
  return (
    <form
      aria-label='Quién recoge el efectivo'
      className='rounded-xl border bg-white p-4 space-y-3'
      onSubmit={(e) => {
        e.preventDefault()
        run(() => saveCashCollectorAction({ name: n, phone: p }), { success: 'Guardado.' })
      }}
    >
      <p className='text-sm text-muted-foreground'>
        Si los pagos en efectivo los recoge otra persona, cada fin de mes el panel te avisa para mandarle por WhatsApp lo que tiene que
        recibir de cada alumno.
      </p>
      <div className='grid gap-3 sm:grid-cols-2'>
        <Field label='Quién lo recoge' htmlFor='cash-name'>
          <Input id='cash-name' value={n} onChange={(e) => setN(e.target.value)} maxLength={80} className='h-11' />
        </Field>
        <Field label='Teléfono (WhatsApp)' htmlFor='cash-phone'>
          <Input id='cash-phone' type='tel' value={p} onChange={(e) => setP(e.target.value)} maxLength={30} className='h-11' />
        </Field>
      </div>
      <Button type='submit' className='h-11 rounded-full' disabled={pending}>
        {pending && <Loader2 className='animate-spin' aria-hidden />} Guardar
      </Button>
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
