import { cn } from '@/lib/utils'
import { studentColor, type StudentColor } from '@/lib/admin/student-colors'

/**
 * Clases de cada color: bloque del calendario (fondo, borde, texto) y punto.
 * Colores sólidos que se distinguen por tono y también por claridad (unos
 * oscuros con texto blanco, otros vivos con texto oscuro): en pastel, el azul,
 * el celeste, el añil y el violeta se confundían.
 */
export const STUDENT_COLOR_CLASS: Record<StudentColor, { block: string; dot: string }> = {
  blue: { block: 'bg-blue-600 border-blue-700 text-white', dot: 'bg-blue-600' },
  sky: { block: 'bg-sky-300 border-sky-400 text-sky-950', dot: 'bg-sky-300' },
  cyan: { block: 'bg-cyan-500 border-cyan-600 text-cyan-950', dot: 'bg-cyan-500' },
  teal: { block: 'bg-teal-800 border-teal-900 text-white', dot: 'bg-teal-800' },
  lime: { block: 'bg-lime-400 border-lime-500 text-lime-950', dot: 'bg-lime-400' },
  yellow: { block: 'bg-yellow-300 border-yellow-400 text-yellow-950', dot: 'bg-yellow-300' },
  orange: { block: 'bg-orange-400 border-orange-500 text-orange-950', dot: 'bg-orange-400' },
  pink: { block: 'bg-pink-300 border-pink-400 text-pink-950', dot: 'bg-pink-300' },
  fuchsia: { block: 'bg-fuchsia-500 border-fuchsia-600 text-fuchsia-950', dot: 'bg-fuchsia-500' },
  violet: { block: 'bg-violet-600 border-violet-700 text-white', dot: 'bg-violet-600' },
  indigo: { block: 'bg-indigo-950 border-indigo-950 text-white', dot: 'bg-indigo-950' },
  stone: { block: 'bg-stone-500 border-stone-600 text-white', dot: 'bg-stone-500' },
}

/** Clases del bloque de un alumno en el calendario. */
export function studentBlockClass(student: { id: string; color?: string | null }) {
  return STUDENT_COLOR_CLASS[studentColor(student)].block
}

/** Punto con el color del alumno (listas y filtros). */
export function StudentDot({ student, className }: { student: { id: string; color?: string | null }; className?: string }) {
  return <span aria-hidden className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', STUDENT_COLOR_CLASS[studentColor(student)].dot, className)} />
}
