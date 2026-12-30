import 'dart:async';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_app_check/firebase_app_check.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'core/api.dart';
import 'core/env.dart';
import 'core/providers.dart';
import 'core/services.dart';
import 'core/voice.dart';
import 'preview/sample/sample.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  if (!kIsWeb) await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  final prefs = await SharedPreferences.getInstance();
  // Env.preview is a compile-time constant, so preview code is removed from configured builds.
  final overrides = Env.connected ? _server(prefs) : Env.preview ? Sample().overrides() : await _firebase();
  runApp(ProviderScope(retry: (n, e) => n < 3 && e is! AppError ? Duration(seconds: 1 << n) : null, overrides: [prefsProvider.overrideWithValue(prefs), ...overrides], child: const MehfilApp()));
}

List<Override> _server(SharedPreferences prefs) {
  if (!Env.apiUrl.startsWith('https://') && !kDebugMode) throw StateError('API_URL must use https');
  // A random id for this installation, so signing in again replaces its old session.
  final device = prefs.getString('device') ?? newRequestId();
  unawaited(prefs.setString('device', device));
  return apiOverrides(Api(Env.apiUrl, SecureSessionStore()), device);
}

Future<List<Override>> _firebase() async {
  await Firebase.initializeApp(options: Env.firebase);
  final fn = FirebaseFunctions.instanceFor(region: Env.region);
  if (Env.emulatorHost.isNotEmpty) {
    FirebaseFirestore.instance.useFirestoreEmulator(Env.emulatorHost, 8080);
    fn.useFunctionsEmulator(Env.emulatorHost, 5001);
    await fb.FirebaseAuth.instance.useAuthEmulator(Env.emulatorHost, 9099);
    await FirebaseStorage.instance.useStorageEmulator(Env.emulatorHost, 9199);
  } else if (Env.appCheck) {
    await FirebaseAppCheck.instance.activate(providerAndroid: kDebugMode ? const AndroidDebugProvider() : const AndroidPlayIntegrityProvider());
  }
  return [
    dbProvider.overrideWithValue(FirebaseFirestore.instance),
    backendProvider.overrideWithValue(FirebaseBackend(fn)),
    authProvider.overrideWithValue(FirebaseAuthService()),
    uploaderProvider.overrideWithValue(FirebaseUploader()),
    voiceProvider.overrideWithValue(AgoraVoice()),
  ];
}
