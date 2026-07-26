// Service worker for the Flight Instruments app.
// Strategy:
//  - Map tiles + the Leaflet library: cache-first. Once a tile is seen, it's kept
//    indefinitely so previously-viewed map areas stay visible with no connection.
//  - Everything else (the app page itself): network-first, falling back to cache
//    so the app still opens if you're offline, but picks up edits when you're online.

var CACHE_NAME = 'flight-app-cache-v2';

var STATIC_HOSTS = [
  'tile.openstreetmap.org',
  'server.arcgisonline.com',
  'cdnjs.cloudflare.com'
];

// Precached explicitly on install so the shell is guaranteed available offline
// on the very next load, rather than depending on incidental fetch timing.
var APP_SHELL = [
  'flight-instruments.html',
  'manifest.json',
  'icon-192.png',
  'icon-512.png',
  'apple-touch-icon.png'
];

self.addEventListener('install', function(event){
  event.waitUntil(
    caches.open(CACHE_NAME).then(function(cache){
      return cache.addAll(APP_SHELL);
    }).catch(function(){ /* precache is best-effort; normal fetch caching still applies */ })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function(event){
  event.waitUntil(
    caches.keys().then(function(names){
      return Promise.all(
        names.filter(function(n){ return n !== CACHE_NAME; })
             .map(function(n){ return caches.delete(n); })
      );
    }).then(function(){ return self.clients.claim(); })
  );
});

function isStaticAsset(url){
  try {
    var u = new URL(url);
    return STATIC_HOSTS.indexOf(u.hostname) !== -1;
  } catch (e){ return false; }
}

self.addEventListener('fetch', function(event){
  if (event.request.method !== 'GET') return;
  var url = event.request.url;

  if (isStaticAsset(url)){
    // cache-first: tiles/libs rarely change, and we want them available offline
    event.respondWith(
      caches.open(CACHE_NAME).then(function(cache){
        return cache.match(event.request).then(function(cached){
          if (cached) return cached;
          return fetch(event.request).then(function(resp){
            // opaque (status 0) responses happen for no-cors cross-origin tile
            // images — still cacheable and still renderable, just unreadable.
            if (resp && (resp.ok || resp.type === 'opaque')){
              cache.put(event.request, resp.clone());
            }
            return resp;
          }).catch(function(){
            return cached; // undefined -> browser shows a broken/blank tile
          });
        });
      })
    );
    return;
  }

  // app shell: network-first so updates show up when online, cache fallback offline.
  // For navigations specifically, fall back to the precached shell page if the
  // exact URL isn't in cache (e.g. opened via a bare "/" or with a query string).
  event.respondWith(
    fetch(event.request).then(function(resp){
      var copy = resp.clone();
      caches.open(CACHE_NAME).then(function(cache){ cache.put(event.request, copy); });
      return resp;
    }).catch(function(){
      return caches.match(event.request).then(function(cached){
        if (cached) return cached;
        if (event.request.mode === 'navigate'){
          return caches.match('flight-instruments.html');
        }
        return undefined;
      });
    })
  );
});
