// Pictures of the VIP, store and room pages on the sample server, with the artwork of server/artwork.
// Run: OUT=/some/folder [FILM=1] [LANG_=ur] flutter test tool/vip_video_test.dart
// One picture of each page; with FILM=1 also numbered ones, 20 for each second, of the moving pages.
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mehfil_live_party/app.dart';
import 'package:mehfil_live_party/core/providers.dart';
import 'package:mehfil_live_party/features/membership/look.dart';
import 'package:mehfil_live_party/preview/sample/sample.dart';
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  final env = Platform.environment, out = env['OUT'], film = env['FILM'] == '1';
  testWidgets('record', timeout: const Timeout(Duration(minutes: 30)), (t) async {
    await t.runAsync(() async {
      for (final f in jsonDecode(await rootBundle.loadString('FontManifest.json')) as List) {
        final l = FontLoader(((f as Map)['family'] as String).replaceFirst('packages/cupertino_icons/', ''));
        for (final a in f['fonts'] as List) {
          l.addFont(rootBundle.load((a as Map)['asset'] as String));
        }
        await l.load();
      }
    });
    t.view.physicalSize = const Size(780, 1688);
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);
    // ignore: invalid_use_of_visible_for_testing_member
    SharedPreferences.setMockInitialValues({'lang': env['LANG_'] ?? 'en'});
    final prefs = await SharedPreferences.getInstance(), sample = Sample(lively: false), files = <String, Uint8List>{};
    Uint8List art(String url) => files[url] ??= File('../server/artwork/${url.split('/').last}.webp').readAsBytesSync();
    final box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...sample.overrides(signedIn: true, art: (url, scale) => MemoryImage(art(url), scale: scale)),
    ]);
    addTearDown(box.dispose);
    final key = GlobalKey();
    await t.pumpWidget(RepaintBoundary(key: key, child: UncontrolledProviderScope(container: box, child: const MehfilApp())));
    var n = 0, talking = false;
    Future<void> save(String name, double ratio) => t.runAsync(() async {
      final im = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: ratio), data = await im.toByteData(format: ui.ImageByteFormat.png);
      await File('$out/$name.png').writeAsBytes(data!.buffer.asUint8List());
    });
    Future<void> frames(int count, {bool keep = true}) async {
      for (var i = 0; i < count; i++) {
        if (talking) box.read(voiceProvider).speaking.value = {for (final p in sample.people.all.values) p['publicId'] as int};
        await t.runAsync(() => Future<void>.delayed(Duration(milliseconds: keep ? 14 : 30)));
        await t.pump(const Duration(milliseconds: 50));
        if (keep && film) await save('film_${(n++).toString().padLeft(4, '0')}', 1.4);
      }
    }

    Future<void> shot(String name) async {
      await frames(16, keep: false);
      await save(name, 1.4);
    }

    Future<void> page(String path, String name) async {
      unawaited(box.read(routerProvider).push(path));
      await shot(name);
    }

    void back() => box.read(routerProvider).pop();

    await frames(10, keep: false);
    await page('/store', 'store_frames');
    await frames(50);
    for (final (tab, name) in [('entrances', 'store_entries'), ('bubbles', 'store_bubbles'), ('banners', 'store_banners'), ('name_tags', 'store_tags'), ('mic_waves', 'store_waves'), ('backgrounds', 'store_backgrounds')]) {
      final chip = find.descendant(of: find.byType(ChoiceChip), matching: find.byIcon(decorIcon(tab)));
      await t.scrollUntilVisible(chip, 120, scrollable: find.byType(Scrollable).first);
      await t.tap(chip);
      await shot(name);
      await t.tap(find.byType(DecorArt).evaluate().isEmpty ? find.byType(ProfileBanner).first : find.byType(DecorArt).first);
      await shot('${name}_buy');
      if (tab == 'bubbles') await frames(30);
      await t.tapAt(const Offset(190, 20));
      await frames(8, keep: false);
    }
    back();
    await page('/vip', 'vip');
    await t.drag(find.byType(ListView).first, const Offset(0, -560));
    await shot('vip_cards');
    await frames(40);
    await t.drag(find.byType(ListView).first, const Offset(0, 700));
    await frames(4, keep: false);
    await t.tap(find.text('SVIP').first);
    await frames(6, keep: false);
    await t.drag(find.byType(ListView).first, const Offset(0, -4100));
    await shot('svip_cards');
    await frames(50);
    back();
    sample.people.all['ayesha']!['level'] = 33;
    await page('/room/r3', 'room');
    talking = true;
    await shot('room_speaking');
    await frames(50);
    final dragon = {...sample.people.all['areeba']!, 'svip': 8, 'frameUrl': '/v1/artwork/own_frame_svip_8'};
    sample.tell({'type': 'joined', 'person': dragon, 'entrance': {'id': 'e', 'name': 'x', 'assetUrl': '/v1/artwork/own_entrance_svip_8', 'animated': true, 'animationMs': 3744}}, room: 'r3');
    await frames(36);
    await save('room_entry', 1.4);
    await frames(50);
    sample.tell({'type': 'entry_banner', 'person': dragon, 'room': {'id': 'r1', 'publicId': 500001, 'title': 'Shaam-e-Ghazal'}}, room: 'r3');
    await frames(20);
    await save('room_banner', 1.4);
    await frames(20);
    talking = false;
    back();
    await page('/user/ayesha', 'profile');
    await frames(20);
    back();
    await page('/rankings', 'ranking');
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 40));
  }, skip: out == null);
}
