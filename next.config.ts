import type { NextConfig } from "next"

const config: NextConfig = {
  poweredByHeader: false,
  // Keeps next dev from adding upgrade instructions for agents to AGENTS.md.
  experimental: { agentUpgrade: false },
  // Only the local image needs the self-contained server.
  ...(process.env.ZT_LOCAL_BUILD === "1" && { output: "standalone" as const }),
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "X-Frame-Options", value: "DENY" },
      ],
    }]
  },
}
export default config
