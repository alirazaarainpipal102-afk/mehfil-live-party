import 'dart:async';
import 'dart:convert';
import 'dart:io' show File;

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
import 'package:mehfil_live_party/features/games/carrom.dart';
import 'package:mehfil_live_party/features/games/more_chance.dart';
import 'package:mehfil_live_party/features/games/patti.dart';
import 'package:mehfil_live_party/features/games/patti_table.dart';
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
  Json? secret;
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
  static Json patti = {
    'players': ['u1', 'u2', 'u3'], 'turn': 0, 'boot': 50, 'stacks': [4650, 5100, 4800], 'seen': [false, true, false], 'packed': [false, false, false], 'paid': [50, 150, 50], 'stake': 50, 'pot': 450, 'hand': 3, 'hands': 10, 'dealer': 2, 'did': 'u3:chaal', 'ask': null, 'side': null, 'cost': 50, 'raise': 100, 'canShow': false,
    'last': {'hand': 2, 'winners': [1], 'pot': 900, 'why': 'show', 'cards': [null, ['Ks', 'Kh', '4d'], ['Ts', '7h', '2c']], 'names': [null, 'pair', 'high']},
  };
  static List<Json> dawatSpots(bool pro) => [
    for (final (id, pay, chance) in pro
        ? const [('jalebi', 800, .12), ('samosa', 800, .12), ('karahi', 3000, .032), ('gulab', 800, .12), ('kebab', 1000, .096), ('mango', 2000, .048), ('pakora', 800, .12), ('barfi', 800, .12), ('biryani', 5000, .019), ('naan', 1000, .096), ('kheer', 1000, .096), ('sajji', 10000, .0096), ('sweet', 190, .5), ('savoury', 190, .49)]
        : const [('samosa', 500, .194), ('karahi', 1500, .0648), ('jalebi', 500, .194), ('kebab', 1000, .0972), ('chai', 500, .194), ('biryani', 2500, .0389), ('gulab', 500, .194), ('mango', 4500, .0216)])
      {'id': id, 'pay': pay, 'chance': chance},
  ];
  int playPoints = 5000, roundNumber = 29000, roundLeft = 15000, roundWon = 0;
  bool gotToday = true, roundOpen = true;
  final put = <String, int>{};
  String drawn = 'mango';
  /// Places, results and earlier winners of the newer games.
  static final more = <String, ({List<(String, int, double)> spots, Json result, List<String> past})>{
    'sher_baaz': (spots: [('sher', 200, 24 / 51), ('barabar', 1600, 3 / 51), ('baaz', 200, 24 / 51)], result: {'win': ['sher'], 'show': {'cards': ['Kh', '7s']}}, past: ['baaz', 'sher']),
    'andar_bahar': (spots: [('andar', 185, .515), ('bahar', 196, .485)], result: {'win': ['bahar'], 'show': {'joker': '8d', 'cards': ['2s', 'Kh', '4c', 'Jd', '9s', 'Qc', 'As', '3h', '5d', '7c', 'Td', '6s', 'Ah', '2d', 'Ks', 'Jh', '4s', '8c']}}, past: ['andar', 'bahar']),
    'saat': (spots: [('neeche', 230, 15 / 36), ('saat', 570, 6 / 36), ('upar', 230, 15 / 36)], result: {'win': ['saat'], 'show': {'dice': [3, 4]}}, past: ['upar', 'saat']),
    'phal': (spots: [('banana', 500, .192), ('mango', 1500, .064), ('apple', 500, .192), ('grapes', 1000, .096), ('orange', 500, .192), ('watermelon', 2000, .048), ('guava', 800, .12), ('pomegranate', 1000, .096)], result: {'win': ['guava'], 'show': {'dish': 'guava'}}, past: ['banana', 'grapes']),
    'gaari': (spots: [for (final (i, (p, w)) in const [(3, 40), (4, 30), (6, 20), (8, 15), (10, 12), (12, 10)].indexed) ('c${i + 1}', p * 100, w / 127)], result: {'win': ['c3'], 'show': {'order': [2, 0, 5, 1, 4, 3]}}, past: ['c1', 'c6']),
    'ghora': (spots: [for (final (i, (p, w)) in const [(4, 30), (5, 24), (6, 20), (8, 15), (10, 12), (12, 10), (15, 8), (20, 6)].indexed) ('h${i + 1}', p * 100, w / 125)], result: {'win': ['h8'], 'show': {'order': [7, 0, 5, 1, 4, 3, 6, 2]}}, past: ['h1', 'h7']),
  };
  Json round(String g) => more[g] == null ? _first(g) : {..._first(g), 'spots': [for (final (id, pay, c) in more[g]!.spots) {'id': id, 'pay': pay, 'chance': c}], 'past': more[g]!.past, 'result': roundOpen ? null : more[g]!.result};
  Json _first(String g) => {
    'game': g, 'number': roundNumber, 'phase': roundOpen ? 'open' : 'result', 'remainingMs': roundLeft, 'seconds': 20, 'minBet': 10, 'maxRound': 5000, 'spots': g == 'lucky_wheel' ? [for (final (id, n, c) in const [('red', 200, 10), ('blue', 400, 5), ('green', 500, 4), ('gold', 1000, 2)]) {'id': id, 'pay': n, 'chance': c / 21}] : g == 'dice' ? [for (final id in ['small', 'big', 'odd', 'even']) {'id': id, 'pay': 195, 'chance': 105 / 216}, {'id': 'triple', 'pay': 3400, 'chance': 1 / 36}] : g == 'teen_haath' ? [for (final s in ['a', 'b', 'c']) {'id': s, 'pay': 290, 'chance': 1 / 3}] : dawatSpots(g == 'dawat_pro'),
    'totals': {...put, 'chai': 1200, 'a': 300}, 'mine': put, 'balance': playPoints, 'past': g == 'lucky_wheel' ? ['red', 'gold'] : g == 'dice' ? ['small', 'triple'] : g == 'teen_haath' ? ['a', 'c', 'c'] : ['samosa', 'mango', 'chai'], 'won': roundOpen ? null : roundWon,
    'result': roundOpen ? null : g == 'lucky_wheel' ? {'win': ['green'], 'show': {'slot': 4}} : g == 'dice' ? {'win': ['big', 'odd'], 'show': {'dice': [6, 4, 3], 'total': 13}} : g == 'teen_haath' ? {'win': ['b'], 'show': {'hands': [['As', 'Td', '4c'], ['9h', '9s', '2d'], ['Kc', '7c', '3h']], 'names': ['high', 'pair', 'high']}} : {'win': [drawn], 'show': {'dish': drawn}},
  };
  /// Real states of the ten newer table games, as `server/` sends them.
  static final boards = Json.from(jsonDecode(File('test/data/boards.json').readAsStringSync()) as Map);
  static Json truth = {'players': ['u1', 'u2'], 'turn': 0, 'kind': 'dare', 'prompt': 5, 'rounds': 2};

  Json get table => {
    'id': 'g1', 'version': version, 'game': game, 'mode': mode, 'language': language, 'status': tableStatus, 'roomId': roomId.isEmpty ? null : roomId, 'min': game == 'trivia' || game == 'word' ? 1 : 2, 'max': 8, 'startsByItself': auto, 'hostId': tableStatus == 'waiting' ? people.first['id'] : null,
    'remainingMs': tableStatus == 'waiting' || tableStatus == 'playing' ? left : null, 'voided': false, 'sitting': sitting, 'state': state, 'hand': hand, 'secret': secret, 'buyIn': game == 'teenpatti' ? 5000 : null,
    'players': [for (final (i, p) in people.indexed) {'person': p, 'seat': i, 'out': false, 'place': results.elementAtOrNull(i)?.$1, 'points': results.elementAtOrNull(i)?.$2, 'score': results.elementAtOrNull(i)?.$3}],
  };
  void set(String g, String m, Json s, {List<String>? cards}) {
    game = g; mode = m; state = s; hand = cards; tableStatus = 'playing'; version++;
  }

  @override
  Future<http.Response> handle(http.Request r) async {
    final call = '${r.method} ${r.url.path.replaceFirst('/api/v1', '')}', body = r.body.isEmpty || !(call.contains('/games') || call.contains('/play')) ? <String, dynamic>{} : jsonDecode(r.body) as Json;
    if (r.method != 'GET' && (call.contains('/games') || call.contains('/play') || call.contains('/blind-box'))) {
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
        {...free, 'game': 'ludo', 'modes': modes(['classic', 'quick'], 2, 4)}, {...free, 'game': 'trivia', 'modes': modes(['mixed', 'easy', 'hard'], 1, 8)}, {...free, 'game': 'word', 'modes': modes(['mixed', 'easy'], 1, 8)}, {...free, 'game': 'mini', 'modes': [...modes(['cards'], 2, 6), ...modes(['domino'], 2, 4), ...modes(['truth'], 2, 12), ...modes(['carrom', 'tictac', 'four', 'rps', 'draughts', 'shatranj'], 2, 2), ...modes(['snakes', 'memory'], 2, 4), ...modes(['numbers'], 2, 6), ...modes(['tambola'], 2, 12)]},
        {...free, 'game': 'teenpatti', 'modes': [for (final (m, b) in const [('simple', 10), ('pro', 50), ('plus', 200)]) {'mode': m, 'min': 2, 'max': 5, 'boot': b, 'buyIn': b * 100}]},
      ]}),
      'GET /games/tables' => json([{'id': 'g1', 'game': 'ludo', 'mode': 'quick', 'language': 'en', 'max': 4, 'createdAt': '2026-12-30T05:00:00Z', 'players': [ali]}, {'id': 'g2', 'game': 'word', 'mode': 'easy', 'language': 'ur', 'max': 8, 'createdAt': '2026-12-30T05:00:00Z', 'players': [zara, ali]}]),
      'GET /games/history' => json([
        {'id': 'g1', 'game': 'ludo', 'mode': 'classic', 'finishedAt': '2026-12-29T15:00:00Z', 'place': 1, 'points': 30, 'score': 228, 'voided': false, 'players': 4}, {'id': 'g8', 'game': 'word', 'mode': 'easy', 'finishedAt': '2026-12-28T15:00:00Z', 'place': 1, 'points': 0, 'score': 820, 'voided': false, 'players': 1},
        {'id': 'g9', 'game': 'mini', 'mode': 'cards', 'finishedAt': '2026-12-27T15:00:00Z', 'place': 3, 'points': 8, 'score': 40, 'voided': true, 'players': 3},
      ]),
      'POST /games/tables' || 'POST /games/quick' => () { game = body['game'] as String; mode = body['mode'] as String; language = body['language'] as String; roomId = body['roomId'] as String? ?? ''; tableStatus = 'waiting'; results = const []; auto = call.endsWith('quick'); return now(); }(),
      'GET /play' => json({'balance': playPoints, 'daily': {'amount': 5000, 'taken': gotToday, 'nextAt': '2026-12-30T19:00:00Z'}, 'games': [for (final g in ['lucky_wheel', 'dice', 'teen_haath', 'dawat', 'dawat_pro', ...more.keys, 'dawat_line']) if (!closed) {'game': g, 'seconds': 20, 'minBet': 10, 'maxRound': 5000}]}),
      'POST /play/daily' => () { gotToday = true; playPoints += 5000; return json({}); }(),
      final x when more.keys.any((g) => x == 'GET /play/rounds/$g') => json(round(r.url.pathSegments.last)),
      final x when more.keys.any((g) => x == 'POST /play/rounds/$g/bets') => () { final a = body['amount'] as int; put.update(body['spot'] as String, (n) => n + a, ifAbsent: () => a); playPoints -= a; return json(round(r.url.pathSegments[r.url.pathSegments.length - 2])); }(),
      'GET /play/rounds/lucky_wheel' || 'GET /play/rounds/dice' || 'GET /play/rounds/teen_haath' || 'GET /play/rounds/dawat' || 'GET /play/rounds/dawat_pro' => json(round(r.url.pathSegments.last)),
      'POST /play/rounds/lucky_wheel/bets' || 'POST /play/rounds/dice/bets' || 'POST /play/rounds/teen_haath/bets' || 'POST /play/rounds/dawat/bets' || 'POST /play/rounds/dawat_pro/bets' => () { final a = body['amount'] as int; put.update(body['spot'] as String, (n) => n + a, ifAbsent: () => a); playPoints -= a; return json(round(r.url.pathSegments[r.url.pathSegments.length - 2])); }(),
      'GET /play/line' => json({'minBet': 10, 'maxRound': 5000, 'balance': playPoints, 'lines': [[3, 4, 5], [0, 1, 2], [6, 7, 8], [0, 4, 8], [6, 4, 2]], 'pays': [for (final (id, pay, c) in const [('chai', 800, .027), ('samosa', 1200, .0156), ('jalebi', 2500, .008), ('mango', 5500, .0034), ('biryani', 17000, .001)]) {'id': id, 'pay': pay, 'chance': c}]}),
      'POST /play/line' => () { final a = body['amount'] as int, n = body['lines'] as int; playPoints += a * 55 - a * n; return json({'grid': ['chai', 'jalebi', 'samosa', 'mango', 'mango', 'mango', 'chai', 'samosa', 'biryani'], 'wins': [{'line': 0, 'dish': 'mango', 'times': 55}], 'won': a * 55, 'balance': playPoints}); }(),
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
    await t.scrollUntilVisible(find.text('Rang Cards'), 100, scrollable: find.byType(Scrollable).first);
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

  testWidgets('Teen Patti: three lobbies, blind and seen, the side show, the winner', (t) async {
    final s = GameServer();
    await start(t, s, open: '/games');
    await t.scrollUntilVisible(find.text('Teen Patti Plus'), 100, scrollable: find.byType(Scrollable).first);
    expect(find.text('Teen Patti Simple'), findsOneWidget);
    await tap(t, find.text('Teen Patti Plus'));
    expect(at(), '/patti/plus');
    expect(find.text('Boot 200'), findsOneWidget);
    await t.scrollUntilVisible(find.textContaining('You need 20,000 play points'), 80, scrollable: find.byType(Scrollable).last);
    final before = s.moves.length;
    await tap(t, find.text('Play now'));
    expect(s.moves.length, before, reason: 'not without enough points');
    expect(find.textContaining('echarge'), findsNothing);
    box.read(routerProvider).pop();
    await settle(t);
    await t.scrollUntilVisible(find.text('Teen Patti Pro'), -60, scrollable: find.byType(Scrollable).first);
    await tap(t, find.text('Teen Patti Pro'));
    await tap(t, find.text('Play now'));
    expect([s.moves.last.$1, s.moves.last.$2], ['POST /games/quick', {'game': 'teenpatti', 'mode': 'pro', 'language': 'en'}]);
    expect(at(), '/game/g1');
    s.people = [sana, ali, zara];
    s.set('teenpatti', 'pro', {...GameServer.patti, 'last': null});
    await live(t, s);
    expect(find.byType(PattiTable), findsOneWidget);
    await tap(t, find.text('Side show'));
    await tap(t, find.text('Show'));
    await tap(t, find.text('Chaal'));
    expect(s.moves.last.$1, 'POST /games/quick', reason: 'a blind player can only play blind');
    await tap(t, find.text('Blind').last);
    expect(s.moves.last.$2, {'t': 'chaal', 'raise': false});
    await tap(t, find.text('See cards'));
    expect(s.moves.last.$2, {'t': 'see'});
    s.set('teenpatti', 'pro', {...GameServer.patti, 'last': null, 'seen': [true, true, false], 'cost': 100, 'raise': null, 'side': 1}, cards: ['As', 'Kh', 'Td']);
    await live(t, s);
    expect(find.byWidgetPredicate((w) => w is PattiCard && w.code == 'Td'), findsOneWidget);
    await tap(t, find.text('Side show'));
    expect(s.moves.last.$2, {'t': 'side'});
    s.set('teenpatti', 'pro', {...GameServer.patti, 'last': null, 'ask': {'from': 1, 'to': 0}}, cards: ['As', 'Kh', 'Td']);
    await live(t, s);
    expect(find.text('Ali Host asks you for a side show'), findsOneWidget);
    await tap(t, find.text('Accept'));
    expect(s.moves.last.$2, {'t': 'accept'});
    s.secret = {'seat': 1, 'cards': ['2s', '7d', '9c'], 'name': 'high', 'lost': 1};
    s.set('teenpatti', 'pro', {...GameServer.patti, 'last': null}, cards: ['As', 'Kh', 'Td']);
    await live(t, s);
    expect(find.text('Ali Host’s cards in the side show'), findsOneWidget);
    s.secret = null;
    s.set('teenpatti', 'pro', GameServer.patti);
    await live(t, s);
    expect(find.text('Ali Host wins!'), findsOneWidget);
    await t.pump(const Duration(seconds: 4));
    expect(find.text('Ali Host wins!'), findsNothing);
    expect(find.text('Ali Host won 900 · Pair'), findsOneWidget);
    s..tableStatus = 'finished'..version += 1..results = const [(2, 0, 4650), (1, 0, 5550), (3, 0, 4800)];
    await live(t, s);
    expect(find.text('5,550 play points'), findsOneWidget);
    expect(find.textContaining('cannot be bought'), findsOneWidget);
    await close(t);
  });

  testWidgets('Greedy Dawat: today’s free points, quick taps, the result, the chances', (t) async {
    final s = GameServer()..gotToday = false..playPoints = 100;
    await start(t, s, open: '/games');
    await t.scrollUntilVisible(find.text('Greedy Dawat'), 100, scrollable: find.byType(Scrollable).first);
    await tap(t, find.text('Greedy Dawat'));
    expect(at(), '/play/dawat');
    await tap(t, find.text('Take today’s 5,000'));
    expect(s.moves.single.$1, 'POST /play/daily');
    expect(find.text('5,100'), findsOneWidget);
    await tap(t, find.byWidgetPredicate((w) => w is Semantics && w.properties.label == '100'));
    final mango = find.byKey(const ValueKey('spot-mango'));
    await t.ensureVisible(mango);
    await t.tap(mango);
    await t.tap(mango);
    await settle(t);
    final bets = s.moves.where((m) => m.$1 == 'POST /play/rounds/dawat/bets').map((m) => m.$2).toList();
    expect([for (final b in bets) (b['number'], b['spot'], b['amount'])], [(29000, 'mango', 100), (29000, 'mango', 100)]);
    expect(bets[0]['requestId'], isNot(bets[1]['requestId']));
    expect(bets[0]['requestId'], matches(RegExp(r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')), reason: 'the server only takes a UUID');
    expect(find.text('You put in 200'), findsOneWidget);
    s..roundOpen = false..roundLeft = 9000..roundWon = 9000..playPoints = s.playPoints + 9000;
    await t.pump(const Duration(seconds: 5));
    await settle(t);
    expect(find.text('You won 9,000 play points!'), findsNothing, reason: 'the wheel still turns');
    await t.pump(const Duration(seconds: 2));
    await settle(t);
    expect(find.text('You won 9,000 play points!'), findsOneWidget);
    await t.scrollUntilVisible(find.text('13,900'), -100, scrollable: find.byType(Scrollable).first);
    await t.ensureVisible(mango);
    await t.tap(mango);
    await settle(t);
    expect(s.moves.where((m) => m.$1.endsWith('/bets')).length, 2, reason: 'too late');
    s..roundOpen = true..roundNumber = 58000..roundLeft = 20000..put.clear();
    await t.pump(const Duration(seconds: 10));
    await settle(t);
    expect(find.text('Tap a place to put play points on it.'), findsOneWidget);
    await t.tap(find.byTooltip('Chances and pay'));
    await settle(t);
    expect(find.textContaining('2.16%'), findsOneWidget);
    await close(t);
  });

  testWidgets('Lucky Wheel and Dice, from the games menu of a room', (t) async {
    final s = GameServer();
    await start(t, s, open: '/games?room=r1');
    await t.scrollUntilVisible(find.text('Dice'), 100, scrollable: find.byType(Scrollable).first);
    await tap(t, find.text('Lucky wheel'));
    expect(at(), '/play/lucky_wheel');
    await tap(t, find.byKey(const ValueKey('spot-green')));
    expect((s.moves.last.$1, s.moves.last.$2['spot'], s.moves.last.$2['amount']), ('POST /play/rounds/lucky_wheel/bets', 'green', 10));
    s..roundOpen = false..roundLeft = 9000..roundWon = 50;
    await t.pump(const Duration(seconds: 5));
    await t.pump(const Duration(seconds: 3));
    await settle(t);
    expect(find.text('You won 50 play points!'), findsOneWidget);
    s..roundOpen = true..roundNumber = 58000..roundLeft = 15000..roundWon = 0..put.clear();
    box.read(routerProvider).pop();
    await settle(t);
    await tap(t, find.text('Dice'));
    expect(at(), '/play/dice');
    await t.ensureVisible(find.byKey(const ValueKey('spot-small')));
    await tap(t, find.byKey(const ValueKey('spot-small')));
    expect((s.moves.last.$1, s.moves.last.$2['spot']), ('POST /play/rounds/dice/bets', 'small'));
    s..roundOpen = false..roundLeft = 9000;
    await t.pump(const Duration(seconds: 5));
    await t.pump(const Duration(seconds: 3));
    await settle(t);
    await t.scrollUntilVisible(find.text('13'), -100, scrollable: find.byType(Scrollable).first);
    expect(find.text('Not this time'), findsOneWidget);
    await close(t);
  });

  testWidgets('six more games of chance: a place, the picture, the result, both languages', (t) async {
    final s = GameServer();
    await start(t, s, open: '/games');
    for (final lang in ['en', 'ur']) {
      box.read(localeProvider.notifier).set(lang);
      for (final MapEntry(key: game, value: g) in GameServer.more.entries) {
        s..roundOpen = true..roundNumber += 29000..roundLeft = 5000..roundWon = 0..put.clear();
        unawaited(box.read(routerProvider).push('/play/$game'));
        await settle(t);
        final win = (g.result['win'] as List).first, place = find.byKey(ValueKey('spot-$win'));
        await t.ensureVisible(place);
        await tap(t, place);
        expect((s.moves.last.$1, s.moves.last.$2['spot']), ('POST /play/rounds/$game/bets', win));
        s..roundOpen = false..roundLeft = 9000..roundWon = 70;
        for (var i = 0; i < 24; i++) { // through the whole animation
          await t.pump(const Duration(milliseconds: 500));
          expect(t.takeException(), isNull, reason: '$game $lang');
        }
        await settle(t);
        expect(find.text(lang == 'en' ? 'You won 70 play points!' : 'آپ نے 70 پلے پوائنٹس جیتے!'), findsOneWidget, reason: '$game $lang');
        box.read(routerProvider).pop();
        await settle(t);
      }
    }
    await close(t);
  });

  test('a race ends in the order the server drew', () {
    for (var n = 0; n < 8; n++) {
      final ends = [for (var place = 0; place < 8; place++) RaceTrack.at(n, place, 1)];
      expect(ends, [...ends]..sort((a, b) => b.compareTo(a)));
      expect(RaceTrack.at(n, 0, 1), closeTo(1, 1e-9));
    }
  });

  testWidgets('Greedy Dawat Line and Teen Haath', (t) async {
    final s = GameServer();
    await start(t, s, open: '/play/dawat_line');
    await t.scrollUntilVisible(find.text('Spin for 50'), 100, scrollable: find.byType(Scrollable).first);
    await tap(t, find.text('Spin for 50'));
    await t.pump(const Duration(seconds: 2));
    await settle(t);
    expect((s.moves.last.$2['amount'], s.moves.last.$2['lines']), (10, 5));
    expect(find.text('You won 550 play points!'), findsOneWidget);
    unawaited(box.read(routerProvider).push('/play/teen_haath'));
    await settle(t);
    await tap(t, find.byKey(const ValueKey('spot-b')));
    expect(s.moves.last.$2['spot'], 'b');
    s..roundOpen = false..roundLeft = 9000;
    await t.pump(const Duration(seconds: 5));
    await t.pump(const Duration(seconds: 3));
    await settle(t);
    expect(find.text('Pair'), findsOneWidget);
    expect(find.text('Not this time'), findsOneWidget);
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
      for (final page in ['/games', '/games?room=r1', '/games/history', '/blind-box', '/event/e5', '/rankings?board=players', '/patti/simple', '/patti/pro', '/patti/plus?room=r1', '/play/lucky_wheel', '/play/dice', '/play/teen_haath', '/play/dawat', '/play/dawat_pro', '/play/dawat_line']) {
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
      final five = {...GameServer.patti, 'players': ['u1', 'u2', 'u3', 'u4', 'u5'], 'stacks': [104650, 5100, 4800, 0, 99999], 'seen': [true, true, false, false, false], 'packed': [false, false, false, true, false], 'last': {'hand': 2, 'winners': [1, 2], 'pot': 123456, 'why': 'limit', 'cards': [for (var i = 0; i < 5; i++) ['Ks', 'Th', '4d']], 'names': [for (var i = 0; i < 5; i++) 'pure']}};
      s.secret = {'seat': 1, 'cards': ['2s', '7d', '9c'], 'name': 'high', 'lost': 1};
      for (final (m, st) in [('simple', five), ('pro', {...five, 'side': 1, 'raise': 10000, 'cost': 20000}), ('plus', {...five, 'ask': {'from': 1, 'to': 0}}), ('plus', {...five, 'turn': 1, 'ask': {'from': 2, 'to': 1}})]) {
        s.set('teenpatti', m, st, cards: ['As', 'Th', 'Td']);
        await live(t, s);
        expect(t.takeException(), isNull, reason: 'teenpatti $m');
      }
      for (final MapEntry(:key, :value) in GameServer.boards.entries) {
        final st = Json.from((value as Map)['state'] as Map), hand = (value['hand'] as List?)?.cast<String>(), others = (st['players'] as List).skip(2);
        // As the first and as the second player, on turn and waiting.
        for (final players in [['u1', 'u2', ...others], ['u2', 'u1', ...others]]) {
          for (final turn in [0, 1]) {
            s.set('mini', key, {...st, 'players': players, 'turn': turn}, cards: hand);
            await live(t, s);
            expect(t.takeException(), isNull, reason: '$key $players $turn');
          }
        }
      }
      s..tableStatus = 'finished'..version += 1..results = [for (var i = 0; i < 8; i++) (i + 1, i < 4 ? 30 : 0, 100)];
      await live(t, s);
      expect(t.takeException(), isNull, reason: 'result');
      await close(t);
    });
  }

  test('a carrom shot ends in the app where it ended on the server', () {
    List<Coin> coins(Object? v) => [for (final c in v as List) (x: ((c as List)[0] as num).toDouble(), y: (c[1] as num).toDouble(), kind: '${c[2]}')];
    final shots = (jsonDecode(File('test/data/shots.json').readAsStringSync()) as List).cast<Map<String, dynamic>>();
    expect(shots.expand((s) => s['in'] as List), contains(anyOf('w', 'b')));
    for (final s in shots) {
      final r = shoot(coins(s['before']), s['seat'] as int, s['x'] as int, s['a'] as int, s['p'] as int);
      expect(r.pocketed, s['in']);
      if (!r.pocketed.contains('s')) expect(r.coins, coins(s['coins']));
    }
  });

  testWidgets('draughts from the other side: tap the piece, then a marked square', (t) async {
    final s = GameServer()..people = [sana, ali], st = Json.from((GameServer.boards['draughts'] as Map)['state'] as Map), first = '${(st['moves'] as List).first}'.split('-');
    s.set('mini', 'draughts', {...st, 'players': ['u2', 'u1'], 'turn': 1});
    await start(t, s, open: '/game/g1');
    await t.tap(find.byKey(ValueKey('square-${first[0]}')));
    await settle(t);
    await t.tap(find.byKey(ValueKey('square-${first[1]}')));
    await settle(t);
    expect(s.moves.last.$2, {'t': 'at', 'i': int.parse(first[0]), 'to': int.parse(first[1])});
    // The own side is at the bottom: square 0 is at the bottom right.
    expect(t.getCenter(find.byKey(const ValueKey('square-0'))).dy, greaterThan(t.getCenter(find.byKey(const ValueKey('square-63'))).dy));
    await close(t);
  });
}
