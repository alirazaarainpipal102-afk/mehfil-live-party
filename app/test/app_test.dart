import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/features/games/boards.dart';
import 'package:mehfil_live_party/features/home/home.dart';
import 'package:mehfil_live_party/features/room/gifts.dart';
import 'package:mehfil_live_party/features/room/room_screen.dart';
import 'package:mehfil_live_party/preview/preview.dart';
import 'package:shared_preferences/shared_preferences.dart';

late ProviderContainer box;
FirebaseFirestore get db => box.read(dbProvider);

Future<void> settle(WidgetTester t, [int ms = 1500]) async {
  for (var i = 0; i < ms ~/ 100; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

Future<void> start(WidgetTester t, {bool signedIn = true, String lang = 'en', Size size = const Size(390, 844), Future<void> Function(FirebaseFirestore)? prepare}) async {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  SharedPreferences.setMockInitialValues({'lang': lang});
  final prefs = await SharedPreferences.getInstance();
  box = ProviderContainer(overrides: [prefsProvider.overrideWithValue(prefs), ...await previewOverrides(signedIn: signedIn)]);
  addTearDown(box.dispose);
  if (prepare != null) await prepare(db);
  await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
  await settle(t);
}

Future<void> go(WidgetTester t, String path) async {
  t.element(find.byType(Navigator).first);
  box.read(routerProvider).push(path);
  await settle(t);
}

/// Unmounts so timers and streams end inside the test.
Future<void> finish(WidgetTester t) async {
  await t.pumpWidget(const SizedBox());
  await settle(t, 500);
}

void main() {
  // Real fonts, so overflow checks reflect real text sizes.
  setUpAll(() async {
    for (final e in {'Poppins': ['Poppins-Regular', 'Poppins-Medium', 'Poppins-SemiBold', 'Poppins-Bold'], 'Naskh': ['NotoNaskhArabic'], 'Nastaliq': ['NotoNastaliqUrdu']}.entries) {
      final l = FontLoader(e.key);
      for (final f in e.value) {
        l.addFont(rootBundle.load('assets/fonts/$f.ttf'));
      }
      await l.load();
    }
  });

  testWidgets('sign-in needs consent, then opens home', (t) async {
    await start(t, signedIn: false);
    await t.tap(find.text('Continue with Google'));
    await settle(t);
    expect(find.byType(Shell), findsNothing);
    await t.tap(find.byType(Checkbox));
    await t.pump();
    await t.enterText(find.byType(TextField), '0300 1234567');
    await t.tap(find.text('Send code'));
    await settle(t);
    await t.enterText(find.byType(TextField), '123456');
    await t.tap(find.text('Verify'));
    await settle(t);
    expect(find.byType(Shell), findsOneWidget);
    expect(find.text('Shaam-e-Ghazal'), findsWidgets);
    await finish(t);
  });

  testWidgets('join a room, take a seat, chat, send a gift, leave', (t) async {
    await start(t);
    await t.tap(find.text('Shaam-e-Ghazal').first);
    await settle(t);
    expect(find.byType(SeatGrid), findsOneWidget);
    expect((await db.doc('room_members/r10000001/members/me').get()).exists, isTrue);

    await t.tap(find.text('6'));
    await settle(t);
    expect((await db.doc('room_seats/r10000001').get()).data()!['seats']['5']['uid'], 'me');

    await t.tap(find.text('Say salam…'));
    await settle(t);
    await t.enterText(find.byType(TextField), 'Salam doston');
    await t.tap(find.byTooltip('Send'));
    await settle(t);
    expect((await db.collection('rooms/r10000001/messages').where('text', isEqualTo: 'Salam doston').get()).docs.length, 1);
    Navigator.of(t.element(find.byType(RoomChat))).pop();
    await settle(t);

    await t.tap(find.byTooltip('Gift'));
    await settle(t);
    await t.tap(find.text('Crown'));
    await t.pump();
    await t.tap(find.textContaining('Send ·'));
    await settle(t);
    expect((await db.doc('wallets/me').get()).data()!['coins'], 48000000);
    expect(find.descendant(of: find.byType(GiftOverlay), matching: find.textContaining('sent Crown')), findsOneWidget);
    Navigator.of(t.element(find.byType(GiftPanel))).pop();
    await settle(t, 4000);

    await t.tap(find.byTooltip('Leave'));
    await settle(t);
    await t.tap(find.widgetWithText(FilledButton, 'Leave'));
    await settle(t);
    expect((await db.doc('room_members/r10000001/members/me').get()).exists, isFalse);
    await finish(t);
  });

  testWidgets('being removed closes the room', (t) async {
    await start(t);
    await go(t, '/room/r10000002');
    await db.doc('room_members/r10000002/members/me').delete();
    await settle(t);
    expect(find.text('You are no longer in this room.'), findsOneWidget);
    await finish(t);
  });

  testWidgets('money features stay closed until the server opens them', (t) async {
    await start(t);
    await go(t, '/wallet');
    expect(find.text('Coin purchases are not open yet.'), findsOneWidget);
    await go(t, '/withdraw');
    expect(find.textContaining('Withdrawals are not open yet'), findsOneWidget);
    expect(find.text('Request withdrawal'), findsNothing);
    await finish(t);
  });

  testWidgets('admin console is refused to normal users and opens for admins', (t) async {
    await start(t);
    await go(t, '/admin');
    expect(find.text('You are not allowed to do this.'), findsOneWidget);
    await db.doc('users/me').update({'role': 'admin'});
    await settle(t);
    expect(find.text('Audit log'), findsOneWidget);
    await finish(t);
  });

  testWidgets('suspended accounts are blocked', (t) async {
    await start(t, prepare: (db) => db.doc('users/me').update({'status': 'banned'}));
    expect(find.textContaining('This account is suspended'), findsOneWidget);
    await finish(t);
  });

  Future<void> game(FirebaseFirestore db, String kind, Map<String, Object?> state, List<String> hand) async {
    await db.doc('games/$kind').set({'kind': kind, 'ownerId': 'me', 'uids': ['me', 'sana'], 'names': {'me': {'name': 'Me'}, 'sana': {'name': 'Sana'}}, 'status': 'playing', 'max': 4, 'deadline': Timestamp.now(), 'state': {'players': ['me', 'sana'], 'turn': 0, 'winner': null, ...state}});
    await db.doc('games/$kind/hands/me').set({'items': hand});
  }

  // Every screen, on a small phone, in both languages. Layout overflow fails a test automatically.
  for (final lang in ['en', 'ur']) {
    testWidgets('all screens fit a small phone: $lang', (t) async {
      await start(t, lang: lang, size: const Size(340, 640), prepare: (db) async {
        await db.doc('users/me').update({'role': 'admin', 'isHost': true, 'isSeller': true});
        await db.doc('app_settings/public').update({'coinTradingEnabled': true, 'withdrawals': {'enabled': true, 'minDiamonds': 1000}, 'payments': {'mode': 'mock'}, 'packages': [{'id': 'p1', 'coins': 1000000, 'paisa': 14000}]});
        await db.collection('withdrawal_requests').add({'uid': 'me', 'sellerId': 'me', 'diamonds': 5000000, 'paisa': 70000, 'method': 'jazzcash', 'status': 'pending_admin', 'open': true, 'flags': ['new_account'], 'accountName': 'Ali', 'accountNumber': '03001234567', 'createdAt': Timestamp.now()});
        await db.collection('coin_requests').add({'parties': ['me', 'usman'], 'userId': 'me', 'sellerId': 'usman', 'sellerName': 'Usman', 'kind': 'sell', 'coins': 2000000, 'paisa': 28000, 'status': 'accepted', 'createdAt': Timestamp.now()});
        await game(db, 'ludo', {'colors': [0, 2], 'tokens': {'0': [-1, 5, 53, 56], '1': [-1, -1, 20, 20]}, 'dice': 6, 'last': 'me:6'}, []);
        await game(db, 'cards', {'top': 'r5', 'color': 'r', 'counts': [7, 7], 'drew': false}, ['r1', 'g5', 'wW', 'b2', 'yS', 'rR', 'gD']);
        await game(db, 'domino', {'line': ['1-6', '6-6', '6-3'], 'counts': [7, 7], 'stock': 14}, ['1-2', '3-3', '4-5', '0-0', '2-2', '1-1', '3-4']);
        await game(db, 'truth', {'kind': 'truth', 'prompt': 3}, []);
      });
      expect(Directionality.of(t.element(find.byType(HomeTab))), lang == 'ur' ? TextDirection.rtl : TextDirection.ltr);
      for (final i in [Icons.auto_awesome_outlined, Icons.chat_bubble_outline, Icons.person_outline]) {
        await t.tap(find.byIcon(i).first);
        await settle(t, 400);
      }
      for (final p in ['/room/r10000001', '/user/sana', '/edit-profile', '/chat/ayesha', '/friends', '/notifications', '/wallet', '/sellers', '/trades', '/withdraw', '/rankings', '/rewards', '/families', '/family/f1', '/host', '/games', '/game/ludo', '/game/cards', '/game/domino', '/game/truth', '/settings', '/admin']) {
        await go(t, p);
        expect(t.takeException(), isNull, reason: p);
        if (p == '/game/ludo') expect(find.byType(LudoTable), findsOneWidget);
        final tabs = find.byType(Tab).evaluate().length;
        for (var i = 0; i < tabs; i++) {
          final tab = find.byType(Tab).at(i);
          await t.ensureVisible(tab);
          await t.tap(tab, warnIfMissed: false);
          await settle(t, 500);
          expect(t.takeException(), isNull, reason: '$p tab $i');
        }
        box.read(routerProvider).pop();
        await settle(t, 400);
        if (p.startsWith('/room') || p.startsWith('/game/')) {
          final yes = find.byType(FilledButton);
          if (find.byType(AlertDialog).evaluate().isNotEmpty) await t.tap(yes.last);
          await settle(t, 400);
        }
      }
      expect(GoRouter.of(t.element(find.byType(Shell, skipOffstage: false))), isNotNull);
      await finish(t);
    });
  }
}
