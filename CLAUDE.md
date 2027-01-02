# Working notes for Claude Code
Read DEVELOPMENT_PROGRESS.md first: it holds the exact stopping point and the next task. Update it and TESTING_REPORT.md with every milestone.

## Rules that must not be broken
- `server/` (PostgreSQL) replaces `functions/` (Firebase). Build new features only in `server/`; `functions/` stays until the app has moved.
- Only `post()` in `server/src/ledger/ledger.ts` moves money; the database refuses anything else. (`functions/src/ledger.ts` in the old backend.)
- Purchased Coins and Eligible Earnings are never combined, and the platform never exchanges them. Only a coin seller may pay a withdrawal with coins from their own stock (owner's decision, 30 December 2026).
- Every route in `server/` declares its access (`@Public`, `@UserOnly`, `@Perm(...)`); undeclared routes are refused. Admin changes write `audit()` in the same transaction.
- Never edit an applied file in `server/migrations`; add a new one.
- Clients never write wallets, gifts, payments, withdrawals, seats or roles.
- In the old backend, every callable uses `call()` from `core.ts`; money operations also use `once()` with a client `requestId`.
- No secret in `app/`, in the repository or in `.env.example`. Agora certificate and payment salts are Firebase secrets.
- Payments, trading and withdrawals stay off by default. Never call them working without a real sandbox/live test.
- Do not mark anything complete that was not run. Ask the owner before enabling a paid service.
- No copyrighted game names, music or artwork. The card game is our own "Rang Cards", not UNO.
- New user-visible text goes in both `app/lib/l10n/app_en.arb` and `app_ur.arb`; run `flutter gen-l10n`.

## Map
- `app/lib/core` services, models, theme, voice; `app/lib/features/*` screens; `app/lib/preview` in-memory sample backend.
- `server/src`: `common` (config, db, access, limits), `auth`, `ledger`, `rooms` (`Rooms.change()` for every change to a room, `Live.publish()` for events; `everywhere` reaches every room, `everybody` everyone with the app open), `content` (gifts and the drawer tabs, combos, `gift_banner`, lucky gifts, Prime Set badge, Golden Glory, store, artwork; a lucky gift gives its sender points, never coins; `item.ts` lists the eight kinds of decoration: the store sells only these, never gifts), `membership` (VIP and SVIP; `levels.ts` lists the privileges the server really acts on), `hosts`, `money` (recharge, withdrawals, coin sellers, switches; `play.ts`: Google Play purchases, `PlayPurchases.claim()` is the only way they add coins; coin rates are settings, and `checkEconomy()` must run after any change to a rate or to the receiver's share), `notifications` (use `notify()` to message a person), `reports`, `support`, `social` (`pictures.ts`: public profile and room pictures, always through `cleanPicture`; people, `moments.ts`, private chat with pictures and voice notes, families, ranking; every change to a family goes through `Families.change()`; `family-tasks.ts` counts the family tasks, whose points make the level and are never coins; the family's own room is a room with `family_id`, made and moved only with the family, `rooms/family-room.ts`; what staff see of private chat is only report evidence), `events` (`boards.ts` is the only place a ranking is counted; `Events.settleDue()` fixes results and gives rewards, never coins; `RankingBadges.awardDue()` gives the first three of a finished day, week or month their badge), `games` (`engines.ts`, `board-engines.ts`, `carrom.ts` (the same steps as `app/lib/features/games/carrom.dart`: change both), `kit.ts` and `quiz.ts` hold the rules without a database; every change to a table goes through `Games.change()`; a player is only ever sent `show()` of a table; points, never coins; `blind-box.ts` is free, once a day; `chance.ts` and `patti.ts` hold the rules of the games of chance; `postPlay()` in `play-points.ts` is the only way play points move, and nothing there may touch wallets, gifts, orders or withdrawals), `admin` (`moderate()` is the only way to act against an account), `cli`. A route that takes pictures is listed in `common/images.ts`. `server/migrations`: the schema. `admin/`: Next.js panel. `docs/openapi.json`: generated API documentation.
- Hosts and agencies: `server/src/hosts`, `server/src/admin/hosts.ts` and `payroll.ts`; web pages for app users in `admin/app/partner` (sign-in shell `admin/lib/partner.tsx`, allowed API paths in `admin/proxy.ts`). `HOST_MONTH` and `AGENCY_MONTH` in `hosts.ts` are the only place pay is worked out (salary, daily and weekly bonus, commission, the agency's bonus for its hosts). App pages: `app/lib/features/partner`; pictures: `flutter test tool/partner_screenshots_test.dart --update-goldens`.
- Decoration artwork is our own: `tools/artwork/designs.py`, `heroes.py` and `kit.py` (Blender) render it, `pack_designs.py` makes the moving pictures in `server/artwork`; `render.py` and `pack.py` made the emblems and badges. `common/artwork.ts` is the catalogue (names, prices, files) and loads each picture once after the migrations; level art is named `own_*`. A design is never repeated or only recoloured. `app/lib/features/membership/look.dart` draws what a person wears. An entrance or level that everyone hears about goes out with `Live.publish({ everywhere: true })` (`entry_banner`). `OUT=folder flutter test tool/vip_video_test.dart` takes pictures of these pages (`FILM=1` records the moving ones, `LANG_=ur` in Urdu).
- App modes (`core/env.dart`): `API_URL` = connected to `server/` (`core/api.dart`; only routes in `_onServer` in `app.dart` and `features/live` rooms, `features/help` inbox, reports and support, `features/money` purchases, withdrawals and sellers, `features/membership` levels, store and bag, `features/people` friends, chat and families, `features/events` rankings and events, `features/games` games and the blind box, `features/partner` host and agency work open; `Mailbox` is the person's own live connection), `FIREBASE_*` = old backend, neither = preview: the same connected screens on `app/lib/preview/sample`, an in-memory server with the same routes. A new route in `server/` that a screen uses gets a sample answer there (`s.on('GET', '/v1/...')`, one file per area) and its page in `test/sample_test.dart`. `lib/preview/preview.dart` is the older Firebase preview, kept for its tests.
- Two versions of the app: the APK has every way to buy coins; the `.aab` is built with `PLAY_STORE=true` (`playBuildProvider`), sells coins only through Google Play (`features/money/play_store.dart`) and must never show or mention sellers or other payment methods.
- Gift pictures are our own SVGs: `tools/artwork/gifts.py` draws `app/assets/gifts` (then update `GiftArt.builtIn`) and, with `lucky.cjs`, the lucky badges and frames in `server/artwork`; `ranking.cjs` draws the ranking and event badges.
- `render.yaml` and `deploy/start.sh`: one-service hosting.
- `functions/src` (old): core, settings, ledger, users, rooms, gifts, payments, withdrawals, groups, admin, games.
- Flutter 3.50 ships Material separately: import `package:material_ui/material_ui.dart`.

## Checks before a commit
```bash
cd server && npm test && npm run openapi      # needs PostgreSQL and Redis, see TESTING_REPORT.md
cd admin && npm run build && npm run check
scripts/e2e.sh                                # drives the admin panel in a browser
scripts/app-e2e.sh                            # app client code against the real server
cd app && flutter analyze && flutter test
cd functions && npm run build && npm run test:unit
firebase emulators:exec --only firestore --project demo-mehfil "npm --prefix functions run test:emulator"
firebase emulators:exec --only firestore,storage --project demo-mehfil "npm --prefix functions run test:rules"
firebase emulators:exec --only auth,functions,firestore,storage --project demo-mehfil "node functions/test/smoke.mjs"
```
The emulators need Java 25, plus two git-ignored files with dummy values; `.github/workflows/ci.yml` shows how to create them.
Screenshots: `cd app && flutter test tool/screenshots_test.dart --update-goldens` writes `docs/screenshots`; the same with `tool/live_screenshots_test.dart` for the connected app.
