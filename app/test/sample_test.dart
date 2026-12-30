import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/preview/sample/sample.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// The preview app as it is installed: the real screens on the sample server.
void main() {
  late ProviderContainer box;
  late Sample sample;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> start(WidgetTester t, {String lang = 'en', bool signedIn = true}) async {
    t.view.physicalSize = const Size(360, 720);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance();
    sample = Sample(lively: false);
    box = ProviderContainer(retry: (_, _) => null, overrides: [prefsProvider.overrideWithValue(prefs), ...sample.overrides(signedIn: signedIn)]);
    addTearDown(box.dispose);
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
  }

  Future<void> close(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    box.dispose();
    await t.pump(const Duration(seconds: 40));
  }

  const pages = [
    '/', '/wallet', '/edit-profile', '/settings', '/notifications', '/reports', '/support', '/recharge', '/withdraw', '/sellers', '/vip', '/store', '/bag', '/friends', '/families', '/families/ranking', '/family/f1', '/rankings', '/events', '/event/e1', '/event/e3',
    '/games', '/patti/simple', '/patti/pro', '/patti/plus', '/play/lucky_wheel', '/play/dice', '/play/teen_haath', '/play/dawat', '/play/dawat_pro', '/play/sher_baaz', '/play/andar_bahar', '/play/saat', '/play/phal', '/play/gaari', '/play/ghora', '/play/dawat_line', '/games/history', '/blind-box', '/user/ayesha', '/user/sana', '/chat/ayesha', '/room/r1', '/room/r3',
  ];
  for (final lang in ['en', 'ur']) {
    testWidgets('every page opens on the sample server ($lang)', (t) async {
      await start(t, lang: lang);
      for (final p in pages) {
        unawaited(box.read(routerProvider).push(p));
        await settle(t);
        expect(t.takeException(), isNull, reason: p);
        expect(find.byIcon(Icons.cloud_off), findsNothing, reason: '$p shows an error');
        expect(find.byType(CircularProgressIndicator), findsNothing, reason: '$p is still loading');
        box.read(routerProvider).go('/');
        await settle(t);
      }
      await close(t);
    });
  }

  _tables();

  test('rooms, gifts, money, families and games keep what was done', () async {
    final s = Sample(lively: false), api = Api('https://x/api', SampleStore(signedIn: true), client: _Client(s));
    Future<Map<String, dynamic>> get(String p) async => Map<String, dynamic>.from((await api.call('GET', p))! as Map);
    final id = ((await api.call('POST', '/v1/rooms', {'title': 'Meri mehfil', 'category': 'music', 'visibility': 'public', 'seatCount': 12, 'seatPermission': 'open'}))! as Map)['id'];
    Future<Map<String, dynamic>> join() async => Map<String, dynamic>.from((await api.call('POST', '/v1/rooms/$id/join', {}))! as Map);
    final room = await join();
    expect([room['online'], (room['micRequests'] as List).length], [3, 1]);
    await api.call('POST', '/v1/rooms/$id/seats', {'action': 'take', 'position': 1});
    await api.call('POST', '/v1/rooms/$id/seats', {'action': 'accept', 'userId': 'bilal'});
    await api.call('POST', '/v1/rooms/$id/people/zoya', {'action': 'ban'});
    await api.call('PATCH', '/v1/rooms/$id', {'seatCount': 8});
    final after = await join();
    expect([for (final x in after['seats'] as List) if ((x as Map)['user'] != null) (x['user'] as Map)['id']], ['me', 'bilal']);
    expect([after['online'], after['seatCount']], [2, 8]);

    final before = (await get('/v1/me/wallet'))['purchasedCoins'] as int;
    for (var i = 0; i < 2; i++) { // the same request twice is one gift
      await api.call('POST', '/v1/gifts/send', {'giftId': 'g-rose', 'receiverId': 'bilal', 'roomId': id, 'quantity': 10, 'priceCoins': 2000, 'requestId': 'q1'});
    }
    expect((await get('/v1/me/wallet'))['purchasedCoins'], before - 20000);
    await api.call('POST', '/v1/recharge/orders', {'packageId': 'p0', 'requestId': 'q2'});
    expect((await get('/v1/me/wallet'))['purchasedCoins'], before - 20000, reason: 'an order never adds coins');
    await expectLater(api.call('POST', '/v1/withdrawals', {'channel': 'official', 'earnings': 999000000}), throwsA(isA<Object>()));

    await api.call('POST', '/v1/memberships/vip/3/buy', {'priceCoins': 8000000, 'requestId': 'q3'});
    expect([(await get('/v1/me'))['vipLevel'], (await get('/v1/me'))['frameUrl']], [3, '/v1/artwork/frame_vip_3']);
    expect((await api.call('POST', '/v1/families/f1/join'))! as Map, {'joined': true});
    expect((await get('/v1/me'))['familyTag'], 'LHR');

    final g = (await api.call('POST', '/v1/games/tables', {'game': 'trivia', 'mode': 'mixed', 'language': 'en'}))! as Map;
    await api.call('POST', '/v1/games/tables/${g['id']}/start');
    final played = (await api.call('POST', '/v1/games/tables/${g['id']}/move', {'t': 'answer', 'index': 0, 'answer': 'Indus'}))! as Map;
    expect(((played['state'] as Map)['mine'] as Map)['right'], true);
    await api.call('POST', '/v1/games/tables/${g['id']}/leave');
  });
}

/// Plays whole games on the sample server: my seat plays like a friend's when its time is over.
void _tables() {
  for (final (game, mode) in const [('ludo', 'quick'), ('mini', 'cards'), ('mini', 'domino'), ('mini', 'truth'), ('teenpatti', 'plus')]) {
    testWidgets('a whole game of $game $mode against the sample friends', (t) async {
      final s = Sample(lively: false), api = Api('https://x/api', SampleStore(signedIn: true), client: _Client(s));
      Future<Map<String, dynamic>> call(String m, String p, [Map<String, dynamic>? b]) async => Map<String, dynamic>.from((await api.call(m, p, b))! as Map);
      final before = (await call('GET', '/v1/play'))['balance'] as int;
      var g = await call('POST', '/v1/games/quick', {'game': game, 'mode': mode, 'language': 'en'});
      final id = g['id'];
      g = await call('POST', '/v1/games/tables/$id/start');
      expect(g['status'], 'playing');
      if (game == 'teenpatti') expect((await call('GET', '/v1/play'))['balance'], before - 20000);
      for (var i = 0; i < 1500 && g['status'] == 'playing'; i++) {
        await t.pump(const Duration(seconds: 30));
        g = await call('GET', '/v1/games/tables/$id');
        if (game == 'teenpatti' && g['status'] == 'playing') {
          final v = g['state'] as Map;
          expect((v['stacks'] as List).cast<int>().fold(v['pot'] as int, (a, b) => a + b), 60000, reason: 'no play point is made or lost');
        }
      }
      expect(g['status'], 'finished');
      if (game == 'teenpatti') expect((await call('GET', '/v1/play'))['balance'], before - 20000 + ((g['players'] as List).first as Map)['score']);
      expect(((await api.call('GET', '/v1/games/history'))! as List).length, 1);
    });
  }
}

class _Client extends http.BaseClient {
  _Client(this.s);
  final Sample s;
  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) async {
    final r = await s.handle(request as http.Request);
    return http.StreamedResponse(Stream.value(r.bodyBytes), r.statusCode);
  }
}
