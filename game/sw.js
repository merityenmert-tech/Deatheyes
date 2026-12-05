const CACHE_NAME = 'deahteyes-v6';
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/main.js',
  './js/game/Game.js',
  './js/game/Renderer.js',
  './js/game/Car.js',
  './js/game/Track.js',
  './js/game/Physics.js',
  './js/game/AI.js',
  './js/game/Camera.js',
  './js/game/Particles.js',
  './js/ui/UI.js',
  './js/ui/HUD.js',
  './js/ui/TouchControls.js',
  './js/audio/Audio.js',
  './js/data/cars.js',
  './js/data/tracks.js',
  './js/data/save.js',
  './js/utils/math.js',
  './js/utils/geo.js',
  './js/game/City.js',
  './js/game/Explore.js',
  './js/game/ExploreCity.js',
  './js/game/Pickups.js',
  './js/game/People.js',
  './js/lib/GLTFLoader.js',
  './js/lib/SkeletonUtils.js',
  './js/lib/BufferGeometryUtils.js',
  './assets/models/Rogue.glb',
  './assets/models/Rogue_Hooded.glb',
  './assets/models/Barbarian.glb',
  './assets/models/Mage.glb',
  './assets/models/Knight.glb',
  './js/audio/DriveRig.js',
  './js/game/Showroom.js',
  './js/data/extras.js',
  './js/lib/three.module.js',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)));
    self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // Network-first so a cache-version bump never serves stale JS/CSS when online.
    try {
      const res = await fetch(req, { cache: 'no-cache' });
      if (res && res.ok) cache.put(req, res.clone());
      return res;
    } catch (err) {
      const cached = await cache.match(req, { ignoreSearch: true });
      if (cached) return cached;
      if (req.mode === 'navigate') {
        const fallback = await cache.match('./index.html');
        if (fallback) return fallback;
      }
      throw err;
    }
  })());
});
