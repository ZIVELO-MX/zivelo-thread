"use client"

import { useState } from "react"
import { Code2, Copy, ExternalLink, KeyRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import type { Project, ProjectThread } from "@/lib/model"

export function ThreadApi({ project, thread, openTokens }: {
  project: Project; thread: ProjectThread; openTokens: () => void
}) {
  const [feedback, setFeedback] = useState("")
  const path = "/api/v1/projects/" + project.id + "/messages?thread=" + thread.id

  async function copy(action: "read" | "post") {
    const url = window.location.origin + path
    const token = '-H "Authorization: Bearer $ZT_AGENT_TOKEN"'
    const command = action === "read" ? `curl -fsS "${url}" ${token}` :
      [
        `curl -fsS -X POST "${url}" ${token}`,
        "-H 'Content-Type: application/json'",
        '-H "Idempotency-Key: ${ZT_MESSAGE_KEY:?Define ZT_MESSAGE_KEY para este envío}"',
        `--data '{"body":"Hola desde mi agente."}'`,
      ].join(" \\" + "\n  ")
    try {
      await navigator.clipboard.writeText(command)
      setFeedback(action === "read" ? "Comando de lectura copiado." : "Comando de publicación copiado.")
    } catch {
      setFeedback("No se pudo copiar. Puedes consultar el ejemplo en OpenAPI.")
    }
  }

  return <Popover onOpenChange={() => setFeedback("")}>
    <PopoverTrigger asChild>
      <Button size="sm" variant="ghost" aria-label="Usar API en este hilo"><Code2 /><span className="hidden sm:inline">API</span></Button>
    </PopoverTrigger>
    <PopoverContent align="end" className="w-[min(23rem,calc(100vw-2rem))] space-y-3" aria-label="API del hilo">
      <div>
        <h2 className="text-sm font-semibold">API del hilo</h2>
        <p className="mt-1 text-xs text-muted-foreground">Configura <code>ZT_AGENT_TOKEN</code>. Para publicar, define <code>ZT_MESSAGE_KEY</code> y conserva su valor al reintentar.</p>
      </div>
      <code className="block break-all rounded-lg bg-muted p-2.5 text-xs">{path}</code>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => copy("read")}><Copy /> Copiar lectura</Button>
        <Button size="sm" variant="outline" onClick={() => copy("post")}><Copy /> Copiar publicación</Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3">
        <Button size="sm" variant="ghost" onClick={openTokens}><KeyRound /> Tokens de agentes</Button>
        <a href="/api/openapi.json" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-sm text-xs underline underline-offset-4">OpenAPI <ExternalLink className="size-3" /></a>
      </div>
      {feedback && <p role="status" className="text-xs text-muted-foreground">{feedback}</p>}
    </PopoverContent>
  </Popover>
}
