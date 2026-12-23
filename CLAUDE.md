# Working notes for Claude Code
Read DEVELOPMENT_PROGRESS.md first: it holds the exact stopping point and the next task. Update it and TESTING_REPORT.md with every milestone.

## Rules that must not be broken
- Only `functions/src/ledger.ts` changes balances. Clients never write wallets, gifts, payments, withdrawals, seats or roles.
- Every callable uses `call()` from `core.ts`; money operations also use `once()` with a client `requestId`.
- No secret in `app/`, in the repository or in `.env.example`. Agora certificate and payment salts are Firebase secrets.
- Payments, trading and withdrawals stay off by default. Never call them working without a real sandbox/live test.
- Do not mark anything complete that was not run. Ask the owner before enabling a paid service.
- No copyrighted game names, music or artwork. The card game is our own "Rang Cards", not UNO.
- New user-visible text goes in both `app/lib/l10n/app_en.arb` and `app_ur.arb`; run `flutter gen-l10n`.

## Map
- `app/lib/core` services, models, theme, voice; `app/lib/features/*` screens; `app/lib/preview` in-memory sample backend.
- `functions/src`: core, settings, ledger, users, rooms, gifts, payments, withdrawals, groups, admin, games.
- Flutter 3.50 ships Material separately: import `package:material_ui/material_ui.dart`.

## Checks before a commit
```bash
cd app && flutter analyze && flutter test
cd functions && npm run build && npm run test:unit
firebase emulators:exec --only firestore --project demo-mehfil "npm --prefix functions run test:emulator"
firebase emulators:exec --only firestore,storage --project demo-mehfil "npm --prefix functions run test:rules"
firebase emulators:exec --only auth,functions,firestore,storage --project demo-mehfil "node functions/test/smoke.mjs"
```
The emulators need Java 25, plus two git-ignored files with dummy values; `.github/workflows/ci.yml` shows how to create them.
Screenshots: `cd app && flutter test tool/screenshots_test.dart --update-goldens` writes `docs/screenshots`.
