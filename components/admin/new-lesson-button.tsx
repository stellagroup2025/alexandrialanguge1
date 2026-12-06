'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAdminData } from './admin-data'
import { useI18n } from './i18n'
import { LessonFormDialog } from './lesson-form-dialog'

export function NewLessonButton({ date, studentId, label = 'Nueva clase' }: { date?: string; studentId?: string; label?: string }) {
  const data = useAdminData()
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button className='h-10 rounded-full' onClick={() => setOpen(true)}>
        <Plus aria-hidden /> {t(label)}
      </Button>
      {open && (
        <LessonFormDialog
          open
          onOpenChange={setOpen}
          mode='create'
          initial={studentId ? { studentId } : undefined}
          students={data.students}
          timezone={data.timezone}
          defaultDate={date}
          defaults={data.defaults}
        />
      )}
    </>
  )
}
