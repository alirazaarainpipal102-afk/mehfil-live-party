# Architecture
```
Android app (Flutter) ──HTTPS──► server/ (NestJS) ──► PostgreSQL   all records and money
Admin panel (Next.js) ──HTTPS──►        │         ──► Redis        rate limits, later live events
                                        └─ later: voice tokens, push, SMS, file storage
```
The product moves from Firebase to this stack as the master specification requires. **Today the new server has sign-in, accounts, the ledger and the first admin modules. The Android app, built with `API_URL`, uses the new server for sign-in, profile, wallet and settings, and hides everything else. Built without it, it is the preview or the old Firebase app.**

## Decisions
- **PostgreSQL is the authority for money.** Double-entry ledger: every transaction sums to zero in coins and, separately, in earnings. Triggers reject direct balance edits, overdrafts, reused references and changes to history. The server's database role owns no tables, so it cannot switch the triggers off.
- **Four separate balances per person**: Purchased Coins, Eligible Earnings, Pending Earnings, Reserved for withdrawal (plus seller stock). Nothing converts one unit to the other.
- **Administrators are not app users.** Separate table, cookie sessions, password plus authenticator code, 11 roles. Permissions are read from the database on every request, so a change applies at once.
- **Sensitive actions** need a code entered in the last five minutes. Adjustments that reach the limit (default 10 million in 24 hours per administrator) wait for a second administrator.
- **Access is refused by default**: a route without a declared rule cannot be called.
- **Notifications are inbox first.** Every message is a row the app can always read; push is an extra. A worker inside the server sends campaigns in batches and pushes, and several servers can run it together. Use `notify()` for messages to one person.
- **Reports copy their evidence** at the moment of reporting, and case history is in the unchangeable `moderation_actions` table.
- **Support screenshots are in PostgreSQL**, at most 3 MB each, because they are private and few. Public media will need object storage.
- **SQL is written by hand**, without an ORM, so locks and constraints are visible.

### Third-party services and credentials
| Service | For | Credential | State |
|---|---|---|---|
| PostgreSQL 16+, Redis 7+ | everything | `DATABASE_URL`, `REDIS_URL` | Required |
| Google sign-in | user sign-in | `GOOGLE_CLIENT_IDS` (public ids) | Built; needs the owner's Google project |
| SMS provider | phone codes | not chosen | Interface built; only a development logger exists |
| LiveKit or Agora | voice | — | Phase 3 |
| Firebase Cloud Messaging | push to phones | `FIREBASE_SERVICE_ACCOUNT` | Built (HTTP v1); needs the owner's Firebase project; never sent to a real phone |
| Object storage | photo and media uploads | — | Later phases |

Libraries: server — NestJS, Fastify, pg, ioredis, jose, zod. Panel — Next.js, React, qrcode.

---

# Old Firebase design (still used by the app)
```
Android app (Flutter)
  ├─ reads live data ───────────► Firestore   (security rules)
  ├─ actions: join, gift, trade ► Cloud Functions ─► Firestore (transactions)
  ├─ photos, voice notes ───────► Cloud Storage (rules)
  └─ audio ─────────────────────► Agora, with a 15-minute token from agoraToken()
JazzCash ─ signed callback ─────► jazzcashCallback()
```
## Decisions
- **Server decides, app displays.** Seats, bans, balances, levels, game moves and dice are computed in Cloud Functions. The app writes directly only for chat, moments, comments, block lists and reports; the rules check each of these.
- **One path for every action**: sign-in → input validation → rate limit → ban check → role → handler (`core.ts`).
- **One path for money**: `Ledger` changes the wallet and writes an immutable history row in the same transaction. `once()` makes a repeated tap or network retry return the first result.
- **Voice**: a listener gets a listen-only token. Sitting on a seat gives a speaking token. Mute, kick and seat removal are applied by the app at once; the token expires in 900 seconds. For hard enforcement against a modified app, switch on Agora *co-host authentication* (API_SETUP.md).
- **Presence**: the app refreshes `lastSeen`; `sweep` runs every 5 minutes and removes people who vanished.
- **Configurable**: rates, shares, packages, tasks, wheel, salary tiers and limits are in `app_settings/public`, edited from the admin dashboard.
- **Room growth**: gifts add room experience. Seats: 12, then 15 (level 3), 20 (5), 25 (8), 30 (10).
- **Preview mode** swaps the backend for in-memory data when no Firebase project is configured.

## Android
Foreground service `VoiceService` keeps a room audible in the background. Permissions: microphone, Bluetooth, notifications, network. Camera, phone state and overlay permissions pulled in by libraries are removed.

## Known scaling limits
Each room message is read once by every person in the room, so large rooms cost Firestore reads: 100 people × 1,000 messages = 100,000 reads. Leaderboards are updated in the gift transaction; one very busy receiver is limited by Firestore's sustained write rate per document (roughly one per second), and bursts are retried. Move room chat to Realtime Database and shard counters before large campaigns.
