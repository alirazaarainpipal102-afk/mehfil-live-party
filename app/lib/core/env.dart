import 'package:firebase_core/firebase_core.dart';

/// Build-time configuration, passed with --dart-define. These are public client identifiers;
/// secrets (Agora certificate, payment salts, service accounts) exist only on the server.
abstract final class Env {
  static const apiKey = String.fromEnvironment('FIREBASE_API_KEY');
  static const appId = String.fromEnvironment('FIREBASE_APP_ID');
  static const projectId = String.fromEnvironment('FIREBASE_PROJECT_ID');
  static const senderId = String.fromEnvironment('FIREBASE_SENDER_ID');
  static const bucket = String.fromEnvironment('FIREBASE_STORAGE_BUCKET');
  static const googleClientId = String.fromEnvironment('GOOGLE_SERVER_CLIENT_ID');
  static const appCheck = bool.fromEnvironment('APP_CHECK');
  /// Address of server/, such as https://example.com/api. When set, the app uses it and not Firebase.
  static const apiUrl = String.fromEnvironment('API_URL');
  static const connected = apiUrl != '';
  /// The version for Google Play. Google's rules allow it to sell coins only through Google Play and to point to no other way.
  static const playStore = bool.fromEnvironment('PLAY_STORE');
  static const emulatorHost = String.fromEnvironment('EMULATOR_HOST');
  static const region = 'asia-south1';

  /// Without a server the app opens as a local, clearly labelled design preview.
  static const preview = !connected && projectId == '';

  static FirebaseOptions get firebase => const FirebaseOptions(
    apiKey: apiKey, appId: appId, messagingSenderId: senderId, projectId: projectId, storageBucket: bucket,
  );
}
