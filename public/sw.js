self.addEventListener("push", event => {
  const notification = event.data.json()
  event.waitUntil(self.registration.showNotification("Zivelo Thread", {
    body: notification.body,
    icon: "/pwa-192.png",
    data: { url: notification.url },
  }))
})

self.addEventListener("notificationclick", event => {
  event.notification.close()
  const url = new URL(event.notification.data?.url || "/", self.location.origin)
  if (url.origin !== self.location.origin || url.pathname !== "/") return
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true })
    const existing = windows.find(client => client.url === url.href)
    if (existing) return existing.focus()
    const app = windows.find(client => new URL(client.url).origin === url.origin)
    if (app) {
      const navigated = await app.navigate(url.href)
      if (navigated) return navigated.focus()
    }
    return self.clients.openWindow(url.href)
  })())
})
