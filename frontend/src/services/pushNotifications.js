
import { getToken, onMessage } from "firebase/messaging";
import { getFirebaseMessaging } from "../firebase";
import { apiRequest } from "../utils/api";

export async function enablePushNotifications(pushSetupToken) {
    if (!("Notification" in window)) {
        throw new Error("Notifications are not supported.");
    }

    const permission = await Notification.requestPermission();

    if (permission !== "granted") {
        throw new Error("Notification permission was denied.");
    }

    const messaging = await getFirebaseMessaging();

    if (!messaging) {
        throw new Error("Firebase messaging is unavailable.");
    }

    const registration = await navigator.serviceWorker.register(
        "/firebase-messaging-sw.js"
    );

    const fcmToken = await getToken(messaging, {
        vapidKey: import.meta.env.VITE_FIREBASE_VAPID_KEY,
        serviceWorkerRegistration: registration
    });

    if (!fcmToken) {
        throw new Error("Could not generate notification token.");
    }

   await apiRequest("/guardians/register-push", {
    method: "POST",
    body: JSON.stringify({
        pushSetupToken,
        fcmToken
    })
});

    return true;
}

export async function listenForForegroundNotifications(callback) {
    const messaging = await getFirebaseMessaging();

    if (!messaging) return () => {};

    return onMessage(messaging, callback);
}
