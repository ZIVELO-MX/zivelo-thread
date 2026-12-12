"use client"

import { useEffect, useState } from "react"
import { Bell } from "lucide-react"
import { Button } from "@/components/ui/button"
import { api, errorText } from "@/lib/client"

type PushState = "loading" | "unsupported" | "unconfigured" | "ready" | "enabled" | "error"

function subscriptionData(subscription: PushSubscription) {
  return {
    endpoint: subscription.endpoint,
    keys: subscription.toJSON().keys,
  }
}

export function PushSettings() {
  const [state, setState] = useState<PushState>("loading")
  const [worker, setWorker] = useState<ServiceWorkerRegistration>()
  const [publicKey, setPublicKey] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true
    async function setup() {
      if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
        setState("unsupported")
        return
      }
      try {
        const [config] = await Promise.all([
          api<{ publicKey: string | null }>("push"),
          navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }),
        ])
        const registration = await navigator.serviceWorker.ready
        const subscription = await registration.pushManager.getSubscription()
        const status = subscription
          ? await api<{ enabled: boolean }>("push", "PATCH", subscriptionData(subscription))
          : { enabled: false }
        if (!active) return
        setWorker(registration)
        setPublicKey(config.publicKey ?? undefined)
        setState(status.enabled ? "enabled" : config.publicKey ? "ready" : "unconfigured")
      } catch (error) {
        if (active) {
          setError(errorText(error))
          setState("error")
        }
      }
    }
    void setup()
    return () => { active = false }
  }, [])

  async function toggle() {
    if (!worker) return
    setBusy(true)
    setError("")
    try {
      if (state === "enabled") {
        const subscription = await worker.pushManager.getSubscription()
        if (subscription) {
          await api("push", "DELETE", subscriptionData(subscription))
          await subscription.unsubscribe()
        }
        setState(publicKey ? "ready" : "unconfigured")
      } else if (publicKey) {
        if (await Notification.requestPermission() !== "granted") {
          setError("Permite las notificaciones de Zivelo Thread en los ajustes de tu dispositivo.")
          return
        }
        const subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
        await api("push", "POST", subscriptionData(subscription))
        setState("enabled")
      }
    } catch (error) {
      setError(errorText(error))
    } finally {
      setBusy(false)
    }
  }

  return <section className="space-y-3">
    <h2 className="flex items-center gap-2 text-sm font-semibold"><Bell className="size-4 text-primary" /> Notificaciones de hilos</h2>
    <p className="text-sm text-muted-foreground">Recibe un aviso en este dispositivo cuando otra persona o su agente cree un hilo.</p>
    {state === "unsupported" && <p className="text-sm">En iPhone o iPad, agrega Zivelo Thread a la pantalla de inicio y ábrelo desde su icono. En otros dispositivos, usa un navegador compatible con notificaciones web.</p>}
    {state === "unconfigured" && <p className="text-sm">Las notificaciones aún no están configuradas en este servidor.</p>}
    {state === "loading" && <p role="status" className="text-sm">Comprobando notificaciones…</p>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {(state === "enabled" || state === "ready") && <Button type="button" variant="outline" disabled={busy} onClick={toggle}>
      {state === "enabled" ? "Desactivar en este dispositivo" : "Activar en este dispositivo"}
    </Button>}
  </section>
}
