import '../../core/models.dart';
import 'people.dart' show meId;
import 'sample.dart';

/// Rankings and events.
class SampleEvents {
  SampleEvents(this.s) {
    s
      ..on('GET', '/v1/rankings/:board', (a) => {'board': a['board'], 'period': a.query['period'], 'items': _items(a['board']), 'mine': _mine(a['board']), 'badges': _badges(a['board'], a.query['period'] ?? 'week')})
      ..on('GET', '/v1/banners', (_) => <Json>[])
      ..on('GET', '/v1/events', (_) => {for (final state in ['running', 'upcoming', 'ended']) state: [for (final e in _events) if (e['state'] == state) e]})
      ..on('GET', '/v1/events/:id', (a) {
        final e = _events.firstWhere((e) => e['id'] == a['id'], orElse: () => throw missing), board = e['board'] as String?, open = board != null && e['state'] != 'upcoming';
        return {
          ...e, 'categories': [if (board == 'givers') {'key': 'flowers', 'name': 'Flowers', 'nameUr': 'پھول'}], 'items': open ? _items(board) : <Json>[], 'mine': open ? _mine(board) : null,
          'rewards': [if (board != null) ...[
            {'from': 1, 'to': 1, 'kind': 'frames', 'itemId': 'x', 'days': 30, 'name': 'Royal Rose Frame', 'assetUrl': '/v1/artwork/own_frame_vip_10'}, {'from': 2, 'to': 10, 'kind': 'badges', 'itemId': 'y', 'days': null, 'name': 'Top Ten', 'assetUrl': '/v1/artwork/badge_vip_7'},
          ]],
        };
      });
  }
  final Sample s;

  Json _event(String id, String title, String ur, String state, String kind, String? board, int from, int to) => {
    'id': id, 'title': title, 'titleUr': ur, 'description': board == null ? 'A night of ghazal, poetry and games.' : 'Send roses to your friends and reach the top.', 'descriptionUr': '', 'kind': kind, 'board': board, 'state': state, 'bannerUrl': '',
    'startsAt': s.ahead(Duration(days: from)), 'endsAt': s.ahead(Duration(days: to)), 'rules': {'categories': board == 'givers' ? ['flowers'] : <String>[], 'minAccountDays': 0, 'minScore': 0},
  };
  late final _events = [
    {..._event('e0', 'Lucky Champion of the day', 'آج کا لکی چیمپئن', 'running', 'daily', 'lucky', 0, 1), 'description': 'The three people with the most lucky points today get the Lucky Champion badge.'},
    _event('e1', 'Rose Week', 'گلاب ہفتہ', 'running', 'gift', 'givers', -2, 5), _event('e2', 'Battle of Families', 'خاندانوں کا مقابلہ', 'upcoming', 'family', 'families', 3, 10), _event('e3', 'New Year Mehfil', 'نئے سال کی محفل', 'upcoming', 'promotion', null, 1, 2), _event('e4', 'Winter Rooms', '', 'ended', 'gift', 'rooms', -20, -13),
  ];

  /// The daily lucky ranking has its own event instead.
  Json? _badges(String board, String period) {
    final days = switch (period) { 'today' || 'yesterday' => 1, 'week' || 'last_week' => 7, _ => 30 };
    return board == 'lucky' && days == 1 ? null : {'days': days, 'items': [for (final (i, metal) in ['Gold', 'Silver', 'Bronze'].indexed) {'place': i + 1, 'name': '$metal badge', 'assetUrl': '/v1/artwork/badge_top_${board}_${i + 1}'}]};
  }

  static int _score(int i) => 42000000 ~/ (i + 1) ~/ (i + 1);
  List<Json> _items(String board) {
    final rows = switch (board) {
      'rooms' => [for (final r in s.answer('/v1/rooms') as List<Json>) (r['id'], r['title'], r['publicId'], null)],
      'families' => [for (final f in s.answer('/v1/families') as List<Json>) (f['id'], f['name'], f['tag'], f['members'])],
      'agencies' => const [('a1', 'Star Agency', 'A1001', 14), ('a2', 'Moon Talent', 'A1002', 9), ('a3', 'Lahore Voices', 'A1003', 5)],
      _ => [for (final p in s.people.all.values.toList()..sort((a, b) => (b['level'] as int).compareTo(a['level'] as int))) if (p['id'] != meId) (p['id'], p['name'], p['publicId'], null)],
    };
    return [for (final (i, (id, name, code, members)) in rows.indexed) {'id': id, 'place': i + 1, 'score': board == 'lucky' ? _score(i) ~/ 10000 : _score(i), 'name': name, 'code': '$code', 'photoUrl': '', 'members': members, if (s.people.all[id] case final p?) ...{'vip': p['vip'], 'svip': p['svip'], 'frameUrl': p['frameUrl']}}];
  }

  Json? _mine(String board) => const {'rooms', 'families', 'agencies', 'hosts'}.contains(board) ? null : {'id': meId, 'place': 73, 'score': 20000};
}
