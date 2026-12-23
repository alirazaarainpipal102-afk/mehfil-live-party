# Architecture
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
