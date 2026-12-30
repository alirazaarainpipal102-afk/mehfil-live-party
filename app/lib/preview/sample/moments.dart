import '../../core/models.dart';
import 'people.dart' show meId;
import 'sample.dart';

/// Moments: posts, likes and comments.
class SampleMoments {
  SampleMoments(this.s) {
    Json find(String id) => _all.firstWhere((m) => '${m['id']}' == id, orElse: () => throw missing);
    Json view(Json m) => {...m, 'likes': (m['liked'] as Set).length + (m['more'] as int), 'comments': (m['talk'] as List).length, 'iLike': (m['liked'] as Set).contains(meId)}..remove('liked')..remove('talk')..remove('more');
    List<Json> page(List<Json> list, Ask a) => [for (final m in list) if ((m['id'] as int) < (int.tryParse(a.query['before'] ?? '') ?? 1 << 30)) m].take(int.parse(a.query['limit'] ?? '20')).toList();
    s
      ..on('GET', '/v1/moments', (a) => [
        for (final m in page([for (final m in _all) if ((a.query['userId'] ?? (m['person'] as Map)['id']) == (m['person'] as Map)['id'] && (a.query['from'] != 'following' || s.people.followsOrMe('${(m['person'] as Map)['id']}'))) m], a)) view(m),
      ])
      ..on('POST', '/v1/moments', (a) {
        final picture = a.body['pictureId'];
        _all.insert(0, _moment(meId, '${a.body['body']}', 0, 0, picture: picture == null ? '' : '/v1/pictures/$picture'));
        return view(_all.first);
      })
      ..on('GET', '/v1/moments/:id', (a) => view(find(a['id'])))
      ..on('DELETE', '/v1/moments/:id', (a) {
        _all.remove(find(a['id']));
        return null;
      })
      ..on('PUT', '/v1/moments/:id/like', (a) {
        (find(a['id'])['liked'] as Set).add(meId);
        return null;
      })
      ..on('DELETE', '/v1/moments/:id/like', (a) {
        (find(a['id'])['liked'] as Set).remove(meId);
        return null;
      })
      ..on('GET', '/v1/moments/:id/comments', (a) => page(find(a['id'])['talk'] as List<Json>, a))
      ..on('POST', '/v1/moments/:id/comments', (a) {
        final c = _comment(meId, '${a.body['body']}');
        (find(a['id'])['talk'] as List<Json>).insert(0, c);
        return c;
      })
      ..on('DELETE', '/v1/moments/:id/comments/:comment', (a) {
        (find(a['id'])['talk'] as List).removeWhere((c) => '${(c as Map)['id']}' == a['comment']);
        return null;
      });
  }
  final Sample s;
  Json _comment(String from, String body) => {'id': s.nextId(), 'body': body, 'createdAt': s.now, 'person': s.people.all[from]};
  Json _moment(String from, String body, int hours, int likes, {String picture = '', List<Json>? talk}) =>
      {'id': s.nextId(), 'body': body, 'pictureUrl': picture, 'createdAt': s.ago(Duration(hours: hours)), 'person': s.people.all[from], 'liked': <String>{}, 'more': likes, 'talk': talk ?? <Json>[]};
  late final _all = [
    _moment('hira', 'Pehli dafa mic par gaya, sab ne bohat pyar diya', 9, 12), _moment('bilal', 'Lahore ki sardi aur garam chai ☕', 5, 38),
    _moment('sana', 'آج رات نو بجے شعر و سخن کی محفل، سب آئیں', 2, 214, talk: [_comment('zoya', 'Zaroor!')]), _moment('ayesha', 'Aaj ki ghazal night sab ke naam 🎶', 1, 96, talk: [_comment('bilal', 'Wah wah'), _comment('hamza', 'Kya baat hai')]),
  ].reversed.toList();
}
