// Records the moving VIP pages as pictures for a video. Run: OUT=/some/folder flutter test tool/vip_video_test.dart
import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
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
import 'package:shared_preferences/shared_preferences.dart';

import '../test/api_test.dart' show MemoryStore, session;
import '../test/live_room_test.dart' show FakeLink, FakeVoice, ali, person, sana, zara;
import '../test/membership_test.dart' show MemberServer;

void main() {
  final out = Platform.environment['OUT'];
  testWidgets('record', (t) async {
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
    SharedPreferences.setMockInitialValues({'lang': 'en'});
    final prefs = await SharedPreferences.getInstance(), link = FakeLink();
    Map<String, Object?> dressed(Map<String, Object?> p, String track, int n) => {...p, track: n, 'goldName': true, 'frameUrl': 'own_frame_${track}_$n'};
    final s = MemberServer(owner: sana, count: 8)
      ..moving = true
      ..taken.addAll({1: dressed(sana, 'svip', 10), 2: dressed(ali, 'svip', 7), 3: dressed(zara, 'svip', 4), 4: dressed(person('u4', 'Bilal Khan'), 'vip', 9), 5: dressed(person('u5', 'Hamza'), 'vip', 6), 6: dressed(person('u6', 'Zoya'), 'vip', 3)});
    final files = <String, Uint8List>{};
    final box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...apiOverrides(Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle)), 'device-1', googleToken: () async => null, voice: FakeVoice()),
      liveOpenProvider.overrideWithValue((_) async => link), artLoader.overrideWithValue((file, _) => Image.memory(files[file] ??= File('../server/artwork/$file.webp').readAsBytesSync(), fit: BoxFit.contain, gaplessPlayback: true)),
    ]);
    addTearDown(box.dispose);
    final key = GlobalKey();
    await t.pumpWidget(RepaintBoundary(key: key, child: UncontrolledProviderScope(container: box, child: const MehfilApp())));
    var n = 0;
    Future<void> frames(int count, {bool keep = true}) async {
      for (var i = 0; i < count; i++) {
        await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 12)));
        await t.pump(const Duration(milliseconds: 50));
        if (!keep) continue;
        await t.runAsync(() async {
          final im = await (key.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 1.4), data = await im.toByteData(format: ui.ImageByteFormat.png);
          await File('$out/${(n++).toString().padLeft(4, '0')}.png').writeAsBytes(data!.buffer.asUint8List());
        });
      }
    }

    await frames(10, keep: false);
    unawaited(box.read(routerProvider).push('/vip'));
    await frames(15, keep: false);
    await frames(60);
    await t.tap(find.text('SVIP'));
    await frames(8, keep: false);
    await frames(70);
    box.read(routerProvider).pop();
    unawaited(box.read(routerProvider).push('/room/r1'));
    await frames(12, keep: false);
    link.push({'type': 'room', 'room': s.room});
    await frames(12, keep: false);
    await frames(40);
    link.push({'type': 'joined', 'person': dressed(person('u9', 'Ayesha'), 'svip', 8), 'entrance': {'id': 'e', 'name': 'x', 'assetUrl': 'own_entrance_svip_8', 'animated': true, 'animationMs': 2520}});
    await frames(65);
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  }, skip: out == null);
}
