import { redirect } from 'next/navigation'

// La agenda es ahora la pantalla principal (/admin).
export default async function Page({ searchParams }: { searchParams: Promise<{ v?: string; d?: string }> }) {
  const { v, d } = await searchParams
  const sp = new URLSearchParams()
  if (v === 'dia' || v === 'semana' || v === 'mes') sp.set('v', v)
  if (v === 'pendientes') sp.set('panel', 'pendientes')
  if (d) sp.set('d', d)
  redirect(sp.size ? `/admin?${sp}` : '/admin')
}
