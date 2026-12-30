import 'dart:async';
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
import 'package:mehfil_live_party/features/live/gifts.dart';
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;
import 'help_test.dart' show HelpServer;
import 'live_room_test.dart' show FakeLink, FakeVoice, ali, sana, zara;

Json gift(String code, String name, String? ur, String category, int price, {int? glory}) =>
    {'id': 'g-$code', 'code': code, 'name': name, 'nameUr': ur, 'category': category, 'priceCoins': price, 'imageUrl': '', 'animationUrl': '', 'animationMs': glory == null ? null : 6000, 'goldenGloryPosition': glory};
final rose = gift('rose', 'Rose', 'گلاب', 'flowers', 2000), throne = gift('golden_glory_10', 'Golden Throne', null, 'golden_glory', 50000000, glory: 10);

class GiftServer extends HelpServer {
  GiftServer({super.owner, super.count, super.rule});
  List<Json> shelf = [rose];
  bool open = true;
  int coins = 500000, collected = 3;
  final answers = <http.Response>[];
  final given = <Json>[];
  @override
  Future<http.Response> handle(http.Request r) async {
    switch ('${r.method} ${r.url.path.replaceFirst('/api/v1', '')}') {
      case 'GET /me/wallet': return json({'purchasedCoins': coins, 'eligibleEarnings': 0});
      case 'GET /gifts':
        return json({'sendingEnabled': open, 'categories': [{'key': 'flowers', 'name': 'Flowers', 'nameUr': 'پھول'}, {'key': 'cute', 'name': 'Cute', 'nameUr': 'پیارے'}, {'key': 'golden_glory', 'name': 'Golden Glory', 'nameUr': 'گولڈن گلوری'}], 'gifts': [...shelf, throne]});
      case 'GET /users/u2/showcase':
        return json({'goldenGlory': {'collected': collected, 'completedAt': null, 'gifts': [for (var i = 1; i <= 10; i++) {...throne, 'id': '$i', 'receivedAt': i <= collected ? '2026-12-30T05:00:00Z' : null}]}, 'goldenGloryTag': collected == 10, 'wearing': <Json>[]});
      case 'POST /gifts/send':
        given.add(jsonDecode(r.body) as Json);
        return answers.isEmpty ? json({'id': 't', 'totalCoins': 1, 'purchasedCoins': coins, 'goldenGlory': null}) : answers.removeAt(0);
    }
    return super.handle(r);
  }
}

void main() {
  late FakeLink link;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> start(WidgetTester t, GiftServer s, {String lang = 'en'}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance();
    link = FakeLink();
    final box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...apiOverrides(Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle)), 'device-1', googleToken: () async => null, voice: FakeVoice()),
      liveOpenProvider.overrideWithValue((_) async => link),
    ]);
    addTearDown(box.dispose);
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
    unawaited(box.read(routerProvider).push('/room/r1'));
    await settle(t);
    link.push({'type': 'room', 'room': s.room});
    await settle(t);
  }

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.ensureVisible(f);
    await t.pump();
    await t.tap(f);
    await settle(t);
  }

  Future<void> close(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  }

  test('how a gift is shown', () {
    Doc show(Json g, int n) => giftShow({'type': 'gift', 'id': 'x', 'quantity': n, 'gift': g, 'sender': sana, 'receiver': ali}, 'https://x/api');
    expect([show(rose, 1).s('effect'), show(rose, 99).s('effect'), show(throne, 1).s('effect')], ['float', 'burst', 'fullscreen']);
    expect((show(throne, 1).s('giftNameUr'), show(throne, 1).s('url'), show(throne, 1).i('ms')), ('Golden Throne', '', 0));
    final moving = show({...throne, 'imageUrl': '/v1/media/a', 'animationUrl': '/v1/media/b'}, 1);
    expect((moving.s('url'), moving.i('ms')), ('https://x/api/v1/media/b', 6000));
  });

  testWidgets('a gift to two people: a lost answer never charges twice', (t) async {
    final s = GiftServer()..taken.addAll({1: ali, 2: zara, 3: sana});
    s.answers.addAll([json({}), http.Response('', 502)]);
    await start(t, s);
    await tap(t, find.byTooltip('Gift'));
    expect(find.text('Cute'), findsNothing, reason: 'a category without gifts is not shown');
    await tap(t, find.text('Rose'));
    await tap(t, find.text('Zara').last);
    await tap(t, find.text('×5'));
    await tap(t, find.text('Send · 20K'));
    expect(s.given.map((x) => x['receiverId']), ['u2', 'u3']);
    expect({...s.given.first}..remove('requestId'), {'giftId': 'g-rose', 'receiverId': 'u2', 'roomId': 'r1', 'quantity': 5, 'priceCoins': 2000});
    await tap(t, find.text('Send · 20K'));
    expect(s.given.length, 4);
    expect([s.given[2]['requestId'], s.given[3]['requestId']], [s.given[0]['requestId'], s.given[1]['requestId']]);
    expect(s.given[0]['requestId'], isNot(s.given[1]['requestId']));
    await tap(t, find.text('Send · 20K'));
    expect(s.given[4]['requestId'], isNot(s.given[0]['requestId']), reason: 'after success it is a new gift');
    await close(t);
  });

  testWidgets('Golden Glory on a person, an Urdu gift, and too few coins', (t) async {
    final s = GiftServer()..taken.addAll({1: ali});
    s.answers.add(error(409, 'insufficient_balance'));
    await start(t, s, lang: 'ur');
    await tap(t, find.text('Ali Host').first);
    expect(find.textContaining('3/10'), findsOneWidget);
    await tap(t, find.text('تحفہ بھیجیں'));
    await tap(t, find.text('گولڈن گلوری'));
    await tap(t, find.text('Golden Throne'));
    await tap(t, find.textContaining('· 50M'));
    expect(find.text('بیلنس کافی نہیں ہے۔'), findsOneWidget);
    await close(t);
  });

  testWidgets('everybody sees the gift, and closed gifts say so', (t) async {
    final s = GiftServer()..open = false;
    await start(t, s);
    await tap(t, find.byTooltip('Gift'));
    expect(find.textContaining('Nobody else is on a microphone'), findsOneWidget);
    link.push({'type': 'gift', 'id': 'x', 'quantity': 2, 'gift': rose, 'sender': zara, 'receiver': ali, 'goldenGloryCompleted': false});
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(milliseconds: 400));
    expect(find.text('Zara sent Rose ×2 to Ali Host'), findsNWidgets(2), reason: 'in the chat and over the room');
    await t.pump(const Duration(seconds: 3));
    await settle(t);
    expect(find.text('Zara sent Rose ×2 to Ali Host'), findsOneWidget);
    s.taken[1] = ali;
    link.push({'type': 'room', 'room': s.room});
    await settle(t);
    await tap(t, find.byTooltip('Gift'));
    expect(find.text('Gifts are closed at the moment.'), findsOneWidget);
    await close(t);
  });
}
