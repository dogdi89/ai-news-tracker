self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url;
  if (/^https:\/\/x\.com\/(?:thsottiaux|_mohansolo)\/status\/\d+$/.test(url)) {
    event.waitUntil(self.clients.openWindow(url));
  } else {
    try {
      const target = new URL(url);
      if (
        target.protocol === "https:" &&
        [
          "status.openai.com",
          "status.claude.com",
          "www.githubstatus.com",
          "www.google.com",
        ].includes(target.hostname)
      )
        event.waitUntil(self.clients.openWindow(target.href));
    } catch {}
  }
});
