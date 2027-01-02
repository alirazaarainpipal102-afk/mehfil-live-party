part of 'tables.dart';

/// The rules of `server/src/games/board-engines.ts`, short.
abstract class _Board extends _Rules {
  _Board(super.players, super.random);
  int? winner;
  List<int> get duel => [winner == 0 ? 1 : 0, winner == 1 ? 1 : 0];
  T any<T>(List<T> of) => of[random.nextInt(of.length)];
}

class _Snakes extends _Board {
  _Snakes(super.players, super.random) : pos = [for (final _ in players) 0];
  final List<int> pos;
  int sixes = 0;
  Json? last;
  @override
  void move(Json m) {
    final dice = random.nextInt(6) + 1, from = pos[turn], step = from + dice > 100 ? from : from + dice, to = snakeJumps[step] ?? step;
    pos[turn] = to;
    last = {'seat': turn, 'dice': dice, 'from': from, 'step': step, 'to': to};
    if (to == 100) {
      over = true;
    } else if (dice != 6 || ++sixes >= 3) {
      sixes = 0;
      turn = next;
    }
  }

  @override
  Json bot() => {'t': 'roll'};
  @override
  Json view() => {'players': players, 'turn': turn, 'pos': pos, 'last': last};
  @override
  List<int> get scores => pos;
}

class _TicTac extends _Board {
  _TicTac(super.players, super.random);
  static const _rows = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  List<int> cells = List.filled(9, -1);
  final wins = [0, 0];
  int round = 1;
  Json? last;
  @override
  void move(Json m) {
    final i = m['i'] as int;
    must(cells[i] == -1, 'Choose an empty place.');
    cells[i] = turn;
    final line = _rows.where((r) => r.every((k) => cells[k] == turn)).firstOrNull;
    if (line == null && cells.contains(-1)) {
      turn = next;
      return;
    }
    if (line != null) wins[turn]++;
    last = {'cells': cells, 'line': line ?? const <int>[], 'winner': line == null ? null : turn};
    if (wins[turn] == 2 || round == 5) {
      over = true;
      return;
    }
    cells = List.filled(9, -1);
    turn = round++ % 2;
  }

  @override
  Json bot() {
    for (final who in [turn, 1 - turn]) {
      for (final r in _rows) {
        if (r.where((k) => cells[k] == who).length == 2 && r.any((k) => cells[k] == -1)) return {'t': 'at', 'i': r.firstWhere((k) => cells[k] == -1)};
      }
    }
    return {'t': 'at', 'i': any([for (var i = 0; i < 9; i++) if (cells[i] == -1) i])};
  }

  @override
  Json view() => {'players': players, 'turn': turn, 'cells': cells, 'wins': wins, 'round': round, 'last': last};
  @override
  List<int> get scores => wins;
}

class _Four extends _Board {
  _Four(super.players, super.random);
  final cells = List.filled(42, -1);
  List<int> line = const [];
  int at = -1;
  int _drop(int x) => [for (var y = 5; y >= 0; y--) y * 7 + x].firstWhere((i) => cells[i] == -1);
  List<int> _line(int i, int who) {
    for (final (dx, dy) in const [(1, 0), (0, 1), (1, 1), (1, -1)]) {
      final found = [i];
      for (final d in [1, -1]) {
        for (var k = 1;; k++) {
          final x = i % 7 + dx * d * k, y = i ~/ 7 + dy * d * k;
          if (x < 0 || x > 6 || y < 0 || y > 5 || cells[y * 7 + x] != who) break;
          found.add(y * 7 + x);
        }
      }
      if (found.length >= 4) return found;
    }
    return const [];
  }

  @override
  void move(Json m) {
    final x = m['i'] as int;
    must(cells[x] == -1, 'This column is full.');
    at = _drop(x);
    cells[at] = turn;
    line = _line(at, turn);
    if (line.isNotEmpty) winner = turn;
    line.isNotEmpty || !cells.contains(-1) ? over = true : turn = next;
  }

  @override
  Json bot() {
    final open = [for (var x = 0; x < 7; x++) if (cells[x] == -1) x];
    for (final who in [turn, 1 - turn]) {
      for (final x in open) {
        if (_line(_drop(x), who).isNotEmpty) return {'t': 'at', 'i': x};
      }
    }
    return {'t': 'at', 'i': any(open)};
  }

  @override
  Json view() => {'players': players, 'turn': turn, 'cells': cells, 'line': line, 'at': at};
  @override
  List<int> get scores => duel;
}

class _Rps extends _Board {
  _Rps(super.players, super.random);
  List<int> picks = [];
  final wins = [0, 0];
  int round = 1;
  Json? last;
  @override
  void move(Json m) {
    picks.add(m['i'] as int);
    if (picks.length == 1) {
      turn = 1;
      return;
    }
    final won = picks[0] == picks[1] ? null : (picks[0] - picks[1] + 3) % 3 == 1 ? 0 : 1;
    if (won != null) wins[won]++;
    last = {'picks': picks, 'winner': won};
    picks = [];
    turn = 0;
    wins.contains(3) || round == 12 ? over = true : round++;
  }

  @override
  Json bot() => {'t': 'at', 'i': random.nextInt(3)};
  @override
  Json view() => {'players': players, 'turn': turn, 'wins': wins, 'round': round, 'last': last, 'chosen': picks.length};
  @override
  List<int> get scores => wins;
}

class _Memory extends _Board {
  _Memory(super.players, super.random) : got = [for (final _ in players) 0] {
    cards = [for (var i = 0; i < 24; i++) i ~/ 2]..shuffle(random);
  }
  late final List<int> cards;
  final owner = List.filled(24, -1);
  final List<int> got;
  List<int> up = [];
  int flips = 0;
  @override
  void move(Json m) {
    final i = m['i'] as int;
    if (up.length == 2) up = [];
    must(owner[i] == -1 && !up.contains(i), 'Choose a card that is face down.');
    up.add(i);
    flips++;
    if (up.length < 2) return;
    if (cards[up[0]] == cards[up[1]]) {
      owner[up[0]] = owner[up[1]] = turn;
      got[turn]++;
      up = [];
    } else {
      turn = next;
    }
    if (!owner.contains(-1) || flips >= 400) over = true;
  }

  @override
  Json bot() {
    final shut = [for (var i = 0; i < 24; i++) if (owner[i] == -1 && (up.length == 2 || !up.contains(i))) i];
    // Friends remember a card now and then.
    final pair = up.length == 1 && random.nextInt(3) == 0 ? shut.where((i) => cards[i] == cards[up[0]]).firstOrNull : null;
    return {'t': 'at', 'i': pair ?? any(shut)};
  }

  @override
  Json view() => {'players': players, 'turn': turn, 'cards': [for (final (i, c) in cards.indexed) owner[i] >= 0 || up.contains(i) ? c : -1], 'owner': owner, 'up': up, 'got': got};
  @override
  List<int> get scores => got;
}

class _Numbers extends _Board {
  _Numbers(super.players, super.random) : wins = [for (final _ in players) 0];
  late int hidden = random.nextInt(100) + 1;
  int lo = 1, hi = 100, round = 1;
  final List<int> wins;
  Json? last;
  @override
  void move(Json m) {
    final n = m['i'] as int;
    must(n >= lo && n <= hi, 'Choose a number from $lo to $hi.');
    last = {'seat': turn, 'n': n, 'way': (hidden - n).sign};
    if (n < hidden) {
      lo = n + 1;
    } else if (n > hidden) {
      hi = n - 1;
    } else {
      wins[turn]++;
      if (round == 5) {
        over = true;
        return;
      }
      round++;
      hidden = random.nextInt(100) + 1;
      lo = 1;
      hi = 100;
    }
    turn = next;
  }

  @override
  Json bot() => {'t': 'at', 'i': lo + random.nextInt(hi - lo + 1)};
  @override
  Json view() => {'players': players, 'turn': turn, 'lo': lo, 'hi': hi, 'wins': wins, 'round': round, 'last': last};
  @override
  List<int> get scores => wins;
}

class _Tambola extends _Board {
  _Tambola(super.players, super.random) {
    pool = [for (var i = 1; i <= 90; i++) i]..shuffle(random);
    tickets = [for (final _ in players) _ticket()];
  }
  static const _prizes = {'five': 1, 'top': 1, 'middle': 1, 'bottom': 1, 'full': 3};
  late final List<int> pool;
  late final List<List<int>> tickets;
  final called = <int>[];
  final prizes = <String, List<int>>{};
  List<int> _ticket() {
    final t = List.filled(27, 0);
    for (var row = 0; row < 3; row++) {
      for (final c in ([for (var i = 0; i < 9; i++) i]..shuffle(random)).take(5)) {
        t[row * 9 + c] = -1;
      }
    }
    for (var c = 0; c < 9; c++) {
      final rows = [for (var r = 0; r < 3; r++) if (t[r * 9 + c] != 0) r], from = c == 0 ? 1 : c * 10, all = [for (var i = 0; i < (c == 0 ? 9 : c == 8 ? 11 : 10); i++) from + i]..shuffle(random), picked = all.take(rows.length).toList()..sort();
      for (final (k, r) in rows.indexed) {
        t[r * 9 + c] = picked[k];
      }
    }
    return t;
  }

  int _marks(int seat, [int a = 0, int b = 27]) => tickets[seat].sublist(a, b).where(called.contains).length;
  @override
  void move(Json m) {
    called.add(pool.removeLast());
    final done = <String, bool Function(int)>{'five': (i) => _marks(i) >= 5, 'top': (i) => _marks(i, 0, 9) == 5, 'middle': (i) => _marks(i, 9, 18) == 5, 'bottom': (i) => _marks(i, 18) == 5, 'full': (i) => _marks(i) == 15};
    for (final k in _prizes.keys.where((k) => !prizes.containsKey(k)).toList()) {
      final who = [for (var i = 0; i < n; i++) if (done[k]!(i)) i];
      if (who.isNotEmpty) prizes[k] = who;
    }
    prizes.containsKey('full') || pool.isEmpty ? over = true : turn = next;
  }

  @override
  Json bot() => {'t': 'draw'};
  @override
  Json view() => {'players': players, 'turn': turn, 'called': called, 'prizes': prizes, 'marks': [for (var i = 0; i < n; i++) _marks(i)]};
  @override
  List<String> hand() => [for (final x in tickets[0]) '$x'];
  @override
  List<int> get scores => [for (var i = 0; i < n; i++) _prizes.entries.fold(0, (a, e) => a + ((prizes[e.key] ?? const []).contains(i) ? e.value : 0))];
}

int _cell(int x, int y) => x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1;

class _Draughts extends _Board {
  _Draughts(super.players, super.random);
  final board = [for (var i = 0; i < 64; i++) (i % 8 + i ~/ 8).isEven ? '.' : i < 24 ? 'b' : i >= 40 ? 'w' : '.'];
  int? chain;
  int quiet = 0;
  List<int>? last;
  List<({int from, int to, int hit})> get _moves {
    final own = turn == 0 ? 'w' : 'b', go = <({int from, int to, int hit})>[], take = <({int from, int to, int hit})>[];
    for (final (i, c) in board.indexed) {
      if (c.toLowerCase() != own || (chain != null && chain != i)) continue;
      for (final dy in c == 'W' || c == 'B' ? [-1, 1] : [own == 'w' ? -1 : 1]) {
        for (final dx in [-1, 1]) {
          final a = _cell(i % 8 + dx, i ~/ 8 + dy), b = _cell(i % 8 + 2 * dx, i ~/ 8 + 2 * dy);
          if (a >= 0 && board[a] == '.') {
            go.add((from: i, to: a, hit: -1));
          } else if (b >= 0 && board[b] == '.' && board[a].toLowerCase() != own) {
            take.add((from: i, to: b, hit: a));
          }
        }
      }
    }
    return take.isNotEmpty ? take : chain != null ? const [] : go;
  }

  @override
  void move(Json m) {
    final go = _moves.where((x) => x.from == m['i'] && x.to == m['to']).firstOrNull;
    must(go != null, _moves.any((x) => x.hit >= 0) ? 'You must take a piece.' : 'That piece cannot move there.');
    final piece = board[go!.from], man = piece == piece.toLowerCase(), king = man && go.to ~/ 8 == (turn == 0 ? 0 : 7);
    board[go.from] = '.';
    board[go.to] = king ? piece.toUpperCase() : piece;
    last = [go.from, go.to];
    quiet = go.hit >= 0 || man ? 0 : quiet + 1;
    chain = null;
    if (go.hit >= 0) {
      board[go.hit] = '.';
      chain = go.to;
      if (!king && _moves.isNotEmpty) return;
      chain = null;
    }
    turn = next;
    if (_moves.isEmpty) {
      over = true;
      winner = 1 - turn;
    } else if (quiet >= 50) {
      over = true;
    }
  }

  @override
  Json bot() {
    final m = any(_moves);
    return {'t': 'at', 'i': m.from, 'to': m.to};
  }

  @override
  Json view() => {'players': players, 'turn': turn, 'board': board.join(), 'last': last, 'moves': [if (!over) for (final m in _moves) '${m.from}-${m.to}']};
  @override
  List<int> get scores => duel;
}

typedef _Side = ({List<String> board, int turn, String castle, int ep});

class _Chess extends _Board {
  _Chess(super.players, super.random);
  _Side at = (board: ['rnbqkbnrpppppppp', '.' * 32, 'PPPPPPPPRNBQKBNR'].join().split(''), turn: 0, castle: 'KQkq', ep: -1);
  int quiet = 0;
  String why = '';
  List<int>? last;
  final seen = <String, int>{};
  static const _knight = [(1, 2), (2, 1), (-1, 2), (-2, 1), (1, -2), (2, -1), (-1, -2), (-2, -1)], _rook = [(1, 0), (-1, 0), (0, 1), (0, -1)], _bishop = [(1, 1), (1, -1), (-1, 1), (-1, -1)];
  static bool _white(String c) => c != '.' && c == c.toUpperCase();
  static bool _attacked(List<String> b, int sq, bool white) {
    final x = sq % 8, y = sq ~/ 8;
    bool hit(int i, String kinds) => i >= 0 && b[i] != '.' && _white(b[i]) == white && kinds.contains(b[i].toLowerCase());
    if ([-1, 1].any((dx) => hit(_cell(x + dx, y + (white ? 1 : -1)), 'p')) || _knight.any((d) => hit(_cell(x + d.$1, y + d.$2), 'n')) || [..._rook, ..._bishop].any((d) => hit(_cell(x + d.$1, y + d.$2), 'k'))) return true;
    for (final (dirs, kinds) in const [(_rook, 'rq'), (_bishop, 'bq')]) {
      for (final (dx, dy) in dirs) {
        for (var k = 1;; k++) {
          final i = _cell(x + dx * k, y + dy * k);
          if (i < 0) break;
          if (b[i] == '.') continue;
          if (hit(i, kinds)) return true;
          break;
        }
      }
    }
    return false;
  }

  static bool _check(List<String> b, bool white) => _attacked(b, b.indexOf(white ? 'K' : 'k'), !white);
  static _Side _go(_Side s, int from, int to) {
    final b = [...s.board], p = b[from], kind = p.toLowerCase(), white = _white(p);
    if (kind == 'p' && to == s.ep) b[to + (white ? 8 : -8)] = '.';
    if (kind == 'k' && (to - from).abs() == 2) {
      final (r, t) = to > from ? (from + 3, from + 1) : (from - 4, from - 1);
      b[t] = b[r];
      b[r] = '.';
    }
    b[to] = kind == 'p' && (to < 8 || to > 55) ? (white ? 'Q' : 'q') : p;
    b[from] = '.';
    const lost = {60: 'KQ', 4: 'kq', 63: 'K', 56: 'Q', 7: 'k', 0: 'q'};
    final gone = '${lost[from] ?? ''}${lost[to] ?? ''}';
    return (board: b, turn: 1 - s.turn, castle: s.castle.split('').where((c) => !gone.contains(c)).join(), ep: kind == 'p' && (to - from).abs() == 16 ? (from + to) ~/ 2 : -1);
  }

  static List<(int, int)> _moves(_Side s) {
    final white = s.turn == 0, b = s.board, all = <(int, int)>[];
    for (final (i, p) in b.indexed) {
      if (p == '.' || _white(p) != white) continue;
      final x = i % 8, y = i ~/ 8, kind = p.toLowerCase();
      bool add(int to) {
        if (to < 0 || (b[to] != '.' && _white(b[to]) == white)) return false;
        all.add((i, to));
        return b[to] == '.';
      }

      if (kind == 'p') {
        final up = white ? -1 : 1, one = _cell(x, y + up);
        if (one >= 0 && b[one] == '.') {
          all.add((i, one));
          if (y == (white ? 6 : 1) && b[_cell(x, y + 2 * up)] == '.') all.add((i, _cell(x, y + 2 * up)));
        }
        for (final dx in [-1, 1]) {
          final to = _cell(x + dx, y + up);
          if (to >= 0 && (to == s.ep || (b[to] != '.' && _white(b[to]) != white))) all.add((i, to));
        }
      } else if (kind == 'n' || kind == 'k') {
        for (final (dx, dy) in kind == 'n' ? _knight : [..._rook, ..._bishop]) {
          add(_cell(x + dx, y + dy));
        }
      } else {
        for (final (dx, dy) in kind == 'r' ? _rook : kind == 'b' ? _bishop : [..._rook, ..._bishop]) {
          for (var k = 1; add(_cell(x + dx * k, y + dy * k)); k++) {}
        }
      }
      if (kind == 'k' && !_attacked(b, i, !white)) {
        if (s.castle.contains(white ? 'K' : 'k') && b[i + 1] == '.' && b[i + 2] == '.' && !_attacked(b, i + 1, !white)) all.add((i, i + 2));
        if (s.castle.contains(white ? 'Q' : 'q') && b[i - 1] == '.' && b[i - 2] == '.' && b[i - 3] == '.' && !_attacked(b, i - 1, !white)) all.add((i, i - 2));
      }
    }
    return [for (final (from, to) in all) if (!_check(_go(s, from, to).board, white)) (from, to)];
  }

  @override
  void move(Json m) {
    final from = m['i'] as int, to = m['to'] as int, me = turn;
    must(_moves(at).contains((from, to)), _check(at.board, me == 0) ? 'Your king is in check.' : 'That piece cannot move there.');
    final calm = at.board[to] == '.' && at.board[from].toLowerCase() != 'p';
    at = _go(at, from, to);
    turn = at.turn;
    last = [from, to];
    quiet = calm ? quiet + 1 : 0;
    if (!calm) seen.clear();
    final times = seen.update('${at.board.join()}${at.turn}${at.castle}${at.ep}', (n) => n + 1, ifAbsent: () => 1), left = [for (final c in at.board) if (c != '.' && c.toLowerCase() != 'k') c.toLowerCase()];
    if (_moves(at).isEmpty) {
      over = true;
      why = _check(at.board, turn == 0) ? 'mate' : 'stalemate';
      if (why == 'mate') winner = me;
    } else if (quiet >= 100 || times >= 3 || left.isEmpty || (left.length == 1 && 'bn'.contains(left.single))) {
      over = true;
      why = 'draw';
    }
  }

  /// Takes the most valuable piece it can, and gives mate when it sees it.
  @override
  Json bot() {
    const worth = {'.': 0, 'p': 1, 'n': 3, 'b': 3, 'r': 5, 'q': 9, 'k': 0};
    double value((int, int) m) {
      final after = _go(at, m.$1, m.$2), risk = _attacked(after.board, m.$2, at.turn == 1) ? worth[at.board[m.$1].toLowerCase()]! : 0;
      return (_check(after.board, after.turn == 0) && _moves(after).isEmpty ? 100 : 0) + worth[at.board[m.$2].toLowerCase()]! * 1.1 - risk + random.nextDouble();
    }

    final (i, to) = ([for (final m in _moves(at)) (m, value(m))]..sort((a, b) => b.$2.compareTo(a.$2))).first.$1;
    return {'t': 'at', 'i': i, 'to': to};
  }

  @override
  Json view() => {'players': players, 'turn': turn, 'board': at.board.join(), 'last': last, 'why': why, 'check': _check(at.board, turn == 0) ? at.board.indexOf(turn == 0 ? 'K' : 'k') : null, 'moves': [if (!over) for (final (a, b) in _moves(at)) '$a-$b']};
  @override
  List<int> get scores => duel;
}

class _Carrom extends _Board {
  _Carrom(super.players, super.random) {
    Coin at(int i, double r, int turn, String kind) => (x: (500 + r * cos((i * 60 + turn) * pi / 180)).roundToDouble(), y: (500 + r * sin((i * 60 + turn) * pi / 180)).roundToDouble(), kind: kind);
    coins = [(x: 500, y: 500, kind: 'q'), for (var i = 0; i < 6; i++) ...[at(i, 42, 0, i.isOdd ? 'b' : 'w'), at(i, 84, 0, 'w'), at(i, 73, 30, 'b')]];
  }
  late List<Coin> coins;
  final got = [0, 0];
  int queen = -1, shots = 0;
  Json? last;
  static List<Object> _plain(List<Coin> c) => [for (final k in c) [k.x, k.y, k.kind]];
  @override
  void move(Json m) {
    final me = turn, own = me == 0 ? 'w' : 'b', x = m['x'] as int, before = coins;
    must(canPlace(turned(coins, me), x), 'A coin is in the way. Move the striker.');
    final r = shoot(coins, me, x, m['a'] as int, m['p'] as int);
    coins = r.coins;
    shots++;
    last = {'seat': me, 'x': x, 'a': m['a'], 'p': m['p'], 'before': _plain(before), 'in': r.pocketed};
    for (final k in r.pocketed) {
      if (k == 'q') queen = me;
      if (k == 'w' || k == 'b') got[k == 'w' ? 0 : 1]++;
    }
    final foul = r.pocketed.contains('s'), clear = [for (var i = 0; i < 2; i++) if (got[i] == 9) i];
    if (clear.isNotEmpty || shots >= 120) {
      over = true;
      winner = clear.contains(me) ? me : clear.firstOrNull;
      return;
    }
    if (foul && got[me] > 0) {
      got[me]--;
      final spots = [for (var d = 0; d < 400; d += 10) for (var k = 0; k < 12; k++) (x: (500 + d * cos(k * pi / 6)).roundToDouble(), y: (500 + d * sin(k * pi / 6)).roundToDouble(), kind: own)];
      coins = [...coins, spots.firstWhere((p) => coins.every((c) => sqrt(pow(c.x - p.x, 2) + pow(c.y - p.y, 2)) >= 40))];
    }
    if (foul || !r.pocketed.any((k) => k == own || k == 'q')) turn = next;
  }

  @override
  Json bot() {
    final mine = turned(coins, turn), own = turn == 0 ? 'w' : 'b';
    var best = (value: -9.0, x: 500, a: 700 + random.nextInt(400), p: 80);
    for (final c in mine.where((c) => c.kind == own)) {
      for (final (px, py) in const [(26.0, 26.0), (974.0, 26.0), (26.0, 974.0), (974.0, 974.0)]) {
        final far = sqrt(pow(px - c.x, 2) + pow(py - c.y, 2)) + 1e-6, gx = c.x - (px - c.x) / far * 48, gy = c.y - (py - c.y) / far * 48;
        for (var x = 170; x <= 830; x += 60) {
          final dx = gx - x, dy = 850 - gy, d = sqrt(dx * dx + dy * dy);
          if (dy < 40 || !canPlace(mine, x)) continue;
          final straight = dx / d * (px - c.x) / far - dy / d * (py - c.y) / far, value = straight - far / 4000 + random.nextDouble() / 4;
          if (straight > .3 && value > best.value) best = (value: value, x: x, a: (atan2(dy, dx) * 1800 / pi).round(), p: min(100, (28 + (d + far / straight) / 28).round()));
        }
      }
    }
    // Friends do not aim perfectly.
    final x = best.value > -9 || canPlace(mine, 500) ? best.x : [for (var x = 170; x <= 830; x += 20) x].firstWhere((x) => canPlace(mine, x), orElse: () => 500);
    return {'t': 'shoot', 'x': x, 'a': (best.a + random.nextInt(31) - 15).clamp(50, 1750), 'p': best.p};
  }

  @override
  Json view() => {'players': players, 'turn': turn, 'coins': _plain(coins), 'got': got, 'queen': queen, 'shots': shots, 'last': last};
  @override
  List<int> get scores => [for (var i = 0; i < 2; i++) got[i] + (queen == i ? 3 : 0) + (winner == i ? 20 : 0)];
}
