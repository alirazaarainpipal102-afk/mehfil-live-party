import 'dart:async';
import 'dart:convert';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/core/widgets.dart';
import 'package:mehfil_live_party/features/help/inbox.dart';
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:mehfil_live_party/features/membership/look.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;
import 'live_room_test.dart' show FakeLink, FakeVoice, ali, person;
import 'money_test.dart' show MoneyServer;

Json item(String id, String name, {String url = ''}) => {'id': id, 'name': name, 'assetUrl': url, 'animated': false};
Json level(int n, String state, int price, {int? regular, Json? privileges, List<Json> missing = const [], String track = 'VIP', bool items = false}) => {
  'level': n, 'name': '$track $n', 'state': state, 'priceCoins': price, 'regularPriceCoins': regular ?? price, 'durationDays': 30, 'endsAt': null,
  'privileges': {'goldName': false, 'listFirst': false, 'enterFullRooms': false, 'extraModerators': 0, ...?privileges},
  'frame': items ? item('f$n', 'Moon Frame') : null, 'badge': items ? item('b$n', 'Moon Badge') : null, 'entrance': items ? {...item('e$n', 'Moon Gate'), 'animationMs': 3000} : null,
  'requirements': <String, Object?>{}, 'missing': missing,
};

/// Adds VIP, SVIP, the store and the bag to the fake server.
class MemberServer extends MoneyServer {
  MemberServer({super.owner, super.count, super.rule});
  Json? mine, royal;
  bool hidden = false;
  /// Whether the server has moving emblems.
  bool moving = false;
  List<String> _emblems(String t) => [for (var n = 1; n <= 10; n++) moving ? 'emblem_${t}_$n' : ''];
  List<Json> vip = [], svip = [], shop = [], bag = [];
  final buys = <String>[];
  @override
  Future<http.Response> handle(http.Request r) async {
    final call = '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}';
    if (r.method == 'POST' && call.endsWith('/buy')) {
      buys.add('$call ${r.body}');
      return answers.isEmpty ? json({}) : answers.removeAt(0);
    }
    if (call == 'PUT /memberships/hidden-entry') {
      hidden = (jsonDecode(r.body) as Map)['on'] == true;
      return http.Response('', 204);
    }
    if (call.startsWith('POST /me/bag/')) {
      final id = call.split('/').last, on = (jsonDecode(r.body) as Map)['equipped'];
      bag = [for (final i in bag) i['id'] == id ? {...i, 'equipped': on} : i];
      return http.Response('', 204);
    }
    return switch (call) {
      'GET /memberships' => json({'coinsSpent': 12000, 'hiddenEntry': hidden, 'vip': {'mine': mine, 'levels': vip, 'emblems': _emblems('vip')}, 'svip': {'mine': royal, 'levels': svip, 'emblems': _emblems('svip')}}),
      'GET /store/frames' => json(shop), _ when call.startsWith('GET /store/') => json(<Json>[]),
      'GET /me/bag' => json(bag),
      _ => super.handle(r),
    };
  }
}

Json owned(String id, String kind, String name, {String source = 'purchase', bool equipped = false, bool expired = false, String? until = '2027-03-05T05:00:00Z'}) =>
    {'id': id, 'kind': kind, 'itemId': 'x$id', 'name': name, 'assetUrl': '', 'animated': false, 'animationMs': null, 'source': source, 'acquiredAt': '2026-12-30T05:00:00Z', 'expiresAt': until, 'expired': expired, 'equipped': equipped};

void main() {
  late ProviderContainer box;
  late FakeLink link;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> start(WidgetTester t, MemberServer s, {String lang = 'en', String? open}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance();
    link = FakeLink();
    box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...apiOverrides(Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle)), 'device-1', googleToken: () async => null, voice: FakeVoice()),
      liveOpenProvider.overrideWithValue((_) async => link),
    ]);
    addTearDown(box.dispose);
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
    if (open == null) return;
    unawaited(box.read(routerProvider).push(open));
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

  for (final (lang, vip, store, bag) in [('en', 'No VIP level is on sale yet.', 'Nothing is for sale here yet.', 'Your bag is empty.'), ('ur', 'ابھی کوئی VIP لیول فروخت کے لیے نہیں ہے۔', 'ابھی یہاں کچھ فروخت کے لیے نہیں ہے۔', 'آپ کا بیگ خالی ہے۔')]) {
    testWidgets('nothing on sale is said plainly ($lang)', (t) async {
      await start(t, MemberServer(), lang: lang);
      for (final (page, text) in [('/vip', vip), ('/store', store), ('/bag', bag)]) {
        unawaited(box.read(routerProvider).push(page));
        await settle(t);
        expect(find.text(text), findsOneWidget, reason: page);
        box.read(routerProvider).pop();
        await settle(t);
      }
      await close(t);
    });
  }

  testWidgets('joining a level: price and conditions shown, a lost answer never charges twice', (t) async {
    final s = MemberServer()
      ..vip = [
        level(1, 'open', 100000, items: true, privileges: {'goldName': true, 'extraModerators': 3}),
        level(2, 'locked', 200000, missing: [{'need': 'coins_spent', 'coins': 50000}, {'need': 'previous_level', 'level': 1}]),
      ];
    s.answers.addAll([http.Response('', 502), json({}), error(409, 'price_changed'), json({})]);
    await start(t, s, open: '/vip');
    expect(find.text('You have no VIP level'), findsOneWidget);
    await tap(t, find.text('Frame'));
    expect(find.text('Moon Frame'), findsOneWidget, reason: 'a touch shows it large');
    await t.tapAt(const Offset(170, 20));
    await settle(t);
    expect(find.text('3 more moderators in your own room'), findsOneWidget);
    Future<void> join() async {
      await tap(t, find.text('Join').first);
      expect(find.textContaining('coins are taken from your Purchased Coins for 30 days'), findsOneWidget);
      await tap(t, find.text('Join').last);
    }

    await join();
    await join();
    String id(int i) => '${(jsonDecode(s.buys[i].split(' ').sublist(2).join(' ')) as Map)['requestId']}';
    expect(s.buys.length, 2);
    expect(s.buys.first, startsWith('POST /memberships/vip/1/buy {"priceCoins":100000'));
    expect(id(0), id(1), reason: 'the same request again');
    await join();
    await join();
    expect({id(0), id(2), id(3)}.length, 3, reason: 'a finished or refused request is never used again');
    await t.scrollUntilVisible(find.textContaining('You have spent'), 100, scrollable: find.byType(Scrollable).first);
    expect(find.textContaining('50,000'), findsOneWidget);
    expect(find.text('Needs VIP 1'), findsOneWidget);
    await close(t);
  });

  testWidgets('a member sees the end date and the renewal price, in Urdu', (t) async {
    final s = MemberServer()
      ..mine = {'level': 2, 'name': 'VIP 2', 'endsAt': '2027-03-05T05:00:00Z', 'privileges': <String, Object?>{}}
      ..vip = [level(1, 'lower', 100000), level(2, 'renew', 150000, regular: 200000), level(3, 'open', 300000)]
      ..svip = [level(1, 'locked', 900000, track: 'SVIP', missing: [{'need': 'vip_level', 'level': 5}, {'need': 'golden_glory'}])];
    await start(t, s, lang: 'ur', open: '/vip');
    expect(find.textContaining('5 Mar 2027'), findsOneWidget);
    expect(find.text('آپ کے پاس اس سے اونچا لیول ہے۔'), findsOneWidget);
    await t.scrollUntilVisible(find.text('تجدید کریں'), 100, scrollable: find.byType(Scrollable).first);
    expect(find.textContaining('200,000'), findsOneWidget);
    await t.scrollUntilVisible(find.text('شامل ہوں'), 100, scrollable: find.byType(Scrollable).first);
    await tap(t, find.text('شامل ہوں'));
    expect(find.textContaining('ساتھ ساتھ چلتا رہے گا'), findsOneWidget, reason: 'what happens to the present level is said before paying');
    await tap(t, find.text('منسوخ').last);
    expect(s.buys, isEmpty);
    await t.scrollUntilVisible(find.text('SVIP'), -200, scrollable: find.byType(Scrollable).first);
    await tap(t, find.text('SVIP'));
    expect(find.textContaining('VIP 5'), findsOneWidget);
    expect(find.text('مکمل گولڈن گلوری کلیکشن ضروری ہے'), findsOneWidget);
    await close(t);
  });

  testWidgets('emblems move, and stand still when the phone asks for less movement', (t) async {
    final s = MemberServer()..moving = true;
    await start(t, s, open: '/vip');
    Finder art(String e) => find.byWidgetPredicate((w) => w is CachedNetworkImage && w.imageUrl == 'https://x/api$e');
    expect(art('emblem_vip_10'), findsWidgets, reason: 'without a level, the highest one is shown');
    expect(t.binding.hasScheduledFrame, true);
    t.platformDispatcher.accessibilityFeaturesTestValue = const FakeAccessibilityFeatures(disableAnimations: true);
    addTearDown(t.platformDispatcher.clearAccessibilityFeaturesTestValue);
    await settle(t);
    expect(art('emblem_vip_10'), findsNothing);
    expect(t.binding.hasScheduledFrame, false);
    await close(t);
  });

  testWidgets('store: buying, an item for members only, and one already owned', (t) async {
    Json sale(String id, String name, {int? days, String who = 'all', int min = 0, bool eligible = true}) => {...item(id, name), 'priceCoins': 5000, 'durationDays': days, 'offers': [{'days': days, 'priceCoins': 5000}, if (days != null) {'days': 30, 'priceCoins': 15000}, if (days != null) {'days': null, 'priceCoins': 60000}], 'eligibility': who, 'minLevel': min, 'eligible': eligible};
    final s = MemberServer()
      ..shop = [sale('a', 'Rose Frame', days: 7), sale('b', 'Royal Frame', who: 'vip', min: 3, eligible: false), sale('xo1', 'Old Frame')]
      ..bag = [owned('o1', 'frames', 'Old Frame', until: null)];
    await start(t, s, open: '/store');
    expect(find.text('Needs VIP 3'), findsOneWidget);
    expect(find.text('In your bag'), findsOneWidget);
    bool mayBuy() => t.widget<BusyButton>(find.byType(BusyButton)).onPressed != null;
    await tap(t, find.text('Royal Frame'));
    expect(mayBuy(), false, reason: 'for members only');
    await t.tapAt(const Offset(170, 20));
    await settle(t);
    await tap(t, find.text('Rose Frame'));
    expect(mayBuy(), true);
    expect(find.textContaining('5,000'), findsOneWidget, reason: 'the shortest time is chosen first');
    await tap(t, find.text('Permanent').last);
    expect(find.textContaining('60,000'), findsOneWidget);
    s.answers.addAll([http.Response('', 502), json({}), json({})]);
    await tap(t, find.text('Buy'));
    await tap(t, find.text('Buy'));
    expect(find.text('Buy'), findsNothing, reason: 'closed once it is bought');
    final sent = [for (final b in s.buys) jsonDecode(b.split(' ').sublist(2).join(' ')) as Map];
    expect(s.buys.first, startsWith('POST /store/frames/a/buy '));
    expect([for (final b in sent) (b['priceCoins'], b['days'])], [(60000, null), (60000, null)]);
    expect(sent[0]['requestId'], sent[1]['requestId'], reason: 'a lost answer never charges twice');
    await close(t);
  });

  testWidgets('an SVIP with invisible entry turns it on and off', (t) async {
    final s = MemberServer()
      ..royal = {'level': 5, 'name': 'SVIP 5', 'endsAt': '2027-03-05T05:00:00Z', 'privileges': {'invisibleEntry': true}}
      ..svip = [level(5, 'renew', 900000, track: 'SVIP', items: true, privileges: {'invisibleEntry': true, 'kickProtection': true})];
    await start(t, s, open: '/vip');
    expect(find.byType(Switch), findsNothing);
    await tap(t, find.text('SVIP'));
    await tap(t, find.byType(Switch));
    expect([s.hidden, t.widget<Switch>(find.byType(Switch)).value], [true, true]);
    await tap(t, find.byType(Switch));
    expect(s.hidden, false);
    await t.scrollUntilVisible(find.text('Nobody can kick you from a room'), 100, scrollable: find.byType(Scrollable).first);
    await close(t);
  });

  testWidgets('bag: wearing and taking off; ended items cannot be worn', (t) async {
    final s = MemberServer()..bag = [owned('1', 'frames', 'Moon Frame', source: 'vip'), owned('2', 'badges', 'Old Badge', expired: true, until: '2026-01-05T05:00:00Z')];
    await start(t, s, open: '/bag');
    expect(find.textContaining('5 Mar 2027'), findsOneWidget);
    await tap(t, find.text('Wear'));
    expect(s.bag.first['equipped'], true);
    await tap(t, find.text('Take off'));
    expect(s.bag.first['equipped'], false);
    expect(find.text('Wear'), findsOneWidget, reason: 'only the item that still lasts');
    expect(find.textContaining('Ended'), findsNWidgets(2));
    await close(t);
  });

  testWidgets('in a room: levels, gold name, frame and entrance', (t) async {
    final star = {...person('u5', 'Hina'), 'vip': 4, 'svip': 2, 'goldName': true, 'frameUrl': '/v1/media/f', 'wear': {'bubble': '/v1/media/b'}}, s = MemberServer()..taken[1] = star;
    await start(t, s, open: '/room/r1');
    link
      ..push({'type': 'room', 'room': s.room})
      ..push({'type': 'messages', 'messages': [{'id': 1, 'body': 'salam', 'sender': star}, {'id': 2, 'body': 'hello', 'sender': ali}]});
    await settle(t);
    expect(find.text('VIP 4'), findsOneWidget);
    expect(find.text('SVIP 2'), findsOneWidget);
    expect(find.byWidgetPredicate((w) => w is CachedNetworkImage && w.imageUrl == 'https://x/api/v1/media/f'), findsOneWidget, reason: 'the frame on the microphone');
    expect(t.widgetList<MemberName>(find.byType(MemberName)).where((n) => n.name == 'Hina').map((n) => (n.on, n.svip)).toSet(), {(true, 2)}, reason: 'in the colours of SVIP 2');
    expect(find.byWidgetPredicate((w) => w is WornBubble && w.url == '/v1/media/b'), findsOneWidget, reason: 'the bubble Hina wears');
    link
      ..push({'type': 'entry_banner', 'person': star, 'room': {'id': 'r1', 'publicId': 1, 'title': 'Here'}})
      ..push({'type': 'entry_banner', 'person': star, 'room': {'id': 'r2', 'publicId': 2, 'title': 'Royal Night'}});
    await settle(t);
    expect(find.text('Hina has come into Royal Night'), findsOneWidget);
    expect(find.text('Hina has come into Here'), findsNothing, reason: 'this room has seen it');
    await t.pump(const Duration(seconds: 4));
    await settle(t);
    link.push({'type': 'joined', 'person': star, 'entrance': {...item('e', 'Royal doors', url: '/v1/media/e'), 'animationMs': 1000}});
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(milliseconds: 300));
    expect(find.text('Hina joined'), findsNWidgets(2), reason: 'in the chat and over the room');
    await t.pump(const Duration(seconds: 1));
    await settle(t);
    link.push({'type': 'joined', 'person': star, 'entrance': item('e', 'No picture yet')});
    await settle(t);
    expect(find.text('Hina joined'), findsNWidgets(2), reason: 'two lines in the chat, nothing over the room');
    await close(t);
  });

  test('notifications about a membership lead to its page', () {
    expect(inboxTarget(const Doc('1', {'kind': 'membership'})), '/vip');
    expect(inboxTarget(const Doc('1', {'kind': 'golden_glory'})), '/bag');
  });
}
