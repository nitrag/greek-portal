/* Push notifications for the installed app. Hand-written: no offline caching. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "New notification", body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "New notification";
  const tasks = [
    self.registration.showNotification(title, {
      body: data.body || "",
      icon: "/api/branding/icon/192",
      badge: "/api/branding/icon/192",
      tag: data.tag || undefined,
      renotify: !!data.tag,
      data: { url: data.url || "/notifications" },
    }),
  ];
  if (typeof data.badge === "number" && self.navigator.setAppBadge) {
    tasks.push((data.badge > 0 ? self.navigator.setAppBadge(data.badge) : self.navigator.clearAppBadge()).catch(() => {}));
  }
  event.waitUntil(Promise.all(tasks));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin && "focus" in w) {
          return w.focus().then((c) => (c && "navigate" in c ? c.navigate(url) : undefined));
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

/** The app asks to close notifications about something the member just opened (tag = thread/photo/event). */
self.addEventListener("message", (event) => {
  const d = event.data || {};
  if (d.type === "close-tag" && d.tag) {
    event.waitUntil(
      self.registration.getNotifications({ tag: d.tag }).then((list) => list.forEach((n) => n.close())),
    );
  }
  if (d.type === "badge" && typeof d.count === "number" && self.navigator.setAppBadge) {
    event.waitUntil((d.count > 0 ? self.navigator.setAppBadge(d.count) : self.navigator.clearAppBadge()).catch(() => {}));
  }
});
