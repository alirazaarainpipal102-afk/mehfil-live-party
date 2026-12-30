import 'dart:async';
import 'dart:convert';
import 'dart:io' show Directory, File;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/core/widgets.dart' show GiftArt;
import 'package:mehfil_live_party/features/live/gifts.dart';
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;
import 'help_test.dart' show HelpServer;
import 'live_room_test.dart' show FakeLink, FakeVoice, ali, sana, zara;

Json gift(String code, String name, String? ur, String category, int price, {int? glory}) =>
    {'id': 'g-$code', 'code': code, 'name': name, 'nameUr': ur, 'category': category, 'priceCoins': price, 'tab': const ['lucky', 'prime', 'golden_glory'].contains(category) ? category : price >= 200000 ? 'premium' : 'standard', 'imageUrl': '', 'animationUrl': '', 'animationMs': glory != null ? 9000 : category == 'prime' ? 6000 : null, 'goldenGloryPosition': glory};
final rose = gift('rose', 'Rose', 'گلاب', 'flowers', 2000), throne = gift('golden_glory_10', 'Golden Throne', null, 'golden_glory', 50000000, glory: 10);

class GiftServer extends HelpServer {
  GiftServer({super.owner, super.count, super.rule});
  List<Json> shelf = [rose];
  bool open = true;
  int coins = 500000, collected = 3, points = 0;
  bool pictures = false;
  List<Json> odds = [{'multiplier': 1, 'weight': 9995}, {'multiplier': 500, 'weight': 5}];
  final answers = <http.Response>[];
  final given = <Json>[], worn = <Json>[];
  List<Json> bag = [];
  @override
  Future<http.Response> handle(http.Request r) async {
    switch ('${r.method} ${r.url.path.replaceFirst('/api/v1', '')}') {
      case 'GET /me/wallet': return json({'purchasedCoins': coins, 'eligibleEarnings': 0});
      case 'GET /lucky':
        return json({'open': true, 'points': points, 'total': 10000, 'odds': odds, 'winners': [{'person': zara, 'points': 50000, 'best': 500, 'gift': 'Lucky Box', 'giftUr': 'لکی ڈبہ'}],
          'milestones': [for (final (n, at) in [('Lucky Star', 500), ('Lucky Clover Frame', 5000), ('Lucky Legend', 50000), ('Lucky Legend Frame', 250000)]) {'points': at, 'kind': n.endsWith('Frame') ? 'frames' : 'badges', 'name': n, 'assetUrl': !pictures ? '' : const {500: 'badge_lucky_star', 5000: 'frame_lucky_clover', 50000: 'badge_lucky_legend', 250000: 'frame_lucky_legend'}[at], 'animated': false, 'reached': points >= at}]});
      case 'GET /rooms/r1/gifts':
        return json({'total': roomCoins == 0 ? 1040000 : roomCoins, 'today': 40000, 'senders': [{'person': ali, 'coins': 30000}, {'person': zara, 'coins': 10000}], 'receivers': [{'person': sana, 'coins': 40000}]});
      case 'GET /me/bag': return json(bag);
      case 'POST /me/bag/i1':
        worn.add(jsonDecode(r.body) as Json);
        bag = [{...bag.first, 'equipped': worn.last['equipped']}];
        return http.Response('', 204);
      case 'GET /gifts':
        return json({'sendingEnabled': open, 'categories': <Json>[], 'gifts': [...shelf, throne], 'hot': [for (final g in shelf) if (g['tab'] != 'lucky') g['id']]});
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
    expect((show(throne, 1).s('giftNameUr'), show(throne, 1).s('url'), show(throne, 1).i('ms'), show(throne, 1).s('theme')), ('Golden Throne', '', 9000, 'gold'));
    final ring = show(gift('prime_ring', 'Prime Ring', null, 'prime', 300000), 1);
    expect((ring.s('effect'), ring.i('ms'), ring.s('theme')), ('fullscreen', 6000, 'prime'));
    expect(giftShow({'id': 'x', 'quantity': 1, 'gift': rose, 'sender': sana, 'receiver': ali}, '', seated: true).s('effect'), 'seat');
    final moving = show({...throne, 'imageUrl': '/v1/media/a', 'animationUrl': '/v1/media/b'}, 1);
    expect((moving.s('url'), moving.i('ms')), ('https://x/api/v1/media/b', 9000));
  });

  testWidgets('a gift to two people: a lost answer never charges twice', (t) async {
    final s = GiftServer()..taken.addAll({1: ali, 2: zara, 3: sana});
    s.answers.addAll([json({}), http.Response('', 502)]);
    await start(t, s);
    await tap(t, find.byTooltip('Gift'));
    expect(find.text('Premium'), findsNothing, reason: 'a tab without gifts is not shown');
    await tap(t, find.text('Rose'));
    await tap(t, find.text('Zara').last);
    await tap(t, find.text('×10'));
    await tap(t, find.text('Send · 40K'));
    expect(s.given.map((x) => x['receiverId']), ['u2', 'u3']);
    expect({...s.given.first}..remove('requestId'), {'giftId': 'g-rose', 'receiverId': 'u2', 'roomId': 'r1', 'quantity': 10, 'priceCoins': 2000});
    await tap(t, find.text('Send · 40K'));
    expect(s.given.length, 4);
    expect([s.given[2]['requestId'], s.given[3]['requestId']], [s.given[0]['requestId'], s.given[1]['requestId']]);
    expect(s.given[0]['requestId'], isNot(s.given[1]['requestId']));
    await tap(t, find.text('Combo'));
    expect(s.given[4]['requestId'], isNot(s.given[0]['requestId']), reason: 'after success it is a new gift');
    await t.pump(const Duration(seconds: 9));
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

  testWidgets('lucky play: chances before sending, and points for the sender', (t) async {
    final s = GiftServer()..taken.addAll({1: ali})..shelf = [rose, gift('lucky_box', 'Lucky Box', 'لکی ڈبہ', 'lucky', 20000)];
    s.answers.add(json({'id': 't', 'totalCoins': 1, 'purchasedCoins': 1, 'goldenGlory': null, 'lucky': {'points': 520, 'best': 500, 'hits': <Json>[], 'total': 520, 'unlocked': [{'name': 'Lucky Star'}]}}));
    await start(t, s);
    await tap(t, find.byTooltip('Lucky play'));
    expect(find.text('0 lucky points'), findsOneWidget);
    expect(find.text('500 more points to unlock Lucky Star'), findsOneWidget);
    expect(find.textContaining('99.95%', findRichText: true), findsOneWidget);
    await tap(t, find.text('Send a lucky gift'));
    expect(find.text('Rose'), findsNothing, reason: 'opens at the lucky gifts');
    expect(find.textContaining('0.05%', findRichText: true), findsOneWidget, reason: 'the chances are beside the button');
    await tap(t, find.text('Lucky Box'));
    await tap(t, find.text('Send · 20K'));
    expect(find.textContaining('You got 520 lucky points'), findsOneWidget);
    expect(find.textContaining('Unlocked: Lucky Star'), findsOneWidget);
    await t.pump(const Duration(seconds: 5));
    await close(t);
  });

  testWidgets('everyone on the microphones, and a combo that ends by itself', (t) async {
    final s = GiftServer()..taken.addAll({1: ali, 2: zara, 3: sana});
    http.Response sent(int combo) => json({'id': 't', 'totalCoins': 1, 'purchasedCoins': 1, 'goldenGlory': null, 'lucky': null, 'combo': combo, 'primeBadgeNew': combo == 1});
    s.answers.addAll([for (final n in [1, 1, 2, 2]) sent(n)]);
    await start(t, s);
    await tap(t, find.byTooltip('Gift'));
    await tap(t, find.text('All on mic'));
    await tap(t, find.text('Rose'));
    await tap(t, find.text('Send · 4K'));
    expect(s.given.map((x) => x['receiverId']).toSet(), {'u2', 'u3'});
    expect(find.textContaining('You now wear the Prime badge'), findsOneWidget);
    await tap(t, find.text('Combo'));
    expect((s.given.length, {for (final x in s.given) x['requestId']}.length), (4, 4));
    expect(find.text('\u2066×2\u2069'), findsOneWidget);
    await t.pump(const Duration(seconds: 9));
    await settle(t);
    expect(find.text('Combo'), findsNothing);
    await tap(t, find.text('All on mic'));
    expect(find.text('Send · 2K'), findsOneWidget, reason: 'back to one person');
    await close(t);
  });

  for (final lang in ['en', 'ur']) {
    testWidgets('$lang: every tab of the drawer on a small phone, and the bag in it', (t) async {
      final s = GiftServer()..taken.addAll({1: ali, 2: zara})..shelf = [rose, gift('car', 'Car', 'گاڑی', 'premium', 500000), gift('lucky_box', 'Lucky Box', 'لکی ڈبہ', 'lucky', 20000), gift('prime_ring', 'Prime Ring', 'پرائم انگوٹھی', 'prime', 300000)]
        ..bag = [{'id': 'i1', 'kind': 'frames', 'name': 'Moon Frame', 'assetUrl': '', 'equipped': false, 'expired': false, 'source': 'purchase', 'expiresAt': null}];
      await start(t, s, lang: lang);
      final en = lang == 'en';
      await tap(t, find.byTooltip(en ? 'Gift' : 'تحفہ'));
      for (final (tab, inside) in en
          ? [('Hot', 'Rose'), ('Standard', 'Rose'), ('Premium', 'Car'), ('Lucky', 'Lucky Box'), ('Prime Set', 'Prime Ring'), ('Golden Glory', 'Golden Throne'), ('Backpack', 'Moon Frame')]
          : [('مشہور', 'گلاب'), ('عام', 'گلاب'), ('پریمیم', 'گاڑی'), ('لکی', 'لکی ڈبہ'), ('پرائم سیٹ', 'پرائم انگوٹھی'), ('گولڈن گلوری', 'Golden Throne'), ('بیگ', 'Moon Frame')]) {
        await tap(t, find.text(tab));
        expect(find.text(inside), findsOneWidget, reason: tab);
        expect(t.takeException(), isNull, reason: tab);
      }
      await tap(t, find.text('Moon Frame'));
      await tap(t, find.text('Moon Frame'));
      expect(s.worn, [{'equipped': true}, {'equipped': false}]);
      await close(t);
    });
  }

  testWidgets('small gifts on the seat, great ones over the room, and banners of other rooms', (t) async {
    final s = GiftServer()..taken.addAll({1: ali});
    await start(t, s);
    Json event(Json g, {int n = 1, int combo = 1, Json more = const {}}) => {'type': 'gift', 'id': 'x$combo', 'quantity': n, 'combo': combo, 'gift': g, 'sender': zara, 'receiver': ali, 'goldenGloryCompleted': false, ...more};
    link.push(event(rose, n: 10, combo: 3));
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(milliseconds: 300));
    expect(find.text('\u2066×10 · 3\u2069'), findsOneWidget);
    expect(find.text('Zara sent Rose ×10 to Ali Host · Combo ×3'), findsOneWidget, reason: 'only in the chat');
    await t.pump(const Duration(seconds: 2));
    await settle(t);
    expect(find.text('\u2066×10 · 3\u2069'), findsNothing);

    link.push(event(throne));
    await t.pump(const Duration(milliseconds: 100));
    await t.pump(const Duration(seconds: 7));
    expect(find.text('Golden Glory'), findsOneWidget, reason: 'the longest animation');
    await t.pump(const Duration(seconds: 3));
    await settle(t);
    expect(find.text('Golden Glory'), findsNothing);

    link.push(event(gift('lucky_box', 'Lucky Box', null, 'lucky', 20000), more: {'lucky': {'points': 1000, 'best': 50}}));
    await settle(t);
    expect(find.textContaining('1,000 points'), findsNWidgets(2), reason: 'in the chat and on the banner');
    await t.pump(const Duration(seconds: 6));
    await settle(t);

    link.push({...event(throne), 'type': 'gift_banner', 'room': null});
    await settle(t);
    expect(find.text('Zara sent Golden Throne ×1 to Ali Host'), findsNWidgets(2));
    expect(find.byIcon(Icons.chevron_right), findsOneWidget, reason: 'only the one of the room earning: this room is not named');
    await t.pump(const Duration(seconds: 6));
    await settle(t);
    link.push({...event(throne), 'type': 'gift_banner', 'room': {'id': 'r9', 'publicId': 9, 'title': 'Lahore Nights'}});
    await settle(t);
    await tap(t, find.text('in Lahore Nights'));
    expect(find.text('Go to the room Lahore Nights?'), findsOneWidget);
    await close(t);
  });

  for (final lang in ['en', 'ur']) {
    testWidgets('$lang: the room and each person show what the gifts are worth', (t) async {
      final s = GiftServer()..taken.addAll({1: ali, 2: zara})..points = 700;
      await start(t, s, lang: lang);
      expect(find.text('0'), findsNWidgets(3), reason: 'the room and two people');
      link.push({'type': 'gift', 'id': 'x', 'quantity': 2, 'gift': gift('lucky_box', 'Lucky Box', 'لکی ڈبہ', 'lucky', 20000), 'sender': zara, 'receiver': ali, 'goldenGloryCompleted': false, 'roomCoins': 1040000, 'receiverCoins': 40000, 'lucky': {'points': 220, 'best': 10}});
      await settle(t);
      expect(find.text('40K'), findsOneWidget);
      expect(find.textContaining(lang == 'en' ? '220 points' : '220 پوائنٹس'), findsOneWidget, reason: 'in the chat; the gift itself plays on the seat');
      await t.pump(const Duration(seconds: 3));
      await settle(t);
      await tap(t, find.text(lang == 'en' ? 'Room earning' : 'روم کی کمائی'));
      expect(find.text('1,040,000'), findsOneWidget);
      expect(find.text('Ali Host'), findsWidgets);
      await t.tapAt(const Offset(170, 20));
      await settle(t);
      await tap(t, find.byTooltip(lang == 'en' ? 'Lucky play' : 'لکی پلے'));
      expect(find.textContaining('4,300'), findsOneWidget);
      await close(t);
    });
  }

  test('every picture the app names is there', () {
    for (final c in GiftArt.builtIn) {
      expect(File('assets/gifts/$c.svg').existsSync(), isTrue, reason: c);
    }
    expect(Directory('assets/gifts').listSync().length, GiftArt.builtIn.length);
  });
}
