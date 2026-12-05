import { redirect } from 'next/navigation'

// Los ajustes se abren en un panel sobre el calendario.
export default function Page() {
  redirect('/admin?panel=ajustes')
}
