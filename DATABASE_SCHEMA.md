# Database
PostgreSQL. The exact definition is `server/migrations/*.sql`; apply with `npm run migrate`. Money is whole numbers (`bigint`); PKR in paisa, USD in cents.

| File | Tables |
|---|---|
| 001 identity | users, profiles, user_identities, otp_codes, sessions, user_active_days, push_devices |
| 002 admin | admin_accounts, admin_roles, admin_permissions, role and account links, admin_sessions, admin_setup_tokens, admin_recovery_codes, admin_login_events, audit_logs, approval_requests, app_settings |
| 003 money | accounts (wallets), ledger_transactions, ledger_entries, views coin_ledger and earnings_ledger, idempotency_keys, recharge_packages, payment_methods, recharge_orders, payments, sellers, seller_transactions, withdrawals, withdrawal_events |
| 004 rooms and social | seat_layouts, rooms, room_members, room_visits, microphone_seats, messages, conversations, friendships, follows, user_blocks, families, family_members, agencies, agency_members, hosts, compensation_rules |
| 005 gifts and membership | gift_categories, gifts, gift_transactions, golden_glory_collections, golden_glory_completions, frames, entrance_effects, badges, banners, vip_levels, svip_levels, memberships, inventory |
| 006 games and operations | games, game_questions, game_sessions, game_players, blind_box_rewards, game_rewards, rankings, events, event_scores, notification_campaigns, notifications, reports, moderation_actions, support_tickets, support_messages |
| 007 reference data | roles, permissions, packages (PKR 300 = 1,000,000), seat layouts 8/12/16/32, gift categories, starter gifts, the ten Golden Glory gifts, VIP and SVIP levels |
| 010 content | media_assets (uploaded pictures, kept in the database until object storage exists), golden_glory_rewards, guards on gift and Golden Glory records |
| 020 recharge, withdrawals, sellers | private_files (receipts and payout proofs), seller_settlements, seller_complaints, and new columns on recharge_orders, payments, sellers, seller_transactions, withdrawals |
| 030 hosts and agencies | agency_terms, agency_membership_history, agency_requests, payroll_months, payroll_lines; views host_days (from mic_sessions) and host_gifts. Replaces host_earnings and host_activity |
| 040 notifications, reports, support | attachments (private screenshots), plus delivery, case and ticket columns on the 006 tables |
| 050 memberships | rules and renewal on vip_levels and svip_levels, reminder columns on memberships (a paid period cannot be changed); view active_memberships, function coins_spent; checks on inventory |
| 051 membership artwork | builtin_artwork: which pictures of `server/artwork` were loaded. `migrate` adds each once: moving emblems, and the frames, badges and entrances of the levels |
| 060 families, friends, chat | family_requests, family_log (append-only), plus join rules, read marks, message request ids and chat pictures on the 004 and 040 tables |
| 061 family ranking | family_stints, a view: who was in which family when |
| 140 family room, level, tasks | family_tasks (goals and points), family_checkins (one a day for each person), family_task_rewards (append-only, each task once in its day or week), `families.points`, `family_level()`, one open room for each family |
| 110 decorations | decorations (bubbles, banners, name tags, mic waves, room backgrounds), more_offers on every kind of item (7 days, 30 days, for good), decoration columns on inventory (one worn of each kind), bubble_id on vip_levels and svip_levels, hidden_entry on profiles, granted_by and grant_reason on memberships (only a given period can be ended early) |
| 111 level prices | first prices, days and benefits of VIP 1 to 10 and SVIP 1 to 10, only where the owner had set none |
| 100 lucky gifts and room totals | 42 more gifts, category lucky, lucky_odds, lucky_draws (append-only), lucky_points, lucky_milestones; room_gift_totals and room_gift_days, which triggers keep from gift_transactions |
| 101 gift drawer | Category prime with 8 gifts; gift_transactions.combo; setting gift_banner_min_coins; builtin_badges (Prime, Lucky Champion); boards lucky and golden_glory for events; the daily Lucky Champion event |

Rules the database itself enforces: a finished withdrawal cannot change, a settlement cannot be edited, and one payment reference buys coins or seller stock once; a paid host or agency line is final; Golden Glory prices are fixed at 5 to 50 million, completion needs ten recorded gifts, its rewards need a completion, and a gift record changes only through a ledger reversal; one open withdrawal per person; a payment reference credits once; an order is "paid" only with a ledger transaction; an approver is never the requester. VIP and SVIP levels are disabled until the owner sets prices.

---

# Old Firestore schema (still used by the app)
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
