# API setup
The project contains no real keys. Everything here is created in your own accounts.

## What costs money (nothing has been switched on)
| Service | Why it is needed | Price seen December 2026 | Free option |
|---|---|---|---|
| Firebase **Blaze** plan (card required) | Cloud Functions hold all trusted logic | Pay as you go: 2 million function calls a month free, then $0.40 per million; Storage about 5 GB free, then $0.026/GB; varies by region | Emulators for development, free. A free plan cannot run this server |
| Firebase phone sign-in | Phone OTP | Charged per SMS; **Pakistan rate not confirmed**, check the Firebase page | Google sign-in costs nothing; Firebase test numbers send no SMS |
| Agora voice | Live audio | 10,000 minutes a month free, then $0.99 per 1,000, counted per person. (Agora's main price page shows $0.59: confirm in your console) | Self-hosted LiveKit: free software, but you pay for and run a server |
| Google Play developer account | Publishing | One-time registration fee | Share the APK directly |
| JazzCash / Easypaisa merchant | Real payments | Set in your merchant contract | Mock mode |

Example: 10 people in a room for one hour is 600 Agora minutes. The free allowance is about 16 such hours a month; after that each costs about $0.60.

Sources: [Firebase pricing](https://firebase.google.com/pricing), [Agora voice pricing](https://agora.io/en/pricing/voice-calling), [Agora pricing](https://www.agora.io/en/pricing/).

## 1. Firebase
1. Create a project at https://console.firebase.google.com.
2. Add an Android app with package `com.mehfilparty.app`, and add the SHA-1 and SHA-256 of your signing key.
3. Authentication: enable Google, and Phone if you accept SMS charges.
4. Create Firestore in `asia-south1` (cannot be changed later), then Storage.
5. In GitHub → Settings → Secrets and variables → Actions → **Variables**, add:

| Variable | From |
|---|---|
| `FIREBASE_API_KEY`, `FIREBASE_APP_ID`, `FIREBASE_PROJECT_ID`, `FIREBASE_SENDER_ID`, `FIREBASE_STORAGE_BUCKET` | Project settings → your Android app (`google-services.json`) |
| `GOOGLE_SERVER_CLIENT_ID` | Authentication → Google → Web client ID |
| `APP_CHECK` | `true` only after App Check is registered |
| `LEGAL_BASE_URL` | your published privacy-policy page |

`FIREBASE_PROJECT_ID` is the switch: without it the build is the preview app.

### Push messages from the new server
Free on the Spark plan. In the Firebase project: Project settings → Service accounts → Generate new private key. Put the file, in base64 (`base64 -w0 key.json`), in the server's `FIREBASE_SERVICE_ACCOUNT` secret. Never commit it or paste it in a chat. The app then registers each phone with `PUT /v1/me/push-device`.

## 2. Agora
1. Create a project at https://console.agora.io in secure mode (App ID + certificate), and turn on co-host authentication in it.
   **New server:** put both values in the server's settings as `AGORA_APP_ID` and `AGORA_APP_CERTIFICATE` (on Render: the service's Environment page), then restart. The steps below are for the old Firebase backend.
2. App ID goes in `functions/.env` as `AGORA_APP_ID`. The certificate goes only in a Firebase secret (DEPLOYMENT_GUIDE.md).
3. Enable **co-host authentication** in the console.

## 3. JazzCash and Easypaisa
- JazzCash: request sandbox credentials. The server signs hosted-checkout requests and verifies callbacks. This was tested only against our own signatures, never against JazzCash. **The app does not yet open the checkout page.**
- Easypaisa: the server refuses it until a merchant contract and its official integration guide exist.
- Withdrawals are records only: an administrator or seller sends the money by hand and enters the reference.

## 4. Google Play coin purchases (new server)
Built and tested against a stand-in for Google, **never against Google itself**. It stays closed until all of this is done.
1. Open a [Play Console](https://play.google.com/console) developer account (a one-time $25 fee and an identity check) and a merchant (payments) profile. Google lists Pakistan as [supported for both](https://support.google.com/googleplay/android-developer/answer/9306917).
2. Create the app with the package name `com.mehfilparty.app` and upload the `.aab` of the Android build to **internal testing**.
3. Monetise → One-time products: one product for each coin package, such as `coins_1m`, at the same PKR price as in the panel. Leave multi-quantity off.
4. In Google Cloud, create a project, turn on **Google Play Android Developer API**, and create a service account with a JSON key. In Play Console → Users and permissions, invite its email address with "View financial data" and "Manage orders and subscriptions".
5. Put the key, in base64 (`base64 -w0 key.json`), in the server's `GOOGLE_PLAY_SERVICE_ACCOUNT` secret and restart. Never commit it or paste it in a chat.
6. In the panel: Recharge → Packages, give each package its product ID; Money settings → Google Play → on; then open coin purchases.
7. Try it with a Play Console licence tester. The server refuses test purchases, because coins can end as money; set `GOOGLE_PLAY_TEST_PURCHASES=true` on a separate test server only.

The server asks Google about each purchase, adds the coins once, and confirms it to Google. Every ten minutes it repeats what failed and takes back the coins of purchases that Google refunded. Refund a Play purchase in Play Console, not in the panel.
