'use client'

import { useEffect, useState } from 'react'
import { Check, ExternalLink, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { logMessageAction, markMessageSentAction } from '@/app/admin/actions/settings'
import { renderTemplate, whatsappLink, type TemplateVars } from '@/lib/admin/whatsapp'
import { Field, NativeSelect, Notice, Sheet } from './ui'

export type Template = { key: string; name: string; body: string }

export function WhatsAppDialog({
  open,
  onOpenChange,
  student,
  lessonId,
  templates,
  vars,
  defaultTemplate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  student: { id: string; first_name: string; phone: string | null }
  lessonId?: string | null
  templates: Template[]
  vars: TemplateVars
  defaultTemplate?: string
}) {
  const [key, setKey] = useState(defaultTemplate ?? templates[0]?.key ?? '')
  const [text, setText] = useState('')
  const [logId, setLogId] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    if (open) {
      const k = defaultTemplate ?? templates[0]?.key ?? ''
      setKey(k)
      const t = templates.find((x) => x.key === k)
      setText(t ? renderTemplate(t.body, vars) : `Hola ${student.first_name}! `)
      setLogId(null)
      setSent(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function changeTemplate(k: string) {
    setKey(k)
    const t = templates.find((x) => x.key === k)
    setText(t ? renderTemplate(t.body, vars) : '')
  }

  if (!student.phone) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange} title='WhatsApp'>
        <Notice>{student.first_name} no tiene teléfono guardado. Añádelo en su ficha.</Notice>
      </Sheet>
    )
  }

  const href = whatsappLink(student.phone, text)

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
    <Sheet open={open} onOpenChange={onOpenChange} title={`WhatsApp · ${student.first_name}`} description={student.phone}>
      <div className='space-y-3'>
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
        <Field label='Mensaje (puedes editarlo)' htmlFor='wa-text'>
          <Textarea id='wa-text' value={text} onChange={(e) => setText(e.target.value)} rows={5} />
        </Field>
        <Button asChild className='w-full h-12 rounded-full bg-[#1f8f4e] hover:bg-[#1a7a43] text-base'>
          <a href={href} target='_blank' rel='noopener noreferrer' onClick={onOpenWhatsApp}>
            <MessageCircle aria-hidden /> Abrir WhatsApp <ExternalLink className='opacity-70' aria-hidden />
          </a>
        </Button>
        {logId && (
          <Button variant='outline' className='w-full h-11 rounded-full' onClick={markSent} disabled={sent}>
            <Check aria-hidden /> {sent ? 'Enviado' : 'Ya lo he enviado'}
          </Button>
        )}
      </div>
    </Sheet>
  )
}
