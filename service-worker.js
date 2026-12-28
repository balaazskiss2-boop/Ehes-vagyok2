// Firebase betöltése
importScripts(
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"
);

importScripts(
  "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js"
);

// Firebase beállítások
firebase.initializeApp({
  apiKey: "AIzaSyC0ek7w9HCdQ_BniebULsyHZB0ctsbB7Lo",
  authDomain: "ehes-vagyok.firebaseapp.com",
  projectId: "ehes-vagyok",
  storageBucket: "ehes-vagyok.firebasestorage.app",
  messagingSenderId: "1037154375440",
  appId: "1:1037154375440:web:e881ce8b3dc6b676927795"
});

// Push értesítések kezelése
const messaging = firebase.messaging();

// Telepítés
self.addEventListener("install", event => {
  event.waitUntil(self.skipWaiting());
});

// Aktiválás
self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

// Hálózati kérések kezelése
self.addEventListener("fetch", event => {
  if (event.request.method === "GET") {
    event.respondWith(
      fetch(event.request).catch(() =>
        caches.match(event.request)
      )
    );
  }
});
