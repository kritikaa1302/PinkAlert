# PinkAlert --- Live SOS & Guardian Safety System

> **Status:** Working web-based prototype. Flutter mobile development is
> the next phase; it is not part of the current implementation.

## 1. Project overview

PinkAlert is a women-safety application intended to help a user trigger
an SOS and notify trusted guardians.

The current version is a **React + Vite web application** connected to a
**Node.js + Express backend** and **MongoDB**. Guardian verification and
browser push notifications use **Firebase Cloud Messaging (FCM)**. SOS
email notifications are sent by the backend.

The main flow is:

1.  The user starts an SOS from the React interface.
2.  The interface runs a confirmation/countdown flow and allows
    cancellation before activation.
3.  The frontend obtains/prepares location data where browser
    permissions and device availability allow it.
4.  The frontend sends the SOS request to the backend.
5.  The backend processes the SOS and invokes the notification services.
6.  Guardians receive email and, if they have registered a
    browser/device for push, an FCM notification.
7.  The push notification directs the guardian to open the PinkAlert
    email to view the tracking link/location details.

**Scope note:** This README distinguishes the working web prototype from
planned native-mobile features. Reliable continuous background GPS
tracking after the app is closed, offline tracking, and SMS delivery are
not claimed as completed. Twilio credentials were blank during the
described tests, so SMS was skipped.

## 2. Technology stack

  -----------------------------------------------------------------------
  Component               Technology              Purpose
  ----------------------- ----------------------- -----------------------
  Frontend                React                   User interface and SOS
                                                  interaction

  Frontend tooling        Vite                    Local development
                                                  server and build
                                                  tooling

  Backend runtime         Node.js                 Runs server-side
                                                  JavaScript

  Backend framework       Express.js              API server and routes

  Database                MongoDB                 Persists application
                                                  data

  ODM                     Mongoose                MongoDB models and
                                                  queries

  Configuration           dotenv                  Loads environment
                                                  variables

  Authentication          JSON Web Token (JWT),   Token validation and
                          bcrypt                  password hashing where
                                                  configured

  API security            CORS, Helmet,           Cross-origin
                          express-rate-limit      configuration, security
                                                  headers and rate
                                                  limiting where
                                                  configured

  Email                   Nodemailer/email        Guardian verification
                          transport               and SOS emails

  Browser push            Firebase Cloud          Delivers push
                          Messaging               notifications to
                                                  registered guardian
                                                  browsers/devices

  Server-side Firebase    firebase-admin          Sends FCM notifications
                                                  from the backend

  Public HTTPS tunnel     ngrok                   Makes the local
                                                  frontend reachable from
                                                  a guardian's separate
                                                  phone/browser

  API testing             Postman (optional)      Manually tests API
                                                  endpoints
  -----------------------------------------------------------------------

## 3. Architecture

``` text
PinkAlert user
     |
     v
React + Vite frontend (localhost:5173)
     |
     | HTTP requests using /api
     v
Vite development proxy
     |
     v
Node.js + Express backend (localhost:5000)
     |                 |                    |
     v                 v                    v
 MongoDB          Email service        Firebase Admin
                       |                    |
                       v                    v
                 Guardian inbox       Firebase Cloud Messaging
                                            |
                                            v
                                   Registered guardian browser

Guardian email link:
Guardian's phone -> public ngrok HTTPS URL -> React setup page
                                          -> backend API via Vite proxy
```

### Responsibilities

-   **React frontend:** renders the interface, controls SOS stages,
    requests browser location permission, calls backend APIs, and hosts
    the guardian setup page.
-   **Express backend:** validates requests/tokens, processes SOS
    operations, accesses MongoDB, and invokes email/Firebase
    notification services.
-   **MongoDB:** stores application data, including guardian records and
    registered FCM tokens.
-   **Firebase Web SDK:** obtains the browser's FCM token and handles
    foreground messages.
-   **Firebase Admin:** sends push notifications from the server.
-   **ngrok:** provides a temporary public HTTPS route to the local
    frontend for remote testing.

## 4. Implemented features

### 4.1 SOS interface and activation flow

The SOS interface has stages including:

-   `idle` --- no countdown is running.
-   `confirming` --- confirmation countdown is running.
-   `cancelled` --- the user cancelled before activation.
-   `active` --- the SOS activation handler has started.

The click handler starts the countdown. The user can cancel while
confirmation is in progress. When the countdown finishes, the active SOS
handler calls the backend SOS API.

A one-time guard/ref is used to avoid starting the activation handler
more than once from the frontend lifecycle. Side effects should not be
placed inside React state updater functions because React
development/Strict Mode may invoke updater logic more than once.

The frontend uses the project's SOS API utility (the exact request
contract should be checked in the current API utility/controller files).

### 4.2 Guardian verification

Guardians do not need a normal PinkAlert user login merely to enable
push notifications. The verification/setup flow is:

1.  The user adds a guardian and provides an email address.
2.  The backend sends a guardian verification email.
3.  The email contains a link to the frontend guardian setup page.
4.  The guardian opens the link on the browser/device where
    notifications should be enabled.
5.  The frontend submits the verification token to the backend.
6.  The backend validates the verification token and returns a
    short-lived push-setup JWT.
7.  The guardian grants browser notification permission.
8.  The Firebase Web SDK obtains an FCM registration token.
9.  The frontend sends the FCM token and push-setup JWT to the backend.
10. The backend validates the setup token and stores the FCM token in
    the guardian's `fcmTokens` array in MongoDB.

Relevant route handlers identified during development: -
`POST /verify/:token` --- verifies the guardian link. -
`POST /guardians/register-push` --- registers an FCM token.

The complete URL includes the route prefix mounted by the backend. Check
the route mounting in the server file before using these paths directly.

The push-setup JWT is short-lived (15 minutes) and is intended for
push-token registration, not permanent guardian login.

### 4.3 Firebase browser push notifications

Known Firebase setup: - Firebase project: `pinkalert-ff95a` - Firebase
web app: `PinkAlert Web` - Firebase web configuration and VAPID key are
supplied through frontend `VITE_FIREBASE_*` environment variables. -
Service worker: `frontend/public/firebase-messaging-sw.js` - Firebase
initialization: `frontend/src/firebase.js` - Push
registration/foreground handling:
`frontend/src/services/pushNotifications.js`

The service worker uses Firebase compat scripts version `10.14.1` to
handle background messages and notification clicks. The frontend uses
Firebase Messaging functions such as `getToken` and `onMessage`.

On the backend, `firebase-admin` is installed. The service-account file
is expected at:

``` text
backend/firebase-service-account.json
```

The backend initializes Firebase Admin using modular imports from
`firebase-admin/app` and `firebase-admin/messaging`, then sends a
notification to each saved token individually using
`getMessaging().send(...)`.

A successful test was observed with two registered tokens:

``` text
attempted: 2, sent: 2, failed: 0
```

This confirms that the tested registrations received push notifications
at that point in development.

### 4.4 SOS email notifications

The `sendSOSEmail` service: - Filters the guardian list to guardians
with an email address. - Sends one email per eligible guardian for each
invocation. - Includes emergency information supplied by the caller,
such as the user's name, latitude, longitude, accuracy and tracking
URL. - Returns a sent/failed summary.

If duplicate emails occur, check whether the SOS controller or frontend
request ran twice. The email loop itself sends once per eligible
guardian per invocation.

### 4.5 SMS status

The SMS sender checks whether Twilio configuration is present. Twilio
credentials were blank during testing, so SMS sending was skipped. A
zero SMS sent count is therefore expected in that configuration; it is
not evidence of successful SMS delivery.

## 5. Packages and software to install

### 5.1 Computer software

  -----------------------------------------------------------------------
  Tool                                Why it is needed
  ----------------------------------- -----------------------------------
  Node.js (LTS recommended)           Runs the backend and frontend
                                      development tooling

  npm                                 Installs packages and runs project
                                      scripts

  VS Code                             Code editor/debugger

  MongoDB Community Server            Local database server

  MongoDB Compass                     Optional GUI for inspecting
                                      collections and documents

  ngrok                               Exposes the local frontend through
                                      a public HTTPS URL

  Postman                             Optional manual API testing tool

  Chrome or Edge                      Browser testing, including
                                      notification permissions
  -----------------------------------------------------------------------

### 5.2 Backend npm packages

The backend dependencies identified in the project include:

``` bash
npm install express mongoose dotenv cors bcrypt jsonwebtoken helmet express-rate-limit nodemailer firebase-admin
npm install --save-dev nodemon
```

Purpose: - `express` --- API server. - `mongoose` --- MongoDB
models/queries. - `dotenv` --- environment configuration. - `cors` ---
cross-origin request configuration. - `bcrypt` --- password hashing
where used. - `jsonwebtoken` --- signs and verifies JWTs. - `helmet` ---
security headers. - `express-rate-limit` --- rate limits configured
routes. - `nodemailer` --- email delivery. - `firebase-admin` ---
server-side FCM push delivery. - `nodemon` --- restarts the backend
automatically during development.

If these dependencies are already in `backend/package.json`, run
`npm install` in the backend folder instead of reinstalling
individually.

### 5.3 Frontend npm packages

The frontend uses React/Vite and Firebase Messaging. Known packages
include:

``` bash
npm install firebase lucide-react
```

`firebase` provides the browser Firebase SDK; `lucide-react` supplies
interface icons. Check `frontend/package.json` for the complete
dependency list. If dependencies are already listed, run `npm install`
in the frontend folder.

## 6. ngrok: why it was needed

Locally, the frontend runs at approximately:

``` text
http://localhost:5173
```

and the backend at:

``` text
http://localhost:5000
```

`localhost` refers to the current computer. A guardian opening an email
on a different phone cannot open a link pointing to the developer's
`localhost`.

ngrok creates a temporary public URL and forwards requests to a local
port. We used it to expose the Vite frontend through an HTTPS address
similar to:

``` text
https://jolt-parade-tinker.ngrok-free.dev
```

This lets a guardian: 1. Receive the verification email. 2. Open its
link on their own phone/browser. 3. Load the guardian setup page running
on the developer's computer. 4. Grant notification permission and
register that browser with Firebase.

HTTPS is important because browser service workers and push
notifications generally require a secure context. `localhost` is treated
as a special secure development origin, but a remote phone needs an
HTTPS address.

ngrok is **not permanent hosting**. The local computer, frontend,
backend and tunnel must remain running. A free tunnel URL can change
when restarted, so update the environment variable used to generate
guardian links when the URL changes.

After installing ngrok and authenticating it with your own account,
start the frontend and run:

``` bash
ngrok http 5173
```

Use the HTTPS forwarding URL displayed by ngrok. Never publish your
ngrok authtoken.

### Why the backend did not need a separate public URL in this setup

The frontend is configured with:

``` env
VITE_API_URL=/api
```

The Vite development server proxies `/api` requests to the backend on
port `5000`. The guardian's browser loads the frontend through ngrok and
sends API requests to the same frontend origin; Vite forwards those
requests to Express.

This depends on the Vite proxy being configured correctly and the
backend remaining online. If API calls fail through ngrok, inspect the
Vite proxy configuration and backend logs.

## 7. Environment variables and private files

### Frontend `.env`

Location: `frontend/.env`

Known configuration shape:

``` env
VITE_API_URL=/api

VITE_FIREBASE_API_KEY=your_firebase_web_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_firebase_app_id
VITE_FIREBASE_VAPID_KEY=your_web_push_vapid_key
```

Use the actual values from the Firebase web app settings. These are
placeholders, not working credentials.

### Backend `.env`

Location: `backend/.env`

The backend configuration includes values for: - MongoDB connection
string. - Server port. - JWT secret. - Email credentials. -
`FRONTEND_URL`, `PUBLIC_FRONTEND_URL` and `BACKEND_URL` used by the
current link/configuration flow. - Twilio credentials (currently
blank/disabled in the tested setup).

Example shape only:

``` env
PORT=5000
MONGO_URI=your_mongodb_connection_string
JWT_SECRET=replace_with_a_long_random_secret

FRONTEND_URL=https://your-current-ngrok-url
PUBLIC_FRONTEND_URL=https://your-current-ngrok-url
BACKEND_URL=your_backend_base_url

EMAIL_USER=your_email_address
EMAIL_PASS=your_email_app_password

TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_PHONE_NUMBER=
```

Use the exact variable names expected by the code in your local
repository. Never put real secrets in this README.

### Firebase service account

The backend currently expects:

``` text
backend/firebase-service-account.json
```

This file grants server-side Firebase access. Keep it private and never
commit it to GitHub.

### `.gitignore`

Ensure at least the following are ignored:

``` gitignore
node_modules/
.env
.env.*
!.env.example
firebase-service-account.json
```

If credentials were ever exposed, rotate them in the relevant provider
consoles. Deleting them from the latest Git commit does not invalidate
an exposed credential.

## 8. How to run the project

Use separate VS Code terminals.

### Step 1 --- Start MongoDB

Make sure the MongoDB Community Server service is running. MongoDB
Compass can connect to a local instance commonly using:

``` text
mongodb://127.0.0.1:27017
```

Use the actual database name and connection string configured in the
backend `.env`.

### Step 2 --- Start backend

``` bash
cd backend
npm install
npm run dev
```

The backend should connect to MongoDB and listen on port `5000`.

### Step 3 --- Start frontend

``` bash
cd frontend
npm install
npm run dev
```

Open the Vite URL, commonly:

``` text
http://localhost:5173
```

### Step 4 --- Start ngrok for remote guardian testing

``` bash
ngrok http 5173
```

Copy the HTTPS URL into the backend environment variable(s) used to
generate guardian verification links. Restart the backend after editing
`.env`.

Keep the frontend, backend and ngrok processes running while testing the
remote link.

## 9. Guardian setup: complete sequence

``` text
User adds guardian email
        |
        v
Backend creates verification information
        |
        v
Email service sends verification email
        |
        v
Guardian opens public HTTPS link
        |
        v
React guardian setup page loads
        |
        v
Frontend sends verification token to backend
        |
        v
Backend validates token and returns short-lived setup JWT
        |
        v
Guardian grants browser notification permission
        |
        v
Firebase Web SDK obtains FCM registration token
        |
        v
Frontend sends FCM token + setup JWT to backend
        |
        v
Backend validates setup JWT
        |
        v
MongoDB stores token in guardian.fcmTokens
        |
        v
Guardian browser/device is registered for push
```

## 10. SOS: complete sequence

``` text
User presses SOS
        |
        v
Frontend enters confirmation/countdown stage
        |
        +---- User cancels before countdown ends
        |          |
        |          v
        |      SOS activation is cancelled
        |
        v
Countdown completes
        |
        v
Frontend starts SOS handler once
        |
        v
Frontend obtains/prepares location data
        |
        v
Frontend calls backend SOS API
        |
        v
Backend processes SOS request
        |
        +--------------------+---------------------+
        |                    |                     |
        v                    v                     v
  Save/process SOS       Send SOS email       Send Firebase push
                             |                     |
                             v                     v
                       Guardian inbox       Registered guardian
                                            browser/device
```

The exact database writes and full API URL prefixes are defined in the
repository's current route, controller and model files. Inspect those
files before documenting every request field or endpoint contract.

## 11. Testing checklist

### Local setup

-   [ ] MongoDB is running.
-   [ ] Backend starts without errors.
-   [ ] Backend connects to MongoDB.
-   [ ] Frontend starts in Vite.
-   [ ] Frontend API requests reach the backend.

### Guardian setup

-   [ ] Add a test guardian email.
-   [ ] Guardian receives verification email.
-   [ ] Link opens the current ngrok HTTPS URL.
-   [ ] Guardian setup page loads.
-   [ ] Browser permission is granted.
-   [ ] FCM token is generated.
-   [ ] Token is stored in the correct MongoDB guardian record.

### Push notifications

-   [ ] Trigger a controlled test.
-   [ ] Backend logs attempted/sent/failed token counts.
-   [ ] Guardian receives the notification.
-   [ ] Test foreground and background browser behavior.

### SOS

-   [ ] Countdown appears.
-   [ ] Cancelling before activation stops the SOS.
-   [ ] One activation creates one SOS request.
-   [ ] Correct location data reaches the backend.
-   [ ] Guardian email is received.
-   [ ] Guardian push is received.
-   [ ] Check for duplicate notifications.

Use consenting test recipients and clearly label test alerts. Do not
repeatedly trigger real emergency messages to guardians.

## 12. Known limitations and next work

These items are not confirmed as completed in the current web version:

1.  **Native mobile application:** Current user-facing app is web-based.
    Flutter is planned.
2.  **Reliable background location:** Browser geolocation is not
    equivalent to native continuous tracking when an app is closed.
    Native Android permissions and background services are needed.
3.  **Offline tracking:** GPS can calculate coordinates without mobile
    data, but transmitting them remotely requires a communication
    channel. The planned SMS-with-coordinates approach depends on
    cellular signal and SMS capability.
4.  **SMS alerts:** Twilio credentials were blank in the tested
    configuration. SMS delivery must be configured and tested.
5.  **Production hosting:** ngrok is a temporary development tunnel, not
    production hosting.
6.  **Production security:** Review authentication, authorization, rate
    limits, token expiry/revocation, secret storage, HTTPS, logging and
    personal-data handling before deployment.
7.  **Backend idempotency:** The frontend guard helps avoid duplicate
    activation from the UI, but the backend should also prevent
    duplicate notifications if the same SOS request is received more
    than once.
8.  **Real-device reliability:** Test locked-screen, background,
    low-battery, denied-permission and poor-network cases on physical
    phones.

## 13. Important files

Paths below are the important files identified during development; the
repository itself is the authority for the complete tree.

  ----------------------------------------------------------------------------------------
  File                                                 Purpose
  ---------------------------------------------------- -----------------------------------
  `frontend/src/firebase.js`                           Initializes Firebase in the browser

  `frontend/src/services/pushNotifications.js`         Gets/handles FCM registration and
                                                       foreground messages; registers
                                                       token with backend

  `frontend/public/firebase-messaging-sw.js`           Handles background push messages
                                                       and notification clicks

  `frontend/src/pages/GuardianNotificationSetup.jsx`   Guardian verification/setup page

  `backend/src/controllers/guardianController.js`      Verifies guardian links and
                                                       registers push tokens

  `backend/src/routes/guardianRoutes.js`               Guardian API routes

  `backend/src/services/sendGuardianVerification.js`   Sends guardian verification email

  `backend/src/services/sendSOSEmail.js`               Sends SOS emails

  `backend/src/services/sendSOSNotifications.js`       Initializes Firebase Admin and
                                                       sends push notifications

  `backend/src/controllers/sosController.js`           Processes SOS requests and
                                                       coordinates notification services

  `backend/.env`                                       Backend configuration and secrets

  `backend/firebase-service-account.json`              Private Firebase Admin credentials
  ----------------------------------------------------------------------------------------

## 14. Troubleshooting

**Frontend cannot reach backend** - Confirm backend is running on port
`5000`. - Confirm `VITE_API_URL=/api`. - Confirm Vite proxies `/api` to
the backend. - Restart Vite after changing frontend `.env`.

**Guardian link does not open** - Confirm ngrok is running and the URL
has not changed. - Confirm the frontend is running. - Confirm
`FRONTEND_URL`/the variable used by the email service points to the
current ngrok HTTPS URL. - Restart backend after changing its `.env`.

**Push registration fails** - Use HTTPS through ngrok or localhost
during development. - Confirm `/firebase-messaging-sw.js` is served. -
Confirm Firebase web config and VAPID key. - Check browser notification
permission. - Confirm token is saved in MongoDB.

**Firebase send fails** - Confirm `firebase-admin` is installed in
backend. - Confirm the service-account file exists at the expected local
path and belongs to the correct Firebase project. - Check Firebase Admin
initialization and the exact per-token error in backend logs.

**SMS count is zero** - Expected while Twilio credentials are blank.
Configure and test SMS separately.

**Two emails/pushes arrive for one SOS** - Check how many SOS API
requests reached the backend. - Check whether the SOS controller was
invoked more than once. - Inspect the countdown/activation effect and
one-time frontend guard. - Add backend idempotency protection.

## 15. Next phase: Flutter mobile application

The planned direction is **Flutter for Android first**, retaining the
existing Node.js/Express backend and MongoDB wherever possible.

Suggested sequence:

1.  Install Flutter and Android Studio.
2.  Create the Flutter PinkAlert project.
3.  Rebuild the SOS and guardian screens in Flutter.
4.  Connect Flutter to the existing backend APIs.
5.  Implement native location permissions and background location.
6.  Integrate Firebase Cloud Messaging on Android.
7.  Implement the emergency SMS workflow.
8.  Add network-failure handling and retry/queue behavior where
    appropriate.
9.  Test on real Android devices with screen locked, app backgrounded,
    low battery and weak/no data connection.
10. Build a signed APK for controlled testing.

The React web app can remain available as a web interface while Flutter
becomes the mobile experience.

## 16. GitHub and security checklist

-   Never commit `.env` files.
-   Never commit `firebase-service-account.json`.
-   Never commit MongoDB credentials, email app passwords, JWT secrets,
    Twilio secrets or ngrok authtokens.
-   Provide `.env.example` files with variable names and placeholders
    only.
-   Rotate any credentials that were previously exposed.
-   Avoid logging secrets, guardian contact details or sensitive
    location data.
-   Do not publish screenshots containing real guardian emails, phone
    numbers or locations.

## 17. Summary

PinkAlert currently demonstrates a web-based SOS workflow backed by
Node.js/Express and MongoDB. The implemented work includes the
React/Vite interface, guardian email verification, browser FCM
registration, Firebase Admin push delivery and SOS email notifications.
ngrok makes the local frontend reachable over HTTPS so a guardian can
complete setup from a separate phone/browser during development.

The next milestone is a Flutter mobile application with native
background location and a carefully tested emergency communication path
for poor or unavailable internet. Those mobile-specific capabilities
must be implemented and validated separately; they are not automatically
provided by the existing web prototype.
