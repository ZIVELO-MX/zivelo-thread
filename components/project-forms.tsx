"use client"

import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { IconPicker } from "@/components/dashboard/icon-picker"
import { BrandColorField } from "@/components/ui/brand-color-field"
import { api, errorText } from "@/lib/client"
import { ProjectIcon } from "@/components/project-icon"
import { kodaOrange, type Project, type ProjectThread } from "@/lib/model"

export function ProjectForm({ done, cancel }: { done: (project: Project) => void; cancel: () => void }) {
  const [icon, setIcon] = useState<string | null>("thread")
  const [color, setColor] = useState(kodaOrange)
  const [name, setName] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    setBusy(true)
    setError("")
    try {
      done(await api<Project>("projects", "POST", {
        id: values.get("id"), name, githubUrl: values.get("githubUrl") || undefined, icon: icon || "thread", color,
      }))
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  return <form className="mx-auto max-w-lg space-y-4 p-6 sm:pt-10" onSubmit={create}>
    <h1 className="text-xl font-semibold">Nuevo proyecto</h1>
    <label className="block space-y-1 text-sm"><span>Nombre</span><Input name="name" required maxLength={160} value={name} onChange={event => setName(event.currentTarget.value)} /></label>
    <label className="block space-y-1 text-sm"><span>Identificador para la API</span><Input name="id" required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={64} placeholder="mi-proyecto" /></label>
    <label className="block space-y-1 text-sm"><span>Repositorio en GitHub</span><Input name="githubUrl" type="url" placeholder="https://github.com/organización/repositorio" /></label>
    <fieldset className="space-y-2"><legend className="text-sm">Ícono del proyecto</legend><IconPicker value={icon} onChange={setIcon} /></fieldset>
    <BrandColorField value={color} onChange={setColor} label="Color del proyecto" />
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">Vista previa en proyectos</p>
      <div className="flex min-h-10 items-center gap-3 px-2 text-sm font-medium">
        <ProjectIcon project={{ color, icon: icon || "thread" }} />
        <span className="truncate">{name.trim() || "Proyecto Koda"}</span>
      </div>
    </div>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex gap-2"><Button disabled={busy}>Crear proyecto</Button><Button type="button" variant="outline" onClick={cancel}>Cancelar</Button></div>
  </form>
}

export function ThreadForm({ project, existing, done, cancel }: {
  project: Project; existing: ProjectThread[]; done: (thread: ProjectThread) => void; cancel: () => void
}) {
  const [kind, setKind] = useState("topic")
  const [number, setNumber] = useState("")
  const [error, setError] = useState("")
  const [fieldError, setFieldError] = useState<{ field: string; message: string }>()
  const [busy, setBusy] = useState(false)
  const duplicate = kind === "pr" ? existing.find(thread => thread.pr === Number(number)) : undefined
  const titleError = fieldError?.field === "title" ? fieldError.message : undefined
  const numberError = fieldError?.field === "pr" ? fieldError.message : undefined

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const title = String(new FormData(form).get("title") ?? "").trim()
    const pr = kind === "pr" ? Number(number) : undefined
    setError("")
    function invalid(field: string, message: string) {
      setFieldError({ field, message })
      form.querySelector<HTMLInputElement>('[name="' + field + '"]')?.focus()
    }
    if (!title) return invalid("title", "Escribe un título para el hilo.")
    if (pr !== undefined && (!Number.isInteger(pr) || pr < 1 || pr > 2147483647)) {
      return invalid("pr", "Escribe un número de PR válido.")
    }
    if (duplicate) return invalid("pr", "Ya hay un hilo para este PR.")
    setFieldError(undefined)
    setBusy(true)
    try {
      done(await api<ProjectThread>("projects/" + project.id + "/threads", "POST", { title, pr }))
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  return <form noValidate className="mx-auto max-w-md space-y-4 p-6 sm:pt-10" onSubmit={create}>
    <h1 className="text-xl font-semibold">Nuevo hilo en {project.name}</h1>
    <Field className="gap-1.5" data-invalid={!!titleError}>
      <FieldLabel htmlFor="thread-title">Título del hilo</FieldLabel>
      <Input id="thread-title" name="title" required maxLength={160} placeholder="Estadísticas"
        aria-invalid={!!titleError} aria-describedby={titleError ? "thread-title-error" : undefined}
        onChange={() => { if (titleError) setFieldError(undefined) }} />
      {titleError && <FieldError id="thread-title-error">{titleError}</FieldError>}
    </Field>
    {project.githubUrl && <div className="space-y-1 text-sm">
      <span id="thread-kind">Tipo de hilo</span>
      <Select value={kind} onValueChange={value => { setKind(value); setFieldError(undefined); setError("") }}>
        <SelectTrigger aria-labelledby="thread-kind" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="topic">Tema</SelectItem><SelectItem value="pr">Pull request</SelectItem></SelectContent>
      </Select>
    </div>}
    {kind === "pr" && <Field className="gap-1.5" data-invalid={!!numberError}>
      <FieldLabel htmlFor="thread-pr">Número de PR</FieldLabel>
      <Input id="thread-pr" name="pr" type="number" min={1} max={2147483647} required value={number}
        aria-invalid={!!numberError} aria-describedby={numberError ? "thread-pr-error" : "thread-pr-help"}
        onChange={event => { setNumber(event.currentTarget.value); setFieldError(undefined); setError("") }} />
      <FieldDescription id="thread-pr-help">{duplicate ? "Este PR ya tiene un hilo en el proyecto." : "Se usará el repositorio de GitHub del proyecto."}</FieldDescription>
      {numberError && <FieldError id="thread-pr-error">{numberError}</FieldError>}
      {duplicate && <Button type="button" variant="outline" className="self-start" onClick={() => done(duplicate)}>Abrir hilo existente</Button>}
    </Field>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <div className="flex gap-2"><Button disabled={busy || !!duplicate}>Crear hilo</Button><Button type="button" variant="outline" onClick={cancel}>Cancelar</Button></div>
  </form>
}
