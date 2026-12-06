'use client'

import { useEffect } from 'react'
import { RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/components/admin/i18n'

/** Error al cargar el panel (p. ej. la base de datos no responde). Nunca se oculta. */
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useI18n()
  useEffect(() => {
    console.error(error)
  }, [error])
  return (
    <div className='mx-auto max-w-md p-6 text-center space-y-3' role='alert'>
      <h1 className='text-lg font-semibold'>{t('No se ha podido cargar el panel')}</h1>
      <p className='text-sm text-muted-foreground'>
        {t('Puede ser un corte momentáneo de conexión con la base de datos. No se ha perdido nada: vuelve a intentarlo.')}
      </p>
      {error.digest && <p className='text-xs text-muted-foreground'>{t('Referencia: {ref}', { ref: error.digest })}</p>}
      <Button onClick={reset} className='h-11 rounded-full'>
        <RotateCcw aria-hidden /> {t('Reintentar')}
      </Button>
    </div>
  )
}
