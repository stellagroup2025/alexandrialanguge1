'use client'

import { useState } from 'react'
import { UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StudentFormDialog } from './student-form-dialog'

export function NewStudentButton({ timezone, defaults }: { timezone: string; defaults: { priceCents: number; durationMin: number } }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button className='h-10 rounded-full' onClick={() => setOpen(true)}>
        <UserPlus aria-hidden /> Nuevo alumno
      </Button>
      {open && <StudentFormDialog open onOpenChange={setOpen} timezone={timezone} defaults={defaults} />}
    </>
  )
}
