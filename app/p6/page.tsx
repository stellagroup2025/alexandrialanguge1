import type { Metadata } from 'next'
import Header from '@/components/header'
import { Bloques } from '@/components/prueba/bloques'

export const metadata: Metadata = { title: 'Prueba 6', robots: { index: false, follow: false } }

export default function Page() {
  return (
    <>
      <Header />
      <Bloques n='6' desc='motor de la web (Next) con la cabecera real' />
    </>
  )
}
