// Renders real screens to docs/screenshots. Run: flutter test tool/screenshots_test.dart --update-goldens
import 'dart:convert';

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/preview/preview.dart';
import 'package:shared_preferences/shared_preferences.dart';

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

  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 6; i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 25)));
      await t.pump(const Duration(milliseconds: 200));
    }
  }

  void shots(String lang, List<String> paths, {bool signedIn = true}) => testWidgets('$lang ${paths.first}', (t) async {
    t.view.physicalSize = const Size(780, 1688);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);
  // ignore: invalid_use_of_visible_for_testing_member
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance();
    final box = ProviderContainer(overrides: [prefsProvider.overrideWithValue(prefs), ...await previewOverrides(signedIn: signedIn)]);
    addTearDown(box.dispose);
    final db = box.read(dbProvider);
    Future<void> game(String k, Map<String, Object?> s, List<String> hand) async {
      await db.doc('games/$k').set({'kind': k, 'ownerId': 'me', 'uids': ['me', 'sana'], 'names': {'me': {'name': 'Mehfil Guest'}, 'sana': {'name': 'Sana Malik'}}, 'status': 'playing', 'max': 4, 'deadline': Timestamp.fromDate(DateTime.now().add(const Duration(seconds: 40))), 'state': {'players': ['me', 'sana'], 'turn': 0, 'winner': null, ...s}});
      await db.doc('games/$k/hands/me').set({'items': hand});
    }
    await game('ludo', {'colors': [0, 2], 'tokens': {'0': [-1, 5, 53, 30], '1': [-1, -1, 20, 9]}, 'dice': 6, 'last': 'me:6'}, []);
    await game('cards', {'top': 'r5', 'color': 'r', 'counts': [6, 4], 'drew': false}, ['r1', 'g5', 'wW', 'rR', 'b2', 'yS']);
    await game('domino', {'line': ['1-6', '6-6', '6-3', '3-0'], 'counts': [5, 6], 'stock': 13}, ['1-2', '3-3', '4-5', '0-0', '2-2']);
    if (paths.contains('/admin')) await db.doc('users/me').update({'role': 'admin'});
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
    for (final p in paths) {
      if (p == 'gift') {
        await t.tap(find.byTooltip(lang == 'ur' ? 'تحفہ' : 'Gift'));
        await settle(t);
        await t.tap(find.text('Crown'));
      } else if (p == 'gift-anim') {
        await t.tap(find.textContaining('Send ·'));
        await t.pump(const Duration(milliseconds: 100));
        Navigator.of(t.element(find.text('Crown'))).pop();
      } else if (p != '/' && p != '/login') {
        box.read(routerProvider).push(p).ignore();
      }
      await settle(t);
      await expectLater(find.byType(MehfilApp), matchesGoldenFile('../../docs/screenshots/$lang-${p == '/' ? 'home' : p.replaceAll('/', '_').replaceFirst('_', '')}.png'));
    }
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 5));
  });

  shots('en', ['/login'], signedIn: false);
  shots('en', ['/', '/room/r10000001', 'gift', 'gift-anim']);
  shots('en', ['/wallet', '/rewards', '/family/f1', '/rankings', '/user/sana', '/game/ludo', '/game/cards', '/game/domino', '/admin']);
  shots('ur', ['/', '/room/r10000003', '/chat/ayesha', '/games', '/settings']);
}
