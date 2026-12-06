'use client'

import { useEffect, useState } from 'react'
import { Check, ExternalLink, Mail, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { logMessageAction, markMessageSentAction } from '@/app/admin/actions/settings'
import { gmailComposeLink, mailtoLink } from '@/lib/admin/email'
import { renderTemplate, whatsappDesktopLink, whatsappLink, whatsappWebLink, type TemplateVars } from '@/lib/admin/whatsapp'
import { cn } from '@/lib/utils'
import { useI18n } from './i18n'
import { Field, NativeSelect, Notice, Sheet } from './ui'

export type Template = { key: string; name: string; body: string }

export type MessageStudent = { id: string; first_name: string; phone: string | null; email?: string | null }

type Channel = 'whatsapp' | 'email'

type ComposerProps = {
  student: MessageStudent
  lessonId?: string | null
  templates: Template[]
  vars: TemplateVars
  defaultTemplate?: string
  /** Aviso arriba del mensaje (p. ej. «Pago registrado»). */
  intro?: React.ReactNode
}

export function WhatsAppDialog({
  open,
  onOpenChange,
  ...props
}: ComposerProps & {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const { t } = useI18n()
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('Mensaje a {name}', { name: props.student.first_name })}>
      {open && <MessageComposer {...props} />}
    </Sheet>
  )
}

/**
 * Mensaje con plantilla, por WhatsApp (wa.me) o email (Gmail u otra app). Nunca
 * envía nada: abre la app con el texto escrito y lo registra como «abierto».
 * Para cambiar de alumno, montarlo con otra `key`.
 */
export function MessageComposer({ student, lessonId, templates, vars, defaultTemplate, intro }: ComposerProps) {
  const { t } = useI18n()
  const initial = templates.find((x) => x.key === (defaultTemplate ?? templates[0]?.key))
  const [key, setKey] = useState(initial?.key ?? '')
  const [text, setText] = useState(initial ? renderTemplate(initial.body, vars) : `Hola ${student.first_name}! `)
  const [subject, setSubject] = useState(initial?.name ?? '')
  const [logId, setLogId] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const [channel, setChannel] = useState<Channel>(!student.phone && student.email ? 'email' : 'whatsapp')
  // Móvil: wa.me abre la app. Ordenador: WhatsApp Web directo (sin la pantalla previa de wa.me).
  const [mobile, setMobile] = useState(true)
  useEffect(() => {
    setMobile(window.matchMedia('(pointer: coarse)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent))
  }, [])

  function changeTemplate(k: string) {
    setKey(k)
    const tpl = templates.find((x) => x.key === k)
    setText(tpl ? renderTemplate(tpl.body, vars) : '')
    setSubject(tpl?.name ?? '')
  }

  const href = student.phone ? (mobile ? whatsappLink(student.phone, text) : whatsappWebLink(student.phone, text)) : null
  const draft = student.email ? { to: student.email, subject, body: text } : null

  function logOpened(via: 'whatsapp_link' | 'email_link') {
    // Se registra como "abierto": abrir la app no garantiza que se envíe.
    logMessageAction({ studentId: student.id, lessonId: lessonId ?? null, templateKey: key || null, body: text, channel: via }).then((r) => {
      if (r.ok && 'id' in r) setLogId(r.id as string)
      else if (!r.ok) toast.error(t('No se ha podido guardar en el historial: {error}', { error: t(r.error) }))
    })
  }

  async function markSent() {
    if (!logId) return
    const r = await markMessageSentAction({ id: logId })
    if (r.ok) {
      setSent(true)
      toast.success(t('Marcado como enviado'))
    } else toast.error(t(r.error))
  }

  return (
    <div className='space-y-3'>
      {intro && <Notice tone='success'>{intro}</Notice>}
      <div role='tablist' aria-label={t('Cómo enviarlo')} className='grid grid-cols-2 gap-1 rounded-full border bg-muted p-1'>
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
            {templates.map((tpl) => (
              <option key={tpl.key} value={tpl.key}>
                {tpl.name}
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
        <Textarea id='wa-text' value={text} onChange={(e) => setText(e.target.value)} rows={6} />
      </Field>
      {channel === 'whatsapp' &&
        (href && student.phone ? (
          <div className='space-y-2'>
            <Button asChild className='w-full h-12 rounded-full bg-[#1f8f4e] hover:bg-[#1a7a43] text-base'>
              <a href={href} target='_blank' rel='noopener noreferrer' onClick={() => logOpened('whatsapp_link')}>
                <MessageCircle aria-hidden /> {mobile ? t('Abrir WhatsApp') : t('Abrir en WhatsApp Web')}{' '}
                <ExternalLink className='opacity-70' aria-hidden />
              </a>
            </Button>
            {!mobile && (
              <Button asChild variant='outline' className='w-full h-11 rounded-full'>
                <a href={whatsappDesktopLink(student.phone, text)} onClick={() => logOpened('whatsapp_link')}>
                  {t('Abrir en la app de WhatsApp del ordenador')}
                </a>
              </Button>
            )}
          </div>
        ) : (
          <Notice>{t('{name} no tiene teléfono guardado. Añádelo en su ficha.', { name: student.first_name })}</Notice>
        ))}
      {channel === 'email' &&
        (draft ? (
          <div className='space-y-2'>
            <p className='text-xs text-muted-foreground'>
              {t('Para {to}. Se abre tu correo con el mensaje escrito; lo envías tú desde allí.', { to: draft.to })}
            </p>
            <Button asChild className='w-full h-12 rounded-full text-base'>
              <a href={gmailComposeLink(draft)} target='_blank' rel='noopener noreferrer' onClick={() => logOpened('email_link')}>
                <Mail aria-hidden /> {t('Abrir en Gmail')} <ExternalLink className='opacity-70' aria-hidden />
              </a>
            </Button>
            <Button asChild variant='outline' className='w-full h-11 rounded-full'>
              <a href={mailtoLink(draft)} onClick={() => logOpened('email_link')}>
                {t('Abrir en otra app de correo')}
              </a>
            </Button>
          </div>
        ) : (
          <Notice>{t('{name} no tiene email guardado. Añádelo en su ficha.', { name: student.first_name })}</Notice>
        ))}
      {logId && (
        <Button variant='outline' className='w-full h-11 rounded-full' onClick={markSent} disabled={sent}>
          <Check aria-hidden /> {sent ? t('Enviado') : t('Ya lo he enviado')}
        </Button>
      )}
    </div>
  )
}
