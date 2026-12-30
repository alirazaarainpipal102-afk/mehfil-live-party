# Development progress
Last updated: 30 December 2026 · version 0.3.0 in progress. **Not a finished product and not live.**

## Master plan (12 phases of the specification)
| Phase | State |
|---|---|
| 1 Architecture, design system, authentication | Built and tested. The Android app signs in to the new server; not yet tried on a phone |
| 2 Home, profiles, navigation | Profile, edit, settings and account deletion connected. Home shows rooms; photo upload needs file storage |
| 3 Voice rooms and microphones | Built and tested: rooms, 8/12/16/32 microphones, requests and invitations, moderation, live chat, room screens in the app, rooms in the admin panel. **Never tried with real sound or on a phone.** People, messages and rooms can be reported from inside. Shared music and karaoke: no app buttons yet |
| 4 Gifts and animations | Server and admin pages built and tested: gift list, sending, room event, analytics, reversal, uploads. In the app: gift drawer with the tabs Hot, Standard, Premium, Lucky, Prime Set, Golden Glory and Backpack (own decorations, worn or taken off there), one person or all on mic, ×1 ×10 ×99, combos, small gifts on the seat, great ones over the whole screen (Prime Set 6 seconds, Golden Glory 9), a banner in every room from 5,000,000 coins (panel: Gifts, Change) or a lucky ×500, the Prime badge for 30 days, daily lucky and Golden Glory rankings, the daily Lucky Champion badge; animation and chat line in the room, Golden Glory on a person, 68 gifts with our own drawn pictures (still pictures with the app's own effects, no film animations), lucky gifts and Lucky play (points and badges, never coins; the chances are shown before sending and are set in the panel under Gifts, Lucky settings), the room's gift total, and under each seat the coins received in that room today. Gift history has no screen |
| 5 Wallet and coin purchase | Ledger, wallet and history built, tested and shown in the app. Recharge packages, orders, receipts, manual payment review and refunds built and tested on the server and in the panel; closed by default. In the app: packages, order, payment instructions, transaction number and receipt, progress. No payment company connected |
| 6 Withdrawals and sellers | Built and tested on the server and in the panel, both channels; seller dashboard on the web at `/partner/seller`. Closed by default. In the app: withdrawal request, progress, cancel and confirm; seller list, purchases and complaints |
| 7 Hosts and agencies | Built and tested on the server, in the panel (Hosts, Agencies, Host pay) and as web dashboards at `/partner` (English and Urdu). No pay rule, target or commission is set: the owner decides them. Not yet shown inside the Android app |
| 8 VIP, SVIP, frames, Golden Glory | Built and tested: VIP 1 to 10 and SVIP 1 to 10 (price, days, renewal, conditions, items, privileges), store, bag, reminders before the end, admin pages for levels, members and bags. Each level has our own ray-traced 3D emblem that turns and sparkles, a frame with travelling light and a badge, each SVIP level also a moving entrance. **Every level is off and has no price.** Banners are not shown in the app; Golden Glory items have no artwork |
| 9 Games, family, social | Friends, follows, blocking, private chat with pictures, families with chat, and the weekly and monthly family ranking: built and tested on the server, in the panel (Families) and in the app. Not built: voice notes, family logos, moments, karaoke (it needs licensed tracks). Rankings of gifters, receivers, rooms, hosts, families and agencies, and events with rewards (specification 2.21): built and tested on the server, in the panel (Rankings, Events) and in the app. Rankings are daily, weekly and monthly, this one or the last; the first three wear a badge for 1, 7 or 30 days, never coins (panel: Rankings, on or off, take back). Games (specification 2.19): Ludo (classic, quick), trivia and a word game (English, Urdu), Rang Cards, Domino, Truth & Dare, player ranking, tournaments, a free Lucky Blind Box: built and tested on the server, in the panel (Games) and in the app. **Games give points, never coins. The blind box is closed and empty until the owner fills it.** Never tried on a phone |
| 10 Super Admin Panel | Built: dashboard, users, moderation, rooms and microphones, families and family ranking, rankings and their badges, events, a banner on every open app (Notifications), totals since the beginning, games, reports, support, notifications, gifts, gift transactions, Golden Glory, frames and entrances, banners, VIP and SVIP, members, bags, hosts, agencies, host pay, recharge, withdrawals, coin sellers, money settings, balance adjustments, dual approval, reconciliation, administrators and roles, activity log. The other modules of section 2 are not built |
| 11 Security, reconciliation, QA | Continuous |
| 12 Deployment and release | Not started |

"Tables only" means the database is ready and nothing uses it.

## Next task
The owner's master guide (30 December 2026) sets the order: Home and voice room; gifts and store; wallet, sellers and withdrawals; games; family, agency, ranking and admin.
The preview app now opens the real screens on a sample server (`app/lib/preview/sample`), so every new screen can be seen on a phone before the server is hosted. Still to do in the first stage: five tabs, the new Home and Discover, the host seat and gift totals in rooms, room cover and background, emoji, profile photo and cover, gift wall, moments, voice notes.
App screens on the new server: rooms and gifts (`app/lib/features/live`), notifications, reports and support (`features/help`), people, private chat and families (`features/people`), rankings and events (`features/events`), games and the blind box (`features/games`; `games.dart` is the old preview), VIP, SVIP, store and bag (`features/membership`), purchases, withdrawals and coin sellers (`features/money`). Push registration (`/v1/me/push-device`) waits for the Firebase project.

## Needs the owner
1. A Google Cloud OAuth client (free) for Google sign-in; an SMS provider for phone codes.
2. A host for the server (DEPLOYMENT_GUIDE.md, "Try it online"), then the GitHub variable `API_URL`.
3. An Agora account for voice (API_SETUP.md, section 2).
4. VIP and SVIP prices, days, conditions and benefits (panel: VIP and SVIP, Set up). A higher level is bought at its full price; the lower one keeps running beside it. Host pay rules, host targets and agency commission (panel: Host pay, Hosts, Agencies). The receiver's share of a gift: 50% is only a starting value (panel: Gifts, Change).
5. Artwork for the Golden Glory frame, entrance and badge, and banners (upload in the panel). Lucky gifts that pay coins are not built: random coin prizes for a paid gift can count as gambling, so they need legal advice and a check of Google Play's rules first.
6. A Firebase project's service account key for push messages (API_SETUP.md). Until then messages appear inside the app only.
7. How many PKR to pay per withdrawn US dollar. The server records the PKR really sent and sets no rate.
8. Google Play billing or distribution outside Play, merchant accounts, and legal advice before real money (DEPLOYMENT_GUIDE.md, section 6).
9. Event rewards: a new event starts with the gold, silver and bronze event badges for 30 days; other items can be chosen in the panel. Events and rankings give no coins.
10. Games: which event items go into the Lucky Blind Box and with which chances (panel: Games, Lucky Blind Box), and more questions and words than the first set of about 43 each in English and Urdu (panel: Games, Questions and words). A box that costs coins, or coin prizes in games, is not built: it can count as gambling, so it needs legal advice and a check of Google Play's rules first.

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

