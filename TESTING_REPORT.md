# Testing report
## New server and admin panel (30 December 2026)
| Check | Result |
|---|---|
| Server tests on real PostgreSQL 16 and Redis 7, using the restricted database role | 177 of 177 pass. The files were run side by side with a Redis database each, `content` on its own (beside the others one of its tests failed once; alone it passes) |
| App tests: 16 older, 89 for the connected app (English and Urdu, 340×640), 22 for the preview on the sample server (44 pages in both languages, the five tabs, photo, cover, emoji, whole games against sample friends, the ten new boards played by touch) | 127 of 127 pass. A carrom shot is checked against shots worked out by the server |
| Server tests on real PostgreSQL 16 and Redis 7, using the restricted database role | 156 of 156 pass, one file after the other |
| App tests: 16 older, 82 for the connected app (English and Urdu, 340×640), 5 for the preview on the sample server (29 pages in both languages, the five tabs, photo, cover, emoji) | 103 of 103 pass |
| Server tests on real PostgreSQL 16 and Redis 7, using the restricted database role | 155 of 155 pass, one file after the other |
| App tests: 16 older, 82 for the connected app (English and Urdu, 340×640), 5 for the preview on the sample server (29 pages in both languages, the five tabs, photo, cover, emoji) | 103 of 103 pass |
| Server tests on real PostgreSQL 16 and Redis 7, using the restricted database role | 154 of 154 pass, one file after the other |
| App tests: 16 older, 89 for the connected app (English and Urdu, 340×640), 5 for the preview on the sample server (31 pages in both languages, the five tabs, photo, cover, emoji) | 110 of 110 pass |
| Server tests on real PostgreSQL 16 and Redis 7, using the restricted database role | 155 of 155 pass, one file after the other |
| App tests: 16 older, 81 for the connected app (English and Urdu, 340×640), 7 for the preview on the sample server (31 pages in both languages, the five tabs, photo, cover, emoji, moments, a voice note with a pretended recorder) | 104 of 104 pass |
| Home, Discover, Profile and a voice room of the preview app, looked at in Chromium at 360×720 | Fine |
| Server tests on real PostgreSQL 16 and Redis 7, using the restricted database role | 160 of 160 pass. The files were run side by side with a Redis database each, `content` on its own (beside the others one of its tests failed once; alone it passes) |
| App tests: 16 older, 87 for the connected app (English and Urdu, 340×640), 3 for the preview on the sample server (30 pages in both languages) | 106 of 106 pass |
| The app's client code against the real server started with `deploy/start.sh`: sign-in with a test number, profile in Urdu, wallet, token renewal, deletion; then two phones' code in one password room: seats, chat, mic request, mute, voice pass, kick, closing; a gift refused without coins, then sent twice, charged once and shown on both phones; an order made twice and stored once, a payment claim that adds no coins, a withdrawal set aside, refused a second time, cancelled and returned; a message and a person reported, a support request with a picture sent twice and stored once; a friend request accepted, a private message sent twice and stored once, read and taken back, a picture; a family joined by request, its chat, its place in the ranking after a real test gift, closing, blocking; the general rankings and the empty list of events; a game table opened, a friend invited, Domino played to the end by both phones over the live connection, its points in the ranking, a cheating report | Pass |
| Admin panel in Chromium against the production builds: first sign-in, two-step, search, ban, adjustments, approval, reconciliation, rooms and microphones, support ticket, report case, families (search, limits, tasks and points, logo, level, room, ranking, edit, suspend, reinstate, new owner, removal), notifications, gift upload and preview, a gift sent and reversed, Golden Glory check, frames, banners, new administrator, log, phone width, sign-out | Pass |
| Server tests on real PostgreSQL 16 and Redis 7, using the restricted database role | 156 of 156 pass. `content` runs on its own, because all Redis databases share the live channel it listens to |
| App tests: 16 older, 91 for the connected app (English and Urdu, 340×640), 3 for the preview on the sample server | 110 of 110 pass |
| The app's client code against the real server started with `deploy/start.sh`: sign-in with a test number, profile in Urdu, wallet, token renewal, deletion; then two phones' code in one password room: seats, chat, mic request, mute, voice pass, kick, closing; a gift refused without coins, then sent twice, charged once and shown on both phones, with the room's and the person's new totals; a lucky gift whose points arrive; an order made twice and stored once, a payment claim that adds no coins, a withdrawal set aside, refused a second time, cancelled and returned; a message and a person reported, a support request with a picture sent twice and stored once; a friend request accepted, a private message sent twice and stored once, read and taken back, a picture; a family joined by request, its chat, its place in the ranking after a real test gift, closing, blocking; the general rankings, the lucky ranking of today and the daily lucky event; a game table opened, a friend invited, Domino played to the end by both phones over the live connection, its points in the ranking, a cheating report | Pass |
| Admin panel in Chromium against the production builds: first sign-in, two-step, search, ban, adjustments, approval, reconciliation, rooms and microphones, support ticket, report case, families (search, limits, ranking, edit, suspend, reinstate, new owner, removal), notifications, gift upload and preview, the chances of lucky gifts changed and read back by the app's route, a gift sent and reversed, Golden Glory check, frames, banners, new administrator, log, phone width, sign-out | Pass |
| Ranking badges and the global banner in Chromium: a finished day rewarded by the server's own job (reached by moving a gift back a day in the test database), badge in the bag, taken back, all badges off and on; a banner sent and taken down. That phones receive it was tested with live connections in the server tests and with the app's screens on a stand-in connection | Pass |
| Rankings and events in Chromium: a reward badge made, an event drafted, published, a real test gift counted, edited while running, ended by the server's own job, the reward received and taken back, phone width. The end was reached by moving the dates in the test database | Pass |
| Games in Chromium: settings and a refused one, questions added one by one and many at once, a tournament, a real trivia match of two test users counted, reported, opened with its moves and voided, a waiting table stopped, the blind box filled, opened and drawn once, phone width | Pass |
| VIP, SVIP and bags in Chromium: a level refused without a price, then opened, bought by a user, seen under Members and in the bag, all records checked | Pass |
| VIP and SVIP from the app's client code against the real server: ten levels of each kind with their first prices, ten items of every decoration in the store, a repeated request paid once, frame changed | Pass |
| Decorations on the server: offers for 7, 30 days and for good, a price that changed meanwhile, wear and take off for every kind, no gifts in the store, a level given by staff and ended, a paid level that cannot be ended, hidden entry, kick protection (the owner can still ban), entry banner in every room | Pass |
| VIP, SVIP, store, purchase sheets, room, entrance, profile and rankings of the preview app, looked at as pictures at 390×844 in English and Urdu | Fine |
| Hosts and agencies in Chromium: sign in, apply, approval, invitation, starting numbers changed, the agency's target for all hosts and for one; a month prepared, partly held and paid; Urdu; phone width. Hours and gifts were placed directly in the test database | Pass |
| Recharge, withdrawals and coin sellers in Chromium: open the switches, package, order with receipt, approval, report, seller application, stock, sale, both withdrawal channels, settlement, complaint, Urdu, phone width | Pass |
| Teen Patti and the games of chance: hand order, side shows, ties, limits, that no play point appears or is lost in whole random games, published chances against 60,000 draws, racing and repeated requests | Pass, part of the server tests |
| Play points page in Chromium: a refused and a saved limit, points a day, published chances, phone width | Pass |
| Teen Patti and Dice from two phones' code against the real server: buy-in, blind and seen, show, leaving, a repeated request counted once, wallets unchanged | Pass |
| $1 = PKR 280: shown to the user, fixed at the request, a different amount refused for the office and for sellers, a new rate leaves old requests alone | Pass (server tests, app tests, Chromium) |
| Coin rates (app, seller, wholesale): wrong order and rates that would lose money refused; withdrawal through a seller without approval, in money and in coins (two taps pay once, too little stock moves nothing), hold by the office, two administrators before settling a large one; the Seller Panel in the app: wrong ID, too few coins, a repeated tap sends once, application, stopped seller, Urdu | Pass (server tests, app tests, Chromium) |
| Google Play purchases: repeated and simultaneous claims, another person's purchase, pending, cancelled, unpaid and test purchases, Google unreachable, refunds with and without the coins still there; in the app: only Google Play is shown, unfinished purchases are sent again | Pass (server and app tests with a stand-in for Google) |
| Dump and restore | Tried once on a small database |

Covered: twenty gifts racing for the same coins, gifts crossing in both directions, repeated requests, unbalanced postings, direct balance edits, stolen refresh tokens, guessed codes, forged Google tokens, each admin route without a session, role limits, dual approval, twenty people reaching for one microphone, joining two rooms at once, guessed room passwords, moderators acting above their rank, silent phones, live connections from strangers, a ban from a report ending a room visit, a repeated gift, the last two Golden Glory gifts arriving together, reversals that undo a collection, files that are not images, interrupted and repeated campaigns, report evidence after deletion, private screenshots, month boundaries in Pakistan time, a host changing agency mid-month, held and repeated host payment, three administrators approving one payment at once, one reference on two orders, overselling, refunds of spent coins, two people asking each other for friendship at once, strangers writing too much, blocked people, the last place in a family, an owner deleting the account, a member changing family between two gifts of one week, moves out of turn, hands and answers of others never sent, players who go silent or leave, two people pressing quick play at the same moment, points only for people who really played, repeated openings of the blind box, a repeated lucky gift that must not draw again, every possible number of a lucky draw, points and rewards taken back with a reversed gift, room totals of gifts sent at the same moment.

**Not tested:** recording and playing a voice note on a real phone, how the VIP and SVIP artwork and the moving entrances look and run on a real phone, any real payment or payout, push through the real Firebase, real sound (voice passes were only read back with Agora's own library), the app on a real phone, real SMS, a real Google account, any deployment (`render.yaml` was never run on Render), load.
**Not tested:** any purchase through the real Google Play (only a stand-in for Google was used, and the shape of the requests was checked against Google's API description), how the VIP and SVIP artwork and the moving entrances look and run on a real phone, any real payment or payout, push through the real Firebase, real sound (voice passes were only read back with Agora's own library), the app on a real phone, real SMS, a real Google account, any deployment (`render.yaml` was never run on Render), load.

To run: `cd server && npm ci && npm test` (`TEST_DATABASE_URL`, default `postgres://postgres:postgres@127.0.0.1:5432/postgres`; Redis on 6379), then build both parts and run `scripts/e2e.sh`.

# App and old Firebase backend
Last full run: 23 December 2026, in a cloud Linux machine. No phone or Android emulator was available.

| Check | Result |
|---|---|
| `flutter analyze` | No issues |
| App tests (8 logic, 8 screen tests; every page in English and Urdu at 340×640) | 16 of 16 pass |
| Server unit tests (money arithmetic, levels, game rules, signatures) | 25 of 25 pass |
| Server tests on the Firestore emulator | 26 of 26 pass |
| Firestore and Storage rules | 12 of 12 pass |
| End-to-end over HTTP: sign-up, room, token, private-message trigger, callback rejection, account deletion | Pass |
| Release APK build (arm64 73 MB, armv7 60 MB, x86_64 72 MB) | Built; signature and 16 KB alignment of the arm64 file verified |
| Release AAB build (132 MB; Play sends each phone a smaller part) | Built; archive intact |
| GitHub Actions on commit `97de67a`: CI and Android build | Both pass |

The money tests cover repeated requests, two gifts racing for the same coins, refunds, reused payment references, forged or altered JazzCash callbacks, and ordinary users calling administrator functions.

## Not tested
- **Opening the app on a real phone.** The arm64-only test build 7 failed with "App not installed" on a Tecno Spark 6 Go (Android 10), most likely because that phone runs 32-bit Android. Test builds now hold 32-bit and 64-bit code, and `scripts/install-test.sh` installs and opens each on an emulator.
- Phone OTP, Google sign-in, real Agora audio, microphone, Bluetooth, background audio, voice-note recording.
- A real Firebase project, cloud schedules, App Check, real load or cost.
- JazzCash sandbox or live, Easypaisa, any real payment or withdrawal.
- The build used a mirror of Maven Central on this machine because the main site was rate-limiting it; the project itself uses the normal address.

## First test on a phone
1. Install `mehfil-live-N.apk`. Check it opens with the purple PREVIEW strip, and switch to Urdu.
2. Join a sample room, take a seat, send a gift, leave. Try a game and the wallet page.
3. After Firebase and Agora are connected, repeat with two phones and real voice, including with the screen locked.

## Build notes
Agora's optional video libraries are excluded to save about 30 MB per phone. If voice fails to start on a device, restore them first (`app/android/app/build.gradle.kts`) to rule this out.
