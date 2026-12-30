import 'dart:async';
import 'dart:math';

import '../../core/models.dart';
import '../../features/games/board_games.dart' show snakeJumps;
import '../../features/games/carrom.dart';
import 'people.dart' show meId;
import 'play.dart';
import 'sample.dart';

part 'tables_more.dart';

/// The rules of `server/src/games/engines.ts`, short, for a table with sample friends. Seat 0 is the person with the phone.
abstract class _Rules {
  _Rules(this.players, this.random);
  final List<String> players;
  final Random random;
  int turn = 0;
  bool over = false;
  int get n => players.length;
  int get next => (turn + 1) % n;
  Json view();
  List<String>? hand() => null;
  Json? secret() => null;
  void move(Json m);

  /// What a friend does, and what happens when my time is over.
  Json bot();
  List<int>? get scores;

  /// More only for one of these games.
  int get buyIn => 0;
  void must(bool ok, String message) => ok ? null : throw Refuse(409, 'illegal_move', message);
}

class _Ludo extends _Rules {
  _Ludo(super.players, super.random, {required bool quick}) : tokens = [for (final _ in players) quick ? [0, -1] : [-1, -1, -1, -1]], colors = players.length == 2 ? [0, 2] : [for (var i = 0; i < players.length; i++) i];
  static const _start = [0, 13, 26, 39], _safe = {0, 8, 13, 21, 26, 34, 39, 47};
  final List<List<int>> tokens;
  final List<int> colors;
  int? dice;
  int sixes = 0;
  String last = '';
  int? _cell(int color, int pos) => pos >= 0 && pos <= 50 ? (_start[color] + pos) % 52 : null;
  List<int> get _can => [for (final (i, p) in tokens[turn].indexed) if (p == -1 ? dice == 6 : p < 56 && p + dice! <= 56) i];
  void _pass() {
    turn = next;
    sixes = 0;
    dice = null;
  }

  @override
  void move(Json m) {
    if (m['t'] == 'roll') {
      must(dice == null, 'Move a token first.');
      final d = random.nextInt(6) + 1;
      dice = d;
      last = '${players[turn]}:$d';
      sixes = d == 6 ? sixes + 1 : 0;
      if (sixes == 3) return _pass();
      if (_can.isEmpty) d == 6 ? dice = null : _pass();
      return;
    }
    must(dice != null, 'Roll the dice first.');
    final i = m['i'] as int, d = dice!, mine = tokens[turn];
    must(_can.contains(i), 'That token cannot move.');
    mine[i] = mine[i] == -1 ? 0 : mine[i] + d;
    var again = d == 6 || mine[i] == 56;
    final cell = _cell(colors[turn], mine[i]);
    if (cell != null && !_safe.contains(cell)) {
      for (final (q, theirs) in tokens.indexed) {
        final hit = [for (final (k, p) in theirs.indexed) if (q != turn && _cell(colors[q], p) == cell) k];
        if (hit.length == 1) {
          theirs[hit.single] = -1;
          again = true;
        }
      }
    }
    if (mine.every((p) => p == 56)) {
      over = true;
      dice = null;
    } else {
      again ? dice = null : _pass();
    }
  }

  @override
  Json bot() => dice == null ? {'t': 'roll'} : {'t': 'token', 'i': _can.reduce((a, b) => tokens[turn][a] >= tokens[turn][b] ? a : b)};
  @override
  Json view() => {'players': players, 'colors': colors, 'tokens': {for (final (i, t) in tokens.indexed) '$i': t}, 'dice': dice, 'turn': turn, 'last': last};
  @override
  List<int> get scores => [for (final t in tokens) t.fold(0, (a, p) => a + p + 1)];
}

class _Domino extends _Rules {
  _Domino(super.players, super.random) {
    stock = [for (var a = 0; a <= 6; a++) for (var b = a; b <= 6; b++) [a, b]]..shuffle(random);
    hands = [for (final _ in players) [for (var i = 0; i < 7; i++) stock.removeLast()]];
  }
  late final List<List<int>> stock;
  late final List<List<List<int>>> hands;
  final line = <List<int>>[];
  int passes = 0;
  bool _fits(List<int> t) => line.isEmpty || t.contains(line.first.first) || t.contains(line.last.last);
  @override
  void move(Json m) {
    final hand = hands[turn], can = hand.any(_fits);
    if (m['t'] == 'draw') {
      must(!can, 'You can play a tile.');
      must(stock.isNotEmpty, 'No tiles left. Pass.');
      return hand.add(stock.removeLast());
    }
    if (m['t'] == 'pass') {
      must(!can && stock.isEmpty, 'You cannot pass now.');
      ++passes >= n ? over = true : turn = next;
      return;
    }
    final i = m['i'] as int, a = hand[i][0], b = hand[i][1];
    if (line.isEmpty) {
      line.add([a, b]);
    } else {
      final left = m['end'] == 'l', e = left ? line.first.first : line.last.last;
      must(a == e || b == e, 'That tile does not match.');
      left ? line.insert(0, b == e ? [a, b] : [b, a]) : line.add(a == e ? [a, b] : [b, a]);
    }
    hand.removeAt(i);
    passes = 0;
    hand.isEmpty ? over = true : turn = next;
  }

  @override
  Json bot() {
    final h = hands[turn], i = h.indexWhere(_fits);
    return i < 0 ? {'t': stock.isEmpty ? 'pass' : 'draw'} : {'t': 'play', 'i': i, 'end': line.isEmpty || h[i].contains(line.first.first) ? 'l' : 'r'};
  }

  static List<String> _names(List<List<int>> t) => [for (final x in t) x.join('-')];
  @override
  Json view() => {'players': players, 'turn': turn, 'line': _names(line), 'stock': stock.length, 'counts': [for (final h in hands) h.length]};
  @override
  List<String> hand() => _names(hands[0]);
  @override
  List<int> get scores => [for (final h in hands) -h.fold(0, (a, t) => a + t[0] + t[1])];
}

class _Rang extends _Rules {
  _Rang(super.players, super.random) {
    deck = [for (final c in const ['r', 'g', 'b', 'y']) ...['${c}0', for (final v in '123456789SRD'.split('')) ...['$c$v', '$c$v']], for (var i = 0; i < 4; i++) ...['wW', 'wF']]..shuffle(random);
    hands = [for (final _ in players) [for (var i = 0; i < 7; i++) deck.removeLast()]];
    pile = [deck.removeAt(deck.indexWhere((c) => '0123456789'.contains(c[1])))];
    color = pile.single[0];
  }
  late final List<String> deck, pile;
  late final List<List<String>> hands;
  late String color;
  int dir = 1;
  bool drew = false;
  int _on(int k) => (turn + k * dir + n * 2) % n;
  void _step([int k = 1]) {
    turn = _on(k);
    drew = false;
  }

  void _draw(int who, int k) {
    for (; k > 0; k--) {
      if (deck.isEmpty) {
        final top = pile.removeLast();
        deck.addAll(pile..shuffle(random));
        pile..clear()..add(top);
      }
      if (deck.isNotEmpty) hands[who].add(deck.removeLast());
    }
  }

  bool _fits(String c) => c[0] == 'w' || c[0] == color || c[1] == pile.last[1];
  @override
  void move(Json m) {
    if (m['t'] == 'draw') {
      must(!drew, 'You already drew a card.');
      _draw(turn, 1);
      drew = true;
      return;
    }
    if (m['t'] == 'pass') {
      must(drew, 'Draw a card first.');
      return _step();
    }
    final hand = hands[turn], i = m['i'] as int, card = hand[i];
    must(_fits(card), 'That card does not match.');
    hand.removeAt(i);
    pile.add(card);
    color = card[0] == 'w' ? '${m['color']}' : card[0];
    if (hand.isEmpty) {
      over = true;
      return;
    }
    switch (card[1]) {
      case 'S':
        _step(2);
      case 'R':
        dir = -dir;
        _step(n == 2 ? 2 : 1);
      case 'D' || 'F':
        _draw(_on(1), card[1] == 'D' ? 2 : 4);
        _step(2);
      default:
        _step();
    }
  }

  @override
  Json bot() {
    final h = hands[turn], i = h.indexWhere(_fits);
    return i >= 0 ? {'t': 'play', 'i': i, 'color': h.where((c) => c[0] != 'w').firstOrNull?[0] ?? 'r'} : {'t': drew ? 'pass' : 'draw'};
  }

  @override
  Json view() => {'players': players, 'turn': turn, 'top': pile.last, 'color': color, 'dir': dir, 'drew': drew, 'deck': deck.length, 'counts': [for (final h in hands) h.length]};
  @override
  List<String> hand() => hands[0];
  @override
  List<int> get scores => [for (final h in hands) -h.length];
}

class _Truth extends _Rules {
  _Truth(super.players, super.random);
  String? kind;
  int prompt = 0, rounds = 0;
  @override
  void move(Json m) {
    if (m['t'] == 'choose') {
      must(kind == null, 'Finish this one first.');
      kind = '${m['kind']}';
      prompt = random.nextInt(20);
      return;
    }
    must(kind != null, 'Choose truth or dare.');
    kind = null;
    ++rounds >= 30 ? over = true : turn = (turn + 1 + random.nextInt(n - 1)) % n;
  }

  @override
  Json bot() => kind == null ? {'t': 'choose', 'kind': random.nextBool() ? 'truth' : 'dare'} : {'t': 'done'};
  @override
  Json view() => {'players': players, 'turn': turn, 'kind': kind, 'prompt': prompt, 'rounds': rounds};
  @override
  List<int>? get scores => null;
}

class _Patti extends _Rules {
  _Patti(super.players, super.random, this.boot) : buyIn = boot * 100 {
    stacks = [for (final _ in players) buyIn];
    dealer = random.nextInt(n);
    _deal();
  }
  final int boot;
  @override
  final int buyIn;
  static const _hands = 10;
  late List<int> stacks, paid;
  late List<List<String>> cards;
  late List<bool> seen, packed;
  late int dealer;
  int stake = 0, pot = 0, limit = 0, count = 0;
  String did = '';
  Json? last, _peek;
  ({int from, int to})? ask;

  List<int> get _in => [for (var i = 0; i < n; i++) if (!packed[i]) i];
  int _near(int from, int dir) {
    var i = from;
    do {
      i = (i + dir + n) % n;
    } while (packed[i]);
    return i;
  }

  int _cost([bool raise = false]) => stake * (seen[turn] ? 2 : 1) * (raise ? 2 : 1);
  int get _room => limit - paid[turn];
  int? get _side {
    final to = _near(turn, -1);
    return _in.length > 2 && seen[turn] && seen[to] && _cost() < _room ? to : null;
  }

  void _pay(int i, int k) {
    stacks[i] -= k;
    paid[i] += k;
    pot += k;
  }

  void _deal() {
    final able = [for (final s in stacks) s >= boot];
    if (able.where((x) => x).length < 2 || count >= _hands) {
      over = true;
      return;
    }
    final pack = pattiPack()..shuffle(random);
    count++;
    pot = 0;
    stake = boot;
    ask = _peek = null;
    packed = [for (final x in able) !x];
    seen = [for (final _ in able) false];
    paid = [for (final _ in able) 0];
    cards = [for (final x in able) [if (x) for (var i = 0; i < 3; i++) pack.removeLast()]];
    limit = [for (final i in _in) stacks[i]].reduce(min);
    for (final i in _in) {
      _pay(i, boot);
    }
    dealer = _near(dealer, 1);
    turn = _near(dealer, 1);
  }

  void _end(List<int> winners, String why) {
    final open = why != 'packed', left = _in, share = pot ~/ winners.length;
    last = {'hand': count, 'winners': winners, 'pot': pot, 'why': why, 'cards': [for (var i = 0; i < n; i++) open && left.contains(i) ? cards[i] : null], 'names': [for (var i = 0; i < n; i++) open && left.contains(i) ? pattiRate(cards[i]).name : null]};
    for (final (k, i) in winners.indexed) {
      stacks[i] += share + (k == 0 ? pot - share * winners.length : 0);
    }
    pot = 0;
    _deal();
  }

  List<int> get _best {
    final top = [for (final i in _in) pattiRate(cards[i]).value].reduce(max);
    return [for (final i in _in) if (pattiRate(cards[i]).value == top) i];
  }

  @override
  void move(Json m) {
    final me = turn, t = m['t'];
    if (ask case (:final from, :final to)) {
      must(t == 'accept' || t == 'decline', 'Answer the side show first.');
      ask = null;
      if (t == 'accept') {
        final lost = pattiRate(cards[from]).value > pattiRate(cards[to]).value ? to : from;
        packed[lost] = true;
        _peek = {'a': from, 'b': to, 'lost': lost};
      }
      did = '${players[me]}:$t';
      turn = _near(from, 1);
      return;
    }
    final raise = t == 'chaal' && m['raise'] == true, cost = _cost(raise), room = _room;
    switch (t) {
      case 'see':
        must(!seen[me], 'You have already seen your cards.');
        seen[me] = true;
      case 'side':
        final to = _side;
        must(to != null, 'A side show is not possible now.');
        _pay(me, cost);
        ask = (from: me, to: to!);
        turn = to;
      case 'pack':
        packed[me] = true;
        final left = _in;
        left.length == 1 ? _end(left, 'packed') : turn = _near(me, 1);
      case 'show':
        must(_in.length == 2, 'A show needs exactly two players.');
        _pay(me, min(cost, room));
        final top = _best;
        _end(top.length > 1 ? [for (final i in top) if (i != me) i] : top, 'show');
      default:
        must(t == 'chaal', 'Choose what to do.');
        must(!raise || cost <= room, 'You cannot raise any further.');
        _pay(me, min(cost, room));
        if (cost >= room) {
          _end(_best, 'limit');
        } else {
          if (raise) stake *= 2;
          turn = _near(me, 1);
        }
    }
    did = '${players[me]}:${raise ? 'raise' : t}';
  }

  @override
  Json bot() {
    if (ask != null) return {'t': 'accept'};
    if (!seen[turn]) return {'t': random.nextInt(5) < 2 ? 'see' : 'chaal', 'raise': false};
    final good = pattiRate(cards[turn]).name != 'high', luck = random.nextInt(10);
    if (!good && luck < 5) return {'t': 'pack'};
    if (_in.length == 2 && luck < 8) return {'t': 'show'};
    if (_side != null && luck == 9) return {'t': 'side'};
    return {'t': 'chaal', 'raise': good && luck > 6 && _cost(true) <= _room};
  }

  @override
  Json view() => {
    'players': players, 'turn': turn, 'boot': boot, 'stacks': stacks, 'seen': seen, 'packed': packed, 'paid': paid, 'stake': stake, 'pot': pot, 'hand': count, 'hands': _hands, 'dealer': dealer, 'last': last, 'did': did,
    'ask': ask == null ? null : {'from': ask!.from, 'to': ask!.to}, 'side': over || ask != null ? null : _side, 'cost': over ? 0 : min(_cost(), _room), 'raise': !over && _cost(true) <= _room ? _cost(true) : null, 'canShow': !over && ask == null && _in.length == 2,
  };
  @override
  List<String>? hand() => seen[0] && !over ? cards[0] : null;
  @override
  Json? secret() {
    final k = _peek;
    if (k == null || over || (k['a'] != 0 && k['b'] != 0)) return null;
    final other = (k['a'] == 0 ? k['b'] : k['a']) as int;
    return {'seat': other, 'cards': cards[other], 'name': pattiRate(cards[other]).name, 'lost': k['lost']};
  }

  @override
  List<int> get scores => stacks;
}

/// One table at a time where friends play in turn.
class SampleTables {
  SampleTables(this.s, this.points, this.onEnd);
  final Sample s;
  final SamplePlay points;
  final void Function(Json) onEnd;
  static const _turn = Duration(seconds: 30);
  static const games = <String, Map<String, (int, int)>>{'ludo': {'classic': (2, 4), 'quick': (2, 4)}, 'mini': {'cards': (2, 4), 'domino': (2, 4), 'truth': (2, 12), 'carrom': (2, 2), 'snakes': (2, 4), 'tictac': (2, 2), 'four': (2, 2), 'rps': (2, 2), 'memory': (2, 4), 'numbers': (2, 6), 'tambola': (2, 12), 'draughts': (2, 2), 'shatranj': (2, 2)}, 'teenpatti': {'simple': (2, 5), 'pro': (2, 5), 'plus': (2, 5)}};
  static const _boots = {'simple': 10, 'pro': 50, 'plus': 200};
  Json? _at;
  _Rules? _rules;
  Timer? _timer;
  DateTime _until = DateTime.now();

  bool has(String? id) => id != null && _at?['id'] == id;
  Json? get current => _at?['status'] == 'playing' ? {'id': _at!['id'], 'game': _at!['game'], 'mode': _at!['mode']} : null;

  /// The modes as the games page shows them.
  static List<Json> modes(String game) => [for (final MapEntry(key: m, value: (least, most)) in games[game]!.entries) {'mode': m, 'min': least, 'max': most, if (game == 'teenpatti') ...{'boot': _boots[m], 'buyIn': _boots[m]! * 100}}];

  Json open(Ask a) {
    final game = '${a.body['game']}', mode = '${a.body['mode']}';
    if (game == 'teenpatti' && points.balance < _boots[mode]! * 100) throw const Refuse(409, 'few_points', 'You do not have enough play points.');
    leave();
    _at = {'id': 'g${s.nextId()}', 'game': game, 'mode': mode, 'language': a.body['language'], 'roomId': a.body['roomId'], 'status': 'waiting', 'version': 1, 'players': [meId, 'bilal', if (games[game]![mode]!.$2 > 2) 'zoya']};
    return view();
  }

  Json start() {
    final t = _at!, players = t['players'] as List<String>;
    _rules = switch (t['mode']) {
      'classic' || 'quick' => _Ludo(players, s.random, quick: t['mode'] == 'quick'),
      'cards' => _Rang(players, s.random),
      'domino' => _Domino(players, s.random),
      'truth' => _Truth(players, s.random),
      'carrom' => _Carrom(players, s.random),
      'snakes' => _Snakes(players, s.random),
      'tictac' => _TicTac(players, s.random),
      'four' => _Four(players, s.random),
      'rps' => _Rps(players, s.random),
      'memory' => _Memory(players, s.random),
      'numbers' => _Numbers(players, s.random),
      'tambola' => _Tambola(players, s.random),
      'draughts' => _Draughts(players, s.random),
      'shatranj' => _Chess(players, s.random),
      final m => _Patti(players, s.random, _boots[m]!),
    };
    if (_rules!.buyIn > 0) points.add(-_rules!.buyIn);
    t['status'] = 'playing';
    return _changed();
  }

  Json move(Json m) {
    if (_at?['status'] != 'playing' || _rules!.turn != 0) throw const Refuse(409, 'illegal_move', 'It is not your turn.');
    _rules!.move(m);
    return _changed();
  }

  /// A table that is left early gives back what I still hold.
  void leave() {
    _timer?.cancel();
    if (_at?['status'] == 'playing' && _rules!.buyIn > 0) points.add(_rules!.scores![0]);
    _at = _rules = null;
  }

  Json _changed() {
    final r = _rules!, t = _at!;
    t['version'] = (t['version'] as int) + 1;
    _timer?.cancel();
    if (r.over) {
      t['status'] = 'finished';
      if (r.buyIn > 0) points.add(r.scores![0]);
      final me = (view()['players'] as List).first as Json;
      onEnd({'id': t['id'], 'game': t['game'], 'mode': t['mode'], 'finishedAt': s.now, 'place': me['place'], 'points': me['points'], 'score': me['score'], 'voided': false, 'players': r.n});
    } else {
      _until = DateTime.now().add(_turn);
      _timer = Timer(r.turn == 0 ? _turn : const Duration(milliseconds: 1600), () {
        r.move(r.bot());
        s.tell({'type': 'game', 'table': _changed()});
      });
    }
    return view();
  }

  Json view() {
    final t = _at!, r = _rules, status = t['status'], players = t['players'] as List<String>, ended = status == 'finished', scores = ended ? r!.scores : null;
    int? place(int i) => scores == null ? null : 1 + scores.where((x) => x > scores[i]).length;
    final (least, most) = games[t['game']]![t['mode']]!;
    final patti = t['game'] == 'teenpatti';
    return {
      'id': t['id'], 'version': t['version'], 'game': t['game'], 'mode': t['mode'], 'language': t['language'], 'status': status, 'roomId': t['roomId'], 'min': least, 'max': most, 'startsByItself': false, 'hostId': status == 'waiting' ? meId : null,
      'remainingMs': status == 'playing' ? _until.difference(DateTime.now()).inMilliseconds : null, 'voided': false, 'sitting': true, 'buyIn': patti ? _boots[t['mode']]! * 100 : null,
      'state': status == 'waiting' ? null : r!.view(), 'hand': status == 'waiting' ? null : r!.hand(), 'secret': status == 'waiting' ? null : r!.secret(),
      'players': [for (final (i, p) in players.indexed) {'person': s.people.all[p], 'seat': i, 'out': false, 'place': place(i), 'points': place(i) == null ? null : patti ? 0 : const [30, 15, 8][place(i)! - 1], 'score': scores?[i]}],
    };
  }
}
