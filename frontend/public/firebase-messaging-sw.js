importScripts(
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js"
);
importScripts(
  "https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js"
);

firebase.initializeApp({
  apiKey: "AIzaSyBEvhZ8IyFu4awuhPD19O8IFFYiACTGm_o",
  authDomain: "pinkalert-ff95a.firebaseapp.com",
  projectId: "pinkalert-ff95a",
  storageBucket: "pinkalert-ff95a.firebasestorage.app",
  messagingSenderId: "16027927678",
  appId: "1:16027927678:web:e82f0f516f3d719e40442f",
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const title = payload.notification?.title || "PinkAlert SOS";
  const options = {
    body: payload.notification?.body || "An emergency alert was received.",
    icon: "/logo.png",
    data: payload.data || {},
  };

  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const trackingUrl = event.notification.data?.trackingUrl;
  if (trackingUrl) {
    event.waitUntil(clients.openWindow(trackingUrl));
  }
});