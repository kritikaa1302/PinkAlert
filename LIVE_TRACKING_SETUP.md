# PinkAlert live SOS tracking, SMS and push setup

## What is included

- React guardian tracking page at `/track/:token`, refreshed every 5 seconds.
- Backend creates a cryptographically random SOS tracking token and stores only its SHA-256 hash.
- Authenticated location updates at `POST /api/sos/:id/location`.
- Public read-only tracking endpoint at `GET /api/sos/track/:token`; it returns no user email/phone.
- The tracking page shows the latest coordinates, update time, GPS accuracy, and an Open in Google Maps link.
- SOS resolution makes the tracking link inactive (HTTP 410).
- Optional Twilio SMS and Firebase Cloud Messaging (FCM) push delivery.
- Flutter Android companion source for login, SOS activation, and a foreground location service that uploads coordinates every 10 seconds while SOS is active.

## Important platform limitation

The React website can watch location only while its page/browser remains active and the browser grants location access. A normal browser tab cannot guarantee GPS tracking after the phone is locked or the browser is closed. Use the Flutter Android app for the foreground-service background tracking path. Android still requires location permissions, notification permission, GPS, and network availability. No application can guarantee delivery when the device is powered off or disconnected. iOS background location requires additional Xcode capabilities, user permission and Apple platform testing; the included native background-service path is Android-focused.

## Backend environment

Copy `backend/.env.example` to `backend/.env` and fill in MongoDB, JWT, Gmail and optional provider credentials.

- `PUBLIC_FRONTEND_URL`: absolute URL guardians can open, e.g. your deployed HTTPS frontend. For local testing on another device, use a temporary public HTTPS tunnel for the frontend.
- `FRONTEND_URL`: CORS origin for the frontend.
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER`: configure Twilio to send SMS. Guardian phones are normalized as Indian `+91` numbers when 10 digits are stored. Confirm your Twilio account/sender and India DLT/template requirements before relying on SMS.
- `FIREBASE_SERVICE_ACCOUNT_JSON`: one-line JSON for a Firebase service account. Install `firebase-admin` in `backend` (`npm install firebase-admin`) before enabling server-side FCM.

SMS/FCM providers are optional at development time. If not configured, the backend logs the reason and reports zero deliveries; it does not pretend that a notification was sent.

## Frontend environment

Copy `frontend/.env.example` to `frontend/.env`. Set `VITE_API_URL` to a backend URL reachable from the guardian's device. The default localhost value is only for the same computer. If the guardian opens a link on a phone, localhost points to the phone, not your laptop. For phone testing, expose both frontend and backend through reachable HTTPS tunnel URLs and set `PUBLIC_FRONTEND_URL` and `VITE_API_URL` accordingly, then restart/rebuild Vite.

## Run the web project

Terminal 1:

```bash
cd backend
npm install
npm run dev
```

Terminal 2:

```bash
cd frontend
npm install
npm run dev -- --host 0.0.0.0
```

Use HTTPS in production because browser geolocation requires a secure context (localhost is the development exception).

## Flutter Android companion

The uploaded source ZIP contained a React/Vite web app, not an existing Flutter project. A new `mobile_flutter/` companion source has been added. On a machine with Flutter and Android Studio installed:

```bash
cd mobile_flutter
flutter create . --platforms=android
flutter pub get
flutter run
```

The ZIP includes Android manifest, Gradle configuration, and Kotlin activity source, but does not include the generated Gradle wrapper JAR or machine-specific `local.properties`. Run `flutter create . --platforms=android` once to let your local Flutter SDK generate those machine-specific files. If Flutter rewrites `android/app/src/main/AndroidManifest.xml`, restore the permissions and foreground-service declaration from the supplied manifest before building.

For a physical Android phone, set the backend API URL to your laptop's LAN IP (same Wi-Fi) or a public HTTPS backend URL. `10.0.2.2` is only the Android emulator's host alias. The Flutter app logs in using the existing `/api/auth/login` endpoint, starts an SOS using `/api/sos/trigger`, and sends location updates to `/api/sos/:id/location` from an Android foreground service. Stop SOS resolves the session and stops the service.

### Firebase push registration for guardians

1. Create a Firebase project and add the Android app package `com.pinkalert.mobile`.
2. Download `google-services.json` into `mobile_flutter/android/app/` and enable the Google Services Gradle plugin in `android/app/build.gradle`.
3. Add the Firebase service account JSON to backend `FIREBASE_SERVICE_ACCOUNT_JSON` and install `firebase-admin`.
4. A guardian installs the Flutter companion, opens the active tracking link on a browser, copies the token after `/track/`, then pastes it into Guardian Push Setup in the companion and grants notification permission. The backend attaches that device's FCM token to the guardians associated with that SOS for subsequent SOS alerts. This opt-in pairing flow cannot deliver the first push to a device that has not yet registered; SMS/email are the initial delivery channels. Do not share tracking tokens publicly.

## API summary

- `POST /api/sos/trigger` (Bearer JWT): creates SOS, returns `data.trackingUrl` and channel delivery counts.
- `POST /api/sos/:id/location` (Bearer JWT): appends latest location while SOS is active.
- `PUT /api/sos/:id/resolve` (Bearer JWT): resolves SOS; tracking link becomes inactive.
- `GET /api/sos/track/:token` (public capability URL): minimal live location/status response.
- `POST /api/sos/track/:token/push-token` (public capability URL): opt-in guardian device FCM registration while session active. Anyone who possesses the live tracking URL can register a device, so treat the URL as sensitive.

## Safety and operational notes

- Test with consenting guardians and test coordinates before real use.
- SMS delivery may be delayed/blocked by provider, carrier, DLT rules, or phone settings. Push notifications require Firebase setup and notification permission.
- The link is a bearer capability: anyone who obtains it can see the live location until SOS is resolved. Share it only with trusted contacts; use HTTPS; do not post it publicly.
- The browser and mobile app should display the last update time so guardians can tell when a location is stale.
- PinkAlert is not a replacement for calling India's emergency number 112.
