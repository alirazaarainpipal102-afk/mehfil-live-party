# Development progress
Last updated: 30 December 2026 · version 0.3.0 in progress. **Not a finished product and not live.**

## Master plan (12 phases of the specification)
| Phase | State |
|---|---|
| 1 Architecture, design system, authentication | Built and tested. The Android app signs in to the new server; not yet tried on a phone |
| 2 Home, profiles, navigation | Profile, edit, settings and account deletion connected. Home shows rooms; photo upload needs file storage |
| 3 Voice rooms and microphones | Built and tested: rooms, 8/12/16/32 microphones, requests and invitations, moderation, live chat, room screens in the app, rooms in the admin panel. **Never tried with real sound or on a phone.** Shared music and karaoke, reporting a room from the app: not on the new server yet |
| 4 Gifts and animations | Tables and starter gifts only |
| 5 Wallet and coin purchase | Ledger, wallet and history built, tested and shown in the app. No purchases |
| 6 Withdrawals and sellers | Tables only |
| 7 Hosts and agencies | Built and tested on the server, in the panel (Hosts, Agencies, Host pay) and as web dashboards at `/partner` (English and Urdu). No pay rule, target or commission is set: the owner decides them. Not yet shown inside the Android app |
| 8 VIP, SVIP, frames, Golden Glory | Tables; Golden Glory rules enforced by the database. No screens, no artwork |
| 9 Games, family, social | Tables only |
| 10 Super Admin Panel | Built: dashboard, users, moderation, balance adjustments, dual approval, reconciliation, administrators and roles, activity log, rooms and microphones. The other modules of section 2 are not built |
| 11 Security, reconciliation, QA | Continuous |
| 12 Deployment and release | Not started |

"Tables only" means the database is ready and nothing uses it.

## Next task
App screens for the modules built in other pull requests: notifications, reports and support, gifts, recharge, withdrawals and coin sellers. Room screens are in `app/lib/features/live`.

## Needs the owner
1. A Google Cloud OAuth client (free) for Google sign-in; an SMS provider for phone codes.
2. A host for the server (DEPLOYMENT_GUIDE.md, "Try it online"), then the GitHub variable `API_URL`.
3. An Agora account for voice (API_SETUP.md, section 2).
4. VIP and SVIP prices and benefits. Host pay rules, host targets and agency commission (panel: Host pay, Hosts, Agencies).
5. Google Play billing or distribution outside Play, merchant accounts, and legal advice before real money (DEPLOYMENT_GUIDE.md, section 6).

---

# State of the app and the old Firebase backend (23 December 2026)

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
| GitHub Actions: tests and Android build | Both passed on GitHub for commit `97de67a` |
| Android APK and AAB | Built and signature-checked; never opened on a phone |

## Built, not tested for real
- Phone OTP and Google sign-in, live voice, microphone, Bluetooth, background audio: need a phone, Firebase and Agora.
- Shared music and karaoke playback: no licensed tracks are included.
- JazzCash signing and callback: checked only against our own signatures.
- Timed jobs (room clean-up, monthly salaries) as cloud schedules, and App Check.

## Not built
- Push notifications when the app is closed.
- Opening the JazzCash checkout page in the app; any Easypaisa connection; Google Play billing.
- Automatic image, text or voice moderation (a blocked-word list exists and is empty).
- Published privacy policy and terms pages.

## Blocked: needs the owner
1. Firebase project on the paid Blaze plan, and an Agora project (API_SETUP.md).
2. Merchant contracts, legal advice and the Google Play billing decision (DEPLOYMENT_GUIDE.md, section 6).

