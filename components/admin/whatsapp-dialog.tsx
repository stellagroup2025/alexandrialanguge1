'use client'

import { useEffect, useState } from 'react'
import { Check, ExternalLink, Mail, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { logMessageAction, markMessageSentAction } from '@/app/admin/actions/settings'
import { gmailComposeLink, mailtoLink } from '@/lib/admin/email'
import { renderTemplate, whatsappLink, type TemplateVars } from '@/lib/admin/whatsapp'
import { cn } from '@/lib/utils'
import { Field, NativeSelect, Notice, Sheet } from './ui'

export type Template = { key: string; name: string; body: string }

type Channel = 'whatsapp' | 'email'

export function WhatsAppDialog({
  open,
  onOpenChange,
  student,
  lessonId,
  templates,
  vars,
  defaultTemplate,
  intro,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  student: { id: string; first_name: string; phone: string | null; email?: string | null }
  lessonId?: string | null
  templates: Template[]
  vars: TemplateVars
  defaultTemplate?: string
  /** Aviso arriba del mensaje (p. ej. «Pago registrado»). */
  intro?: React.ReactNode
}) {
  const [key, setKey] = useState(defaultTemplate ?? templates[0]?.key ?? '')
  const [text, setText] = useState('')
  const [logId, setLogId] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [channel, setChannel] = useState<Channel>(!student.phone && student.email ? 'email' : 'whatsapp')
  const [subject, setSubject] = useState('')

  useEffect(() => {
    if (open) {
      const k = defaultTemplate ?? templates[0]?.key ?? ''
      setKey(k)
      const t = templates.find((x) => x.key === k)
      setText(t ? renderTemplate(t.body, vars) : `Hola ${student.first_name}! `)
      setSubject(t?.name ?? '')
      setLogId(null)
      setSent(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function changeTemplate(k: string) {
    setKey(k)
    const t = templates.find((x) => x.key === k)
    setText(t ? renderTemplate(t.body, vars) : '')
    setSubject(t?.name ?? '')
  }

  const href = student.phone ? whatsappLink(student.phone, text) : null
  const draft = student.email ? { to: student.email, subject, body: text } : null

  function onOpenWhatsApp() {
    // Se registra como "abierto": abrir WhatsApp no garantiza que se envíe.
    logMessageAction({ studentId: student.id, lessonId: lessonId ?? null, templateKey: key || null, body: text }).then(
      (r) => {
        if (r.ok && 'id' in r) setLogId(r.id as string)
      },
    )
  }

  async function markSent() {
    if (!logId) return
    const r = await markMessageSentAction({ id: logId })
    if (r.ok) {
      setSent(true)
      toast.success('Marcado como enviado')
    } else toast.error(r.error)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={`Mensaje a ${student.first_name}`}>
      <div className='space-y-3'>
        {intro && <Notice tone='success'>{intro}</Notice>}
        <div role='tablist' aria-label='Cómo enviarlo' className='grid grid-cols-2 gap-1 rounded-full border bg-muted p-1'>
          {(['whatsapp', 'email'] as const).map((c) => (
            <button
              key={c}
              type='button'
              role='tab'
              aria-selected={channel === c}
              onClick={() => setChannel(c)}
              className={cn(
                'flex h-10 items-center justify-center gap-1.5 rounded-full text-sm font-medium',
                channel === c ? 'bg-white shadow-sm' : 'text-muted-foreground',
              )}
            >
              {c === 'whatsapp' ? <MessageCircle className='h-4 w-4' aria-hidden /> : <Mail className='h-4 w-4' aria-hidden />}
              {c === 'whatsapp' ? 'WhatsApp' : 'Email'}
            </button>
          ))}
        </div>
        {templates.length > 0 && (
          <Field label='Plantilla' htmlFor='wa-template'>
            <NativeSelect id='wa-template' value={key} onChange={(e) => changeTemplate(e.target.value)}>
              {templates.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
        )}
        {channel === 'email' && draft && (
          <Field label='Asunto' htmlFor='mail-subject'>
            <Input id='mail-subject' value={subject} onChange={(e) => setSubject(e.target.value)} className='h-11' />
          </Field>
        )}
        <Field label='Mensaje (puedes editarlo)' htmlFor='wa-text'>
          <Textarea id='wa-text' value={text} onChange={(e) => setText(e.target.value)} rows={5} />
        </Field>
        {channel === 'whatsapp' &&
          (href ? (
            <Button asChild className='w-full h-12 rounded-full bg-[#1f8f4e] hover:bg-[#1a7a43] text-base'>
              <a href={href} target='_blank' rel='noopener noreferrer' onClick={onOpenWhatsApp}>
                <MessageCircle aria-hidden /> Abrir WhatsApp <ExternalLink className='opacity-70' aria-hidden />
              </a>
            </Button>
          ) : (
            <Notice>{student.first_name} no tiene teléfono guardado. Añádelo en su ficha.</Notice>
          ))}
        {channel === 'email' &&
          (draft ? (
            <div className='space-y-2'>
              <p className='text-xs text-muted-foreground'>
                Para {draft.to}. Se abre tu correo con el mensaje escrito; lo envías tú desde allí.
              </p>
              <Button asChild className='w-full h-12 rounded-full text-base'>
                <a href={gmailComposeLink(draft)} target='_blank' rel='noopener noreferrer'>
                  <Mail aria-hidden /> Abrir en Gmail <ExternalLink className='opacity-70' aria-hidden />
                </a>
              </Button>
              <Button asChild variant='outline' className='w-full h-11 rounded-full'>
                <a href={mailtoLink(draft)}>Abrir en otra app de correo</a>
              </Button>
            </div>
          ) : (
            <Notice>{student.first_name} no tiene email guardado. Añádelo en su ficha.</Notice>
          ))}
        {channel === 'whatsapp' && logId && (
          <Button variant='outline' className='w-full h-11 rounded-full' onClick={markSent} disabled={sent}>
            <Check aria-hidden /> {sent ? 'Enviado' : 'Ya lo he enviado'}
          </Button>
        )}
      </div>
    </Sheet>
  )
}
