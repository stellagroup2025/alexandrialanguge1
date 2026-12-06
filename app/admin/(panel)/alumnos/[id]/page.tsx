import { redirect } from 'next/navigation'

// La ficha del alumno se abre como panel sobre el calendario.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/admin?alumno=${encodeURIComponent(id)}`)
}
