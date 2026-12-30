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
import 'package:mehfil_live_party/features/games/blind_box.dart';
import 'package:mehfil_live_party/features/games/boards.dart';
import 'package:mehfil_live_party/features/help/inbox.dart';
import 'package:mehfil_live_party/features/help/reports.dart';
import 'package:mehfil_live_party/features/live/live_api.dart';
import 'package:mehfil_live_party/features/people/people_api.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'api_test.dart' show MemoryStore, error, json, session;
import 'events_test.dart' show EventServer;
import 'live_room_test.dart' show FakeLink, FakeVoice, ali, sana, zara;

/// Answers for one table, `g1`. The test changes [tableStatus], [state] and [hand] as the real server would.
class GameServer extends EventServer {
  GameServer({super.owner, super.count, super.rule}) {
    friendship = 'friends';
  }
  final moves = <(String, Json)>[];
  bool closed = false, boxOpen = true, sitting = true, auto = false, emptyBox = false;
  String game = 'trivia', mode = 'mixed', language = 'en', tableStatus = 'waiting', roomId = '';
  int version = 1, left = 20000;
  List<Json> people = [sana, ali];
  Json? state, today;
  List<String>? hand;
  List<(int?, int, int)> results = const [];
  http.Response? refusal;

  static Json trivia({String phase = 'question', Json? mine, List<String> answered = const [], int index = 0}) => {
    'index': index, 'total': 10, 'phase': phase, 'seconds': 15, 'question': 'Which river is the longest in Pakistan?', 'choices': ['Indus', 'Jhelum', 'Chenab', 'Ravi'], 'letters': <String>[], 'scores': [0, 145],
    'answer': phase == 'reveal' ? 'Indus' : null, 'mine': mine, 'answered': answered, 'right': phase == 'reveal' ? ['u1'] : <String>[],
  };
  static Json word({Json? mine, bool urdu = false}) => {
    'index': 2, 'total': 10, 'phase': 'question', 'seconds': 40, 'question': urdu ? 'روشنی دینے والا' : 'You read it', 'choices': <String>[], 'letters': urdu ? ['غ', 'چ', 'ا', 'ر'] : ['o', 'b', 'k', 'o'], 'scores': [100, 145], 'answer': null, 'mine': mine, 'answered': <String>[], 'right': <String>[],
  };
  static Json ludo = {'players': ['u1', 'u2'], 'colors': [0, 2], 'tokens': {'0': [0, 12, -1, 56], '1': [-1, 30, 52, 5]}, 'dice': null, 'turn': 0, 'last': 'u2:4'};
  static Json cards = {'players': ['u1', 'u2', 'u3'], 'turn': 0, 'top': 'r7', 'color': 'r', 'dir': 1, 'drew': false, 'deck': 60, 'counts': [8, 7, 3]};
  static Json domino = {'players': ['u1', 'u2'], 'turn': 0, 'line': ['6-6', '6-3', '3-1'], 'stock': 12, 'counts': [5, 6]};
  static Json truth = {'players': ['u1', 'u2'], 'turn': 0, 'kind': 'dare', 'prompt': 5, 'rounds': 2};

  Json get table => {
    'id': 'g1', 'version': version, 'game': game, 'mode': mode, 'language': language, 'status': tableStatus, 'roomId': roomId.isEmpty ? null : roomId, 'min': game == 'trivia' || game == 'word' ? 1 : 2, 'max': 8, 'startsByItself': auto, 'hostId': tableStatus == 'waiting' ? people.first['id'] : null,
    'remainingMs': tableStatus == 'waiting' || tableStatus == 'playing' ? left : null, 'voided': false, 'sitting': sitting, 'state': state, 'hand': hand,
    'players': [for (final (i, p) in people.indexed) {'person': p, 'seat': i, 'out': false, 'place': results.elementAtOrNull(i)?.$1, 'points': results.elementAtOrNull(i)?.$2, 'score': results.elementAtOrNull(i)?.$3}],
  };
  void set(String g, String m, Json s, {List<String>? cards}) {
    game = g; mode = m; state = s; hand = cards; tableStatus = 'playing'; version++;
  }

  @override
  Future<http.Response> handle(http.Request r) async {
    final call = '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}', body = r.body.isEmpty || !call.contains('/games') ? <String, dynamic>{} : jsonDecode(r.body) as Json;
    if (r.method != 'GET' && (call.contains('/games') || call.contains('/blind-box'))) {
      moves.add((call, body));
      if (refusal case final no?) {
        refusal = null;
        return no;
      }
    }
    http.Response now() { version++; return json(table); }
    const free = {'seconds': 25, 'points': [30, 15, 8, 4], 'dailyCounted': 20};
    List<Json> modes(List<String> m, int min, int max) => [for (final x in m) {'mode': x, 'min': min, 'max': max}];
    return switch (call) {
      'GET /games' => json({'blindBox': boxOpen, 'current': null, 'games': closed ? <Json>[] : [
        {...free, 'game': 'ludo', 'modes': modes(['classic', 'quick'], 2, 4)}, {...free, 'game': 'trivia', 'modes': modes(['mixed', 'easy', 'hard'], 1, 8)}, {...free, 'game': 'word', 'modes': modes(['mixed', 'easy'], 1, 8)}, {...free, 'game': 'mini', 'modes': [...modes(['cards'], 2, 6), ...modes(['domino'], 2, 4), ...modes(['truth'], 2, 12)]},
      ]}),
      'GET /games/tables' => json([{'id': 'g1', 'game': 'ludo', 'mode': 'quick', 'language': 'en', 'max': 4, 'createdAt': '2026-12-30T05:00:00Z', 'players': [ali]}, {'id': 'g2', 'game': 'word', 'mode': 'easy', 'language': 'ur', 'max': 8, 'createdAt': '2026-12-30T05:00:00Z', 'players': [zara, ali]}]),
      'GET /games/history' => json([
        {'id': 'g1', 'game': 'ludo', 'mode': 'classic', 'finishedAt': '2026-12-29T15:00:00Z', 'place': 1, 'points': 30, 'score': 228, 'voided': false, 'players': 4}, {'id': 'g8', 'game': 'word', 'mode': 'easy', 'finishedAt': '2026-12-28T15:00:00Z', 'place': 1, 'points': 0, 'score': 820, 'voided': false, 'players': 1},
        {'id': 'g9', 'game': 'mini', 'mode': 'cards', 'finishedAt': '2026-12-27T15:00:00Z', 'place': 3, 'points': 8, 'score': 40, 'voided': true, 'players': 3},
      ]),
      'POST /games/tables' || 'POST /games/quick' => () { game = body['game'] as String; mode = body['mode'] as String; language = body['language'] as String; roomId = body['roomId'] as String? ?? ''; tableStatus = 'waiting'; results = const []; auto = call.endsWith('quick'); return now(); }(),
      'GET /games/tables/g1' => json(table),
      'POST /games/tables/g1/join' => () { sitting = true; return now(); }(),
      'POST /games/tables/g1/start' => () { tableStatus = 'playing'; state = trivia(); return now(); }(),
      'POST /games/tables/g1/move' => now(),
      'POST /games/tables/g1/leave' || 'POST /games/tables/g1/invite' => http.Response('', 204),
      'GET /blind-box' => json({'open': boxOpen, 'total': 1000, 'nextAt': '2026-12-30T19:00:00Z', 'today': today, 'rewards': [if (boxOpen) ...[
        {'id': 'b1', 'name': 'Moon Frame', 'weight': 2, 'days': 30, 'kind': 'frames', 'itemId': 'x', 'itemName': 'Moon Frame', 'assetUrl': ''}, {'id': 'b2', 'name': 'Lucky Badge', 'weight': 248, 'days': 3, 'kind': 'badges', 'itemId': 'y', 'itemName': 'Lucky Badge', 'assetUrl': ''}, {'id': 'b3', 'name': 'کل پھر کوشش کریں', 'weight': 750, 'days': null, 'kind': null, 'itemId': null, 'itemName': '', 'assetUrl': ''},
      ]]}),
      'POST /blind-box/open' => () { today = {'id': 'b2', 'name': 'Lucky Badge', 'weight': 248, 'days': 3, 'kind': 'badges', 'itemId': 'y', 'itemName': 'Lucky Badge', 'assetUrl': '', 'already': false}; return json(today); }(),
      'GET /events/e5' => json({...event('e5', 'Trivia Cup', 'running', board: 'players', kind: 'game'), 'rules': {'categories': <String>[], 'games': ['trivia', 'word'], 'minAccountDays': 0, 'minScore': 60}, 'categories': <Json>[],
        'rewards': [{'from': 1, 'to': 1, 'kind': 'badges', 'itemId': 'y', 'days': null, 'name': 'Quiz King', 'assetUrl': ''}], 'items': items('players'), 'mine': mine('players')}),
      _ => await super.handle(r),
    };
  }
}

void main() {
  late ProviderContainer box;
  late FakeLink mail, room;
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 12; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
  }

  Future<void> start(WidgetTester t, GameServer s, {String lang = 'en', String? open}) async {
    t.view.physicalSize = const Size(340, 640);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    SharedPreferences.setMockInitialValues({'lang': lang});
    mail = FakeLink();
    room = FakeLink();
    final prefs = await SharedPreferences.getInstance(), api = Api('https://x/api', MemoryStore(session('good')), client: MockClient(s.handle));
    box = ProviderContainer(retry: (_, _) => null, overrides: [
      prefsProvider.overrideWithValue(prefs), ...apiOverrides(api, 'device-1', googleToken: () async => null, voice: FakeVoice()), liveOpenProvider.overrideWithValue((_) async => room), mailOpenProvider.overrideWithValue((_) async => mail),
    ]);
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

  Future<void> tap(WidgetTester t, Finder f) async {
    await t.ensureVisible(f.first);
    await settle(t);
    await t.tap(f.first);
    await settle(t);
  }

  /// A change that another player caused.
  Future<void> live(WidgetTester t, GameServer s) async {
    mail.push({'type': 'game', 'table': s.table});
    await settle(t);
  }

  String at() => box.read(routerProvider).state.uri.toString();

  test('chances are never rounded to nothing, and an invitation opens the table', () {
    String plain(int w, int t) => chance(w, t).replaceAll(RegExp('[\u2066\u2069]'), '');
    expect([plain(2, 1000), plain(1, 3), plain(750, 1000), plain(1, 1000000), plain(5, 5)], ['0.2%', '33.33%', '75%', '<0.001%', '100%']);
    expect(plain(1, 10), '10%');
    expect(inboxTarget(const Doc('1', {'kind': 'game_invite', 'data': {'gameId': 'g1'}})), '/game/g1');
    expect(reportBody(const ReportedPlayer('u2', gameId: 'g1'), 'cheating', '', const []), {'kind': 'cheating', 'userId': 'u2', 'gameId': 'g1', 'details': 'Reason: cheating'});
    expect(reportBody(const ReportedPlayer('u2', gameId: 'g1'), 'abuse', '', const [])['kind'], 'harassment');
  });

  testWidgets('from the home page to a trivia game: play now, answer, the result, playing again', (t) async {
    final s = GameServer();
    await start(t, s);
    await tap(t, find.text('Games'));
    expect(at(), '/games');
    expect(find.text('Rang Cards'), findsOneWidget);
    await tap(t, find.text('Trivia'));
    await tap(t, find.text('Easy'));
    await tap(t, find.text('Play now'));
    expect([s.moves.last.$1, s.moves.last.$2], ['POST /games/quick', {'game': 'trivia', 'mode': 'easy', 'language': 'en'}]);
    expect(at(), '/game/g1');
    expect(find.text('The game starts by itself soon.'), findsOneWidget);
    s.set('trivia', 'easy', GameServer.trivia());
    await live(t, s);
    expect(find.text('Which river is the longest in Pakistan?'), findsOneWidget);
    // My answer is locked, and nobody is told yet whether it was right.
    s.state = GameServer.trivia(mine: {'answer': 'Indus', 'done': true, 'triesLeft': 9, 'right': null, 'points': null}, answered: ['u1']);
    await tap(t, find.text('Indus'));
    expect([s.moves.last.$1, s.moves.last.$2], ['POST /games/tables/g1/move', {'t': 'answer', 'index': 0, 'answer': 'Indus'}]);
    expect(find.text('Waiting for the others…'), findsOneWidget);
    final before = s.moves.length;
    await tap(t, find.text('Ravi'));
    expect(s.moves.length, before, reason: 'only one answer');
    // An older view that arrives late changes nothing.
    final old = {...s.table, 'version': 1, 'status': 'waiting'};
    s.state = GameServer.trivia(phase: 'reveal', mine: {'answer': 'Indus', 'done': true, 'triesLeft': 9, 'right': true, 'points': 145}, answered: ['u1', 'u2']);
    s.version++;
    await live(t, s);
    mail.push({'type': 'game', 'table': old});
    await settle(t);
    expect(find.text('Right! +145'), findsOneWidget);
    s..tableStatus = 'finished'..version += 1..results = const [(1, 30, 900), (2, 15, 400)];
    await live(t, s);
    expect(find.text('You win!'), findsOneWidget);
    expect(find.textContaining('+30'), findsOneWidget);
    expect(find.text('Score: 400'), findsOneWidget);
    await tap(t, find.text('Play again'));
    expect(s.moves.last.$1, 'POST /games/quick');
    await close(t);
  });

  testWidgets('a word from its letters: Urdu, a wrong try, taking a letter back', (t) async {
    final s = GameServer()..language = 'ur';
    s.set('word', 'easy', GameServer.word(urdu: true));
    await start(t, s, lang: 'ur', open: '/game/g1');
    await tap(t, find.text('غ'));
    await tap(t, find.bySemanticsLabel(RegExp('آخری حرف واپس لیں')));
    s.state = GameServer.word(urdu: true, mine: {'answer': 'رغاچ', 'done': false, 'triesLeft': 9, 'right': false, 'points': null});
    for (final l in ['ر', 'غ', 'ا', 'چ']) {
      await tap(t, find.text(l));
    }
    expect(s.moves.last.$2, {'t': 'answer', 'index': 2, 'answer': 'رغاچ'});
    expect(find.text('یہ لفظ نہیں ہے۔ باقی کوششیں: 9'), findsOneWidget);
    s.state = GameServer.word(urdu: true, mine: {'answer': 'چراغ', 'done': true, 'triesLeft': 8, 'right': true, 'points': null});
    for (final l in ['چ', 'ر', 'ا', 'غ']) {
      await tap(t, find.text(l));
    }
    expect(s.moves.last.$2['answer'], 'چراغ');
    expect(find.text('چراغ'), findsOneWidget);
    expect(s.moves.length, 2);
    await close(t);
  });

  testWidgets('my turn in Ludo, Rang Cards and Domino; a refused move loads the table again', (t) async {
    final s = GameServer();
    s.set('ludo', 'classic', GameServer.ludo);
    await start(t, s, open: '/game/g1');
    expect(find.text('Your turn'), findsOneWidget);
    s.state = {...GameServer.ludo, 'turn': 1};
    await tap(t, find.text('Roll'));
    expect(s.moves.last.$2, {'t': 'roll'});
    expect(find.text('Ali Host’s turn'), findsOneWidget);
    s.set('mini', 'cards', GameServer.cards, cards: ['b3', 'r2', 'wW']);
    await live(t, s);
    await tap(t, find.byWidgetPredicate((w) => w is RangCard && w.code == 'b3'));
    expect(s.moves.last.$2, {'t': 'roll'}, reason: 'a blue 3 does not fit');
    s.refusal = error(400, 'illegal_move');
    await tap(t, find.byWidgetPredicate((w) => w is RangCard && w.code == 'r2'));
    expect(s.moves.last.$2, {'t': 'play', 'i': 1});
    expect(find.byType(SnackBar), findsOneWidget);
    await t.pump(const Duration(seconds: 5));
    await settle(t);
    s.set('mini', 'domino', GameServer.domino, cards: ['5-4', '2-1']);
    await live(t, s);
    final tile = find.descendant(of: find.byType(DominoTable), matching: find.byWidgetPredicate((w) => w is CustomPaint && w.size == const Size(36, 70)));
    await tap(t, tile.at(1));
    expect(s.moves.last.$2, {'t': 'play', 'i': 1, 'end': 'r'});
    await close(t);
  });

  testWidgets('a table: joining, inviting a friend, the host starts, leaving, reporting a cheater', (t) async {
    final s = GameServer()..people = [ali, zara]..sitting = false;
    await start(t, s, open: '/games');
    await t.scrollUntilVisible(find.text('Ludo · Quick'), 120, scrollable: find.byType(Scrollable).first);
    await tap(t, find.text('Ludo · Quick'));
    expect(at(), '/game/g1');
    s.people = [ali, sana];
    await tap(t, find.text('Join'));
    expect(find.text('The player who opened the table starts the game.'), findsOneWidget);
    await tap(t, find.text('Invite friends'));
    await tap(t, find.text('Invite'));
    expect([s.moves.last.$1, s.moves.last.$2], ['POST /games/tables/g1/invite', {'userId': 'u2'}]);
    expect(find.byIcon(Icons.check_circle), findsOneWidget);
    box.read(routerProvider).pop();
    await settle(t);
    s.people = [sana, ali];
    s.version++;
    await live(t, s);
    await tap(t, find.text('Start game'));
    expect(s.moves.last.$1, 'POST /games/tables/g1/start');
    await tap(t, find.text('Ali Host'));
    await tap(t, find.text('Report'));
    await tap(t, find.text('Cheating'));
    await tap(t, find.text('Send'));
    expect(s.calls.where((c) => c.contains('/reports')), isNotEmpty);
    await t.pump(const Duration(seconds: 5));
    await settle(t);
    // Leaving asks first while the game runs.
    await t.tap(find.byType(BackButton));
    await settle(t);
    expect(find.text('Leave the game?'), findsOneWidget);
    await tap(t, find.text('Cancel'));
    expect(at(), '/game/g1');
    await t.tap(find.byType(BackButton));
    await settle(t);
    await tap(t, find.text('Leave'));
    expect(s.moves.last.$1, 'POST /games/tables/g1/leave');
    expect(at(), '/games');
    await close(t);
  });

  testWidgets('without the live connection the table is asked for again when time is over', (t) async {
    final s = GameServer()..left = 2000;
    s.set('trivia', 'mixed', GameServer.trivia());
    await start(t, s, open: '/game/g1');
    s..tableStatus = 'cancelled'..version += 1;
    await t.pump(const Duration(seconds: 6));
    await settle(t);
    expect(find.text('This table was closed.'), findsOneWidget);
    await tap(t, find.text('Go back'));
    expect(at(), '/');
    await close(t);
  });

  testWidgets('in a room: the button, the line about a new table, and a table for this room', (t) async {
    final s = GameServer();
    await start(t, s, open: '/room/r1');
    room..push({'type': 'room', 'room': s.room})..push({'type': 'game_table', 'id': 'g1', 'game': 'mini', 'mode': 'domino', 'person': ali});
    await settle(t);
    expect(find.text('Ali Host opened a table: Domino'), findsOneWidget);
    await tap(t, find.byTooltip('Games'));
    expect(at(), '/games?room=r1');
    await tap(t, find.text('Word game'));
    expect(find.text('Play now'), findsNothing);
    await tap(t, find.text('Open a table'));
    expect([s.moves.last.$1, s.moves.last.$2], ['POST /games/tables', {'game': 'word', 'mode': 'mixed', 'language': 'en', 'roomId': 'r1'}]);
    expect(find.text('Invite friends'), findsNothing, reason: 'only people in the room can join');
    await close(t);
  });

  testWidgets('the blind box shows its chances, opens once, and can be closed', (t) async {
    final s = GameServer();
    await start(t, s, open: '/blind-box');
    expect(find.textContaining('0.2%'), findsOneWidget);
    expect(find.textContaining('24.8%'), findsOneWidget);
    await tap(t, find.text('Open the box'));
    expect(s.moves.single.$1, 'POST /blind-box/open');
    expect(find.text('Today you got'), findsOneWidget);
    expect(find.text('Open the box'), findsNothing);
    await tap(t, find.text('See my bag'));
    expect(at(), '/bag');
    await close(t);
  });

  testWidgets('closed games, a closed box, and a tournament', (t) async {
    final s = GameServer()..closed = true..boxOpen = false;
    await start(t, s, open: '/games');
    expect(find.text('The games are closed at the moment.'), findsOneWidget);
    expect(find.text('Lucky Blind Box'), findsNothing);
    unawaited(box.read(routerProvider).push('/blind-box'));
    await settle(t);
    expect(find.text('The Lucky Blind Box is closed at the moment.'), findsOneWidget);
    unawaited(box.read(routerProvider).push('/event/e5'));
    await settle(t);
    for (final text in ['Only these games count: Trivia, Word game', 'A reward needs at least 60 points.', 'With equal points, whoever got there first is ahead.']) {
      await t.scrollUntilVisible(find.text(text), 80, scrollable: find.byType(Scrollable).last);
    }
    await close(t);
  });

  for (final lang in ['en', 'ur']) {
    testWidgets('every page fits a small phone: $lang', (t) async {
      final s = GameServer();
      await start(t, s, lang: lang);
      for (final page in ['/games', '/games?room=r1', '/games/history', '/blind-box', '/event/e5', '/rankings?board=players']) {
        unawaited(box.read(routerProvider).push(page));
        await settle(t);
        expect(find.byIcon(Icons.cloud_off), findsNothing, reason: page);
        expect(t.takeException(), isNull, reason: page);
        box.read(routerProvider).pop();
        await settle(t);
      }
      s..people = [for (var i = 0; i < 8; i++) i == 0 ? sana : {...ali, 'id': 'u${i + 1}', 'name': 'A very long name for a player $i'}]..auto = true;
      unawaited(box.read(routerProvider).push('/game/g1'));
      await settle(t);
      expect(t.takeException(), isNull, reason: 'waiting');
      final long = {'mine': null, 'question': 'Which of these very long questions about the history of Pakistan and its rivers has the longest text of all of them?', 'choices': [for (var i = 0; i < 4; i++) 'A rather long answer that needs two lines on a phone $i']};
      for (final (g, m, st, hand) in <(String, String, Json, List<String>?)>[
        ('trivia', 'mixed', {...GameServer.trivia(), ...long}, null), ('word', 'hard', {...GameServer.word(), 'letters': 'internationals'.split('')}, null), ('word', 'easy', GameServer.word(urdu: true), null),
        ('ludo', 'quick', GameServer.ludo, null), ('ludo', 'quick', {...GameServer.ludo, 'dice': 6}, null), ('mini', 'cards', GameServer.cards, ['b3', 'r2', 'wW', 'wF', 'g5', 'yS', 'yR', 'bD']), ('mini', 'cards', {...GameServer.cards, 'turn': 1}, ['b3']),
        ('mini', 'domino', {...GameServer.domino, 'line': [for (var i = 0; i < 20; i++) '3-3']}, ['5-4', '2-2', '4-4', '5-5', '0-2', '1-2', '1-4', '0-0', '0-5', '2-5']), ('mini', 'truth', GameServer.truth, null), ('mini', 'truth', {...GameServer.truth, 'kind': null}, null),
      ]) {
        s.set(g, m, st, cards: hand);
        await live(t, s);
        expect(t.takeException(), isNull, reason: '$g $m');
      }
      s..tableStatus = 'finished'..version += 1..results = [for (var i = 0; i < 8; i++) (i + 1, i < 4 ? 30 : 0, 100)];
      await live(t, s);
      expect(t.takeException(), isNull, reason: 'result');
      await close(t);
    });
  }
}
