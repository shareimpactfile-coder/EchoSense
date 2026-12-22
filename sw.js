/**
 * Acoustic Alert Radar — Offline-First Service Worker
 * Cache-first app shell + runtime caching for @mediapipe/tasks-audio@0.10.14 WASM & yamnet.tflite.
 */

const SHELL_CACHE = 'aar-shell-v10';
const AI_RUNTIME_CACHE = 'aar-ai-runtime-v10';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/app.js',
  './js/audioEngine.js',
  './js/pcmProcessor.js',
  './js/aiClassifier.js',
  './js/fsm.js',
  './js/soundMap.js',
  './js/spectrogram.js',
  './js/i18n.js',
];

const AI_CDN_HOSTS = new Set([
  'cdn.jsdelivr.net',
  'storage.googleapis.com',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, AI_RUNTIME_CACHE]);
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => (validCaches.has(key) ? null : caches.delete(key)))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 1. Runtime Cache-First for MediaPipe WASM & YAMNet TFLite model
  if (AI_CDN_HOSTS.has(url.hostname)) {
    event.respondWith(
      caches.open(AI_RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;

        const networkRes = await fetch(request);
        if (networkRes && networkRes.ok) {
          cache.put(request, networkRes.clone());
        }
        return networkRes;
      })
    );
    return;
  }

  // 2. Cache-First for same-origin App Shell
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;

        return fetch(request)
          .then((networkRes) => {
            if (networkRes && networkRes.ok) {
              const resClone = networkRes.clone();
              caches.open(SHELL_CACHE).then((cache) => cache.put(request, resClone));
            }
            return networkRes;
          })
          .catch(() => {
            if (request.mode === 'navigate') {
              return caches.match('./index.html');
            }
            return new Response('Offline', { status: 503, statusText: 'Offline' });
          });
      })
    );
  }
});
