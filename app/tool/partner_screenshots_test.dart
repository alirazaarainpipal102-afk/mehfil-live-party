// Renders the host and agency pages to docs/screenshots with sample data. Run: flutter test tool/partner_screenshots_test.dart --update-goldens
import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/preview/sample/sample.dart';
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
  for (final lang in ['en', 'ur']) {
    testWidgets(lang, (t) async {
      Future<void> settle() async {
        for (var i = 0; i < 8; i++) {
          await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 25)));
          await t.pump(const Duration(milliseconds: 200));
        }
      }

      t.view.physicalSize = const Size(780, 3700);
      t.view.devicePixelRatio = 2;
      addTearDown(t.view.reset);
      // ignore: invalid_use_of_visible_for_testing_member
      SharedPreferences.setMockInitialValues({'lang': lang});
      final box = ProviderContainer(overrides: [prefsProvider.overrideWithValue(await SharedPreferences.getInstance()), ...Sample(lively: false).overrides(signedIn: true)]);
      await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
      await settle();
      for (final (name, path) in [('host', '/host'), ('agency', '/host?tab=agency')]) {
        unawaited(box.read(routerProvider).push(path));
        await settle();
        await expectLater(find.byType(MehfilApp), matchesGoldenFile('../../docs/screenshots/partner-$lang-$name.png'));
        box.read(routerProvider).go('/');
        await settle();
      }
      await t.pumpWidget(const SizedBox());
      box.dispose();
      await t.pump(const Duration(seconds: 40));
    });
  }
}
