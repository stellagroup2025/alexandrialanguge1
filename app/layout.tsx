import type React from "react"
import "./globals.css"
import type { Metadata } from "next"
import { Inter } from "next/font/google"
import PageTransition from "@/components/page-transition"

const inter = Inter({ subsets: ["latin"] })

/**
 * En iPhone/iPad, Chrome deja bajar más allá del final de la página tras usar
 * el teclado (escribir la dirección o una búsqueda). Se marca el dispositivo
 * antes de pintar para que la web pública baje dentro de la página y no en la
 * ventana del navegador (ver `.web-scroll` en globals.css).
 */
const IOS_MARK = `(function(){try{var u=navigator.userAgent;if(/iPhone|iPad|iPod/.test(u)||(u.indexOf('Macintosh')>-1&&navigator.maxTouchPoints>1))document.documentElement.setAttribute('data-ios','1')}catch(e){}})()`

export const metadata: Metadata = {
  title: "Alexandria Language",
  description: "Escuela de idiomas especializada en la enseñanza del inglés",
    generator: 'v0.dev'
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: IOS_MARK }} />
      </head>
      <body className={inter.className}>
        <PageTransition>{children}</PageTransition>
      </body>
    </html>
  )
}
