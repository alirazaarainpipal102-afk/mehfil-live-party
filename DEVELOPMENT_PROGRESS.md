# Development progress
Last updated: 30 December 2026 · version 0.3.0 in progress. **Not a finished product and not live.**

## Master plan (12 phases of the specification)
| Phase | State |
|---|---|
| 1 Architecture, design system, authentication | Built and tested. The Android app signs in to the new server; not yet tried on a phone |
| 2 Home, profiles, navigation | Profile, edit, settings and account deletion connected. Five tabs: Home (banners, top gifters, hot and new rooms), Discover, Create Room, Messages, Profile. Profile photo and cover are uploaded to our own server and stripped of notes such as the place; gift wall |
| 3 Voice rooms and microphones | Built and tested: rooms, a host seat and 8/12/16/24 microphones, coins received under each seat, emoji, entry banner, speaking waves, room cover and background, requests and invitations, moderation, live chat, room screens in the app, rooms in the admin panel. **Never tried with real sound or on a phone.** People, messages and rooms can be reported from inside. Shared music and karaoke: no app buttons yet |
| 4 Gifts and animations | Server and admin pages built and tested: gift list, sending, room event, analytics, reversal, uploads. In the app: gift drawer with the tabs Hot, Standard, Premium, Lucky, Prime Set, Golden Glory and Backpack (own decorations, worn or taken off there), one person or all on mic, ×1 ×10 ×99, combos, small gifts on the seat, great ones over the whole screen (Prime Set 6 seconds, Golden Glory 9), a banner in every room from 5,000,000 coins (panel: Gifts, Change) or a lucky ×500, the Prime badge for 30 days, daily lucky and Golden Glory rankings, the daily Lucky Champion badge; animation and chat line in the room, Golden Glory on a person, 68 gifts with our own drawn pictures (still pictures with the app's own effects, no film animations), lucky gifts and Lucky play (points and badges, never coins; the chances are shown before sending and are set in the panel under Gifts, Lucky settings), the room's gift total, and under each seat the coins received in that room today. Gift history has no screen |
| 5 Wallet and coin purchase | Ledger, wallet and history built, tested and shown in the app. Recharge packages, orders, receipts, manual payment review and refunds built and tested on the server and in the panel; closed by default. In the app: packages, order, payment instructions, transaction number and receipt, progress. No payment company connected |
| 6 Withdrawals and sellers | Built and tested on the server and in the panel, both channels; seller dashboard on the web at `/partner/seller`. Closed by default. In the app: withdrawal request, progress, cancel and confirm; seller list, purchases and complaints |
| 7 Hosts and agencies | Built and tested on the server, in the panel (Hosts, Agencies, Host pay) as web dashboards at `/partner`, and in the app (Profile, Host and agency; English and Urdu): applying, invitations, daily and weekly targets with bonus, monthly salary levels, agency panel with host list, targets, commission, bonus for hosts and rank. Starting numbers are in `docs/host-and-agency-pay.md` and are changed in the panel. Paid monthly after an administrator's check; never tried with real earnings |
| 8 VIP, SVIP, frames, Golden Glory | Built and tested: VIP 1 to 10 and SVIP 1 to 10 on sale with rising first prices (VIP 500,000 to 35 million coins, SVIP 50 to 500 million, 30 days; the panel changes them), each with its own 3D frame, entrance and chat bubble, badge, name colour and rising benefits: listed first, full rooms, more moderators, and for SVIP hidden entry (3), nobody in the room can kick (5), entry banner in every room (8). Store with decorations only: ten designs each of frames, entrances, bubbles, banners, name tags, microphone waves and room backgrounds, for 7 or 30 days or for good; bag with wear and take off; staff can give or end a level. Worn items show in the room, chat, profile and rankings. **Never tried on a phone.** Golden Glory items have no artwork |
| 9 Games, family, social | Friends, follows, blocking, private chat with pictures, families with chat, logo, their own voice room, levels 1 to 30, daily and weekly tasks, and the weekly and monthly family ranking: built and tested on the server, in the panel (Families) and in the app. Not built: voice notes, moments, karaoke (it needs licensed tracks). Rankings of gifters, receivers, rooms, hosts, families and agencies, and events with rewards (specification 2.21): built and tested on the server, in the panel (Rankings, Events) and in the app. Games (specification 2.19): Ludo (classic, quick), trivia and a word game (English, Urdu), Rang Cards, Domino, Truth & Dare, player ranking, tournaments, a free Lucky Blind Box: built and tested on the server, in the panel (Games) and in the app. **Games give points, never coins. The blind box is closed and empty until the owner fills it.** Never tried on a phone |
| 10 Super Admin Panel | Built: dashboard, users, moderation, rooms and microphones, families with their level, tasks and logo, and family ranking, rankings, events, games, reports, support, notifications, gifts, gift transactions, Golden Glory, the decoration store, VIP and SVIP, members, bags, hosts, agencies, host pay, recharge, withdrawals, coin sellers, money settings, balance adjustments, dual approval, reconciliation, administrators and roles, activity log. The other modules of section 2 are not built |
| 7 Hosts and agencies | Built and tested on the server, in the panel (Hosts, Agencies, Host pay) and as web dashboards at `/partner` (English and Urdu). No pay rule, target or commission is set: the owner decides them. Not yet shown inside the Android app |
| 8 VIP, SVIP, frames, Golden Glory | Built and tested: VIP 1 to 10 and SVIP 1 to 10 (price, days, renewal, conditions, items, privileges), store, bag, reminders before the end, admin pages for levels, members and bags. Each level has our own ray-traced 3D emblem that turns and sparkles, a frame with travelling light and a badge, each SVIP level also a moving entrance. **Every level is off and has no price.** Banners are not shown in the app; Golden Glory items have no artwork |
| 9 Games, family, social | Friends, follows, blocking, private chat with pictures, families with chat, and the weekly and monthly family ranking: built and tested on the server, in the panel (Families) and in the app. Moments and voice notes too. Not built: family logos, karaoke (it needs licensed tracks). Rankings of gifters, receivers, rooms, hosts, families and agencies, and events with rewards (specification 2.21): built and tested on the server, in the panel (Rankings, Events) and in the app. Rankings are daily, weekly and monthly, this one or the last; the first three wear a badge for 1, 7 or 30 days, never coins (panel: Rankings, on or off, take back). Games (specification 2.19): Ludo (classic, quick), trivia and a word game (English, Urdu), Rang Cards, Domino, Truth & Dare, player ranking, tournaments, a free Lucky Blind Box: built and tested on the server, in the panel (Games) and in the app. **Games give points, never coins. The blind box is closed and empty until the owner fills it.** Never tried on a phone |
| 10 Super Admin Panel | Built: dashboard, users, moderation, rooms and microphones, families and family ranking, rankings and their badges, events, a banner on every open app (Notifications), totals since the beginning, games, reports, support, notifications, gifts, gift transactions, Golden Glory, frames and entrances, banners, VIP and SVIP, members, bags, hosts, agencies, host pay, recharge, withdrawals, coin sellers, money settings, balance adjustments, dual approval, reconciliation, administrators and roles, activity log. The other modules of section 2 are not built |
| 11 Security, reconciliation, QA | Continuous |
| 12 Deployment and release | Not started |

"Tables only" means the database is ready and nothing uses it.

## Next task
Games: Teen Patti at three tables (Simple, Pro, Plus), Greedy Dawat, Greedy Dawat Pro, Greedy Dawat Line, Teen Haath, Lucky Wheel, Dice, Sher ya Baaz, Andar Bahar, Saat Upar Neeche, Phal Chakkar, Gaari Race and Ghora Race are built with **free play points** (5,000 a day, set in the panel: Games, Play points). Play points cannot be bought, sent, exchanged or withdrawn and never touch the wallet. Betting wallet coins, which are bought with money and can end in a withdrawal, is real-money gambling and is not built. Ten table games were added as modes of Mini Games and count for ranking points like the older ones: Carrom, Saanp Seerhi, Tic Tac Toe, Chaar Ki Line, Pathar Kaghaz Qainchi, Yaad ke Card, Number Pakro, Tambola, Draughts and Shatranj. That makes the list of about 30 complete; none of the new games was tried on a real phone yet.

The owner's master guide (30 December 2026) sets the order: Home and voice room; gifts and store; wallet, sellers and withdrawals; games; family, agency, ranking and admin.
The preview app now opens the real screens on a sample server (`app/lib/preview/sample`), so every new screen can be seen on a phone before the server is hosted. The first stage has its screens. Moments (post, picture, like, comment, report, take-down by staff) and voice notes of up to 60 seconds in private and family chat are built and tested. Still to do in it: music in a room (only our own or licensed sound).
App screens on the new server: rooms and gifts (`app/lib/features/live`), notifications, reports and support (`features/help`), people, private chat and families (`features/people`), rankings and events (`features/events`), games and the blind box (`features/games`; `games.dart` is the old preview), VIP, SVIP, store and bag (`features/membership`), purchases, withdrawals and coin sellers (`features/money`), host and agency work (`features/partner`). Push registration (`/v1/me/push-device`) waits for the Firebase project.

Family half of section 8 of the guide: done. Task goals and points are starting values, changed in the panel (Families, Tasks and points). In the app the owner is called Leader and the elders Admin; in the server and database they are still `owner` and `elder`.

## Needs the owner
1. A Google Cloud OAuth client (free) for Google sign-in; an SMS provider for phone codes.
2. A host for the server (DEPLOYMENT_GUIDE.md, "Try it online"), then the GitHub variable `API_URL`.
3. An Agora account for voice (API_SETUP.md, section 2).
4. A look at the first VIP, SVIP and store prices (panel: VIP and SVIP, Set up; Store): they were set by default and can be changed. A higher level is bought at its full price; the lower one keeps running beside it. Host pay, targets and agency commission have starting numbers: please check them (panel: Host pay). The receiver's share of a gift: 50% is only a starting value (panel: Gifts, Change).
5. Artwork for the gifts and for the Golden Glory frame, entrance and badge (upload in the panel).
   The first level pictures `server/artwork/frame_vip_*`, `frame_svip_*` and `entrance_svip_*` (30 files) are no longer used: the owner can delete them.
4. VIP and SVIP prices, days, conditions and benefits (panel: VIP and SVIP, Set up). A higher level is bought at its full price; the lower one keeps running beside it. Host pay rules, host targets and agency commission (panel: Host pay, Hosts, Agencies). The receiver's share of a gift: 50% is only a starting value (panel: Gifts, Change).
5. Artwork for the Golden Glory frame, entrance and badge, and banners (upload in the panel). Lucky gifts that pay coins are not built: random coin prizes for a paid gift can count as gambling, so they need legal advice and a check of Google Play's rules first.
6. A Firebase project's service account key for push messages (API_SETUP.md). Until then messages appear inside the app only.
7. Done 30 December 2026: $1 of withdrawn earnings is paid as PKR 280. The amount is fixed when the withdrawal is requested, and the office or the seller must send exactly that. The rate for new requests is changed in the panel (Money settings, Edit rates).
   Coin rates, chosen 30 December 2026, for PKR 1,000: 3,333,333 coins in the app, 4,166,667 from a seller (25% more). The wholesale rate for sellers, 4,583,333 (10% more than they sell at), is only a starting value: **the owner must set it**. There are two ways to withdraw: the office (an administrator approves, 2 to 3 days) and a coin seller (no approval; the seller pays money, or coins from their own stock, which finishes it at once). An administrator can hold a seller withdrawal. The office pays the seller back in settlements; a large withdrawal in one needs two administrators. In the app the two balances are called Coins and Diamonds (`purchased_coins`, `eligible_earnings`). Sellers send coins and pay withdrawals from the Seller Panel in the APK (`features/money/seller_panel.dart`) or the web page.
   The owner also asked for Teen Patti played with coins. Not built: winnings could be sent as gifts and withdrawn, which is gambling for money.
   Coins arrive at once only through Google Play. For JazzCash, Easypaisa, bank and cards that needs a contract with a payment company; until then an administrator checks each payment.
8. The owner chose both ways to buy coins (30 December 2026): sellers, JazzCash and Easypaisa in the APK given out by link, Google Play in the Play Store version. Google Play purchases are built but were never tried with Google: they need a Play Console account, a merchant profile, products and a service account key (API_SETUP.md, section 4). Legal advice before real money (DEPLOYMENT_GUIDE.md, section 6).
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

