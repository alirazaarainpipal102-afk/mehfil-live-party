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
import 'package:mehfil_live_party/core/voice.dart';
import 'package:mehfil_live_party/features/home/home.dart' show CreateRoomButton;
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:mehfil_live_party/features/live/live_room_screen.dart';
import 'package:mehfil_live_party/features/live/live_seats.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;

class FakeLink implements LiveLink {
  final _in = StreamController<String>();
  final sent = <String>[];
  bool closed = false;
  void push(Json e) => _in.add(jsonEncode(e));
  Future<void> drop() => _in.close();
  @override
  Stream<String> get messages => _in.stream;
  @override
  void send(String text) => sent.add(text);
  @override
  Future<void> close() async => closed = true;
}

class FakeVoice extends Voice {
  bool allowed = true, inside = false;
  bool? speaker, muted;
  @override
  Future<bool> askMicrophone() async => allowed;
  @override
  Future<void> sync({required bool speaker}) async {
    await tokenSource!();
    inside = true;
    this.speaker = speaker;
  }
  @override
  Future<void> setMuted(bool m) async => muted = m;
  @override
  Future<void> playTrack(String? url) async {}
  @override
  Future<void> leave() async => inside = false;
}

Json person(String id, String name) => {'id': id, 'publicId': 10000000 + id.codeUnitAt(1), 'name': name, 'photoUrl': '', 'level': 2};
final sana = person('u1', 'Sana'), ali = person('u2', 'Ali Host'), zara = person('u3', 'Zara');

class RoomServer {
  RoomServer({this.owner, this.count = 8, this.rule = 'open'});
  Json? owner;
  int count;
  String rule;
  bool voice = true, hasRoom = true;
  http.Response? joinAnswer;
  final calls = <String>[];
  final taken = <int, Json>{};
  int roomCoins = 0;
  final coinsOf = <int, int>{};
  final requests = <Json>[];
  Json get room => {
    'id': 'r1', 'publicId': 500001, 'title': 'شام کی محفل', 'category': 'poetry', 'visibility': 'public', 'coverUrl': '', 'backgroundUrl': '', 'announcement': 'Khush aamdeed', 'seatCount': count, 'seatPermission': rule, 'giftCoins': roomCoins,
    'status': 'live', 'owner': owner ?? ali, 'online': 2, 'moderators': <String>[], 'micRequests': requests,
    'seats': [for (var i = 1; i <= count; i++) {'position': i, 'locked': i == 4, 'muted': false, 'mutedByModerator': false, 'giftCoins': coinsOf[i] ?? 0, 'user': taken[i]}],
  };
  Future<http.Response> handle(http.Request r) async {
    final call = '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}';
    calls.add('$call${r.body.isEmpty ? '' : ' ${r.body}'}');
    return switch (call) {
      'GET /me' => json({'id': 'u1', 'publicId': 10000049, 'username': 'sana', 'verified': false, 'displayName': 'Sana', 'bio': '', 'photoUrl': '', 'level': 1, 'experience': 0}),
      'GET /me/wallet' => json({'purchasedCoins': 0, 'eligibleEarnings': 0}),
      'GET /rooms' || 'GET /rooms/mine' => json([if (hasRoom) {...room, if (r.url.path.endsWith('mine')) 'myRole': 'owner'}]),
      'POST /rooms' => json({'id': 'r1', 'publicId': 500001}, 201),
      'GET /rooms/layouts' => json([9, 13, 17, 25]),
      'GET /rooms/r1/people' => json([{'person': owner ?? ali, 'role': 'owner', 'chatMuted': false}, {'person': zara, 'role': 'member', 'chatMuted': false}]),
      'GET /rooms/r1/banned' => json([{'person': zara, 'until': '2126-01-01T00:00:00Z'}]),
      'POST /rooms/r1/join' => joinAnswer ?? json(room),
      'POST /rooms/r1/voice' => voice ? json({'appId': 'a', 'token': 't', 'channel': 'r1', 'uid': 1, 'speaker': false}) : error(503, 'not_configured'),
      'POST /rooms/r1/messages' => json({'id': 9, 'kind': 'text', 'body': (jsonDecode(r.body) as Map)['body'], 'createdAt': '2026-12-30T05:00:00Z', 'sender': sana}, 201),
      _ => http.Response('', 204),
    };
  }
}

void main() {
  late ProviderContainer box;
  late FakeVoice voice;
  late List<FakeLink> links;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> start(WidgetTester t, RoomServer s, {String lang = 'en', String? open = '/room/r1'}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    final prefs = await SharedPreferences.getInstance();
    voice = FakeVoice();
    links = [];
    final api = Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle));
    final base = apiOverrides(api, 'device-1', googleToken: () async => null, voice: voice);
    box = ProviderContainer(retry: (_, _) => null, overrides: [prefsProvider.overrideWithValue(prefs), ...base, liveOpenProvider.overrideWithValue((_) async { links.add(FakeLink()); return links.last; })]);
    addTearDown(box.dispose);
    await t.pumpWidget(UncontrolledProviderScope(container: box, child: const MehfilApp()));
    await settle(t);
    if (open == null) return;
    unawaited(box.read(routerProvider).push(open));
    await settle(t);
  }

  Future<void> close(WidgetTester t) async {
    await t.pumpWidget(const SizedBox());
    await t.pump(const Duration(seconds: 1));
  }

  test('the live address keeps the server path and security', () {
    expect('${liveUri('https://example.com/api')}', 'wss://example.com/api/v1/live');
    expect('${liveUri('http://10.0.2.2:4000')}', 'ws://10.0.2.2:4000/v1/live');
  });

  testWidgets('a guest sees the room live, chats, speaks and is removed', (t) async {
    final s = RoomServer();
    await start(t, s);
    expect(jsonDecode(links.single.sent.single), {'token': 'good', 'roomId': 'r1'});
    links.single
      ..push({'type': 'room', 'room': s.room})
      ..push({'type': 'messages', 'messages': [{'id': 1, 'body': 'salam', 'sender': ali}]})
      ..push({'type': 'joined', 'person': zara});
    await settle(t);
    expect(find.text('salam'), findsOneWidget);
    expect(find.text('Zara joined'), findsOneWidget);
    expect(voice.speaker, false);

    await t.tap(find.text('Say salam…'));
    await settle(t);
    await t.enterText(find.byType(TextField), 'wah wah');
    await t.testTextInput.receiveAction(TextInputAction.send);
    await settle(t);
    // The same message also comes back over the live connection.
    links.single.push({'type': 'message', 'message': {'id': 9, 'body': 'wah wah', 'sender': sana}});
    Navigator.of(t.element(find.byType(TextField))).pop();
    await settle(t);
    expect(find.text('wah wah'), findsOneWidget);
    links.single.push({'type': 'message_deleted', 'id': 1});

    await t.tap(find.byType(LiveSeat).at(1));
    await settle(t);
    expect(s.calls, contains('POST /rooms/r1/seats {"action":"take","position":2}'));
    s.taken[2] = sana;
    links.single.push({'type': 'room', 'room': s.room});
    await settle(t);
    expect(find.text('salam'), findsNothing);
    expect((voice.speaker, voice.muted), (true, false));
    await t.tap(find.byTooltip('Mute'));
    await settle(t);
    expect(voice.muted, true);

    links.single.push({'type': 'left', 'reason': 'kicked'});
    await settle(t);
    expect(find.text('A moderator removed you from this room.'), findsOneWidget);
    expect((voice.inside, links.single.closed), (false, true));
    expect(s.calls.where((c) => c.endsWith('/leave')), isEmpty);
    await t.tap(find.text('Go back'));
    await settle(t);
    expect(find.byType(LiveRoomScreen), findsNothing);
    await close(t);
  });

  testWidgets('a lost connection comes back by itself, and leaving tells the server', (t) async {
    final s = RoomServer();
    await start(t, s);
    links.single.push({'type': 'room', 'room': s.room});
    await settle(t);
    expect(find.textContaining('Reconnecting'), findsNothing);
    unawaited(links.single.drop());
    await t.pump(const Duration(milliseconds: 100));
    expect(find.textContaining('Reconnecting'), findsOneWidget);
    await settle(t);
    expect(links.length, 2);
    links.last.push({'type': 'room', 'room': s.room});
    await settle(t);
    expect(find.textContaining('Reconnecting'), findsNothing);
    await t.tap(find.byTooltip('Leave'));
    await settle(t);
    await t.tap(find.text('Leave'));
    await settle(t);
    expect(s.calls, contains('POST /rooms/r1/leave'));
    await t.pump(const Duration(seconds: 30));
    expect(links.length, 2);
    await close(t);
  });

  testWidgets('a refused entry is explained', (t) async {
    await start(t, RoomServer()..joinAnswer = error(403, 'wrong_room_password'), lang: 'ur');
    expect(find.text('کمرے کا پاس ورڈ غلط ہے۔'), findsOneWidget);
    expect(links, isEmpty);
    await close(t);
  });

  testWidgets('without a voice service the room works and says so', (t) async {
    final s = RoomServer()..voice = false;
    await start(t, s);
    links.single.push({'type': 'room', 'room': s.room});
    await settle(t);
    expect(find.textContaining('Voice is not set up'), findsOneWidget);
    await close(t);
  });

  testWidgets('without the microphone permission nothing is asked of the server', (t) async {
    final s = RoomServer(rule: 'request');
    await start(t, s);
    links.single.push({'type': 'room', 'room': s.room});
    voice.allowed = false;
    await settle(t);
    await t.tap(find.byTooltip('Ask for the mic'));
    await settle(t);
    expect(find.textContaining('Allow the microphone'), findsOneWidget);
    expect(s.calls.where((c) => c.contains('/seats')), isEmpty);
    voice.allowed = true;
    s.requests.add({'kind': 'invite', 'user': sana});
    links.single.push({'type': 'room', 'room': s.room});
    await settle(t);
    await t.tap(find.text('Take the mic'));
    await settle(t);
    expect(s.calls, contains(contains('accept_invite')));
    await close(t);
  });

  for (final lang in ['en', 'ur']) {
    testWidgets('owner screens fit a small phone: $lang', (t) async {
      final s = RoomServer(owner: sana, count: 32, rule: 'request')..requests.add({'kind': 'request', 'user': zara});
      await start(t, s, lang: lang, open: null);
      expect(t.takeException(), isNull, reason: 'home');
      await t.tap(find.byType(CreateRoomButton));
      await settle(t);
      await t.tap(find.byType(FilledButton).last);
      await settle(t);
      expect(find.byType(LiveRoomScreen), findsOneWidget);
      expect(s.calls, contains('POST /rooms/r1/seats {"action":"take","position":1}'), reason: 'the owner sits down');
      s.taken[2] = zara;
      links.single.push({'type': 'room', 'room': s.room});
      await settle(t);
      final nav = Navigator.of(t.element(find.byType(LiveRoomScreen)), rootNavigator: true);
      for (final open in [find.byIcon(Icons.tune), find.byType(ActionChip), find.byIcon(Icons.pan_tool_outlined), find.byType(LiveSeat).at(1), find.byType(LiveSeat).at(2)]) {
        await t.tap(open.first);
        await settle(t);
        expect(t.takeException(), isNull, reason: '$open');
        expect(find.byType(BottomSheet), findsOneWidget, reason: '$open');
        nav.pop();
        await settle(t);
      }
      await close(t);
    });
  }

  testWidgets('a person without a room makes one with the server\'s microphone counts', (t) async {
    final s = RoomServer(owner: sana)..hasRoom = false;
    await start(t, s, open: null);
    await t.tap(find.byType(CreateRoomButton));
    await settle(t);
    await t.enterText(find.byType(TextField), 'Meri mehfil');
    for (final n in ['Host and 8', 'Host and 12', 'Host and 16', 'Host and 24']) {
      expect(find.text(n), findsOneWidget);
    }
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(t);
    await t.ensureVisible(find.text('Host and 24'));
    await settle(t);
    await t.tap(find.text('Host and 24'));
    await t.pump();
    await t.ensureVisible(find.text('Start mehfil'));
    await settle(t);
    await t.tap(find.text('Start mehfil'));
    await settle(t);
    expect(s.calls, contains('POST /rooms {"title":"Meri mehfil","category":"friendship","visibility":"public","seatCount":25,"seatPermission":"open"}'));
    expect(find.byType(LiveRoomScreen), findsOneWidget);
    await close(t);
  });
}
