# Deployment guide
## Try it online (Render, free plan)
`render.yaml` was checked against Render's documentation but has never been run there. Prices seen 30 December 2026 on [Render](https://render.com/pricing.md).
1. Open an account at render.com with GitHub, then **New → Blueprint** and choose this repository.
2. Fill in two values. `BOOTSTRAP_ADMIN_EMAIL`: your email. `TEST_PHONES`: your own number and a 6-digit code you choose, such as `+923001234567=` followed by the code. Everything else is created by itself. Do not share these values in a chat.
3. When it is live, open **Logs** and use the one-time link to choose the administrator password. If an hour has passed, restart the service for a new link. Anyone who can read the log can use the link, so use it at once.
4. In GitHub → Settings → Secrets and variables → Actions → Variables, add `API_URL` = `https://<your address>.onrender.com/api`, then run **Android build** (section 1 below).
5. Check in the activity log that the IP address shown for your sign-in is your own. If not, `TRUST_PROXY_HOPS` is wrong for this host.

| | Free, for trying | Paid, for real users |
|---|---|---|
| Service (server and panel) | $0; sleeps after 15 quiet minutes, about a minute to wake | from $7 a month |
| PostgreSQL | $0; **deleted about 30 days after creation**, no backups | from $6 a month plus $0.30 per GB |
| Redis | $0 | $0 is enough at first |

On Render the server uses the database owner account, so the extra protection of `sql/app_role.sql` is missing until it is set up by hand. Do that before real money.

## New server and admin panel
Tested on a development machine only; not deployed anywhere yet. Needs Node 22, PostgreSQL 16+, Redis 7+, and one HTTPS proxy in front of both services.
1. In `server/`: copy `.env.example` to `.env` and fill it in, then `npm ci && npm run build`.
2. `npm run migrate` with `MIGRATE_DATABASE_URL` set to the owner account, then run `sql/app_role.sql` once (instructions inside) and use `mehfil_app` in `DATABASE_URL`.
3. `npm start`. `GET /health` answers `{"ok":true}`.
4. In `admin/`: set `API_URL`, then `npm ci && npm run build && npm start`.
5. First Super Admin: `npm run admin:create -- you@example.com "Your Name"` in `server/`, and open the link it prints.

The scripts read real environment variables; load the file with `set -a; . ./.env; set +a`.

**Opening recharge, withdrawals and seller sales.** All three are closed after installation; read section 6 first.
1. Money settings → Ways to pay: write the account number and title, and turn the method on. Google Play can be turned on once its key is set (API_SETUP.md, section 4).
2. Money settings: open each part. Only a Super Admin can.
3. For each payment: find it in your own statement, then type its reference and amount under Recharge. Coins are added at that moment.
4. The panel never sends money. For withdrawals, refunds and seller settlements, transfer the money yourself and record the reference.

Seller commission has two parts: extra coins when a seller buys stock, and an extra percentage when the platform pays the seller back for customer withdrawals.

**Backup and recovery.** Every day: `pg_dump -Fc "$MIGRATE_DATABASE_URL" -f mehfil-$(date +%F).dump`, kept in a different place, plus point-in-time recovery from the database host before real money is used. Restore into an empty database with `pg_restore --no-owner -d "$NEW_URL" file.dump`, run `sql/app_role.sql`, then open Reconciliation in the panel. Dump and restore were tried once on a small database. Redis holds only rate limits and needs no backup. Practise a restore every month.

---

# Old Firebase guide
None of these steps has been carried out yet. Steps 2 onward need the paid Blaze plan.

## 1. Get an APK without a computer
GitHub → Actions → **Android build** → Run workflow. When it ends, open the run on the phone, signed in to GitHub, and download `mehfil-live-N.apk` at the bottom. That one file fits 32-bit and 64-bit phones and is called "Mehfil Test N" on the phone; each build installs next to earlier ones, so delete old ones when you like. The workflow installs and opens it on a virtual phone first. `mehfil-android-N` holds the `.aab` for Google Play, with the final app id.

The two versions differ: the APK sells coins through sellers, JazzCash, Easypaisa and bank transfer; the `.aab` is built with `PLAY_STORE=true`, sells coins only through Google Play and shows no sellers. Never upload the APK to Google Play.

## 2. Server settings
Copy `functions/.env.example` to `functions/.env`, fill in `AGORA_APP_ID` and `BOOTSTRAP_ADMIN_EMAIL` (your Google sign-in address). Then:
```bash
firebase login
```
```bash
firebase use --add
```
```bash
firebase functions:secrets:set AGORA_APP_CERTIFICATE
```
```bash
firebase functions:secrets:set JAZZCASH_PASSWORD
```
```bash
firebase functions:secrets:set JAZZCASH_INTEGRITY_SALT
```
Enter `unset` for the two JazzCash secrets until you have credentials.

## 3. Deploy
```bash
npm --prefix functions ci
```
```bash
firebase deploy --only firestore,storage,functions
```

## 4. First administrator
Sign in to the connected app with Google using the `BOOTSTRAP_ADMIN_EMAIL` address, sign out and in again. Profile → Admin dashboard appears. Add the starter gifts from the catalogue tab, then clear `BOOTSTRAP_ADMIN_EMAIL` and deploy functions again.

## 5. Signing key for Google Play
```bash
keytool -genkeypair -v -keystore mehfil-release.jks -alias mehfil -keyalg RSA -keysize 4096 -validity 10000
```
Keep two offline copies. Add GitHub **secrets** `ANDROID_KEYSTORE_BASE64` (output of `base64 -w0 mehfil-release.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`. Upload the `.aab` to Play's internal testing track and add Play's app-signing SHA-1 to Firebase.

## 6. Before real money: owner decisions
**The economy at the requested rate (2,000,000 coins = 1 USD = 280 PKR)**
- Of each 100 PKR spent on gifts, the host earns 50 and an agency 5. Salary tiers add up to 10 more, leaving about 35 before Agora, Firebase, tax and payment fees. A 15% store fee leaves about 20; a 30% fee about 5. Lower the host share or the salaries first.
- Every free reward has a cash value. Points become coins at 1:10. The daily tasks and wheel give one account roughly 330 points = 3,300 coins ≈ 0.46 PKR a day; through gifts half of that can reach a withdrawal. One person with many fake accounts can farm it. Set `pointsToCoins` to 0 if withdrawals open.
- Unspent coins and diamonds are a debt. Keep cash to cover all withdrawable diamonds.
- The USD/PKR rate is fixed by hand. If the rupee falls, the 280 figure loses money on dollar costs. Review it weekly.

**Policy and law (get professional advice; this is not legal advice)**
- Google Play's [payments policy](https://support.google.com/googleplay/android-developer/answer/9858738) requires Play billing for virtual currency sold inside a Play app. Coin sellers on WhatsApp and JazzCash checkout conflict with it. Google opened other billing methods in the US, UK and EEA from June 2026 and [plans the rest of the world by September 2027](https://propakistani.pk/2026/06/27/google-play-store-cuts-fees-and-allows-third-party-billing/); no date for Pakistan was found (checked 30 December 2026). So the app has two versions with the same accounts and wallet (section 1): Google Play billing in the Play version, the other ways in the APK given out by link. The Play version must not mention the APK or the sellers.
- Google Play's [gambling policy](https://support.google.com/googleplay/android-developer/answer/9877032) (checked 30 December 2026) forbids letting people stake money, or items bought with money, for a prize of real value. Coins can reach a withdrawal through gifts, so no game may cost coins or pay coins in the Play version. Games give points only, and the blind box is free.
- Google's fee is [15% of the first $1 million a year](https://support.google.com/googleplay/android-developer/answer/112622), and more above it. A gift's receiver can withdraw about PKR 70 of each PKR 300 at the 50% starting share. Google can also return a buyer's money after the coins were given away; the missing coins are then owed by the buyer, but the receiver keeps the earnings. Check the giver before paying a large withdrawal.
- Buying, holding and cashing out value may fall under State Bank of Pakistan payment rules, anti-money-laundering checks and tax. Keep payments, trading and withdrawals off until a lawyer and your merchant provider agree in writing.
- The lucky wheel is free and nothing can be staked in games. Keep it so: paid chances with cashable prizes are gambling.
- Publish a privacy policy, terms and an account-deletion page, use an adults-only setting for hosts, and license all music.

**Switches** (admin dashboard, all off by default): payments `disabled → mock → sandbox → live` (live needs the legal-approval switch), coin trading, withdrawals.
