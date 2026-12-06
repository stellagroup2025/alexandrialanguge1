import { cn } from '@/lib/utils'
import { studentColor, type StudentColor } from '@/lib/admin/student-colors'

/**
 * Clases de cada color. Fondo pastel (`block`) con una franja viva a la izquierda
 * (`bar`) que ayuda a distinguir dos pasteles vecinos; `dot` es el punto de las
 * listas y `swatch` la muestra del selector. Los tonos están repartidos por todo
 * el círculo de color: con sólo azules y violetas en pastel no se distinguían.
 * El nombre interno (el que se guarda) no siempre coincide con el tono: `sky` es
 * arena, `teal` es verde y `cyan` es turquesa.
 */
export const STUDENT_COLOR_CLASS: Record<StudentColor, { block: string; bar: string; dot: string; swatch: string }> = {
  blue: { block: 'bg-blue-200 border-blue-300 text-blue-950', bar: 'border-l-blue-500', dot: 'bg-blue-500', swatch: 'bg-blue-200 border-blue-500' },
  orange: { block: 'bg-orange-200 border-orange-300 text-orange-950', bar: 'border-l-orange-500', dot: 'bg-orange-500', swatch: 'bg-orange-200 border-orange-500' },
  lime: { block: 'bg-lime-200 border-lime-300 text-lime-950', bar: 'border-l-lime-500', dot: 'bg-lime-500', swatch: 'bg-lime-200 border-lime-500' },
  fuchsia: { block: 'bg-fuchsia-300 border-fuchsia-400 text-fuchsia-950', bar: 'border-l-fuchsia-600', dot: 'bg-fuchsia-500', swatch: 'bg-fuchsia-300 border-fuchsia-600' },
  yellow: { block: 'bg-yellow-200 border-yellow-300 text-yellow-950', bar: 'border-l-yellow-500', dot: 'bg-yellow-400', swatch: 'bg-yellow-200 border-yellow-500' },
  cyan: { block: 'bg-teal-200 border-teal-300 text-teal-950', bar: 'border-l-teal-500', dot: 'bg-teal-500', swatch: 'bg-teal-200 border-teal-500' },
  pink: { block: 'bg-rose-200 border-rose-300 text-rose-950', bar: 'border-l-rose-400', dot: 'bg-rose-400', swatch: 'bg-rose-200 border-rose-400' },
  violet: { block: 'bg-violet-200 border-violet-300 text-violet-950', bar: 'border-l-violet-500', dot: 'bg-violet-500', swatch: 'bg-violet-200 border-violet-500' },
  stone: { block: 'bg-stone-300 border-stone-400 text-stone-950', bar: 'border-l-stone-600', dot: 'bg-stone-500', swatch: 'bg-stone-300 border-stone-600' },
  sky: { block: 'bg-[#ecd9b9] border-[#dcc296] text-stone-950', bar: 'border-l-[#a8763e]', dot: 'bg-[#b98a52]', swatch: 'bg-[#ecd9b9] border-[#a8763e]' },
  teal: { block: 'bg-green-200 border-green-300 text-green-950', bar: 'border-l-green-600', dot: 'bg-green-600', swatch: 'bg-green-200 border-green-600' },
  indigo: { block: 'bg-indigo-200 border-indigo-300 text-indigo-950', bar: 'border-l-indigo-800', dot: 'bg-indigo-800', swatch: 'bg-indigo-200 border-indigo-800' },
}

/** Fondo, borde y texto del color de un alumno (bloques y círculo de iniciales). */
export function studentBlockClass(student: { id: string; color?: string | null }) {
  return STUDENT_COLOR_CLASS[studentColor(student)].block
}

/** Bloque del calendario: lo anterior más la franja viva a la izquierda. */
export function studentCalendarClass(student: { id: string; color?: string | null }) {
  const c = STUDENT_COLOR_CLASS[studentColor(student)]
  return cn(c.block, 'border-l-4', c.bar)
}

/** Punto con el color del alumno (listas y filtros). */
export function StudentDot({ student, className }: { student: { id: string; color?: string | null }; className?: string }) {
  return <span aria-hidden className={cn('inline-block h-2.5 w-2.5 shrink-0 rounded-full', STUDENT_COLOR_CLASS[studentColor(student)].dot, className)} />
}
