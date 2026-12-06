import type { Metadata } from 'next'
import { Bloques } from '@/components/prueba/bloques'

export const metadata: Metadata = { title: 'Prueba 5', robots: { index: false, follow: false } }

export default function Page() {
  return <Bloques n='5' desc='motor de la web (Next) sin cabecera' />
}
