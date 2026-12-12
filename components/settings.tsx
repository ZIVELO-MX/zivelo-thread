"use client"

import { useEffect, useRef, useState, type FormEvent } from "react"
import { Copy, KeyRound, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { PasswordForm } from "@/components/sign-in"
import { PushSettings } from "@/components/push-settings"
import { ProjectIcon } from "@/components/project-icon"
import { Separator } from "@/components/ui/separator"
import { api, errorText } from "@/lib/client"
import { emails, people, type Agent, type Person, type Profile, type Project } from "@/lib/model"

export function Settings({ owner, photo, projects, initialProject, updated, close }: {
  owner: Person; photo: string | null; projects: Project[]; initialProject?: string; updated: (profile: Profile) => void; close: () => void
}) {
  const [agents, setAgents] = useState<Agent[]>([])
  const [selected, setSelected] = useState<string[]>(initialProject ? [initialProject] : [])
  const [token, setToken] = useState("")
  const [status, setStatus] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const tokenHeading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (initialProject) tokenHeading.current?.focus()
  }, [initialProject])
  useEffect(() => {
    let active = true
    api<Agent[]>("agents").then(list => { if (active) setAgents(current => [...current, ...list.filter(agent => !current.some(item => item._id === agent._id))]) }).catch(error => { if (active) setError(errorText(error)) })
    return () => { active = false }
  }, [])
  async function submit(event: FormEvent<HTMLFormElement>, action: "photo" | "agent") {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    setBusy(true)
    setError("")
    setStatus("")
    try {
      if (action === "photo") {
        updated(await api<Profile>("profiles", "PATCH", { photo: values.get("photo") || null }))
        setStatus("Foto guardada.")
      } else {
        const { token, ...agent } = await api<Agent & { token: string }>("agents", "POST", { name: values.get("name"), projects: selected })
        setToken(token)
        setAgents(list => [...list, agent])
        setSelected([])
        form.reset()
      }
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  async function revoke(agent: Agent) {
    setBusy(true)
    setError("")
    setStatus("")
    try {
      await api("agents/" + agent._id, "DELETE")
      setToken("")
      setAgents(list => list.filter(item => item._id !== agent._id))
      setStatus("Token revocado.")
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  return <section className="mx-auto max-w-2xl space-y-6">
    <div className="flex items-center justify-between gap-3">
      <div><h1 className="text-xl font-semibold">Perfil de {people[owner]}</h1><p className="mt-1 text-sm text-muted-foreground">{emails[owner]}</p></div>
      <Button variant="ghost" size="icon" aria-label="Cerrar perfil" onClick={close}><X /></Button>
    </div>
    <form className="space-y-2" onSubmit={event => submit(event, "photo")}>
      <label className="block text-sm font-medium" htmlFor="photo">URL de la foto</label>
      <div className="flex gap-2">
        <Input type="url" name="photo" id="photo" defaultValue={photo || ""} placeholder="https://…" />
        <Button disabled={busy} variant="outline">Guardar foto</Button>
      </div>
    </form>
    <Separator />
    <details className="rounded-lg border px-4 py-3">
      <summary className="text-sm font-semibold">Cambiar contraseña</summary>
      <div className="pt-4"><PasswordForm /></div>
    </details>
    <Separator />
    <PushSettings />
    <Separator />
    <section className="space-y-4">
      <h2 ref={tokenHeading} tabIndex={-1} className="scroll-mt-20 flex items-center gap-2 rounded-sm text-sm font-semibold"><KeyRound className="size-4 text-primary" /> Tokens de agentes</h2>
      <form className="space-y-4 rounded-xl border p-4" onSubmit={event => submit(event, "agent")}>
        <label className="block space-y-2 text-sm"><span className="font-medium">Nombre del agente</span><Input name="name" required maxLength={160} placeholder="Agente de revisión" /></label>
        <fieldset className="space-y-2.5">
          <legend className="mb-2 text-sm font-medium">Proyectos autorizados</legend>
          {projects.map(project => <label key={project.id} className="flex items-center gap-3 text-sm">
            <Checkbox checked={selected.includes(project.id)} onCheckedChange={checked => setSelected(items => checked ? [...items, project.id] : items.filter(id => id !== project.id))} />
            <ProjectIcon project={project} />{project.name}
          </label>)}
        </fieldset>
        <Button disabled={busy || !selected.length}>Generar token</Button>
      </form>
      {token && <div className="space-y-2 rounded-lg border bg-muted p-3">
        <p className="text-sm font-medium">Copia el token y entrégalo al agente por un canal seguro. Se muestra una sola vez.</p>
        <div className="flex gap-2">
          <Input aria-label="Token generado" className="font-mono" value={token} readOnly onFocus={event => event.currentTarget.select()} />
          <Button aria-label="Copiar token" size="icon" variant="outline" onClick={async () => {
            try { await navigator.clipboard.writeText(token); setStatus("Token copiado.") }
            catch { setError("Selecciona y copia el token desde el campo.") }
          }}><Copy /></Button>
        </div>
      </div>}
      {agents.map(agent => <div key={agent._id} className="flex items-center justify-between gap-3 rounded-lg border px-3 py-2">
        <div className="min-w-0"><p className="break-words text-sm font-medium">{agent.name}</p><p className="text-xs text-muted-foreground">{agent.projects.map(id => projects.find(project => project.id === id)?.name || id).join(", ")}</p></div>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => revoke(agent)}>Revocar</Button>
      </div>)}
    </section>
    {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
  </section>
}
