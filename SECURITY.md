# Security
## New server and admin panel
- Phone codes: 5 minutes, five guesses, limits per number and per address, stored only as a keyed hash. Refresh tokens rotate; reuse of an old one ends the session.
- Administrators: password (scrypt) plus authenticator code for everyone, ten one-time recovery codes, lock after five failures, 30-minute idle limit, one-time setup links that expire in an hour, sign-in history with new-device marking.
- Password recovery goes through another Super Admin, or `npm run admin:create -- email "Name" --reset-mfa` on the server.
- `TEST_PHONES` gives fixed codes to numbers the owner lists. Keep it short, use private codes, and never give such an account real value.
- The app keeps its session in Android's encrypted storage, and release builds refuse an address without https.
- Artwork uploads: content administrators only; PNG, JPEG, WebP and GIF recognised from their bytes (no SVG), 2 MB still, 8 MB animated. Items accept only uploaded files, never outside addresses.
- Reversing a gift follows the same dual-approval limit as a balance adjustment.
- Coins are added only when an administrator types the reference and amount from the real statement and both match the order. Reused references are refused; reused screenshots are pointed out.
- Two administrators are needed for a recharge of 50 million coins or a withdrawal of $100 (per person in 24 hours) and for 10 million of seller stock (per administrator in 24 hours). A Super Admin can change these limits under Money settings.
- Receipts and payout proofs are stored in the database, at most 2 MB, checked to be real pictures, and shown only to their owner and administrators with the right role. Report downloads are logged.
- A seller sees a customer's account number only after accepting the payout.
- What software cannot check: whether money really arrived. The reviewer must look at the bank or wallet statement, not at the screenshot.
- Keep two Super Admins. Keep `MFA_ENCRYPTION_KEY` backed up separately from the database.
- Support screenshots and report evidence are served only to the sender and to staff whose role covers that ticket or report. The file type is read from the file itself.
- Finance staff see a support ticket only while it is escalated. Banning from a report needs the same role and fresh code as banning from the user's page.
- Tickets, reports and their screenshots stay after an account is deleted, so disputes can be settled. State this in the privacy policy; there is no automatic clean-up yet.
- A banned person cannot sign in and so cannot open a ticket; give them an outside contact address.
- New-device sign-ins are marked in the log; nobody is emailed about them yet.

## Old Firebase design
## What is enforced
- Users cannot write wallets, transactions, payments, withdrawals, seats, roles or levels: rules deny it and tests prove it.
- Balances never go below zero; concurrent spending, repeated requests and replayed callbacks are tested.
- Diamonds are held when a withdrawal is requested and refunded if it is rejected. Only an administrator approves, nobody reviews their own, and a payment reference works once.
- In a coin trade, the side that received the cash is the only one who can release the coins (or an administrator in a dispute).
- An admin or moderator role needs both the signed token and the server profile to agree, so removal is immediate. Staff actions are in `audit_logs`.
- Room passwords are stored hashed. Agora tokens last 15 minutes and allow speaking only from a seat.
- Uploads: size and type limits, own folder only; private-chat media only for the two people.

## Secrets
| Secret | Where |
|---|---|
| `AGORA_APP_CERTIFICATE` | New server: environment. Old backend: Firebase secret |
| `JAZZCASH_PASSWORD`, `JAZZCASH_INTEGRITY_SALT` | Firebase secrets |
| Android keystore and passwords | GitHub Actions secrets, plus your own offline backup |
| Firebase service account | Not needed in the app or repository |

The Firebase API key inside an Android app is a public identifier, not a secret; restrict it to `com.mehfilparty.app` and your SHA-1. If a real secret is ever pasted in a chat or commit, replace it.

## Do before launch
1. Turn on Agora co-host authentication, so a listen-only token cannot publish.
2. Register App Check with Play Integrity, test it, then set `ENFORCE_APP_CHECK=true`.
3. Limit phone sign-in to Pakistan in Firebase Authentication's SMS region policy, and set budget alerts.
4. Use two-step verification on every administrator's Google account. Keep two administrators.
5. Have someone independent review rules and money functions.

## Known gaps
- The app shows no push notifications and has no automatic image or voice moderation; reports are handled by people.
- Sellers and withdrawals rely on people sending money outside the app. The app can record a reference but cannot confirm the money moved.
- Several accounts on one phone are not detected. A shared payout number is flagged to the administrator.
- Moderation lists contain no words until you add them.
