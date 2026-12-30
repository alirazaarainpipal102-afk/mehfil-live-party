# Mehfil Live Party · محفل لائیو پارٹی

Android voice-party app in English and Urdu: live audio rooms, gifts, families, karaoke and small games.

**Status: in development, not live.** The backend is moving from Firebase (`functions/`) to NestJS and PostgreSQL (`server/`), with a web admin panel (`admin/`). The Android app connects to the new server for sign-in, profile, wallet and live rooms; other screens still belong to the old one. It has never been connected to a real Firebase or Agora project, and no real payment has been made. See [DEVELOPMENT_PROGRESS.md](DEVELOPMENT_PROGRESS.md) for what works, what is untested and what is blocked.

| | |
|---|---|
| Package ID | `com.mehfilparty.app` (cannot change after the first Play upload) |
| App | Flutter 3.50.4, Dart 3.14, Riverpod, go_router — `app/` |
| Server | Firebase Cloud Functions (TypeScript, Node 22, `asia-south1`) — `functions/` |
| Voice | Agora RTC, tokens issued by the server only |

## Two kinds of build
- **Preview** (default, no configuration): sample people and rooms held in memory. A purple PREVIEW strip is always shown. No sound, no server, nothing saved.
- **Connected**: pass the Firebase values listed in [API_SETUP.md](API_SETUP.md). The sample data is compiled out.

## Commands
```bash
cd app && flutter pub get && flutter analyze && flutter test
cd app && flutter build apk --release --split-per-abi
cd functions && npm ci && npm run build && npm run test:unit
```
Emulator tests need Java 25 (firebase-tools 16); see [TESTING_REPORT.md](TESTING_REPORT.md).

## Documents
[Architecture](PROJECT_ARCHITECTURE.md) · [Database](DATABASE_SCHEMA.md) · [API setup](API_SETUP.md) · [Security](SECURITY.md) · [Progress](DEVELOPMENT_PROGRESS.md) · [Tests](TESTING_REPORT.md) · [Deployment](DEPLOYMENT_GUIDE.md)

Artwork (logo, coin, diamond, gifts) is original to this project. Fonts: Poppins, Noto Naskh Arabic, Noto Nastaliq Urdu (SIL OFL; licences in `app/assets/fonts`).
