import { cn } from '@/lib/utils'
import { studentColor, type StudentColor } from '@/lib/admin/student-colors'

/** Clases de cada color: bloque del calendario (fondo, borde, texto) y punto. */
export const STUDENT_COLOR_CLASS: Record<StudentColor, { block: string; dot: string }> = {
  blue: { block: 'bg-blue-100 border-blue-200 text-blue-950', dot: 'bg-blue-500' },
  sky: { block: 'bg-sky-100 border-sky-200 text-sky-950', dot: 'bg-sky-500' },
  cyan: { block: 'bg-cyan-100 border-cyan-200 text-cyan-950', dot: 'bg-cyan-500' },
  teal: { block: 'bg-teal-100 border-teal-200 text-teal-950', dot: 'bg-teal-500' },
  lime: { block: 'bg-lime-100 border-lime-200 text-lime-950', dot: 'bg-lime-500' },
  yellow: { block: 'bg-yellow-100 border-yellow-200 text-yellow-950', dot: 'bg-yellow-400' },
  orange: { block: 'bg-orange-100 border-orange-200 text-orange-950', dot: 'bg-orange-500' },
  pink: { block: 'bg-pink-100 border-pink-200 text-pink-950', dot: 'bg-pink-500' },
  fuchsia: { block: 'bg-fuchsia-100 border-fuchsia-200 text-fuchsia-950', dot: 'bg-fuchsia-500' },
  violet: { block: 'bg-violet-100 border-violet-200 text-violet-950', dot: 'bg-violet-500' },
  indigo: { block: 'bg-indigo-100 border-indigo-200 text-indigo-950', dot: 'bg-indigo-500' },
  stone: { block: 'bg-stone-200 border-stone-300 text-stone-900', dot: 'bg-stone-500' },
}

/** Clases del bloque de un alumno en el calendario. */
export function studentBlockClass(student: { id: string; color?: string | null }) {
  return STUDENT_COLOR_CLASS[studentColor(student)].block
}

/** Punto con el color del alumno (listas y filtros). */
export function StudentDot({ student, className }: { student: { id: string; color?: string | null }; className?: string }) {
  return <span aria-hidden className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', STUDENT_COLOR_CLASS[studentColor(student)].dot, className)} />
}
