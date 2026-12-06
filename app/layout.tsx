import type React from "react"
import "./globals.css"
import type { Metadata } from "next"
import { Inter } from "next/font/google"
import PageTransition from "@/components/page-transition"
import DiagOverlay from "@/components/diag-overlay"

const inter = Inter({ subsets: ["latin"] })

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
    <html lang="es">
      <body className={inter.className}>
        <PageTransition>{children}</PageTransition>
        {/* Temporal: sólo se ve con ?diag=1 */}
        <DiagOverlay />
      </body>
    </html>
  )
}
