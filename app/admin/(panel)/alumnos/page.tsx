import { redirect } from 'next/navigation'

// Los alumnos se gestionan en un panel sobre el calendario.
export default function Page() {
  redirect('/admin?panel=alumnos')
}
