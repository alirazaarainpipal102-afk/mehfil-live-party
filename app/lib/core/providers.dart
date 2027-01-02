import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'env.dart';
import 'models.dart';
import 'services.dart';
import 'voice.dart';

// Bound in main.dart to Firebase, or to the local preview.
final dbProvider = Provider<FirebaseFirestore>((_) => throw UnimplementedError());
final backendProvider = Provider<Backend>((_) => throw UnimplementedError());
final authProvider = Provider<AuthService>((_) => throw UnimplementedError());
final uploaderProvider = Provider<Uploader>((_) => throw UnimplementedError());
final voiceProvider = Provider<Voice>((_) => throw UnimplementedError());
/// True when the app talks to server/. Screens hide what that server does not offer yet.
final connectedProvider = Provider<bool>((_) => false);
/// Turns the address of a photo into a picture. Our server gives paths, which start with a slash.
final photos = Provider<ImageProvider Function(String url)>((_) => CachedNetworkImageProvider.new);
/// True in the version for Google Play: coins only through Google Play, and no coin sellers.
final playBuildProvider = Provider<bool>((_) => Env.playStore);
final prefsProvider = Provider<SharedPreferences>((_) => throw UnimplementedError());

final uidProvider = StreamProvider<String?>((ref) => ref.watch(authProvider).changes());
final myUid = Provider<String>((ref) => ref.watch(uidProvider).value ?? '');

final docProvider = StreamProvider.autoDispose.family<Doc?, String>(
  (ref, path) => ref.watch(dbProvider).doc(path).snapshots().map((s) => s.exists ? Doc.of(s) : null),
);
final userProvider = Provider.autoDispose.family<AsyncValue<User?>, String>(
  (ref, uid) => ref.watch(docProvider('users/$uid')).whenData((d) => d == null ? null : User(d)),
);

/// My profile. Creates it on the server the first time.
final meProvider = StreamProvider<User?>((ref) async* {
  final uid = ref.watch(uidProvider).value;
  if (uid == null) {
    yield null;
    return;
  }
  final auth = ref.watch(authProvider);
  final r = await ref.watch(backendProvider).call('bootstrapUser');
  if (r['refreshToken'] == true) await auth.refreshClaims();
  yield* ref.watch(dbProvider).doc('users/$uid').snapshots().where((s) => s.exists).map((s) => User(Doc.of(s)));
});
final me = Provider<User>((ref) => ref.watch(meProvider).value ?? User(const Doc('', {})));

final walletProvider = Provider.autoDispose<Doc>(
  (ref) => ref.watch(docProvider('wallets/${ref.watch(myUid)}')).value ?? const Doc('', {}),
);
final settingsProvider = Provider<Doc>(
  (ref) => ref.watch(docProvider('app_settings/public')).value ?? const Doc('', {}),
);
final giftsProvider = StreamProvider<List<Doc>>(
  (ref) => ref.watch(dbProvider).collection('gifts').orderBy('price').snapshots().map(docs).map((l) => l.where((g) => g.b('enabled')).toList()),
);

List<Doc> docs(QuerySnapshot<Json> q) => q.docs.map(Doc.of).toList();

final blocksProvider = StreamProvider<Set<String>>(
  (ref) => ref.watch(dbProvider).collection('users/${ref.watch(myUid)}/blocks').snapshots().map((q) => q.docs.map((d) => d.id).toSet()),
);

class LocaleNotifier extends Notifier<Locale> {
  @override
  Locale build() => Locale(ref.watch(prefsProvider).getString('lang') ?? 'en');
  void set(String code) {
    state = Locale(code);
    unawaited(ref.read(prefsProvider).setString('lang', code));
  }
}

final localeProvider = NotifierProvider<LocaleNotifier, Locale>(LocaleNotifier.new);

/// Client-written content (chat, moments, reports). The second write satisfies the anti-spam rule.
Future<void> postContent(WidgetRef ref, String collection, Json data) async {
  final db = ref.read(dbProvider), uid = ref.read(myUid);
  final batch = db.batch()
    ..set(db.collection(collection).doc(), {...data, 'uid': uid, 'createdAt': FieldValue.serverTimestamp()})
    ..set(db.doc('rate_limits/$uid'), {'at': FieldValue.serverTimestamp()});
  try {
    await batch.commit();
  } on FirebaseException catch (e) {
    throw AppError(e.code == 'permission-denied' ? 'resource-exhausted' : e.code, 'Could not send. Please wait a moment and try again.');
  }
}
