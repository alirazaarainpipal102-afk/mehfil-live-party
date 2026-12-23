import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mehfil_live_party/core/models.dart';
import 'package:mehfil_live_party/core/services.dart';
import 'package:mehfil_live_party/features/auth/login.dart';
import 'package:mehfil_live_party/features/games/boards.dart';
import 'package:mehfil_live_party/features/home/rankings.dart';
import 'package:mehfil_live_party/features/social/chat.dart';

void main() {
  test('Pakistani phone formats become E.164', () {
    for (final p in ['0300 1234567', '923001234567', '+92-300-1234567', '00923001234567']) {
      expect(normalizePhone(p), '+923001234567', reason: p);
    }
    for (final p in ['12345', 'abc', '0300123456', '']) {
      expect(normalizePhone(p), isNull, reason: p);
    }
  });

  test('board keys follow Pakistan time and Monday weeks', () {
    // 20:00 UTC on Sunday is already Monday in Karachi.
    final p = boardPeriods(DateTime.utc(2026, 1, 4, 20));
    expect((p.day, p.week), ('2026-01-05', 'w2026-01-05'));
    expect(boardPeriods(DateTime.utc(2026, 1, 4, 12)).week, 'w2025-12-29');
  });

  test('models survive missing and malformed fields', () {
    const d = Doc('x', {'title': 5, 'onlineCount': 'many', 'coHosts': null, 'music': 'no'});
    final r = Room(d);
    expect([r.title, r.online, r.manages('a'), r.music, r.level], ['', 0, false, null, 1]);
    expect(seatsOf(const Doc('r', {'seats': {'10': <String, dynamic>{}, '2': <String, dynamic>{}}})).map((s) => s.index), [2, 10]);
    expect(User(const Doc('u', {'level': 3, 'exp': 650})).levelProgress, .5);
  });

  test('conversation id is the same for both people', () => expect(conversationId('b', 'a'), conversationId('a', 'b')));
  test('request ids are unique and server-valid', () {
    final ids = {for (var i = 0; i < 500; i++) newRequestId()};
    expect(ids.length, 500);
    expect(ids.every(RegExp(r'^[a-f0-9]{32}$').hasMatch), isTrue);
  });

  test('ludo track is a closed loop of 52 unique squares and home columns reach the centre', () {
    expect(ludoPath.toSet().length, 52);
    for (var i = 0; i < 52; i++) {
      final (x1, y1) = ludoPath[i];
      final (x2, y2) = ludoPath[(i + 1) % 52];
      expect((x1 - x2).abs() <= 1 && (y1 - y2).abs() <= 1, isTrue, reason: 'step $i');
    }
    for (var c = 0; c < 4; c++) {
      expect((ludoSpot(c, 50, 0) - ludoSpot(c, 51, 0)).distance, 1, reason: 'colour $c enters its column');
      expect((ludoSpot(c, 56, 0).dx - 7).abs() + (ludoSpot(c, 56, 0).dy - 7).abs(), 1);
    }
  });

  test('English and Urdu have the same strings and placeholders', () {
    Map<String, dynamic> arb(String l) => jsonDecode(File('lib/l10n/app_$l.arb').readAsStringSync()) as Map<String, dynamic>;
    final en = arb('en')..removeWhere((k, _) => k.startsWith('@')), ur = arb('ur')..removeWhere((k, _) => k.startsWith('@'));
    expect(ur.keys.toSet(), en.keys.toSet());
    final slot = RegExp(r'\{\w+\}');
    for (final k in en.keys) {
      expect(slot.allMatches(ur[k] as String).map((m) => m[0]).toSet(), slot.allMatches(en[k] as String).map((m) => m[0]).toSet(), reason: k);
    }
  });

  test('no server secret names appear in client code', () {
    final banned = RegExp(r'AGORA_APP_CERTIFICATE|INTEGRITY_SALT|BEGIN PRIVATE KEY|service_account');
    for (final f in Directory('lib').listSync(recursive: true).whereType<File>()) {
      expect(banned.hasMatch(f.readAsStringSync()), isFalse, reason: f.path);
    }
  });
}
