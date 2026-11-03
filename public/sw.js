// Service worker do Instituto Legado: recebe as notificações push (api/push.ts) e abre a tela certa ao tocar.
// Não faz cache de páginas: o site continua sempre online, como antes.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
    let dados = {};
    try {
        dados = event.data ? event.data.json() : {};
    } catch {
        dados = { corpo: event.data ? event.data.text() : "" };
    }

    const titulo = dados.titulo || "Instituto Legado e Conforto";
    event.waitUntil(
        self.registration.showNotification(titulo, {
            body: dados.corpo || "",
            icon: "/icons/icon-192.png",
            badge: "/icons/badge-96.png",
            tag: dados.tag || undefined,
            data: { url: dados.url || "/" },
            vibrate: [120, 60, 120],
        })
    );
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const destino = new URL(event.notification.data?.url || "/", self.location.origin).href;

    event.waitUntil(
        (async () => {
            const abertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
            // Reaproveita uma aba/app do site já aberto em vez de abrir outra.
            for (const cliente of abertas) {
                if (new URL(cliente.url).origin === self.location.origin && "focus" in cliente) {
                    await cliente.focus();
                    if ("navigate" in cliente) await cliente.navigate(destino).catch(() => undefined);
                    return;
                }
            }
            await self.clients.openWindow(destino);
        })()
    );
});
