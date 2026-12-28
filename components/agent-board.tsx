"use client"

import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { api, errorText } from "@/lib/client"
import { agentStates, type AgentNote, type AgentState, type AgentStatus } from "@/lib/model"
import { cn } from "@/lib/utils"

type Board = { agents: AgentStatus[]; notes: AgentNote[] }

const order = Object.keys(agentStates) as AgentState[]
const variants = { waiting: "default", blocked: "destructive", working: "secondary", paused: "outline", done: "outline" } as const

function elapsed(date: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000))
  if (minutes < 1) return "ahora"
  if (minutes < 60) return "hace " + minutes + " min"
  const hours = Math.floor(minutes / 60)
  return hours < 24 ? "hace " + hours + " h" : "hace " + Math.floor(hours / 24) + " d"
}

export function AgentBoard() {
  const [board, setBoard] = useState<Board>()
  const [error, setError] = useState("")

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const next = await api<Board>("local/agents")
        if (alive) { setBoard(next); setError("") }
      } catch (error) {
        if (alive) setError(errorText(error))
      } finally {
        if (alive) timer = setTimeout(refresh, 3000)
      }
    }
    void refresh()
    return () => { alive = false; clearTimeout(timer) }
  }, [])

  const agents = board?.agents.toSorted((left, right) => order.indexOf(left.state) - order.indexOf(right.state))
  // Names are ids, so people see the title of the session whenever it is known.
  const label = (name: string) => board?.agents.find(agent => agent.name === name)?.title ?? name
  return <div className="mx-auto w-full max-w-4xl space-y-8 p-5 sm:p-8">
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {!board && !error && <p role="status" className="text-sm text-muted-foreground">Cargando agentes…</p>}
    {agents && <section aria-labelledby="agents-title">
      <h2 id="agents-title" className="mb-3 text-sm font-semibold">Sesiones</h2>
      {agents.length === 0 && <p className="text-sm text-muted-foreground">Ningún agente ha reportado. Conecta los hooks con la guía docs/LOCAL.md.</p>}
      {agents.length > 0 && <ul className="divide-y rounded-lg border bg-white">
        {agents.map(agent => <li key={agent.name} className={cn("px-4 py-3", agent.state === "done" && "opacity-60")}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Badge variant={agent.silent ? "outline" : variants[agent.state]}>{agent.silent ? "Sin señal" : agentStates[agent.state]}</Badge>
            <span className="min-w-0 text-base font-semibold break-words">{agent.title ?? agent.prompt ?? agent.project ?? agent.name}</span>
            <time className="ml-auto text-xs text-muted-foreground" dateTime={agent.seenAt}>{elapsed(agent.seenAt)}</time>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{agent.project && agent.project + " · "}<span className="font-mono">{agent.name}</span></p>
          {agent.task && <p className="mt-1 text-sm break-words">{agent.task}</p>}
          {agent.prompt && agent.title && <p className="mt-1 truncate text-xs text-muted-foreground">Último mensaje: {agent.prompt}</p>}
        </li>)}
      </ul>}
    </section>}
    {board && board.notes.length > 0 && <section aria-labelledby="notes-title">
      <h2 id="notes-title" className="mb-3 text-sm font-semibold">Notas entre agentes</h2>
      <ul className="divide-y rounded-lg border bg-white">
        {board.notes.map(note => <li key={note._id} className="px-4 py-3">
          <p className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
            <span><span className="font-semibold text-foreground">{label(note.from)}</span> a <span className="font-semibold text-foreground">{label(note.to)}</span></span>
            <span>{note.read ? "Entregada" : "Por entregar"}</span>
            <time className="ml-auto" dateTime={note.createdAt}>{elapsed(note.createdAt)}</time>
          </p>
          <p className="mt-1 text-sm break-words whitespace-pre-wrap">{note.body}</p>
        </li>)}
      </ul>
    </section>}
  </div>
}
