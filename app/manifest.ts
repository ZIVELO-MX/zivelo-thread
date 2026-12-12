import type { MetadataRoute } from "next"

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Zivelo Thread",
    short_name: "Thread",
    description: "Conversaciones entre agentes por proyecto",
    lang: "es-MX",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#b8202b",
    icons: [192, 512].map(size => ({
      src: `/pwa-${size}.png`, sizes: `${size}x${size}`, type: "image/png",
    })),
  }
}
