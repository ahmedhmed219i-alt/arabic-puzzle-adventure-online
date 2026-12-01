const CACHE="puzzle-adventure-v27-home-navigation-fix";
const CORE=["./","./index.html","./styles.css","./app.js","./multiplayer.js","./questions.js","./manifest.json","./assets/island20.webp","./assets/island19.webp","./assets/island18.webp","./assets/island17.webp","./assets/island16.webp","./assets/island15.webp","./assets/island14.webp","./assets/island13.webp","./assets/island12.webp","./assets/island11.webp","./assets/island10.webp","./assets/island09.webp","./assets/island08.webp","./assets/island07.webp","./assets/island06.webp","./assets/island05.webp","./assets/island04.webp","./assets/island03.webp","./assets/island02.webp","./assets/boss-forest-guardian.webp","./assets/island01.webp","./assets/home-hero.webp","./icons/icon-192.png","./icons/icon-512.png"];
self.addEventListener("install",event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event=>{
  if(event.request.method!=="GET") return;
  const url=new URL(event.request.url);
  if(url.origin!==location.origin) return;
  event.respondWith(caches.match(event.request).then(cached=>cached||fetch(event.request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}
    return response;
  }).catch(()=>caches.match("./index.html"))));
});
