'use client'

/**
 * Piezas visuales pequeñas y reutilizables del panel.
 */
import * as React from 'react'
import { AlertTriangle, CheckCircle2, Circle, Clock, Info, XCircle } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import type { Tone } from '@/lib/admin/lesson-logic'
import { centsToInput, parseEurosToCents } from '@/lib/admin/money'
import { useI18n } from './i18n'

/** Los textos que llegan como string a estas piezas se traducen solos. */
function useTr() {
  const { t } = useI18n()
  return (v: string | undefined) => (v ? t(v) : v)
}

const TONE_CLASS: Record<Tone, string> = {
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-50 text-amber-900 border-amber-200',
  danger: 'bg-red-50 text-red-800 border-red-200',
  neutral: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  info: 'bg-sky-50 text-sky-800 border-sky-200',
}

const TONE_ICON: Record<Tone, React.ComponentType<{ className?: string }>> = {
  success: CheckCircle2,
  warning: Clock,
  danger: XCircle,
  neutral: Circle,
  info: Info,
}

/** Etiqueta de estado: color + icono + texto (nunca sólo color). */
export function StatusPill({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  const Icon = TONE_ICON[tone]
  const tr = useTr()
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        TONE_CLASS[tone],
        className,
      )}
    >
      <Icon className='h-3 w-3' aria-hidden />
      {typeof children === 'string' ? tr(children) : children}
    </span>
  )
}

export function Notice({ tone = 'warning', children }: { tone?: Tone; children: React.ReactNode }) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertTriangle
  return (
    <div className={cn('flex gap-2 rounded-lg border px-3 py-2 text-sm', TONE_CLASS[tone])}>
      <Icon className='h-4 w-4 mt-0.5 shrink-0' aria-hidden />
      <div>{children}</div>
    </div>
  )
}

export function Kpi({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: Tone }) {
  const tr = useTr()
  return (
    <div className='rounded-xl border bg-white p-3 sm:p-4'>
      <p className='text-xs sm:text-sm text-muted-foreground'>{tr(label)}</p>
      <p
        className={cn(
          'mt-1 text-lg sm:text-2xl font-semibold tabular',
          tone === 'warning' && 'text-amber-700',
          tone === 'danger' && 'text-red-700',
          tone === 'success' && 'text-emerald-700',
        )}
      >
        {value}
      </p>
      {hint && <p className='text-xs text-muted-foreground mt-0.5'>{tr(hint)}</p>}
    </div>
  )
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  const tr = useTr()
  return (
    <div className='flex flex-wrap items-end justify-between gap-3 mb-4 md:mb-6'>
      <div className='min-w-0'>
        <h1 className='text-2xl md:text-3xl font-semibold tracking-tight'>{tr(title)}</h1>
        {subtitle && <div className='text-sm text-muted-foreground mt-0.5'>{subtitle}</div>}
      </div>
      {actions && <div className='flex flex-wrap gap-2'>{actions}</div>}
    </div>
  )
}

export function Section({ title, actions, children, className }: { title: string; actions?: React.ReactNode; children: React.ReactNode; className?: string }) {
  const tr = useTr()
  return (
    <section className={cn('mt-6', className)}>
      <div className='flex items-center justify-between gap-2 mb-2'>
        <h2 className='text-base font-semibold'>{tr(title)}</h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className='rounded-xl border border-dashed bg-white/60 px-4 py-8 text-center text-sm text-muted-foreground'>{children}</div>
}

/** Diálogo que en móvil se comporta como hoja inferior (bottom sheet). */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  wide,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: React.ReactNode
  children: React.ReactNode
  /** true: mediano; 'xl': panel principal, mismo ancho y alto en ordenador (Alumnos, Cobros, Ajustes). */
  wide?: boolean | 'xl'
}) {
  const tr = useTr()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          'top-auto bottom-0 translate-y-0 max-h-[92dvh] overflow-y-auto rounded-t-2xl p-5 gap-3 grid-cols-[minmax(0,1fr)]',
          'sm:top-[50%] sm:bottom-auto sm:translate-y-[-50%] sm:rounded-2xl',
          'data-[state=open]:slide-in-from-bottom-10 sm:data-[state=open]:slide-in-from-top-[48%]',
          wide === 'xl' ? 'sm:max-w-[min(72rem,calc(100vw-3rem))] sm:h-[min(56rem,92dvh)] sm:content-start' : wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
        )}
      >
        <DialogHeader className='text-left pr-6'>
          <DialogTitle className='text-lg'>{tr(title)}</DialogTitle>
          {description ? <DialogDescription>{typeof description === 'string' ? tr(description) : description}</DialogDescription> : null}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}

/** Campo de importe en euros que trabaja internamente en céntimos. */
export function MoneyInput({
  id,
  valueCents,
  onChange,
  allowNegative,
  className,
  ...rest
}: {
  id?: string
  valueCents: number | null
  onChange: (cents: number | null) => void
  allowNegative?: boolean
  className?: string
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  const [text, setText] = React.useState(valueCents === null ? '' : centsToInput(valueCents))
  const lastExternal = React.useRef(valueCents)
  React.useEffect(() => {
    if (valueCents !== lastExternal.current && valueCents !== parseEurosToCents(text)) {
      setText(valueCents === null ? '' : centsToInput(valueCents))
    }
    lastExternal.current = valueCents
  }, [valueCents, text])
  return (
    <div className={cn('relative', className)}>
      <Input
        id={id}
        inputMode='decimal'
        autoComplete='off'
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const c = parseEurosToCents(e.target.value)
          onChange(c === null ? null : !allowNegative && c < 0 ? null : c)
        }}
        className='h-11 pr-8 tabular'
        {...rest}
      />
      <span className='pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground'>€</span>
    </div>
  )
}

export function Field({ label, htmlFor, children, hint }: { label: string; htmlFor?: string; children: React.ReactNode; hint?: string }) {
  const tr = useTr()
  return (
    <div className='space-y-1.5'>
      <label htmlFor={htmlFor} className='text-sm font-medium'>
        {tr(label)}
      </label>
      {children}
      {hint && <p className='text-xs text-muted-foreground'>{tr(hint)}</p>}
    </div>
  )
}

export function newIdempotencyKey() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

/** Select nativo con el estilo del panel (mejor en móvil que un desplegable custom). */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        'flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50',
        className,
      )}
      {...props}
    />
  ),
)
NativeSelect.displayName = 'NativeSelect'
