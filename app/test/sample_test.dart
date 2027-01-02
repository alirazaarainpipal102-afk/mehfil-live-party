import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/core/widgets.dart' show BusyButton;
import 'package:mehfil_live_party/features/home/home.dart' show CreateRoomButton;
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:mehfil_live_party/features/people/voice_note.dart';
import 'package:mehfil_live_party/core/services.dart' show newRequestId;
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
    box = ProviderContainer(retry: (_, _) => null, overrides: [prefsProvider.overrideWithValue(prefs), noteRecorder.overrideWithValue(_Recorder()), ...sample.overrides(signedIn: signedIn)]);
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
    '/', '/wallet', '/edit-profile', '/settings', '/notifications', '/reports', '/support', '/recharge', '/withdraw', '/sellers', '/seller', '/vip', '/store', '/bag', '/friends', '/families', '/families/ranking', '/family/f1', '/rankings', '/rankings?board=lucky&period=today', '/rankings?board=golden_glory', '/events', '/event/e0', '/event/e1', '/event/e3',
    '/games', '/patti/simple', '/patti/pro', '/patti/plus', '/play/lucky_wheel', '/play/dice', '/play/teen_haath', '/play/dawat', '/play/dawat_pro', '/play/sher_baaz', '/play/andar_bahar', '/play/saat', '/play/phal', '/play/gaari', '/play/ghora', '/play/dawat_line', '/games/history', '/blind-box', '/host', '/host?tab=agency', '/user/ayesha', '/moments', '/moments?person=ayesha', '/user/sana', '/chat/ayesha', '/room/r1', '/room/r3',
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
  for (final lang in ['en', 'ur']) {
    testWidgets('the boards of the ten table games, played by touch ($lang)', (t) async {
      await start(t, lang: lang);
      t.view.physicalSize = const Size(340, 640);
      for (final mode in ['carrom', 'snakes', 'tictac', 'four', 'rps', 'memory', 'numbers', 'tambola', 'draughts', 'shatranj']) {
        final api = box.read(apiProvider), id = ((await api.call('POST', '/v1/games/quick', {'game': 'mini', 'mode': mode, 'language': lang}))! as Map)['id'];
        await api.call('POST', '/v1/games/tables/$id/start');
        unawaited(box.read(routerProvider).push('/game/$id'));
        await settle(t);
        Future<Map<String, dynamic>> now() async => Map<String, dynamic>.from((await api.call('GET', '/v1/games/tables/$id'))! as Map);
        Future<void> tap(Finder f) async {
          await t.ensureVisible(f);
          await t.tap(f);
          await settle(t);
        }

        for (var i = 0; i < 12; i++) {
          final g = await now();
          if (g['status'] != 'playing') break;
          expect(t.takeException(), isNull, reason: '$mode $lang');
          final st = g['state'] as Map, v = g['version'] as int;
          if (st['turn'] == 0) {
            // The last shot rolls to its end before the next one.
            if (mode == 'carrom') {
              for (var k = 0; k < 7; k++) {
                await t.pump(const Duration(seconds: 1));
              }
              for (var k = 0; k < 9 && t.widget<BusyButton>(find.byType(BusyButton).last).onPressed == null; k++) {
                await t.drag(find.byKey(const ValueKey('carrom-place')), Offset(k.isEven ? 12.0 + k * 6 : -12.0 - k * 6, 0));
                await settle(t);
              }
            }
            switch (mode) {
              case 'tictac': await tap(find.byKey(ValueKey('cell-${(st['cells'] as List).indexOf(-1)}')));
              case 'four': await tap(find.byKey(ValueKey('column-${(st['cells'] as List).indexOf(-1)}')));
              case 'rps': await tap(find.byKey(const ValueKey('pick-1')));
              case 'memory': await tap(find.byKey(ValueKey('card-${(st['cards'] as List).indexOf(-1)}')));
              case 'draughts' || 'shatranj':
                final m = '${(st['moves'] as List).last}'.split('-');
                await tap(find.byKey(ValueKey('square-${m[0]}')));
                await tap(find.byKey(ValueKey('square-${m[1]}')));
              default:
                await tap(find.byType(BusyButton).last);
            }
            expect((await now())['version'], greaterThan(v), reason: '$mode $lang: the touch made a move');
          }
          await t.pump(const Duration(seconds: 2));
          await settle(t);
        }
        expect(t.takeException(), isNull, reason: '$mode $lang');
        await api.call('POST', '/v1/games/tables/$id/leave');
        box.read(routerProvider).go('/');
        await settle(t);
      }
      await close(t);
    });
  }
  testWidgets('five tabs, and a room of my own from the middle one', (t) async {
    await start(t);
    for (final icon in [Icons.explore_outlined, Icons.chat_bubble_outline, Icons.person_outline]) {
      await t.tap(find.byIcon(icon).last);
      await settle(t);
      expect(t.takeException(), isNull, reason: '$icon');
    }
    expect(find.text('Gift wall'), findsOneWidget);
    await t.scrollUntilVisible(find.text('Host and agency'), 200, scrollable: find.byType(Scrollable).last);
    await t.tap(find.byType(CreateRoomButton));
    await settle(t);
    expect(find.text('Host and 8'), findsOneWidget);
    await close(t);
  });

  testWidgets('moments: like, comment, and post my own', (t) async {
    await start(t);
    unawaited(box.read(routerProvider).push('/moments'));
    await settle(t);
    await t.tap(find.byIcon(Icons.favorite_border).first);
    await settle(t);
    expect(find.text('97'), findsOneWidget);
    await t.tap(find.byIcon(Icons.mode_comment_outlined).first);
    await settle(t);
    await t.enterText(find.byType(TextField), 'Bohat khoob');
    await t.tap(find.byIcon(Icons.send));
    await settle(t);
    expect(find.text('Bohat khoob'), findsOneWidget);
    Navigator.of(t.element(find.byIcon(Icons.send))).pop();
    await settle(t);
    expect(find.text('3'), findsOneWidget, reason: 'the count follows');
    await t.tap(find.byIcon(Icons.edit));
    await settle(t);
    await t.enterText(find.byType(TextField), 'Mera pehla moment');
    await t.tap(find.text('Post').last);
    await settle(t);
    expect(find.text('Mera pehla moment'), findsOneWidget);
    expect(t.takeException(), isNull);
    await close(t);
  });

  testWidgets('a voice note is recorded, thrown away, and sent', (t) async {
    await start(t);
    unawaited(box.read(routerProvider).push('/chat/ayesha'));
    await settle(t);
    await t.tap(find.byIcon(Icons.mic_none));
    await t.pump(const Duration(milliseconds: 50));
    expect(find.byIcon(Icons.photo_outlined), findsNothing);
    await t.tap(find.byIcon(Icons.delete_outline));
    await settle(t);
    expect(find.byType(VoiceBubble), findsNothing);
    await t.tap(find.byIcon(Icons.mic_none));
    await t.pump(const Duration(milliseconds: 50));
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 1100)));
    await t.tap(find.byIcon(Icons.send));
    await settle(t);
    expect(find.byType(VoiceBubble), findsOneWidget);
    expect(t.takeException(), isNull);
    await close(t);
  });

  testWidgets('a cover and an emoji show', (t) async {
    await start(t);
    final picture = await box.read(roomsApi).picture(await t.runAsync(() => rootBundle.load('assets/levels/vip_1.webp').then((b) => b.buffer.asUint8List())) ?? Uint8List(0));
    await box.read(backendProvider).call('updateProfile', {'displayName': 'Ali', 'bio': '', 'gender': 'unspecified', 'country': 'PK', 'photoUrl': picture, 'coverUrl': picture});
    await settle(t);
    expect([box.read(me).name, box.read(me).photo, box.read(me).cover], ['Ali', picture, picture]);
    unawaited(box.read(routerProvider).push('/room/r1'));
    await settle(t);
    expect(find.text('940K'), findsOneWidget, reason: 'what the host received here');
    await t.tap(find.byIcon(Icons.emoji_emotions_outlined));
    await settle(t);
    await t.tap(find.text('👏'));
    await settle(t);
    expect(find.text('Ali  👏'), findsOneWidget, reason: 'I have no microphone, so it is a line in the chat');
    await close(t);
  });

  test('rooms, gifts, money, families and games keep what was done', () async {
    final s = Sample(lively: false), api = Api('https://x/api', SampleStore(signedIn: true), client: _Client(s));
    Future<Map<String, dynamic>> get(String p) async => Map<String, dynamic>.from((await api.call('GET', p))! as Map);
    final id = ((await api.call('POST', '/v1/rooms', {'title': 'Meri mehfil', 'category': 'music', 'visibility': 'public', 'seatCount': 13, 'seatPermission': 'open'}))! as Map)['id'];
    Future<Map<String, dynamic>> join() async => Map<String, dynamic>.from((await api.call('POST', '/v1/rooms/$id/join', {}))! as Map);
    final room = await join();
    expect([room['online'], (room['micRequests'] as List).length], [3, 1]);
    await api.call('POST', '/v1/rooms/$id/seats', {'action': 'take', 'position': 1});
    await api.call('POST', '/v1/rooms/$id/seats', {'action': 'accept', 'userId': 'bilal'});
    await api.call('POST', '/v1/rooms/$id/people/zoya', {'action': 'ban'});
    await api.call('PATCH', '/v1/rooms/$id', {'seatCount': 9});
    final after = await join();
    expect([for (final x in after['seats'] as List) if ((x as Map)['user'] != null) (x['user'] as Map)['id']], ['me', 'bilal']);
    expect([after['online'], after['seatCount']], [2, 9]);

    final before = (await get('/v1/me/wallet'))['purchasedCoins'] as int;
    for (var i = 0; i < 2; i++) { // the same request twice is one gift
      await api.call('POST', '/v1/gifts/send', {'giftId': 'g-rose', 'receiverId': 'bilal', 'roomId': id, 'quantity': 10, 'priceCoins': 2000, 'requestId': 'q1'});
    }
    expect((await get('/v1/me/wallet'))['purchasedCoins'], before - 20000);
    final shelf = await get('/v1/gifts'), tabs = {for (final g in shelf['gifts'] as List) (g as Map)['tab']};
    expect((tabs.length, (shelf['hot'] as List).length, (shelf['gifts'] as List).length), (5, 12, 68));
    Future<Map<dynamic, dynamic>> send(String code, int price, int n) async => (await api.call('POST', '/v1/gifts/send', {'giftId': 'g-$code', 'receiverId': 'bilal', 'roomId': id, 'quantity': n, 'priceCoins': price, 'requestId': newRequestId()}))! as Map;
    final lucky = await send('lucky_clover', 1000, 10), again = await send('lucky_clover', 1000, 10);
    expect([lucky['combo'], again['combo'], ((lucky['lucky'] as Map)['points'] as int) >= 10], [1, 2, true]);
    expect(((await join())['seats'] as List).where((x) => (x as Map)['giftCoins'] == 40000), hasLength(1));
    expect((await get('/v1/rooms/$id/gifts'))['today'], 40000);
    await api.call('POST', '/v1/recharge/orders', {'packageId': 'p0', 'requestId': 'q2'});
    expect((await get('/v1/me/wallet'))['purchasedCoins'], before - 40000, reason: 'an order never adds coins');
    await expectLater(api.call('POST', '/v1/withdrawals', {'channel': 'official', 'earnings': 999000000}), throwsA(isA<Object>()));

    Future<int> stock() async => ((await get('/v1/seller'))['stats'] as Map)['inventory'] as int;
    final had = await stock(), buyer = (s.people.all['sana']!)['publicId'];
    for (var i = 0; i < 2; i++) { // the same request twice is one sale
      await api.call('POST', '/v1/seller/sales', {'buyerPublicId': buyer, 'coins': 500000, 'pricePaisa': 12000, 'requestId': 'q4'});
    }
    expect(await stock(), had - 500000);
    await api.call('POST', '/v1/seller/withdrawals/q1/accept');
    expect(await stock(), had - 500000 - 1166666);

    await api.call('POST', '/v1/memberships/vip/3/buy', {'priceCoins': 2000000, 'requestId': 'q3'});
    expect([(await get('/v1/me'))['vipLevel'], (await get('/v1/me'))['frameUrl'], (await get('/v1/me'))['wear']], [3, '/v1/artwork/own_frame_vip_3', {'bubble': '/v1/artwork/own_bubble_vip_3'}]);
    expect((await api.call('POST', '/v1/families/f1/join'))! as Map, {'joined': true});
    expect((await get('/v1/me'))['familyTag'], 'LHR');
    // The fifth person to check in finishes the task, and its points are taken once.
    await api.call('POST', '/v1/families/f1/check-in');
    final got = (await api.call('POST', '/v1/families/f1/tasks/checkin/collect'))! as Map, home = await get('/v1/families/f1');
    expect([got['points'], home['points'], home['level'], home['maxMembers']], [2880, 2880, 8, 114]);
    await expectLater(api.call('POST', '/v1/families/f1/tasks/checkin/collect'), throwsA(isA<Object>()));
    await api.call('POST', '/v1/families/f1/leave');
    final mine = ((await api.call('POST', '/v1/families', {'name': 'Meri family', 'tag': 'MF', 'joinMode': 'open'}))! as Map)['id'];
    final hall = ((await api.call('POST', '/v1/families/$mine/room', {'visibility': 'invite'}))! as Map)['id'];
    await api.call('POST', '/v1/rooms/$hall/join', {});
    expect(((await get('/v1/families/$mine'))['room'] as Map)['online'], 3, reason: 'two others come along');
    expect([for (final r in (await api.call('GET', '/v1/rooms/mine'))! as List) (r as Map)['id']], [id], reason: 'the family room is not my own room');

    final g = (await api.call('POST', '/v1/games/tables', {'game': 'trivia', 'mode': 'mixed', 'language': 'en'}))! as Map;
    await api.call('POST', '/v1/games/tables/${g['id']}/start');
    final played = (await api.call('POST', '/v1/games/tables/${g['id']}/move', {'t': 'answer', 'index': 0, 'answer': 'Indus'}))! as Map;
    expect(((played['state'] as Map)['mine'] as Map)['right'], true);
    await api.call('POST', '/v1/games/tables/${g['id']}/leave');
  });
}

/// Plays whole games on the sample server: my seat plays like a friend's when its time is over.
void _tables() {
  for (final (game, mode) in [('ludo', 'quick'), ('mini', 'cards'), ('mini', 'domino'), ('mini', 'truth'), for (final m in ['carrom', 'snakes', 'tictac', 'four', 'rps', 'memory', 'numbers', 'tambola', 'draughts', 'shatranj']) ('mini', m), ('teenpatti', 'plus')]) {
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

class _Recorder extends NoteRecorder {
  @override
  Future<bool> start() async => true;
  @override
  Future<Uint8List?> stop() async => Uint8List(200);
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
