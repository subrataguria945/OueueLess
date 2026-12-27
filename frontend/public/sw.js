/* QueueLess Web Push Service Worker */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};

  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      const text = event.data.text();
      payload = { body: text };
    }
  }

  const title = payload.title || "QueueLess Update";
  const targetUrl =
    payload.url ||
    payload.link ||
    (payload.data && (payload.data.url || payload.data.link)) ||
    "/";

  const options = {
    body: payload.body || payload.message || "You have a new queue notification.",
    icon: payload.icon || "/favicon.png",
    badge: payload.badge || "/favicon.png",
    tag: payload.tag || `queueless-${Date.now()}`,
    renotify: payload.renotify !== undefined ? Boolean(payload.renotify) : true,
    requireInteraction: Boolean(payload.requireInteraction),
    data: {
      ...(payload.data && typeof payload.data === "object" ? payload.data : {}),
      url: targetUrl,
    },
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      self.clients
        .matchAll({ type: "window", includeUncontrolled: true })
        .then((windowClients) => {
          for (const client of windowClients) {
            if (client.url.startsWith(self.location.origin)) {
              client.postMessage({ type: "QL_PUSH_RECEIVED", payload });
            }
          }
        }),
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const rawUrl =
    (event.notification.data &&
      (event.notification.data.url || event.notification.data.link)) ||
    "/";

  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windowClients) => {
        for (const client of windowClients) {
          if (client.url.startsWith(self.location.origin) && "focus" in client) {
            if ("navigate" in client && client.url !== targetUrl) {
              return client.navigate(targetUrl).then((navigated) => {
                if (navigated && "focus" in navigated) return navigated.focus();
                return client.focus();
              });
            }
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});
