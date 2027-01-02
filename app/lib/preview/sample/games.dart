import 'dart:async';

import '../../core/models.dart';
import 'people.dart' show meId;
import 'play.dart';
import 'sample.dart';
import 'tables.dart';

typedef _Question = ({String text, List<String> choices, String answer});

/// Games against sample friends, and the free blind box. Points, never coins.
class SampleGames {
  SampleGames(this.s) {
    _tables = SampleTables(s, SamplePlay(s), _history.add);
    s
      ..on('GET', '/v1/games', (_) => {'blindBox': true, 'current': _tables.current ?? (_table?['status'] == 'playing' ? {'id': _table!['id'], 'game': _table!['game'], 'mode': _table!['mode']} : null), 'games': [
        for (final (game, modes) in const [('trivia', ['mixed']), ('word', ['mixed'])]) {'game': game, 'seconds': _seconds, 'points': [30, 15, 8, 4], 'dailyCounted': 20, 'modes': [for (final m in modes) {'mode': m, 'min': 1, 'max': 8}]},
        for (final game in SampleTables.games.keys) {'game': game, 'seconds': 30, 'points': game == 'teenpatti' ? [0, 0, 0, 0] : [30, 15, 8, 4], 'dailyCounted': 20, 'modes': SampleTables.modes(game)},
      ]})
      ..on('GET', '/v1/games/tables', (_) => <Json>[])
      ..on('GET', '/v1/games/history', (_) => _history.reversed.toList())
      ..on('POST', '/v1/games/tables', _open)
      ..on('POST', '/v1/games/quick', _open)
      ..on('GET', '/v1/games/tables/:id', (a) => _show(a['id']))
      ..on('POST', '/v1/games/tables/:id/join', (a) => _show(a['id']))
      ..on('POST', '/v1/games/tables/:id/start', (a) {
        if (_tables.has(a['id'])) return _tables.start();
        _show(a['id']);
        _table!['status'] = 'playing';
        _next(0);
        return _view();
      })
      ..on('POST', '/v1/games/tables/:id/move', (a) {
        if (_tables.has(a['id'])) return _tables.move(a.body);
        _show(a['id']);
        _answer(meId, '${a.body['answer']}', a.body['index'] as int);
        return _view();
      })
      ..on('POST', '/v1/games/tables/:id/leave', (_) {
        _tables.leave();
        _timer?.cancel();
        _table = null;
        return null;
      })
      ..on('POST', '/v1/games/tables/:id/invite', (_) => null)
      ..on('GET', '/v1/blind-box', (_) => {'open': true, 'total': 1000, 'nextAt': s.ahead(const Duration(hours: 9)), 'today': _today, 'rewards': _box})
      ..on('POST', '/v1/blind-box/open', (_) {
        final already = _today != null;
        _today ??= _box[s.random.nextInt(_box.length)];
        return {..._today!, 'already': already};
      });
  }
  final Sample s;
  late final SampleTables _tables;
  static const _seconds = 15;
  Json? _table, _today;
  Timer? _timer;
  DateTime _until = DateTime.now();
  final _history = <Json>[];

  static const _box = <Json>[
    {'id': 'b1', 'name': 'Moon Frame', 'weight': 2, 'days': 30, 'kind': 'frames', 'itemId': 'x', 'itemName': 'Moon Frame', 'assetUrl': '/v1/artwork/own_frame_vip_3'}, {'id': 'b2', 'name': 'Lucky Badge', 'weight': 248, 'days': 3, 'kind': 'badges', 'itemId': 'y', 'itemName': 'Lucky Badge', 'assetUrl': '/v1/artwork/badge_vip_4'},
    {'id': 'b3', 'name': 'کل پھر کوشش کریں', 'weight': 750, 'days': null, 'kind': null, 'itemId': null, 'itemName': '', 'assetUrl': ''},
  ];
  static const List<_Question> _trivia = [
    (text: 'Which river is the longest in Pakistan?', choices: ['Indus', 'Jhelum', 'Chenab', 'Ravi'], answer: 'Indus'), (text: 'Which mountain is the highest in Pakistan?', choices: ['Nanga Parbat', 'K2', 'Rakaposhi', 'Tirich Mir'], answer: 'K2'),
    (text: 'Which city is called the City of Lights?', choices: ['Lahore', 'Quetta', 'Karachi', 'Multan'], answer: 'Karachi'), (text: 'Who wrote the poem collection Bang-e-Dra?', choices: ['Faiz', 'Ghalib', 'Iqbal', 'Faraz'], answer: 'Iqbal'), (text: 'What is the national flower of Pakistan?', choices: ['Rose', 'Jasmine', 'Tulip', 'Lily'], answer: 'Jasmine'),
  ];
  static const List<_Question> _words = [(text: 'You read it', choices: [], answer: 'book'), (text: 'It shines at night', choices: [], answer: 'moon'), (text: 'You drink it hot', choices: [], answer: 'chai'), (text: 'A yellow fruit of summer', choices: [], answer: 'mango'), (text: 'Fourteen lines and more', choices: [], answer: 'poem')];

  Object? _open(Ask a) {
    _timer?.cancel();
    if (SampleTables.games.containsKey(a.body['game'])) {
      _table = null;
      return _tables.open(a);
    }
    _tables.leave();
    _table = {'id': 'g${s.nextId()}', 'game': a.body['game'], 'mode': a.body['mode'], 'language': a.body['language'], 'roomId': a.body['roomId'], 'status': 'waiting', 'version': 1, 'players': [meId, 'bilal', 'zoya'], 'scores': [0, 0, 0], 'index': 0, 'phase': 'question', 'given': <String, Json>{}};
    return _view();
  }

  Object? _show(String id) => _tables.has(id) ? _tables.view() : _table?['id'] == id ? _view() : throw missing;
  List<_Question> get _questions => _table!['game'] == 'word' ? _words : _trivia;
  Json get _given => _table!['given'] as Json;

  Json _view() {
    final t = _table!, status = t['status'], q = _questions[t['index'] as int], shown = t['phase'] == 'reveal', players = t['players'] as List<String>, scores = t['scores'] as List<int>, mine = _given[meId] as Json?;
    final places = [...scores]..sort((a, b) => b.compareTo(a));
    return {
      'id': t['id'], 'version': t['version'], 'game': t['game'], 'mode': t['mode'], 'language': t['language'], 'status': status, 'roomId': t['roomId'], 'min': 1, 'max': 8, 'startsByItself': false, 'hostId': status == 'waiting' ? meId : null,
      'remainingMs': status == 'playing' ? _until.difference(DateTime.now()).inMilliseconds : null, 'voided': false, 'sitting': true, 'hand': null,
      'state': status != 'playing' ? null : {
        'index': t['index'], 'total': _questions.length, 'phase': t['phase'], 'seconds': _seconds, 'question': q.text, 'choices': q.choices, 'letters': q.choices.isEmpty ? (q.answer.split('')..sort()) : <String>[], 'scores': scores, 'answer': shown ? q.answer : null,
        'mine': mine == null ? null : {...mine, 'right': shown || q.choices.isEmpty ? mine['right'] : null}, 'answered': [for (final p in players) if (_given[p]?['done'] == true) p], 'right': [if (shown) for (final p in players) if (_given[p]?['right'] == true) p],
      },
      'players': [for (final (i, p) in players.indexed) {'person': s.people.all[p], 'seat': i, 'out': false, 'place': status == 'finished' ? places.indexOf(scores[i]) + 1 : null, 'points': status == 'finished' ? const [30, 15, 8][places.indexOf(scores[i])] : null, 'score': status == 'finished' ? scores[i] : null}],
    };
  }

  void _tell() {
    _table!['version'] = (_table!['version'] as int) + 1;
    s.tell({'type': 'game', 'table': _view()});
  }

  void _after(Duration d, void Function() f) {
    _until = DateTime.now().add(d);
    _timer?.cancel();
    _timer = Timer(d, f);
  }

  void _next(int index) {
    if (index >= _questions.length) {
      _table!['status'] = 'finished';
      final me = (_view()['players'] as List).first as Json;
      _history.add({'id': _table!['id'], 'game': _table!['game'], 'mode': _table!['mode'], 'finishedAt': s.now, 'place': me['place'], 'points': me['points'], 'score': me['score'], 'voided': false, 'players': 3});
      return _tell();
    }
    _table!..['index'] = index..['phase'] = 'question'..['given'] = <String, Json>{};
    _after(const Duration(seconds: _seconds), _reveal);
    final q = _questions[index];
    // The two friends know most answers.
    for (final p in ['bilal', 'zoya']) {
      _answer(p, s.random.nextInt(3) > 0 || q.choices.isEmpty ? q.answer : q.choices.last, index);
    }
    _tell();
  }

  void _answer(String p, String answer, int index) {
    if (_table!['phase'] != 'question' || _table!['index'] != index) throw const Refuse(409, 'illegal_move', 'Time is up for this question.');
    if (_given[p]?['done'] == true) throw const Refuse(409, 'illegal_move', 'You already answered.');
    final q = _questions[index], right = answer.toLowerCase() == q.answer.toLowerCase(), tries = ((_given[p]?['triesLeft'] as int?) ?? 10) - 1;
    final points = right ? 100 + (_until.difference(DateTime.now()).inMilliseconds * 50 ~/ (_seconds * 1000)).clamp(0, 50) : 0;
    _given[p] = <String, dynamic>{'answer': answer, 'right': right, 'points': points, 'done': right || q.choices.isNotEmpty || tries <= 0, 'triesLeft': tries};
    (_table!['scores'] as List<int>)[(_table!['players'] as List).indexOf(p)] += points;
    if ((_table!['players'] as List).every((x) => _given[x]?['done'] == true)) return _reveal();
    if (p == meId) _table!['version'] = (_table!['version'] as int) + 1;
  }

  void _reveal() {
    _table!['phase'] = 'reveal';
    _after(const Duration(seconds: 4), () => _next((_table!['index'] as int) + 1));
    _tell();
  }
}
