import { redirect } from 'next/navigation'

// Los cobros se ven en un panel sobre el calendario.
export default function Page() {
  redirect('/admin?panel=cobros')
}
