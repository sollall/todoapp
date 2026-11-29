// 引っ越し後の GitHub Pages に置く Service Worker。
// 以前の Service Worker と置き換わり、保存していたアプリのキャッシュを消して自分も登録を解除する
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const list = await self.clients.matchAll({type: 'window'});
    list.forEach((c) => c.navigate(c.url).catch(() => {}));
  })());
});
