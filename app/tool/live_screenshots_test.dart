// Renders the connected app's room screens to docs/screenshots with sample data. Run: flutter test tool/live_screenshots_test.dart --update-goldens
import 'dart:async';
import 'dart:convert';
import 'dart:io' show File;

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/testing.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/api.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:mehfil_live_party/features/membership/look.dart';
import 'package:mehfil_live_party/features/people/people_api.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../test/api_test.dart' show MemoryStore, session;
import '../test/events_test.dart' show EventServer;
import '../test/games_test.dart' show GameServer;
import '../test/gifts_test.dart' show gift;
import '../test/membership_test.dart' show MemberServer, item, level, owned;
import '../test/people_test.dart' show PeopleServer;
import '../test/live_room_test.dart' show FakeLink, FakeVoice, ali, person, sana, zara;

void main() {
  setUpAll(() async {
    for (final f in jsonDecode(await rootBundle.loadString('FontManifest.json')) as List) {
      final l = FontLoader(((f as Map)['family'] as String).replaceFirst('packages/cupertino_icons/', ''));
      for (final a in f['fonts'] as List) {
        l.addFont(rootBundle.load((a as Map)['asset'] as String));
      }
      await l.load();
    }
  });

  for (final (lang, seats) in [('en', 12), ('ur', 32)]) {
    testWidgets('$lang $seats', (t) async {
      Future<void> settle() async {
        for (var i = 0; i < 8; i++) {
          await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 25)));
          await t.pump(const Duration(milliseconds: 200));
        }
      }

      Future<void> shot(String n) => expectLater(find.byType(MehfilApp), matchesGoldenFile('../../docs/screenshots/live-$lang-$n.png'));
      t.view.physicalSize = const Size(780, 1688);
      t.view.devicePixelRatio = 2;
      addTearDown(t.view.reset);
      // ignore: invalid_use_of_visible_for_testing_member
      SharedPreferences.setMockInitialValues({'lang': lang});
      final prefs = await SharedPreferences.getInstance(), link = FakeLink(), voice = FakeVoice();
      Map<String, Object?> dressed(Map<String, Object?> p, String track, int n) => {...p, track: n, 'goldName': true, 'frameUrl': 'own_frame_${track}_$n'};
      Map<String, Object?> art(Map<String, dynamic> x, String file) => {...x, 'assetUrl': file};
      final s = MemberServer(owner: sana, count: seats, rule: 'request')
        ..taken.addAll({1: dressed(sana, 'svip', 10), 2: dressed(ali, 'vip', 7), 3: dressed(zara, 'svip', 4), 6: person('u4', 'Bilal Khan'), 7: person('u5', 'Hamza')})
        ..requests.add({'kind': 'request', 'user': person('u6', 'Zoya Shah')});
      const looks = [
        ('lucky', 'lucky_clover', 'Lucky Clover', 'لکی پتا', 1000), ('lucky', 'lucky_coin', 'Lucky Coin', 'لکی سکہ', 5000), ('lucky', 'lucky_box', 'Lucky Box', 'لکی ڈبہ', 20000),
        ('lucky', 'lucky_wheel', 'Lucky Wheel', 'لکی پہیہ', 50000), ('lucky', 'lucky_lamp', 'Lucky Lamp', 'لکی چراغ', 100000), ('lucky', 'lucky_diamond', 'Lucky Diamond', 'لکی ہیرا', 500000),
        ('flowers', 'rose', 'Rose', 'گلاب', 2000), ('flowers', 'tulip', 'Tulip', 'ٹیولپ', 8000), ('flowers', 'chai', 'Chai', 'چائے', 10000), ('flowers', 'teddy', 'Teddy Bear', 'ٹیڈی بیئر', 25000),
        ('flowers', 'rickshaw', 'Rickshaw', 'رکشہ', 40000), ('flowers', 'cake', 'Cake', 'کیک', 50000), ('flowers', 'dhol', 'Dhol', 'ڈھول', 120000), ('flowers', 'crown', 'Crown', 'تاج', 500000),
        ('flowers', 'peacock', 'Peacock', 'مور', 900000), ('flowers', 'sports_car', 'Sports Car', 'اسپورٹس کار', 2500000), ('flowers', 'falcon', 'Falcon', 'شاہین', 3500000), ('flowers', 'private_jet', 'Private Jet', 'نجی جہاز', 8000000),
        ('prime', 'prime_ring', 'Prime Ring', 'پرائم انگوٹھی', 300000), ('prime', 'prime_swans', 'Prime Swans', 'پرائم ہنس', 500000), ('prime', 'prime_butterfly', 'Prime Butterfly', 'پرائم تتلی', 800000), ('prime', 'prime_horse', 'Prime Horse', 'پرائم گھوڑا', 1000000),
        ('prime', 'prime_car', 'Prime Sports Car', 'پرائم اسپورٹس کار', 1500000), ('prime', 'prime_yacht', 'Prime Yacht', 'پرائم یاٹ', 2000000), ('prime', 'prime_jet', 'Prime Jet', 'پرائم جہاز', 3000000), ('prime', 'prime_phoenix', 'Prime Phoenix', 'پرائم ققنس', 4000000),
      ];
      s
        ..coins = 1000000
        // Prices here are samples for the picture; the real ones are the owner's to set.
        ..moving = true
        ..mine = {'level': 5, 'name': 'VIP 5', 'endsAt': '2027-03-05T05:00:00Z', 'privileges': <String, Object?>{}}
        ..vip = [for (final (n, state) in [(5, 'renew'), (6, 'open'), (7, 'locked')]) {...level(n, state, n * 100000, privileges: {'goldName': true, 'listFirst': n > 5}, missing: [if (n == 7) {'need': 'previous_level', 'level': 6}]), 'frame': art(item('f$n', 'VIP $n Frame'), 'own_frame_vip_$n'), 'badge': art(item('b$n', 'VIP $n Badge'), 'badge_vip_$n')}]
        ..svip = [for (final n in [9, 10]) {...level(n, 'open', n * 1000000, track: 'SVIP', privileges: {'goldName': true, 'listFirst': true, 'enterFullRooms': true, 'extraModerators': 10}), 'frame': art(item('f$n', 'SVIP $n Frame'), 'own_frame_svip_$n'), 'badge': art(item('b$n', 'SVIP $n Badge'), 'badge_svip_$n'), 'entrance': art(item('e$n', 'SVIP $n Entrance'), 'own_entrance_svip_$n')}]
        ..shop = [for (final n in [3, 6, 8]) {...art(item('s$n', 'VIP $n Frame'), 'own_frame_vip_$n'), 'priceCoins': n * 50000, 'durationDays': 30, 'eligibility': 'vip', 'minLevel': n, 'eligible': n < 6}]
        ..bag = [for (final (n, on) in [(5, true), (4, false)]) art(owned('o$n', 'frames', 'VIP $n Frame', source: 'vip', equipped: on), 'own_frame_vip_$n'), art(owned('b5', 'badges', 'VIP 5 Badge', source: 'vip', equipped: true), 'badge_vip_5'), art(owned('e2', 'entrances', 'SVIP 2 Entrance', source: 'svip', expired: true, until: '2026-11-05T05:00:00Z'), 'own_entrance_svip_2')]
        ..shelf = [for (final (k, c, n, u, p) in looks) gift(c, n, u, k, p)]
        ..points = 3180
        ..pictures = true
        ..odds = [for (final (m, w) in [(1, 7000), (2, 2000), (5, 700), (10, 250), (50, 45), (500, 5)]) {'multiplier': m, 'weight': w}]
        ..roomCoins = 12480000
        ..coinsOf.addAll({1: 4210000, 2: 1040000, 3: 635000, 6: 20000});
      final api = Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle));
      final box = ProviderContainer(retry: (_, _) => null, overrides: [prefsProvider.overrideWithValue(prefs), ...apiOverrides(api, 'device-1', googleToken: () async => null, voice: voice), liveOpenProvider.overrideWithValue((_) async => link), artLoader.overrideWithValue((file, _) => Image.memory(File('../server/artwork/$file.webp').readAsBytesSync(), fit: BoxFit.contain))]);
      addTearDown(box.dispose);
      await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
      await settle();
      await shot('home');
      unawaited(box.read(routerProvider).push('/room/r1'));
      await settle();
      link
        ..push({'type': 'room', 'room': s.room})
        ..push({'type': 'messages', 'messages': [{'id': 1, 'body': 'السلام علیکم سب کو', 'sender': dressed(ali, 'vip', 7)}, {'id': 2, 'body': 'Wah wah! Ek aur ho jaye', 'sender': dressed(zara, 'svip', 4)}]})
        ..push({'type': 'joined', 'person': person('u6', 'Zoya Shah')});
      voice.speaking.value = {ali['publicId'] as int};
      await settle();
      await shot('room');
      await t.tap(find.text(lang == 'en' ? 'Room earning' : 'روم کی کمائی'));
      await settle();
      await shot('room-earning');
      box.read(routerProvider).pop();
      await settle();
      await t.tap(find.byTooltip(lang == 'en' ? 'Lucky play' : 'لکی پلے'));
      await settle();
      await shot('lucky-play');
      await t.tap(find.text(lang == 'en' ? 'Send a lucky gift' : 'لکی تحفہ بھیجیں'));
      await settle();
      await t.tap(find.text(lang == 'en' ? 'Lucky Wheel' : 'لکی پہیہ'));
      await settle();
      await shot('lucky-gifts');
      box.read(routerProvider).pop();
      await settle();
      await t.tap(find.byIcon(Icons.card_giftcard));
      await settle();
      await t.tap(find.text(lang == 'en' ? 'Premium' : 'پریمیم'));
      await settle();
      await t.tap(find.text(lang == 'en' ? 'Crown' : 'تاج'));
      await settle();
      await shot('gifts');
      await t.tap(find.text(lang == 'en' ? 'Prime Set' : 'پرائم سیٹ'));
      await settle();
      await t.tap(find.text(lang == 'en' ? 'Prime Jet' : 'پرائم جہاز'));
      await settle();
      await shot('gifts-prime');
      box.read(routerProvider).pop();
      await settle();
      link.push({'type': 'gift', 'id': 'g', 'quantity': 1, 'gift': gift('lion', 'Lion', 'شیر', 'animals', 4000000), 'sender': ali, 'receiver': sana, 'goldenGloryCompleted': false, 'roomCoins': 16480000, 'receiverCoins': 8210000});
      await settle();
      await shot('gift-playing');
      await t.pump(const Duration(seconds: 4));
      await settle();
      for (final (name, g) in [('gift-prime', gift('prime_phoenix', 'Prime Phoenix', 'پرائم ققنس', 'prime', 4000000)), ('gift-golden', gift('golden_glory_4', 'Golden Crown', 'سنہرا تاج', 'golden_glory', 20000000, glory: 4))]) {
        final event = {'type': 'gift', 'id': name, 'quantity': 1, 'combo': 1, 'gift': g, 'sender': ali, 'receiver': zara, 'goldenGloryCompleted': false, 'roomCoins': 16480000, 'receiverCoins': 8210000};
        link.push(event);
        if (name == 'gift-golden') link.push({...event, 'type': 'gift_banner', 'room': {'id': 'r9', 'publicId': 9, 'title': 'Lahore Late Night'}});
        await settle();
        await shot(name);
        await t.pump(const Duration(seconds: 10));
        await settle();
      }
      link.push({'type': 'gift', 'id': 'seat', 'quantity': 10, 'combo': 3, 'gift': gift('rose', 'Rose', 'گلاب', 'flowers', 2000), 'sender': ali, 'receiver': zara, 'goldenGloryCompleted': false, 'roomCoins': 16500000, 'receiverCoins': 8230000});
      await t.pump(const Duration(milliseconds: 100));
      await t.pump(const Duration(milliseconds: 700));
      await shot('gift-seat');
      await t.pump(const Duration(seconds: 3));
      await settle();
      await t.tap(find.byIcon(Icons.tune));
      await settle();
      await shot('settings');
      for (final (page, name) in [('/notifications', 'inbox'), ('/support/t1', 'support'), ('/support/new', 'ask'), ('/wallet', 'wallet'), ('/recharge', 'recharge'), ('/recharge/o1', 'order'), ('/withdraw', 'withdraw'), ('/sellers', 'sellers'), ('/vip', 'vip'), ('/store', 'store'), ('/bag', 'bag')]) {
        box.read(routerProvider).go('/');
        await settle();
        unawaited(box.read(routerProvider).push(page));
        await settle();
        await shot(name);
        if (name != 'vip') continue;
        await t.drag(find.byType(Scrollable).first, const Offset(0, -420));
        await settle();
        await shot('vip-levels');
        await t.drag(find.byType(Scrollable).first, const Offset(0, 900));
        await settle();
        await t.tap(find.text('SVIP'));
        await settle();
        await shot('svip');
        await t.drag(find.byType(Scrollable).first, const Offset(0, -420));
        await settle();
        await shot('svip-levels');
      }
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(seconds: 1));
    });

    testWidgets('$lang events', (t) async {
      Future<void> settle() async {
        for (var i = 0; i < 8; i++) {
          await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 25)));
          await t.pump(const Duration(milliseconds: 200));
        }
      }

      Future<void> shot(String n) => expectLater(find.byType(MehfilApp), matchesGoldenFile('../../docs/screenshots/live-$lang-$n.png'));
      t.view.physicalSize = const Size(780, 1688);
      t.view.devicePixelRatio = 2;
      addTearDown(t.view.reset);
      // ignore: invalid_use_of_visible_for_testing_member
      SharedPreferences.setMockInitialValues({'lang': lang});
      final link = FakeLink();
      final prefs = await SharedPreferences.getInstance(), api = Api('https://x/api', MemoryStore(session('good')), client: MockClient(EventServer().handle));
      final box = ProviderContainer(retry: (_, _) => null, overrides: [prefsProvider.overrideWithValue(prefs), ...apiOverrides(api, 'device-1', googleToken: () async => null, voice: FakeVoice()), mailOpenProvider.overrideWithValue((_) async => link),
        artLoader.overrideWithValue((url, missing) { final f = File('../server/artwork/${url.split('/').last}.webp'); return f.existsSync() ? Image.memory(f.readAsBytesSync(), fit: BoxFit.contain) : missing; })]);
      addTearDown(box.dispose);
      await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
      await settle();
      unawaited(box.read(routerProvider).push('/rankings'));
      await settle();
      await shot('rankings');
      DefaultTabController.of(t.element(find.byType(TabBarView))).animateTo(4);
      await settle();
      await shot('agency-ranking');
      for (final (page, name) in [('/events', 'events'), ('/event/e1', 'event')]) {
        box.read(routerProvider).pop();
        await settle();
        unawaited(box.read(routerProvider).push(page));
        await settle();
        await shot(name);
      }
      link.push({'type': 'global_banner', 'banner': {'id': 'b1', 'body': 'Rose Week is on! Send roses and win the event badge.', 'bodyUr': 'گلاب ہفتہ جاری ہے! گلاب بھیجیں اور ایونٹ کا بیج جیتیں۔', 'eventId': 'e1'}});
      await settle();
      await shot('global-banner');
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(seconds: 1));
    });

    testWidgets('$lang games', (t) async {
      Future<void> settle() async {
        for (var i = 0; i < 8; i++) {
          await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 25)));
          await t.pump(const Duration(milliseconds: 200));
        }
      }

      Future<void> shot(String n) => expectLater(find.byType(MehfilApp), matchesGoldenFile('../../docs/screenshots/live-$lang-$n.png'));
      t.view.physicalSize = const Size(780, 1688);
      t.view.devicePixelRatio = 2;
      addTearDown(t.view.reset);
      // ignore: invalid_use_of_visible_for_testing_member
      SharedPreferences.setMockInitialValues({'lang': lang});
      final prefs = await SharedPreferences.getInstance(), s = GameServer()..language = lang, mail = FakeLink(), api = Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle));
      final box = ProviderContainer(retry: (_, _) => null, overrides: [prefsProvider.overrideWithValue(prefs), ...apiOverrides(api, 'device-1', googleToken: () async => null, voice: FakeVoice()), mailOpenProvider.overrideWithValue((_) async => mail)]);
      addTearDown(box.dispose);
      await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
      await settle();
      unawaited(box.read(routerProvider).push('/games'));
      await settle();
      await shot('games');
      await t.ensureVisible(find.text(lang == 'en' ? 'Trivia' : 'معلوماتی سوال').first);
      await settle();
      await t.tap(find.text(lang == 'en' ? 'Trivia' : 'معلوماتی سوال').first);
      await settle();
      await shot('game-choose');
      box.read(routerProvider).go('/');
      await settle();
      unawaited(box.read(routerProvider).push('/blind-box'));
      await settle();
      await shot('blind-box');
      box.read(routerProvider).pop();
      s.people = [sana, ali, zara];
      unawaited(box.read(routerProvider).push('/game/g1'));
      await settle();
      await shot('game-waiting');
      final urdu = lang == 'ur', question = {...GameServer.trivia(answered: ['u2']), 'scores': [290, 310, 145], 'index': 3, if (urdu) ...{'question': 'پاکستان کا سب سے لمبا دریا کون سا ہے؟', 'choices': ['سندھ', 'جہلم', 'چناب', 'راوی']}};
      for (final (name, g, m, st, hand) in [
        ('game-trivia', 'trivia', 'mixed', question, null), ('game-word', 'word', 'easy', {...GameServer.word(urdu: urdu), 'scores': [290, 310, 145]}, null),
        ('game-ludo', 'ludo', 'classic', {...GameServer.ludo, 'players': ['u1', 'u2', 'u3'], 'colors': [0, 1, 2], 'tokens': {'0': [0, 12, -1, 56], '1': [-1, 30, 52, 5], '2': [-1, -1, 20, 41]}, 'dice': 6}, null),
        ('game-cards', 'mini', 'cards', GameServer.cards, ['b3', 'r2', 'wW', 'g7', 'yS']), ('game-domino', 'mini', 'domino', GameServer.domino, ['5-4', '2-1', '6-0', '3-3', '1-1']),
      ]) {
        s.set(g, m, st, cards: hand);
        mail.push({'type': 'game', 'table': s.table});
        await settle();
        await shot(name);
      }
      for (final MapEntry(:key, :value) in GameServer.boards.entries) {
        s.set('mini', key, {...Map<String, dynamic>.from((value as Map)['state'] as Map), 'turn': 0}, cards: (value['hand'] as List?)?.cast<String>());
        mail.push({'type': 'game', 'table': s.table});
        await settle();
        await shot('game-$key');
      }
      for (final m in ['simple', 'pro', 'plus']) {
        s.set('teenpatti', m, {...GameServer.patti, 'seen': [true, true, false], 'cost': 100, 'raise': 200, 'side': 1, if (m != 'pro') 'last': null}, cards: ['As', 'Ah', 'Td']);
        mail.push({'type': 'game', 'table': s.table});
        await settle();
        await t.pump(const Duration(seconds: 4));
        await shot('patti-$m');
      }
      s.set('teenpatti', 'plus', {...GameServer.patti, 'last': {...GameServer.patti['last'] as Map, 'hand': 4}});
      mail.push({'type': 'game', 'table': s.table});
      await t.pump(const Duration(milliseconds: 50));
      for (var i = 0; i < 14; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
      await shot('patti-winner');
      await t.pump(const Duration(seconds: 4));
      for (final p in ['patti/plus', 'play/lucky_wheel', 'play/dice', for (final g in GameServer.more.keys) 'play/$g', 'play/teen_haath', 'play/dawat', 'play/dawat_pro', 'play/dawat_line']) {
        if (p == 'play/lucky_wheel') s.roundOpen = false;
        if (p == 'play/dawat') s..roundOpen = true..put['mango'] = 100;
        unawaited(box.read(routerProvider).push('/$p'));
        await settle();
        await t.pump(const Duration(seconds: 3));
        await shot(p.replaceAll('/', '-').replaceAll('_', '-'));
        box.read(routerProvider).pop();
        await settle();
      }
      s..set('trivia', 'mixed', question)..tableStatus = 'finished'..results = const [(1, 30, 1240), (2, 15, 980), (3, 8, 610)];
      mail.push({'type': 'game', 'table': s.table});
      await settle();
      await shot('game-result');
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(seconds: 1));
    });

    testWidgets('$lang people', (t) async {
      Future<void> settle() async {
        for (var i = 0; i < 8; i++) {
          await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 25)));
          await t.pump(const Duration(milliseconds: 200));
        }
      }

      t.view.physicalSize = const Size(780, 1688);
      t.view.devicePixelRatio = 2;
      addTearDown(t.view.reset);
      // ignore: invalid_use_of_visible_for_testing_member
      SharedPreferences.setMockInitialValues({'lang': lang});
      final prefs = await SharedPreferences.getInstance(), s = PeopleServer()..role = 'elder'..friendship = 'friends'..unreadFamily = 4;
      s.hall = {'id': 'r9', 'publicId': 500009, 'title': 'Lahore Lights', 'visibility': 'invite', 'status': 'live', 'online': 7};
      s.chat.addAll([PeopleServer.line(3, ali, 'Aaj raat mehfil mein aa rahe hain?'), PeopleServer.line(4, sana, 'جی ضرور، نو بجے!', read: true)]);
      s.talk.addAll([PeopleServer.line(6, zara, 'میں غزل سناؤں گی'), PeopleServer.line(7, sana, 'Wah! Sab tayyar rahein.')]);
      final api = Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle));
      final box = ProviderContainer(retry: (_, _) => null, overrides: [prefsProvider.overrideWithValue(prefs), ...apiOverrides(api, 'device-1', googleToken: () async => null, voice: FakeVoice()), mailOpenProvider.overrideWithValue((_) async => FakeLink())]);
      addTearDown(box.dispose);
      await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
      await settle();
      await t.tap(find.byIcon(Icons.chat_bubble_outline));
      await settle();
      Future<void> shot(String n) => expectLater(find.byType(MehfilApp), matchesGoldenFile('../../docs/screenshots/live-$lang-$n.png'));
      await shot('messages');
      for (final (page, name) in [('/chat/u2', 'chat'), ('/user/u2', 'person'), ('/friends', 'friends'), ('/families', 'families'), ('/family/f1', 'family'), ('/family/f1/chat', 'family-chat'), ('/families/ranking', 'family-ranking')]) {
        unawaited(box.read(routerProvider).push(page));
        await settle();
        await shot(name);
        if (name == 'family') {
          await t.drag(find.byType(ListView).last, const Offset(0, -640));
          await settle();
          await shot('family-tasks');
        }
        box.read(routerProvider).pop();
        await settle();
      }
      await t.pumpWidget(const SizedBox());
      await t.pump(const Duration(seconds: 1));
    });
  }
}
