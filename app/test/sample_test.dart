import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/features/home/home.dart' show CreateRoomButton;
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:mehfil_live_party/features/people/voice_note.dart';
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
    '/', '/wallet', '/edit-profile', '/settings', '/notifications', '/reports', '/support', '/recharge', '/withdraw', '/sellers', '/vip', '/store', '/bag', '/friends', '/families', '/families/ranking', '/family/f1', '/rankings', '/events', '/event/e1', '/event/e3',
    '/games', '/games/history', '/blind-box', '/user/ayesha', '/moments', '/moments?person=ayesha', '/user/sana', '/chat/ayesha', '/room/r1', '/room/r3',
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

  testWidgets('five tabs, and a room of my own from the middle one', (t) async {
    await start(t);
    for (final icon in [Icons.explore_outlined, Icons.chat_bubble_outline, Icons.person_outline]) {
      await t.tap(find.byIcon(icon).last);
      await settle(t);
      expect(t.takeException(), isNull, reason: '$icon');
    }
    expect(find.text('Gift wall'), findsOneWidget);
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
