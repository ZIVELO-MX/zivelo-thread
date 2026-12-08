"use client"

import { useId, useState, type FormEvent, type ReactNode } from "react"
import { api, errorText } from "@/lib/client"
import type { Session } from "@/lib/model"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ZiveloBrand } from "@/components/zivelo-mark"

function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return <main className="grid min-h-dvh place-items-center bg-muted px-4 py-12">
    <section className="w-full max-w-sm rounded-2xl border bg-white p-7 shadow-sm">
      <div className="mb-6"><ZiveloBrand /></div>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      {children}
    </section>
  </main>
}

function PasswordField({ label, error, ...props }: {
  label: string
  error?: string
} & Omit<React.ComponentProps<typeof Input>, "type" | "id">) {
  const id = useId()
  return <Field className="gap-1.5" data-invalid={!!error}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Input {...props} id={id} type="password" required maxLength={512}
      aria-invalid={error ? true : undefined} aria-describedby={error ? id + "-error" : undefined} />
    {error && <FieldError id={id + "-error"}>{error}</FieldError>}
  </Field>
}

export function SignIn({ signedIn }: { signedIn: (session: Session) => void }) {
  const [passwordError, setPasswordError] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const { username, password } = Object.fromEntries(new FormData(form))
    setError("")
    if (!password) {
      setPasswordError("Escribe tu contraseña.")
      form.querySelector<HTMLInputElement>('[name="password"]')?.focus()
      return
    }
    setPasswordError("")
    const identity = String(username ?? "").trim()
    if (!identity) {
      setError("Escribe tu usuario o correo de Zivelo.")
      form.querySelector<HTMLInputElement>('[name="username"]')?.focus()
      return
    }
    setBusy(true)
    const account = identity.includes("@") ? { email: identity } : { username: identity }
    try { signedIn(await api<Session>("session", "POST", { ...account, password })) }
    catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  return <AuthCard title="Iniciar sesión">
    <form noValidate className="mt-5 space-y-4" onSubmit={login}>
      <Field className="gap-1.5">
        <FieldLabel htmlFor="login-username">Usuario o correo de Zivelo</FieldLabel>
        <Input id="login-username" name="username" autoComplete="username"
          autoCapitalize="none" spellCheck={false} required maxLength={254} />
      </Field>
      <PasswordField label="Contraseña" name="password" autoComplete="current-password"
        error={passwordError} onChange={() => setPasswordError("")} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button className="w-full" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</Button>
    </form>
  </AuthCard>
}

export function PasswordForm({ initial = false, updated }: { initial?: boolean; updated?: (session: Session) => void }) {
  const [error, setError] = useState("")
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const { currentPassword, newPassword, confirmation } = Object.fromEntries(new FormData(form))
    setSaved(false)
    setError("")
    function invalid(field: string, message: string) {
      setFieldError({ field, message })
      form.querySelector<HTMLInputElement>('[name="' + field + '"]')?.focus()
    }
    if (!initial && !currentPassword) return invalid("currentPassword", "Escribe tu contraseña actual.")
    if (typeof newPassword !== "string" || newPassword.length < 12) {
      return invalid("newPassword", "Escribe una contraseña de al menos 12 caracteres.")
    }
    if (newPassword !== confirmation) return invalid("confirmation", "Las contraseñas nuevas no coinciden.")
    setFieldError(null)
    setBusy(true)
    try {
      const session = await api<Session>("session", "PATCH", { currentPassword, newPassword })
      form.reset()
      setSaved(true)
      updated?.(session)
    } catch (error) { setError(errorText(error)) }
    finally { setBusy(false) }
  }
  function feedback(field: string) {
    return {
      error: fieldError?.field === field ? fieldError.message : undefined,
      onChange: () => setFieldError(current => current?.field === field ? null : current),
    }
  }
  return <form noValidate className="space-y-4" onSubmit={update}>
    {!initial && <PasswordField label="Contraseña actual" name="currentPassword" autoComplete="current-password" {...feedback("currentPassword")} />}
    <PasswordField label="Nueva contraseña" name="newPassword" autoComplete="new-password" minLength={12} {...feedback("newPassword")} />
    <PasswordField label="Confirma la nueva contraseña" name="confirmation" autoComplete="new-password" minLength={12} {...feedback("confirmation")} />
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {saved && <p role="status" className="text-sm">Contraseña actualizada.</p>}
    <Button disabled={busy}>{busy ? "Guardando…" : "Guardar contraseña"}</Button>
  </form>
}

export function InitialPassword({ updated, signedOut }: { updated: (session: Session) => void; signedOut: () => void }) {
  const [error, setError] = useState("")
  return <AuthCard title="Elige tu contraseña">
    <p className="mb-5 mt-2 text-sm text-muted-foreground">Entraste con la contraseña inicial. Crea una contraseña de al menos 12 caracteres para activar tu perfil.</p>
    <PasswordForm initial updated={updated} />
    {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
    <Button type="button" variant="ghost" className="mt-3" onClick={async () => {
      try { await api("session", "DELETE"); signedOut() }
      catch (error) { setError(errorText(error)) }
    }}>Volver al inicio de sesión</Button>
  </AuthCard>
}
