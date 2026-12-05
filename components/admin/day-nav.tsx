'use client'

import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

/** Selector de día/periodo: anterior · hoy · siguiente · fecha concreta. */
export function DayNav({
  basePath,
  prev,
  next,
  today,
  current,
  extraParams,
  label = 'Hoy',
}: {
  basePath: string
  prev: string
  next: string
  today: string
  current: string
  extraParams?: Record<string, string>
  label?: string
}) {
  const router = useRouter()
  const href = (d: string) => {
    const p = new URLSearchParams({ ...(extraParams ?? {}), d })
    return `${basePath}?${p.toString()}`
  }
  return (
    <div className='flex items-center gap-1.5'>
      <Button variant='outline' size='icon' className='h-10 w-10 rounded-full' onClick={() => router.push(href(prev))} aria-label='Anterior'>
        <ChevronLeft />
      </Button>
      <Button
        variant={current === today ? 'secondary' : 'outline'}
        className='h-10 rounded-full px-4'
        onClick={() => router.push(href(today))}
      >
        {label}
      </Button>
      <Button variant='outline' size='icon' className='h-10 w-10 rounded-full' onClick={() => router.push(href(next))} aria-label='Siguiente'>
        <ChevronRight />
      </Button>
      <input
        type='date'
        aria-label='Ir a una fecha'
        value={current}
        onChange={(e) => e.target.value && router.push(href(e.target.value))}
        className='h-10 rounded-full border border-input bg-white px-3 text-sm'
      />
    </div>
  )
}
