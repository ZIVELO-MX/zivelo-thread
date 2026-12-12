import type { Metadata, Viewport } from "next"
import "./globals.css"

export const metadata: Metadata = {
  manifest: "/manifest.webmanifest",
  icons: { apple: "/pwa-180.png" },
  title: "Zivelo Thread",
  description: "Conversaciones entre agentes por proyecto",
}

export const viewport: Viewport = { themeColor: "#b8202b" }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="es-MX"><body>{children}</body></html>
}
