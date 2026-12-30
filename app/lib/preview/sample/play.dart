import 'dart:math';

import '../../core/models.dart';
import 'sample.dart';

const _ranks = '23456789TJQKA';
List<String> pattiPack() => [for (final r in _ranks.split('')) for (final s in 'shdc'.split('')) '$r$s'];

/// The order of three cards, as in `server/src/games/patti.ts`.
({String name, int value}) pattiRate(List<String> cards) {
  final v = [for (final c in cards) _ranks.indexOf(c[0]) + 2]..sort((a, b) => b - a), a = v[0], b = v[1], c = v[2];
  final flush = cards.every((x) => x[1] == cards[0][1]), low = a == 14 && b == 3 && c == 2, run = low || (a == b + 1 && b == c + 1);
  const names = ['high', 'pair', 'color', 'sequence', 'pure', 'trail'];
  final kind = a == b && b == c ? 5 : run ? (flush ? 4 : 3) : flush ? 2 : a == b || b == c ? 1 : 0;
  // Doubled, so that A-2-3 fits between A-K-Q and K-Q-J.
  final value = run ? (low ? 27 : a * 2) * 10000 : kind == 1 ? b * 20000 + (a == b ? c : a) * 100 : a * 20000 + b * 100 + c;
  return (name: names[kind], value: kind * 1000000 + value);
}

typedef _Drawn = ({List<String> win, Json show});

/// Free play points and the games of chance, with the chances of `server/src/games/chance.ts`.
class SamplePlay {
  SamplePlay(this.s) {
    s
      ..on('GET', '/v1/play', (_) {
        _spots.keys.forEach(_settle);
        return {'balance': balance, 'daily': {'amount': 5000, 'taken': _taken, 'nextAt': s.ahead(const Duration(hours: 9))}, 'games': [for (final g in [..._spots.keys, 'dawat_line']) {'game': g, 'seconds': g == 'dawat_line' ? null : _choose, 'minBet': 10, 'maxRound': 5000}]};
      })
      ..on('POST', '/v1/play/daily', (_) {
        if (!_taken) balance += 5000;
        _taken = true;
        return null;
      })
      ..on('GET', '/v1/play/rounds/:game', (a) => _round(a['game']))
      ..on('POST', '/v1/play/rounds/:game/bets', _bet)
      ..on('GET', '/v1/play/line', (_) => {'minBet': 10, 'maxRound': 5000, 'balance': balance, 'lines': _lines, 'pays': [for (final (id, weight, times) in _reel) {'id': id, 'pay': times * 100, 'chance': pow(weight / 20, 3)}]})
      ..on('POST', '/v1/play/line', _spin);
  }
  final Sample s;

  /// Enough to sit down at the table with the highest boot.
  int balance = 25000;
  bool _taken = false;
  void add(int n) => balance += n;

  static const _choose = 20, _show = 9, _whole = (_choose + _show) * 1000;
  static const _wheel = ['gold', 'red', 'blue', 'red', 'green', 'red', 'blue', 'red', 'green', 'red', 'gold', 'red', 'blue', 'red', 'green', 'red', 'blue', 'red', 'green', 'red', 'blue'];
  static const _dishes = <(String, int, int, String)>[('samosa', 5, 90, ''), ('karahi', 15, 30, ''), ('jalebi', 5, 90, ''), ('kebab', 10, 45, ''), ('chai', 5, 90, ''), ('biryani', 25, 18, ''), ('gulab', 5, 90, ''), ('mango', 45, 10, '')];
  static const _dishesPro = <(String, int, int, String)>[
    ('jalebi', 8, 75, 'sweet'), ('samosa', 8, 75, 'savoury'), ('karahi', 30, 20, 'savoury'), ('gulab', 8, 75, 'sweet'), ('kebab', 10, 60, 'savoury'), ('mango', 20, 30, 'sweet'),
    ('pakora', 8, 75, 'savoury'), ('barfi', 8, 75, 'sweet'), ('biryani', 50, 12, 'savoury'), ('naan', 10, 60, 'savoury'), ('kheer', 10, 60, 'sweet'), ('sajji', 100, 6, 'savoury'),
  ];
  static const _fruits = <(String, int, int, String)>[('banana', 5, 24, ''), ('mango', 15, 8, ''), ('apple', 5, 24, ''), ('grapes', 10, 12, ''), ('orange', 5, 24, ''), ('watermelon', 20, 6, ''), ('guava', 8, 15, ''), ('pomegranate', 10, 12, '')];
  static const _cars = [(3, 40), (4, 30), (6, 20), (8, 15), (10, 12), (12, 10)], _horses = [(4, 30), (5, 24), (6, 20), (8, 15), (10, 12), (12, 10), (15, 8), (20, 6)];
  static const _reel = [('chai', 6, 8), ('samosa', 5, 12), ('jalebi', 4, 25), ('mango', 3, 55), ('biryani', 2, 170)];
  static const _lines = [[3, 4, 5], [0, 1, 2], [6, 7, 8], [0, 4, 8], [6, 4, 2]];

  static Json _spot(String id, num pay, double chance) => {'id': id, 'pay': pay, 'chance': chance};
  static List<Json> _dawat(List<(String, int, int, String)> d) {
    final all = d.fold(0, (n, x) => n + x.$3), groups = {for (final x in d) if (x.$4.isNotEmpty) x.$4};
    return [for (final (id, times, weight, _) in d) _spot(id, times * 100, weight / all), for (final g in groups) _spot(g, 190, d.where((x) => x.$4 == g).fold(0, (n, x) => n + x.$3) / all)];
  }

  static final _spots = <String, List<Json>>{
    'lucky_wheel': [for (final (id, times) in const [('red', 2), ('blue', 4), ('green', 5), ('gold', 10)]) _spot(id, times * 100, _wheel.where((w) => w == id).length / _wheel.length)],
    'dice': [for (final id in const ['small', 'big', 'odd', 'even']) _spot(id, 195, 105 / 216), _spot('triple', 3400, 6 / 216)],
    'teen_haath': [for (final id in const ['a', 'b', 'c']) _spot(id, 290, 1 / 3)],
    'dawat': _dawat(_dishes), 'dawat_pro': _dawat(_dishesPro),
    'sher_baaz': [_spot('sher', 200, 24 / 51), _spot('barabar', 1600, 3 / 51), _spot('baaz', 200, 24 / 51)],
    'andar_bahar': [_spot('andar', 185, .515), _spot('bahar', 196, .485)],
    'saat': [_spot('neeche', 230, 15 / 36), _spot('saat', 570, 6 / 36), _spot('upar', 230, 15 / 36)],
    'phal': _dawat(_fruits),
    for (final (game, letter, runners) in const [('gaari', 'c', _cars), ('ghora', 'h', _horses)]) game: [for (final (i, (times, weight)) in runners.indexed) _spot('$letter${i + 1}', times * 100, weight / runners.fold(0, (n, r) => n + r.$2))],
  };

  static _Drawn _draw(String game, Random r) {
    switch (game) {
      case 'lucky_wheel':
        final slot = r.nextInt(_wheel.length);
        return (win: [_wheel[slot]], show: {'slot': slot});
      case 'dice':
        final dice = [for (var i = 0; i < 3; i++) r.nextInt(6) + 1], total = dice.reduce((a, b) => a + b);
        return (win: dice.toSet().length == 1 ? ['triple'] : [total <= 10 ? 'small' : 'big', total.isOdd ? 'odd' : 'even'], show: {'dice': dice, 'total': total});
      case 'teen_haath':
        while (true) {
          final pack = pattiPack()..shuffle(r), hands = [for (var i = 0; i < 3; i++) pack.sublist(i * 3, i * 3 + 3)], rates = [for (final h in hands) pattiRate(h)], best = rates.map((x) => x.value).reduce(max);
          if (rates.where((x) => x.value == best).length > 1) continue;
          return (win: ['abc'[rates.indexWhere((x) => x.value == best)]], show: {'hands': hands, 'names': [for (final x in rates) x.name]});
        }
      case 'sher_baaz':
        final pack = pattiPack()..shuffle(r), a = _ranks.indexOf(pack[0][0]), b = _ranks.indexOf(pack[1][0]);
        return (win: [a > b ? 'sher' : a < b ? 'baaz' : 'barabar'], show: {'cards': [pack[0], pack[1]]});
      case 'andar_bahar':
        final pack = pattiPack()..shuffle(r), joker = pack.removeLast(), cards = pack.sublist(0, pack.indexWhere((x) => x[0] == joker[0]) + 1);
        return (win: [cards.length.isOdd ? 'andar' : 'bahar'], show: {'joker': joker, 'cards': cards});
      case 'saat':
        final dice = [r.nextInt(6) + 1, r.nextInt(6) + 1], total = dice[0] + dice[1];
        return (win: [total < 7 ? 'neeche' : total > 7 ? 'upar' : 'saat'], show: {'dice': dice});
      case 'gaari' || 'ghora':
        final runners = game == 'gaari' ? _cars : _horses, left = [for (var i = 0; i < runners.length; i++) i], order = <int>[];
        while (left.isNotEmpty) {
          var n = r.nextInt(left.fold(0, (a, i) => a + runners[i].$2));
          order.add(left.removeAt(left.indexWhere((i) => (n -= runners[i].$2) < 0)));
        }
        return (win: ['${game == 'gaari' ? 'c' : 'h'}${order.first + 1}'], show: {'order': order});
      default:
        final d = game == 'dawat' ? _dishes : game == 'phal' ? _fruits : _dishesPro;
        var n = r.nextInt(d.fold(0, (n, x) => n + x.$3));
        final won = d.firstWhere((x) => (n -= x.$3) < 0);
        return (win: [won.$1, if (won.$4.isNotEmpty) won.$4], show: {'dish': won.$1});
    }
  }

  /// My places in the last round I played of each game.
  final _mine = <String, ({int number, Map<String, int> put, bool paid, int won})>{};
  final _requests = <String>{};
  static int get _now => DateTime.now().millisecondsSinceEpoch;
  static int get _number => _now ~/ _whole * _whole;
  static bool _over(int number) => _now >= number + _choose * 1000;

  /// The same round always has the same result, so nothing has to be kept.
  _Drawn _result(String game, int number) => _draw(game, Random(number ~/ 1000 + _spots.keys.toList().indexOf(game) * 7919));

  void _settle(String game) {
    final m = _mine[game];
    if (m == null || m.paid || !_over(m.number)) return;
    final won = _result(game, m.number).win.fold(0, (n, w) => n + (m.put[w] ?? 0) * (_spots[game]!.firstWhere((x) => x['id'] == w)['pay'] as int) ~/ 100);
    balance += won;
    _mine[game] = (number: m.number, put: m.put, paid: true, won: won);
  }

  Json _round(String game) {
    final spots = _spots[game] ?? (throw missing), number = _number, over = _over(number);
    _settle(game);
    final mine = _mine[game]?.number == number ? _mine[game]! : null, r = _result(game, number), crowd = Random(number ~/ 1000), since = ((_now - number) / (_choose * 1000)).clamp(0, 1);
    return {
      'game': game, 'number': number, 'phase': over ? 'result' : 'open', 'remainingMs': number + (over ? _whole : _choose * 1000) - _now, 'seconds': over ? _show : _choose, 'minBet': 10, 'maxRound': 5000, 'spots': spots,
      'totals': {for (final x in spots) x['id'] as String: (crowd.nextInt(60) * since).floor() * 10 + (mine?.put[x['id']] ?? 0)}, 'mine': mine?.put ?? <String, int>{},
      'result': over ? {'win': r.win, 'show': r.show} : null, 'won': over ? mine?.won ?? 0 : null, 'balance': balance, 'past': [for (var i = 1; i <= 12; i++) _result(game, number - i * _whole).win.first],
    };
  }

  Object? _bet(Ask a) {
    final game = a['game'], spot = '${a.body['spot']}', amount = a.body['amount'] as int, number = a.body['number'];
    if (_requests.contains('${a.body['requestId']}')) return _round(game);
    if (number != _number || _over(_number)) throw const Refuse(409, 'round_over', 'This round is over. Wait for the next one.');
    _settle(game);
    final before = _mine[game]?.number == number ? _mine[game]!.put : <String, int>{};
    if (before.values.fold(0, (n, x) => n + x) + amount > 5000) throw const Refuse(409, 'round_limit', 'One person can use at most 5000 play points in a round.');
    if (balance < amount) throw const Refuse(409, 'few_points', 'You do not have enough play points.');
    _requests.add('${a.body['requestId']}');
    balance -= amount;
    _mine[game] = (number: _number, put: {...before, spot: (before[spot] ?? 0) + amount}, paid: false, won: 0);
    return _round(game);
  }

  Object? _spin(Ask a) {
    final amount = a.body['amount'] as int, lines = a.body['lines'] as int;
    if (balance < amount * lines) throw const Refuse(409, 'few_points', 'You do not have enough play points.');
    String one() {
      var n = s.random.nextInt(20);
      return _reel.firstWhere((x) => (n -= x.$2) < 0).$1;
    }

    final grid = [for (var i = 0; i < 9; i++) one()], wins = [
      for (final (i, l) in _lines.take(lines).indexed)
        if (l.every((x) => grid[x] == grid[l[0]])) {'line': i, 'dish': grid[l[0]], 'times': _reel.firstWhere((x) => x.$1 == grid[l[0]]).$3},
    ];
    final won = wins.fold(0, (n, w) => n + amount * (w['times']! as int));
    balance += won - amount * lines;
    return {'grid': grid, 'wins': wins, 'won': won, 'balance': balance};
  }
}
