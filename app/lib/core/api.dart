import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_riverpod/misc.dart' show Override;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart' show ImageProvider;

import 'env.dart';
import 'models.dart';
import 'providers.dart';
import 'services.dart';
import 'voice.dart';

/// Keeps the session between launches.
abstract class SessionStore {
  Future<String?> read();
  Future<void> write(String? value);
}

/// Encrypted with a key held by the Android Keystore.
class SecureSessionStore implements SessionStore {
  static const _s = FlutterSecureStorage(), _key = 'session';
  @override
  Future<String?> read() async {
    try {
      return await _s.read(key: _key);
    } catch (_) {
      // The Keystore key can be lost, for example after a system restore. Signing in again fixes it.
      await _s.deleteAll();
      return null;
    }
  }

  @override
  Future<void> write(String? value) => value == null ? _s.delete(key: _key) : _s.write(key: _key, value: value);
}

/// HTTP client for server/. Adds the access token and renews it once when it has expired.
class Api {
  Api(this.base, this._store, {http.Client? client, this.timeout = const Duration(seconds: 70)}) : _http = client ?? http.Client();
  final String base;
  final SessionStore _store;
  final http.Client _http;

  /// Long, because a free host needs about a minute to wake up.
  final Duration timeout;
  final _uid = StreamController<String?>.broadcast();
  Json? _session;
  bool _loaded = false;
  Future<bool>? _refreshing;

  String? get uid => _session?['userId'] as String?;

  /// For the live connection. Call the server first, so that it is fresh.
  String get accessToken => _session?['accessToken'] as String? ?? '';
  Stream<String?> changes() async* {
    await _load();
    yield uid;
    yield* _uid.stream;
  }

  Future<void> _load() async {
    if (_loaded) return;
    final raw = await _store.read();
    if (_loaded) return;
    _loaded = true;
    try {
      if (raw != null) _session = Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } on FormatException {
      await _store.write(null);
    }
  }

  Future<void> setSession(Json? s) async {
    final before = uid;
    _loaded = true;
    _session = s == null ? null : {'userId': s['userId'], 'accessToken': s['accessToken'], 'refreshToken': s['refreshToken']};
    await _store.write(_session == null ? null : jsonEncode(_session));
    if (uid != before) _uid.add(uid);
  }

  Future<http.Response> _send(String method, String path, Object? body, String? token, [String type = 'image/jpeg']) async {
    final r = http.Request(method, Uri.parse('$base$path'))..headers.addAll({if (token != null) 'authorization': 'Bearer $token'});
    if (body is Uint8List) {
      r.headers['content-type'] = type; // The server looks at the file itself.
      r.bodyBytes = body;
    } else if (body != null) {
      r.headers['content-type'] = 'application/json';
      r.body = jsonEncode(body);
    }
    try {
      return await http.Response.fromStream(await _http.send(r).timeout(timeout)).timeout(timeout);
    } on TimeoutException {
      throw const AppError('offline', 'The server is taking too long. Please try again.');
    } on Exception {
      throw const AppError('offline', 'Could not reach the server. Check your internet connection.');
    }
  }

  /// Decoded JSON: a map, a list, or null.
  Future<Object?> call(String method, String path, [Json? body]) async => _decode(await _signed(method, path, body));

  /// Sends a picture, or a sound of [type], as it is and returns its id.
  Future<String> upload(String path, Uint8List file, {String type = 'image/jpeg'}) async => '${(_decode(await _signed('POST', path, file, type))! as Map)['id']}';

  /// A private picture; its address works only with the sign-in.
  Future<Uint8List> picture(String path) async {
    final r = await _signed('GET', path, null);
    if (r.statusCode >= 400) _decode(r);
    return r.bodyBytes;
  }

  Future<http.Response> _signed(String method, String path, Object? body, [String type = 'image/jpeg']) async {
    await _load();
    final used = _session?['accessToken'] as String?;
    var r = await _send(method, path, body, used, type);
    if (r.statusCode == 401 && used != null) {
      // Another request may have renewed the token while this one was on its way.
      final renewed = _session?['accessToken'] != used || await (_refreshing ??= _refresh().whenComplete(() => _refreshing = null));
      if (renewed && _session != null) r = await _send(method, path, body, _session!['accessToken'] as String, type);
      if (r.statusCode == 401) await setSession(null);
    }
    return r;
  }

  /// Signed-out request: never sends or renews a token.
  Future<Json> open(String method, String path, [Json? body]) async => Map<String, dynamic>.from(_decode(await _send(method, path, body, null))! as Map);

  /// False only when the server refused the token. A network failure throws and keeps the person signed in.
  Future<bool> _refresh() async {
    final r = await _send('POST', '/v1/auth/refresh', {'refreshToken': _session!['refreshToken']}, null);
    if (r.statusCode == 401) return false;
    await setSession(Map<String, dynamic>.from(_decode(r)! as Map));
    return true;
  }

  static Object? _decode(http.Response r) {
    Object? data;
    try {
      if (r.bodyBytes.isNotEmpty) data = jsonDecode(utf8.decode(r.bodyBytes));
    } on FormatException {
      if (r.statusCode < 400) throw const AppError('offline', 'The server gave an unexpected answer. Please try again.');
    }
    if (r.statusCode < 400) return data;
    final e = data is Map && data['error'] is Map ? data['error'] as Map : const {};
    final code = '${e['code'] ?? ''}';
    // The codes the app already translates; see friendly().
    throw AppError(
      switch (code) {
        'account_blocked' || 'wrong_code' || 'username_taken' || 'withdrawal_open' || 'needs_approval' || 'insufficient_balance' || 'play_unavailable' || 'purchase_invalid' || 'other_account' ||
        'wrong_room_password' || 'invite_only' || 'room_not_open' || 'room_full' || 'room_exists' || 'room_banned' || 'room_locked' || 'rooms_restricted' ||
        'seat_taken' || 'no_free_seat' || 'seat_locked' || 'seat_reserved' || 'seats_busy' || 'mic_by_request' || 'mic_by_invite' || 'muted_by_moderator' || 'chat_muted' || 'words_not_allowed' ||
        'payments_off' || 'withdrawals_off' || 'trading_off' || 'reference_used' || 'too_many_orders' || 'expired' || 'file_used' || 'complaint_open' || 'too_late' || 'price_changed' || 'not_eligible' || 'already_owned' || 'lower_level' || 'not_renewable' || 'item_expired' || 'gifts_closed' || 'not_in_room' || 'already_reported' || 'own_account' || 'too_many_tickets' || 'ticket_closed' || 'not_an_image' || 'not_a_sound' || 'attachment_missing' ||
        'yourself' || 'you_blocked' || 'contact_refused' || 'wait_for_reply' || 'pictures_later' || 'messaging_restricted' || 'family_name_taken' || 'in_family' || 'family_full' || 'family_invite_only' || 'family_refused' || 'family_suspended' || 'family_request_gone' || 'owner_must_hand_over' || 'not_in_family' || 'family_elders_only' || 'family_owner_only' || 'family_room_exists' || 'checked_in' || 'task_open' || 'task_collected' || 'not_allowed_on_person' ||
        'game_closed' || 'at_a_table' || 'game_started' || 'game_full' || 'few_players' || 'few_questions' || 'not_table_host' || 'not_at_table' || 'game_not_running' || 'illegal_move' || 'friends_only' || 'room_table' || 'box_closed' || 'few_points' || 'round_over' || 'round_limit' => code,
        'too_large' => 'picture_too_large',
        'not_configured' => 'unavailable',
        _ => switch (r.statusCode) { 400 => 'invalid-argument', 401 => 'unauthenticated', 403 => 'permission-denied', 404 => 'not-found', 409 => 'failed-precondition', 429 => 'resource-exhausted', _ => 'unavailable' },
      },
      '${e['message'] ?? 'The server is not available right now. Please try again.'}',
    );
  }
}

class ApiAuth implements AuthService {
  ApiAuth(this._api, this._deviceId, {Future<String?> Function()? googleToken}) : _googleToken = googleToken ?? _google;
  final Api _api;
  final String _deviceId;
  final Future<String?> Function() _googleToken;
  static bool _googleReady = false;

  @override
  String? get uid => _api.uid;
  @override
  Stream<String?> changes() => _api.changes();

  Json get _device => {'deviceId': _deviceId, 'deviceName': 'Android'};

  @override
  Future<void> sendCode(String phone, {required onSent, required onError}) async {
    try {
      await _api.open('POST', '/v1/auth/otp/request', {'phone': phone});
      onSent(phone);
    } on AppError catch (e) {
      onError(e);
    }
  }

  /// Here the "verification id" is the phone number itself.
  @override
  Future<void> confirmCode(String verificationId, String code) async =>
      _api.setSession(await _api.open('POST', '/v1/auth/otp/verify', {'phone': verificationId, 'code': code, ..._device}));

  @override
  Future<void> google() async {
    final token = await _googleToken();
    if (token != null) await _api.setSession(await _api.open('POST', '/v1/auth/google', {'idToken': token, ..._device}));
  }

  /// Null when the person closed the Google window.
  static Future<String?> _google() async {
    try {
      if (!_googleReady) await GoogleSignIn.instance.initialize(serverClientId: Env.googleClientId.isEmpty ? null : Env.googleClientId);
      _googleReady = true;
      final token = (await GoogleSignIn.instance.authenticate()).authentication.idToken;
      if (token == null) throw const AppError('unavailable', 'Google sign-in failed. Please try again.');
      return token;
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) return null;
      throw AppError('unavailable', e.description ?? 'Google sign-in failed');
    }
  }

  @override
  Future<void> refreshClaims() async {}

  /// Signs out on the phone even when the server cannot be reached.
  @override
  Future<void> signOut() async {
    try {
      await _api.call('POST', '/v1/auth/logout');
    } on AppError catch (_) {}
    if (_googleReady) await GoogleSignIn.instance.signOut();
    await _api.setSession(null);
  }
}

/// The operations of the shared screens that exist on the new server.
class ApiBackend implements Backend {
  ApiBackend(this._api, this._changed);
  final Api _api;
  final void Function() _changed;
  @override
  Future<Json> call(String name, [Json data = const {}]) async {
    switch (name) {
      case 'updateProfile':
        final gender = data['gender'], country = '${data['country'] ?? ''}';
        await _api.call('PATCH', '/v1/me', {
          'displayName': data['displayName'], 'bio': data['bio'], 'gender': gender == 'unspecified' ? null : gender, 'country': country.isEmpty ? null : country,
          if (data['username'] != null) 'username': data['username'],
          if (data['photoUrl'] != null) 'photoUrl': data['photoUrl'], if (data['coverUrl'] != null) 'coverUrl': data['coverUrl'],
        });
        _changed();
      case 'deleteAccount':
        await _api.call('DELETE', '/v1/me');
      default:
        throw const AppError('unavailable', 'This is not available yet.');
    }
    return {};
  }
}

final apiProvider = Provider<Api>((_) => throw UnimplementedError());

/// Which sign-in buttons work on this server.
final signInMethodsProvider = FutureProvider<({bool phone, bool google})>((ref) async {
  if (!ref.watch(connectedProvider)) return (phone: true, google: true);
  final m = await ref.watch(apiProvider).open('GET', '/v1/auth/methods');
  return (phone: m['phone'] == true, google: m['google'] == true);
});

final apiWalletProvider = FutureProvider.autoDispose<Doc>((ref) async {
  ref.watch(uidProvider);
  return Doc('', Map<String, dynamic>.from((await ref.watch(apiProvider).call('GET', '/v1/me/wallet'))! as Map));
});

/// Newest first; [before] is the id of the last row already shown.
Future<List<Json>> ledgerPage(Api api, String unit, {int? before, int limit = 30}) async =>
    [for (final r in (await api.call('GET', '/v1/me/ledger?unit=$unit&limit=$limit${before == null ? '' : '&before=$before'}'))! as List) Map<String, dynamic>.from(r as Map)];

Doc userDoc(Json m) => Doc(m['id'] as String, {
  ...m, 'publicId': m['publicId'], 'status': 'active', 'exp': m['experience'], 'gender': m['gender'] ?? 'unspecified', 'country': m['country'] ?? '',
});

/// Everything the connected app needs. Firebase is not started and Firestore is never touched.
List<Override> apiOverrides(Api api, String deviceId, {Future<String?> Function()? googleToken, Voice? voice, ImageProvider Function(String url)? photo}) => [
  connectedProvider.overrideWithValue(true),
  apiProvider.overrideWithValue(api),
  photos.overrideWithValue(photo ?? (url) => CachedNetworkImageProvider(url.startsWith('/') ? '${api.base}$url' : url)),
  authProvider.overrideWithValue(ApiAuth(api, deviceId, googleToken: googleToken)),
  backendProvider.overrideWith((ref) => ApiBackend(api, () => ref.invalidate(meProvider))),
  voiceProvider.overrideWithValue(voice ?? AgoraVoice()),
  meProvider.overrideWith((ref) async* {
    if (ref.watch(uidProvider).value == null) {
      yield null;
      return;
    }
    yield User(userDoc(Map<String, dynamic>.from((await api.call('GET', '/v1/me'))! as Map)));
  }),
  walletProvider.overrideWith((ref) {
    final w = ref.watch(apiWalletProvider).value;
    return Doc('', {'coins': w?.i('purchasedCoins') ?? 0, 'diamonds': w?.i('eligibleEarnings') ?? 0});
  }),
];
