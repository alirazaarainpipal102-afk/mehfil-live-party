# Firestore schema
"Server" means only Cloud Functions write it. Exact read rules: `firestore.rules`. Indexes: `firestore.indexes.json`.
Money is whole numbers only. PKR is stored in paisa.

| Path | Contents | Writer |
|---|---|---|
| `users/{uid}` | publicId, username, displayName, photo, level, exp, vipLevel, role, status, isHost, isSeller, familyId, agencyId | Server |
| `users/{uid}/blocks/{uid}` | blocked people | Owner |
| `users/{uid}/notifications/{id}` | in-app notices | Server; owner may mark read |
| `usernames`, `user_ids`, `user_state` | uniqueness and current room | Server, private |
| `wallets/{uid}` | coins, diamonds, points, heldCoins, heldDiamonds, totalSpent, totalEarned | Server; owner reads |
| `transactions/{ref_n}` | immutable ledger: uid, currency, amount, balanceAfter, type, ref | Server; owner reads |
| `idempotency/{uid_requestId}` | first result of a money action, `expiresAt` | Server, private |
| `rooms/{id}` | title, category, type, hostId, coHosts, seatCount, level, onlineCount, announcement, music, karaoke | Server |
| `rooms/{id}/messages` | room chat | Members, paced |
| `rooms/{id}/private`, `invites`, `bans`, `karaoke_queue` | password hash, invitations, bans, singers | Server |
| `room_seats/{id}` | seat map with mute and lock | Server |
| `room_members/{id}/members/{uid}` | who is present | Server; own heartbeat |
| `gifts/{id}`, `music_tracks/{id}` | catalogue; every track needs a recorded licence | Admin function |
| `leaderboards/{kind_span_key}/entries` | daily and weekly scores | Server |
| `payments/{orderId}` | coins, paisa, provider, mode, status | Server |
| `coin_sellers`, `seller_applications`, `coin_requests` | sellers and trades | Server |
| `withdrawal_requests/{id}` | diamonds, paisa, rate at request time, flags, status, paymentRef | Server |
| `withdrawal_usage`, `payout_accounts`, `payment_refs` | limits, shared-account flags, used references | Server, private |
| `daily_progress/{uid_day}` | tasks | Server |
| `families/{id}` + `members`, `requests`, `events`, `claims`, `messages` | families | Server; members chat |
| `messages/{uidA_uidB}` + `items` | private chat | The two people |
| `friendships`, `follows` | relationships | Server |
| `moments/{id}` + `likes`, `comments` | posts | Author; likes by server |
| `agencies`, `hosts`, `host_applications`, `host_stats`, `salary_records` | host programme | Server |
| `games/{id}` + `hands/{uid}`, `secret/state` | games; hidden cards are private | Server |
| `reports/{id}`, `audit_logs/{id}` | moderation | Reporter / server |
| `app_settings/public` | all configurable numbers | Admin function |
| `rate_limits`, `rate_windows` | pacing | Rules / server |

**States.** Withdrawal: `pending_seller → pending_admin → approved → completed`, or `rejected` / `cancelled` with an automatic refund. Trade: `pending → accepted → completed`, or `cancelled`. Payment: `pending → paid`, `failed` or `mismatch`.

Set a Firestore TTL policy on `idempotency.expiresAt` after deployment.
