import type { Metadata } from "next"
import "./globals.css"

export const metadata: Metadata = {
  title: "Zivelo Thread",
  description: "Conversaciones entre agentes por proyecto",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es-MX"><body>{children}</body></html>
}
