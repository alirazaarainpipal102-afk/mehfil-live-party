# Development progress
Last updated: 23 December 2026 · version 0.1.0

Meaning of the labels: **Tested** = automated tests ran and passed on emulators or in the widget test runner. It does **not** mean tried on a phone or on live services.

## Built and tested
| Area | State |
|---|---|
| English and Urdu interface with right-to-left layout | Tested on a small screen, every page |
| Profiles, unique usernames, bans, roles, account deletion | Tested on emulators |
| Rooms: public, password, invite-only; 8–30 seats; host and co-host; mute, kick, ban, lock, mic invitation, announcements | Server tested on emulators; screens in preview |
| Agora token issue (speaker / listener) | Token creation tested; no audio yet |
| Gifts, coins, diamonds, points, history, combos, leaderboards, levels, VIP | Tested on emulators |
| Coin sellers, trades with held coins, mock purchases | Tested on emulators; off by default |
| Withdrawal requests and approvals | Tested on emulators; off by default |
| Families, hosts, agencies, salaries | Tested on emulators |
| Ludo, Domino, Rang Cards (our own Uno-style game), Truth & Dare, free daily wheel | Rules tested; boards shown in preview only |
| Private chat, friends, follows, moments, reports | Security rules and triggers tested |
| Upload rules for photos and voice notes | Tested on emulators |
| Admin dashboard | Functions tested; screens in preview |
| Android APK and AAB | Built and signature-checked; never opened on a phone |

## Built, not tested for real
- Phone OTP and Google sign-in, live voice, microphone, Bluetooth, background audio: need a phone, Firebase and Agora.
- Shared music and karaoke playback: no licensed tracks are included.
- JazzCash signing and callback: checked only against our own signatures.
- Timed jobs (room clean-up, monthly salaries) as cloud schedules, and App Check.
- GitHub Actions workflows: written, but they have not run on GitHub yet.

## Not built
- Push notifications when the app is closed.
- Opening the JazzCash checkout page in the app; any Easypaisa connection; Google Play billing.
- Automatic image, text or voice moderation (a blocked-word list exists and is empty).
- Published privacy policy and terms pages.

## Blocked: needs the owner
1. GitHub repository, so the work is stored safely and APKs build in the cloud. Until then it exists only in the cloud session and the bundle sent to the owner.
2. Firebase project on the paid Blaze plan, and an Agora project (API_SETUP.md).
3. Merchant contracts, legal advice and the Google Play billing decision (DEPLOYMENT_GUIDE.md, section 6).

## Next task
After the repository exists: push `main`, watch both workflows pass, download the APK. Then connect Firebase and Agora test projects and try a two-phone voice call before adding features.
