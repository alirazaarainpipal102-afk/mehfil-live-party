import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/core/services.dart';
import 'package:mehfil_live_party/features/home/connected_shell.dart';
import 'package:shared_preferences/shared_preferences.dart';

class MemoryStore implements SessionStore {
  MemoryStore([this.value]);
  String? value;
  @override
  Future<String?> read() async => value;
  @override
  Future<void> write(String? v) async => value = v;
}

String session(String access) => jsonEncode({'userId': 'u1', 'accessToken': access, 'refreshToken': 'r-$access'});
http.Response json(Object? body, [int status = 200]) => http.Response.bytes(utf8.encode(jsonEncode(body)), status);
http.Response error(int status, String code) => json({'error': {'code': code, 'message': 'message for $code'}}, status);

/// A small stand-in for the server, for screens. tool/server_test.dart runs against the real one.
class FakeServer {
  FakeServer({this.phone = true, this.google = true});
  bool phone, google, down = false;
  int ledgerRows = 31;
  Json me = {'id': 'u1', 'publicId': 10000001, 'username': 'user10000001', 'phone': '+923001234567', 'verified': false, 'displayName': 'Sana', 'bio': '', 'photoUrl': '', 'country': null, 'gender': null, 'level': 1, 'experience': 0};
  Future<http.Response> handle(http.Request r) async {
    if (down) throw http.ClientException('no network');
    final path = r.url.path.replaceFirst('/api', ''), signedIn = r.headers['authorization'] == 'Bearer good';
    final Json body = r.body.isEmpty ? {} : jsonDecode(r.body) as Json;
    switch ('${r.method} $path') {
      case 'GET /v1/auth/methods': return json({'phone': phone, 'google': google});
      case 'POST /v1/auth/otp/request': return json({'expiresInSeconds': 300});
      case 'POST /v1/auth/otp/verify': return body['code'] == '123456' ? json({'userId': 'u1', 'accessToken': 'good', 'refreshToken': 'r'}) : error(400, 'wrong_code');
    }
    if (!signedIn) return error(401, 'unauthenticated');
    switch ('${r.method} $path') {
      case 'GET /v1/me': return json(me);
      case 'PATCH /v1/me':
        if (body['username'] == 'taken') return error(409, 'username_taken');
        return json(me = {...me, ...body});
      case 'GET /v1/me/wallet': return json({'purchasedCoins': 1500000, 'eligibleEarnings': 700, 'pendingEarnings': 30, 'reservedForWithdrawal': 4, 'sellerInventory': 0});
      case 'GET /v1/me/ledger':
        final before = int.parse(r.url.queryParameters['before'] ?? '${ledgerRows + 1}');
        return json([for (var i = before - 1; i > 0 && i >= before - 30; i--) {'id': i, 'unit': r.url.queryParameters['unit'], 'amount': i, 'type': 'adjustment', 'createdAt': '2026-12-30T05:00:00Z'}]);
      case 'POST /v1/auth/logout' || 'DELETE /v1/me': return http.Response('', 204);
    }
    return error(404, 'not_found');
  }
}

void main() {
  group('client', () {
    test('an expired token is renewed once, even for many requests together', () async {
      var renewals = 0;
      final store = MemoryStore(session('old'));
      final api = Api('https://x', store, client: MockClient((r) async {
        if (r.url.path == '/v1/auth/refresh') {
          renewals++;
          return json({'userId': 'u1', 'accessToken': 'new', 'refreshToken': 'r2'});
        }
        return r.headers['authorization'] == 'Bearer new' ? json({'ok': true}) : error(401, 'unauthenticated');
      }));
      final r = await Future.wait([for (var i = 0; i < 5; i++) api.call('GET', '/v1/me')]);
      expect(r, everyElement({'ok': true}));
      expect(renewals, 1);
      expect(store.value, contains('r2'));
    });

    test('a refused renewal signs out; a lost connection does not', () async {
      final store = MemoryStore(session('old'));
      var offline = true;
      final api = Api('https://x', store, client: MockClient((r) async {
        if (r.url.path == '/v1/auth/refresh' && offline) throw http.ClientException('gone');
        return error(401, 'unauthenticated');
      }));
      final seen = <String?>[];
      final sub = api.changes().listen(seen.add);
      await expectLater(api.call('GET', '/v1/me'), throwsA(isA<AppError>().having((e) => e.code, 'code', 'offline')));
      expect(api.uid, 'u1');
      offline = false;
      await expectLater(api.call('GET', '/v1/me'), throwsA(isA<AppError>().having((e) => e.code, 'code', 'unauthenticated')));
      await pumpEventQueue();
      expect(seen, ['u1', null]);
      expect(store.value, isNull);
      await sub.cancel();
    });

    test('odd answers become readable errors', () async {
      final api = Api('https://x', MemoryStore('not json'), client: MockClient((r) async => http.Response('<html>Bad gateway</html>', 502)));
      await expectLater(api.call('GET', '/v1/me'), throwsA(isA<AppError>().having((e) => e.code, 'code', 'unavailable')));
      expect(api.uid, isNull);
    });
  });

  late ProviderContainer box;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<MemoryStore> start(WidgetTester t, FakeServer server, {bool signedIn = true, String lang = 'en'}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance(), store = MemoryStore(signedIn ? session('good') : null);
    box = ProviderContainer(retry: (_, _) => null, overrides: [prefsProvider.overrideWithValue(prefs), ...apiOverrides(Api('https://x/api', store, client: MockClient(server.handle)), 'device-1', googleToken: () async => null)]);
    addTearDown(box.dispose);
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
    return store;
  }

  testWidgets('phone sign-in reaches home and shows the server profile', (t) async {
    final store = await start(t, FakeServer(), signedIn: false);
    await t.ensureVisible(find.byType(Checkbox));
    await t.tap(find.byType(Checkbox));
    await t.pump();
    await t.enterText(find.byType(TextField), '0300 1234567');
    await t.ensureVisible(find.text('Send code'));
    await t.tap(find.text('Send code'));
    await settle(t);
    await t.enterText(find.byType(TextField), '999999');
    await t.ensureVisible(find.text('Verify'));
    await t.tap(find.text('Verify'));
    await settle(t);
    expect(find.text('message for wrong_code'), findsOneWidget);
    await t.enterText(find.byType(TextField), '123456');
    await t.tap(find.text('Verify'), warnIfMissed: false);
    await settle(t);
    expect(find.byType(ConnectedShell), findsOneWidget);
    await t.tap(find.byIcon(Icons.person_outline).last);
    await settle(t);
    expect(find.textContaining('Sana'), findsOneWidget);
    expect(store.value, contains('good'));
  });

  testWidgets('only sign-in methods the server has are offered', (t) async {
    await start(t, FakeServer(phone: false), signedIn: false);
    expect(find.text('Continue with Google'), findsOneWidget);
    expect(find.text('Send code'), findsNothing);
  });

  testWidgets('without a connection the sign-in page offers to try again', (t) async {
    final s = FakeServer()..down = true;
    await start(t, s, signedIn: false);
    expect(find.textContaining('Could not reach the server'), findsOneWidget);
    s.down = false;
    await t.tap(find.text('Try again'));
    await settle(t);
    expect(find.text('Send code'), findsOneWidget);
  });

  for (final lang in ['en', 'ur']) {
    testWidgets('every connected screen fits a small phone: $lang', (t) async {
      await start(t, FakeServer(), lang: lang);
      await t.tap(find.byIcon(Icons.person_outline).last);
      await settle(t);
      expect(find.byIcon(Icons.redeem), findsNothing, reason: 'rewards are not on this server');
      for (final p in ['/wallet', '/edit-profile', '/settings']) {
        box.read(routerProvider).push(p);
        await settle(t);
        expect(t.takeException(), isNull, reason: p);
        box.read(routerProvider).pop();
        await settle(t);
      }
      box.read(routerProvider).push('/rewards');
      await settle(t);
      expect(find.byType(ConnectedShell), findsOneWidget, reason: 'screens without a server lead home');
    });
  }

  testWidgets('wallet shows four separate balances and pages through history', (t) async {
    await start(t, FakeServer());
    box.read(routerProvider).push('/wallet');
    await settle(t);
    for (final v in ['1,500,000', '700', '30', '4']) {
      expect(find.text(v), findsOneWidget, reason: v);
    }
    await t.scrollUntilVisible(find.text('Show more'), 400, scrollable: find.byType(Scrollable).last);
    await t.tap(find.text('Show more'));
    await settle(t);
    await t.scrollUntilVisible(find.text('+1'), 400, scrollable: find.byType(Scrollable).last);
    expect(find.text('Show more'), findsNothing);
  });

  testWidgets('profile edits are saved, and refusals explained', (t) async {
    final s = FakeServer();
    await start(t, s);
    final api = box.read(backendProvider);
    await api.call('updateProfile', {'displayName': 'Noor', 'bio': '', 'gender': 'unspecified', 'country': 'PK', 'photoUrl': ''});
    await settle(t);
    expect(s.me['gender'], isNull);
    await t.tap(find.byIcon(Icons.person_outline).last);
    await settle(t);
    expect(find.textContaining('Noor'), findsOneWidget);
    await expectLater(api.call('updateProfile', {'username': 'taken'}), throwsA(isA<AppError>().having((e) => e.code, 'code', 'username_taken')));
  });

  testWidgets('sign-out works without a connection', (t) async {
    final s = FakeServer(), store = await start(t, s);
    s.down = true;
    await box.read(authProvider).signOut();
    await settle(t);
    expect(store.value, isNull);
    expect(find.byType(ConnectedShell), findsNothing);
  });
}
