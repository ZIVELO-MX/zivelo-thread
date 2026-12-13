import { sendNotification, WebPushError } from "web-push"
import { z } from "zod"
import { people, type Person } from "./model"
import { store } from "./store"

export const pushEndpoint = z.string().max(2048).refine(value => {
  try {
    const url = new URL(value)
    // Only browser-operated push services may receive server-side requests.
    const host = url.hostname
    return value === url.href && url.protocol === "https:" && !url.port &&
      !url.username && !url.password && !url.hash && (
        host === "fcm.googleapis.com" ||
        host === "updates.push.services.mozilla.com" ||
        host === "push.services.mozilla.com" ||
        host.endsWith(".push.apple.com") ||
        host === "notify.windows.com" || host.endsWith(".notify.windows.com")
      )
  } catch { return false }
}, "Proveedor de notificaciones no compatible")

export const pushInput = z.object({
  endpoint: pushEndpoint,
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
})

export function pushConfig() {
  const { WEB_PUSH_PUBLIC_KEY: publicKey, WEB_PUSH_PRIVATE_KEY: privateKey, WEB_PUSH_SUBJECT: subject } = process.env
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null
}

export async function notifyNewThread(event: {
  owner: Person; agent?: string; projectId: string; projectName: string; threadId: string; title: string
}) {
  const vapidDetails = pushConfig()
  if (!vapidDetails) return
  const { subscriptions } = await store()
  const query = new URLSearchParams({ project: event.projectId, thread: event.threadId })
  const destination = event.projectName + "/" + event.title
  const author = people[event.owner]
  const body = event.agent
    ? `${author} agregó un hilo en ${destination} con su agente ${event.agent}`
    : `${author} agregó un hilo en ${destination}`
  const payload = JSON.stringify({ body, url: "/?" + query })
  const cursor = subscriptions.find({ owner: { $ne: event.owner } })
  for await (const subscription of cursor) {
    if (!pushEndpoint.safeParse(subscription.endpoint).success) continue
    try {
      await sendNotification(subscription, payload, { vapidDetails, TTL: 3600, timeout: 4000 })
    } catch (error) {
      if (error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410)) {
        await subscriptions.deleteOne({ endpoint: subscription.endpoint, updatedAt: subscription.updatedAt })
      } else {
        console.error("No se pudo entregar una notificación de hilo")
      }
    }
  }
}
