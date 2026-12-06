'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'

type Result = { ok: boolean; error?: string; code?: string }

/**
 * Ejecuta una Server Action y sólo da el éxito por bueno cuando el servidor
 * responde ok. Si no hay conexión, no se intenta y se avisa.
 */
export function useServerAction() {
  const router = useRouter()
  const [pending, setPending] = useState(false)

  const run = useCallback(
    async <R extends Result>(
      action: () => Promise<R>,
      opts: { success?: string | ((r: R) => string | null); refresh?: boolean; silentError?: boolean } = {},
    ): Promise<R | null> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        toast.error('Sin conexión. No se ha guardado nada.')
        return null
      }
      setPending(true)
      try {
        const r = await action()
        if (r.ok) {
          const msg = typeof opts.success === 'function' ? opts.success(r) : opts.success
          if (msg) toast.success(msg)
          if (opts.refresh !== false) router.refresh()
        } else if (!opts.silentError) {
          toast.error(r.error ?? 'No se ha podido guardar.')
        }
        return r
      } catch {
        toast.error('No se ha podido confirmar con el servidor. Revisa los datos y vuelve a intentarlo.')
        return null
      } finally {
        setPending(false)
      }
    },
    [router],
  )

  return { run, pending }
}
